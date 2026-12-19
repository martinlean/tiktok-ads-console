// Simulador da Marketing API do TikTok (v1.3) para testar tudo sem o app aprovado.
// Use: TIKTOK_API_BASE=http://localhost:4010/open_api/v1.3 e TIKTOK_AUTH_URL=http://localhost:4010/portal/auth
// Opções: MOCK_FLAKY=0.1 (10% de erro 40100), MOCK_DROP_CREATE_ONCE=1 (a 1ª campanha é criada mas a resposta cai).
import http from 'node:http';
import { createHmac } from 'node:crypto';
import { parseCsv } from '../src/services/products.js';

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
const REGIONS = [['BR', '3469034', 'Brazil'], ['PT', '2264397', 'Portugal'], ['US', '6252001', 'United States'], ['MX', '3996063', 'Mexico'], ['AR', '3865483', 'Argentina'],
  ['CO', '3686110', 'Colombia'], ['CL', '3895114', 'Chile'], ['PE', '3932488', 'Peru'], ['ES', '2510769', 'Spain'], ['UY', '3439705', 'Uruguay'], ['PY', '3437598', 'Paraguay'],
  ['EC', '3658394', 'Ecuador'], ['BO', '3923057', 'Bolivia'], ['CR', '3624060', 'Costa Rica'], ['PA', '3703430', 'Panama'], ['GT', '3595528', 'Guatemala'],
  ['DO', '3508796', 'Dominican Republic'], ['CA', '6251999', 'Canada'], ['GB', '2635167', 'United Kingdom'], ['FR', '3017382', 'France'], ['DE', '2921044', 'Germany'],
  ['IT', '3175395', 'Italy'], ['AO', '3351879', 'Angola'], ['MZ', '1036973', 'Mozambique'], ['JP', '1861060', 'Japan'], ['AU', '2077456', 'Australia'],
  ['IE', '2963597', 'Ireland'], ['NL', '2750405', 'Netherlands'], ['BE', '2802361', 'Belgium'], ['CH', '2658434', 'Switzerland'], ['AT', '2782113', 'Austria'],
  ['PL', '798544', 'Poland'], ['SE', '2661886', 'Sweden'], ['NZ', '2186224', 'New Zealand'], ['ZA', '953987', 'South Africa'], ['PH', '1694008', 'Philippines']];
const INTERESTS = [['10', 'Beleza e cuidados pessoais', 1, ['1001', '1002', '1003']], ['1001', 'Maquiagem', 2], ['1002', 'Cuidados com a pele', 2], ['1003', 'Cabelo', 2],
  ['11', 'Casa e decoração', 1, ['1101', '1102']], ['1101', 'Cozinha', 2], ['1102', 'Móveis', 2], ['12', 'Esportes e atividades ao ar livre', 1, ['1201', '1202']],
  ['1201', 'Academia e fitness', 2], ['1202', 'Corrida', 2], ['13', 'Moda e acessórios', 1, ['1301', '1302']], ['1301', 'Roupas femininas', 2], ['1302', 'Calçados', 2],
  ['14', 'Saúde e bem-estar', 1], ['15', 'Tecnologia e eletrônicos', 1, ['1501']], ['1501', 'Celulares', 2], ['16', 'Animais de estimação', 1], ['17', 'Bebês e crianças', 1]];
const ACTIONS = [['20', 'Beleza', 'VIDEO_RELATED', 1, ['2001', '2002']], ['2001', 'Maquiagem', 'VIDEO_RELATED', 2], ['2002', 'Cuidados com a pele', 'VIDEO_RELATED', 2],
  ['21', 'Culinária', 'VIDEO_RELATED', 1], ['22', 'Fitness', 'VIDEO_RELATED', 1], ['23', 'Moda', 'VIDEO_RELATED', 1], ['24', 'Compras e varejo', 'VIDEO_RELATED', 1],
  ['30', 'Criadores de beleza', 'CREATOR_RELATED', 1], ['31', 'Criadores de culinária', 'CREATOR_RELATED', 1], ['32', 'Criadores de fitness', 'CREATOR_RELATED', 1]];
const SHARED_PIXEL = id(); // "Pixel Loja": o mesmo pixel liberado em todas as contas pelo BC (mesmo ID e código)
for (const a of S.advertisers) {
  S.pixels[a.advertiser_id] = [{ pixel_id: SHARED_PIXEL, pixel_code: 'PXLOJA0001', pixel_name: 'Pixel Loja', events: ['SHOPPING', 'ON_WEB_ORDER', 'INITIATE_ORDER', 'ON_WEB_CART', 'FORM', 'LANDING_PAGE_VIEW'].map((e) => ({ optimization_event: e })) }];
  S.identities[a.advertiser_id] = [];
}
// A 1ª conta já tem outra identidade: o anúncio precisa sair com o nome do modelo, não com essa
S.identities[S.advertisers[0].advertiser_id].push({ identity_id: id(), identity_type: 'CUSTOMIZED_USER', display_name: 'Outra Loja' });
S.pixels[S.advertisers[0].advertiser_id].push({ pixel_id: id(), pixel_code: 'PXB' + S.advertisers[0].advertiser_id.slice(-5), pixel_name: 'Pixel Promo', events: [{ optimization_event: 'SHOPPING' }] });
// Públicos personalizados por conta: o mesmo nome tem um ID diferente em cada conta; nem toda conta tem todos
S.audiences = {};
S.advertisers.forEach((a, i) => {
  const L = S.audiences[a.advertiser_id] = [];
  const add = (name, audience_type, cover_num) => L.push({ audience_id: id(), name, audience_type, cover_num, is_valid: true, is_expired: false, create_time: '2026-11-01 10:00:00' });
  if (i !== 1) add('Compradores 180 dias', 'Customer File Audience', 18400 + i * 1300);
  add('Semelhante compradores 3%', 'Lookalike Audience', 2100000 + i * 90000);
  if (i === 0) add('Visitantes do site 30 dias', 'Website Traffic Audience', 52000);
});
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
  // Público: países, idiomas, interesses, comportamentos, sistema e públicos personalizados
  'search/region/': () => [0, 'OK', { region_list: REGIONS.map(([code, idv, name]) => ({ region_id: idv, region_name: name, region_level: 'COUNTRY', country_code: code, area_type: 'ADMIN', parent_id: '0', support_below_18: true }))
    .concat([{ region_id: '3448433', region_name: 'Sao Paulo', region_level: 'PROVINCE', country_code: 'BR', parent_id: '3469034' }]) }],
  'tool/language/': () => [0, 'OK', { languages: [['pt', 'Portuguese'], ['es', 'Spanish'], ['en', 'English'], ['fr', 'French'], ['it', 'Italian'], ['de', 'German']].map(([code, name]) => ({ code, name })) }],
  'tool/interest_category/': () => [0, 'OK', { interest_categories: INTERESTS.map(([iid, name, level, subs]) => ({ id: iid, name, level, sub_category_ids: subs || [] })) }],
  'tool/action_category/': () => [0, 'OK', { action_categories: ACTIONS.map(([iid, name, scene, level, subs]) => ({ action_category_id: iid, action_category_name: name, scene, level, sub_category_ids: subs || [] })) }],
  'tool/os_version/': (p) => [0, 'OK', { os_versions: (p.os_type === 'IOS' ? ['12.0', '13.0', '14.0', '15.0', '16.0', '17.0'] : ['8.0', '9.0', '10.0', '11.0', '12.0', '13.0']).map((v, i) => ({ os_id: `${p.os_type}_${i}`, os_type: p.os_type, version: v, name: `${p.os_type === 'IOS' ? 'iOS' : 'Android'} ${v}` })) }],
  'dmp/custom_audience/list/': (p) => [0, 'OK', page(S.audiences[p.advertiser_id] || [], p)],
  'pixel/list/': (p) => [0, 'OK', { pixels: S.pixels[p.advertiser_id] || [] }],
  'catalog/eventsource_bind/get/': (p) => [0, 'OK', { event_sources: (S.catalogPixels?.[p.catalog_id] || []).map((c) => ({ pixel_code: c })) }],
  'catalog/eventsource/bind/': (p) => {
    if (need(p, ['advertiser_id', 'bc_id', 'catalog_id', 'pixel_code']).length) return [40002, 'missing params'];
    ((S.catalogPixels ||= {})[p.catalog_id] ||= []).push(String(p.pixel_code));
    return [0, 'OK', {}];
  },
  'file/music/get/': (p) => (p.music_scene === 'CAROUSEL_ADS' && (p.filtering?.keyword || p.filtering?.image_urls?.length)
    ? [0, 'OK', { musics: [{ music_id: '7000000000000000001', name: 'Trilha liberada', duration: 30 }], page_info: { page: 1, total_number: 1 } }]
    : [40002, "Invalid param: 'search_type' is required for 'CAROUSEL_ADS'."]),
  'identity/get/': (p) => [0, 'OK', { identity_list: S.identities[p.advertiser_id] || [] }],
  'identity/create/': (p) => {
    if (need(p, ['advertiser_id', 'display_name']).length) return [40002, 'display_name is required'];
    // foto: image_uri tem de ser uma imagem enviada por file/image/ad/upload/ (o ID vale para qualquer conta no simulador)
    if (p.image_uri && !S.images[String(p.image_uri).split('/').pop()]) return [40002, 'image_uri is invalid'];
    const it = { identity_id: id(), identity_type: 'CUSTOMIZED_USER', display_name: p.display_name, ...(p.image_uri ? { image_uri: p.image_uri, image_url: S.images[String(p.image_uri).split('/').pop()] } : {}) };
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
    if (!(S.pixels[p.advertiser_id] || []).some((x) => String(x.pixel_id) === String(p.pixel_id))) return [40002, 'pixel_id is invalid'];
    { const px = (S.pixels[p.advertiser_id] || []).find((x) => String(x.pixel_id) === String(p.pixel_id)); if (px.events && p.optimization_event && !px.events.some((e) => e.optimization_event === p.optimization_event)) return [40002, 'This pixel event type does not exist. Please make sure that you have created the pixel event in Events Manager.']; }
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
    // Nível de anúncio: o gasto de cada conjunto dividido igualmente entre os anúncios dele
    if (p.data_level === 'AUCTION_AD') {
      // intervalo pedido (a recuperação de 30 dias pede em pedaços); um dia antigo fixo (hoje − 15) simula gasto histórico
      if (!p.page || Number(p.page) === 1) (S.adReports ||= []).push({ advertiser_id: p.advertiser_id, start_date: p.start_date, end_date: p.end_date });
      const old = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(Date.now() - 15 * 864e5));
      const inRange = (d) => (!p.start_date || p.start_date <= d) && (!p.end_date || d <= p.end_date);
      const days = [day, old].filter(inRange);
      const rows = [];
      for (const g of S.adgroups.filter((x) => x.advertiser_id === p.advertiser_id)) {
        const ads = S.ads.filter((a) => a.adgroup_id === g.adgroup_id);
        if (!ads.length) continue;
        const camp = S.campaigns.find((c) => c.campaign_id === g.campaign_id), each = Math.round((spendOf(g) / ads.length) * 100) / 100;
        for (const a of ads) for (const dd of days) {
          const m = { spend: String(each), impressions: String(Math.round(each * 90)), clicks: String(Math.round(each * 2)), ad_name: a.ad_name, adgroup_id: g.adgroup_id, adgroup_name: g.adgroup_name, campaign_id: g.campaign_id, campaign_name: camp?.campaign_name };
          if ((p.metrics || []).includes('complete_payment')) m.complete_payment = '0';
          rows.push({ dimensions: { ad_id: a.smart_plus_ad_id || a.ad_id, stat_time_day: `${dd} 00:00:00` }, metrics: m });
        }
      }
      return [0, 'OK', page(rows, p)];
    }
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
      const prev = S.products.find((x) => x.catalog_id === p.catalog_id && x.sku_id === pr.sku_id);
      S.products = S.products.filter((x) => x !== prev);
      S.products.push({ ...pr, product_id: prev?.product_id || id(), catalog_id: p.catalog_id, audit: { audit_status: 'processing' }, active_status: 'ACTIVATED', available: !/out.?of.?stock/i.test(String(pr.availability || '')), ad_creation_eligible: 'NOT_AVAILABLE' }); // formato real: análise da API segue "processing" com o produto já disponível
    }
    return [0, 'OK', { feed_log_id: id() }];
  },
  'catalog/product/get/': (p) => [0, 'OK', page(S.products.filter((x) => x.catalog_id === p.catalog_id), p)],
  'catalog/set/get/': (p) => [0, 'OK', { list: S.sets.filter((x) => String(x.catalog_id) === String(p.catalog_id)) }],
  'catalog/set/create/': (p) => { const s = { product_set_id: id(), ...p }; S.sets.push(s); return [0, 'OK', { product_set_id: s.product_set_id }]; },
  'catalog/set/update/': (p) => { const s = S.sets.find((x) => String(x.product_set_id) === String(p.product_set_id)); if (!s) return [40002, 'product set not found']; s.product_set_name = p.product_set_name; return [0, 'OK', { product_set_id: s.product_set_id }]; },
  'catalog/set/delete/': (p) => { const ids = (p.product_set_ids || []).map(String); S.sets = S.sets.filter((x) => !ids.includes(String(x.product_set_id))); return [0, 'OK', { product_set_ids: ids }]; },
  // Feed agendado (formato do kit oficial do TikTok): o TikTok relê schedule_param.source.uri; /__feedtick simula a leitura
  'catalog/feed/create/': (p) => {
    const miss = need(p, ['bc_id', 'catalog_id', 'feed_name', 'update_mode']);
    if (miss.length) return [40002, `missing ${miss.join(', ')}`];
    if (!['INCREMENTAL', 'OVERWRITE'].includes(p.update_mode)) return [40002, 'invalid update_mode'];
    const sp = p.schedule_param || {};
    if (!['HOURLY', 'DAILY', 'MONTHLY'].includes(sp.interval_type) || !/^https?:\/\//.test(sp.source?.uri || '')) return [40002, 'invalid schedule_param'];
    if (!S.catalogs.some((c) => c.catalog_id === p.catalog_id)) return [40002, 'catalog not found'];
    const f = { feed_id: id(), feed_name: p.feed_name, catalog_id: p.catalog_id, update_mode: p.update_mode, schedule_param: sp, status: 'ON', number_of_products: 0, next_update_time: 'em 1 h' };
    (S.feeds ||= []).push(f);
    return [0, 'OK', { feed_data: { feed_id: f.feed_id, feed_name: f.feed_name, status: f.status, next_update_time: f.next_update_time, number_of_products: 0 } }];
  },
  'catalog/feed/update/': (p) => {
    const miss = need(p, ['bc_id', 'catalog_id', 'feed_id', 'update_mode']);
    if (miss.length) return [40002, `missing ${miss.join(', ')}`];
    const f = (S.feeds || []).find((x) => String(x.feed_id) === String(p.feed_id) && x.catalog_id === p.catalog_id);
    if (!f) return [40002, 'feed not found'];
    const sp = p.schedule_param || {};
    if (sp.interval_type && !['HOURLY', 'DAILY', 'MONTHLY'].includes(sp.interval_type)) return [40002, 'invalid schedule_param'];
    if (sp.interval_type === 'DAILY' && !(sp.hour >= 0 && sp.hour <= 23)) return [40002, 'hour is required for DAILY'];
    Object.assign(f, { update_mode: p.update_mode, schedule_param: { ...f.schedule_param, ...sp }, next_update_time: sp.interval_type === 'DAILY' ? `amanhã ${sp.hour}h` : 'em 1 h' });
    return [0, 'OK', { feed_data: { feed_id: f.feed_id, status: f.status, next_update_time: f.next_update_time, number_of_products: f.number_of_products } }];
  },
  'catalog/feed/delete/': (p) => {
    const miss = need(p, ['bc_id', 'catalog_id', 'feed_id']);
    if (miss.length) return [40002, `missing ${miss.join(', ')}`];
    const n = (S.feeds || []).length;
    S.feeds = (S.feeds || []).filter((x) => String(x.feed_id) !== String(p.feed_id));
    return S.feeds.length < n ? [0, 'OK', {}] : [40002, 'feed not found'];
  },
  'catalog/feed/get/': (p) => [0, 'OK', { feed_list: (S.feeds || []).filter((f) => f.catalog_id === p.catalog_id && (!p.feed_id || String(f.feed_id) === String(p.feed_id))) }],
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
    if (!(S.pixels[p.advertiser_id] || []).some((x) => String(x.pixel_id) === String(p.pixel_id))) return [40002, 'pixel_id is invalid'];
    { const px = (S.pixels[p.advertiser_id] || []).find((x) => String(x.pixel_id) === String(p.pixel_id)); if (px.events && p.optimization_event && !px.events.some((e) => e.optimization_event === p.optimization_event)) return [40002, 'This pixel event type does not exist. Please make sure that you have created the pixel event in Events Manager.']; }
    if (!isReqId(p.request_id)) return [40002, 'request_id must be a 64-bit integer string'];
    if (byRequest.has(`g:${p.request_id}`)) return [0, 'OK', { adgroup_id: byRequest.get(`g:${p.request_id}`) }];
    if (!p.targeting_spec.location_ids?.length) return [40002, 'targeting_spec.location_ids is required'];
    for (const k of ['audience_ids', 'excluded_audience_ids']) for (const x of p.targeting_spec[k] || []) if (!(S.audiences[p.advertiser_id] || []).some((a) => a.audience_id === String(x))) return [40002, `targeting_spec.${k}: audience ${x} does not belong to this advertiser`];
    for (const a of p.targeting_spec.actions || []) if (!['VIDEO_RELATED', 'CREATOR_RELATED', 'HASHTAG_RELATED'].includes(a.action_scene) || !a.action_category_ids?.length) return [40002, 'targeting_spec.actions invalid'];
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
      if (ci.ad_format === 'CATALOG_CAROUSEL') {
        if (p.ad_configuration?.catalog_creative_toggle !== true) return [40002, 'catalog_creative_toggle must be true for catalog creatives'];
        const g = S.adgroups.find((x) => x.adgroup_id === p.adgroup_id);
        if (!g?.catalog_id) return [40002, 'catalog creatives need an ad group with catalog_id'];
        if (!(S.catalogPixels?.[g.catalog_id] || []).length) return [40002, "We couldn't find any products to generate creatives. Check your catalog to ensure your products are active, up to date, and contain images or videos."];
        if (!p.ad_configuration?.identity_id) return [40002, 'Invalid param(s): ad_configuration.identity_id is required for non-spark ad.'];
        if (!ci.music_info?.music_id) return [40002, 'Invalid param(s): music_id is required for carousel ad.'];
        continue;
      }
      const v = ci.video_info?.video_id;
      if (!v) return [40002, 'creative_info.video_info.video_id is required'];
      if (!S.videos[v] || S.videos[v].advertiser_id !== p.advertiser_id) return [40002, 'video does not belong to this advertiser'];
    }
    const ac = p.ad_configuration || {};
    if (!ac.identity_id) return [40002, 'Invalid param(s): ad_configuration.identity_id is required for non-spark ad.'];
    if (ac.product_specific_type === 'CUSTOMIZED_PRODUCTS') {
      const g = S.adgroups.find((x) => x.adgroup_id === p.adgroup_id);
      if (!ac.product_ids?.length) return [40002, 'product_ids is required'];
      if (!ac.product_ids.every((pid) => S.products.some((x) => x.catalog_id === g?.catalog_id && String(x.product_id) === String(pid)))) return [40002, 'product not found in catalog'];
      if (!ac.identity_id) return [40002, 'Invalid param(s): ad_configuration.identity_id is required for non-spark ad.'];
    }
    if (!p.landing_page_url_list?.[0]?.landing_page_url) return [40002, 'Please enter the landing page URL.'];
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

let STORE_FEED = {};
const META = { cats: [], feeds: [], products: {}, sources: {}, objs: {}, seq: 0 };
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
  // Telegram simulado (TELEGRAM_API_BASE=.../telegram): getMe devolve o nome do bot; sendMessage aceita tudo
  const tg = u.pathname.match(/^\/telegram\/bot([^/]+)\/(getMe|sendMessage)$/);
  if (tg) {
    let raw = ''; for await (const ch of req) raw += ch;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(tg[2] === 'getMe' ? { ok: true, result: { id: 1, is_bot: true, first_name: 'Kardume Alertas', username: 'kardume_teste_bot' } } : { ok: true, result: { message_id: 1 } }));
  }
  // CDN de vídeos simulado (CDN_URL=.../cdn): lista com 95 vídeos, para a importação em fatias
  if (u.pathname === '/cdn/api/list') {
    if (req.headers['x-upload-password'] !== 'cdn-teste') { res.writeHead(401); return res.end('{}'); }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ blobs: Array.from({ length: 95 }, (_, i) => ({ url: `https://cdn.exemplo.com/videos/cdn-${String(i + 1).padStart(3, '0')}.mp4`, pathname: `videos/cdn-${String(i + 1).padStart(3, '0')}.mp4`, size: 1000000 + i })) }));
  }
  // Feed de uma loja (o Kardume relê): o teste troca o conteúdo com POST /__storefeed {status, body}
  if (u.pathname === '/__storefeed' && req.method === 'POST') {
    let raw = ''; for await (const ch of req) raw += ch;
    STORE_FEED = JSON.parse(raw || '{}'); res.writeHead(200); return res.end('ok');
  }
  if (u.pathname === '/loja/feed.csv') { STORE_FEED.reads = (STORE_FEED.reads || 0) + 1; res.writeHead(STORE_FEED.status || 200, { 'Content-Type': 'text/csv' }); return res.end(STORE_FEED.body || ''); }
  if (u.pathname === '/loja/redir') { res.writeHead(302, { Location: '/loja/feed.csv' }); return res.end(); }
  // O TikTok lê os feeds agendados agora: baixa o link e o catálogo fica igual ao feed (OVERWRITE)
  if (u.pathname === '/__feedtick' && req.method === 'POST') {
    const out = [];
    for (const f of S.feeds || []) {
      const r = await fetch(f.schedule_param.source.uri, { headers: { 'user-agent': 'TikTok Catalog Feed Fetcher' } });
      if (!r.ok) { out.push({ feed_id: f.feed_id, status: r.status }); continue; }
      const rows = parseCsv(await r.text());
      const money = (v) => (v ? Number(String(v).replace(/[^\d.]/g, '')) : undefined);
      const prods = rows.map((x) => {
        const prev = S.products.find((p) => p.catalog_id === f.catalog_id && p.sku_id === x.sku_id);
        return { sku_id: x.sku_id, title: x.title, description: x.description, availability: x.availability, price_info: { price: money(x.price), ...(x.sale_price ? { sale_price: money(x.sale_price) } : {}) }, image_url: x.image_link, landing_page: { landing_page_url: x.link }, video_info: x.video_link ? { video_url: x.video_link } : undefined, product_id: prev?.product_id || id(), catalog_id: f.catalog_id, audit: { audit_status: 'processing' }, active_status: 'ACTIVATED', available: !/out.?of.?stock/i.test(x.availability || ''), ad_creation_eligible: 'NOT_AVAILABLE', via: 'feed' };
      });
      if (f.update_mode === 'OVERWRITE') S.products = S.products.filter((p) => p.catalog_id !== f.catalog_id);
      else S.products = S.products.filter((p) => !(p.catalog_id === f.catalog_id && prods.some((n) => n.sku_id === p.sku_id)));
      S.products.push(...prods);
      f.number_of_products = prods.length;
      out.push({ feed_id: f.feed_id, catalog_id: f.catalog_id, products: prods.length });
    }
    res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(out));
  }
  // ---------- Meta simulada (Graph API e janela do login) ----------
  // A Meta lê agora os feeds agendados: o catálogo fica igual ao feed; na 2ª leitura o que estava pendente é aprovado,
  // e produto com "PROIBIDO" no título é reprovado (com o motivo)
  if (u.pathname === '/__metatick' && req.method === 'POST') {
    const outR = [];
    for (const f of META.feeds) {
      const r = await fetch(f.schedule.url, { headers: { 'user-agent': 'facebookexternalhit/1.1' } });
      if (!r.ok) { outR.push({ feed: f.id, status: r.status }); continue; }
      const rows = parseCsv(await r.text());
      const prev = META.products[f.catalog_id] || [];
      META.products[f.catalog_id] = rows.map((x) => {
        const old = prev.find((p) => p.retailer_id === x.id);
        const changed = old && (old.name !== x.title || old.price !== x.price);
        const bad = /PROIBIDO/.test(x.title || '');
        return { retailer_id: x.id, name: x.title, price: x.price, availability: x.availability, video: x['video[0].url'] || null,
          review_status: bad ? 'rejected' : !old ? 'pending' : changed ? 'outdated' : old.review_status === 'rejected' ? 'rejected' : 'approved',
          errors: bad ? [{ title: 'Produto proibido', description: 'O produto não segue as Políticas de Comércio.' }] : [] };
      });
      outR.push({ feed: f.id, catalog: f.catalog_id, products: rows.length });
    }
    res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(outR));
  }
  // A Meta revisa os anúncios: aprova todos (pausados continuam pausados) e reprova os do SKU pedido
  if (u.pathname === '/__metareview' && req.method === 'POST') {
    let raw = ''; for await (const ch of req) raw += ch;
    const b = JSON.parse(raw || '{}');
    for (const o of Object.values(META.objs)) if (o.type === 'ad' && o.effective_status === 'PENDING_REVIEW') o.effective_status = o.sku === b.reject_sku ? 'DISAPPROVED' : o.status;
    res.writeHead(200); return res.end('ok');
  }
  if (u.pathname === '/__metastate') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(META)); }
  if (u.pathname === '/__meta' && req.method === 'POST') {
    let raw = ''; for await (const ch of req) raw += ch;
    Object.assign(META, JSON.parse(raw || '{}')); res.writeHead(200); return res.end('ok');
  }
  const md = u.pathname.match(/^\/meta-dialog\/v[\d.]+\/dialog\/oauth$/);
  if (md) { // a pessoa entra, escolhe o portfólio e os ativos: volta com o código
    if (u.searchParams.get('client_id') !== 'meta_app_teste' || u.searchParams.get('config_id') !== 'cfg_teste') { res.writeHead(400); return res.end('app ou configuração errados'); }
    const back = new URL(u.searchParams.get('redirect_uri'));
    back.searchParams.set('code', 'meta_code'); back.searchParams.set('state', u.searchParams.get('state'));
    res.writeHead(302, { Location: back.toString() }); return res.end();
  }
  const mg = u.pathname.match(/^\/graph\/v[\d.]+\/(.*)$/);
  if (mg) {
    const out = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    const path = mg[1];
    if (path === 'oauth/access_token') {
      if (u.searchParams.get('client_secret') !== 'meta_secret_teste' || u.searchParams.get('code') !== 'meta_code') return out(400, { error: { code: 100, message: 'Invalid verification code format.' } });
      return out(200, { access_token: 'meta_tok_1', token_type: 'bearer' });
    }
    let rawB = ''; for await (const ch of req) rawB += ch;
    const P = { ...Object.fromEntries(u.searchParams), ...Object.fromEntries(new URLSearchParams(rawB)) };
    const tok = P.access_token;
    const proof = createHmac('sha256', 'meta_secret_teste').update(tok || '').digest('hex');
    if (META.token_gone || tok !== 'meta_tok_1') return out(400, { error: { code: 190, message: 'Error validating access token: The session has been invalidated.' } });
    if (P.appsecret_proof !== proof) return out(400, { error: { code: 100, message: 'Invalid appsecret_proof provided in the API argument' } });
    const data = (list) => out(200, { data: list, paging: { cursors: { before: 'a', after: 'b' } } });
    const J = (v) => { try { return JSON.parse(v); } catch { return v; } };
    if (path === 'me') return out(200, { id: 'su_1', name: 'Kardume', client_business_id: 'B100' });
    const pe = path.match(/^(px_\d+)\/events$/);
    if (pe && req.method === 'POST') { const d = J(P.data); if (!Array.isArray(d) || !d[0]?.event_name || !d[0]?.event_time || !d[0]?.action_source) return out(400, { error: { code: 100, message: 'Invalid event data' } }); (META.events ||= []).push({ pixel: pe[1], ...d[0], test_event_code: P.test_event_code || null }); return out(200, { events_received: 1 }); }
    if (path === 'B100') return out(200, { id: 'B100', name: 'Portfólio Loja Teste' });
    if (path === 'me/adaccounts') return data([
      { id: 'act_1001', name: 'Conta Meta 01', account_status: 1, currency: 'BRL', timezone_name: 'America/Sao_Paulo', business: { id: 'B100' }, funding_source_details: { id: 'f1', type: 1 } },
      { id: 'act_1002', name: 'Conta Meta 02', account_status: 1, currency: 'BRL', timezone_name: 'America/Sao_Paulo', business: { id: 'B100' }, funding_source_details: null },
      { id: 'act_1003', name: 'Conta Meta 03', account_status: 2, disable_reason: 1, currency: 'BRL', timezone_name: 'America/Sao_Paulo', business: { id: 'B100' }, funding_source_details: { id: 'f3', type: 1 } },
    ]);
    if (path === 'me/accounts') return data([{ id: 'pg_1', name: 'Loja Teste', instagram_business_account: { id: 'ig_1', username: 'lojateste' } }, { id: 'pg_2', name: 'Loja Teste Promo' }]);
    if (path === 'act_1001/adspixels') return data([{ id: 'px_900', name: 'Pixel Loja (Meta)', last_fired_time: '2026-12-18T20:00:00+0000' }, { id: 'px_901', name: 'Pixel Antigo' }]);
    if (path === 'act_1002/adspixels') return data([{ id: 'px_900', name: 'Pixel Loja (Meta)', last_fired_time: '2026-12-18T20:00:00+0000' }]);
    if (/^act_\d+\/adspixels$/.test(path)) return data([]);
    // catálogos, feeds agendados, produtos e pixel do catálogo (o simulador lê o feed em /__metatick)
    if (path === 'B100/owned_product_catalogs' && req.method === 'POST') {
      if (!P.name) return out(400, { error: { code: 100, message: 'name is required' } });
      const c = { id: `cat_m${100 + META.cats.length}`, name: P.name, vertical: P.vertical, product_count: 0 };
      META.cats.push(c); return out(200, { id: c.id });
    }
    if (path === 'B100/owned_product_catalogs') return data([{ id: 'cat_m1', name: 'Catálogo Meta Loja', product_count: 12 }, ...META.cats]);
    const cf = path.match(/^(cat_m\d+)\/product_feeds$/);
    if (cf && req.method === 'POST') {
      const sc = J(P.schedule) || {};
      if (!['HOURLY', 'DAILY', 'WEEKLY', 'MONTHLY'].includes(sc.interval) || !/^https?:\/\//.test(sc.url || '')) return out(400, { error: { code: 100, message: 'Invalid parameter: schedule' } });
      if (sc.interval === 'DAILY' && !(sc.hour >= 0 && sc.hour <= 23)) return out(400, { error: { code: 100, message: 'hour is required for DAILY' } });
      const f = { id: `feed_${900 + META.feeds.length}`, catalog_id: cf[1], name: P.name, schedule: sc };
      META.feeds.push(f); return out(200, { id: f.id });
    }
    const fd = META.feeds.find((f) => f.id === path);
    if (fd && req.method === 'DELETE') { META.feeds = META.feeds.filter((f) => f !== fd); return out(200, { success: true }); }
    if (fd && req.method === 'POST') { const sc = J(P.schedule) || {}; if (sc.interval === 'DAILY' && !(sc.hour >= 0 && sc.hour <= 23)) return out(400, { error: { code: 100, message: 'hour is required for DAILY' } }); Object.assign(fd.schedule, sc); return out(200, { success: true }); }
    if (fd) return out(200, { id: fd.id, name: fd.name, schedule: fd.schedule, product_count: (META.products[fd.catalog_id] || []).length });
    const cp = path.match(/^(cat_m\d+)\/products$/);
    if (cp) return data(META.products[cp[1]] || []);
    const ce = path.match(/^(cat_m\d+)\/external_event_sources$/);
    if (ce && req.method === 'POST') { const ids = J(P.external_event_sources); if (!Array.isArray(ids)) return out(400, { error: { code: 100, message: 'external_event_sources must be an array' } }); META.sources[ce[1]] = ids.map(String); return out(200, { success: true }); }
    if (ce) return data((META.sources[ce[1]] || []).map((id) => ({ id, name: id === 'px_900' ? 'Pixel Loja (Meta)' : id })));
    // ---- campanhas, conjuntos, criativos e anúncios (tudo nasce pausado) ----
    const O = META.objs;
    const newId = () => String(120210000000000 + ++META.seq); // IDs da Meta são números longos
    const ps = path.match(/^(cat_m\d+)\/product_sets$/);
    if (ps && req.method === 'POST') { const flt = J(P.filter); if (!P.name || !flt?.retailer_id) return out(400, { error: { code: 100, message: 'Invalid filter' } }); const id = newId(); O[id] = { type: 'set', catalog: ps[1], filter: flt }; return out(200, { id }); }
    const ac = path.match(/^(act_\d+)\/(campaigns|adsets|adcreatives|ads)$/);
    if (ac && req.method === 'POST') {
      const [, act, kind] = ac;
      if (kind === 'campaigns') {
        const po = J(P.promoted_object) || {};
        if (P.objective !== 'OUTCOME_SALES' || !po.product_catalog_id) return out(400, { error: { code: 100, message: 'Invalid parameter: objective/promoted_object' } });
        if (P.status !== 'PAUSED') return out(400, { error: { code: 100, message: '(simulador) o Kardume só cria pausado' } });
        const id = newId(); O[id] = { type: 'campaign', act, name: P.name, status: 'PAUSED', promoted_object: po }; return out(200, { id });
      }
      if (kind === 'adsets') {
        const po = J(P.promoted_object) || {}, tg = J(P.targeting) || {};
        const pix = act === 'act_1001' ? ['px_900', 'px_901'] : act === 'act_1002' ? ['px_900'] : [];
        if (!O[P.campaign_id] || !(Number(P.daily_budget) > 0) || !po.product_set_id || !tg.geo_locations) return out(400, { error: { code: 100, message: 'Invalid parameter: adset' } });
        if (!pix.includes(po.pixel_id)) return out(400, { error: { code: 100, message: 'The pixel is not accessible by this ad account', error_user_msg: 'O pixel não está compartilhado com esta conta de anúncios.' } });
        const id = newId(); O[id] = { type: 'adset', act, campaign_id: P.campaign_id, name: P.name, status: 'PAUSED', daily_budget: Number(P.daily_budget), promoted_object: po, targeting: tg }; return out(200, { id });
      }
      if (kind === 'adcreatives') {
        const os = J(P.object_story_spec) || {};
        if (!P.product_set_id || !O[P.product_set_id] || !os.page_id || !os.template_data) return out(400, { error: { code: 100, message: 'Invalid parameter: creative' } });
        const id = newId(); O[id] = { type: 'creative', act, product_set_id: P.product_set_id, spec: os, url_tags: P.url_tags, dof: J(P.degrees_of_freedom_spec) }; return out(200, { id });
      }
      const cr = J(P.creative) || {};
      if (!O[P.adset_id] || !O[cr.creative_id] || P.status !== 'PAUSED') return out(400, { error: { code: 100, message: 'Invalid parameter: ad' } });
      const sku = O[O[cr.creative_id].product_set_id].filter.retailer_id.eq;
      const id = newId(); O[id] = { type: 'ad', act, adset_id: P.adset_id, name: P.name, status: 'PAUSED', creative_id: cr.creative_id, sku, effective_status: 'PENDING_REVIEW' }; return out(200, { id });
    }
    const lst = path.match(/^(act_\d+|\d{6,})\/(campaigns|adsets|ads)$/);
    if (lst) {
      const [, parent, kind] = lst;
      const type = { campaigns: 'campaign', adsets: 'adset', ads: 'ad' }[kind];
      const campOf = (o) => (o.type === 'ad' ? O[o.adset_id]?.campaign_id : o.campaign_id);
      return data(Object.entries(O).filter(([, o]) => o.type === type && (o.act === parent || o.campaign_id === parent || o.adset_id === parent))
        .map(([id, o]) => ({ id, name: o.name, status: o.status, effective_status: o.type === 'ad' ? o.effective_status : o.status, ...(o.daily_budget ? { daily_budget: String(o.daily_budget) } : {}),
          ...(o.type !== 'campaign' ? { campaign_id: campOf(o) } : {}), ...(o.type === 'ad' ? { adset_id: o.adset_id } : {}) })));
    }
    // Insights: conjunto (ou anúncio) ligado gasta R$ 12,34 hoje com 1 compra; pausado não gasta
    const ins = path.match(/^(act_\d+)\/insights$/);
    if (ins) {
      const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
      const level = P.level === 'ad' ? 'ad' : 'adset';
      const rows = Object.entries(O).filter(([, o]) => o.type === level && o.act === ins[1]).map(([id, o]) => {
        const set = level === 'ad' ? O[o.adset_id] : o, on = set.status === 'ACTIVE' && (level === 'adset' || o.status === 'ACTIVE');
        return { ...(level === 'ad' ? { ad_id: id, ad_name: o.name } : {}), adset_id: level === 'ad' ? o.adset_id : id, adset_name: set.name, campaign_id: set.campaign_id, campaign_name: O[set.campaign_id]?.name,
          spend: on ? '12.34' : '0', impressions: on ? '1000' : '0', clicks: on ? '20' : '0', actions: on ? [{ action_type: 'offsite_conversion.fb_pixel_purchase', value: '1' }] : [], date_start: today, date_stop: today };
      }).filter((r) => Number(r.spend) > 0);
      return data(rows);
    }
    if (O[path] && req.method === 'POST') {
      if (P.daily_budget !== undefined) { if (!(Number(P.daily_budget) >= 100)) return out(400, { error: { code: 100, message: 'Invalid daily_budget', error_user_msg: 'O orçamento diário mínimo é R$ 1,00.' } }); O[path].daily_budget = Number(P.daily_budget); return out(200, { success: true }); }
      if (!['ACTIVE', 'PAUSED'].includes(P.status)) return out(400, { error: { code: 100, message: 'Invalid status' } });
      O[path].status = P.status;
      if (O[path].type === 'ad' && O[path].effective_status !== 'DISAPPROVED' && O[path].effective_status !== 'PENDING_REVIEW') O[path].effective_status = P.status;
      return out(200, { success: true });
    }
    if (path === '' && P.ids) return out(200, Object.fromEntries(P.ids.split(',').filter((id) => O[id]).map((id) => [id, { id, effective_status: O[id].effective_status, ...(O[id].effective_status === 'DISAPPROVED' ? { ad_review_feedback: { global: { 'Políticas de Publicidade': 'O anúncio promete resultado que o produto não entrega.' } } } : {}) }])));
    if (path === 'B100/client_product_catalogs') return data([]);
    return out(400, { error: { code: 803, message: `(simulador) caminho desconhecido: ${path}` } });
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
