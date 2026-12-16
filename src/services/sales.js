// Vendas: webhook do gateway → venda única pelo ID → atribuição pelas UTMs (ID no fim de cada UTM).
// Venda sem ID de anúncio fica "sem atribuição": conta no dia, mas em nenhum conjunto.
import { q, one, getSetting, logEvent } from '../db.js';
import { decrypt, sha256 } from '../crypto.js';
import { post } from '../tiktok/client.js';
import { idFromUtm } from '../util.js';
import { ws } from '../tenant.js';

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

export function statusOf(body) {
  const raw = String(firstOf(body, ['sale_status_enum', 'status', 'payment_status', 'sale_status', 'order_status', 'event', 'type']) ?? '').toLowerCase();
  if (/^(2|10)$/.test(raw) || /approv|aprovad|paid|pago|complete|conclu|success/.test(raw)) return 'approved';
  if (/^(7|9)$/.test(raw) || /refund|reembols|estorn|chargeback|dispute/.test(raw)) return 'refunded';
  if (/^(5|6)$/.test(raw) || /cancel|recus|reject|fail|expired/.test(raw)) return 'canceled';
  return 'pending';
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
    id: `${gateway}:${id}`, gateway, status: statusOf(body), amount, currency,
    campaign_id: idFromUtm(utm.utm_campaign), adgroup_id: idFromUtm(utm.utm_medium), ad_id: idFromUtm(utm.utm_content),
    utm, ttclid: ttclid && ttclid !== '__CLICKID__' ? String(ttclid) : null,
    sold_at: when && !isNaN(Date.parse(when)) ? new Date(when) : new Date(),
    email: firstOf(body, ['email', 'customer_email', 'buyer_email']), phone: firstOf(body, ['phone', 'customer_phone', 'cellphone', 'buyer_phone']),
  };
}

export async function recordSale(gateway, body, opts) {
  const s = parseSale(gateway, body, opts);
  const prev = await one('SELECT status FROM sales WHERE workspace_id=$1 AND id=$2', [ws(), s.id]);
  await q(`INSERT INTO sales(id, gateway, status, amount, currency, campaign_id, adgroup_id, ad_id, utm, ttclid, sold_at, raw, workspace_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
           ON CONFLICT (workspace_id, id) DO UPDATE SET status = CASE WHEN sales.status IN ('refunded') THEN sales.status ELSE EXCLUDED.status END,
             amount = CASE WHEN EXCLUDED.amount > 0 THEN EXCLUDED.amount ELSE sales.amount END,
             campaign_id = COALESCE(sales.campaign_id, EXCLUDED.campaign_id), adgroup_id = COALESCE(sales.adgroup_id, EXCLUDED.adgroup_id),
             ad_id = COALESCE(sales.ad_id, EXCLUDED.ad_id), utm = COALESCE(sales.utm, EXCLUDED.utm), raw = EXCLUDED.raw`,
  [s.id, gateway, s.status, s.amount, s.currency, s.campaign_id, s.adgroup_id, s.ad_id, JSON.stringify(s.utm), s.ttclid, s.sold_at, JSON.stringify(body), ws()]);
  if (s.status === 'approved' && prev?.status !== 'approved') sendEvent(s).catch((e) => logEvent('warn', 'events-api', e.message));
  return { ...s, duplicate: !!prev };
}

// Events API: manda a venda ao TikTok (event_id = ID da venda; o TikTok conta só uma vez com o pixel)
async function sendEvent(s) {
  const ev = await getSetting('events', { enabled: false });
  if (!ev.enabled || !ev.pixel_code || !ev.token_enc) return;
  await post('event/track/', {
    event_source: 'web', event_source_id: ev.pixel_code,
    ...(ev.test_event_code ? { test_event_code: ev.test_event_code } : {}),
    data: [{
      event: 'CompletePayment', event_time: Math.floor(new Date(s.sold_at).getTime() / 1000), event_id: s.id,
      user: { ...(s.ttclid ? { ttclid: s.ttclid } : {}), ...(s.email ? { email: sha256(s.email) } : {}), ...(s.phone ? { phone: sha256(String(s.phone).replace(/\D/g, '')) } : {}) },
      properties: { currency: s.currency, value: s.amount },
    }],
  }, { token: decrypt(ev.token_enc), retries: 2 });
  await q('UPDATE sales SET event_sent = true WHERE workspace_id=$1 AND id=$2', [ws(), s.id]);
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
