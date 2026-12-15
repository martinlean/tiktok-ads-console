// Planilha de campanhas: uma linha por anúncio, com tudo o que precisa para criar à mão no Gerenciador de
// Anúncios (ou conferir o que o console criou). Não é o modelo de importação oficial do TikTok: quando o
// arquivo oficial estiver em mãos, o mapeamento de colunas entra em COLUMNS sem mexer no resto.
import { one, all } from '../db.js';
import { KINDS, landingUrl } from '../tiktok/payloads.js';
import { planBatch, adVideos } from './bulk.js';
import { toCsv } from './products.js';
import { ws } from '../tenant.js';

const COLUMNS = ['conta', 'id_conta', 'moeda', 'campanha', 'id_campanha', 'tipo', 'objetivo', 'orcamento_campanha', 'conjunto', 'id_conjunto', 'orcamento_conjunto',
  'tipo_orcamento', 'locais', 'idades', 'genero', 'publico', 'posicionamento', 'evento_otimizacao', 'lance', 'catalogo', 'bc_catalogo', 'conjunto_produtos',
  'anuncio', 'id_anuncio', 'video', 'link_video', 'texto', 'cta', 'url_destino', 'identidade'];

function rowsFor(kind, cfg, items, videos) {
  const vid = new Map(videos.map((v) => [v.id, v]));
  const texts = (cfg.ad?.texts || []).filter(Boolean);
  const manual = KINDS[kind]?.manual !== false;
  const campaignBudget = manual ? cfg.budget?.level === 'campaign' : cfg.budget?.level !== 'adgroup';
  const amount = cfg.budget?.mode === 'BUDGET_MODE_INFINITE' ? 'sem limite' : Number(cfg.budget?.amount) || '';
  const t = cfg.targeting || {};
  const out = [];
  for (const it of items) {
    for (const g of it.plan.adgroups) {
      g.ads.forEach((a, i) => {
        const vs = adVideos(a).map((id) => vid.get(id) || { name: String(id) });
        out.push({
          conta: it.account, id_conta: it.advertiser_id, moeda: it.currency || '', campanha: it.campaign_name, id_campanha: it.campaign_id || '',
          tipo: KINDS[kind]?.label || kind, objetivo: `Smart+ ${KINDS[kind]?.catalog ? 'vendas com catálogo' : 'conversões no site'}`,
          orcamento_campanha: campaignBudget ? amount : '', conjunto: g.name, id_conjunto: g.adgroup_id || '', orcamento_conjunto: campaignBudget ? '' : amount,
          tipo_orcamento: cfg.budget?.mode === 'BUDGET_MODE_TOTAL' ? 'total' : 'diário (média semanal)',
          locais: (t.location_ids?.length ? t.location_ids : ['3469034']).join(' '), idades: (t.age_groups || []).join(' ') || 'todas',
          genero: t.gender || 'GENDER_UNLIMITED', publico: manual ? 'manual' : 'automático (ampliado pelo TikTok)', posicionamento: Array.isArray(cfg.placements) && cfg.placements.length ? cfg.placements.join(' ') : 'automático',
          evento_otimizacao: cfg.optimization_event || 'SHOPPING', lance: cfg.bid?.type === 'BID_TYPE_CUSTOM' ? `custo alvo ${cfg.bid.amount}` : 'menor custo',
          catalogo: cfg.catalog?.catalog_id || '', bc_catalogo: cfg.catalog?.bc_id || '', conjunto_produtos: cfg.catalog?.product_set_id || (KINDS[kind]?.catalog ? 'todos' : ''),
          anuncio: a.name, id_anuncio: a.ad_id || '', video: vs.map((v) => v.name).join(' | '), link_video: vs.map((v) => v.url || '').filter(Boolean).join(' | '),
          texto: !texts.length ? '' : manual ? texts[(it.seq + i) % texts.length] : texts.join(' || '), cta: cfg.ad?.call_to_action || 'SHOP_NOW', url_destino: landingUrl(cfg),
          identidade: cfg.identity?.display_name || '',
        });
      });
    }
  }
  return out;
}

// Antes de criar (mesmo pedido do "Revisar" da subida em massa)
export async function planCsvFromInput(input) {
  const plan = await planBatch(input);
  const tpl = await one('SELECT * FROM templates WHERE workspace_id=$2 AND id=$1', [input.template_id, ws()]);
  const videos = await all('SELECT id, name, url FROM videos WHERE workspace_id=$2 AND id = ANY($1)', [input.video_ids || [], ws()]);
  return { csv: toCsv(COLUMNS, rowsFor(tpl.kind, tpl.config, plan.items, videos), { sep: ';', bom: true }), rows: plan.totals.ads, totals: plan.totals, warnings: plan.warnings };
}

// De um lote que já existe (inclui os IDs do que já foi criado)
export async function planCsvFromBatch(batchId) {
  const batch = await one('SELECT * FROM batches WHERE workspace_id=$2 AND id=$1', [batchId, ws()]);
  if (!batch) throw Object.assign(new Error('lote não encontrado'), { status: 404 });
  const items = await all('SELECT i.*, a.name AS account, a.currency FROM batch_items i LEFT JOIN accounts a ON a.advertiser_id=i.advertiser_id AND a.workspace_id=$2 WHERE batch_id=$1 ORDER BY seq', [batchId, ws()]);
  const ids = [...new Set(items.flatMap((i) => i.plan.adgroups.flatMap((g) => g.ads.flatMap(adVideos))))];
  const videos = await all('SELECT id, name, url FROM videos WHERE workspace_id=$2 AND id = ANY($1)', [ids, ws()]);
  const rows = rowsFor(batch.kind, batch.config, items, videos);
  return { csv: toCsv(COLUMNS, rows, { sep: ';', bom: true }), rows: rows.length, name: batch.name };
}
