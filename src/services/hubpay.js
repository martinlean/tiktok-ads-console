// Cobrança dos planos pela API da HubPay (www.hubpay.tech/api/v1), sem checkout hospedado.
// O console cria uma cobrança Pix avulsa (POST /charges com item), mostra o QR na própria tela
// e confirma o pagamento perguntando à HubPay (GET /charges/{id}). O aviso da HubPay, se vier,
// só dispara essa mesma consulta: o corpo do aviso nunca marca nada como pago sozinho.
import { q, one, all, logEvent, getAppSetting, setAppSetting } from '../db.js';
import { encrypt, decrypt } from '../crypto.js';
import { HttpError } from '../http.js';
import { getPlans, applyPayment } from './plans.js';

export const DEFAULT_BASE = 'https://www.hubpay.tech/api/v1';
const PAID = new Set(['paid', 'approved']);
const DEAD = new Set(['canceled', 'cancelled', 'refused', 'expired']);
export const PERIODS = { month: { days: 30, label: 'mensal' }, year: { days: 365, label: 'anual' } };

async function cfg() {
  const b = (await getAppSetting('billing', null)) || {};
  let key = null;
  try { key = b.hubpay_key_enc ? decrypt(b.hubpay_key_enc) : null; } catch { key = null; }
  return { base: (process.env.HUBPAY_API_BASE || b.hubpay_base || DEFAULT_BASE).replace(/\/$/, ''), key: key || process.env.HUBPAY_API_KEY || null, saved: b };
}

export const maskKey = (k) => (k ? `${k.startsWith('hp_test_') ? 'hp_test_' : 'hp_live_'}••••${k.slice(-4)}` : null);

async function call(method, path, body, keyOverride) {
  const c = await cfg();
  const key = keyOverride || c.key;
  if (!key) throw new HttpError(503, 'Pagamento indisponível: a chave da API da HubPay ainda não foi cadastrada pelo administrador.');
  let res, text;
  try {
    res = await fetch(`${c.base}${path}`, {
      method, headers: { 'x-api-key': key, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(25000),
    });
    text = await res.text();
  } catch (e) { throw new HttpError(502, `HubPay não respondeu (${e.name === 'TimeoutError' ? 'tempo esgotado' : e.message}). Tente de novo.`); }
  let j = {};
  try { j = text ? JSON.parse(text) : {}; } catch { j = { error: text.slice(0, 200) }; }
  if (!res.ok) {
    const msg = j.error || j.message || `erro ${res.status}`;
    throw new HttpError(res.status === 401 || res.status === 403 ? 502 : res.status >= 500 ? 502 : 400, `HubPay: ${msg}`);
  }
  return j;
}

// Status da conta HubPay (para a área de admin)
export async function hubpayStatus() {
  const c = await cfg();
  return { configured: !!c.key, key: maskKey(c.key), from_env: !c.saved.hubpay_key_enc && !!process.env.HUBPAY_API_KEY, base: c.base, checked_at: c.saved.hubpay_checked_at || null };
}

// Salva a chave depois de testar numa chamada de leitura
export async function saveHubpayKey(key) {
  key = String(key || '').trim();
  if (!key) {
    const b = (await getAppSetting('billing', null)) || {};
    delete b.hubpay_key_enc; delete b.hubpay_checked_at;
    await setAppSetting('billing', b);
    return hubpayStatus();
  }
  if (!/^hp_(live|test)_/.test(key)) throw new HttpError(400, 'A chave secreta da HubPay começa com hp_live_ (ou hp_test_ para testes).');
  await call('GET', '/transactions?limit=1', null, key);
  const b = (await getAppSetting('billing', null)) || {};
  await setAppSetting('billing', { ...b, hubpay_key_enc: encrypt(key), hubpay_checked_at: new Date().toISOString() });
  return hubpayStatus();
}

export async function testHubpay() {
  await call('GET', '/transactions?limit=1');
  const b = (await getAppSetting('billing', null)) || {};
  await setAppSetting('billing', { ...b, hubpay_checked_at: new Date().toISOString() });
  return hubpayStatus();
}

const onlyDigits = (s) => String(s || '').replace(/\D/g, '');
function validCpf(c) {
  if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false;
  for (const n of [9, 10]) {
    let s = 0;
    for (let i = 0; i < n; i++) s += Number(c[i]) * (n + 1 - i);
    if (((s * 10) % 11) % 10 !== Number(c[n])) return false;
  }
  return true;
}

const view = (r) => r && ({
  id: r.id, plan: r.plan, period: r.period, amount: Number(r.amount), status: r.status,
  qr_code: r.qr_code, qr_base64: r.qr_base64, expires_at: r.expires_at, created_at: r.created_at, paid_at: r.paid_at,
});

// Cria (ou reaproveita) a cobrança Pix de um plano para o espaço de trabalho
export async function createCharge({ workspace, user, plan, period, document }) {
  const plans = await getPlans();
  const p = plans.find((x) => x.id === plan);
  if (!p) throw new HttpError(400, 'plano inválido');
  if (!PERIODS[period]) throw new HttpError(400, 'período inválido');
  const amount = Number(period === 'year' ? p.price_year : p.price);
  if (!(amount > 0)) throw new HttpError(400, 'este plano está sem preço');
  const doc = onlyDigits(document);
  if (doc && !validCpf(doc) && doc.length !== 14) throw new HttpError(400, 'CPF inválido');

  // Pix ainda válido do mesmo plano e período: devolve o mesmo
  const open = await one(`SELECT * FROM billing_charges WHERE workspace_id=$1 AND plan=$2 AND period=$3 AND status='pending' AND amount=$4
      AND created_at > now() - interval '50 minutes' AND (expires_at IS NULL OR expires_at > now() + interval '3 minutes') ORDER BY id DESC LIMIT 1`,
    [workspace.id, plan, period, amount]);
  if (open) return view(open);

  const row = await one(`INSERT INTO billing_charges(workspace_id, user_id, plan, period, days, amount, status) VALUES ($1,$2,$3,$4,$5,$6,'creating') RETURNING *`,
    [workspace.id, user?.id || null, plan, period, PERIODS[period].days, amount]);
  const company = 'Kardume';
  const body = {
    payment_method: 'pix',
    item: { name: `${company} · Plano ${p.name} (${PERIODS[period].label})`, amount, description: `Kardume · ${p.name} · ${PERIODS[period].days} dias de acesso` },
    customer: { name: user?.name || workspace.name || 'Cliente', email: user?.email, ...(doc ? { document: doc } : {}) },
    idempotency_key: `console-charge-${row.id}`,
    tracking: { external_id: `ws-${workspace.id}` },
  };
  let j;
  try { j = await call('POST', '/charges', body); }
  catch (e) { await q(`UPDATE billing_charges SET status='failed', error=$2 WHERE id=$1`, [row.id, e.message]); throw e; }
  const d = j.data || j;
  const upd = await one(`UPDATE billing_charges SET hubpay_id=$2, status='pending', qr_code=$3, qr_base64=$4, expires_at=$5, raw=$6 WHERE id=$1 RETURNING *`,
    [row.id, String(d.id), d.pix?.qr_code || null, d.pix?.qr_code_base64 || null, d.pix?.expires_at || null, JSON.stringify(d)]);
  await logEvent('info', 'cobranca', `Pix do plano ${p.name} (${PERIODS[period].label}) gerado: R$ ${amount.toFixed(2)}`, 'cobranca.pix_gerado', { plan: p.id, period, amount });
  return view(upd);
}

async function markPaid(row, d) {
  const upd = await one(`UPDATE billing_charges SET status='paid', paid_at=COALESCE($2::timestamptz, now()), raw=$3 WHERE id=$1 AND status<>'paid' RETURNING *`,
    [row.id, d?.paid_at || null, JSON.stringify(d || {})]);
  if (!upd) return false;
  await applyPayment({ workspaceId: row.workspace_id, plan: row.plan, days: row.days });
  const email = row.user_id ? (await one('SELECT email FROM users WHERE id=$1', [row.user_id]))?.email : null;
  await q(`INSERT INTO billing_events(event_key, email, status, amount, plan, days, raw, applied, workspace_id, note)
      VALUES ($1,$2,'approved',$3,$4,$5,$6,true,$7,$8) ON CONFLICT (event_key) DO NOTHING`,
    [`charge:${row.hubpay_id}:approved`, email, row.amount, row.plan, row.days, JSON.stringify(d || {}), row.workspace_id, `Pix pago pela API: plano ${row.plan} + ${row.days} dias`]);
  await logEvent('info', 'cobranca', `Pix pago: plano ${row.plan} + ${row.days} dias (workspace ${row.workspace_id})`, 'cobranca.pix_pago', { plan: row.plan, days: row.days });
  return true;
}

// Pergunta à HubPay a situação de uma cobrança e aplica o resultado
export async function refreshCharge(row) {
  if (!row?.hubpay_id || !['pending', 'paid'].includes(row.status)) return view(row);
  const j = await call('GET', `/charges/${encodeURIComponent(row.hubpay_id)}`);
  const d = j.data || j;
  const st = String(d.status || '').toLowerCase();
  if (PAID.has(st)) await markPaid(row, d);
  else if (st === 'refunded' && row.status === 'paid') {
    await q(`UPDATE billing_charges SET status='refunded' WHERE id=$1`, [row.id]);
    await q(`UPDATE workspaces SET paid_until = LEAST(paid_until, now()) WHERE id=$1`, [row.workspace_id]);
    await q(`INSERT INTO billing_events(event_key, status, amount, plan, days, raw, applied, workspace_id, note) VALUES ($1,'refunded',$2,$3,$4,$5,true,$6,'reembolso: acesso pago encerrado') ON CONFLICT (event_key) DO NOTHING`,
      [`charge:${row.hubpay_id}:refunded`, row.amount, row.plan, row.days, JSON.stringify(d), row.workspace_id]);
  } else if (DEAD.has(st) && row.status === 'pending') await q(`UPDATE billing_charges SET status='expired' WHERE id=$1`, [row.id]);
  return view(await one('SELECT * FROM billing_charges WHERE id=$1', [row.id]));
}

export async function getCharge(workspaceId, id) {
  const row = await one('SELECT * FROM billing_charges WHERE id=$1 AND workspace_id=$2', [id, workspaceId]);
  if (!row) throw new HttpError(404, 'cobrança não encontrada');
  try { return await refreshCharge(row); } catch (e) { return { ...view(row), check_error: e.message }; }
}

// Confere os Pix em aberto (abrir a tela de assinatura, entrar no console ou pelo aviso)
export async function refreshPending(workspaceId = null, limit = 10) {
  if (!(await cfg()).key) return 0;
  const rows = await all(`SELECT * FROM billing_charges WHERE status='pending' AND hubpay_id IS NOT NULL AND created_at > now() - interval '3 days'
      ${workspaceId ? 'AND workspace_id=$2' : ''} ORDER BY id DESC LIMIT $1`, workspaceId ? [limit, workspaceId] : [limit]);
  let paid = 0;
  for (const r of rows) {
    try { if ((await refreshCharge(r))?.status === 'paid') paid++; } catch { /* tenta de novo na próxima */ }
  }
  return paid;
}

// Aviso da HubPay: acha a cobrança pelo ID e confirma pela consulta
export async function chargeFromWebhook(body) {
  const d = body?.data || body || {};
  const ids = [d.transaction_id, d.transactionId, d.id, body?.transaction_id].filter(Boolean).map(String);
  if (!ids.length) return null;
  const row = await one(`SELECT * FROM billing_charges WHERE hubpay_id = ANY($1::text[]) ORDER BY id DESC LIMIT 1`, [ids]);
  if (!row) return null;
  const r = await refreshCharge(row);
  return { ok: true, charge: r.id, status: r.status };
}

export async function chargesOf(workspaceId) {
  return (await all(`SELECT * FROM billing_charges WHERE workspace_id=$1 AND status IN ('pending','paid','refunded') ORDER BY id DESC LIMIT 30`, [workspaceId])).map(view);
}
