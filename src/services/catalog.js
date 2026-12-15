// Catálogos. Dois jeitos de usar, com os mesmos produtos guardados no banco do console:
// 1) Sem a API (já funciona): catálogo "local" → valida → baixa a planilha no modelo do TikTok ou usa o link
//    de feed (/feeds/<token>.csv), que o TikTok relê sozinho todo dia (Catalog Manager → Adicionar produtos → Feed de dados).
// 2) Com a API (depois do app aprovado): liga o catálogo a um BC e envia os produtos válidos por catalog/product/upload.
// Campos marcados CONFERIR: validar no 1º teste real.
import { q, one, all, logEvent, tx } from '../db.js';
import { get, post } from '../tiktok/client.js';
import { tokenOf } from './connections.js';
import { chunk } from '../util.js';
import { randomId } from '../crypto.js';
import { config } from '../config.js';
import { normalizeProduct, parseProductsFile, productsCsv, toTikTokProduct } from './products.js';

export { parseCsv } from './products.js';

async function bcToken(bcId) {
  const bc = await one('SELECT connection_id FROM bcs WHERE bc_id=$1', [bcId]);
  if (!bc?.connection_id) throw new Error(`BC ${bcId} sem conexão com o TikTok`);
  return tokenOf(bc.connection_id);
}

export const feedUrl = (c) => (c?.feed_token ? `${config.publicUrl}/feeds/${c.feed_token}.csv` : null);

export async function getCatalog(id) {
  const c = await one(`SELECT c.*, (SELECT count(*) FROM catalog_products p WHERE p.catalog_id=c.catalog_id)::int AS products,
      (SELECT count(*) FROM catalog_products p WHERE p.catalog_id=c.catalog_id AND p.valid)::int AS valid,
      (SELECT count(*) FROM catalog_products p WHERE p.catalog_id=c.catalog_id AND NOT p.valid)::int AS invalid,
      (SELECT count(*) FROM catalog_products p WHERE p.catalog_id=c.catalog_id AND p.sent_at IS NOT NULL)::int AS sent
    FROM catalogs c WHERE c.catalog_id=$1`, [id]);
  if (!c) { const e = new Error(`catálogo ${id} não encontrado`); e.status = 404; throw e; }
  return { ...c, feed_url: feedUrl(c) };
}

export async function listCatalogs(bcId) {
  const rows = await all(`SELECT c.*, count(p.*)::int AS products, count(*) FILTER (WHERE p.valid)::int AS valid, count(*) FILTER (WHERE p.valid = false)::int AS invalid
    FROM catalogs c LEFT JOIN catalog_products p ON p.catalog_id = c.catalog_id ${bcId ? 'WHERE c.bc_id=$1' : ''}
    GROUP BY c.catalog_id ORDER BY c.source DESC, c.name`, bcId ? [bcId] : []);
  return rows.map((c) => ({ ...c, feed_url: feedUrl(c) }));
}

export async function syncCatalogs(bcId) {
  const token = await bcToken(bcId);
  const data = await get('catalog/get/', { bc_id: bcId, page_size: 100 }, { token });
  for (const c of data.list || []) {
    await q(`INSERT INTO catalogs(catalog_id, bc_id, name, region, currency, source, feed_token) VALUES ($1,$2,$3,$4,$5,'tiktok',$6)
             ON CONFLICT (catalog_id) DO UPDATE SET name=$3, region=COALESCE($4, catalogs.region), currency=COALESCE($5, catalogs.currency), bc_id=$2, updated_at=now()`,
    [String(c.catalog_id), bcId, c.catalog_name || c.name, c.catalog_conf?.region_code || null, c.catalog_conf?.currency || null, randomId(18)]);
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
  if (!bc_id) {
    const id = `loc_${randomId(9)}`;
    await q(`INSERT INTO catalogs(catalog_id, bc_id, name, region, currency, source, feed_token) VALUES ($1,NULL,$2,$3,$4,'local',$5)`, [id, name, region, currency, randomId(18)]);
    await logEvent('info', 'catalogo', `catálogo local "${name}" criado`);
    return id;
  }
  const id = await createTikTokCatalog({ bc_id, name, region, currency });
  await q(`INSERT INTO catalogs(catalog_id, bc_id, name, region, currency, source, feed_token) VALUES ($1,$2,$3,$4,$5,'tiktok',$6) ON CONFLICT DO NOTHING`, [id, bc_id, name, region, currency, randomId(18)]);
  return id;
}

export async function updateCatalog(id, b) {
  const c = await getCatalog(id);
  await q('UPDATE catalogs SET name=$2, region=$3, currency=$4, updated_at=now() WHERE catalog_id=$1',
    [id, String(b.name || c.name).trim(), String(b.region || c.region || 'BR').toUpperCase(), String(b.currency || c.currency || 'BRL').toUpperCase()]);
  return getCatalog(id);
}

export async function deleteCatalog(id) {
  await getCatalog(id);
  await q('DELETE FROM catalogs WHERE catalog_id=$1', [id]);
  await logEvent('info', 'catalogo', `catálogo ${id} removido do console (no TikTok nada muda)`);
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
export async function importProducts(catalogId, { csv, text, products, mode = 'upsert', filename = '' } = {}) {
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
          sent_at = CASE WHEN catalog_products.data = EXCLUDED.data THEN catalog_products.sent_at ELSE NULL END`, args);
    }
  });
  report.saved = keep.length;
  report.ignored_columns = [...ignoredCols];
  report.duplicates = [...new Set(report.duplicates)];
  await q('UPDATE catalogs SET updated_at=now() WHERE catalog_id=$1', [catalogId]);
  await logEvent(report.invalid ? 'warn' : 'info', 'catalogo', `${cat.name}: ${report.saved} produto(s) importados (${report.valid} válidos, ${report.invalid} com erro)`);
  return report;
}

// Busca a planilha/feed num link (Google Planilhas publicado como CSV, feed XML da loja, etc.)
export async function importFromUrl(catalogId, { url, mode = 'upsert' }) {
  let u;
  try { u = new URL(url); } catch { throw Object.assign(new Error('link inválido'), { status: 400 }); }
  if (!/^https?:$/.test(u.protocol)) throw Object.assign(new Error('use um link http(s)'), { status: 400 });
  // Google Planilhas: link de edição vira exportação CSV
  const gs = u.href.match(/docs\.google\.com\/spreadsheets\/d\/([\w-]+)/);
  if (gs && !/output=csv|format=csv/.test(u.href)) {
    const gid = u.searchParams.get('gid') || (u.hash.match(/gid=(\d+)/) || [])[1] || '0';
    u = new URL(`https://docs.google.com/spreadsheets/d/${gs[1]}/export?format=csv&gid=${gid}`);
  }
  const res = await fetch(u, { signal: AbortSignal.timeout(45000), redirect: 'follow' });
  if (!res.ok) throw Object.assign(new Error(`o link respondeu ${res.status}`), { status: 400 });
  const text = await res.text();
  if (text.length > 40 * 1024 * 1024) throw Object.assign(new Error('arquivo grande demais (máx. 40 MB)'), { status: 400 });
  if (/^\s*<!doctype html|^\s*<html/i.test(text)) throw Object.assign(new Error('o link abriu uma página, não uma planilha (no Google Planilhas use Arquivo → Compartilhar → Publicar na Web → CSV, ou deixe o link aberto para leitura)'), { status: 400 });
  return importProducts(catalogId, { text, mode, filename: u.pathname });
}

export async function listProducts(catalogId, { status, search, limit = 200, offset = 0 } = {}) {
  const where = ['catalog_id=$1'], args = [catalogId];
  if (status === 'valid') where.push('valid');
  if (status === 'invalid') where.push('NOT valid');
  if (status === 'unsent') where.push('valid AND sent_at IS NULL');
  if (search) { args.push(`%${search}%`); where.push(`(sku_id ILIKE $${args.length} OR data->>'title' ILIKE $${args.length})`); }
  const total = (await one(`SELECT count(*)::int AS n FROM catalog_products WHERE ${where.join(' AND ')}`, args)).n;
  args.push(Math.min(2000, Math.max(1, Number(limit) || 200)), Math.max(0, Number(offset) || 0));
  const items = await all(`SELECT sku_id, data, issues, valid, review_status, sent_at, updated_at FROM catalog_products WHERE ${where.join(' AND ')}
    ORDER BY valid, sku_id LIMIT $${args.length - 1} OFFSET $${args.length}`, args);
  return { total, items };
}

// Edita um produto (só os campos enviados mudam)
export async function upsertProduct(catalogId, sku, fields) {
  const cat = await getCatalog(catalogId);
  const prev = await one('SELECT data FROM catalog_products WHERE catalog_id=$1 AND sku_id=$2', [catalogId, sku]);
  const r = normalizeProduct({ ...fields, sku_id: sku }, { currency: cat.currency || 'BRL', base: prev?.data || null });
  await q(`INSERT INTO catalog_products(catalog_id, sku_id, data, issues, valid) VALUES ($1,$2,$3,$4,$5)
    ON CONFLICT (catalog_id, sku_id) DO UPDATE SET data=$3, issues=$4, valid=$5, updated_at=now(), sent_at=NULL`,
  [catalogId, sku, JSON.stringify(r.product), JSON.stringify({ errors: r.errors, warnings: r.warnings }), !r.errors.length]);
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
  return { catalog: cat, csv: productsCsv(rows.map((r) => r.data), cat.currency || 'BRL'), count: rows.length };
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
      const exists = (await c.query('SELECT 1 FROM catalogs WHERE catalog_id=$1', [target])).rowCount;
      if (exists) { // já sincronizado: junta os produtos no catálogo do TikTok e apaga o local
        await c.query(`INSERT INTO catalog_products(catalog_id, sku_id, data, issues, valid) SELECT $2, sku_id, data, issues, valid FROM catalog_products WHERE catalog_id=$1
          ON CONFLICT (catalog_id, sku_id) DO UPDATE SET data=EXCLUDED.data, issues=EXCLUDED.issues, valid=EXCLUDED.valid, updated_at=now(), sent_at=NULL`, [catalogId, target]);
        await c.query('UPDATE catalogs SET feed_token = COALESCE(feed_token, $2) WHERE catalog_id=$1', [target, cat.feed_token]);
        await c.query('DELETE FROM catalogs WHERE catalog_id=$1', [catalogId]);
      } else {
        await c.query(`UPDATE catalogs SET catalog_id=$2, bc_id=$3, source='tiktok', updated_at=now() WHERE catalog_id=$1`, [catalogId, target, bc_id]);
      }
    });
    await logEvent('info', 'catalogo', `catálogo "${cat.name}" ligado ao TikTok (${target})`);
    catalogId = target;
    cat = await getCatalog(catalogId);
  }
  const rows = await all(`SELECT sku_id, data FROM catalog_products WHERE catalog_id=$1 AND valid ${only === 'all' ? '' : 'AND sent_at IS NULL'} ORDER BY sku_id`, [catalogId]);
  const token = await bcToken(cat.bc_id);
  const logs = [];
  let sent = 0;
  for (const part of chunk(rows, 500)) {
    const r = await post('catalog/product/upload/', { bc_id: cat.bc_id, catalog_id: catalogId, products: part.map((x) => toTikTokProduct(x.data, cat.currency || 'BRL')) }, { token });
    logs.push(r.feed_log_id || null);
    await q('UPDATE catalog_products SET sent_at=now() WHERE catalog_id=$1 AND sku_id = ANY($2)', [catalogId, part.map((x) => x.sku_id)]);
    sent += part.length;
  }
  await logEvent('info', 'catalogo', `${sent} produto(s) enviados ao catálogo ${cat.name} no TikTok`);
  return { catalog_id: catalogId, sent, skipped_invalid: cat.invalid, feed_log_ids: logs };
}

// Compatível com o uso antigo: importa e já envia ao TikTok
export async function uploadProducts(catalogId, raw) {
  const report = await importProducts(catalogId, { products: raw });
  if (!report.valid) throw Object.assign(new Error(`nenhum produto válido: ${report.errors[0]?.errors.join('; ')}`), { status: 400 });
  return { ...report, ...(await pushCatalog(catalogId)) };
}

// Feed no TikTok: o TikTok relê o link de tempos em tempos (padrão: o link de feed do próprio console)
export async function createFeed(catalogId, { name, url, interval = 'DAILY' } = {}) {
  const cat = await getCatalog(catalogId);
  if (!cat.bc_id) throw Object.assign(new Error('catálogo local: cadastre o link de feed direto no Catalog Manager do TikTok, ou envie o catálogo pela API primeiro'), { status: 400 });
  const token = await bcToken(cat.bc_id);
  return post('catalog/feed/create/', {
    bc_id: cat.bc_id, catalog_id: catalogId, feed_name: name || `Feed do console ${cat.name}`, update_mode: 'OVERWRITE',
    schedule_param: { source: { uri: url || feedUrl(cat) }, interval_type: interval, timezone: 'America/Sao_Paulo', hour: 3, minute: 0 }, // CONFERIR
  }, { token });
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

export async function syncProductReview(catalogId) {
  const cat = await getCatalog(catalogId);
  if (!cat.bc_id) return;
  const token = await bcToken(cat.bc_id);
  const data = await get('catalog/product/get/', { bc_id: cat.bc_id, catalog_id: catalogId, page_size: 500 }, { token });
  for (const p of data.list || []) {
    await q('UPDATE catalog_products SET review_status=$3 WHERE catalog_id=$1 AND sku_id=$2', [catalogId, p.sku_id, p.audit_status || p.review_status || null]);
  }
}
