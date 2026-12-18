// Formatos de envio para criar campanha, conjunto e anúncio, por tipo de modelo.
// Tudo o que vai para a API sai DAQUI, num lugar só, para ajustar rápido no primeiro teste real.
// Cada nível aceita "extra" no modelo (JSON) que é mesclado por cima: dá para corrigir um campo pela tela,
// sem mexer no código. Campos marcados CONFERIR ainda não foram validados contra a API real.
//
// Desde 1º/jan/2027 o TikTok não cria mais campanhas "manuais antigas" (Legacy Manual Flow) de Vendas pelas
// rotas campaign/adgroup/ad/create. Tudo agora sai pelas rotas do Smart+ atualizado (smart_plus/...), que
// aceitam dois jeitos de trabalhar:
//   - controle manual: orçamento no conjunto, público escolhido (targeting_optimization_mode MANUAL),
//     posicionamentos escolhidos, lance definido e 1 vídeo por anúncio, sem criativos gerados pelo TikTok;
//   - automático: orçamento na campanha (CBO), público e posicionamentos automáticos e 1 anúncio por conjunto
//     com todos os vídeos e textos, para o TikTok combinar e otimizar.
// Campos conferidos na especificação oficial (SDK tiktok/tiktok-business-api-sdk, yml_files/smart_plus_*).
import { createHash } from 'node:crypto';
import { tiktokTime, brTime } from '../util.js';

export const KINDS = {
  web: { label: 'Conversão no site: controle manual', smart: true, manual: true, catalog: false },
  web_smart: { label: 'Conversão no site: Smart+ automático', smart: true, manual: false, catalog: false },
  catalog_manual: { label: 'Catálogo: controle manual', smart: true, manual: true, catalog: true },
  catalog_smart: { label: 'Catálogo: Smart+ automático', smart: true, manual: false, catalog: true },
  // Anúncio de catálogo: 1 anúncio por produto com o vídeo do produto (video_link), ligado ao produto (CUSTOMIZED_PRODUCTS)
  catalog_ads: { label: 'Anúncio de catálogo: controle manual', smart: true, manual: true, catalog: true, generated: true },
  catalog_ads_smart: { label: 'Anúncio de catálogo: Smart+ automático', smart: true, manual: false, catalog: true, generated: true },
};
export const isGenerated = (kind) => !!KINDS[kind]?.generated;
// Tipos que aparecem para criar modelo (config KINDS_OFFERED; 'all' = todos)
export const offeredKinds = (setting) => (String(setting || '').trim() === 'all' ? Object.keys(KINDS) : String(setting || '').split(',').map((x) => x.trim()).filter((k) => KINDS[k]));

// Todas as criações usam o Smart+ atualizado.
export function paths() {
  return {
    campaign: 'smart_plus/campaign/create/', adgroup: 'smart_plus/adgroup/create/', ad: 'smart_plus/ad/create/',
    campaignGet: 'smart_plus/campaign/get/', adgroupGet: 'smart_plus/adgroup/get/', adGet: 'smart_plus/ad/get/',
    reviewInfo: 'smart_plus/ad/review_info/',
  };
}
// Nome do campo de IDs por nível nas rotas smart_plus/.../status/update/ e get
export const ID_FIELD = { campaign: 'campaign_ids', adgroup: 'adgroup_ids', ad: 'smart_plus_ad_ids' };
export const adIdOf = (a) => String(a?.smart_plus_ad_id ?? a?.ad_id ?? '');

export const DEFAULT_UTM = 'utm_source=tiktok&utm_campaign=__CAMPAIGN_NAME__|__CAMPAIGN_ID__&utm_medium=__AID_NAME__|__AID__&utm_content=__CID_NAME__|__CID__';

export function landingUrl(cfg) {
  const base = cfg.ad?.landing_page_url || '';
  if (!base || cfg.ad?.utm === false || /__CID__/.test(base)) return base;
  return base + (base.includes('?') ? '&' : '?') + DEFAULT_UTM;
}

// request_id: número de 64 bits em texto. O mesmo pedido repetido (queda de rede) cria uma vez só.
export function requestId(...parts) {
  const h = createHash('sha256').update(parts.join('|')).digest();
  return (h.readBigUInt64BE(0) & 0x7fffffffffffffffn).toString();
}

// Smart+ só tem orçamento diário dinâmico (média da semana) ou total.
function budgetFields(b) {
  const total = b?.mode === 'BUDGET_MODE_TOTAL';
  return { budget_mode: total ? 'BUDGET_MODE_TOTAL' : 'BUDGET_MODE_DYNAMIC_DAILY_BUDGET', budget: Number(b?.amount) };
}
const isManual = (kind) => KINDS[kind]?.manual !== false;
// No automático o orçamento fica na campanha; no manual, onde o modelo mandar (padrão: conjunto).
const campaignBudget = (kind, cfg) => (isManual(kind) ? cfg.budget?.level === 'campaign' : cfg.budget?.level !== 'adgroup');

export function campaignBody(kind, cfg, advertiserId, name, rid = name) {
  const cbo = campaignBudget(kind, cfg);
  const body = {
    advertiser_id: advertiserId,
    request_id: requestId(advertiserId, 'campaign', rid),
    campaign_name: name,
    objective_type: 'WEB_CONVERSIONS',
    sales_destination: 'WEBSITE',
    budget_optimize_on: cbo,
    ...(cbo ? budgetFields(cfg.budget) : {}),
    operation_status: 'DISABLE',
  };
  if (KINDS[kind]?.catalog) Object.assign(body, { catalog_enabled: true, catalog_type: 'ECOMMERCE' }); // catalog_type: CONFERIR
  return { ...body, ...(cfg.extra?.campaign || {}) };
}

export function adgroupBody(kind, cfg, ctx) {
  const t = cfg.targeting || {};
  const manual = isManual(kind);
  const manualPlacements = Array.isArray(cfg.placements) && cfg.placements.length > 0;
  const targeting = {
    location_ids: t.location_ids?.length ? t.location_ids : ['3469034'], // Brasil
    ...(t.age_groups?.length ? { age_groups: t.age_groups } : {}),
    gender: t.gender || 'GENDER_UNLIMITED',
    ...(t.languages?.length ? { languages: t.languages } : {}),
    ...(t.interest_category_ids?.length ? { interest_category_ids: t.interest_category_ids } : {}),
    ...(t.audience_ids?.length ? { audience_ids: t.audience_ids } : {}),
    ...(t.excluded_audience_ids?.length ? { excluded_audience_ids: t.excluded_audience_ids } : {}),
    // Comportamentos: [{ action_scene, action_period, video_user_actions, action_category_ids }]
    ...(t.actions?.length ? { actions: t.actions.filter((a) => a.action_category_ids?.length) } : {}),
    ...(t.operating_systems?.length ? { operating_systems: t.operating_systems } : {}),
    ...(t.min_android_version && t.operating_systems?.includes('ANDROID') ? { min_android_version: t.min_android_version } : {}),
    ...(t.min_ios_version && t.operating_systems?.includes('IOS') ? { min_ios_version: t.min_ios_version } : {}),
  };
  if (targeting.actions && !targeting.actions.length) delete targeting.actions;
  const body = {
    advertiser_id: ctx.advertiserId,
    request_id: requestId(ctx.advertiserId, 'adgroup', ctx.campaignId, ctx.name),
    campaign_id: ctx.campaignId,
    adgroup_name: ctx.name,
    promotion_type: 'WEBSITE',
    optimization_goal: 'CONVERT',
    optimization_event: cfg.optimization_event || 'SHOPPING',
    pixel_id: ctx.pixelId,
    billing_event: 'OCPM',
    bid_type: cfg.bid?.type || 'BID_TYPE_NO_BID',
    ...(cfg.bid?.type === 'BID_TYPE_CUSTOM' && cfg.bid?.amount ? { conversion_bid_price: Number(cfg.bid.amount) } : {}),
    // Público: manual usa exatamente o que está no modelo; automático deixa o TikTok buscar (local e idade viram ponto de partida)
    targeting_optimization_mode: manual ? 'MANUAL' : 'AUTOMATIC',
    targeting_spec: targeting,
    placement_type: manualPlacements ? 'PLACEMENT_TYPE_NORMAL' : 'PLACEMENT_TYPE_AUTOMATIC',
    ...(manualPlacements ? { placements: cfg.placements } : {}),
    ...(campaignBudget(kind, cfg) ? {} : budgetFields(cfg.budget)),
    schedule_type: cfg.schedule?.end ? 'SCHEDULE_START_END' : 'SCHEDULE_FROM_NOW',
    schedule_start_time: tiktokTime(cfg.schedule?.start ? brTime(cfg.schedule.start) : new Date(Date.now() + 10 * 60000)),
    ...(cfg.schedule?.end ? { schedule_end_time: tiktokTime(brTime(cfg.schedule.end)) } : {}),
    operation_status: 'DISABLE',
  };
  if (KINDS[kind]?.catalog) {
    Object.assign(body, {
      product_source: 'CATALOG', // CONFERIR
      catalog_id: cfg.catalog?.catalog_id,
      ...(cfg.catalog?.bc_id ? { catalog_authorized_bc_id: cfg.catalog.bc_id } : {}),
    });
  }
  return { ...body, ...(cfg.extra?.adgroup || {}) };
}

/**
 * Um anúncio Smart+ (até 50 criativos). ctx.videos: [{tiktokVideoId, coverImageId}].
 * Manual: chamado 1 vez por vídeo (1 criativo e 1 texto por anúncio). Automático: 1 vez por conjunto com tudo.
 */
export function adBody(kind, cfg, ctx) {
  const manual = isManual(kind);
  const texts = (cfg.ad?.texts || []).filter(Boolean);
  const pick = manual ? (texts.length ? [texts[ctx.seq % texts.length]] : []) : texts;
  const generated = isGenerated(kind);
  const identity = {
    identity_type: ctx.identityType || 'CUSTOMIZED_USER',
    identity_id: ctx.identityId,
    ...(ctx.identityBcId ? { identity_authorized_bc_id: ctx.identityBcId } : {}),
  };
  // Anúncio de catálogo: o vídeo do próprio produto (video_link do catálogo), um anúncio por produto
  const creative_list = ctx.videos.map((v) => ({
    creative_info: {
      ad_format: 'SINGLE_VIDEO',
      video_info: { video_id: v.tiktokVideoId },
      ...(v.coverImageId ? { image_info: [{ web_uri: v.coverImageId }] } : {}), // CONFERIR: capa por ID de imagem
      identity_type: ctx.identityType || 'CUSTOMIZED_USER',
      identity_id: ctx.identityId,
      ...(ctx.identityBcId ? { identity_authorized_bc_id: ctx.identityBcId } : {}),
      ...(cfg.extra?.creative || {}),
    },
  }));
  const ad_configuration = {
    // Manual: não deixa o TikTok gerar e somar criativos novos durante a veiculação
    ...(manual ? { creative_auto_add_toggle: false } : {}),
    // Anúncio não Spark (todos os tipos): o TikTok exige a identidade também na configuração do anúncio
    identity_type: identity.identity_type, identity_id: identity.identity_id,
    ...(identity.identity_authorized_bc_id ? { identity_authorized_bc_id: identity.identity_authorized_bc_id } : {}),
    // Anúncio de catálogo: o TikTok não gera criativo (usa o vídeo do produto)
    ...(generated ? { catalog_creative_toggle: false } : {}),
    ...(generated && ctx.productId ? { product_specific_type: 'CUSTOMIZED_PRODUCTS', product_ids: [String(ctx.productId)] }
      : KINDS[kind]?.catalog ? {
        product_specific_type: cfg.catalog?.product_set_id ? 'PRODUCT_SET' : 'ALL', // CONFERIR
        ...(cfg.catalog?.product_set_id ? { product_set_id: cfg.catalog.product_set_id } : {}),
      } : {}),
  };
  return {
    advertiser_id: ctx.advertiserId,
    adgroup_id: ctx.adgroupId,
    ad_name: ctx.name,
    operation_status: 'DISABLE',
    creative_list,
    ...(pick.length ? { ad_text_list: pick.map((ad_text) => ({ ad_text })) } : {}),
    call_to_action_list: [{ call_to_action: cfg.ad?.call_to_action || 'SHOP_NOW' }],
    // No anúncio de catálogo cada produto leva ao link dele (catálogo); o link do modelo é opcional
    // Anúncio de catálogo: o link do próprio produto (com as UTMs do modelo); senão o link do modelo
    landing_page_url_list: [{ landing_page_url: generated && ctx.productLink ? landingUrl({ ...cfg, ad: { ...cfg.ad, landing_page_url: ctx.productLink } }) : landingUrl(cfg) }],
    ...(Object.keys(ad_configuration).length ? { ad_configuration } : {}),
    ...(cfg.extra?.ad || {}),
  };
}

// Nomes únicos e previsíveis (a criação não é repetível às cegas: procuramos pelo nome antes)
export function nameFilter(level, name) {
  if (level === 'campaign') return { campaign_name: name };
  if (level === 'adgroup') return { adgroup_name: name };
  return { ad_name: name };
}
