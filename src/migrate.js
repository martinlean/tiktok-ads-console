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
