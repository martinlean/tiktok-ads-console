// Produtos de catálogo no formato da planilha do TikTok (o mesmo do Google Merchant).
// Tudo o que é "formato de produto" está aqui: leitura de CSV/TSV/XML, nomes de coluna aceitos,
// validação, e geração da planilha/feed. As colunas oficiais ficam em FIELDS: se o modelo baixado no
// Catalog Manager do TikTok vier com nomes diferentes, ajuste só ali (CONFERIR no primeiro envio).

// Colunas da planilha, na ordem em que saem no arquivo. req = obrigatória para o TikTok aceitar o produto.
export const FIELDS = [
  { key: 'sku_id', req: true, max: 100, help: 'código único do produto (não repete no catálogo)' },
  { key: 'title', req: true, max: 255, help: 'nome do produto' },
  { key: 'description', req: true, max: 10000, help: 'descrição (se faltar, usamos o título)' },
  { key: 'availability', req: true, help: 'in stock | out of stock | preorder | available for order' },
  { key: 'condition', req: true, help: 'new | refurbished | used' },
  { key: 'price', req: true, help: 'preço cheio, ex.: 199.90 BRL' },
  { key: 'sale_price', help: 'preço promocional (menor que o preço cheio)' },
  { key: 'link', req: true, help: 'página do produto (https://...)' },
  { key: 'image_link', req: true, help: 'imagem principal (https://..., mínimo 500x500)' },
  { key: 'additional_image_link', help: 'outras imagens, separadas por vírgula (até 10)' },
  { key: 'video_link', help: 'vídeo do produto (https://...)' },
  { key: 'brand', help: 'marca (o TikTok costuma exigir)' },
  { key: 'item_group_id', help: 'agrupa variações (cor, tamanho) do mesmo produto' },
  { key: 'google_product_category', help: 'categoria do Google, ex.: 2271 ou "Apparel & Accessories > Clothing"' },
  { key: 'product_type', help: 'sua categoria, ex.: Kits > Kit Verão' },
  { key: 'gtin', help: 'código de barras (EAN)' },
  { key: 'mpn', help: 'código do fabricante' },
  { key: 'color' }, { key: 'size' }, { key: 'gender', help: 'male | female | unisex' },
  { key: 'age_group', help: 'adult | kids | ...' }, { key: 'material' }, { key: 'pattern' },
  { key: 'shipping_weight', help: 'ex.: 0.5 kg' },
  { key: 'custom_label_0' }, { key: 'custom_label_1' }, { key: 'custom_label_2' }, { key: 'custom_label_3' }, { key: 'custom_label_4' },
];
export const KEYS = FIELDS.map((f) => f.key);

// Nomes de coluna aceitos na importação (minúsculo, sem acento, espaços viram _)
const ALIASES = {
  sku_id: ['sku', 'id', 'codigo', 'cod', 'sku_code', 'product_id', 'id_produto', 'referencia', 'ref'],
  title: ['titulo', 'nome', 'name', 'produto', 'product_name', 'nome_do_produto'],
  description: ['descricao', 'desc', 'product_description'],
  availability: ['disponibilidade', 'estoque_status', 'stock_status', 'status_estoque'],
  condition: ['condicao', 'estado'],
  price: ['preco', 'valor', 'preco_cheio', 'regular_price', 'preco_de', 'preco_original'],
  sale_price: ['preco_promocional', 'preco_promo', 'promocao', 'preco_por', 'preco_venda', 'special_price', 'preco_com_desconto'],
  link: ['landing_page_url', 'landing_page', 'url', 'product_url', 'url_produto', 'link_produto', 'pagina'],
  image_link: ['image_url', 'image', 'imagem', 'imagem_principal', 'url_imagem', 'foto', 'main_image'],
  additional_image_link: ['additional_image_links', 'additional_image_url', 'additional_image_urls', 'imagens_adicionais', 'imagens', 'outras_imagens'],
  video_link: ['video', 'video_url', 'url_video'],
  brand: ['marca', 'fabricante'],
  item_group_id: ['grupo', 'group_id', 'id_grupo', 'parent_id', 'produto_pai'],
  google_product_category: ['categoria_google', 'google_category'],
  product_type: ['tipo', 'categoria', 'category', 'tipo_de_produto'],
  gtin: ['ean', 'codigo_de_barras', 'barcode', 'upc'],
  color: ['cor'], size: ['tamanho'], gender: ['genero', 'sexo'], age_group: ['faixa_etaria', 'idade'], pattern: ['estampa'],
  shipping_weight: ['peso', 'weight'],
};
const ALIAS_OF = {};
for (const k of KEYS) ALIAS_OF[k] = k;
for (const [k, list] of Object.entries(ALIASES)) for (const a of list) ALIAS_OF[a] = k;
const norm = (h) => String(h || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/^g:/, '').replace(/[^\w]+/g, '_').replace(/^_|_$/g, '');
export const columnKey = (h) => ALIAS_OF[norm(h)] || null;

/* ---------------- Leitura de arquivos ---------------- */

// CSV ou TSV, separador detectado pela 1ª linha (; , ou tab), aspas e quebras de linha dentro de aspas
export function parseCsv(text) {
  const s = String(text).replace(/^\uFEFF/, '');
  const first = s.slice(0, s.search(/\r?\n|$/));
  const count = (c) => first.split(c).length - 1;
  const sep = [['\t', count('\t')], [';', count(';')], [',', count(',')]].sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false; else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some((c) => c !== '')) rows.push(row); row = []; }
    else cell += ch;
  }
  row.push(cell); if (row.some((c) => c !== '')) rows.push(row);
  const [head, ...body] = rows;
  if (!head) return [];
  const keys = head.map((h) => h.trim());
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()])));
}

const decode = (s) => String(s).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&').trim();

// Feed XML no padrão Google Shopping (RSS <item> ou Atom <entry>, campos g:...), como Shopify, Nuvemshop, Yampi, WooCommerce
export function parseXmlFeed(text) {
  const out = [];
  for (const m of String(text).matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    const o = {};
    for (const f of m[2].matchAll(/<([\w:.-]+)\b[^>]*>((?:(?!<\1\b)[\s\S])*?)<\/\1>/g)) {
      const name = f[1];
      const raw = f[2];
      if (/<[\w:]/.test(raw.replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, ''))) continue; // campo com subcampos (ex.: shipping)
      const v = decode(raw);
      if (!v) continue;
      const k = norm(name);
      o[k] = o[k] ? `${o[k]},${v}` : v; // additional_image_link repete
    }
    if (Object.keys(o).length) out.push(o);
  }
  return out;
}

export function parseProductsFile(text, hint = '') {
  const t = String(text || '').trimStart();
  if (/\.xml$/i.test(hint) || t.startsWith('<')) return parseXmlFeed(t);
  if (t.startsWith('[')) return JSON.parse(t);
  return parseCsv(t);
}

/* ---------------- Formato e validação ---------------- */

export function parseMoney(v) {
  if (v === '' || v == null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v).replace(/[^\d,.-]/g, '');
  if (!s) return null;
  const lastComma = s.lastIndexOf(','), lastDot = s.lastIndexOf('.');
  if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.'); // 1.299,90
  else if (lastDot > lastComma && lastComma >= 0) s = s.replace(/,/g, ''); // 1,299.90
  else if (lastComma < 0 && (s.match(/\./g) || []).length > 1) s = s.replace(/\./g, ''); // 1.299.000
  else if (lastComma < 0 && /^\d{1,3}\.\d{3}$/.test(s) && !/[.,]\d{1,2}\s*[A-Z]{0,3}$/i.test(String(v))) s = s.replace('.', ''); // 1.299 (milhar)
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}
const currencyIn = (v) => (String(v ?? '').match(/\b([A-Z]{3})\b/) || [])[1] || null;
export const priceText = (n, cur) => (n == null ? '' : `${Number(n).toFixed(2)} ${cur || 'BRL'}`);

const AVAIL = [
  [/^(in[\s_]?stock|em[\s_]?estoque|disponivel|sim|yes|true|1|instock|available)$/, 'in stock'],
  [/^(out[\s_]?of[\s_]?stock|esgotado|indisponivel|sem[\s_]?estoque|nao|no|false|0|outofstock|sold[\s_]?out)$/, 'out of stock'],
  [/^(pre[\s_-]?order|pre[\s_-]?venda|encomenda)$/, 'preorder'],
  [/^(available[\s_]?for[\s_]?order|sob[\s_]?encomenda)$/, 'available for order'],
];
const COND = [[/^(new|novo|nova)$/, 'new'], [/^(refurbished|recondicionado|recondicionada|seminovo)$/, 'refurbished'], [/^(used|usado|usada)$/, 'used']];
const pick = (table, v) => { const s = norm(v).replace(/_/g, ' '); for (const [re, out] of table) if (re.test(s) || re.test(s.replace(/ /g, '_'))) return out; return null; };
const isUrl = (u) => { try { const x = new URL(u); return x.protocol === 'https:' || x.protocol === 'http:'; } catch { return false; } };

/**
 * Converte uma linha qualquer (planilha, XML, JSON do Claude) para o formato do catálogo e valida.
 * Retorna { product, errors[], warnings[], ignored[] }. product.price e sale_price ficam como número;
 * a moeda é a do catálogo (ou a que vier escrita no preço).
 */
export function normalizeProduct(raw, { currency = 'BRL', base = null } = {}) {
  const p = base ? { ...base } : {};
  const ignored = [];
  let cur = null;
  for (const [h, v] of Object.entries(raw || {})) {
    const k = columnKey(h);
    if (!k) { if (v !== '' && v != null) ignored.push(h); continue; }
    if (v === '' || v == null) continue;
    if (k === 'price' || k === 'sale_price') {
      if (typeof v === 'object') { p[k] = parseMoney(v.price ?? v.amount); continue; } // aceita {price:..}
      p[k] = parseMoney(v); cur = cur || currencyIn(v);
    } else if (k === 'additional_image_link') {
      p[k] = (Array.isArray(v) ? v : String(v).split(/[,|\s]+/)).map((x) => String(x).trim()).filter(Boolean).slice(0, 10).join(',');
    } else p[k] = typeof v === 'string' ? v.trim() : String(v);
  }
  const errors = [], warnings = [];
  if (cur && cur !== currency) warnings.push(`preço em ${cur}, catálogo em ${currency}`);
  if (p.sku_id) p.sku_id = String(p.sku_id).trim();
  if (!p.description && p.title) { p.description = p.title; warnings.push('sem descrição: usamos o título'); }
  if (p.availability) {
    const a = pick(AVAIL, p.availability);
    if (a) p.availability = a; else { errors.push(`disponibilidade "${p.availability}" não reconhecida (use in stock, out of stock ou preorder)`); }
  } else p.availability = 'in stock';
  if (p.condition) {
    const c = pick(COND, p.condition);
    if (c) p.condition = c; else errors.push(`condição "${p.condition}" não reconhecida (use new, refurbished ou used)`);
  } else p.condition = 'new';
  for (const f of FIELDS) {
    if (f.req && (p[f.key] === undefined || p[f.key] === null || p[f.key] === '')) errors.push(`falta ${f.key}${f.help ? ` (${f.help})` : ''}`);
    if (f.max && p[f.key] && String(p[f.key]).length > f.max) errors.push(`${f.key} passa de ${f.max} caracteres`);
  }
  if (p.price != null && !(p.price > 0)) errors.push('preço precisa ser maior que zero');
  if (p.sale_price != null) {
    if (!(p.sale_price > 0)) errors.push('preço promocional inválido');
    else if (p.price != null && p.sale_price >= p.price) errors.push(`preço promocional (${p.sale_price}) precisa ser menor que o preço cheio (${p.price})`);
  }
  for (const k of ['link', 'image_link', 'video_link']) if (p[k] && !isUrl(p[k])) errors.push(`${k} não é um link válido: ${String(p[k]).slice(0, 80)}`);
  for (const k of ['link', 'image_link']) if (p[k] && /^http:/i.test(p[k])) warnings.push(`${k} sem https`);
  if (p.additional_image_link) {
    const bad = p.additional_image_link.split(',').filter((u) => !isUrl(u));
    if (bad.length) errors.push(`additional_image_link com link inválido: ${bad[0].slice(0, 80)}`);
  }
  if (p.title && p.title.length > 150) warnings.push('título com mais de 150 caracteres (pode ser cortado no anúncio)');
  if (!p.brand) warnings.push('sem marca (o TikTok costuma exigir brand)');
  if (p.image_link && /\.(gif|svg|webp)(\?|$)/i.test(p.image_link)) warnings.push('imagem em gif/svg/webp: prefira jpg ou png');
  for (const k of Object.keys(p)) if (!KEYS.includes(k)) delete p[k];
  return { product: p, errors, warnings, ignored };
}

/* ---------------- Saída: planilha e feed ---------------- */

const cell = (v, sep) => { const s = String(v ?? ''); return /["\n\r]/.test(s) || s.includes(sep) ? `"${s.replace(/"/g, '""')}"` : s; };
export function toCsv(headers, rows, { sep = ',', bom = false } = {}) {
  const lines = [headers.map((h) => cell(h, sep)).join(sep), ...rows.map((r) => headers.map((h) => cell(r[h], sep)).join(sep))];
  return (bom ? '\uFEFF' : '') + lines.join('\r\n') + '\r\n';
}

// Planilha no modelo do TikTok (só colunas usadas por algum produto + as obrigatórias)
export function productsCsv(products, currency = 'BRL') {
  const used = new Set(FIELDS.filter((f) => f.req).map((f) => f.key));
  for (const p of products) for (const k of Object.keys(p)) if (p[k] !== '' && p[k] != null) used.add(k);
  const headers = KEYS.filter((k) => used.has(k));
  const rows = products.map((p) => ({ ...p, price: priceText(p.price, currency), sale_price: p.sale_price != null ? priceText(p.sale_price, currency) : '' }));
  return toCsv(headers, rows);
}

// Feed no formato da Meta (Facebook e Instagram): mesmos produtos, nomes de coluna da Meta e o vídeo em video[0].url
const META_COLS = [['id', 'sku_id'], ['title', 'title'], ['description', 'description'], ['availability', 'availability'], ['condition', 'condition'],
  ['price', 'price'], ['sale_price', 'sale_price'], ['link', 'link'], ['image_link', 'image_link'], ['additional_image_link', 'additional_image_link'],
  ['brand', 'brand'], ['google_product_category', 'google_product_category'], ['product_type', 'product_type'], ['item_group_id', 'item_group_id'],
  ['gtin', 'gtin'], ['mpn', 'mpn'], ['color', 'color'], ['size', 'size'], ['gender', 'gender'], ['age_group', 'age_group'], ['material', 'material'], ['pattern', 'pattern'],
  ['custom_label_0', 'custom_label_0'], ['custom_label_1', 'custom_label_1'], ['custom_label_2', 'custom_label_2'], ['custom_label_3', 'custom_label_3'], ['custom_label_4', 'custom_label_4'],
  ['video[0].url', 'video_link']];
const META_REQ = new Set(['id', 'title', 'description', 'availability', 'condition', 'price', 'link', 'image_link', 'brand']);
export function productsCsvMeta(products, currency = 'BRL') {
  const used = new Set(META_REQ);
  for (const p of products) for (const [col, k] of META_COLS) if (p[k] !== '' && p[k] != null) used.add(col);
  const cols = META_COLS.filter(([col]) => used.has(col));
  const rows = products.map((p) => Object.fromEntries(cols.map(([col, k]) => [col,
    k === 'price' ? priceText(p.price, currency) : k === 'sale_price' ? (p.sale_price != null ? priceText(p.sale_price, currency) : '')
      : k === 'title' ? String(p.title || '').slice(0, 200) : k === 'description' ? String(p.description || p.title || '').slice(0, 9999) : p[k] ?? ''])));
  return toCsv(cols.map(([col]) => col), rows);
}

export function templateCsv(currency = 'BRL') {
  const ex = { sku_id: 'KIT-001', title: 'Kit Exemplo 3 peças', description: 'Descrição do produto', availability: 'in stock', condition: 'new', price: 199.9, sale_price: 149.9,
    link: 'https://sualoja.com.br/produtos/kit-001', image_link: 'https://sualoja.com.br/imagens/kit-001.jpg', brand: 'Sua Marca', item_group_id: 'KIT', product_type: 'Kits' };
  const headers = KEYS;
  return toCsv(headers, [{ ...ex, price: priceText(ex.price, currency), sale_price: priceText(ex.sale_price, currency) }]);
}

// Formato da API do TikTok (catalog/product/upload). CONFERIR nomes no primeiro envio real.
// Formato JSON de catalog/product/upload/ para catálogo ECOM (conferido no teste real com o TikTok:
// exige price_info e product_detail; condição e gênero em maiúsculas).
const up = (v) => (v ? String(v).trim().toUpperCase().replace(/\s+/g, '_') : undefined);
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''));
export function toTikTokProduct(p, currency = 'BRL') {
  const labels = clean({ custom_label_0: p.custom_label_0, custom_label_1: p.custom_label_1, custom_label_2: p.custom_label_2, custom_label_3: p.custom_label_3, custom_label_4: p.custom_label_4 });
  return clean({
    sku_id: p.sku_id,
    title: p.title,
    description: p.description || p.title,
    availability: up(p.availability || 'in stock'),
    brand: p.brand,
    image_url: p.image_link,
    additional_image_urls: p.additional_image_link ? p.additional_image_link.split(',').map((x) => x.trim()).filter(Boolean) : undefined,
    video_url: p.video_link,
    item_group_id: p.item_group_id,
    google_product_category: p.google_product_category,
    global_trade_item_number: p.gtin,
    manufacturer_part_number: p.mpn,
    product_detail: clean({
      condition: up(p.condition || 'new'),
      age_group: up(p.age_group), gender: up(p.gender),
      color: p.color, size: p.size, material: p.material, pattern: p.pattern,
      // sem tipo próprio, vai a categoria do Google (o TikTok aceita qualquer um dos dois e avisa se faltarem ambos)
      product_category: p.product_type || p.google_product_category,
    }),
    price_info: clean({ price: p.price, currency, sale_price: p.sale_price ?? undefined }),
    landing_page: { landing_page_url: p.link },
    extra_info: Object.keys(labels).length ? labels : undefined,
  });
}
