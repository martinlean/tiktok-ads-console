// Formatos de envio para criar campanha, conjunto e anúncio, por tipo de modelo.
// Tudo o que vai para a API sai DAQUI, num lugar só, para ajustar rápido no primeiro teste real.
// Cada nível aceita "extra" no modelo (JSON) que é mesclado por cima: dá para corrigir um campo pela tela,
// sem mexer no código. Campos marcados CONFERIR ainda não foram validados contra a API real.
import { tiktokTime } from '../util.js';

export const KINDS = {
  web: { label: 'Conversão no site (manual)', smart: false, catalog: false },
  catalog_manual: { label: 'Catálogo (manual)', smart: false, catalog: true },
  catalog_smart: { label: 'Catálogo Smart+', smart: true, catalog: true },
  web_smart: { label: 'Conversão no site Smart+', smart: true, catalog: false },
};

// Rotas por tipo. Smart+ tem rotas próprias (CONFERIR na documentação de Smart+ antes do primeiro lote).
export function paths(kind) {
  if (KINDS[kind]?.smart) {
    return {
      campaign: 'smart_plus/campaign/create/', adgroup: 'smart_plus/adgroup/create/', ad: 'smart_plus/ad/create/',
      campaignGet: 'smart_plus/campaign/get/', adgroupGet: 'smart_plus/adgroup/get/', adGet: 'smart_plus/ad/get/',
    };
  }
  return {
    campaign: 'campaign/create/', adgroup: 'adgroup/create/', ad: 'ad/create/',
    campaignGet: 'campaign/get/', adgroupGet: 'adgroup/get/', adGet: 'ad/get/',
  };
}

export const DEFAULT_UTM = 'utm_source=tiktok&utm_campaign=__CAMPAIGN_NAME__|__CAMPAIGN_ID__&utm_medium=__AID_NAME__|__AID__&utm_content=__CID_NAME__|__CID__';

export function landingUrl(cfg) {
  const base = cfg.ad?.landing_page_url || '';
  if (!base || cfg.ad?.utm === false || /__CID__/.test(base)) return base;
  return base + (base.includes('?') ? '&' : '?') + DEFAULT_UTM;
}

const budgetFields = (b) => (b?.mode === 'BUDGET_MODE_INFINITE' ? { budget_mode: 'BUDGET_MODE_INFINITE' } : { budget_mode: b?.mode || 'BUDGET_MODE_DAY', budget: Number(b?.amount) });

export function campaignBody(kind, cfg, advertiserId, name) {
  const campaignBudget = cfg.budget?.level === 'campaign';
  const body = {
    advertiser_id: advertiserId,
    campaign_name: name,
    objective_type: KINDS[kind]?.catalog ? 'PRODUCT_SALES' : (cfg.objective || 'WEB_CONVERSIONS'),
    ...(campaignBudget ? budgetFields(cfg.budget) : { budget_mode: 'BUDGET_MODE_INFINITE' }),
    operation_status: 'DISABLE',
  };
  if (KINDS[kind]?.catalog) body.campaign_product_source = 'CATALOG'; // CONFERIR
  return { ...body, ...(cfg.extra?.campaign || {}) };
}

export function adgroupBody(kind, cfg, ctx) {
  const t = cfg.targeting || {};
  const auto = !Array.isArray(cfg.placements) || !cfg.placements.length;
  const body = {
    advertiser_id: ctx.advertiserId,
    campaign_id: ctx.campaignId,
    adgroup_name: ctx.name,
    promotion_type: 'WEBSITE',
    placement_type: auto ? 'PLACEMENT_TYPE_AUTOMATIC' : 'PLACEMENT_TYPE_NORMAL',
    ...(auto ? {} : { placements: cfg.placements }),
    location_ids: t.location_ids?.length ? t.location_ids : ['3469034'], // Brasil
    ...(t.age_groups?.length ? { age_groups: t.age_groups } : {}),
    gender: t.gender || 'GENDER_UNLIMITED',
    ...(t.languages?.length ? { languages: t.languages } : {}),
    ...(cfg.budget?.level === 'campaign' ? {} : budgetFields(cfg.budget)),
    schedule_type: 'SCHEDULE_FROM_NOW',
    schedule_start_time: tiktokTime(cfg.schedule?.start ? new Date(cfg.schedule.start) : new Date(Date.now() + 10 * 60000)),
    optimization_goal: 'CONVERT',
    optimization_event: cfg.optimization_event || 'SHOPPING',
    pixel_id: ctx.pixelId,
    billing_event: 'OCPM',
    bid_type: cfg.bid?.type || 'BID_TYPE_NO_BID',
    ...(cfg.bid?.type === 'BID_TYPE_CUSTOM' && cfg.bid?.amount ? { conversion_bid_price: Number(cfg.bid.amount) } : {}),
    operation_status: 'DISABLE',
  };
  if (KINDS[kind]?.catalog) {
    Object.assign(body, {
      shopping_ads_type: 'VIDEO', // CONFERIR
      product_source: 'CATALOG', // CONFERIR
      catalog_id: cfg.catalog?.catalog_id,
      catalog_authorized_bc_id: cfg.catalog?.bc_id,
      ...(cfg.catalog?.product_set_id ? { product_set_id: cfg.catalog.product_set_id } : {}),
    });
  }
  return { ...body, ...(cfg.extra?.adgroup || {}) };
}

export function adBody(kind, cfg, ctx) {
  const texts = (cfg.ad?.texts || []).filter(Boolean);
  const creatives = ctx.ads.map((a, i) => ({
    ad_name: a.name,
    identity_type: ctx.identityType || 'CUSTOMIZED_USER',
    identity_id: ctx.identityId,
    ...(ctx.identityBcId ? { identity_authorized_bc_id: ctx.identityBcId } : {}),
    ad_format: 'SINGLE_VIDEO',
    video_id: a.tiktokVideoId,
    ...(a.coverImageId ? { image_ids: [a.coverImageId] } : {}),
    ad_text: texts.length ? texts[(ctx.seq + i) % texts.length] : '',
    call_to_action: cfg.ad?.call_to_action || 'SHOP_NOW',
    landing_page_url: landingUrl(cfg),
    ...(KINDS[kind]?.catalog ? { product_specific_type: cfg.catalog?.product_set_id ? 'PRODUCT_SET' : 'ALL' } : {}), // CONFERIR
    ...(cfg.extra?.creative || {}),
  }));
  return { advertiser_id: ctx.advertiserId, adgroup_id: ctx.adgroupId, creatives, ...(cfg.extra?.ad || {}) };
}

// Nomes únicos e previsíveis (a criação não é repetível às cegas: procuramos pelo nome antes)
export function nameFilter(level, name) {
  if (level === 'campaign') return { campaign_name: name };
  if (level === 'adgroup') return { adgroup_name: name };
  return { ad_name: name };
}
