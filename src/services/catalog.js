// Catálogos. Dois jeitos de usar, com os mesmos produtos guardados no banco do console:
// 1) Sem a API (já funciona): catálogo "local" → valida → baixa a planilha no modelo do TikTok ou usa o link
//    de feed (/feeds/<token>.csv), que o TikTok relê sozinho todo dia (Catalog Manager → Adicionar produtos → Feed de dados).
// 2) Com a API (depois do app aprovado): liga o catálogo a um BC e envia os produtos válidos por catalog/product/upload.
// Campos marcados CONFERIR: validar no 1º teste real.
import { q, one, all, logEvent, tx } from '../db.js';
import { get, post } from '../tiktok/client.js';
import { tokenOf, tokenForAccount } from './connections.js';
import { chunk } from '../util.js';
import { randomId } from '../crypto.js';
import { config } from '../config.js';
import { normalizeProduct, parseProductsFile, productsCsv, toTikTokProduct } from './products.js';
import { TikTokError } from '../tiktok/client.js';
import { withCatalogDefaults, resolveCategory } from './google-categories.js';
import { ws } from '../tenant.js';
import { lookup } from 'node:dns/promises';
import net from 'node:net';
import { checkLimit } from './plans.js';

export { parseCsv } from './products.js';

// Colunas da aprovação do TikTok: o console cria sozinho se o banco ainda não tiver (mesmo que schema.sql).
let reviewCols;
export function ensureReviewColumns() {
  // Só altera a tabela se faltar coluna: ALTER TABLE trava a tabela inteira e, com várias requisições juntas
  // (a tela de catálogo abre 4 de uma vez) e o worker gravando, dava "deadlock detected" (erro interno na tela).
  reviewCols ||= one(`SELECT count(*)::int AS n FROM information_schema.columns WHERE table_schema = current_schema()
      AND ((table_name='catalog_products' AND column_name IN ('review_info','review_checked_at'))
        OR (table_name='catalogs' AND column_name IN ('last_feed_log_ids','review_summary','review_checked_at','google_category')))`)
    .then((r) => (r.n >= 6 ? null : q(`ALTER TABLE catalog_products ADD COLUMN IF NOT EXISTS review_info jsonb;
    ALTER TABLE catalog_products ADD COLUMN IF NOT EXISTS review_checked_at timestamptz;
    ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS last_feed_log_ids jsonb;
    ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS review_summary jsonb;
    ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS review_checked_at timestamptz;
    ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS google_category text;`))).catch((e) => { reviewCols = null; throw e; });
  return reviewCols;
}

async function bcToken(bcId) {
  const bc = await one('SELECT connection_id FROM bcs WHERE workspace_id=$2 AND bc_id=$1', [bcId, ws()]);
  if (!bc?.connection_id) throw new Error(`BC ${bcId} sem conexão com o TikTok`);
  return tokenOf(bc.connection_id);
}

export const feedUrl = (c) => (c?.feed_token ? `${config.publicUrl}/feeds/${c.feed_token}.csv` : null);
// O mesmo catálogo no formato que a Meta pede (id, title, price, image_link, video[0].url…)
export const metaFeedUrl = (c) => (c?.feed_token ? `${config.publicUrl}/feeds/${c.feed_token}-meta.csv` : null);

export async function getCatalog(id) {
  await ensureReviewColumns();
  const c = await one(`SELECT c.*, (SELECT count(*) FROM catalog_products p WHERE p.catalog_id=c.catalog_id)::int AS products,
      (SELECT count(*) FROM catalog_products p WHERE p.catalog_id=c.catalog_id AND p.valid)::int AS valid,
      (SELECT count(*) FROM catalog_products p WHERE p.catalog_id=c.catalog_id AND NOT p.valid)::int AS invalid,
      (SELECT count(*) FROM catalog_products p WHERE p.catalog_id=c.catalog_id AND p.sent_at IS NOT NULL)::int AS sent
    FROM catalogs c WHERE c.catalog_id=$1 AND c.workspace_id=$2`, [id, ws()]);
  if (!c) { const e = new Error(`catálogo ${id} não encontrado`); e.status = 404; throw e; }
  return { ...c, feed_url: feedUrl(c), meta_feed_url: metaFeedUrl(c) };
}

export async function listCatalogs(bcId) {
  await ensureReviewColumns();
  const rows = await all(`SELECT c.*, count(p.*)::int AS products, count(*) FILTER (WHERE p.valid)::int AS valid, count(*) FILTER (WHERE p.valid = false)::int AS invalid,
      count(*) FILTER (WHERE p.sent_at IS NOT NULL)::int AS sent,
      (SELECT array_agg(img) FROM (SELECT p2.data->>'image_link' AS img FROM catalog_products p2 WHERE p2.catalog_id = c.catalog_id AND p2.data->>'image_link' <> '' ORDER BY p2.valid DESC, p2.sku_id LIMIT 5) t) AS thumbs
    FROM catalogs c LEFT JOIN catalog_products p ON p.catalog_id = c.catalog_id WHERE c.workspace_id=$1 ${bcId ? 'AND c.bc_id=$2' : ''}
    GROUP BY c.catalog_id ORDER BY c.source DESC, c.name`, bcId ? [ws(), bcId] : [ws()]);
  return rows.map((c) => ({ ...c, feed_url: feedUrl(c) }));
}

export async function syncCatalogs(bcId) {
  const token = await bcToken(bcId);
  const data = await get('catalog/get/', { bc_id: bcId, page_size: 100 }, { token });
  for (const c of data.list || []) {
    await q(`INSERT INTO catalogs(catalog_id, bc_id, name, region, currency, source, feed_token, workspace_id) VALUES ($1,$2,$3,$4,$5,'tiktok',$6,$7)
             ON CONFLICT (catalog_id) DO UPDATE SET name=$3, region=COALESCE($4, catalogs.region), currency=COALESCE($5, catalogs.currency), bc_id=$2, updated_at=now()
             WHERE catalogs.workspace_id = $7`,
    [String(c.catalog_id), bcId, c.catalog_name || c.name, c.catalog_conf?.region_code || null, c.catalog_conf?.currency || null, randomId(18), ws()]);
  }
  return listCatalogs(bcId);
}

async function createTikTokCatalog({ bc_id, name, region, currency }) {
  const token = await bcToken(bc_id);
  const r = await post('catalog/create/', { bc_id, name: name, catalog_type: 'ECOM', catalog_conf: { region_code: region, currency } }, { token, noRetryOnNetwork: true });
  return String(r.catalog_id);
}

// Sem bc_id: catálogo local (não precisa do app do TikTok). Com bc_id: cria no BC pela API.
export async function createCatalog({ bc_id, name, region = 'BR', currency = 'BRL' }) {
  name = String(name || '').trim();
  if (!name) throw Object.assign(new Error('dê um nome ao catálogo'), { status: 400 });
  currency = String(currency || 'BRL').toUpperCase(); region = String(region || 'BR').toUpperCase();
  await checkLimit('catalogs');
  if (!bc_id) {
    const id = `loc_${randomId(9)}`;
    await q(`INSERT INTO catalogs(catalog_id, bc_id, name, region, currency, source, feed_token, workspace_id) VALUES ($1,NULL,$2,$3,$4,'local',$5,$6)`, [id, name, region, currency, randomId(18), ws()]);
    await logEvent('info', 'catalogo', `catálogo local "${name}" criado`, 'catalogo.criado', { catalog_id: id, catalog: name });
    return id;
  }
  const id = await createTikTokCatalog({ bc_id, name, region, currency });
  // por feed: o TikTok passa a reler o link do Kardume de hora em hora (o feed é cadastrado quando houver produto válido)
  await q(`INSERT INTO catalogs(catalog_id, bc_id, name, region, currency, source, feed_token, workspace_id, feed_mode) VALUES ($1,$2,$3,$4,$5,'tiktok',$6,$7,true) ON CONFLICT DO NOTHING`, [id, bc_id, name, region, currency, randomId(18), ws()]);
  return id;
}

export async function updateCatalog(id, b) {
  const c = await getCatalog(id);
  const google = b.google_category === undefined ? c.google_category : (resolveCategory(b.google_category) || null);
  await q('UPDATE catalogs SET name=$2, region=$3, currency=$4, google_category=$5, updated_at=now() WHERE catalog_id=$1',
    [id, String(b.name || c.name).trim(), String(b.region || c.region || 'BR').toUpperCase(), String(b.currency || c.currency || 'BRL').toUpperCase(), google]);
  if (b.store_feed_url !== undefined || b.store_feed_every_min !== undefined) await setStoreFeed(c, b);
  if (google !== (c.google_category || null)) {
    // produtos que herdam a categoria mudaram: entram de novo em "Enviar o que mudou"
    const r = await q(`UPDATE catalog_products SET sent_at=NULL, meta_synced_at=NULL WHERE catalog_id=$1 AND COALESCE(data->>'google_product_category','')=''`, [id]);
    await logEvent('info', 'catalogo', `catálogo ${c.name}: categoria do Google ${google ? `"${google}"` : 'removida'} (${r.rowCount} produto(s) para reenviar)`, 'catalogo.categoria', { catalog_id: c.catalog_id, catalog: c.name, category: google || null, products: r.rowCount });
  }
  return getCatalog(id);
}

export async function deleteCatalog(id) {
  await getCatalog(id);
  await q('DELETE FROM catalogs WHERE catalog_id=$1', [id]);
  await logEvent('info', 'catalogo', `catálogo ${id} removido do console (no TikTok nada muda)`, 'catalogo.removido', { catalog_id: id });
  return { ok: true };
}

export async function rotateFeedToken(id) {
  await getCatalog(id);
  await q('UPDATE catalogs SET feed_token=$2 WHERE catalog_id=$1', [id, randomId(18)]);
  return getCatalog(id);
}

/**
 * Importa produtos (planilha, XML ou lista). mode: 'upsert' (padrão: atualiza e acrescenta) ou 'replace'
 * (o catálogo fica só com o que veio). Produtos com erro ficam guardados como inválidos, para corrigir.
 */
// Quantos produtos do catálogo ficam, saem ou entram se o catálogo passar a ter só estes SKUs ("Substituir tudo")
export async function compareSkus(catalogId, skus) {
  await getCatalog(catalogId);
  const list = [...new Set((skus || []).map(String).filter(Boolean))].slice(0, 200000);
  const r = await one('SELECT count(*)::int AS total, count(*) FILTER (WHERE sku_id = ANY($2))::int AS kept FROM catalog_products WHERE catalog_id=$1', [catalogId, list]);
  return { current: r.total, update: r.kept, remove: r.total - r.kept, add: list.length - r.kept };
}

export async function importProducts(catalogId, { csv, text, products, mode = 'upsert', filename = '', dry_run = false, quiet = false } = {}) {
  const cat = await getCatalog(catalogId);
  const currency = cat.currency || 'BRL';
  const rows = products || parseProductsFile(text ?? csv ?? '', filename);
  if (!Array.isArray(rows) || !rows.length) throw Object.assign(new Error('nenhum produto no arquivo (confira o cabeçalho: sku_id, title, price, link, image_link...)'), { status: 400 });
  if (rows.length > 50000) throw Object.assign(new Error('máximo de 50.000 produtos por envio; divida o arquivo'), { status: 400 });
  const ignoredCols = new Set();
  const seen = new Map();
  const report = { received: rows.length, saved: 0, valid: 0, invalid: 0, duplicates: [], errors: [], warnings: 0 };
  rows.forEach((raw, i) => {
    const r = normalizeProduct(raw, { currency });
    r.ignored.forEach((c) => ignoredCols.add(c));
    const key = r.product.sku_id || `__sem_sku_${i + 2}`;
    if (seen.has(key) && r.product.sku_id) report.duplicates.push(key);
    seen.set(key, { ...r, line: i + 2 });
  });
  const list = [...seen.values()];
  for (const r of list) {
    if (!r.product.sku_id) { report.invalid++; report.errors.push({ line: r.line, sku_id: null, errors: r.errors }); continue; }
    if (r.errors.length) { report.invalid++; if (report.errors.length < 100) report.errors.push({ line: r.line, sku_id: r.product.sku_id, errors: r.errors }); } else report.valid++;
    if (r.warnings.length) report.warnings++;
  }
  const keep = list.filter((r) => r.product.sku_id);
  // prévia (dry_run): lê o arquivo e conta o que mudaria, sem gravar nada
  if (dry_run) {
    const skus = keep.map((r) => r.product.sku_id);
    return { ...report, duplicates: [...new Set(report.duplicates)], ignored_columns: [...ignoredCols], dry_run: true, skus, ...(await compareSkus(catalogId, skus)) };
  }
  // limite do plano: conta só os SKUs novos (os que já existem são atualizados)
  const existing = mode === 'replace' ? cat.products : (await one('SELECT count(*)::int AS n FROM catalog_products WHERE catalog_id=$1 AND sku_id = ANY($2)', [catalogId, keep.map((r) => r.product.sku_id)])).n;
  await checkLimit('products', mode === 'replace' ? keep.length - cat.products : keep.length - existing);
  await tx(async (c) => {
    if (mode === 'replace') await c.query('DELETE FROM catalog_products WHERE catalog_id=$1', [catalogId]);
    for (const part of chunk(keep, 500)) {
      const vals = [], args = [catalogId];
      part.forEach((r, i) => {
        args.push(r.product.sku_id, JSON.stringify(r.product), JSON.stringify({ errors: r.errors, warnings: r.warnings }), !r.errors.length);
        const b = i * 4 + 2;
        vals.push(`($1,$${b},$${b + 1}::jsonb,$${b + 2}::jsonb,$${b + 3})`);
      });
      await c.query(`INSERT INTO catalog_products(catalog_id, sku_id, data, issues, valid) VALUES ${vals.join(',')}
        ON CONFLICT (catalog_id, sku_id) DO UPDATE SET data=EXCLUDED.data, issues=EXCLUDED.issues, valid=EXCLUDED.valid, updated_at=now(),
          sent_at = CASE WHEN catalog_products.data = EXCLUDED.data THEN catalog_products.sent_at ELSE NULL END,
          meta_synced_at = CASE WHEN catalog_products.data = EXCLUDED.data THEN catalog_products.meta_synced_at ELSE NULL END`, args);
    }
  });
  report.saved = keep.length;
  report.ignored_columns = [...ignoredCols];
  report.duplicates = [...new Set(report.duplicates)];
  await q('UPDATE catalogs SET updated_at=now() WHERE catalog_id=$1', [catalogId]);
  if (cat.feed_mode && !cat.tiktok_feed_id && report.valid) await tryEnsureFeed(catalogId);
  if (cat.meta_catalog_id && !cat.meta_feed_id && report.valid) await tryEnsureMeta(catalogId);
  if (quiet) return Object.defineProperty(report, 'skus', { value: keep.map((r) => r.product.sku_id) }); // leitura do feed da loja: o resumo é dela
  await logEvent(report.invalid ? 'warn' : 'info', 'catalogo', `${cat.name}: ${report.saved} produto(s) importados (${report.valid} válidos, ${report.invalid} com erro)`, 'catalogo.importado',
    { catalog_id: catalogId, catalog: cat.name, saved: report.saved, valid: report.valid, invalid: report.invalid, mode });
  return report;
}

// O servidor busca o link sozinho: só endereço público (nada de localhost ou rede interna)
const PRIVATE = [/^127\./, /^10\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./, /^169\.254\./, /^0\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./, /^::1$/, /^::$/, /^f[cd]/i, /^fe[89ab]/i, /^::ffff:/i];
async function assertPublic(u) {
  if (config.allowPrivateUrls) return;
  const host = u.hostname.replace(/^\[|\]$/g, '');
  let addrs;
  try { addrs = net.isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address); } catch { addrs = []; }
  if (!addrs.length) throw Object.assign(new Error(`não encontramos o endereço ${host}`), { status: 400 });
  if (addrs.some((a) => PRIVATE.some((re) => re.test(a)))) throw Object.assign(new Error('esse link aponta para um endereço interno: use o link público do feed'), { status: 400 });
}

function parseUrl(url) {
  let u;
  try { u = new URL(String(url || '').trim()); } catch { throw Object.assign(new Error('link inválido'), { status: 400 }); }
  if (!/^https?:$/.test(u.protocol)) throw Object.assign(new Error('use um link http(s)'), { status: 400 });
  // Google Planilhas: link de edição vira exportação CSV
  const gs = u.href.match(/docs\.google\.com\/spreadsheets\/d\/([\w-]+)/);
  if (gs && !/output=csv|format=csv/.test(u.href)) {
    const gid = u.searchParams.get('gid') || (u.hash.match(/gid=(\d+)/) || [])[1] || '0';
    u = new URL(`https://docs.google.com/spreadsheets/d/${gs[1]}/export?format=csv&gid=${gid}`);
  }
  return u;
}

// Busca a planilha/feed num link (Google Planilhas publicado como CSV, feed XML da loja, etc.)
async function readUrl(url) {
  let u = parseUrl(url);
  let res;
  for (let hop = 0; ; hop++) {
    await assertPublic(u);
    res = await fetch(u, { signal: AbortSignal.timeout(45000), redirect: 'manual', headers: { 'user-agent': 'Kardume-Feed/1.0' } });
    const loc = res.status >= 300 && res.status < 400 && res.headers.get('location');
    if (!loc) break;
    if (hop >= 5) throw Object.assign(new Error('o link redireciona vezes demais'), { status: 400 });
    u = new URL(loc, u);
    if (!/^https?:$/.test(u.protocol)) throw Object.assign(new Error('o link redireciona para um endereço que não é http(s)'), { status: 400 });
  }
  if (!res.ok) throw Object.assign(new Error(`o link respondeu ${res.status}`), { status: 400 });
  if (Number(res.headers.get('content-length')) > 40 * 1024 * 1024) throw Object.assign(new Error('arquivo grande demais (máx. 40 MB)'), { status: 400 });
  const text = await res.text();
  if (text.length > 40 * 1024 * 1024) throw Object.assign(new Error('arquivo grande demais (máx. 40 MB)'), { status: 400 });
  if (/^\s*<!doctype html|^\s*<html/i.test(text)) throw Object.assign(new Error('o link abriu uma página, não uma planilha (no Google Planilhas use Arquivo → Compartilhar → Publicar na Web → CSV, ou deixe o link aberto para leitura)'), { status: 400 });
  return { text, filename: u.pathname };
}

export async function importFromUrl(catalogId, { url, mode = 'upsert', dry_run = false }) {
  const { text, filename } = await readUrl(url);
  return importProducts(catalogId, { text, mode, filename, dry_run });
}

/* ---------------- Feed da loja: o Kardume relê sozinho e manda o que mudou ---------------- */

export const STORE_FEED_EVERY = [15, 60, 360, 1440]; // minutos

async function setStoreFeed(cat, b) {
  const every = STORE_FEED_EVERY.includes(Number(b.store_feed_every_min)) ? Number(b.store_feed_every_min) : (cat.store_feed_every_min || 60);
  const raw = b.store_feed_url === undefined ? cat.store_feed_url : String(b.store_feed_url || '').trim();
  if (!raw) {
    await q('UPDATE catalogs SET store_feed_url=NULL, store_feed_status=NULL, store_feed_read_at=NULL, store_feed_every_min=$2 WHERE catalog_id=$1', [cat.catalog_id, every]);
    if (cat.store_feed_url) await logEvent('info', 'catalogo', `${cat.name}: feed da loja desligado`, 'catalogo.feed_loja', { catalog_id: cat.catalog_id, catalog: cat.name, on: false });
    return;
  }
  const u = parseUrl(raw);
  await assertPublic(u);
  const changed = u.href !== cat.store_feed_url;
  await q(`UPDATE catalogs SET store_feed_url=$2, store_feed_every_min=$3 ${changed ? ', store_feed_read_at=NULL, store_feed_status=NULL' : ''} WHERE catalog_id=$1`, [cat.catalog_id, u.href, every]);
  if (changed) {
    await logEvent('info', 'catalogo', `${cat.name}: feed da loja ligado (relê a cada ${every} min)`, 'catalogo.feed_loja', { catalog_id: cat.catalog_id, catalog: cat.name, on: true, every_min: every });
    await readStoreFeed(cat.catalog_id); // primeira leitura na hora: o resultado aparece na tela
  }
}

/**
 * Lê o feed da loja: atualiza os produtos pelo SKU, deixa "fora de estoque" quem sumiu do feed (o anúncio dele
 * para de entregar) e, se o catálogo já está no TikTok, manda só o que mudou. Não lança erro: grava o resultado.
 */
export async function readStoreFeed(catalogId) {
  const cat = await getCatalog(catalogId);
  if (!cat.store_feed_url) throw Object.assign(new Error('cadastre o link do feed da loja'), { status: 400 });
  const prev = cat.store_feed_status;
  let st;
  try {
    const { text, filename } = await readUrl(cat.store_feed_url);
    const rep = await importProducts(catalogId, { text, filename, mode: 'upsert', quiet: true });
    const gone = await q(`UPDATE catalog_products SET data = jsonb_set(data, '{availability}', '"out of stock"'), updated_at=now(), sent_at=NULL, meta_synced_at=NULL
      WHERE catalog_id=$1 AND NOT (sku_id = ANY($2)) AND COALESCE(data->>'availability','') <> 'out of stock'`, [catalogId, rep.skus]);
    const pending = (await one('SELECT count(*)::int AS n FROM catalog_products WHERE catalog_id=$1 AND valid AND sent_at IS NULL', [catalogId])).n;
    // nada é enviado: o link de feed do Kardume já sai com a mudança e o TikTok relê de hora em hora
    st = { ok: true, at: new Date().toISOString(), received: rep.received, valid: rep.valid, invalid: rep.invalid, changed: pending, out_of_stock: gone.rowCount };
    if (gone.rowCount && cat.feed_mode && !cat.tiktok_feed_id) await tryEnsureFeed(catalogId);
    if (st.changed || st.out_of_stock) {
      await logEvent('info', 'catalogo', `${cat.name}: feed da loja lido · ${st.changed} produto(s) mudaram${st.out_of_stock ? ` · ${st.out_of_stock} saíram do feed (fora de estoque)` : ''}`,
        'catalogo.feed_loja_lido', { catalog_id: catalogId, catalog: cat.name, changed: st.changed, out_of_stock: st.out_of_stock });
    }
  } catch (e) {
    st = { ok: false, at: new Date().toISOString(), error: e.message };
    if (prev?.ok !== false) await logEvent('warn', 'catalogo', `${cat.name}: não conseguimos ler o feed da loja (${e.message})`, 'catalogo.feed_loja_falhou', { catalog_id: catalogId, catalog: cat.name, error: e.message });
  }
  await q('UPDATE catalogs SET store_feed_read_at=now(), store_feed_status=$2 WHERE catalog_id=$1', [catalogId, JSON.stringify(st)]);
  return { ...st, name: cat.name, catalog_id: catalogId, newly_failed: !st.ok && prev?.ok !== false };
}

// Worker: lê os feeds de loja vencidos (até 10 por rodada)
export async function syncStoreFeeds() {
  const due = await all(`SELECT catalog_id FROM catalogs WHERE workspace_id=$1 AND store_feed_url IS NOT NULL
      AND (store_feed_read_at IS NULL OR store_feed_read_at <= now() - make_interval(mins => store_feed_every_min) + interval '1 minute')
    ORDER BY store_feed_read_at NULLS FIRST LIMIT 10`, [ws()]);
  const out = [];
  for (const c of due) out.push(await readStoreFeed(c.catalog_id));
  return out;
}

export async function listProducts(catalogId, { status, review, search, skus, limit = 200, offset = 0 } = {}) {
  await getCatalog(catalogId);
  const where = ['catalog_id=$1'], args = [catalogId];
  if (review) { args.push(String(review)); where.push(`COALESCE(review_status, CASE WHEN sent_at IS NULL THEN 'not_sent' ELSE 'sent' END) = $${args.length}`); }
  if (status === 'valid') where.push('valid');
  if (status === 'invalid') where.push('NOT valid');
  if (status === 'unsent') where.push('valid AND sent_at IS NULL');
  if (skus) { args.push(skus.map(String)); where.push(`sku_id = ANY($${args.length})`); }
  if (search) { args.push(`%${search}%`); where.push(`(sku_id ILIKE $${args.length} OR data->>'title' ILIKE $${args.length})`); }
  const total = (await one(`SELECT count(*)::int AS n FROM catalog_products WHERE ${where.join(' AND ')}`, args)).n;
  args.push(Math.min(2000, Math.max(1, Number(limit) || 200)), Math.max(0, Number(offset) || 0));
  const items = await all(`SELECT sku_id, data, issues, valid, review_status, review_info, review_checked_at, sent_at, updated_at FROM catalog_products WHERE ${where.join(' AND ')}
    ORDER BY valid, sku_id LIMIT $${args.length - 1} OFFSET $${args.length}`, args);
  return { total, items };
}

// Edita um produto (só os campos enviados mudam)
export async function upsertProduct(catalogId, sku, fields) {
  const cat = await getCatalog(catalogId);
  const prev = await one('SELECT data FROM catalog_products WHERE catalog_id=$1 AND sku_id=$2', [catalogId, sku]);
  if (!prev) await checkLimit('products');
  const r = normalizeProduct({ ...fields, sku_id: sku }, { currency: cat.currency || 'BRL', base: prev?.data || null });
  await q(`INSERT INTO catalog_products(catalog_id, sku_id, data, issues, valid) VALUES ($1,$2,$3,$4,$5)
    ON CONFLICT (catalog_id, sku_id) DO UPDATE SET data=$3, issues=$4, valid=$5, updated_at=now(), sent_at=NULL, meta_synced_at=NULL`,
  [catalogId, sku, JSON.stringify(r.product), JSON.stringify({ errors: r.errors, warnings: r.warnings }), !r.errors.length]);
  if (cat.feed_mode && !cat.tiktok_feed_id && !r.errors.length) await tryEnsureFeed(catalogId);
  if (cat.meta_catalog_id && !cat.meta_feed_id && !r.errors.length) await tryEnsureMeta(catalogId);
  return { sku_id: sku, valid: !r.errors.length, errors: r.errors, warnings: r.warnings, data: r.product };
}

export async function deleteProducts(catalogId, { sku_ids, all: everything, invalid } = {}) {
  await getCatalog(catalogId);
  let r;
  if (everything) r = await q('DELETE FROM catalog_products WHERE catalog_id=$1', [catalogId]);
  else if (invalid) r = await q('DELETE FROM catalog_products WHERE catalog_id=$1 AND NOT valid', [catalogId]);
  else r = await q('DELETE FROM catalog_products WHERE catalog_id=$1 AND sku_id = ANY($2)', [catalogId, (sku_ids || []).map(String)]);
  return { deleted: r.rowCount };
}

// Planilha no modelo do TikTok: só produtos válidos (os com erro seriam recusados lá)
export async function exportCsv(catalogId, { includeInvalid = false } = {}) {
  const cat = await getCatalog(catalogId);
  const rows = await all(`SELECT data FROM catalog_products WHERE catalog_id=$1 ${includeInvalid ? '' : 'AND valid'} ORDER BY sku_id`, [catalogId]);
  return { catalog: cat, csv: productsCsv(rows.map((r) => withCatalogDefaults(r.data, cat)), cat.currency || 'BRL'), count: rows.length };
}

export async function catalogByFeedToken(token) {
  return one('SELECT * FROM catalogs WHERE feed_token=$1', [token]);
}

/* ---------------- Com a API do TikTok ---------------- */

/**
 * Envia os produtos válidos ao TikTok. Catálogo local: precisa de bc_id (cria o catálogo no BC) ou de
 * tiktok_catalog_id (um catálogo que já existe no BC). Depois disso o catálogo passa a ter o ID do TikTok
 * (o link de feed continua o mesmo). only: 'unsent' (padrão) ou 'all'.
 */
export async function pushCatalog(catalogId, { bc_id, tiktok_catalog_id, only = 'unsent' } = {}) {
  let cat = await getCatalog(catalogId);
  if (cat.source === 'local') {
    if (!bc_id) throw Object.assign(new Error('para enviar pela API, escolha o BC (bc_id) do catálogo'), { status: 400 });
    const target = tiktok_catalog_id ? String(tiktok_catalog_id) : await createTikTokCatalog({ bc_id, name: cat.name, region: cat.region || 'BR', currency: cat.currency || 'BRL' });
    await tx(async (c) => {
      const found = (await c.query('SELECT workspace_id FROM catalogs WHERE catalog_id=$1', [target])).rows[0];
      if (found && found.workspace_id === ws()) await c.query('UPDATE catalogs SET feed_mode=true WHERE catalog_id=$1', [target]);
      if (found && found.workspace_id !== ws()) throw Object.assign(new Error('esse catálogo do TikTok já está ligado a outro cliente do console'), { status: 400 });
      if (found) { // já sincronizado: junta os produtos no catálogo do TikTok e apaga o local
        await c.query(`INSERT INTO catalog_products(catalog_id, sku_id, data, issues, valid) SELECT $2, sku_id, data, issues, valid FROM catalog_products WHERE catalog_id=$1
          ON CONFLICT (catalog_id, sku_id) DO UPDATE SET data=EXCLUDED.data, issues=EXCLUDED.issues, valid=EXCLUDED.valid, updated_at=now(), sent_at=NULL`, [catalogId, target]);
        await c.query('UPDATE catalogs SET feed_token = COALESCE(feed_token, $2) WHERE catalog_id=$1', [target, cat.feed_token]);
        await c.query('DELETE FROM catalogs WHERE catalog_id=$1', [catalogId]);
      } else {
        await c.query(`UPDATE catalogs SET catalog_id=$2, bc_id=$3, source='tiktok', feed_mode=true, updated_at=now() WHERE catalog_id=$1`, [catalogId, target, bc_id]);
      }
    });
    await logEvent('info', 'catalogo', `catálogo "${cat.name}" ligado ao TikTok (${target})`, 'catalogo.ligado', { catalog_id: target, catalog: cat.name });
    catalogId = target;
    cat = await getCatalog(catalogId);
  }
  // Por feed (padrão): nada é enviado pela API; garante o feed cadastrado no TikTok, que relê o link de hora em hora
  if (cat.feed_mode) return { catalog_id: catalogId, sent: 0, feed: await ensureTikTokFeed(catalogId) };
  const rows = await all(`SELECT sku_id, data FROM catalog_products WHERE catalog_id=$1 AND valid ${only === 'all' ? '' : 'AND sent_at IS NULL'} ORDER BY sku_id`, [catalogId]);
  const token = await bcToken(cat.bc_id);
  const logs = [];
  let sent = 0;
  for (const part of chunk(rows, 500)) {
    const r = await post('catalog/product/upload/', { bc_id: cat.bc_id, catalog_id: catalogId, products: part.map((x) => toTikTokProduct(withCatalogDefaults(x.data, cat), cat.currency || 'BRL')) }, { token });
    logs.push(r.feed_log_id || null);
    await q('UPDATE catalog_products SET sent_at=now(), first_sent_at=COALESCE(first_sent_at, now()) WHERE catalog_id=$1 AND sku_id = ANY($2)', [catalogId, part.map((x) => x.sku_id)]);
    sent += part.length;
  }
  await logEvent('info', 'catalogo', `${sent} produto(s) enviados ao catálogo ${cat.name} no TikTok`, 'catalogo.enviado', { catalog_id: cat.catalog_id, catalog: cat.name, sent });
  if (logs.some(Boolean)) {
    await ensureReviewColumns();
    await q('UPDATE catalogs SET last_feed_log_ids=$2 WHERE catalog_id=$1', [catalogId, JSON.stringify(logs.filter(Boolean))]);
  }
  return { catalog_id: catalogId, sent, skipped_invalid: cat.invalid, feed_log_ids: logs, next: 'a aprovação de cada produto leva de minutos a horas: veja com ver_aprovacao / botão "Atualizar aprovação"' };
}

// Compatível com o uso antigo: importa e já envia ao TikTok
export async function uploadProducts(catalogId, raw) {
  const report = await importProducts(catalogId, { products: raw });
  if (!report.valid) throw Object.assign(new Error(`nenhum produto válido: ${report.errors[0]?.errors.join('; ')}`), { status: 400 });
  return { ...report, ...(await pushCatalog(catalogId)) };
}

// Feed no TikTok: o TikTok relê o link de feed do Kardume de hora em hora e o catálogo lá fica igual ao feed
// (OVERWRITE: quem sai do feed sai do catálogo). Campos conferidos no kit oficial do TikTok (catalog/feed/create).
export async function createFeed(catalogId, { name, url } = {}) {
  const cat = await getCatalog(catalogId);
  if (!cat.bc_id || cat.source !== 'tiktok') throw Object.assign(new Error('ligue o catálogo ao TikTok primeiro (aba Publicar → Ligar ao TikTok)'), { status: 400 });
  const token = await bcToken(cat.bc_id);
  const body = (tz) => ({
    bc_id: cat.bc_id, catalog_id: cat.catalog_id, feed_name: name || `Kardume · ${cat.name}`.slice(0, 100), update_mode: 'OVERWRITE',
    schedule_param: scheduleParam(cat, url, tz),
  });
  try { return await post('catalog/feed/create/', body(true), { token, noRetryOnNetwork: true }); }
  catch (e) { if (e instanceof TikTokError && /time.?zone/i.test(e.message)) return post('catalog/feed/create/', body(false), { token, noRetryOnNetwork: true }); throw e; }
}

// Agenda do feed no TikTok: de hora em hora ou uma vez por dia na hora escolhida (horário de Brasília)
function scheduleParam(cat, url, tz = true) {
  const daily = cat.tiktok_feed_every === 'DAILY';
  return { source: { uri: url || feedUrl(cat) }, interval_type: daily ? 'DAILY' : 'HOURLY', interval_count: 1, minute: 0,
    ...(daily ? { hour: Math.min(23, Math.max(0, Number(cat.tiktok_feed_hour) || 0)) } : {}), ...(tz ? { timezone: 'America/Sao_Paulo' } : {}) };
}

/**
 * Muda a frequência com que o TikTok relê o feed: every = HOURLY, DAILY (hour 0–23, Brasília) ou OFF.
 * OFF apaga o feed no TikTok (ele para de buscar o link; os produtos ficam como na última leitura). Voltar a ligar cadastra de novo.
 */
export async function setFeedSchedule(catalogId, { every, hour } = {}) {
  const cat = await getCatalog(catalogId);
  if (!cat.bc_id || cat.source !== 'tiktok') throw Object.assign(new Error('ligue o catálogo ao TikTok primeiro'), { status: 400 });
  every = String(every || '').toUpperCase();
  if (!['HOURLY', 'DAILY', 'OFF'].includes(every)) throw Object.assign(new Error('frequência: HOURLY, DAILY ou OFF'), { status: 400 });
  const h = hour === undefined || hour === null || hour === '' ? cat.tiktok_feed_hour : Number(hour);
  if (!Number.isInteger(h) || h < 0 || h > 23) throw Object.assign(new Error('hora de 0 a 23'), { status: 400 });
  const token = await bcToken(cat.bc_id);
  const label = every === 'OFF' ? 'parado' : every === 'DAILY' ? `uma vez por dia às ${String(h).padStart(2, '0')}h` : 'de hora em hora';
  if (every === 'OFF') {
    if (cat.tiktok_feed_id) await post('catalog/feed/delete/', { bc_id: cat.bc_id, catalog_id: cat.catalog_id, feed_id: cat.tiktok_feed_id }, { token, noRetryOnNetwork: true });
    await q(`UPDATE catalogs SET feed_mode=true, tiktok_feed_every='OFF', tiktok_feed_hour=$2, tiktok_feed_id=NULL, tiktok_feed_status=$3, tiktok_feed_checked_at=now() WHERE catalog_id=$1`,
      [cat.catalog_id, h, JSON.stringify({ off: true, at: new Date().toISOString() })]);
  } else {
    await q('UPDATE catalogs SET feed_mode=true, tiktok_feed_every=$2, tiktok_feed_hour=$3 WHERE catalog_id=$1', [cat.catalog_id, every, h]);
    if (cat.tiktok_feed_id) {
      const r = await post('catalog/feed/update/', { bc_id: cat.bc_id, catalog_id: cat.catalog_id, feed_id: cat.tiktok_feed_id, update_mode: 'OVERWRITE',
        schedule_param: scheduleParam({ ...cat, tiktok_feed_every: every, tiktok_feed_hour: h }) }, { token, noRetryOnNetwork: true });
      await q('UPDATE catalogs SET tiktok_feed_status=$2, tiktok_feed_checked_at=now() WHERE catalog_id=$1', [cat.catalog_id, JSON.stringify({ ...feedInfo(r), at: new Date().toISOString() })]);
    } else await ensureTikTokFeed(cat.catalog_id); // estava parado (ou nunca cadastrado): cadastra com a frequência nova
  }
  await logEvent('info', 'catalogo', `${cat.name}: o TikTok relê o feed ${label}`, 'catalogo.feed_frequencia', { catalog_id: cat.catalog_id, catalog: cat.name, every, hour: every === 'DAILY' ? h : null });
  return getCatalog(cat.catalog_id);
}

const feedInfo = (r) => { const d = r?.feed_data || r || {}; return { status: d.status ?? null, next_update_time: d.next_update_time ?? null, number_of_products: d.number_of_products ?? null }; };

// Cadastra o feed no TikTok (uma vez). Sem produto válido ainda, espera: o feed é criado no 1º produto válido.
export async function ensureTikTokFeed(catalogId) {
  const cat = await getCatalog(catalogId);
  if (!cat.bc_id || cat.source !== 'tiktok') throw Object.assign(new Error('ligue o catálogo ao TikTok primeiro'), { status: 400 });
  if (!cat.feed_mode) await q('UPDATE catalogs SET feed_mode=true WHERE catalog_id=$1', [cat.catalog_id]);
  if (cat.tiktok_feed_id) return { feed_id: cat.tiktok_feed_id, created: false };
  if (cat.tiktok_feed_every === 'OFF') return { off: true }; // parado de propósito: só volta quando a pessoa escolher a frequência
  if (!cat.valid) {
    await q('UPDATE catalogs SET tiktok_feed_status=$2 WHERE catalog_id=$1', [cat.catalog_id, JSON.stringify({ waiting: true, at: new Date().toISOString() })]);
    return { waiting: true };
  }
  try {
    const r = await createFeed(cat.catalog_id);
    const feedId = String(r?.feed_id || r?.feed_data?.feed_id || '');
    if (!feedId) throw new Error('o TikTok não devolveu o ID do feed');
    await q('UPDATE catalogs SET feed_mode=true, tiktok_feed_id=$2, tiktok_feed_status=$3, tiktok_feed_checked_at=now() WHERE catalog_id=$1',
      [cat.catalog_id, feedId, JSON.stringify({ ...feedInfo(r), at: new Date().toISOString() })]);
    await logEvent('info', 'catalogo', `${cat.name}: feed cadastrado no TikTok (relê o link do Kardume de hora em hora)`, 'catalogo.feed_tiktok', { catalog_id: cat.catalog_id, catalog: cat.name, feed_id: feedId });
    return { feed_id: feedId, created: true };
  } catch (e) {
    await q('UPDATE catalogs SET tiktok_feed_status=$2, tiktok_feed_checked_at=now() WHERE catalog_id=$1', [cat.catalog_id, JSON.stringify({ error: String(e.message).replace(/^TikTok -?[\d.]+:\s*/, ''), at: new Date().toISOString() })]);
    await logEvent('warn', 'catalogo', `${cat.name}: não deu para cadastrar o feed no TikTok (${e.message})`, 'catalogo.feed_tiktok_falhou', { catalog_id: cat.catalog_id, catalog: cat.name, error: e.message });
    throw e;
  }
}
// Mesmo que ensureTikTokFeed, sem interromper quem chamou (importação, edição): o erro fica no catálogo e o worker tenta de novo
const tryEnsureFeed = (catalogId) => ensureTikTokFeed(catalogId).catch(() => null);
// Meta: o mesmo, no 1º produto válido de um catálogo já publicado na Meta (import na hora: os dois arquivos se usam)
const tryEnsureMeta = (catalogId) => import('./meta-catalog.js').then((m) => m.tryEnsureMetaFeed(catalogId)).catch(() => null);

// Worker: cadastra o feed que faltou e atualiza a situação do feed no TikTok (a cada 30 min por catálogo)
export async function syncTikTokFeeds({ max = 10 } = {}) {
  const cats = await all(`SELECT catalog_id, bc_id, tiktok_feed_id FROM catalogs WHERE workspace_id=$1 AND feed_mode AND source='tiktok' AND bc_id IS NOT NULL AND tiktok_feed_every <> 'OFF'
      AND (tiktok_feed_checked_at IS NULL OR tiktok_feed_checked_at < now() - interval '30 minutes')
      AND (tiktok_feed_id IS NOT NULL OR EXISTS (SELECT 1 FROM catalog_products p WHERE p.catalog_id = catalogs.catalog_id AND p.valid))
    ORDER BY tiktok_feed_checked_at NULLS FIRST LIMIT $2`, [ws(), max]);
  let n = 0;
  for (const c of cats) {
    try {
      if (!c.tiktok_feed_id) { await ensureTikTokFeed(c.catalog_id); n++; continue; }
      const r = await get('catalog/feed/get/', { bc_id: c.bc_id, catalog_id: c.catalog_id, feed_id: c.tiktok_feed_id }, { token: await bcToken(c.bc_id), retries: 2 });
      const f = (r.feed_list || r.list || []).find((x) => String(x.feed_id) === String(c.tiktok_feed_id));
      await q('UPDATE catalogs SET tiktok_feed_status=$2, tiktok_feed_checked_at=now() WHERE catalog_id=$1', [c.catalog_id, JSON.stringify(f ? { ...feedInfo(f), at: new Date().toISOString() } : { missing: true, at: new Date().toISOString() })]);
      n++;
    } catch (e) { console.error('[feed-tiktok]', c.catalog_id, e.message); }
  }
  return n;
}

export async function createProductSet(catalogId, { name, sku_ids = [] }) {
  const cat = await getCatalog(catalogId);
  if (!cat.bc_id) throw Object.assign(new Error('conjuntos de produtos são criados no TikTok: envie o catálogo pela API primeiro'), { status: 400 });
  if (!name) throw Object.assign(new Error('dê um nome ao conjunto'), { status: 400 });
  const token = await bcToken(cat.bc_id);
  const conditions = { and_or: 'OR', conditions: [{ field: 'sku_id', operator: 'EQ', values: sku_ids.map(String) }] }; // CONFERIR
  const r = await post('catalog/set/create/', { bc_id: cat.bc_id, catalog_id: catalogId, product_set_name: name, conditions }, { token, noRetryOnNetwork: true });
  const id = String(r.product_set_id);
  await q('INSERT INTO product_sets(product_set_id, catalog_id, name, conditions) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', [id, catalogId, name, JSON.stringify(conditions)]);
  return id;
}

// Renomear e apagar conjunto: muda no TikTok e no console
async function setOf(catalogId, setId) {
  const cat = await getCatalog(catalogId);
  const s = await one('SELECT * FROM product_sets WHERE catalog_id=$1 AND product_set_id=$2', [catalogId, String(setId)]);
  if (!s) throw Object.assign(new Error('conjunto não encontrado'), { status: 404 });
  if (!cat.bc_id) throw Object.assign(new Error('catálogo sem BC'), { status: 400 });
  return { cat, s, token: await bcToken(cat.bc_id) };
}
export async function renameProductSet(catalogId, setId, { name }) {
  name = String(name || '').trim();
  if (!name) throw Object.assign(new Error('dê um nome ao conjunto'), { status: 400 });
  const { cat, s, token } = await setOf(catalogId, setId);
  await post('catalog/set/update/', { bc_id: cat.bc_id, catalog_id: catalogId, product_set_id: s.product_set_id, product_set_name: name }, { token, noRetryOnNetwork: true });
  await q('UPDATE product_sets SET name=$3 WHERE catalog_id=$1 AND product_set_id=$2', [catalogId, s.product_set_id, name]);
  return { ok: true, name };
}
export async function deleteProductSet(catalogId, setId) {
  const { cat, s, token } = await setOf(catalogId, setId);
  await post('catalog/set/delete/', { bc_id: cat.bc_id, catalog_id: catalogId, product_set_ids: [s.product_set_id] }, { token, noRetryOnNetwork: true });
  await q('DELETE FROM product_sets WHERE catalog_id=$1 AND product_set_id=$2', [catalogId, s.product_set_id]);
  await logEvent('info', 'catalogo', `conjunto "${s.name}" apagado do catálogo ${cat.name}`, 'catalogo.conjunto_apagado', { catalog_id: cat.catalog_id, catalog: cat.name, set: s.name });
  return { ok: true };
}

// Situação de cada produto no TikTok: aprovado, reprovado (com motivo e sugestão), em análise, imagem com problema,
// se já pode ir para anúncio. Junta também o relatório do último envio (erros por campo).
const REVIEW_LABEL = { approved: 'disponível no TikTok', unavailable: 'indisponível no TikTok', rejected: 'reprovado', processing: 'em análise', sent: 'enviado (aguardando o TikTok)', not_found: 'não está no TikTok', not_sent: 'não enviado' };
const IMAGE_PROBLEM = { FAIL: 'o TikTok não conseguiu baixar a imagem', FILTERED: 'imagem menor que 500x500', NOT_SUPPORTED: 'formato de imagem não aceito (use JPG ou PNG)', NO_FOUND: 'imagem não encontrada no link' };

async function feedLog(cat, token, feedLogId) {
  try {
    const r = await get('catalog/product/log/', { bc_id: cat.bc_id, catalog_id: cat.catalog_id, feed_log_id: feedLogId, language: 'pt' }, { token });
    const l = r.product_feed_log || r;
    const issues = (kind, arr) => (arr || []).flatMap((x) => (x.affected_product_item_list || [{}]).map((it) => ({ kind, sku_id: it.sku_id || null, field: x.field, issue: x.issue, suggestion: x.suggestion })));
    return {
      feed_log_id: feedLogId, status: l.process_status || null,
      added: l.add_count ?? null, updated: l.update_count ?? null, errors: l.error_count ?? null, warnings: l.warn_count ?? null,
      issues: [...issues('erro', l.feed_log_data?.error_affected_products), ...issues('aviso', l.feed_log_data?.warn_affected_products)],
    };
  } catch (e) { return { feed_log_id: feedLogId, error: e.message }; }
}

function rawStatus(p) {
  const out = { keys: Object.keys(p).slice(0, 80) };
  for (const [k, v] of Object.entries(p)) {
    if (!/status|audit|review|reject|eligib|active|approv|qualit|issue|diagnos|avail/i.test(k)) continue;
    const j = JSON.stringify(v ?? null);
    out[k] = j.length <= 800 ? v : j.slice(0, 800);
  }
  return out;
}

export async function syncProductReview(catalogId, { quiet = false } = {}) {
  await ensureReviewColumns();
  const cat = await getCatalog(catalogId);
  if (!cat.bc_id) throw Object.assign(new Error('catálogo local: a aprovação só existe depois de enviar ao TikTok (enviar_catalogo_tiktok)'), { status: 400 });
  const token = await bcToken(cat.bc_id);
  const seen = new Map();
  for (let page = 1; page <= 200; page++) {
    const data = await get('catalog/product/get/', { bc_id: cat.bc_id, catalog_id: catalogId, page, page_size: 500 }, { token });
    for (const p of data.list || []) seen.set(String(p.sku_id), p);
    const info = data.page_info || {};
    if (!(data.list || []).length || (info.total_page && page >= info.total_page)) break;
  }
  const logRow = await one('SELECT last_feed_log_ids FROM catalogs WHERE catalog_id=$1', [catalogId]);
  const uploads = [];
  for (const id of logRow?.last_feed_log_ids || []) uploads.push(await feedLog(cat, token, id));
  const uploadIssues = new Map();
  for (const u of uploads) for (const i of u.issues || []) if (i.sku_id) uploadIssues.set(i.sku_id, [...(uploadIssues.get(i.sku_id) || []), i]);

  const rows = await all('SELECT sku_id, sent_at, valid, data FROM catalog_products WHERE catalog_id=$1', [catalogId]);
  // Por feed: o produto conta como "no TikTok" quando o TikTok já tem a versão atual (leu o feed depois da mudança)
  if (cat.feed_mode) {
    const norm = (v) => String(v ?? '').trim().toLowerCase().replace(/[\s_]+/g, ' ');
    const same = (local, p) => {
      const t = toTikTokProduct(withCatalogDefaults(local, cat), cat.currency || 'BRL');
      const pairs = [[t.title, p.title], [t.price_info?.price, p.price_info?.price], [t.price_info?.sale_price, p.price_info?.sale_price], [t.availability, p.availability]];
      return pairs.every(([a, b]) => b == null || a == null || (typeof a === 'number' || !Number.isNaN(Number(a)) && a !== '' ? Number(a) === Number(b) : norm(a) === norm(b)));
    };
    const fresh = rows.filter((r) => r.valid && !r.sent_at && seen.has(r.sku_id) && same(r.data, seen.get(r.sku_id))).map((r) => r.sku_id);
    if (fresh.length) {
      await q('UPDATE catalog_products SET sent_at=now(), first_sent_at=COALESCE(first_sent_at, now()) WHERE catalog_id=$1 AND sku_id = ANY($2)', [catalogId, fresh]);
      for (const r of rows) if (fresh.includes(r.sku_id)) r.sent_at = new Date();
    }
  }
  const count = { approved: 0, rejected: 0, processing: 0, unavailable: 0, sent: 0, not_found: 0, not_sent: 0, eligible: 0 };
  const problems = [];
  for (const r of rows) {
    const p = seen.get(r.sku_id);
    let status, info;
    if (p) {
      const audit = p.audit || {};
      // Como o Gerente de Catálogo do TikTok mostra: reprovado na análise → reprovado; ligado e disponível →
      // "disponível no TikTok" (na prática já roda anúncio, mesmo com a análise da API ainda "processing");
      // desligado ou indisponível → indisponível. Só fica "em análise" o que o TikTok ainda não processou.
      const audit_ = String(audit.audit_status || p.audit_status || '').toLowerCase();
      const off = p.active_status === 'DEACTIVATED' || p.available === false;
      // desligado ou sem estoque vale mesmo para produto já aprovado na análise
      status = audit_ === 'rejected' ? 'rejected' : off ? 'unavailable'
        : audit_ === 'approved' || p.active_status === 'ACTIVATED' ? 'approved' : 'processing';
      const reasons = (audit.reject_info || p.reject_info || []).map((x) => ({ reason: x.reason, suggestion: x.suggestion, placements: x.affected_placement, countries: x.affected_country }));
      const image = p.image_status || null;
      info = {
        product_id: p.product_id || null, active: p.active_status || null, image_status: image,
        image_problem: IMAGE_PROBLEM[image] || null, eligible: p.ad_creation_eligible === 'AVAILABLE',
        reasons, upload_issues: uploadIssues.get(r.sku_id) || [],
        // campos de situação como o TikTok mandou, para conferir o formato real da resposta
        raw: rawStatus(p),
      };
      if (info.eligible) count.eligible++;
    } else {
      status = r.sent_at ? (uploadIssues.has(r.sku_id) ? 'rejected' : 'not_found') : 'not_sent';
      info = { upload_issues: uploadIssues.get(r.sku_id) || [] };
    }
    count[status] = (count[status] || 0) + 1;
    info.label = cat.feed_mode && status === 'not_sent' ? 'esperando o TikTok ler o feed' : REVIEW_LABEL[status] || status;
    if (status === 'rejected' || info.image_problem || info.upload_issues.length) problems.push({ sku_id: r.sku_id, status: info.label, reasons: info.reasons || [], image_problem: info.image_problem || null, upload_issues: info.upload_issues });
    await q('UPDATE catalog_products SET review_status=$3, review_info=$4, review_checked_at=now() WHERE catalog_id=$1 AND sku_id=$2', [catalogId, r.sku_id, status, JSON.stringify(info)]);
  }
  const summary = { checked_at: new Date().toISOString(), total: rows.length, in_tiktok: seen.size, ...count, uploads };
  await q('UPDATE catalogs SET review_summary=$2, review_checked_at=now() WHERE catalog_id=$1', [catalogId, JSON.stringify(summary)]);
  if (!quiet) await logEvent('info', 'catalogo', `aprovação do catálogo ${cat.name}: ${count.approved} disponível(is), ${count.rejected} reprovado(s), ${count.processing} em análise`, 'catalogo.aprovacao',
    { catalog_id: cat.catalog_id, catalog: cat.name, approved: count.approved, rejected: count.rejected, processing: count.processing });
  return { catalog_id: catalogId, name: cat.name, ...summary, labels: REVIEW_LABEL, problems: problems.slice(0, 200) };
}

// Verificação automática (worker): catálogos enviados ao TikTok que ainda têm produto aguardando análise.
// Cada catálogo é conferido no máximo a cada 15 min; "não está no TikTok" conta como aguardando só nas 24 h depois do envio.
// Quando a análise termina (nada mais aguardando), grava no registro e devolve o resumo para o aviso.
export const PENDING_SQL = `(review_status IS NULL OR review_status IN ('sent','processing') OR (review_status = 'not_found' AND sent_at > now() - interval '24 hours'))`;
export async function autoReview({ max = 3 } = {}) {
  await ensureReviewColumns();
  const cats = await all(`SELECT c.catalog_id, c.name FROM catalogs c
    WHERE c.workspace_id = $1 AND c.bc_id IS NOT NULL
      AND (
        ((c.review_checked_at IS NULL OR c.review_checked_at < now() - interval '15 minutes')
          AND EXISTS (SELECT 1 FROM catalog_products p WHERE p.catalog_id = c.catalog_id AND p.sent_at IS NOT NULL AND p.sent_at > now() - interval '7 days' AND ${PENDING_SQL}))
        -- por feed: produto válido que o TikTok ainda não leu (o TikTok relê o link de hora em hora)
        OR ((c.review_checked_at IS NULL OR c.review_checked_at < now() - interval '15 minutes') AND c.feed_mode AND c.tiktok_feed_id IS NOT NULL
          AND EXISTS (SELECT 1 FROM catalog_products p WHERE p.catalog_id = c.catalog_id AND p.valid AND p.sent_at IS NULL))
        -- catálogo em uso (está em algum modelo): reconfere a cada 3 h para pegar produto que saiu do ar
        OR ((c.review_checked_at IS NULL OR c.review_checked_at < now() - interval '3 hours')
          AND EXISTS (SELECT 1 FROM templates t WHERE t.workspace_id = c.workspace_id AND t.config->'catalog'->>'catalog_id' = c.catalog_id)
          AND EXISTS (SELECT 1 FROM catalog_products p WHERE p.catalog_id = c.catalog_id AND p.sent_at IS NOT NULL)))
    ORDER BY c.review_checked_at NULLS FIRST LIMIT $2`, [ws(), max]);
  const done = [], offline = [];
  for (const c of cats) {
    try {
      const before = await one(`SELECT count(*)::int AS n FROM catalog_products WHERE catalog_id=$1 AND sent_at IS NOT NULL AND ${PENDING_SQL}`, [c.catalog_id]);
      const wasOk = new Set((await all(`SELECT sku_id FROM catalog_products WHERE catalog_id=$1 AND review_status = 'approved'`, [c.catalog_id])).map((x) => x.sku_id));
      const r = await syncProductReview(c.catalog_id, { quiet: true });
      // produto que estava disponível e saiu do ar (desligado, sem estoque ou reprovado depois)
      const lost = (await all(`SELECT sku_id, review_status FROM catalog_products WHERE catalog_id=$1 AND review_status IN ('unavailable','rejected') ORDER BY sku_id`, [c.catalog_id]))
        .filter((x) => wasOk.has(x.sku_id));
      if (lost.length) {
        await logEvent('warn', 'catalogo', `catálogo ${r.name}: ${lost.length} produto(s) saíram do ar no TikTok (${lost.slice(0, 5).map((x) => x.sku_id).join(', ')}${lost.length > 5 ? '…' : ''})`, 'catalogo.produto_fora_do_ar',
          { catalog_id: c.catalog_id, catalog: r.name, skus: lost.map((x) => x.sku_id), unavailable: lost.filter((x) => x.review_status === 'unavailable').length, rejected: lost.filter((x) => x.review_status === 'rejected').length });
        offline.push({ catalog_id: c.catalog_id, name: r.name, skus: lost.map((x) => x.sku_id), unavailable: lost.filter((x) => x.review_status === 'unavailable').length, rejected: lost.filter((x) => x.review_status === 'rejected').length });
      }
      const left = await one(`SELECT count(*)::int AS n FROM catalog_products WHERE catalog_id=$1 AND sent_at IS NOT NULL AND ${PENDING_SQL}`, [c.catalog_id]);
      if (before.n && !left.n) {
        await logEvent(r.rejected ? 'warn' : 'info', 'catalogo', `análise do catálogo ${r.name} terminou: ${r.approved} disponível(is), ${r.rejected} reprovado(s)`, 'catalogo.analise_concluida',
          { catalog_id: c.catalog_id, catalog: r.name, approved: r.approved, rejected: r.rejected, eligible: r.eligible });
        done.push({ catalog_id: c.catalog_id, name: r.name, approved: r.approved, rejected: r.rejected, eligible: r.eligible, checked_at: r.checked_at, problems: r.problems.slice(0, 5) });
      }
    } catch (e) {
      await q('UPDATE catalogs SET review_checked_at=now() WHERE catalog_id=$1', [c.catalog_id]); // não insiste a cada volta
      await logEvent('warn', 'catalogo', `aprovação automática do catálogo ${c.name}: ${e.message}`, 'catalogo.aprovacao_erro', { catalog_id: c.catalog_id, catalog: c.name });
    }
  }
  return { checked: cats.length, done, offline };
}

/* ---------------- Pixel do catálogo ---------------- */
// O TikTok liga pixels ao catálogo (fontes de eventos). Os lotes de catálogo usam só esses pixels.

// Pixels das contas do BC (o mesmo pixel liberado em várias contas tem o mesmo código). Cache de 10 min.
const bcPixelCache = new Map();
export async function bcPixels(bcId, { fresh = false } = {}) {
  const key = `${ws()}:${bcId}`;
  const hit = bcPixelCache.get(key);
  if (!fresh && hit && Date.now() - hit.at < 600000) return hit.list;
  const accs = await all(`SELECT advertiser_id, name, status FROM accounts WHERE workspace_id=$1 AND bc_id=$2 AND connection_id IS NOT NULL ORDER BY name LIMIT 60`, [ws(), bcId]);
  const byCode = new Map();
  for (const part of chunk(accs, 5)) {
    await Promise.all(part.map(async (a) => {
      try {
        const px = await get('pixel/list/', { advertiser_id: a.advertiser_id, page_size: 20 }, { token: await tokenForAccount(a.advertiser_id), retries: 2 });
        for (const p of px.pixels || px.list || []) {
          if (!p.pixel_code) continue;
          const cur = byCode.get(p.pixel_code) || { code: String(p.pixel_code), id: String(p.pixel_id), name: p.pixel_name || null, accounts: [] };
          cur.accounts.push(a.advertiser_id);
          byCode.set(p.pixel_code, cur);
        }
      } catch { /* conta sem acesso aos pixels: fica de fora */ }
    }));
  }
  const list = [...byCode.values()].sort((a, b) => b.accounts.length - a.accounts.length || String(a.name).localeCompare(String(b.name)));
  bcPixelCache.set(key, { at: Date.now(), list });
  return list;
}

// Códigos dos pixels ligados ao catálogo no TikTok
export async function boundPixelCodes(cat) {
  if (!cat?.bc_id || cat.source !== 'tiktok') return [];
  const cur = await get('catalog/eventsource_bind/get/', { catalog_id: cat.catalog_id, bc_id: cat.bc_id }, { token: await bcToken(cat.bc_id), retries: 2 });
  return [...new Set((cur.event_sources || []).map((e) => String(e.pixel_code || '')).filter(Boolean))];
}

export async function catalogPixels(catalogId, { fresh = false } = {}) {
  const cat = await getCatalog(catalogId);
  if (!cat.bc_id || cat.source !== 'tiktok') return { local: true, bound: [], options: [] };
  const codes = await boundPixelCodes(cat);
  const known = await bcPixels(cat.bc_id, { fresh });
  const info = (code) => { const p = known.find((x) => x.code === code); return { code, id: p?.id || null, name: p?.name || null, accounts: p?.accounts.length || 0 }; };
  return { bound: codes.map(info), options: known.filter((p) => !codes.includes(p.code)).map((p) => ({ ...p, accounts: p.accounts.length })), accounts_total: (await one('SELECT count(*)::int AS n FROM accounts WHERE workspace_id=$1 AND bc_id=$2 AND connection_id IS NOT NULL', [ws(), cat.bc_id])).n };
}

export async function bindPixel(catalogId, { pixel_code } = {}) {
  const cat = await getCatalog(catalogId);
  if (!cat.bc_id || cat.source !== 'tiktok') throw Object.assign(new Error('ligue o catálogo ao TikTok antes de vincular um pixel'), { status: 400 });
  const code = String(pixel_code || '').trim();
  const p = (await bcPixels(cat.bc_id)).find((x) => x.code === code) || (await bcPixels(cat.bc_id, { fresh: true })).find((x) => x.code === code);
  if (!p) throw Object.assign(new Error('esse pixel não está em nenhuma conta deste Business Center'), { status: 400 });
  if ((await boundPixelCodes(cat)).includes(code)) return catalogPixels(catalogId);
  await post('catalog/eventsource/bind/', { advertiser_id: p.accounts[0], bc_id: cat.bc_id, catalog_id: cat.catalog_id, pixel_code: code }, { token: await tokenForAccount(p.accounts[0]), noRetryOnNetwork: true });
  await logEvent('info', 'catalogo', `pixel ${p.name || code} vinculado ao catálogo ${cat.name}`, 'catalogo.pixel_ligado', { catalog_id: cat.catalog_id, catalog: cat.name, pixel_code: code, pixel: p.name, advertiser_id: p.accounts[0] });
  return catalogPixels(catalogId);
}
