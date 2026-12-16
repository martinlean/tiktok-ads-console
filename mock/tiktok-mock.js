// Simulador da Marketing API do TikTok (v1.3) para testar tudo sem o app aprovado.
// Use: TIKTOK_API_BASE=http://localhost:4010/open_api/v1.3 e TIKTOK_AUTH_URL=http://localhost:4010/portal/auth
// Opções: MOCK_FLAKY=0.1 (10% de erro 40100), MOCK_DROP_CREATE_ONCE=1 (a 1ª campanha é criada mas a resposta cai).
import http from 'node:http';

const port = Number(process.env.MOCK_PORT || 4010);
const flaky = Number(process.env.MOCK_FLAKY || 0);
let dropOnce = process.env.MOCK_DROP_CREATE_ONCE === '1';
let seq = 7000000000000000000n;
const id = () => String(++seq);

const S = {
  token: 'mock_token_abc',
  bcs: [{ bc_id: '7100000000000000001', name: 'BC Principal' }, { bc_id: '7100000000000000002', name: 'BC Escala' }],
  advertisers: [
    { advertiser_id: '7200000000000000001', name: 'Conta 01', bc: 0, currency: 'BRL', timezone: 'America/Sao_Paulo', status: 'STATUS_ENABLE' },
    { advertiser_id: '7200000000000000002', name: 'Conta 02', bc: 0, currency: 'BRL', timezone: 'America/Sao_Paulo', status: 'STATUS_ENABLE' },
    { advertiser_id: '7200000000000000003', name: 'Conta 03', bc: 0, currency: 'BRL', timezone: 'America/Sao_Paulo', status: 'STATUS_ENABLE' },
    { advertiser_id: '7200000000000000004', name: 'Conta 04', bc: 1, currency: 'BRL', timezone: 'America/Sao_Paulo', status: 'STATUS_ENABLE' },
    { advertiser_id: '7200000000000000005', name: 'Conta 05', bc: 1, currency: 'BRL', timezone: 'America/Sao_Paulo', status: 'STATUS_ENABLE' },
    { advertiser_id: '7200000000000000006', name: 'Conta suspensa', bc: 1, currency: 'BRL', timezone: 'America/Sao_Paulo', status: 'STATUS_LIMIT' },
  ],
  pixels: {}, identities: {}, videos: {}, images: {},
  campaigns: [], adgroups: [], ads: [], catalogs: [], products: [], sets: [], events: [],
  calls: 0, perPath: {},
};
for (const a of S.advertisers) {
  S.pixels[a.advertiser_id] = [{ pixel_id: id(), pixel_name: 'Pixel Loja' }];
  S.identities[a.advertiser_id] = [];
}
const created = Date.now();

function out(res, code, message, data) {
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ code, message, data, request_id: id() }));
}
const need = (obj, keys) => keys.filter((k) => obj[k] === undefined || obj[k] === null || obj[k] === '');

function parse(u, body) {
  const p = {};
  for (const [k, v] of u.searchParams) { if (/^[\[{]/.test(v)) { try { p[k] = JSON.parse(v.replace(/(?<![\w".])(\d{16,})(?![\w".])/g, '"$1"')); } catch { p[k] = v; } } else p[k] = v; }
  return { ...p, ...body };
}
const page = (list, p) => {
  const size = Number(p.page_size || 10), n = Number(p.page || 1);
  return { list: list.slice((n - 1) * size, n * size), page_info: { page: n, page_size: size, total_number: list.length, total_page: Math.max(1, Math.ceil(list.length / size)) } };
};

function spendOf(g) {
  if (g.status !== 'ENABLE' || !g.enabledAt) return g.spend || 0;
  const mins = (Date.now() - g.enabledAt) / 60000;
  return Math.round(((g.spend || 0) + mins * 2.5 * (g.rate || 1)) * 100) / 100;
}

const routes = {
  'oauth2/access_token/': (p) => (p.auth_code === 'mock_code' && p.app_id && p.secret ? [0, 'OK', { access_token: S.token, advertiser_ids: S.advertisers.map((a) => a.advertiser_id), scope: [1, 2, 3, 4] }] : [40001, 'invalid auth_code']),
  'oauth2/advertiser/get/': () => [0, 'OK', { list: S.advertisers.map((a) => ({ advertiser_id: a.advertiser_id, advertiser_name: a.name })) }],
  'bc/get/': () => [0, 'OK', { list: S.bcs.map((b) => ({ bc_info: { bc_id: b.bc_id, name: b.name } })), page_info: { total_page: 1 } }],
  'bc/asset/get/': (p) => {
    const i = S.bcs.findIndex((b) => b.bc_id === String(p.bc_id));
    return [0, 'OK', page(S.advertisers.filter((a) => a.bc === i).map((a) => ({ asset_id: a.advertiser_id, asset_name: a.name, asset_type: 'ADVERTISER' })), p)];
  },
  'advertiser/info/': (p) => [0, 'OK', { list: S.advertisers.filter((a) => (p.advertiser_ids || []).map(String).includes(a.advertiser_id)).map((a) => ({ advertiser_id: a.advertiser_id, name: a.name, currency: a.currency, timezone: a.timezone, status: a.status, balance: 1000 })) }],
  'pixel/list/': (p) => [0, 'OK', { pixels: S.pixels[p.advertiser_id] || [] }],
  'identity/get/': (p) => [0, 'OK', { identity_list: S.identities[p.advertiser_id] || [] }],
  'identity/create/': (p) => {
    if (need(p, ['advertiser_id', 'display_name']).length) return [40002, 'display_name is required'];
    const it = { identity_id: id(), identity_type: 'CUSTOMIZED_USER', display_name: p.display_name };
    (S.identities[p.advertiser_id] ||= []).push(it);
    return [0, 'OK', { identity_id: it.identity_id }];
  },
  'file/video/ad/upload/': (p) => {
    if (p.upload_type !== 'UPLOAD_BY_URL' || !/^https?:\/\//.test(p.video_url || '')) return [40002, 'video_url invalid'];
    const v = { video_id: `v10033g50000${id()}`, advertiser_id: p.advertiser_id, url: p.video_url, video_cover_url: `https://p16-mock.tiktokcdn.com/cover/${id()}.jpg` };
    S.videos[v.video_id] = v;
    return [0, 'OK', [{ video_id: v.video_id, video_cover_url: v.video_cover_url, file_name: p.file_name }]];
  },
  'file/video/ad/info/': (p) => [0, 'OK', { list: (p.video_ids || []).map((v) => S.videos[v]).filter(Boolean) }],
  'file/image/ad/upload/': (p) => { const im = id(); S.images[im] = p.image_url; return [0, 'OK', { image_id: `ad-site-i18n-sg/${im}` }]; },

  'campaign/create/': (p, res) => {
    const miss = need(p, ['advertiser_id', 'campaign_name', 'objective_type', 'budget_mode']);
    if (miss.length) return [40002, `${miss[0]} is required`];
    if (S.campaigns.some((c) => c.advertiser_id === p.advertiser_id && c.campaign_name === p.campaign_name)) return [40002, 'campaign name already exists'];
    const c = { ...p, campaign_id: id(), operation_status: p.operation_status || 'ENABLE', smart: !!p.__smart };
    S.campaigns.push(c);
    if (dropOnce) { dropOnce = false; res.destroy(); return null; }
    return [0, 'OK', { campaign_id: c.campaign_id }];
  },
  'campaign/get/': (p) => {
    const f = p.filtering || {};
    return [0, 'OK', page(S.campaigns.filter((c) => c.advertiser_id === p.advertiser_id && (!f.campaign_name || c.campaign_name.includes(f.campaign_name))), p)];
  },
  'adgroup/create/': (p) => {
    const miss = need(p, ['advertiser_id', 'campaign_id', 'adgroup_name', 'location_ids', 'optimization_goal', 'billing_event', 'pixel_id', 'schedule_type']);
    if (miss.length) return [40002, `${miss[0]} is required`];
    if (!S.campaigns.some((c) => c.campaign_id === p.campaign_id)) return [40002, 'campaign not found'];
    if (p.budget_mode === 'BUDGET_MODE_DAY' && Number(p.budget) < 20) return [40002, 'budget must be at least 20 BRL'];
    if (p.product_source === 'CATALOG' && !p.catalog_id) return [40002, 'catalog_id is required'];
    const g = { ...p, adgroup_id: id(), status: p.operation_status === 'DISABLE' ? 'DISABLE' : 'ENABLE', spend: 0, rate: 0.6 + Math.random() };
    S.adgroups.push(g);
    return [0, 'OK', { adgroup_id: g.adgroup_id }];
  },
  'adgroup/get/': (p) => {
    const f = p.filtering || {};
    const list = S.adgroups.filter((g) => g.advertiser_id === p.advertiser_id && (!f.campaign_ids || f.campaign_ids.includes(g.campaign_id)) && (!f.adgroup_name || g.adgroup_name.includes(f.adgroup_name)));
    return [0, 'OK', page(list.map((g) => ({ ...g, operation_status: g.status })), p)];
  },
  'ad/create/': (p) => {
    if (!S.adgroups.some((g) => g.adgroup_id === p.adgroup_id)) return [40002, 'adgroup not found'];
    for (const c of p.creatives || []) {
      const miss = need(c, ['ad_name', 'identity_id', 'identity_type', 'ad_format', 'video_id', 'landing_page_url', 'call_to_action']);
      if (miss.length) return [40002, `creatives.${miss[0]} is required`];
      if (!S.videos[c.video_id] || S.videos[c.video_id].advertiser_id !== p.advertiser_id) return [40002, 'video does not belong to this advertiser'];
    }
    const ids = (p.creatives || []).map((c) => {
      const a = { ...c, ad_id: id(), adgroup_id: p.adgroup_id, advertiser_id: p.advertiser_id, operation_status: 'DISABLE', at: Date.now(), reject: /REJEITAR/i.test(c.ad_text || '') };
      S.ads.push(a);
      return a.ad_id;
    });
    return [0, 'OK', { ad_ids: ids }];
  },
  'ad/get/': (p) => {
    const f = p.filtering || {};
    const list = S.ads.filter((a) => a.advertiser_id === p.advertiser_id && (!f.adgroup_ids || f.adgroup_ids.includes(a.adgroup_id)) && (!f.ad_ids || f.ad_ids.map(String).includes(a.ad_id)))
      .map((a) => ({ ...a, secondary_status: Date.now() - a.at < 3000 ? 'AD_STATUS_IN_REVIEW' : a.reject ? 'AD_STATUS_REJECT' : (a.operation_status === 'ENABLE' ? 'AD_STATUS_DELIVERY_OK' : 'AD_STATUS_DISABLE') }));
    return [0, 'OK', page(list, p)];
  },
  'ad/review_info/': (p) => [0, 'OK', { ad_review_map: Object.fromEntries((p.ad_ids || []).map((x) => [x, { reject_info: [{ reason: 'Texto do anúncio com promessa exagerada (simulado)' }] }])) }],
  'report/integrated/get/': (p) => {
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
    const rows = S.adgroups.filter((g) => g.advertiser_id === p.advertiser_id).map((g) => {
      const camp = S.campaigns.find((c) => c.campaign_id === g.campaign_id);
      const m = { spend: String(spendOf(g)), impressions: String(Math.round(spendOf(g) * 90)), clicks: String(Math.round(spendOf(g) * 2)), campaign_id: g.campaign_id, campaign_name: camp?.campaign_name, adgroup_name: g.adgroup_name };
      if ((p.metrics || []).includes('complete_payment')) m.complete_payment = '0';
      return { dimensions: { adgroup_id: g.adgroup_id, stat_time_day: `${day} 00:00:00` }, metrics: m };
    });
    return [0, 'OK', page(rows, p)];
  },
  'catalog/create/': (p) => {
    if (need(p, ['bc_id', 'name']).length) return [40002, 'name: Missing data for required field.'];
    const c = { catalog_id: id(), bc_id: String(p.bc_id), catalog_name: p.name, catalog_conf: p.catalog_conf };
    S.catalogs.push(c);
    return [0, 'OK', { catalog_id: c.catalog_id }];
  },
  'catalog/get/': (p) => [0, 'OK', page(S.catalogs.filter((c) => c.bc_id === String(p.bc_id)), p)],
  'catalog/product/upload/': (p) => {
    if (!S.catalogs.some((c) => c.catalog_id === p.catalog_id)) return [40002, 'catalog not found'];
    for (const pr of p.products || []) {
      if (need(pr, ['sku_id', 'title', 'image_url']).length || !pr.price_info?.price || !pr.product_detail) return [40002, `product ${pr.sku_id}: 'price_info' and 'product_detail' are required in 'ECOM' catalog`];
      S.products = S.products.filter((x) => !(x.catalog_id === p.catalog_id && x.sku_id === pr.sku_id));
      S.products.push({ ...pr, catalog_id: p.catalog_id, audit_status: 'APPROVED' });
    }
    return [0, 'OK', { feed_log_id: id() }];
  },
  'catalog/product/get/': (p) => [0, 'OK', page(S.products.filter((x) => x.catalog_id === p.catalog_id), p)],
  'catalog/set/create/': (p) => { const s = { product_set_id: id(), ...p }; S.sets.push(s); return [0, 'OK', { product_set_id: s.product_set_id }]; },
  'catalog/set/update/': (p) => { const s = S.sets.find((x) => String(x.product_set_id) === String(p.product_set_id)); if (!s) return [40002, 'product set not found']; s.product_set_name = p.product_set_name; return [0, 'OK', { product_set_id: s.product_set_id }]; },
  'catalog/set/delete/': (p) => { const ids = (p.product_set_ids || []).map(String); S.sets = S.sets.filter((x) => !ids.includes(String(x.product_set_id))); return [0, 'OK', { product_set_ids: ids }]; },
  'catalog/feed/create/': (p) => [0, 'OK', { feed_id: id(), feed_name: p.feed_name }],
  'event/track/': (p) => { S.events.push(p); return [0, 'OK', {}]; },
};
// Status
for (const level of ['campaign', 'adgroup', 'ad']) {
  routes[`${level}/status/update/`] = (p) => {
    const ids = (p[`${level}_ids`] || []).map(String);
    const coll = level === 'campaign' ? S.campaigns : level === 'adgroup' ? S.adgroups : S.ads;
    for (const o of coll) if (ids.includes(String(o[`${level}_id`]))) {
      if (level === 'adgroup') { if (p.operation_status === 'ENABLE' && o.status !== 'ENABLE') o.enabledAt = Date.now(); if (p.operation_status === 'DISABLE') { o.spend = spendOf(o); o.enabledAt = null; } o.status = p.operation_status; }
      else o.operation_status = p.operation_status;
    }
    return [0, 'OK', { [`${level}_ids`]: ids }];
  };
}
// Desde 1º/jan/2027 as rotas antigas não criam mais campanhas manuais de Vendas (Legacy Manual Flow)
const LEGACY_CUTOFF = 'Legacy Manual Flow campaigns can no longer be created. Use the Upgraded Smart+ APIs.';
const legacyCampaign = routes['campaign/create/'];
routes['campaign/create/'] = (p, res) => (/WEB_CONVERSIONS|PRODUCT_SALES|APP_PROMOTION|LEAD_GENERATION/.test(p.objective_type || '') ? [40002, LEGACY_CUTOFF] : legacyCampaign(p, res));
routes['adgroup/create/'] = () => [40002, LEGACY_CUTOFF];
routes['ad/create/'] = () => [40002, LEGACY_CUTOFF];

// Smart+ atualizado (formato do SDK oficial, yml_files/smart_plus_*)
const byRequest = new Map(); // request_id → id criado (o mesmo pedido repetido não cria de novo)
const isReqId = (v) => /^\d{1,19}$/.test(String(v ?? ''));
const sp = {
  'smart_plus/campaign/create/': (p, res) => {
    const miss = need(p, ['advertiser_id', 'request_id', 'campaign_name', 'objective_type']);
    if (miss.length) return [40002, `${miss[0]} is required`];
    if (!isReqId(p.request_id)) return [40002, 'request_id must be a 64-bit integer string'];
    if (byRequest.has(`c:${p.request_id}`)) return [0, 'OK', { campaign_id: byRequest.get(`c:${p.request_id}`) }];
    if (p.objective_type !== 'WEB_CONVERSIONS' && p.objective_type !== 'APP_PROMOTION' && p.objective_type !== 'LEAD_GENERATION') return [40002, 'objective_type not supported'];
    const cbo = p.budget_optimize_on !== false;
    if (cbo && (need(p, ['budget_mode', 'budget']).length)) return [40002, 'budget is required when budget_optimize_on is true'];
    if (p.budget_mode && !['BUDGET_MODE_DYNAMIC_DAILY_BUDGET', 'BUDGET_MODE_TOTAL'].includes(p.budget_mode)) return [40002, 'budget_mode invalid'];
    if (S.campaigns.some((c) => c.advertiser_id === p.advertiser_id && c.campaign_name === p.campaign_name)) return [40002, 'campaign name already exists'];
    const c = { ...p, campaign_id: id(), operation_status: p.operation_status || 'ENABLE', smart: true, cbo };
    S.campaigns.push(c);
    byRequest.set(`c:${p.request_id}`, c.campaign_id);
    if (dropOnce) { dropOnce = false; res.destroy(); return null; }
    return [0, 'OK', { campaign_id: c.campaign_id }];
  },
  'smart_plus/adgroup/create/': (p) => {
    const miss = need(p, ['advertiser_id', 'request_id', 'campaign_id', 'adgroup_name', 'optimization_goal', 'billing_event', 'promotion_type', 'schedule_type', 'schedule_start_time', 'targeting_spec', 'pixel_id']);
    if (miss.length) return [40002, `${miss[0]} is required`];
    if (!isReqId(p.request_id)) return [40002, 'request_id must be a 64-bit integer string'];
    if (byRequest.has(`g:${p.request_id}`)) return [0, 'OK', { adgroup_id: byRequest.get(`g:${p.request_id}`) }];
    if (!p.targeting_spec.location_ids?.length) return [40002, 'targeting_spec.location_ids is required'];
    if (p.location_ids) return [40002, 'location_ids must be inside targeting_spec'];
    const camp = S.campaigns.find((c) => c.campaign_id === p.campaign_id && c.smart);
    if (!camp) return [40002, 'campaign not found'];
    if (camp.cbo && p.budget) return [40002, 'budget must be set on the campaign when budget_optimize_on is true'];
    if (!camp.cbo && !p.budget) return [40002, 'budget is required when campaign budget optimization is off'];
    if (p.budget && Number(p.budget) < 20) return [40002, 'budget must be at least 20 BRL'];
    if (p.placement_type === 'PLACEMENT_TYPE_NORMAL' && !p.placements?.length) return [40002, 'placements is required'];
    if (camp.catalog_enabled && !p.catalog_id) return [40002, 'catalog_id is required'];
    const g = { ...p, adgroup_id: id(), status: p.operation_status === 'DISABLE' ? 'DISABLE' : 'ENABLE', spend: 0, rate: 0.6 + Math.random(), smart: true };
    S.adgroups.push(g);
    byRequest.set(`g:${p.request_id}`, g.adgroup_id);
    return [0, 'OK', { adgroup_id: g.adgroup_id }];
  },
  'smart_plus/ad/create/': (p) => {
    if (!S.adgroups.some((g) => g.adgroup_id === p.adgroup_id && g.smart)) return [40002, 'adgroup not found'];
    if (need(p, ['ad_name']).length) return [40002, 'ad_name is required'];
    const list = p.creative_list || [];
    if (!list.length || list.length > 50) return [40002, 'creative_list must have 1 to 50 items'];
    for (const c of list) {
      const ci = c.creative_info || {};
      const miss = need(ci, ['ad_format', 'identity_id', 'identity_type']);
      if (miss.length) return [40002, `creative_info.${miss[0]} is required`];
      const v = ci.video_info?.video_id;
      if (!v) return [40002, 'creative_info.video_info.video_id is required'];
      if (!S.videos[v] || S.videos[v].advertiser_id !== p.advertiser_id) return [40002, 'video does not belong to this advertiser'];
    }
    if (!p.landing_page_url_list?.[0]?.landing_page_url) return [40002, 'landing_page_url_list is required'];
    const texts = (p.ad_text_list || []).map((t) => t.ad_text).join(' ');
    const a = { ...p, smart_plus_ad_id: id(), operation_status: 'DISABLE', at: Date.now(), reject: /REJEITAR/i.test(texts) };
    a.ad_id = a.smart_plus_ad_id;
    S.ads.push(a);
    return [0, 'OK', { smart_plus_ad_id: a.smart_plus_ad_id }];
  },
  'smart_plus/campaign/get/': (p) => routes['campaign/get/'](p),
  'smart_plus/adgroup/get/': (p) => routes['adgroup/get/'](p),
  'smart_plus/ad/get/': (p) => {
    const f = p.filtering || {};
    const list = S.ads.filter((a) => a.smart_plus_ad_id && a.advertiser_id === p.advertiser_id && (!f.adgroup_ids || f.adgroup_ids.includes(a.adgroup_id)) && (!f.smart_plus_ad_ids || f.smart_plus_ad_ids.map(String).includes(a.smart_plus_ad_id)))
      .map(({ ad_id, ...a }) => ({ ...a, secondary_status: Date.now() - a.at < 3000 ? 'AD_STATUS_IN_REVIEW' : a.reject ? 'AD_STATUS_REJECT' : (a.operation_status === 'ENABLE' ? 'AD_STATUS_DELIVERY_OK' : 'AD_STATUS_DISABLE') }));
    return [0, 'OK', page(list, p)];
  },
  'smart_plus/ad/review_info/': (p) => [0, 'OK', { ad_review_map: Object.fromEntries((p.smart_plus_ad_ids || []).map((x) => [x, { reject_info: [{ reason: 'Texto do anúncio com promessa exagerada (simulado)' }] }])) }],
};
Object.assign(routes, sp);
for (const level of ['campaign', 'adgroup', 'ad']) {
  const key = level === 'ad' ? 'smart_plus_ad_ids' : `${level}_ids`;
  routes[`smart_plus/${level}/status/update/`] = (p) => {
    if (level === 'ad' && p.ad_ids) return [40002, 'use smart_plus_ad_ids'];
    return routes[`${level}/status/update/`]({ ...p, [`${level}_ids`]: p[key] });
  };
}

const minBudget = (v) => (Number(v) < 20 ? [40002, 'budget must be at least 20 BRL'] : null);
routes['smart_plus/campaign/update/'] = routes['campaign/update/'] = (p) => {
  const c = S.campaigns.find((x) => String(x.campaign_id) === String(p.campaign_id) && x.advertiser_id === String(p.advertiser_id));
  if (!c) return [40002, 'campaign not found'];
  if (p.budget !== undefined) { if (c.cbo === false || (!c.cbo && !c.budget)) return [40002, 'campaign budget optimization is off: set the budget on the ad groups']; const bad = minBudget(p.budget); if (bad) return bad; c.budget = Number(p.budget); }
  return [0, 'OK', { campaign_id: c.campaign_id }];
};
const setGroupBudget = (adv, gid, budget) => {
  const g = S.adgroups.find((x) => String(x.adgroup_id) === String(gid) && x.advertiser_id === String(adv));
  if (!g) return [40002, 'adgroup not found'];
  const camp = S.campaigns.find((c) => c.campaign_id === g.campaign_id);
  if (camp?.cbo) return [40002, 'budget is set on the campaign when budget_optimize_on is true'];
  const bad = minBudget(budget); if (bad) return bad;
  g.budget = Number(budget); return null;
};
routes['smart_plus/adgroup/update/'] = (p) => setGroupBudget(p.advertiser_id, p.adgroup_id, p.budget) || [0, 'OK', { adgroup_id: p.adgroup_id }];
routes['adgroup/budget/update/'] = (p) => { for (const b of p.budget || []) { const e = setGroupBudget(p.advertiser_id, b.adgroup_id, b.budget); if (e) return e; } return [0, 'OK', {}]; };

const HP = { charges: {}, keys: {}, n: 0 };
const MAILS = [];
const HP_KEY = 'hp_live_chave_de_teste_9f3a';
async function hubpay(req, res, u) {
  const out = (st, body) => { res.writeHead(st, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
  const m = u.pathname.match(/^\/__hubpay\/(pay|refund)\/(.+)$/);
  if (m) { const c = HP.charges[m[2]]; if (!c) return out(404, {}); c.status = m[1] === 'pay' ? 'paid' : 'refunded'; if (m[1] === 'pay') c.paid_at = new Date().toISOString(); return out(200, c); }
  if (req.headers['x-api-key'] !== HP_KEY) return out(401, { error: 'API key inválida' });
  const path = u.pathname.replace('/hubpay/api/v1', '');
  if (req.method === 'GET' && path === '/transactions') return out(200, { data: [], pagination: { total: 0 } });
  if (req.method === 'POST' && path === '/charges') {
    let raw = ''; for await (const ch of req) raw += ch;
    const b = JSON.parse(raw || '{}');
    if (b.payment_method !== 'pix' || !b.item?.name || !(b.item?.amount > 0) || !b.customer?.email || !b.customer?.name) return out(400, { error: 'campos inválidos' });
    if (b.idempotency_key && HP.keys[b.idempotency_key]) return out(200, { data: HP.charges[HP.keys[b.idempotency_key]], idempotent_replay: true });
    const id = `hpc_${++HP.n}`;
    HP.charges[id] = { id, status: 'pending', payment_method: 'pix', amount: b.item.amount, created_at: new Date().toISOString(), item: b.item, customer: b.customer,
      pix: { qr_code: `00020101021226850014br.gov.bcb.pix${id}`, qr_code_base64: 'data:image/png;base64,iVBORw0KGgo=', expires_at: new Date(Date.now() + 3600e3).toISOString() } };
    if (b.idempotency_key) HP.keys[b.idempotency_key] = id;
    return out(201, { data: HP.charges[id] });
  }
  const g = path.match(/^\/charges\/(.+)$/);
  if (req.method === 'GET' && g) return HP.charges[g[1]] ? out(200, { data: HP.charges[g[1]] }) : out(404, { error: 'Cobrança não encontrada' });
  return out(404, { error: 'rota' });
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, `http://localhost:${port}`);
  // Página de autorização simulada: aprova na hora e volta ao redirect_uri
  if (u.pathname === '/portal/auth') {
    const back = new URL(u.searchParams.get('redirect_uri'));
    back.searchParams.set('auth_code', 'mock_code');
    back.searchParams.set('state', u.searchParams.get('state'));
    res.writeHead(302, { Location: back.toString() }); return res.end();
  }
  // Resend simulado: guarda os e-mails para o teste conferir em /__mails
  if (u.pathname === '/resend/emails' && req.method === 'POST') {
    let raw = ''; for await (const ch of req) raw += ch;
    if (req.headers.authorization !== 'Bearer re_teste_123') { res.writeHead(401); return res.end('{}'); }
    const b = JSON.parse(raw || '{}'); MAILS.push({ to: b.to, subject: b.subject, from: b.from, html: b.html, text: b.text });
    res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ id: `em_${MAILS.length}` }));
  }
  if (u.pathname === '/__mails') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(MAILS)); }
  // HubPay simulada (API v1 de cobranças)
  if (u.pathname.startsWith('/hubpay/') || u.pathname.startsWith('/__hubpay/')) return hubpay(req, res, u);
  if (u.pathname === '/__state') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ ...S, videos: Object.keys(S.videos).length })); }
  if (u.pathname === '/__sell') { // simula consumo: ativa contagem de gasto
    res.writeHead(200); return res.end('ok');
  }
  const m = u.pathname.match(/^\/open_api\/v1\.3\/(.+)$/);
  if (!m) { res.writeHead(404); return res.end(); }
  let body = {};
  if (req.method === 'POST') { let raw = ''; for await (const c of req) raw += c; try { body = JSON.parse(raw || '{}'); } catch { return out(res, 40000, 'bad json'); } }
  const path = m[1].endsWith('/') ? m[1] : `${m[1]}/`;
  S.calls++; S.perPath[path] = (S.perPath[path] || 0) + 1;
  const fn = routes[path];
  if (!fn) return out(res, 40404, `mock: rota ${path} não simulada`);
  if (path !== 'oauth2/access_token/' && path !== 'event/track/' && req.headers['access-token'] !== S.token) return out(res, 40105, 'access token invalid');
  if (flaky && Math.random() < flaky) return out(res, 40100, 'Too many requests. Reaches the QPS limit');
  const r = fn(parse(u, body), res);
  if (r) out(res, r[0], r[1], r[2]);
});
server.listen(port, () => console.log(`Simulador TikTok em http://localhost:${port} (desde ${new Date(created).toLocaleTimeString()})`));
