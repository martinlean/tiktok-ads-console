// Vendas: webhook do gateway → venda única pelo ID → atribuição pelas UTMs (ID no fim de cada UTM).
// Venda sem ID de anúncio fica "sem atribuição": conta no dia, mas em nenhum conjunto.
import { q, one, all, getSetting, logEvent } from '../db.js';
import { KINDS, landingUrl } from '../tiktok/payloads.js';
import { decrypt, sha256 } from '../crypto.js';
import { post } from '../tiktok/client.js';
import { idFromUtm } from '../util.js';
import { ws } from '../tenant.js';
import { metaTokenForAccount } from './meta.js';
import { mpost } from '../meta/client.js';

const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];

// Procura chaves em qualquer nível do objeto
export function deepFind(obj, test, depth = 0, out = []) {
  if (!obj || typeof obj !== 'object' || depth > 6) return out;
  for (const [k, v] of Object.entries(obj)) {
    if (test(k.toLowerCase(), v)) out.push([k.toLowerCase(), v]);
    if (v && typeof v === 'object') deepFind(v, test, depth + 1, out);
  }
  return out;
}
export const firstOf = (obj, names) => {
  for (const n of names) {
    const hit = deepFind(obj, (k, v) => k === n && v !== null && v !== '' && typeof v !== 'object')[0];
    if (hit) return hit[1];
  }
  return null;
};

function utmsFrom(body) {
  const utm = {};
  for (const k of UTM_KEYS) { const v = firstOf(body, [k]); if (v) utm[k] = String(v); }
  // UTMs dentro de um link (ex.: url de checkout, src, referrer)
  for (const [, v] of deepFind(body, (k, v) => typeof v === 'string' && /utm_|ttclid/.test(v))) {
    try {
      const u = new URL(v.includes('://') ? v : `https://x/?${v.replace(/^\?/, '')}`);
      for (const k of [...UTM_KEYS, 'ttclid']) if (!utm[k] && u.searchParams.get(k)) utm[k] = u.searchParams.get(k);
    } catch {}
  }
  return utm;
}

// split=true separa o chargeback do reembolso (vendas); sem ele, chargeback conta como reembolso (cobrança do plano)
export function statusOf(body, split = false) {
  const raw = String(firstOf(body, ['sale_status_enum', 'status', 'payment_status', 'sale_status', 'order_status', 'event', 'type']) ?? '').toLowerCase();
  if (/^(2|10)$/.test(raw) || /approv|aprovad|paid|pago|complete|conclu|success/.test(raw)) return 'approved';
  // Perfect Pay 9 = charged_back; Kiwify "chargedback"; Hotmart PURCHASE_CHARGEBACK / CHARGEBACK; Braip/Monetizze "Chargeback"
  if (/^9$/.test(raw) || /charge_?d?_?back|contesta|disput/.test(raw)) return split ? 'chargeback' : 'refunded';
  if (/^7$/.test(raw) || /refund|reembols|estorn|devolvid/.test(raw)) return 'refunded';
  if (/^(5|6)$/.test(raw) || /cancel|recus|reject|fail|expired/.test(raw)) return 'canceled';
  return 'pending';
}

// Venda de teste avisada pelo próprio gateway (modo teste / sandbox). Tolerante: cada gateway usa um nome.
const TRUE = (v) => v === true || v === 1 || /^(true|1|yes|sim|s)$/i.test(String(v));
export function isTestSale(body) {
  if (deepFind(body, (k, v) => ['test', 'is_test', 'teste', 'sandbox', 'is_sandbox', 'test_mode', 'testmode', 'test_sale'].includes(k) && typeof v !== 'object' && TRUE(v)).length) return true;
  if (deepFind(body, (k, v) => k === 'livemode' && (v === false || String(v) === 'false')).length) return true;
  return deepFind(body, (k, v) => ['environment', 'env', 'ambiente'].includes(k) && typeof v === 'string' && /^(test|teste|sandbox|homolog)/i.test(v)).length > 0;
}

export function parseSale(gateway, body, opts = {}) {
  const id = firstOf(body, ['transaction_id', 'sale_code', 'order_id', 'code', 'id', 'transaction', 'order']);
  if (!id) throw new Error('venda sem ID');
  let amount = Number(String(firstOf(body, ['sale_amount', 'amount', 'value', 'total', 'price', 'total_price', 'valor']) ?? 0).replace(',', '.')) || 0;
  if (opts.cents) amount /= 100;
  const currency = String(firstOf(body, ['currency', 'currency_code', 'moeda']) || opts.currency || 'BRL').toUpperCase().slice(0, 3).replace(/^\d+$/, opts.currency || 'BRL');
  const utm = utmsFrom(body);
  const when = firstOf(body, ['date_approved', 'approved_at', 'paid_at', 'created_at', 'date_created', 'sale_date']);
  const ttclid = firstOf(body, ['ttclid']) || utm.ttclid || null;
  return {
    id: `${gateway}:${id}`, gateway, status: statusOf(body, true), amount, currency, is_test: isTestSale(body),
    campaign_id: idFromUtm(utm.utm_campaign), adgroup_id: idFromUtm(utm.utm_medium), ad_id: idFromUtm(utm.utm_content),
    utm, ttclid: ttclid && ttclid !== '__CLICKID__' ? String(ttclid) : null,
    sold_at: when && !isNaN(Date.parse(when)) ? new Date(when) : new Date(),
    email: firstOf(body, ['email', 'customer_email', 'buyer_email']), phone: firstOf(body, ['phone', 'customer_phone', 'cellphone', 'buyer_phone']),
  };
}

export async function recordSale(gateway, body, opts) {
  const s = parseSale(gateway, body, opts);
  const forced = !!opts.forceTest || body?.kardume_test === true; // botão "Enviar venda de teste"
  if (forced) s.is_test = true;
  const prev = await one('SELECT status, is_test, test_source FROM sales WHERE workspace_id=$1 AND id=$2', [ws(), s.id]);
  // marcação manual vence a do gateway; reembolso e chargeback não voltam a "aprovada"
  if (prev?.test_source === 'manual') s.is_test = prev.is_test;
  else if (prev?.is_test) s.is_test = true;
  const testSource = prev?.test_source === 'manual' ? 'manual' : s.is_test ? (forced ? 'kardume' : prev?.test_source || 'gateway') : null;
  await q(`INSERT INTO sales(id, gateway, status, amount, currency, campaign_id, adgroup_id, ad_id, utm, ttclid, sold_at, raw, workspace_id, is_test, test_source)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
           ON CONFLICT (workspace_id, id) DO UPDATE SET status = CASE WHEN sales.status IN ('refunded', 'chargeback') AND EXCLUDED.status <> 'chargeback' THEN sales.status ELSE EXCLUDED.status END,
             is_test = EXCLUDED.is_test, test_source = EXCLUDED.test_source,
             amount = CASE WHEN EXCLUDED.amount > 0 THEN EXCLUDED.amount ELSE sales.amount END,
             campaign_id = COALESCE(sales.campaign_id, EXCLUDED.campaign_id), adgroup_id = COALESCE(sales.adgroup_id, EXCLUDED.adgroup_id),
             ad_id = COALESCE(sales.ad_id, EXCLUDED.ad_id), utm = COALESCE(sales.utm, EXCLUDED.utm), raw = EXCLUDED.raw`,
  [s.id, gateway, s.status, s.amount, s.currency, s.campaign_id, s.adgroup_id, s.ad_id, JSON.stringify(s.utm), s.ttclid, s.sold_at, JSON.stringify(body), ws(), s.is_test, testSource]);
  if (s.status === 'approved' && prev?.status !== 'approved') {
    const wsId = ws();
    const done = sendEvent(s).catch(async (e) => {
      await q(`UPDATE sales SET event_status='error', event_error=$3, event_at=now() WHERE workspace_id=$1 AND id=$2`, [wsId, s.id, String(e.message).slice(0, 300)]).catch(() => {});
      await logEvent('warn', 'events-api', e.message, 'vendas.evento_falhou');
    });
    if (opts.waitEvent) await done;
  }
  return { ...s, duplicate: !!prev };
}

// Events API: manda a venda ao TikTok (event_id = ID da venda; o TikTok conta só uma vez com o pixel)
// Venda de teste só vai ao TikTok com o código de teste de eventos (aparece em "Testar eventos" e não conta).
async function sendEvent(s) {
  // venda de campanha da Meta (conta act_): vai à Meta pela API de Conversões, não ao TikTok
  const metaAcc = s.campaign_id ? (await one(`SELECT advertiser_id FROM campaigns WHERE workspace_id=$1 AND campaign_id=$2 AND advertiser_id LIKE 'act\\_%'
    UNION SELECT advertiser_id FROM spend_daily WHERE workspace_id=$1 AND campaign_id=$2 AND advertiser_id LIKE 'act\\_%' LIMIT 1`, [ws(), s.campaign_id]))?.advertiser_id : null;
  if (metaAcc) return sendMetaEvent(s, metaAcc);
  const ev = await getSetting('events', { enabled: false });
  if (!ev.enabled || !ev.pixel_code || !ev.token_enc) return;
  if (s.is_test && !ev.test_event_code) {
    await q(`UPDATE sales SET event_status='skipped', event_error='venda de teste', event_at=now() WHERE workspace_id=$1 AND id=$2`, [ws(), s.id]);
    return;
  }
  await post('event/track/', {
    event_source: 'web', event_source_id: ev.pixel_code,
    ...(ev.test_event_code ? { test_event_code: ev.test_event_code } : {}),
    data: [{
      event: 'CompletePayment', event_time: Math.floor(new Date(s.sold_at).getTime() / 1000), event_id: s.id,
      user: { ...(s.ttclid ? { ttclid: s.ttclid } : {}), ...(s.email ? { email: sha256(s.email) } : {}), ...(s.phone ? { phone: sha256(String(s.phone).replace(/\D/g, '')) } : {}) },
      properties: { currency: s.currency, value: s.amount },
    }],
  }, { token: decrypt(ev.token_enc), retries: 2 });
  await q(`UPDATE sales SET event_sent = true, event_status='sent', event_error=NULL, event_at=now() WHERE workspace_id=$1 AND id=$2`, [ws(), s.id]);
}

// API de Conversões da Meta: a venda vai ao pixel que o lote usou na conta (event_id = ID da venda: a Meta conta uma vez)
// Desligada até a pessoa ligar em Ajustes. E-mail e telefone saem cifrados (SHA-256). Venda de teste só com o código de teste.
async function sendMetaEvent(s, account) {
  const ev = await getSetting('meta_events', { enabled: false });
  if (!ev.enabled) return;
  if (s.is_test && !ev.test_event_code) {
    await q(`UPDATE sales SET event_status='skipped', event_error='venda de teste', event_at=now() WHERE workspace_id=$1 AND id=$2`, [ws(), s.id]);
    return;
  }
  const b = await one(`SELECT b.config->'pixel'->'by_account'->>i.advertiser_id AS pixel FROM batch_items i JOIN batches b ON b.id = i.batch_id
    WHERE b.workspace_id=$1 AND i.campaign_id=$2 LIMIT 1`, [ws(), s.campaign_id]);
  const pixel = b?.pixel || (await one(`SELECT pixel_id FROM meta_pixels WHERE workspace_id=$1 ORDER BY last_fired_at DESC NULLS LAST LIMIT 1`, [ws()]))?.pixel_id;
  if (!pixel) throw new Error('venda da Meta sem pixel para enviar');
  const user = { ...(s.email ? { em: [sha256(String(s.email).trim().toLowerCase())] } : {}), ...(s.phone ? { ph: [sha256(String(s.phone).replace(/\D/g, ''))] } : {}) };
  await mpost(`${pixel}/events`, {
    data: [{ event_name: 'Purchase', event_time: Math.floor(new Date(s.sold_at).getTime() / 1000), event_id: s.id, action_source: 'website', user_data: user, custom_data: { currency: s.currency, value: s.amount } }],
    ...(ev.test_event_code ? { test_event_code: ev.test_event_code } : {}),
  }, { token: await metaTokenForAccount(account), retries: 2 });
  await q(`UPDATE sales SET event_sent = true, event_status='sent', event_error=NULL, event_at=now() WHERE workspace_id=$1 AND id=$2`, [ws(), s.id]);
}

// Nome do produto no corpo do webhook (cada gateway manda de um jeito): chave direta ou objeto product/items/offer
export function productOf(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const direct = firstOf(raw, ['product_name', 'productname', 'product_title', 'nome_produto', 'produto_nome', 'offer_name', 'item_title', 'plan_name']);
  if (direct) return String(direct).slice(0, 120);
  for (const [, v] of deepFind(raw, (k, v) => ['product', 'produto', 'products', 'items', 'offer', 'plan'].includes(k) && v && typeof v === 'object')) {
    const o = Array.isArray(v) ? v[0] : v;
    const n = o && typeof o === 'object' && (o.name || o.title || o.nome || o.product_name);
    if (n && typeof n !== 'object') return String(n).slice(0, 120);
  }
  return null;
}

// Por que a venda ficou sem campanha: sem UTM nenhuma, UTM de outro canal ou ID que não é das contas
export function unattributedReason(utm, outside) {
  const u = utm || {};
  if (outside) return 'outside';
  if (!Object.keys(u).some((k) => k.startsWith('utm_'))) return 'no_utm';
  if (u.utm_source && !/tiktok|tt/i.test(u.utm_source)) return 'other_source';
  return 'no_id';
}

// Verificação de UTM: o link que cada modelo e lote manda ao TikTok leva o ID da campanha, do conjunto e do anúncio?
// A atribuição lê o ID no fim de utm_campaign (campanha), utm_medium (conjunto) e utm_content (anúncio).
const UTM_NEED = [['utm_campaign', '__CAMPAIGN_ID__', 'campanha'], ['utm_medium', '__AID__', 'conjunto'], ['utm_content', '__CID__', 'anúncio']];
export function utmIssues(cfg, kind) {
  const base = String(cfg?.ad?.landing_page_url || '').trim();
  if (!base) return { status: KINDS[kind]?.catalog ? 'skip' : 'no_url', missing: [] };
  if (cfg.ad?.utm !== false && !/__CID__/.test(base)) return { status: 'ok', missing: [], url: landingUrl(cfg) };
  const url = landingUrl(cfg);
  let params;
  try { params = new URL(url).searchParams; } catch { return { status: 'bad_url', missing: UTM_NEED.map((x) => x[0]), url }; }
  const missing = UTM_NEED.filter(([k, macro]) => !String(params.get(k) || '').includes(macro)).map((x) => x[0]);
  return { status: missing.length ? (cfg.ad?.utm === false && missing.length === UTM_NEED.length ? 'off' : 'partial') : 'ok', missing, url };
}
export async function utmCheck() {
  const pick = (x, kind) => { const r = utmIssues(x.config, x.kind); return { id: x.id, name: x.name, kind, type: x.kind, ...r }; };
  const templates = (await all('SELECT id, name, kind, config FROM templates WHERE workspace_id=$1 ORDER BY id', [ws()])).map((x) => pick(x, 'template'));
  // lotes que ainda podem estar no ar (não cancelados, dos últimos 90 dias)
  const batches = (await all(`SELECT id, name, kind, config FROM batches WHERE workspace_id=$1 AND status <> 'canceled' AND created_at > now() - interval '90 days' ORDER BY id DESC LIMIT 200`, [ws()])).map((x) => pick(x, 'batch'));
  const count = (l) => { const c = l.filter((x) => x.status !== 'skip'); return { total: c.length, ok: c.filter((x) => x.status === 'ok').length }; };
  const all_ = [...templates, ...batches];
  return { templates, batches, summary: { templates: count(templates), batches: count(batches), problems: all_.filter((x) => !['ok', 'skip'].includes(x.status)).length } };
}
