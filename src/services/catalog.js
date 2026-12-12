// Catálogos do BC: catálogo, produtos (CSV ou feed por link) e conjuntos de produtos.
// Usado pelos modelos "Catálogo (manual)" e "Catálogo Smart+". Campos marcados CONFERIR: validar no 1º teste real.
import { q, one, all, logEvent } from '../db.js';
import { get, post } from '../tiktok/client.js';
import { tokenOf } from './connections.js';
import { chunk } from '../util.js';

async function bcToken(bcId) {
  const bc = await one('SELECT connection_id FROM bcs WHERE bc_id=$1', [bcId]);
  if (!bc?.connection_id) throw new Error(`BC ${bcId} sem conexão`);
  return tokenOf(bc.connection_id);
}

export async function syncCatalogs(bcId) {
  const token = await bcToken(bcId);
  const data = await get('catalog/get/', { bc_id: bcId, page_size: 100 }, { token });
  for (const c of data.list || []) {
    await q(`INSERT INTO catalogs(catalog_id, bc_id, name, region, currency) VALUES ($1,$2,$3,$4,$5)
             ON CONFLICT (catalog_id) DO UPDATE SET name=$3, region=$4, currency=$5, updated_at=now()`,
    [String(c.catalog_id), bcId, c.catalog_name || c.name, c.catalog_conf?.region_code || null, c.catalog_conf?.currency || null]);
  }
  return all('SELECT * FROM catalogs WHERE bc_id=$1 ORDER BY name', [bcId]);
}

export async function createCatalog({ bc_id, name, region = 'BR', currency = 'BRL' }) {
  const token = await bcToken(bc_id);
  const r = await post('catalog/create/', { bc_id, catalog_name: name, catalog_type: 'ECOM', catalog_conf: { region_code: region, currency } }, { token, noRetryOnNetwork: true });
  const id = String(r.catalog_id);
  await q(`INSERT INTO catalogs(catalog_id, bc_id, name, region, currency) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`, [id, bc_id, name, region, currency]);
  return id;
}

// CSV com cabeçalho: sku_id,title,description,price,sale_price,image_url,landing_page_url,brand,availability
export function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  const s = String(text).replace(/^﻿/, '');
  const sep = (s.split('\n')[0].match(/;/g) || []).length > (s.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false; else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some((c) => c !== '')) rows.push(row); row = []; }
    else cell += ch;
  }
  row.push(cell); if (row.some((c) => c !== '')) rows.push(row);
  const [head, ...body] = rows;
  if (!head) return [];
  const keys = head.map((h) => h.trim().toLowerCase());
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()])));
}

const money = (v) => (v === '' || v == null ? undefined : Number(String(v).replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')));

export function toTikTokProduct(p) {
  if (!p.sku_id || !p.title || !p.image_url || !p.landing_page_url || !p.price) throw new Error(`produto incompleto (precisa de sku_id, title, price, image_url, landing_page_url): ${p.sku_id || p.title || '?'}`);
  return {
    sku_id: p.sku_id,
    title: p.title,
    description: p.description || p.title,
    availability: (p.availability || 'IN_STOCK').toUpperCase().replace(/\s+/g, '_'),
    brand: p.brand || undefined,
    image_url: p.image_url,
    price: { price: money(p.price), ...(p.sale_price ? { sale_price: money(p.sale_price) } : {}) }, // CONFERIR
    landing_page: { landing_page_url: p.landing_page_url }, // CONFERIR
    condition: (p.condition || 'NEW').toUpperCase(),
  };
}

export async function uploadProducts(catalogId, rawProducts) {
  const cat = await one('SELECT * FROM catalogs WHERE catalog_id=$1', [catalogId]);
  if (!cat) throw new Error('catálogo não encontrado');
  const products = rawProducts.map(toTikTokProduct);
  const token = await bcToken(cat.bc_id);
  const logs = [];
  for (const part of chunk(products, 500)) {
    const r = await post('catalog/product/upload/', { bc_id: cat.bc_id, catalog_id: catalogId, products: part }, { token });
    logs.push(r.feed_log_id || null);
    for (const p of part) {
      await q(`INSERT INTO catalog_products(catalog_id, sku_id, data, sent_at) VALUES ($1,$2,$3,now())
               ON CONFLICT (catalog_id, sku_id) DO UPDATE SET data=$3, sent_at=now()`, [catalogId, p.sku_id, JSON.stringify(p)]);
    }
  }
  await logEvent('info', 'catalogo', `${products.length} produto(s) enviados ao catálogo ${cat.name}`);
  return { sent: products.length, feed_log_ids: logs };
}

// Feed: o TikTok relê o arquivo do link de tempos em tempos
export async function createFeed(catalogId, { name, url, interval = 'DAILY' }) {
  const cat = await one('SELECT * FROM catalogs WHERE catalog_id=$1', [catalogId]);
  const token = await bcToken(cat.bc_id);
  return post('catalog/feed/create/', {
    bc_id: cat.bc_id, catalog_id: catalogId, feed_name: name, update_mode: 'OVERWRITE',
    schedule_param: { source: { uri: url }, interval_type: interval, timezone: 'America/Sao_Paulo', hour: 3, minute: 0 }, // CONFERIR
  }, { token });
}

export async function createProductSet(catalogId, { name, sku_ids = [] }) {
  const cat = await one('SELECT * FROM catalogs WHERE catalog_id=$1', [catalogId]);
  const token = await bcToken(cat.bc_id);
  const conditions = { and_or: 'OR', conditions: [{ field: 'sku_id', operator: 'EQ', values: sku_ids }] }; // CONFERIR
  const r = await post('catalog/set/create/', { bc_id: cat.bc_id, catalog_id: catalogId, product_set_name: name, conditions }, { token, noRetryOnNetwork: true });
  const id = String(r.product_set_id);
  await q('INSERT INTO product_sets(product_set_id, catalog_id, name, conditions) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', [id, catalogId, name, JSON.stringify(conditions)]);
  return id;
}

export async function syncProductReview(catalogId) {
  const cat = await one('SELECT * FROM catalogs WHERE catalog_id=$1', [catalogId]);
  const token = await bcToken(cat.bc_id);
  const data = await get('catalog/product/get/', { bc_id: cat.bc_id, catalog_id: catalogId, page_size: 500 }, { token });
  for (const p of data.list || []) {
    await q('UPDATE catalog_products SET review_status=$3 WHERE catalog_id=$1 AND sku_id=$2', [catalogId, p.sku_id, p.audit_status || p.review_status || null]);
  }
}
