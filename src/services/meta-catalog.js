// Catálogo do Kardume na Meta, por feed: a Meta relê o link do Kardume (formato da Meta) de hora em hora, uma vez
// por dia ou fica parada. Nada é enviado produto a produto. Também liga o pixel ao catálogo e lê a aprovação de
// cada produto. Campos marcados CONFERIR: validar no primeiro teste real com o app da Meta.
import { q, one, all, logEvent } from '../db.js';
import { mget, mgetAll, mpost, mdelete, MetaError } from '../meta/client.js';
import { metaToken } from './meta.js';
import { getCatalog, metaFeedUrl } from './catalog.js';
import { ws } from '../tenant.js';

const fail = (msg, status = 400) => Object.assign(new Error(msg), { status });
const clean = (e) => String(e?.message || e).replace(/^Meta -?[\d?]+:\s*/, '');

// Hora de Brasília (sem horário de verão, UTC−3) → hora no fuso do Pacífico, que a Meta usa na agenda do feed
export function brToPacific(hour, at = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', timeZoneName: 'shortOffset' }).formatToParts(at);
  const off = Number((parts.find((p) => p.type === 'timeZoneName')?.value || 'GMT-8').replace('GMT', '')) || -8;
  return (((hour + 3 + off) % 24) + 24) % 24;
}

async function catAndToken(catalogId) {
  const cat = await getCatalog(catalogId);
  if (!cat.meta_catalog_id || !cat.meta_connection_id) throw fail('este catálogo ainda não foi publicado na Meta');
  return { cat, token: await metaToken(cat.meta_connection_id) };
}

const schedule = (cat) => {
  const daily = cat.meta_feed_every === 'DAILY';
  return { interval: daily ? 'DAILY' : 'HOURLY', url: metaFeedUrl(cat), ...(daily ? { hour: brToPacific(Number(cat.meta_feed_hour) || 0) } : {}) };
};
const feedInfo = (f = {}) => ({ name: f.name || null, interval: f.schedule?.interval || null, products: f.product_count ?? f.latest_upload?.num_detected_items ?? null,
  last_upload_at: f.latest_upload?.end_time || null, upload_errors: f.latest_upload?.error_count ?? null });

/**
 * Publica um catálogo do Kardume na Meta. connection_id = portfólio; meta_catalog_id = catálogo que já existe na Meta
 * (os produtos dele passam a ser os do feed) ou vazio para criar um novo no portfólio.
 */
export async function publishToMeta(catalogId, { connection_id, meta_catalog_id } = {}) {
  const cat = await getCatalog(catalogId);
  if (cat.meta_catalog_id) return ensureMetaFeed(catalogId);
  const conn = await one('SELECT * FROM meta_connections WHERE workspace_id=$1 AND id=$2 AND NOT revoked', [ws(), Number(connection_id) || 0]);
  if (!conn) throw fail('escolha o portfólio da Meta');
  const token = await metaToken(conn.id);
  let target = String(meta_catalog_id || '').trim();
  if (target) {
    const known = await one('SELECT name FROM meta_catalogs WHERE workspace_id=$1 AND catalog_id=$2', [ws(), target]);
    if (!known) throw fail('esse catálogo não está entre os liberados na conexão com a Meta');
    const used = await one('SELECT name FROM catalogs WHERE workspace_id=$1 AND meta_catalog_id=$2 AND catalog_id <> $3', [ws(), target, cat.catalog_id]);
    if (used) throw fail(`esse catálogo da Meta já recebe o feed do catálogo "${used.name}"`);
  } else {
    if (!conn.business_id) throw fail('a conexão não trouxe o portfólio: use um catálogo que já existe na Meta');
    const r = await mpost(`${conn.business_id}/owned_product_catalogs`, { name: cat.name, vertical: 'commerce' }, { token, retries: 0 });
    target = String(r.id);
    await q(`INSERT INTO meta_catalogs(catalog_id, workspace_id, connection_id, name, product_count) VALUES ($1,$2,$3,$4,0) ON CONFLICT (workspace_id, catalog_id) DO NOTHING`, [target, ws(), conn.id, cat.name]);
  }
  await q('UPDATE catalogs SET meta_catalog_id=$2, meta_connection_id=$3, meta_feed_id=NULL, meta_feed_status=NULL WHERE catalog_id=$1', [cat.catalog_id, target, conn.id]);
  await logEvent('info', 'catalogo', `${cat.name}: publicado na Meta (${meta_catalog_id ? 'catálogo existente' : 'catálogo novo'} ${target})`, 'meta.catalogo_publicado', { catalog_id: cat.catalog_id, catalog: cat.name, meta_catalog_id: target });
  return ensureMetaFeed(cat.catalog_id);
}

// Cadastra o feed agendado (uma vez). Sem produto válido, espera o primeiro. Parado de propósito: não volta sozinho.
export async function ensureMetaFeed(catalogId) {
  const { cat, token } = await catAndToken(catalogId);
  if (cat.meta_feed_id) return { feed_id: cat.meta_feed_id, created: false };
  if (cat.meta_feed_every === 'OFF') return { off: true };
  if (!cat.valid) {
    await q('UPDATE catalogs SET meta_feed_status=$2 WHERE catalog_id=$1', [cat.catalog_id, JSON.stringify({ waiting: true, at: new Date().toISOString() })]);
    return { waiting: true };
  }
  try {
    const r = await mpost(`${cat.meta_catalog_id}/product_feeds`, { name: `Kardume · ${cat.name}`.slice(0, 100), schedule: schedule(cat) }, { token, retries: 0 });
    const feedId = String(r.id || '');
    if (!feedId) throw new Error('a Meta não devolveu o ID do feed');
    await q('UPDATE catalogs SET meta_feed_id=$2, meta_feed_status=$3, meta_feed_checked_at=now() WHERE catalog_id=$1', [cat.catalog_id, feedId, JSON.stringify({ at: new Date().toISOString() })]);
    await logEvent('info', 'catalogo', `${cat.name}: feed cadastrado na Meta (relê o link do Kardume ${cat.meta_feed_every === 'DAILY' ? 'uma vez por dia' : 'de hora em hora'})`, 'meta.feed', { catalog_id: cat.catalog_id, catalog: cat.name, feed_id: feedId });
    return { feed_id: feedId, created: true };
  } catch (e) {
    await q('UPDATE catalogs SET meta_feed_status=$2, meta_feed_checked_at=now() WHERE catalog_id=$1', [cat.catalog_id, JSON.stringify({ error: clean(e), at: new Date().toISOString() })]);
    await logEvent('warn', 'catalogo', `${cat.name}: a Meta recusou o feed (${clean(e)})`, 'meta.feed_falhou', { catalog_id: cat.catalog_id, catalog: cat.name, error: clean(e) });
    throw fail(`a Meta recusou o feed: ${clean(e)}`, 502);
  }
}
export const tryEnsureMetaFeed = (catalogId) => ensureMetaFeed(catalogId).catch(() => null);

// Frequência: HOURLY, DAILY (hora de Brasília) ou OFF (apaga o feed na Meta; os produtos lá ficam como na última leitura)
export async function setMetaFeedSchedule(catalogId, { every, hour } = {}) {
  const { cat, token } = await catAndToken(catalogId);
  every = String(every || '').toUpperCase();
  if (!['HOURLY', 'DAILY', 'OFF'].includes(every)) throw fail('frequência: HOURLY, DAILY ou OFF');
  const h = hour === undefined || hour === null || hour === '' ? cat.meta_feed_hour : Number(hour);
  if (!Number.isInteger(h) || h < 0 || h > 23) throw fail('hora de 0 a 23');
  if (every === 'OFF') {
    if (cat.meta_feed_id) await mdelete(cat.meta_feed_id, {}, { token, retries: 0 });
    await q(`UPDATE catalogs SET meta_feed_every='OFF', meta_feed_hour=$2, meta_feed_id=NULL, meta_feed_status=$3, meta_feed_checked_at=now() WHERE catalog_id=$1`, [cat.catalog_id, h, JSON.stringify({ off: true, at: new Date().toISOString() })]);
  } else {
    await q('UPDATE catalogs SET meta_feed_every=$2, meta_feed_hour=$3 WHERE catalog_id=$1', [cat.catalog_id, every, h]);
    if (cat.meta_feed_id) await mpost(cat.meta_feed_id, { schedule: schedule({ ...cat, meta_feed_every: every, meta_feed_hour: h }) }, { token, retries: 0 });
    else await ensureMetaFeed(cat.catalog_id);
  }
  const label = every === 'OFF' ? 'parado' : every === 'DAILY' ? `uma vez por dia às ${String(h).padStart(2, '0')}h` : 'de hora em hora';
  await logEvent('info', 'catalogo', `${cat.name}: a Meta relê o feed ${label}`, 'meta.feed_frequencia', { catalog_id: cat.catalog_id, catalog: cat.name, every, hour: every === 'DAILY' ? h : null });
  return getCatalog(cat.catalog_id);
}

/* ---------------- Pixel do catálogo na Meta ---------------- */
export async function metaCatalogPixels(catalogId) {
  const { cat, token } = await catAndToken(catalogId);
  const r = await mgetAll(`${cat.meta_catalog_id}/external_event_sources`, { fields: 'id,name' }, { token });
  const ids = r.map((x) => String(x.id));
  const known = await all('SELECT pixel_id, name, last_fired_at FROM meta_pixels WHERE workspace_id=$1 ORDER BY name', [ws()]);
  return {
    bound: ids.map((id) => ({ id, name: known.find((p) => p.pixel_id === id)?.name || r.find((x) => String(x.id) === id)?.name || null })),
    options: known.filter((p) => !ids.includes(p.pixel_id)).map((p) => ({ id: p.pixel_id, name: p.name, last_fired_at: p.last_fired_at })),
  };
}
export async function bindMetaPixel(catalogId, { pixel_id } = {}) {
  const { cat, token } = await catAndToken(catalogId);
  const px = await one('SELECT pixel_id, name FROM meta_pixels WHERE workspace_id=$1 AND pixel_id=$2', [ws(), String(pixel_id || '')]);
  if (!px) throw fail('esse pixel não está entre os liberados na conexão com a Meta');
  const cur = await metaCatalogPixels(catalogId);
  if (cur.bound.some((b) => b.id === px.pixel_id)) return cur;
  // a lista enviada inclui os que já estavam, para não desligar nenhum (CONFERIR formato)
  await mpost(`${cat.meta_catalog_id}/external_event_sources`, { external_event_sources: [...cur.bound.map((b) => b.id), px.pixel_id] }, { token, retries: 0 });
  await logEvent('info', 'catalogo', `${cat.name}: pixel ${px.name} ligado ao catálogo na Meta`, 'meta.pixel_ligado', { catalog_id: cat.catalog_id, catalog: cat.name, pixel_id: px.pixel_id });
  return metaCatalogPixels(catalogId);
}

/* ---------------- Aprovação dos produtos na Meta ---------------- */
const META_REVIEW = { approved: 'approved', rejected: 'rejected', outdated: 'outdated', pending: 'processing', no_review: 'processing' };
export const META_REVIEW_LABEL = { approved: 'aprovado na Meta', rejected: 'reprovado na Meta', outdated: 'desatualizado (a Meta vai olhar de novo)', processing: 'em análise na Meta', unavailable: 'fora de estoque na Meta', not_read: 'esperando a Meta ler o feed' };
const num = (v) => { const m = String(v ?? '').replace(/[^\d.,]/g, '').replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'); return m ? Number(m) : null; };

export async function syncMetaReview(catalogId, { quiet = false } = {}) {
  const { cat, token } = await catAndToken(catalogId);
  const base = 'retailer_id,review_status,availability,price,sale_price,name';
  let items;
  try { items = await mgetAll(`${cat.meta_catalog_id}/products`, { fields: `${base},errors` }, { token }, 50000); }
  catch (e) { if (!(e instanceof MetaError) || e.code !== 100) throw e; items = await mgetAll(`${cat.meta_catalog_id}/products`, { fields: base }, { token }, 50000); }
  const seen = new Map(items.map((p) => [String(p.retailer_id), p]));
  const rows = await all('SELECT sku_id, valid, data, meta_synced_at FROM catalog_products WHERE catalog_id=$1', [cat.catalog_id]);
  const count = { approved: 0, rejected: 0, outdated: 0, processing: 0, unavailable: 0, not_read: 0 };
  const problems = [];
  for (const r of rows) {
    if (!r.valid) continue;
    const p = seen.get(r.sku_id);
    let status, info = {};
    if (!p) status = 'not_read';
    else {
      status = /out.?of.?stock/i.test(p.availability || '') ? 'unavailable' : META_REVIEW[String(p.review_status || 'pending').toLowerCase()] || 'processing';
      const reasons = (p.errors || []).map((x) => x.description || x.title || x.message || String(x)).filter(Boolean);
      info = { reasons, availability: p.availability || null };
      if (status === 'rejected') problems.push({ sku_id: r.sku_id, title: r.data.title, reasons });
    }
    count[status]++;
    // a Meta já tem a versão atual? (nome e preço iguais): conta como lido
    const current = p && String(p.name || '').trim() === String(r.data.title || '').slice(0, 200).trim() && (num(p.price) == null || num(p.price) === Number(r.data.price));
    await q(`UPDATE catalog_products SET meta_review_status=$3, meta_review_info=$4, meta_first_seen_at = CASE WHEN $5 THEN COALESCE(meta_first_seen_at, now()) ELSE meta_first_seen_at END,
        meta_synced_at = CASE WHEN $6 THEN COALESCE(meta_synced_at, now()) ELSE meta_synced_at END WHERE catalog_id=$1 AND sku_id=$2`,
    [cat.catalog_id, r.sku_id, status, JSON.stringify({ ...info, label: META_REVIEW_LABEL[status] }), !!p, !!current]);
  }
  const summary = { checked_at: new Date().toISOString(), in_meta: seen.size, ...count, problems: problems.slice(0, 50) };
  await q('UPDATE catalogs SET meta_review_summary=$2, meta_review_checked_at=now() WHERE catalog_id=$1', [cat.catalog_id, JSON.stringify(summary)]);
  if (!quiet) await logEvent('info', 'catalogo', `${cat.name}: aprovação na Meta · ${count.approved} aprovado(s), ${count.rejected} reprovado(s), ${count.processing + count.outdated} em análise`, 'meta.aprovacao', { catalog_id: cat.catalog_id, catalog: cat.name, ...count });
  return { catalog_id: cat.catalog_id, name: cat.name, ...summary };
}

// Worker: feed que faltou, situação do feed (a cada 30 min) e aprovação (15 min enquanto houver pendência; 3 h se não)
export async function syncMetaCatalogs({ max = 6 } = {}) {
  const cats = await all(`SELECT c.catalog_id, c.name, c.meta_feed_id, c.meta_feed_every, c.meta_connection_id,
      (c.meta_feed_checked_at IS NULL OR c.meta_feed_checked_at < now() - interval '30 minutes') AS feed_due,
      (c.meta_review_checked_at IS NULL OR c.meta_review_checked_at < now() - interval '3 hours'
        OR (c.meta_review_checked_at < now() - interval '15 minutes' AND EXISTS (SELECT 1 FROM catalog_products p WHERE p.catalog_id = c.catalog_id AND p.valid
          AND (p.meta_synced_at IS NULL OR p.meta_review_status IN ('processing','outdated'))))) AS review_due
    FROM catalogs c JOIN meta_connections m ON m.id = c.meta_connection_id AND NOT m.revoked
    WHERE c.workspace_id=$1 AND c.meta_catalog_id IS NOT NULL ORDER BY c.meta_review_checked_at NULLS FIRST LIMIT $2`, [ws(), max]);
  const out = { feeds: 0, reviewed: [] };
  for (const c of cats) {
    try {
      if (c.feed_due && c.meta_feed_every !== 'OFF') {
        if (!c.meta_feed_id) await ensureMetaFeed(c.catalog_id).catch(() => null);
        else {
          const token = await metaToken(c.meta_connection_id);
          const f = await mget(c.meta_feed_id, { fields: 'id,name,schedule,product_count,latest_upload{end_time,num_detected_items,error_count}' }, { token })
            .catch((e) => (e instanceof MetaError && e.code === 100 ? mget(c.meta_feed_id, { fields: 'id,name,schedule' }, { token }) : Promise.reject(e)));
          await q('UPDATE catalogs SET meta_feed_status=$2, meta_feed_checked_at=now() WHERE catalog_id=$1', [c.catalog_id, JSON.stringify({ ...feedInfo(f), at: new Date().toISOString() })]);
        }
        out.feeds++;
      }
      if (c.review_due) out.reviewed.push(await syncMetaReview(c.catalog_id, { quiet: true }));
    } catch (e) { console.error('[meta-catalogo]', c.catalog_id, e.message); }
  }
  return out;
}
