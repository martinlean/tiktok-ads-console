// Aplicação web: site público, autorização do TikTok, API do painel e webhook de vendas.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, tiktokReady } from './config.js';
import { q, one, all, getSetting, setSetting, logEvent } from './db.js';
import { sign, unsign, randomId, encrypt, safeEqual } from './crypto.js';
import { Router, HttpError, send, redirect, readBody, parseCookies, setCookie, serveFile } from './http.js';
import { companyPage, homePage, privacyPage, termsPage, extensionPrivacyPage } from './pages.js';
import { authUrl, exchangeCode, syncConnection } from './services/connections.js';
import { dayIn } from './util.js';
import { importFromCdn, addVideoUrl, listVideos } from './services/creatives.js';
import { planBatch, createBatch, activateBatch, retryErrors, cancelBatch } from './services/bulk.js';
import {
  syncCatalogs, createCatalog, listCatalogs, getCatalog, updateCatalog, deleteCatalog, rotateFeedToken, importProducts, importFromUrl, listProducts,
  upsertProduct, deleteProducts, exportCsv, catalogByFeedToken, pushCatalog, createFeed, createProductSet, syncProductReview,
} from './services/catalog.js';
import { FIELDS, templateCsv, productsCsv } from './services/products.js';
import { planCsvFromInput, planCsvFromBatch } from './services/sheets.js';
import { setStatus } from './services/manage.js';
import { mcpHandler } from './mcp/server.js';
import { recordSale } from './services/sales.js';
import { evaluate, RULE_DEFAULTS } from './services/rules.js';
import { notify } from './services/telegram.js';
import { KINDS, DEFAULT_UTM } from './tiktok/payloads.js';
import { GOOGLE_CATEGORIES, withCatalogDefaults } from './services/google-categories.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const secure = () => config.publicUrl.startsWith('https');
const r = new Router();

/* ---------------- Sessão do administrador ---------------- */
function isAdmin(req) {
  if (req.internal === true) return true; // chamada de dentro do servidor (MCP), já autenticada no /mcp
  const v = unsign(parseCookies(req).sess);
  if (!v) return false;
  const [who, exp] = v.split(':');
  return who === 'admin' && Number(exp) > Date.now();
}
const failed = new Map();
r.on('POST', '/api/login', async (req, res) => {
  const ip = req.headers['x-forwarded-for']?.split(',')[0] || req.socket?.remoteAddress || '?';
  const f = failed.get(ip) || { n: 0, until: 0 };
  if (f.until > Date.now()) throw new HttpError(429, 'muitas tentativas; espere 1 minuto');
  const { password } = await readBody(req);
  if (!config.adminPassword) throw new HttpError(500, 'ADMIN_PASSWORD não configurado no servidor');
  if (!password || !safeEqual(password, config.adminPassword)) {
    f.n++; if (f.n >= 5) { f.until = Date.now() + 60000; f.n = 0; } failed.set(ip, f);
    throw new HttpError(401, 'senha incorreta');
  }
  failed.delete(ip);
  setCookie(res, 'sess', sign(`admin:${Date.now() + 7 * 864e5}`), { maxAge: 7 * 86400, secure: secure() });
  send(res, 200, { ok: true });
}, { public: true });
r.on('POST', '/api/logout', (req, res) => { setCookie(res, 'sess', '', { maxAge: 0, secure: secure() }); send(res, 200, { ok: true }); }, { public: true });
r.on('GET', '/api/me', (req, res) => send(res, 200, { admin: isAdmin(req) }), { public: true });

/* ---------------- Site público ---------------- */
r.on('GET', '/', (req, res) => send(res, 200, companyPage()), { public: true });
r.on('GET', '/console', (req, res) => redirect(res, '/home'), { public: true });
r.on('GET', '/home', (req, res) => send(res, 200, homePage()), { public: true });
r.on('GET', '/privacy', (req, res) => send(res, 200, privacyPage()), { public: true });
r.on('GET', '/terms', (req, res) => send(res, 200, termsPage()), { public: true });
r.on('GET', '/extensao/privacidade', (req, res) => send(res, 200, extensionPrivacyPage()), { public: true });
r.on('GET', '/app', (req, res) => serveFile(res, ROOT, 'app/index.html'), { public: true });
r.on('GET', '/app/:file', (req, res, p) => serveFile(res, ROOT, `app/${p.file}`), { public: true });
r.on('GET', '/catalogo/:file', (req, res, p) => serveFile(res, ROOT, `catalogo/${p.file}`), { public: true });
r.on('GET', '/favicon.ico', (req, res) => serveFile(res, ROOT, 'app/favicon.svg'), { public: true });
// /health?db=1 também testa o banco (sem expor detalhes do erro; ele vai para o log)
r.on('GET', '/health', async (req, res) => {
  if (!new URL(req.url, 'http://x').searchParams.get('db')) return send(res, 200, { ok: true });
  try { await one('SELECT 1 AS ok FROM settings LIMIT 1'); send(res, 200, { ok: true, db: 'ok' }); }
  catch (e) { console.error('health db', e.message); send(res, 503, { ok: false, db: 'erro' }); }
}, { public: true });

/* ---------------- Autorização do TikTok ---------------- */
r.on('GET', '/tiktok/connect', (req, res) => {
  if (!tiktokReady()) throw new HttpError(400, 'Configure TIKTOK_APP_ID e TIKTOK_APP_SECRET (o app precisa estar aprovado).');
  const state = randomId();
  setCookie(res, 'tt_state', state, { maxAge: 600, secure: secure() });
  redirect(res, authUrl(state));
});
r.on('GET', '/tiktok/business/callback', async (req, res) => {
  const url = new URL(req.url, config.publicUrl);
  const code = url.searchParams.get('auth_code') || url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const expected = parseCookies(req).tt_state;
  setCookie(res, 'tt_state', '', { maxAge: 0, secure: secure() });
  if (!code) return send(res, 200, callbackPage('Esta é a rota de retorno da autorização do TikTok. Volte ao painel e clique em "Conectar TikTok".'));
  if (!isAdmin(req)) return send(res, 401, callbackPage('Entre no painel antes de autorizar.'));
  if (!state || !expected || !safeEqual(state, expected)) return send(res, 400, callbackPage('A autorização expirou ou não confere (state). Tente de novo pelo painel.'));
  try {
    const id = await exchangeCode(code);
    redirect(res, `/app#conexoes?nova=${id}`);
  } catch (e) {
    await logEvent('error', 'conexoes', `callback: ${e.message}`);
    send(res, 500, callbackPage(`Não foi possível concluir: ${e.message}`));
  }
}, { public: true });
const callbackPage = (msg) => `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/app/site.css"><main class="doc"><h1>TikTok</h1><p>${msg.replace(/</g, '&lt;')}</p><p><a class="btn" href="/app#conexoes">Ir ao painel</a></p></main>`;

/* ---------------- Situação geral ---------------- */
r.on('GET', '/api/status', async (req, res) => {
  const counts = await one(`SELECT (SELECT count(*) FROM connections WHERE NOT revoked)::int AS connections, (SELECT count(*) FROM accounts)::int AS accounts,
    (SELECT count(*) FROM videos)::int AS videos, (SELECT count(*) FROM templates)::int AS templates,
    (SELECT count(*) FROM batch_items WHERE state IN ('pending','working'))::int AS queue`);
  send(res, 200, {
    tiktok: tiktokReady(), simulator: !config.tiktok.apiBase.includes('business-api.tiktok.com'), apiBase: config.tiktok.apiBase,
    cdn: !!config.cdn.password, telegram: !!config.telegram.token, publicUrl: config.publicUrl, qps: config.tiktok.qps,
    callback: `${config.publicUrl}/tiktok/business/callback`, today: dayIn('America/Sao_Paulo'), kinds: KINDS, defaultUtm: DEFAULT_UTM, ...counts,
  });
});

/* ---------------- Painel ---------------- */
r.on('GET', '/api/overview', async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const today = dayIn('America/Sao_Paulo');
  const from = u.searchParams.get('from') || today, to = u.searchParams.get('to') || from;
  const level = ['account', 'campaign', 'adgroup'].includes(u.searchParams.get('level')) ? u.searchParams.get('level') : 'campaign';
  const key = { account: 'sd.advertiser_id', campaign: 'sd.campaign_id', adgroup: 'sd.adgroup_id' }[level];
  const saleKey = { account: 'm.advertiser_id', campaign: 's.campaign_id', adgroup: 's.adgroup_id' }[level];
  const rows = await all(`
    WITH sp AS (
      SELECT ${key} AS id, max(${level === 'account' ? 'a.name' : level === 'campaign' ? 'sd.campaign_name' : 'sd.adgroup_name'}) AS name,
             max(a.name) AS account, max(a.currency) AS currency, sum(sd.spend) AS spend, sum(sd.impressions) AS impressions, sum(sd.clicks) AS clicks,
             max(sd.read_at) AS read_at, bool_or(g.status = 'ENABLE') AS active, bool_or(g.paused_by_rule) AS paused_by_rule
      FROM spend_daily sd LEFT JOIN accounts a ON a.advertiser_id = sd.advertiser_id LEFT JOIN adgroups g ON g.adgroup_id = sd.adgroup_id
      WHERE sd.day BETWEEN $1 AND $2 GROUP BY 1),
    camp AS (SELECT DISTINCT campaign_id, advertiser_id FROM spend_daily WHERE campaign_id IS NOT NULL),
    sl AS (
      SELECT ${saleKey} AS id, count(*) FILTER (WHERE s.status='approved') AS sales, COALESCE(sum(s.amount) FILTER (WHERE s.status='approved'), 0) AS revenue,
             count(*) FILTER (WHERE s.status='refunded') AS refunds
      FROM sales s LEFT JOIN camp m ON m.campaign_id = s.campaign_id
      WHERE (s.sold_at AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN $1 AND $2 AND ${saleKey} IS NOT NULL GROUP BY 1)
    SELECT COALESCE(sp.id, sl.id) AS id, sp.name, sp.account, sp.currency, COALESCE(sp.spend,0) AS spend, COALESCE(sp.impressions,0) AS impressions,
           COALESCE(sp.clicks,0) AS clicks, sp.read_at, sp.active, sp.paused_by_rule,
           COALESCE(sl.sales,0)::int AS sales, COALESCE(sl.revenue,0) AS revenue, COALESCE(sl.refunds,0)::int AS refunds
    FROM sp FULL JOIN sl ON sl.id = sp.id ORDER BY COALESCE(sp.spend,0) DESC LIMIT 500`, [from, to]);
  const totals = await one(`SELECT
      (SELECT COALESCE(sum(spend),0) FROM spend_daily WHERE day BETWEEN $1 AND $2) AS spend,
      (SELECT count(*) FROM sales WHERE status='approved' AND (sold_at AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN $1 AND $2)::int AS sales,
      (SELECT COALESCE(sum(amount),0) FROM sales WHERE status='approved' AND (sold_at AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN $1 AND $2) AS revenue,
      (SELECT count(*) FROM sales WHERE status='approved' AND adgroup_id IS NULL AND (sold_at AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN $1 AND $2)::int AS unattributed,
      (SELECT max(read_at) FROM spend_daily) AS last_read`, [from, to]);
  const series = await all(`SELECT d::date AS day,
      (SELECT COALESCE(sum(spend),0) FROM spend_daily WHERE day = d::date) AS spend,
      (SELECT COALESCE(sum(amount),0) FROM sales WHERE status='approved' AND (sold_at AT TIME ZONE 'America/Sao_Paulo')::date = d::date) AS revenue
    FROM generate_series($1::date - 13, $2::date, interval '1 day') d ORDER BY 1`, [to, to]);
  send(res, 200, { from, to, level, rows, totals, series });
});

/* ---------------- Conexões e contas ---------------- */
r.on('GET', '/api/connections', async (req, res) => send(res, 200, {
  connections: await all('SELECT id, label, created_at, revoked, last_ok_at, last_error FROM connections ORDER BY id'),
  bcs: await all('SELECT bc_id, name, connection_id, removed FROM bcs ORDER BY name'),
  accounts: await all('SELECT * FROM accounts ORDER BY name'),
}));
r.on('POST', '/api/connections/:id/sync', async (req, res, p) => { await syncConnection(Number(p.id), { force: true }); send(res, 200, { ok: true }); });
r.on('POST', '/api/connections/:id/revoke', async (req, res, p) => {
  await q(`UPDATE connections SET revoked = true, token_enc = '' WHERE id = $1`, [p.id]);
  await logEvent('info', 'conexoes', `conexão #${p.id} removida (token apagado)`);
  send(res, 200, { ok: true });
});
r.on('PATCH', '/api/accounts/:id', async (req, res, p) => {
  const b = await readBody(req);
  await q('UPDATE accounts SET enabled = $2 WHERE advertiser_id = $1', [p.id, !!b.enabled]);
  send(res, 200, { ok: true });
});

// Conta manual: só para montar a planilha de campanhas antes da API (não sobe nada pelo console)
r.on('POST', '/api/accounts', async (req, res) => {
  const b = await readBody(req);
  const id = String(b.advertiser_id || '').replace(/\D/g, '');
  if (!id) throw new HttpError(400, 'informe o ID da conta de anúncio (números)');
  const ex = await one('SELECT connection_id FROM accounts WHERE advertiser_id=$1', [id]);
  if (ex?.connection_id) throw new HttpError(400, 'essa conta já está conectada pelo TikTok');
  send(res, 200, await one(`INSERT INTO accounts(advertiser_id, name, currency, timezone, status) VALUES ($1,$2,$3,$4,'MANUAL')
    ON CONFLICT (advertiser_id) DO UPDATE SET name=$2, currency=$3, timezone=$4 RETURNING *`,
  [id, String(b.name || id).trim(), String(b.currency || 'BRL').toUpperCase(), b.timezone || 'America/Sao_Paulo']));
});
r.on('DELETE', '/api/accounts/:id', async (req, res, p) => {
  const r2 = await q('DELETE FROM accounts WHERE advertiser_id=$1 AND connection_id IS NULL', [p.id]);
  if (!r2.rowCount) throw new HttpError(400, 'só contas manuais podem ser removidas (as conectadas vêm do TikTok)');
  send(res, 200, { ok: true });
});

/* ---------------- Criativos ---------------- */
r.on('GET', '/api/videos', async (req, res) => send(res, 200, await listVideos()));
r.on('POST', '/api/videos/import-cdn', async (req, res) => send(res, 200, await importFromCdn()));
r.on('POST', '/api/videos', async (req, res) => {
  const b = await readBody(req);
  const urls = String(b.urls || b.url || '').split(/\s+/).filter(Boolean);
  const out = [];
  for (const url of urls) out.push(await addVideoUrl(url, urls.length === 1 ? b.name : undefined));
  send(res, 200, out);
});
r.on('DELETE', '/api/videos/:id', async (req, res, p) => { await q('DELETE FROM videos WHERE id=$1', [p.id]); send(res, 200, { ok: true }); });

/* ---------------- Modelos ---------------- */
r.on('GET', '/api/templates', async (req, res) => send(res, 200, await all('SELECT * FROM templates ORDER BY updated_at DESC')));
r.on('POST', '/api/templates', async (req, res) => {
  const b = await readBody(req);
  if (!KINDS[b.kind]) throw new HttpError(400, 'tipo de modelo inválido');
  if (!b.name) throw new HttpError(400, 'dê um nome ao modelo');
  send(res, 200, await one('INSERT INTO templates(name, kind, config) VALUES ($1,$2,$3) RETURNING *', [b.name, b.kind, JSON.stringify(b.config || {})]));
});
r.on('PUT', '/api/templates/:id', async (req, res, p) => {
  const b = await readBody(req);
  if (!KINDS[b.kind]) throw new HttpError(400, 'tipo de modelo inválido');
  send(res, 200, await one('UPDATE templates SET name=$2, kind=$3, config=$4, updated_at=now() WHERE id=$1 RETURNING *', [p.id, b.name, b.kind, JSON.stringify(b.config || {})]));
});
r.on('DELETE', '/api/templates/:id', async (req, res, p) => { await q('DELETE FROM templates WHERE id=$1', [p.id]); send(res, 200, { ok: true }); });

/* ---------------- Subida em massa ---------------- */
r.on('POST', '/api/batches/preview', async (req, res) => send(res, 200, await planBatch(await readBody(req))));
r.on('POST', '/api/batches', async (req, res) => send(res, 200, await createBatch(await readBody(req))));
r.on('GET', '/api/batches', async (req, res) => send(res, 200, await all(`
  SELECT b.id, b.name, b.kind, b.status, b.created_at, b.activated_at, t.name AS template,
    count(i.*)::int AS total, count(*) FILTER (WHERE i.state='done')::int AS done, count(*) FILTER (WHERE i.state='error')::int AS errors,
    count(*) FILTER (WHERE i.state IN ('pending','working'))::int AS open,
    COALESCE(sum((i.review->>'pending')::int), 0)::int AS in_review
  FROM batches b LEFT JOIN templates t ON t.id=b.template_id LEFT JOIN batch_items i ON i.batch_id=b.id
  GROUP BY b.id, t.name ORDER BY b.id DESC LIMIT 100`)));
r.on('GET', '/api/batches/:id', async (req, res, p) => send(res, 200, {
  batch: await one('SELECT * FROM batches WHERE id=$1', [p.id]),
  items: await all(`SELECT i.*, a.name AS account FROM batch_items i LEFT JOIN accounts a ON a.advertiser_id=i.advertiser_id WHERE batch_id=$1 ORDER BY seq`, [p.id]),
}));
r.on('POST', '/api/batches/:id/activate', async (req, res, p) => send(res, 200, await activateBatch(Number(p.id), await readBody(req))));
r.on('POST', '/api/batches/:id/retry', async (req, res, p) => { await retryErrors(Number(p.id)); send(res, 200, { ok: true }); });
r.on('POST', '/api/batches/:id/cancel', async (req, res, p) => { await cancelBatch(Number(p.id)); send(res, 200, { ok: true }); });

/* ---------------- Catálogos ---------------- */
const csvFile = (res, name, csv) => send(res, 200, csv, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name.replace(/[^\w.-]+/g, '_')}"` });
const qs = (req) => new URL(req.url, 'http://x').searchParams;
r.on('GET', '/api/catalogs', async (req, res) => {
  const bc = qs(req).get('bc_id');
  if (bc && qs(req).get('sync')) await syncCatalogs(bc);
  send(res, 200, { catalogs: await listCatalogs(bc), sets: await all('SELECT * FROM product_sets ORDER BY name') });
});
r.on('GET', '/api/catalogs/fields', async (req, res) => send(res, 200, FIELDS));
r.on('GET', '/api/catalogs/google-categories', async (req, res) => send(res, 200, GOOGLE_CATEGORIES));
r.on('GET', '/api/catalogs/template.csv', async (req, res) => csvFile(res, 'modelo-catalogo-tiktok.csv', templateCsv(qs(req).get('currency') || 'BRL')));
r.on('POST', '/api/catalogs', async (req, res) => send(res, 200, { catalog_id: await createCatalog(await readBody(req)) }));
r.on('GET', '/api/catalogs/:id', async (req, res, p) => send(res, 200, { ...(await getCatalog(p.id)), sets: await all('SELECT * FROM product_sets WHERE catalog_id=$1 ORDER BY name', [p.id]) }));
r.on('PATCH', '/api/catalogs/:id', async (req, res, p) => send(res, 200, await updateCatalog(p.id, await readBody(req))));
r.on('DELETE', '/api/catalogs/:id', async (req, res, p) => send(res, 200, await deleteCatalog(p.id)));
r.on('POST', '/api/catalogs/:id/feed-token', async (req, res, p) => send(res, 200, await rotateFeedToken(p.id)));
r.on('GET', '/api/catalogs/:id/products', async (req, res, p) => {
  const u = qs(req);
  send(res, 200, await listProducts(p.id, { status: u.get('status'), review: u.get('review'), search: u.get('q'), limit: u.get('limit'), offset: u.get('offset') }));
});
// Importa: { csv | text (CSV, TSV, XML) | products[] | url, mode: upsert|replace, send: true envia ao TikTok se o catálogo estiver ligado }
r.on('POST', '/api/catalogs/:id/products', async (req, res, p) => {
  const b = await readBody(req, 20 * 1024 * 1024);
  const report = b.url ? await importFromUrl(p.id, b) : await importProducts(p.id, b);
  const cat = await getCatalog(p.id);
  if (b.send && cat.bc_id && report.valid) report.push = await pushCatalog(p.id);
  send(res, 200, report);
});
r.on('PUT', '/api/catalogs/:id/products/:sku', async (req, res, p) => send(res, 200, await upsertProduct(p.id, p.sku, await readBody(req))));
r.on('DELETE', '/api/catalogs/:id/products/:sku', async (req, res, p) => send(res, 200, await deleteProducts(p.id, { sku_ids: [p.sku] })));
r.on('POST', '/api/catalogs/:id/products/delete', async (req, res, p) => send(res, 200, await deleteProducts(p.id, await readBody(req))));
r.on('GET', '/api/catalogs/:id/export.csv', async (req, res, p) => {
  const { catalog, csv } = await exportCsv(p.id, { includeInvalid: !!qs(req).get('all') });
  csvFile(res, `catalogo-${catalog.name}.csv`, csv);
});
r.on('POST', '/api/catalogs/:id/push', async (req, res, p) => send(res, 200, await pushCatalog(p.id, await readBody(req))));
r.on('POST', '/api/catalogs/:id/review', async (req, res, p) => send(res, 200, await syncProductReview(p.id)));
r.on('POST', '/api/catalogs/:id/feed', async (req, res, p) => send(res, 200, await createFeed(p.id, await readBody(req))));
r.on('POST', '/api/catalogs/:id/sets', async (req, res, p) => send(res, 200, { product_set_id: await createProductSet(p.id, await readBody(req)) }));
// Link público do feed (o TikTok baixa daqui). Só produtos válidos.
r.on('GET', '/feeds/:file', async (req, res, p) => {
  const token = p.file.replace(/\.(csv|txt)$/i, '');
  const cat = token.length >= 16 ? await catalogByFeedToken(token) : null;
  if (!cat) throw new HttpError(404, 'feed não encontrado');
  const rows = await all('SELECT data FROM catalog_products WHERE catalog_id=$1 AND valid ORDER BY sku_id', [cat.catalog_id]);
  send(res, 200, productsCsv(rows.map((x) => withCatalogDefaults(x.data, cat)), cat.currency || 'BRL'), { 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'public, max-age=300', 'X-Robots-Tag': 'noindex' });
}, { public: true });

/* ---------------- Gestão (ligar/pausar) e planilha de campanhas ---------------- */
r.on('POST', '/api/status-update', async (req, res) => send(res, 200, await setStatus(await readBody(req))));
r.on('GET', '/api/adgroups', async (req, res) => {
  const u = qs(req), args = [dayIn('America/Sao_Paulo')], where = [];
  if (u.get('advertiser_id')) { args.push(u.get('advertiser_id')); where.push(`g.advertiser_id=$${args.length}`); }
  if (u.get('campaign_id')) { args.push(u.get('campaign_id')); where.push(`g.campaign_id=$${args.length}`); }
  send(res, 200, await all(`SELECT g.*, a.name AS account, COALESCE(sd.spend,0) AS spend_today FROM adgroups g LEFT JOIN accounts a ON a.advertiser_id=g.advertiser_id
    LEFT JOIN spend_daily sd ON sd.adgroup_id=g.adgroup_id AND sd.day=$1 ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY a.name, g.name LIMIT 1000`, args));
});
r.on('POST', '/api/batches/plan.csv', async (req, res) => { const r2 = await planCsvFromInput(await readBody(req)); csvFile(res, 'plano-campanhas.csv', r2.csv); });
r.on('GET', '/api/batches/:id/plan.csv', async (req, res, p) => { const r2 = await planCsvFromBatch(Number(p.id)); csvFile(res, `lote-${p.id}-${r2.name}.csv`, r2.csv); });

/* ---------------- MCP (Claude) ---------------- */
// URL para o conector do Claude: /mcp/<MCP_TOKEN>. Também aceita /mcp com Authorization: Bearer <MCP_TOKEN>.
r.on('*', '/mcp/:token', (req, res, p) => mcpHandler(req, res, p.token, handler), { public: true });
r.on('*', '/mcp', (req, res) => mcpHandler(req, res, (req.headers.authorization || '').replace(/^Bearer\s+/i, ''), handler), { public: true });

/* ---------------- Vendas ---------------- */
r.on('GET', '/api/sales', async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const f = u.searchParams.get('filter');
  const where = f === 'unattributed' ? `WHERE adgroup_id IS NULL AND status='approved'` : f === 'refunded' ? `WHERE status='refunded'` : '';
  send(res, 200, await all(`SELECT id, gateway, status, amount, currency, campaign_id, adgroup_id, ad_id, utm, sold_at, received_at, event_sent FROM sales ${where} ORDER BY sold_at DESC LIMIT 300`));
});
r.on('GET', '/api/gateways', async (req, res) => {
  const g = await getSetting('gateways', { list: [] });
  send(res, 200, g.list.map((x) => ({ ...x, url: `${config.publicUrl}/webhooks/sales/${x.key}?s=${x.secret}` })));
});
r.on('POST', '/api/gateways', async (req, res) => {
  const b = await readBody(req);
  const key = String(b.key || b.name || '').toLowerCase().replace(/[^a-z0-9-]/g, '');
  if (!key) throw new HttpError(400, 'nome do gateway inválido');
  const g = await getSetting('gateways', { list: [] });
  const prev = g.list.find((x) => x.key === key);
  const item = { key, name: b.name || key, cents: !!b.cents, currency: b.currency || 'BRL', secret: prev?.secret || randomId(18) };
  g.list = [...g.list.filter((x) => x.key !== key), item];
  await setSetting('gateways', g);
  send(res, 200, { ...item, url: `${config.publicUrl}/webhooks/sales/${key}?s=${item.secret}` });
});
r.on('DELETE', '/api/gateways/:key', async (req, res, p) => {
  const g = await getSetting('gateways', { list: [] });
  g.list = g.list.filter((x) => x.key !== p.key);
  await setSetting('gateways', g);
  send(res, 200, { ok: true });
});
r.on('POST', '/webhooks/sales/:key', async (req, res, p) => {
  const g = (await getSetting('gateways', { list: [] })).list.find((x) => x.key === p.key);
  if (!g) throw new HttpError(404, 'gateway não cadastrado');
  const given = new URL(req.url, 'http://x').searchParams.get('s') || req.headers['x-webhook-secret'] || '';
  if (!safeEqual(given, g.secret)) throw new HttpError(401, 'segredo inválido');
  const body = await readBody(req);
  try {
    const s = await recordSale(g.key, body, g);
    send(res, 200, { ok: true, id: s.id, status: s.status, attributed: !!s.adgroup_id, duplicate: s.duplicate });
  } catch (e) {
    await logEvent('warn', 'webhook', `${g.key}: ${e.message}`);
    throw new HttpError(400, e.message);
  }
}, { public: true });

/* ---------------- Regras ---------------- */
r.on('GET', '/api/rules', async (req, res) => {
  const { settings, decisions } = await evaluate();
  send(res, 200, { settings, decisions, actions: await all('SELECT ra.*, g.name AS adgroup_name, a.name AS account FROM rule_actions ra LEFT JOIN adgroups g ON g.adgroup_id = ra.adgroup_id LEFT JOIN accounts a ON a.advertiser_id = g.advertiser_id ORDER BY ra.at DESC LIMIT 200') });
});
r.on('PUT', '/api/rules', async (req, res) => {
  const b = await readBody(req);
  const cur = await getSetting('rules', RULE_DEFAULTS);
  const next = { ...cur };
  for (const k of Object.keys(RULE_DEFAULTS)) if (k in b) next[k] = typeof RULE_DEFAULTS[k] === 'number' ? Number(b[k]) : b[k];
  if (!['notify', 'act'].includes(next.mode)) next.mode = 'notify';
  await setSetting('rules', next);
  await logEvent('info', 'regra', `ajustes da regra alterados: pausar ${next.pause_enabled ? 'ligado' : 'desligado'}, religar ${next.resume_enabled ? 'ligado' : 'desligado'}, modo ${next.mode}`);
  send(res, 200, next);
});

/* ---------------- Ajustes ---------------- */
r.on('GET', '/api/settings', async (req, res) => {
  const ev = await getSetting('events', { enabled: false });
  send(res, 200, {
    telegram: await getSetting('telegram', { enabled: true, chat_id: config.telegram.chatId }),
    events: { enabled: !!ev.enabled, pixel_code: ev.pixel_code || '', test_event_code: ev.test_event_code || '', has_token: !!ev.token_enc },
  });
});
r.on('PUT', '/api/settings', async (req, res) => {
  const b = await readBody(req);
  if (b.telegram) await setSetting('telegram', { enabled: b.telegram.enabled !== false, chat_id: String(b.telegram.chat_id || '') });
  if (b.events) {
    const cur = await getSetting('events', {});
    await setSetting('events', {
      enabled: !!b.events.enabled, pixel_code: String(b.events.pixel_code || ''), test_event_code: String(b.events.test_event_code || ''),
      token_enc: b.events.token ? encrypt(b.events.token) : cur.token_enc || null,
    });
  }
  send(res, 200, { ok: true });
});
r.on('POST', '/api/telegram/test', async (req, res) => send(res, 200, { ok: await notify('✅ Teste do Console TikTok: alertas funcionando.') }));
r.on('GET', '/api/events', async (req, res) => send(res, 200, await all('SELECT * FROM events_log ORDER BY id DESC LIMIT 200')));

/* ---------------- Entrada ---------------- */
// Na Vercel o rewrite manda o caminho original em ?__p= (veja vercel.json); aqui ele é restaurado
export function restoreUrl(req) {
  const u = new URL(req.url, 'http://x');
  const p = u.searchParams.get('__p');
  if (p === null) return;
  u.searchParams.delete('__p');
  const qs = u.searchParams.toString();
  req.url = `/${p.replace(/^\/+/, '')}${qs ? `?${qs}` : ''}`;
}

export async function handler(req, res) {
  restoreUrl(req);
  const url = new URL(req.url, 'http://x');
  try {
    const m = r.match(req.method, url.pathname);
    if (!m) throw new HttpError(404, `não encontrado: ${url.pathname}`);
    if (!m.opts.public && !isAdmin(req)) {
      if (url.pathname.startsWith('/api/')) throw new HttpError(401, 'entre no painel');
      return redirect(res, '/app');
    }
    await m.handler(req, res, m.params);
  } catch (e) {
    const status = e.status || 500;
    if (status >= 500) console.error(req.method, url.pathname, e);
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/webhooks/') || url.pathname.startsWith('/mcp')) send(res, status, { error: e.message });
    else send(res, status, `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/app/site.css"><main class="doc"><h1>${status}</h1><p>${String(e.message).replace(/</g, '&lt;')}</p></main>`);
  }
}
