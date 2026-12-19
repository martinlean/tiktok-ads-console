-- Console TikTok Ads: esquema do banco (Postgres 14+)
-- Rode uma vez: psql "$DATABASE_URL" -f schema.sql  (ou npm run db:setup). Pode rodar de novo: só cria o que falta.

CREATE TABLE IF NOT EXISTS settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Limite global de chamadas à API (janelas de 1/4 de segundo)
CREATE TABLE IF NOT EXISTS api_rate (
  win bigint PRIMARY KEY,
  n int NOT NULL
);

-- Cada autorização vira uma conexão nova; nunca sobrescreve a anterior
CREATE TABLE IF NOT EXISTS connections (
  id serial PRIMARY KEY,
  label text NOT NULL DEFAULT '',
  token_enc text NOT NULL,
  scope jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked boolean NOT NULL DEFAULT false,
  last_ok_at timestamptz,
  last_error text
);

CREATE TABLE IF NOT EXISTS bcs (
  bc_id text PRIMARY KEY,
  name text NOT NULL DEFAULT '',
  connection_id int REFERENCES connections(id),
  proxy text,
  removed boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS accounts (
  advertiser_id text PRIMARY KEY,
  name text NOT NULL DEFAULT '',
  bc_id text,
  connection_id int REFERENCES connections(id),
  currency text,
  timezone text,
  status text,
  balance numeric,
  enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Biblioteca de vídeos (do CDN ou link público)
CREATE TABLE IF NOT EXISTS videos (
  id serial PRIMARY KEY,
  url text NOT NULL UNIQUE,
  name text NOT NULL,
  size bigint,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Vídeo já enviado a cada conta (o vídeo pertence à conta onde subiu)
CREATE TABLE IF NOT EXISTS video_uploads (
  video_id int NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
  advertiser_id text NOT NULL,
  tiktok_video_id text,
  cover_image_id text,
  status text NOT NULL DEFAULT 'pending', -- pending | done | error
  error text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (video_id, advertiser_id)
);

CREATE TABLE IF NOT EXISTS templates (
  id serial PRIMARY KEY,
  name text NOT NULL,
  kind text NOT NULL, -- web | catalog_manual | catalog_smart | web_smart
  config jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS batches (
  id serial PRIMARY KEY,
  name text NOT NULL,
  template_id int REFERENCES templates(id),
  kind text NOT NULL,
  config jsonb NOT NULL, -- cópia do modelo + escolhas do lote
  status text NOT NULL DEFAULT 'running', -- running | done | error | canceled
  activated_at timestamptz,
  paused_at timestamptz, -- pausado pela pessoa depois de ativado
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Uma linha = uma campanha do lote (com seus conjuntos e anúncios em "plan")
CREATE TABLE IF NOT EXISTS batch_items (
  id serial PRIMARY KEY,
  batch_id int NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  advertiser_id text NOT NULL,
  seq int NOT NULL,
  campaign_name text NOT NULL,
  plan jsonb NOT NULL, -- {adgroups:[{name, adgroup_id?, ads:[{name, video_id, ad_id?}]}]}
  state text NOT NULL DEFAULT 'pending', -- pending | working | done | error | canceled
  step text,
  campaign_id text,
  error text,
  attempts int NOT NULL DEFAULT 0,
  lease_until timestamptz,
  next_try_at timestamptz,
  review jsonb, -- status de revisão dos anúncios
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS batch_items_state ON batch_items(state, next_try_at);
CREATE UNIQUE INDEX IF NOT EXISTS batch_items_name ON batch_items(advertiser_id, campaign_name);

-- Catálogos. source: 'local' (só no console, vira planilha e link de feed) ou 'tiktok' (existe num BC).
-- feed_token: link público /feeds/<token>.csv que o TikTok relê. catalog_products.data guarda o produto no formato
-- de planilha do TikTok (sku_id, title, price, link, image_link...); issues = erros e avisos da validação.
CREATE TABLE IF NOT EXISTS catalogs (
  catalog_id text PRIMARY KEY,
  bc_id text,
  name text NOT NULL,
  region text,
  currency text,
  source text NOT NULL DEFAULT 'tiktok',
  feed_token text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE catalogs ALTER COLUMN bc_id DROP NOT NULL;
ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'tiktok';
ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS feed_token text UNIQUE;
ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
-- feed da loja (o Kardume relê e manda o que mudou ao TikTok)
ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS store_feed_url text;
ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS store_feed_every_min int NOT NULL DEFAULT 60;
ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS store_feed_read_at timestamptz;
ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS store_feed_status jsonb;
-- catálogo no TikTok por feed (o TikTok relê o link do Kardume de hora em hora)
ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS feed_mode boolean NOT NULL DEFAULT false;
ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS tiktok_feed_id text;
ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS tiktok_feed_status jsonb;
ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS tiktok_feed_checked_at timestamptz;
ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS tiktok_feed_every text NOT NULL DEFAULT 'HOURLY';
ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS tiktok_feed_hour int NOT NULL DEFAULT 3;
CREATE TABLE IF NOT EXISTS catalog_products (
  catalog_id text NOT NULL REFERENCES catalogs(catalog_id) ON DELETE CASCADE ON UPDATE CASCADE,
  sku_id text NOT NULL,
  data jsonb NOT NULL,
  issues jsonb,
  valid boolean NOT NULL DEFAULT true,
  sent_at timestamptz,
  review_status text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (catalog_id, sku_id)
);
ALTER TABLE catalog_products ADD COLUMN IF NOT EXISTS issues jsonb;
ALTER TABLE catalog_products ADD COLUMN IF NOT EXISTS valid boolean NOT NULL DEFAULT true;
ALTER TABLE catalog_products ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE catalog_products ADD COLUMN IF NOT EXISTS first_sent_at timestamptz;
-- aprovação no TikTok (o console também cria sozinho: ensureReviewColumns)
ALTER TABLE catalog_products ADD COLUMN IF NOT EXISTS review_info jsonb;
ALTER TABLE catalog_products ADD COLUMN IF NOT EXISTS review_checked_at timestamptz;
ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS last_feed_log_ids jsonb;
ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS review_summary jsonb;
ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS review_checked_at timestamptz;
CREATE TABLE IF NOT EXISTS product_sets (
  product_set_id text PRIMARY KEY,
  catalog_id text NOT NULL REFERENCES catalogs(catalog_id) ON DELETE CASCADE ON UPDATE CASCADE,
  name text NOT NULL,
  conditions jsonb
);

-- Bancos antigos: chaves com ON UPDATE CASCADE (ligar um catálogo local a um catálogo do TikTok troca o ID)
ALTER TABLE catalog_products DROP CONSTRAINT IF EXISTS catalog_products_catalog_id_fkey;
ALTER TABLE catalog_products ADD CONSTRAINT catalog_products_catalog_id_fkey FOREIGN KEY (catalog_id) REFERENCES catalogs(catalog_id) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE product_sets DROP CONSTRAINT IF EXISTS product_sets_catalog_id_fkey;
ALTER TABLE product_sets ADD CONSTRAINT product_sets_catalog_id_fkey FOREIGN KEY (catalog_id) REFERENCES catalogs(catalog_id) ON DELETE CASCADE ON UPDATE CASCADE;

-- Gasto por conjunto e dia (dia no fuso da conta). Nunca diminui um gasto já confirmado.
CREATE TABLE IF NOT EXISTS spend_daily (
  adgroup_id text NOT NULL,
  day date NOT NULL,
  advertiser_id text NOT NULL,
  campaign_id text,
  campaign_name text,
  adgroup_name text,
  spend numeric NOT NULL DEFAULT 0,
  impressions bigint NOT NULL DEFAULT 0,
  clicks bigint NOT NULL DEFAULT 0,
  conversions numeric NOT NULL DEFAULT 0,
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (adgroup_id, day)
);
CREATE INDEX IF NOT EXISTS spend_daily_day ON spend_daily(day);

CREATE TABLE IF NOT EXISTS adgroups (
  adgroup_id text PRIMARY KEY,
  advertiser_id text NOT NULL,
  campaign_id text,
  name text,
  status text, -- ENABLE | DISABLE | ...
  paused_by_rule boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Vendas (ID da venda é a chave: webhook repetido não duplica)
CREATE TABLE IF NOT EXISTS sales (
  id text PRIMARY KEY, -- gateway:id_da_venda
  gateway text NOT NULL,
  status text NOT NULL, -- approved | refunded | pending | canceled
  amount numeric NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'BRL',
  campaign_id text,
  adgroup_id text,
  ad_id text,
  utm jsonb,
  ttclid text,
  sold_at timestamptz NOT NULL DEFAULT now(),
  received_at timestamptz NOT NULL DEFAULT now(),
  raw jsonb,
  event_sent boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS sales_adgroup ON sales(adgroup_id, sold_at);
CREATE INDEX IF NOT EXISTS sales_sold ON sales(sold_at);

CREATE TABLE IF NOT EXISTS rule_actions (
  id serial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  adgroup_id text NOT NULL,
  advertiser_id text,
  action text NOT NULL, -- pause | resume
  mode text NOT NULL, -- notify | act
  spend numeric,
  sales int,
  revenue numeric,
  roi numeric,
  reason text,
  ok boolean,
  error text
);

CREATE TABLE IF NOT EXISTS events_log (
  id serial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  level text NOT NULL, -- info | warn | error
  source text NOT NULL,
  message text NOT NULL
);

ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS google_category text;

-- identidade com foto: a que o Kardume criou em cada conta para o nome + foto do modelo
CREATE TABLE IF NOT EXISTS identity_photos (
  advertiser_id text NOT NULL,
  display_name text NOT NULL,
  image_url text NOT NULL,
  identity_id text NOT NULL,
  workspace_id int,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (advertiser_id, display_name, image_url)
);

-- Meta (Facebook e Instagram): conexão por portfólio e ativos liberados (migração 16)
CREATE TABLE IF NOT EXISTS meta_connections (id serial PRIMARY KEY, workspace_id int NOT NULL, business_id text, business_name text NOT NULL DEFAULT '', token_enc text NOT NULL, token_kind text, created_at timestamptz NOT NULL DEFAULT now(), revoked boolean NOT NULL DEFAULT false, last_ok_at timestamptz, last_error text);
CREATE TABLE IF NOT EXISTS meta_accounts (account_id text PRIMARY KEY, workspace_id int NOT NULL, connection_id int REFERENCES meta_connections(id), business_id text, name text NOT NULL DEFAULT '', currency text, timezone text, status int, disable_reason int, has_payment boolean, enabled boolean NOT NULL DEFAULT true, updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS meta_pages (page_id text NOT NULL, workspace_id int NOT NULL, connection_id int REFERENCES meta_connections(id), name text NOT NULL DEFAULT '', instagram_id text, instagram_username text, updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (workspace_id, page_id));
CREATE TABLE IF NOT EXISTS meta_pixels (pixel_id text NOT NULL, workspace_id int NOT NULL, connection_id int REFERENCES meta_connections(id), name text NOT NULL DEFAULT '', last_fired_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (workspace_id, pixel_id));
CREATE TABLE IF NOT EXISTS meta_catalogs (catalog_id text NOT NULL, workspace_id int NOT NULL, connection_id int REFERENCES meta_connections(id), name text NOT NULL DEFAULT '', product_count int, updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (workspace_id, catalog_id));
-- catálogo publicado na Meta (migração 17; feed_reads.platform vem na migração)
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
ALTER TABLE catalog_products ADD COLUMN IF NOT EXISTS meta_synced_at timestamptz;
-- lotes e modelos da Meta (migração 18)
ALTER TABLE templates ADD COLUMN IF NOT EXISTS platform text NOT NULL DEFAULT 'tiktok';
ALTER TABLE batches ADD COLUMN IF NOT EXISTS platform text NOT NULL DEFAULT 'tiktok';
CREATE TABLE IF NOT EXISTS meta_product_sets (workspace_id int NOT NULL, meta_catalog_id text NOT NULL, set_key text NOT NULL, product_set_id text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (workspace_id, meta_catalog_id, set_key));
-- contas e portfólios das duas plataformas (migração 19: visões all_accounts e all_bcs)
