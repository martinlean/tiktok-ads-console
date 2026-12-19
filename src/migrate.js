// Migrações do SaaS (clientes, usuários, cobrança). Rodam sozinhas na primeira requisição e no worker,
// uma vez só (tabela app_migrations), com trava para dois processos não migrarem juntos.
import { tx } from './db.js';

// Tabelas que pertencem a um cliente. Dados antigos ficam no espaço 1 (Digital Mastery Hub).
const TENANT = ['settings', 'connections', 'bcs', 'accounts', 'videos', 'templates', 'batches', 'catalogs', 'spend_daily', 'adgroups', 'sales', 'rule_actions'];

const STEPS = [
  {
    v: 1,
    sql: `
CREATE TABLE IF NOT EXISTS workspaces (
  id serial PRIMARY KEY,
  name text NOT NULL,
  plan text NOT NULL DEFAULT 'trial',        -- trial | start | pro | escala | interno
  status text NOT NULL DEFAULT 'active',     -- active | blocked
  trial_ends_at timestamptz,
  paid_until timestamptz,
  mcp_token text UNIQUE,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO workspaces(id, name, plan) VALUES (1, 'Digital Mastery Hub', 'interno') ON CONFLICT (id) DO NOTHING;
SELECT setval(pg_get_serial_sequence('workspaces', 'id'), GREATEST((SELECT max(id) FROM workspaces), 1));
CREATE TABLE IF NOT EXISTS users (
  id serial PRIMARY KEY,
  email text NOT NULL UNIQUE,
  name text NOT NULL DEFAULT '',
  pass_hash text NOT NULL,
  workspace_id int NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  is_admin boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);
CREATE TABLE IF NOT EXISTS app_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS billing_events (
  id serial PRIMARY KEY,
  event_key text UNIQUE,
  received_at timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL DEFAULT 'hubpay',
  email text,
  status text,
  amount numeric,
  plan text,
  days int,
  workspace_id int REFERENCES workspaces(id) ON DELETE SET NULL,
  applied boolean NOT NULL DEFAULT false,
  note text,
  raw jsonb
);
${TENANT.map((t) => `ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS workspace_id int NOT NULL DEFAULT 1 REFERENCES workspaces(id) ON DELETE CASCADE;
ALTER TABLE ${t} ALTER COLUMN workspace_id DROP DEFAULT;
CREATE INDEX IF NOT EXISTS ${t}_ws ON ${t}(workspace_id);`).join('\n')}
ALTER TABLE events_log ADD COLUMN IF NOT EXISTS workspace_id int REFERENCES workspaces(id) ON DELETE CASCADE;
UPDATE events_log SET workspace_id = 1 WHERE workspace_id IS NULL;
CREATE INDEX IF NOT EXISTS events_log_ws ON events_log(workspace_id, id);
ALTER TABLE settings DROP CONSTRAINT IF EXISTS settings_pkey;
ALTER TABLE settings ADD PRIMARY KEY (workspace_id, key);
ALTER TABLE videos DROP CONSTRAINT IF EXISTS videos_url_key;
CREATE UNIQUE INDEX IF NOT EXISTS videos_ws_url ON videos(workspace_id, url);
ALTER TABLE sales DROP CONSTRAINT IF EXISTS sales_pkey;
ALTER TABLE sales ADD PRIMARY KEY (workspace_id, id);`,
  },
  {
    v: 2,
    sql: `
CREATE TABLE IF NOT EXISTS billing_charges (
  id serial PRIMARY KEY,
  workspace_id int NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id int REFERENCES users(id) ON DELETE SET NULL,
  plan text NOT NULL, period text NOT NULL, days int NOT NULL, amount numeric(12,2) NOT NULL,
  status text NOT NULL DEFAULT 'creating',
  hubpay_id text UNIQUE, qr_code text, qr_base64 text, expires_at timestamptz,
  error text, raw jsonb, created_at timestamptz NOT NULL DEFAULT now(), paid_at timestamptz
);
CREATE INDEX IF NOT EXISTS billing_charges_ws ON billing_charges(workspace_id, id);
CREATE INDEX IF NOT EXISTS billing_charges_pending ON billing_charges(status, created_at) WHERE status='pending';`,
  },
  {
    v: 3,
    sql: `
CREATE TABLE IF NOT EXISTS media (
  id serial PRIMARY KEY,
  workspace_id int NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('image','video')),
  url text NOT NULL, pathname text NOT NULL, name text, content_type text,
  size bigint NOT NULL DEFAULT 0, width int, height int, duration numeric(8,2),
  poster_url text, poster_pathname text, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, url)
);
CREATE INDEX IF NOT EXISTS media_ws ON media(workspace_id, id DESC);`,
  },
  {
    v: 4,
    sql: `
ALTER TABLE users ADD COLUMN IF NOT EXISTS session_gen int NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS auth_attempts (
  key text PRIMARY KEY, n int NOT NULL DEFAULT 0, until timestamptz, updated_at timestamptz NOT NULL DEFAULT now()
);`,
  },
  {
    v: 5,
    sql: `
CREATE TABLE IF NOT EXISTS campaigns (
  campaign_id text PRIMARY KEY,
  advertiser_id text NOT NULL,
  name text,
  status text,          -- ENABLE | DISABLE | ...
  budget numeric,
  budget_mode text,
  cbo boolean,          -- orçamento na campanha (true) ou nos conjuntos (false)
  workspace_id int NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS campaigns_ws ON campaigns(workspace_id);
ALTER TABLE adgroups ADD COLUMN IF NOT EXISTS budget numeric;
ALTER TABLE adgroups ADD COLUMN IF NOT EXISTS budget_mode text;`,
  },
  {
    v: 6,
    sql: `
CREATE TABLE IF NOT EXISTS email_log (
  id serial PRIMARY KEY,
  workspace_id int NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  kind text NOT NULL,
  ref text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  UNIQUE (workspace_id, kind, ref)
);`,
  },
  {
    // Gasto e status por anúncio, preferências por usuário (colunas da tabela de Campanhas) e capa/duração dos vídeos
    v: 7,
    sql: `
CREATE TABLE IF NOT EXISTS ads (
  ad_id text NOT NULL,
  workspace_id int NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  advertiser_id text NOT NULL,
  adgroup_id text, campaign_id text, name text, status text, secondary_status text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, ad_id)
);
CREATE TABLE IF NOT EXISTS ad_spend_daily (
  ad_id text NOT NULL,
  day date NOT NULL,
  workspace_id int NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  advertiser_id text NOT NULL,
  adgroup_id text, campaign_id text, ad_name text, adgroup_name text, campaign_name text,
  spend numeric NOT NULL DEFAULT 0, impressions bigint NOT NULL DEFAULT 0, clicks bigint NOT NULL DEFAULT 0, conversions numeric NOT NULL DEFAULT 0,
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, ad_id, day)
);
CREATE INDEX IF NOT EXISTS ad_spend_daily_day ON ad_spend_daily(workspace_id, day);
CREATE TABLE IF NOT EXISTS user_prefs (
  user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_id int NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  key text NOT NULL,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, workspace_id, key)
);
ALTER TABLE videos ADD COLUMN IF NOT EXISTS poster_url text;
ALTER TABLE videos ADD COLUMN IF NOT EXISTS duration numeric(8,2);
ALTER TABLE videos ADD COLUMN IF NOT EXISTS width int;
ALTER TABLE videos ADD COLUMN IF NOT EXISTS height int;
UPDATE videos v SET poster_url = m.poster_url, duration = m.duration, width = m.width, height = m.height
  FROM media m WHERE m.workspace_id = v.workspace_id AND m.url = v.url AND m.kind = 'video' AND v.poster_url IS NULL AND v.duration IS NULL;`,
  },
  {
    // Vendas: venda de teste (fora de receita, ROI e regra), chargeback separado e resultado do envio ao TikTok (Events API)
    v: 8,
    sql: `
ALTER TABLE sales ADD COLUMN IF NOT EXISTS is_test boolean NOT NULL DEFAULT false;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS test_source text;      -- gateway | manual | kardume
ALTER TABLE sales ADD COLUMN IF NOT EXISTS event_at timestamptz;  -- quando o envio ao TikTok terminou
ALTER TABLE sales ADD COLUMN IF NOT EXISTS event_status text;     -- sent | error | skipped
ALTER TABLE sales ADD COLUMN IF NOT EXISTS event_error text;
CREATE INDEX IF NOT EXISTS sales_ws_sold ON sales(workspace_id, sold_at);`,
  },
  {
    // v9 (conta, catálogo, registro): código estável dos eventos, sessões por aparelho, uso do link do Claude, leituras do feed
    v: 9,
    sql: `
ALTER TABLE events_log ADD COLUMN IF NOT EXISTS code text;
ALTER TABLE events_log ADD COLUMN IF NOT EXISTS meta jsonb;
CREATE TABLE IF NOT EXISTS user_sessions (
  id serial PRIMARY KEY,
  token text NOT NULL UNIQUE,
  user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_id int NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  ua text, ip text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);
CREATE INDEX IF NOT EXISTS user_sessions_user ON user_sessions(user_id, last_seen_at DESC);
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS mcp_token_at timestamptz;
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS mcp_used_at timestamptz;
CREATE TABLE IF NOT EXISTS feed_reads (
  id bigserial PRIMARY KEY,
  workspace_id int NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  catalog_id text NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  status int NOT NULL, products int, ms int, ua text, ip text
);
CREATE INDEX IF NOT EXISTS feed_reads_cat ON feed_reads(workspace_id, catalog_id, id DESC);`,
  },
  {
    // Recuperação única dos últimos 30 dias de gasto por anúncio, marcada por conta
    v: 10,
    sql: `
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS ad_backfill_at timestamptz;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS ad_backfill_tries int NOT NULL DEFAULT 0;`,
  },
  {
    // Pausar o lote inteiro depois de ativado
    v: 11,
    sql: `ALTER TABLE batches ADD COLUMN IF NOT EXISTS paused_at timestamptz;`,
  },
  {
    // identidade com foto: a que o Kardume criou em cada conta para o nome + foto do modelo
    v: 12,
    sql: `CREATE TABLE IF NOT EXISTS identity_photos (
  advertiser_id text NOT NULL,
  display_name text NOT NULL,
  image_url text NOT NULL,
  identity_id text NOT NULL,
  workspace_id int,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (advertiser_id, display_name, image_url)
);`,
  },
  {
    // feed da loja: o Kardume relê o link sozinho e manda o que mudou ao TikTok.
    // first_sent_at: quando o produto foi ao TikTok pela 1ª vez (a espera de 1 h conta daqui, não de cada atualização)
    v: 13,
    sql: `ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS store_feed_url text;
ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS store_feed_every_min int NOT NULL DEFAULT 60;
ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS store_feed_read_at timestamptz;
ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS store_feed_status jsonb;
ALTER TABLE catalog_products ADD COLUMN IF NOT EXISTS first_sent_at timestamptz;
UPDATE catalog_products SET first_sent_at = sent_at WHERE first_sent_at IS NULL AND sent_at IS NOT NULL;`,
  },
  {
    // catálogo no TikTok por feed: o TikTok relê o link do Kardume de hora em hora (nada é enviado pela API)
    v: 14,
    sql: `ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS feed_mode boolean NOT NULL DEFAULT false;
ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS tiktok_feed_id text;
ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS tiktok_feed_status jsonb;
ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS tiktok_feed_checked_at timestamptz;`,
  },
  {
    // frequência do feed no TikTok: HOURLY, DAILY (na hora tiktok_feed_hour, horário de Brasília) ou OFF (feed apagado no TikTok)
    v: 15,
    sql: `ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS tiktok_feed_every text NOT NULL DEFAULT 'HOURLY';
ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS tiktok_feed_hour int NOT NULL DEFAULT 3;`,
  },
  {
    // Meta (Facebook e Instagram): conexão por portfólio empresarial e os ativos que o cliente liberou
    v: 16,
    sql: `CREATE TABLE IF NOT EXISTS meta_connections (
  id serial PRIMARY KEY,
  workspace_id int NOT NULL,
  business_id text,
  business_name text NOT NULL DEFAULT '',
  token_enc text NOT NULL,
  token_kind text,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked boolean NOT NULL DEFAULT false,
  last_ok_at timestamptz,
  last_error text
);
CREATE TABLE IF NOT EXISTS meta_accounts (
  account_id text PRIMARY KEY,
  workspace_id int NOT NULL,
  connection_id int REFERENCES meta_connections(id),
  business_id text,
  name text NOT NULL DEFAULT '',
  currency text,
  timezone text,
  status int,
  disable_reason int,
  has_payment boolean,
  enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS meta_pages (
  page_id text NOT NULL,
  workspace_id int NOT NULL,
  connection_id int REFERENCES meta_connections(id),
  name text NOT NULL DEFAULT '',
  instagram_id text,
  instagram_username text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, page_id)
);
CREATE TABLE IF NOT EXISTS meta_pixels (
  pixel_id text NOT NULL,
  workspace_id int NOT NULL,
  connection_id int REFERENCES meta_connections(id),
  name text NOT NULL DEFAULT '',
  last_fired_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, pixel_id)
);
CREATE TABLE IF NOT EXISTS meta_catalogs (
  catalog_id text NOT NULL,
  workspace_id int NOT NULL,
  connection_id int REFERENCES meta_connections(id),
  name text NOT NULL DEFAULT '',
  product_count int,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, catalog_id)
);`,
  },
  {
    // catálogo do Kardume publicado na Meta por feed (a Meta relê o link no formato dela) e a aprovação por produto
    v: 17,
    sql: `ALTER TABLE feed_reads ADD COLUMN IF NOT EXISTS platform text;
ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS meta_catalog_id text;
ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS meta_connection_id int;
ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS meta_feed_id text;
ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS meta_feed_every text NOT NULL DEFAULT 'HOURLY';
ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS meta_feed_hour int NOT NULL DEFAULT 3;
ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS meta_feed_status jsonb;
ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS meta_feed_checked_at timestamptz;
ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS meta_review_summary jsonb;
ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS meta_review_checked_at timestamptz;
ALTER TABLE catalog_products ADD COLUMN IF NOT EXISTS meta_review_status text;
ALTER TABLE catalog_products ADD COLUMN IF NOT EXISTS meta_review_info jsonb;
ALTER TABLE catalog_products ADD COLUMN IF NOT EXISTS meta_first_seen_at timestamptz;
ALTER TABLE catalog_products ADD COLUMN IF NOT EXISTS meta_synced_at timestamptz;`,
  },
  {
    // lotes e modelos da Meta: mesma estrutura do TikTok, marcada pela plataforma; conjuntos de produtos criados na Meta
    v: 18,
    sql: `ALTER TABLE templates ADD COLUMN IF NOT EXISTS platform text NOT NULL DEFAULT 'tiktok';
ALTER TABLE batches ADD COLUMN IF NOT EXISTS platform text NOT NULL DEFAULT 'tiktok';
CREATE TABLE IF NOT EXISTS meta_product_sets (
  workspace_id int NOT NULL,
  meta_catalog_id text NOT NULL,
  set_key text NOT NULL,
  product_set_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, meta_catalog_id, set_key)
);`,
  },
  {
    // painel, campanhas e regras das duas plataformas: contas e portfólios juntos (conta da Meta começa com act_)
    v: 19,
    sql: `CREATE OR REPLACE VIEW all_accounts AS
  SELECT workspace_id, advertiser_id, name, currency, timezone, bc_id, enabled, status, connection_id, 'tiktok'::text AS platform FROM accounts
  UNION ALL
  SELECT workspace_id, account_id, name, currency, timezone, business_id, enabled,
    CASE WHEN status = 1 AND has_payment IS NOT FALSE THEN 'STATUS_ENABLE' ELSE 'META_' || COALESCE(status::text, '?') END, connection_id, 'meta'::text FROM meta_accounts;
CREATE OR REPLACE VIEW all_bcs AS
  SELECT workspace_id, bc_id, name FROM bcs
  UNION ALL
  SELECT DISTINCT ON (workspace_id, business_id) workspace_id, business_id, business_name FROM meta_connections WHERE business_id IS NOT NULL AND NOT revoked;`,
  },
];

let done = null;
export function ensureMigrated() {
  done ||= run().catch((e) => { done = null; throw e; });
  return done;
}

async function run() {
  await tx(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(724611)');
    await c.query('CREATE TABLE IF NOT EXISTS app_migrations (version int PRIMARY KEY, at timestamptz NOT NULL DEFAULT now())');
    const have = new Set((await c.query('SELECT version FROM app_migrations')).rows.map((r) => r.version));
    for (const s of STEPS) {
      if (have.has(s.v)) continue;
      await c.query(s.sql);
      await c.query('INSERT INTO app_migrations(version) VALUES ($1)', [s.v]);
    }
  });
}
