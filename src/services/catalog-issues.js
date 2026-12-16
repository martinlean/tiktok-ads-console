// Problemas do catálogo agrupados em linguagem simples (para "N produtos precisam de você"),
// saúde do catálogo (fotos, marca) e marcas já usadas (sugestões da edição em massa).
import { all, one } from '../db.js';
import { getCatalog } from './catalog.js';

// Cada problema vira uma chave estável + rótulo em português + ação sugerida (photo | brand | price | edit)
const FIELD_PT = { sku_id: 'o código (SKU)', title: 'o título', description: 'a descrição', price: 'o preço', link: 'a página do produto', image_link: 'a foto principal', availability: 'a disponibilidade', condition: 'a condição' };
function classify(text, kind) {
  const t = String(text || '');
  let m;
  if (/^sem marca/.test(t)) return ['no_brand', 'Falta a marca', 'brand'];
  if (/preço promocional/.test(t)) return ['sale_price', 'Preço promocional maior que o cheio', 'price'];
  if (/preço precisa ser maior/.test(t)) return ['price_zero', 'Preço zerado', 'price'];
  if ((m = t.match(/^falta (\w+)/))) return [`missing_${m[1]}`, `Falta ${FIELD_PT[m[1]] || m[1]}`, m[1] === 'image_link' ? 'photo' : m[1] === 'price' ? 'price' : 'edit'];
  if ((m = t.match(/^(\w+) não é um link válido/))) return [`bad_link_${m[1]}`, m[1] === 'link' ? 'Link da página inválido' : 'Link da foto ou vídeo inválido', m[1] === 'image_link' ? 'photo' : 'edit'];
  if (/sem https/.test(t)) return ['no_https', 'Link sem https', 'edit'];
  if (/gif\/svg\/webp/.test(t)) return ['img_format', 'Foto em formato que o TikTok recusa', 'photo'];
  if (/disponibilidade/.test(t)) return ['availability', 'Disponibilidade não reconhecida', 'edit'];
  if (/condição/.test(t)) return ['condition', 'Condição não reconhecida', 'edit'];
  if (/título com mais/.test(t)) return ['long_title', 'Título longo demais', 'edit'];
  if (/sem descrição/.test(t)) return ['no_description', 'Sem descrição (usamos o título)', 'edit'];
  if (/preço em \w+, catálogo em/.test(t)) return ['currency', 'Preço em outra moeda', 'price'];
  return [`${kind}:${t.slice(0, 80)}`, t.charAt(0).toUpperCase() + t.slice(1, 120), 'edit'];
}
const IMAGE_KEY = { FILTERED: ['img_small', 'Foto menor que 500 × 500', 'photo'], FAIL: ['img_fail', 'O TikTok não baixou a foto', 'photo'], NO_FOUND: ['img_fail', 'O TikTok não baixou a foto', 'photo'], NOT_SUPPORTED: ['img_format', 'Foto em formato que o TikTok recusa', 'photo'] };

// Lê só os produtos com algum problema e devolve os grupos (do maior para o menor)
export async function catalogIssues(catalogId, { skusFor } = {}) {
  const cat = await getCatalog(catalogId);
  const rows = await all(`SELECT sku_id, valid, issues, review_status, review_info FROM catalog_products WHERE catalog_id=$1
    AND (NOT valid OR jsonb_array_length(COALESCE(issues->'warnings','[]'::jsonb)) > 0 OR review_status='rejected' OR review_info->>'image_problem' IS NOT NULL)`, [catalogId]);
  const groups = new Map();
  const add = ([key, label, action], kind, sku) => {
    const g = groups.get(key) || { key, label, action, kind, count: 0, skus: [] };
    if (g.skus.includes(sku)) return;
    if (kind === 'error' || (kind === 'rejected' && g.kind === 'warning')) g.kind = kind;
    g.count++; g.skus.push(sku); groups.set(key, g);
  };
  for (const r of rows) {
    for (const e of r.issues?.errors || []) add(classify(e, 'error'), 'error', r.sku_id);
    for (const w of r.issues?.warnings || []) add(classify(w, 'warning'), 'warning', r.sku_id);
    const i = r.review_info || {};
    if (i.image_status && IMAGE_KEY[i.image_status]) add(IMAGE_KEY[i.image_status], r.review_status === 'rejected' ? 'rejected' : 'warning', r.sku_id);
    if (r.review_status === 'rejected') {
      const reasons = (i.reasons || []).filter((x) => x.reason);
      if (reasons.length) for (const x of reasons) add([`rejected:${String(x.reason).slice(0, 80)}`, x.reason, /imag|foto|picture|image/i.test(x.reason) ? 'photo' : 'edit'], 'rejected', r.sku_id);
      else if (!IMAGE_KEY[i.image_status]) add(['rejected', 'Reprovado pelo TikTok', 'edit'], 'rejected', r.sku_id);
    }
  }
  if (skusFor) return groups.get(skusFor)?.skus || [];
  const list = [...groups.values()].sort((a, b) => (a.kind === 'warning') - (b.kind === 'warning') || b.count - a.count)
    .map(({ skus, ...g }) => ({ ...g, rejected: g.kind === 'rejected' }));
  const c = await one(`SELECT count(*)::int AS total,
      count(*) FILTER (WHERE COALESCE(data->>'image_link','') <> '' AND COALESCE(review_info->>'image_status','') NOT IN ('FILTERED','FAIL','NO_FOUND','NOT_SUPPORTED'))::int AS with_image,
      count(*) FILTER (WHERE COALESCE(data->>'brand','') <> '')::int AS with_brand,
      count(*) FILTER (WHERE COALESCE(data->>'google_product_category','') = '')::int AS inherit_category
    FROM catalog_products WHERE catalog_id=$1`, [catalogId]);
  const brands = await all(`SELECT data->>'brand' AS brand, count(*)::int AS n FROM catalog_products WHERE catalog_id=$1 AND COALESCE(data->>'brand','') <> ''
    GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 20`, [catalogId]);
  return { catalog_id: cat.catalog_id, products_with_issues: rows.length, groups: list, counts: c, brands };
}
