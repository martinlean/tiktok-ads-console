import { paymentConfirmed } from './emails.js';
// Planos, limites e acesso de cada cliente (espaço de trabalho). Cobrança: HubPay (pagamento a cada mês ou ano).
import { one, all, q, getAppSetting, setAppSetting, logEvent } from '../db.js';
import { ws } from '../tenant.js';
import { randomId } from '../crypto.js';
import { deepFind, firstOf, statusOf } from './sales.js';

export const TRIAL_DAYS = 7;
export const DEFAULT_PLANS = [
  { id: 'start', name: 'Start', price: 97, price_year: 970, accounts: 3, catalogs: 3, products: 2000, storage_gb: 5, rules: false, mcp: false,
    pitch: 'Para quem está começando no TikTok Ads.', checkout_url: '', checkout_url_year: '', hubpay_ids: '', hubpay_ids_year: '' },
  { id: 'pro', name: 'Pro', price: 197, price_year: 1970, accounts: 15, catalogs: 15, products: 20000, storage_gb: 30, rules: true, mcp: true, highlight: true,
    pitch: 'Para quem escala várias contas e catálogos.', checkout_url: '', checkout_url_year: '', hubpay_ids: '', hubpay_ids_year: '' },
  { id: 'escala', name: 'Escala', price: 397, price_year: 3970, accounts: 100, catalogs: 100, products: 100000, storage_gb: 150, rules: true, mcp: true,
    pitch: 'Para agências e operações grandes.', checkout_url: '', checkout_url_year: '', hubpay_ids: '', hubpay_ids_year: '' },
];
const UNLIMITED = { id: 'interno', name: 'Interno', price: 0, accounts: 1e9, catalogs: 1e9, products: 1e9, storage_gb: 1e9, rules: true, mcp: true };
const PLAN_KEYS = Object.keys(DEFAULT_PLANS[0]).concat('highlight');

export async function getPlans() {
  const saved = await getAppSetting('plans', null);
  if (!Array.isArray(saved)) return DEFAULT_PLANS;
  return DEFAULT_PLANS.map((d) => ({ ...d, ...(saved.find((s) => s.id === d.id) || {}) }));
}
export async function savePlans(list) {
  const clean = DEFAULT_PLANS.map((d) => {
    const s = (list || []).find((x) => x.id === d.id) || {};
    const out = { ...d };
    for (const k of PLAN_KEYS) {
      if (!(k in s)) continue;
      out[k] = typeof d[k] === 'number' ? Math.max(0, Number(s[k]) || 0) : typeof d[k] === 'boolean' || k === 'highlight' ? !!s[k] : String(s[k] ?? '').trim();
    }
    return out;
  });
  await setAppSetting('plans', clean);
  return clean;
}

// Situação do acesso: ok, dias restantes e por quê
export function accessOf(w) {
  if (!w) return { ok: false, reason: 'sem espaço' };
  if (w.status === 'blocked') return { ok: false, reason: 'bloqueado', state: 'blocked' };
  if (w.plan === 'interno') return { ok: true, state: 'internal' };
  const now = Date.now();
  const paid = w.paid_until ? new Date(w.paid_until).getTime() : 0;
  const trial = w.trial_ends_at ? new Date(w.trial_ends_at).getTime() : 0;
  if (paid > now) return { ok: true, state: 'paid', until: w.paid_until, days_left: Math.ceil((paid - now) / 864e5) };
  if (w.plan === 'trial' && trial > now) return { ok: true, state: 'trial', until: w.trial_ends_at, days_left: Math.ceil((trial - now) / 864e5) };
  return { ok: false, state: 'expired', reason: w.plan === 'trial' ? 'teste grátis terminou' : 'assinatura vencida', until: paid ? w.paid_until : w.trial_ends_at };
}

export async function planOf(w) {
  if (w.plan === 'interno') return UNLIMITED;
  const plans = await getPlans();
  // no teste grátis, limites do Pro
  return plans.find((p) => p.id === (w.plan === 'trial' ? 'pro' : w.plan)) || plans[0];
}

export const currentWorkspace = () => one('SELECT * FROM workspaces WHERE id = $1', [ws()]);

export async function usage(id = ws()) {
  return one(`SELECT (SELECT count(*) FROM accounts WHERE workspace_id=$1 AND enabled)::int AS accounts,
    (SELECT count(*) FROM catalogs WHERE workspace_id=$1)::int AS catalogs,
    (SELECT count(*) FROM catalog_products p JOIN catalogs c ON c.catalog_id=p.catalog_id WHERE c.workspace_id=$1)::int AS products,
    (SELECT COALESCE(sum(size),0) FROM media WHERE workspace_id=$1)::bigint AS storage_bytes`, [id]);
}

const LABEL = { accounts: 'contas de anúncio ativas', catalogs: 'catálogos', products: 'produtos' };
// Lança erro 403 quando a ação passaria do limite do plano
export async function checkLimit(kind, adding = 1) {
  const w = await currentWorkspace();
  const plan = await planOf(w);
  if (kind === 'storage') { // adding em bytes
    const used = Number((await usage()).storage_bytes) || 0, max = (plan.storage_gb || 0) * 1024 ** 3;
    if (used + adding > max) throw Object.assign(new Error(`Seu plano ${plan.name} guarda até ${plan.storage_gb} GB de mídia (em uso: ${(used / 1024 ** 3).toFixed(2)} GB). Apague arquivos em Mídia ou mude de plano em Assinatura.`), { status: 403 });
    return;
  }
  const used = (await usage())[kind];
  if (used + adding > plan[kind]) {
    throw Object.assign(new Error(`Seu plano ${plan.name} permite até ${plan[kind].toLocaleString('pt-BR')} ${LABEL[kind]} (em uso: ${used.toLocaleString('pt-BR')}). Mude de plano em Assinatura.`), { status: 403 });
  }
}
export async function hasFeature(name, w) {
  const plan = await planOf(w || await currentWorkspace());
  return !!plan[name];
}
// quanto ainda cabe (para ligar contas novas de uma conexão sem passar do limite)
export async function room(kind) {
  const w = await currentWorkspace();
  const plan = await planOf(w);
  return Math.max(0, plan[kind] - (await usage())[kind]);
}

/* ---------------- Cobrança (HubPay) ---------------- */
export async function billingConfig() {
  let b = await getAppSetting('billing', null);
  if (!b?.webhook_secret) { b = { ...(b || {}), webhook_secret: randomId(18) }; await setAppSetting('billing', b); }
  return b;
}

const ids = (s) => String(s || '').split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);
// Descobre o plano pelo ID do produto/oferta que aparece em qualquer lugar do corpo
export function matchPlan(body, plans) {
  const values = new Set(deepFind(body, (k, v) => v !== null && typeof v !== 'object').map(([, v]) => String(v).trim()));
  for (const p of plans) {
    if (ids(p.hubpay_ids_year).some((x) => values.has(x))) return { plan: p.id, days: 365 };
    if (ids(p.hubpay_ids).some((x) => values.has(x))) return { plan: p.id, days: 30 };
  }
  return null;
}

export async function applyPayment({ workspaceId, plan, days }) {
  await q(`UPDATE workspaces SET plan=$2, status='active', paid_until = GREATEST(COALESCE(paid_until, now()), now()) + ($3 || ' days')::interval WHERE id=$1`,
    [workspaceId, plan, String(days)]);
  await paymentConfirmed(workspaceId).catch(() => {}); // e-mail "pagamento confirmado"
}

export async function recordBilling(body) {
  const plans = await getPlans();
  const email = String(firstOf(body, ['email', 'customer_email', 'buyer_email', 'client_email']) || '').trim().toLowerCase();
  const status = statusOf(body);
  const txId = firstOf(body, ['transaction_id', 'sale_code', 'order_id', 'payment_id', 'code', 'id']);
  const amount = Number(String(firstOf(body, ['amount', 'value', 'total', 'price', 'sale_amount', 'valor']) ?? '').replace(',', '.')) || null;
  const m = matchPlan(body, plans);
  const key = `${txId || randomId(8)}:${status}`;
  const ev = await one(`INSERT INTO billing_events(event_key, email, status, amount, plan, days, raw) VALUES ($1,$2,$3,$4,$5,$6,$7)
    ON CONFLICT (event_key) DO NOTHING RETURNING id`, [key, email || null, status, amount, m?.plan || null, m?.days || null, JSON.stringify(body)]);
  if (!ev) return { ok: true, duplicate: true };
  const user = email ? await one('SELECT id, workspace_id FROM users WHERE email=$1', [email]) : null;
  let note;
  if (!user) note = 'e-mail sem conta no console (aplica sozinho quando a pessoa criar a conta com esse e-mail)';
  else if (status === 'approved' && m) {
    await applyPayment({ workspaceId: user.workspace_id, plan: m.plan, days: m.days });
    await q('UPDATE billing_events SET applied=true, workspace_id=$2 WHERE id=$1', [ev.id, user.workspace_id]);
    note = `plano ${m.plan} + ${m.days} dias`;
  } else if (status === 'approved') note = 'pagamento sem produto/oferta reconhecido: confira os IDs dos planos na área de admin';
  else if (status === 'refunded') {
    await q(`UPDATE workspaces SET paid_until = LEAST(paid_until, now()) WHERE id=$1`, [user.workspace_id]);
    note = 'reembolso/estorno: acesso pago encerrado';
  } else note = `status ${status}: nada a fazer`;
  await q('UPDATE billing_events SET note=$2, workspace_id=COALESCE(workspace_id, $3) WHERE id=$1', [ev.id, note, user?.workspace_id || null]);
  await logEvent('info', 'cobranca', `HubPay ${status} ${email || '(sem e-mail)'}: ${note}`, 'cobranca.hubpay', { status });
  return { ok: true, applied: !!(user && status === 'approved' && m), note };
}

// Pagamentos que chegaram antes da conta existir
export async function applyPendingFor(email, workspaceId) {
  const list = await all(`SELECT id, plan, days FROM billing_events WHERE email=$1 AND status='approved' AND NOT applied AND plan IS NOT NULL ORDER BY id`, [email]);
  for (const e of list) {
    await applyPayment({ workspaceId, plan: e.plan, days: e.days });
    await q('UPDATE billing_events SET applied=true, workspace_id=$2 WHERE id=$1', [e.id, workspaceId]);
  }
  return list.length;
}
