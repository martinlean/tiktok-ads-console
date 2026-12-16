// Aplicação web: site público, autorização do TikTok, API do painel e webhook de vendas.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, tiktokReady } from './config.js';
import { q, one, all, getSetting, setSetting, logEvent } from './db.js';
import { withWs, ws } from './tenant.js';
import { ensureMigrated } from './migrate.js';
import { hashPassword, checkPassword, validEmail, normEmail, sessionValue, readSession, SESSION_DAYS } from './auth.js';
import { TRIAL_DAYS, getPlans, savePlans, accessOf, planOf, usage, billingConfig, recordBilling, applyPendingFor, checkLimit, hasFeature } from './services/plans.js';
import { sign, unsign, randomId, encrypt, safeEqual } from './crypto.js';
import { Router, HttpError, send, redirect, readBody, parseCookies, setCookie, serveFile } from './http.js';
import { companyPage, homePage, privacyPage, termsPage, extensionPrivacyPage } from './pages.js';
import { landingPage } from './lp.js';
import { authUrl, exchangeCode, syncConnection } from './services/connections.js';
import { dayIn } from './util.js';
import { importFromCdn, addVideoUrl, listVideos } from './services/creatives.js';
import { planBatch, createBatch, activateBatch, retryErrors, cancelBatch } from './services/bulk.js';
import {
  syncCatalogs, createCatalog, listCatalogs, getCatalog, updateCatalog, deleteCatalog, rotateFeedToken, importProducts, importFromUrl, listProducts,
  upsertProduct, deleteProducts, exportCsv, catalogByFeedToken, pushCatalog, createFeed, createProductSet, syncProductReview,
} from './services/catalog.js';
import { FIELDS, templateCsv, productsCsv } from './services/products.js';
import { planCsvFromInput, planCsvFromBatch } from './services/sheets.js';
import { setStatus, setBudget } from './services/manage.js';
import { mcpHandler } from './mcp/server.js';
import { recordSale } from './services/sales.js';
import { evaluate, RULE_DEFAULTS } from './services/rules.js';
import { notify } from './services/telegram.js';
import { KINDS, DEFAULT_UTM } from './tiktok/payloads.js';
import { GOOGLE_CATEGORIES, withCatalogDefaults } from './services/google-categories.js';
import { createCharge, getCharge, refreshPending, chargeFromWebhook, chargesOf, hubpayStatus, saveHubpayKey, testHubpay } from './services/hubpay.js';
import { uploadToken, registerMedia, listMedia, deleteMedia } from './services/media.js';
import { mailReady, sendMail, TEXTOS, render, welcome, AVISOS, emailPrefs } from './services/emails.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const secure = () => config.publicUrl.startsWith('https');
const r = new Router();

/* ---------------- Contas, sessão e cliente (espaço de trabalho) ---------------- */
// Cada requisição do painel carrega o usuário e o espaço dele (req.ctx). As consultas usam ws() (tenant.js).
async function loadCtx(req) {
  if (req.ctx !== undefined) return req.ctx;
  req.ctx = null;
  if (req.internal === true && req.ws) { // MCP: já autenticado pela chave do espaço
    const w = await one('SELECT * FROM workspaces WHERE id=$1', [req.ws]);
    req.ctx = w ? { user: null, workspace: w, access: accessOf(w) } : null;
    return req.ctx;
  }
  const s = readSession(req);
  if (!s) return null;
  const u = await one('SELECT id, email, name, is_admin, workspace_id, session_gen FROM users WHERE id=$1', [s.uid]);
  if (!u || (u.session_gen || 0) !== s.gen) return null;
  // o admin do SaaS pode abrir o espaço de um cliente; os demais só o próprio
  const wsId = u.is_admin ? s.ws : u.workspace_id;
  const w = await one('SELECT * FROM workspaces WHERE id=$1', [wsId]);
  if (!w) return null;
  req.ctx = { user: u, workspace: w, access: accessOf(w) };
  return req.ctx;
}
const superAdmin = async (req) => { const c = await loadCtx(req); if (!c?.user?.is_admin) throw new HttpError(403, 'só para o administrador do console'); return c; };

// Limite de tentativas guardado no banco (vale para todas as instâncias da Vercel):
// por IP, 5 erros travam 1 min; por e-mail, 10 erros travam 15 min (contra quem troca de IP)
export const clientIp = (req) => String(req.headers['x-real-ip'] || req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '?').split(',')[0].trim();
async function throttle(req, email) {
  const keys = [[`ip:${clientIp(req)}`, 5, 60], ...(email ? [[`em:${normEmail(email)}`, 10, 900]] : [])];
  const rows = await all('SELECT key, until FROM auth_attempts WHERE key = ANY($1) AND until > now()', [keys.map((k) => k[0])]);
  if (rows.length) {
    const secs = Math.max(...rows.map((r) => Math.ceil((new Date(r.until) - Date.now()) / 1000)));
    throw new HttpError(429, `muitas tentativas; espere ${secs > 90 ? `${Math.ceil(secs / 60)} minutos` : `${secs} segundos`}`);
  }
  return {
    async fail() {
      for (const [k, max, secs] of keys) {
        await q(`INSERT INTO auth_attempts(key, n, updated_at) VALUES ($1, 1, now())
          ON CONFLICT (key) DO UPDATE SET n = CASE WHEN auth_attempts.updated_at < now() - interval '30 minutes' THEN 1 ELSE auth_attempts.n + 1 END, updated_at = now()`, [k]);
        await q(`UPDATE auth_attempts SET until = now() + ($2 || ' seconds')::interval, n = 0 WHERE key=$1 AND n >= $3`, [k, String(secs), max]);
      }
    },
    async ok() { await q('DELETE FROM auth_attempts WHERE key = ANY($1)', [keys.map((k) => k[0])]); },
  };
}
const startSession = async (res, uid, wsId) => {
  const u = await one('SELECT session_gen FROM users WHERE id=$1', [uid]);
  setCookie(res, 'sess', sessionValue(uid, wsId, u?.session_gen || 0), { maxAge: SESSION_DAYS * 86400, secure: secure() });
};

r.on('POST', '/api/login', async (req, res) => {
  const { email, password } = await readBody(req);
  const t = await throttle(req, validEmail(email) ? email : null);
  const u = validEmail(email) ? await one('SELECT * FROM users WHERE email=$1', [normEmail(email)]) : null;
  if (!u || !password || !checkPassword(password, u.pass_hash)) { await t.fail(); throw new HttpError(401, 'e-mail ou senha incorretos'); }
  await t.ok();
  await q('UPDATE users SET last_login_at=now() WHERE id=$1', [u.id]);
  await startSession(res, u.id, u.workspace_id);
  send(res, 200, { ok: true });
}, { public: true });

// Criar conta: novo cliente com 7 dias grátis (limites do Pro)
r.on('POST', '/api/signup', async (req, res) => {
  const t = await throttle(req);
  const b = await readBody(req);
  const email = normEmail(b.email);
  const name = String(b.name || '').trim().slice(0, 80);
  const company = String(b.company || '').trim().slice(0, 80) || name;
  if (!name) throw new HttpError(400, 'informe seu nome');
  if (!validEmail(email)) throw new HttpError(400, 'e-mail inválido');
  if (String(b.password || '').length < 8) throw new HttpError(400, 'a senha precisa ter 8 caracteres ou mais');
  if (await one('SELECT 1 FROM users WHERE email=$1', [email])) { await t.fail(); throw new HttpError(409, 'já existe uma conta com esse e-mail: entre com ela'); }
  const w = await one(`INSERT INTO workspaces(name, plan, trial_ends_at) VALUES ($1, 'trial', now() + ($2 || ' days')::interval) RETURNING *`, [company, String(TRIAL_DAYS)]);
  const u = await one('INSERT INTO users(email, name, pass_hash, workspace_id, last_login_at) VALUES ($1,$2,$3,$4, now()) RETURNING id', [email, name, hashPassword(b.password), w.id]);
  const applied = await applyPendingFor(email, w.id);
  await withWs(w.id, () => logEvent('info', 'conta', `conta criada por ${email}${applied ? ` (${applied} pagamento(s) aplicados)` : ''}`));
  await t.ok();
  await welcome(w.id).catch(() => {}); // e-mail de boas-vindas (falha não impede o cadastro)
  await startSession(res, u.id, w.id);
  send(res, 200, { ok: true });
}, { public: true });

// Recuperar senha: link assinado de 1 hora. Leva o fim do hash da senha atual,
// então para de valer assim que a senha muda (uso único sem tabela nova).
const RESET_MIN = 60;
const resetToken = (u) => sign(`p:${u.id}:${Date.now() + RESET_MIN * 6e4}:${String(u.pass_hash).slice(-16)}`);
const resetLink = (u) => `${config.publicUrl}/app#redefinir/${encodeURIComponent(resetToken(u))}`;
async function sendResetMail(u) {
  const esc = (x) => String(x).replace(/[<>&"]/g, '');
  await sendMail(u.email, TEXTOS.senha({ email: esc(u.email), link: resetLink(u), minutos: RESET_MIN }));
}
r.on('GET', '/api/password/info', (req, res) => send(res, 200, { mail: mailReady(), contact: config.company.email || '' }), { public: true });
// Resposta igual exista ou não a conta (não revela quem é cliente)
r.on('POST', '/api/password/forgot', async (req, res) => {
  const { email } = await readBody(req);
  if (!validEmail(email)) throw new HttpError(400, 'e-mail inválido');
  if (!mailReady()) throw new HttpError(503, 'o envio por e-mail ainda não está ligado; fale com o suporte');
  const t = await throttle(req, email);
  await t.fail(); // conta como tentativa: segura quem dispara muitos pedidos
  const u = await one('SELECT id, email, pass_hash FROM users WHERE email=$1', [normEmail(email)]);
  if (u) await sendResetMail(u).catch((e) => logEvent('error', 'conta', `recuperar senha: ${e.message}`));
  send(res, 200, { ok: true });
}, { public: true });
function readReset(token) {
  const v = unsign(String(token || ''));
  const [k, uid, exp, tail] = String(v || '').split(':');
  if (k !== 'p' || !(Number(exp) > Date.now())) return null;
  return { uid: Number(uid), tail };
}
r.on('POST', '/api/password/check', async (req, res) => {
  const t = readReset((await readBody(req)).token);
  const u = t && await one('SELECT email, pass_hash FROM users WHERE id=$1', [t.uid]);
  if (!u || String(u.pass_hash).slice(-16) !== t.tail) throw new HttpError(400, 'link vencido ou já usado: peça outro');
  send(res, 200, { email: u.email });
}, { public: true });
r.on('POST', '/api/password/reset', async (req, res) => {
  const b = await readBody(req);
  const t = readReset(b.token);
  const u = t && await one('SELECT id, workspace_id, pass_hash FROM users WHERE id=$1', [t.uid]);
  if (!u || String(u.pass_hash).slice(-16) !== t.tail) throw new HttpError(400, 'link vencido ou já usado: peça outro');
  if (String(b.password || '').length < 8) throw new HttpError(400, 'a senha precisa ter 8 caracteres ou mais');
  await q('UPDATE users SET pass_hash=$2, session_gen=session_gen+1, last_login_at=now() WHERE id=$1', [u.id, hashPassword(b.password)]);
  await withWs(u.workspace_id, () => logEvent('info', 'conta', 'senha redefinida pelo link'));
  await startSession(res, u.id, u.workspace_id);
  send(res, 200, { ok: true });
}, { public: true });

r.on('POST', '/api/logout', (req, res) => { setCookie(res, 'sess', '', { maxAge: 0, secure: secure() }); send(res, 200, { ok: true }); }, { public: true });
r.on('POST', '/api/logout-all', async (req, res) => {
  const c = await loadCtx(req);
  if (!c?.user) throw new HttpError(401, 'entre no painel');
  await q('UPDATE users SET session_gen=session_gen+1 WHERE id=$1', [c.user.id]);
  setCookie(res, 'sess', '', { maxAge: 0, secure: secure() });
  send(res, 200, { ok: true });
}, { public: true, open: true });
r.on('GET', '/api/me', async (req, res) => {
  const c = await loadCtx(req);
  if (!c?.user) return send(res, 200, { admin: false, user: null });
  if (c.access?.state !== 'internal' && await refreshPending(c.workspace.id, 3).catch(() => 0)) { c.workspace = await one('SELECT * FROM workspaces WHERE id=$1', [c.workspace.id]); c.access = accessOf(c.workspace); }
  const plan = await withWs(c.workspace.id, () => planOf(c.workspace));
  send(res, 200, {
    admin: true, // compatível: "entrou no painel"
    user: { id: c.user.id, email: c.user.email, name: c.user.name, is_admin: c.user.is_admin, own_workspace: c.user.workspace_id },
    workspace: { id: c.workspace.id, name: c.workspace.name, plan: c.workspace.plan, trial_ends_at: c.workspace.trial_ends_at, paid_until: c.workspace.paid_until },
    plan: { id: plan.id, name: plan.name, accounts: plan.accounts, catalogs: plan.catalogs, products: plan.products, rules: plan.rules, mcp: plan.mcp },
    access: c.access,
  });
}, { public: true });

// Minha conta: nome, senha
r.on('PUT', '/api/account', async (req, res) => {
  const c = await loadCtx(req);
  if (!c?.user) throw new HttpError(401, 'entre no painel');
  const b = await readBody(req);
  if (b.name !== undefined) await q('UPDATE users SET name=$2 WHERE id=$1', [c.user.id, String(b.name).trim().slice(0, 80)]);
  if (b.company !== undefined && String(b.company).trim()) await q('UPDATE workspaces SET name=$2 WHERE id=$1', [c.workspace.id, String(b.company).trim().slice(0, 80)]);
  if (b.new_password !== undefined) {
    const u = await one('SELECT pass_hash FROM users WHERE id=$1', [c.user.id]);
    if (!checkPassword(b.password || '', u.pass_hash)) throw new HttpError(400, 'senha atual incorreta');
    if (String(b.new_password).length < 8) throw new HttpError(400, 'a nova senha precisa ter 8 caracteres ou mais');
    await q('UPDATE users SET pass_hash=$2, session_gen=session_gen+1 WHERE id=$1', [c.user.id, hashPassword(b.new_password)]);
    await startSession(res, c.user.id, c.workspace.id);
  }
  send(res, 200, { ok: true });
}, { public: true, open: true });

/* ---------------- Assinatura do cliente ---------------- */
r.on('GET', '/api/billing', async (req, res) => {
  const c = await loadCtx(req);
  if (await refreshPending(c.workspace.id, 5).catch(() => 0)) { c.workspace = await one('SELECT * FROM workspaces WHERE id=$1', [c.workspace.id]); c.access = accessOf(c.workspace); }
  const plans = await getPlans();
  send(res, 200, {
    workspace: { name: c.workspace.name, plan: c.workspace.plan, trial_ends_at: c.workspace.trial_ends_at, paid_until: c.workspace.paid_until },
    access: c.access, current: await planOf(c.workspace), usage: await usage(), email: c.user?.email || null,
    plans: plans.map(({ hubpay_ids, hubpay_ids_year, ...p }) => p),
    history: await all(`SELECT received_at, status, amount, plan, days, applied FROM billing_events WHERE workspace_id=$1 ORDER BY id DESC LIMIT 50`, [c.workspace.id]),
    charges: await chargesOf(c.workspace.id),
    pix: (await hubpayStatus()).configured,
    contact: config.company.email || '',
  });
}, { open: true });
// Pix do plano pela API da HubPay (o QR aparece no próprio console)
r.on('POST', '/api/billing/charge', async (req, res) => {
  const c = await loadCtx(req);
  if (c.workspace.plan === 'interno') throw new HttpError(400, 'este espaço é interno e não paga plano');
  const b = await readBody(req);
  send(res, 200, await createCharge({ workspace: c.workspace, user: c.user, plan: b.plan, period: b.period === 'year' ? 'year' : 'month', document: b.document }));
}, { open: true });
r.on('GET', '/api/billing/charge/:id', async (req, res, p) => {
  const c = await loadCtx(req);
  const ch = await getCharge(c.workspace.id, Number(p.id) || 0);
  send(res, 200, { ...ch, access: ch.status === 'paid' ? accessOf(await one('SELECT * FROM workspaces WHERE id=$1', [c.workspace.id])) : undefined });
}, { open: true });
r.on('GET', '/api/plans', async (req, res) => send(res, 200, (await getPlans()).map(({ hubpay_ids, hubpay_ids_year, ...p }) => p)), { public: true });

// Webhook da HubPay: venda aprovada/reembolsada de um plano do console
r.on('POST', '/webhooks/hubpay/:secret', async (req, res, p) => {
  const b = await billingConfig();
  if (!b.webhook_secret || !safeEqual(p.secret, b.webhook_secret)) throw new HttpError(401, 'segredo inválido');
  const body = await readBody(req);
  // Pix gerado pelo console: confirma perguntando à HubPay (o corpo do aviso não basta)
  const fromApi = await chargeFromWebhook(body);
  if (fromApi) return send(res, 200, fromApi);
  send(res, 200, await recordBilling(body));
}, { public: true });

/* ---------------- Área do administrador do SaaS ---------------- */
r.on('GET', '/api/admin/overview', async (req, res) => {
  await superAdmin(req);
  const rows = await all(`SELECT w.*, (SELECT json_agg(json_build_object('id', u.id, 'email', u.email, 'name', u.name, 'last_login_at', u.last_login_at, 'is_admin', u.is_admin) ORDER BY u.id) FROM users u WHERE u.workspace_id=w.id) AS users,
      (SELECT count(*) FROM accounts a WHERE a.workspace_id=w.id AND a.enabled)::int AS accounts,
      (SELECT count(*) FROM catalogs c WHERE c.workspace_id=w.id)::int AS catalogs,
      (SELECT count(*) FROM catalog_products p JOIN catalogs c ON c.catalog_id=p.catalog_id WHERE c.workspace_id=w.id)::int AS products,
      (SELECT count(*) FROM batches b WHERE b.workspace_id=w.id)::int AS batches
    FROM workspaces w ORDER BY w.id`);
  const plans = await getPlans();
  const list = rows.map((w) => ({ ...w, mcp_token: undefined, access: accessOf(w) }));
  const paying = list.filter((w) => w.access.state === 'paid');
  const mrr = paying.reduce((s, w) => s + (plans.find((p) => p.id === w.plan)?.price || 0), 0);
  send(res, 200, {
    workspaces: list, plans,
    totals: { clients: list.filter((w) => w.plan !== 'interno').length, paying: paying.length, trial: list.filter((w) => w.access.state === 'trial').length, expired: list.filter((w) => w.access.state === 'expired').length, mrr },
  });
}, { open: true });
r.on('PATCH', '/api/admin/workspaces/:id', async (req, res, p) => {
  await superAdmin(req);
  const b = await readBody(req);
  const w = await one('SELECT * FROM workspaces WHERE id=$1', [p.id]);
  if (!w) throw new HttpError(404, 'cliente não encontrado');
  const plans = await getPlans();
  if (b.plan !== undefined && ![...plans.map((x) => x.id), 'trial', 'interno'].includes(b.plan)) throw new HttpError(400, 'plano inválido');
  if (b.plan !== undefined) await q('UPDATE workspaces SET plan=$2 WHERE id=$1', [w.id, b.plan]);
  if (b.status !== undefined) await q('UPDATE workspaces SET status=$2 WHERE id=$1', [w.id, b.status === 'blocked' ? 'blocked' : 'active']);
  if (b.name !== undefined) await q('UPDATE workspaces SET name=$2 WHERE id=$1', [w.id, String(b.name).trim() || w.name]);
  if (b.notes !== undefined) await q('UPDATE workspaces SET notes=$2 WHERE id=$1', [w.id, String(b.notes)]);
  if (Number(b.extend_days)) {
    const col = (b.plan ?? w.plan) === 'trial' ? 'trial_ends_at' : 'paid_until';
    await q(`UPDATE workspaces SET ${col} = GREATEST(COALESCE(${col}, now()), now()) + ($2 || ' days')::interval WHERE id=$1`, [w.id, String(Number(b.extend_days))]);
  }
  if (b.end_now) await q('UPDATE workspaces SET paid_until = LEAST(paid_until, now()), trial_ends_at = LEAST(trial_ends_at, now()) WHERE id=$1', [w.id]);
  await withWs(w.id, () => logEvent('info', 'admin', `assinatura ajustada pelo administrador: ${JSON.stringify(b)}`));
  const nw = await one('SELECT * FROM workspaces WHERE id=$1', [w.id]);
  send(res, 200, { ...nw, mcp_token: undefined, access: accessOf(nw) });
}, { open: true });
// Entrar no espaço de um cliente (suporte) e voltar ao seu
r.on('POST', '/api/admin/workspaces/:id/enter', async (req, res, p) => {
  const c = await superAdmin(req);
  const w = await one('SELECT id FROM workspaces WHERE id=$1', [p.id]);
  if (!w) throw new HttpError(404, 'cliente não encontrado');
  await startSession(res, c.user.id, w.id);
  send(res, 200, { ok: true });
}, { open: true });
r.on('POST', '/api/admin/users/:id/password', async (req, res, p) => {
  await superAdmin(req);
  const pw = randomId(9);
  const r2 = await q('UPDATE users SET pass_hash=$2, session_gen=session_gen+1 WHERE id=$1', [p.id, hashPassword(pw)]);
  if (!r2.rowCount) throw new HttpError(404, 'usuário não encontrado');
  send(res, 200, { password: pw });
}, { open: true });
r.on('POST', '/api/admin/users/:id/reset-link', async (req, res, p) => {
  await superAdmin(req);
  const u = await one('SELECT id, email, pass_hash FROM users WHERE id=$1', [p.id]);
  if (!u) throw new HttpError(404, 'usuário não encontrado');
  send(res, 200, { link: resetLink(u), minutes: RESET_MIN });
}, { open: true });
r.on('PUT', '/api/admin/plans', async (req, res) => { await superAdmin(req); send(res, 200, await savePlans((await readBody(req)).plans)); }, { open: true });
// Prévia dos e-mails automáticos (só admin): /api/admin/emails/<tipo>
r.on('GET', '/api/admin/emails/:kind', async (req, res, p) => {
  await superAdmin(req);
  const f = TEXTOS[p.kind];
  if (!f) throw new HttpError(404, `tipos: ${Object.keys(TEXTOS).join(', ')}`);
  const t = f({ nome: 'Ana', empresa: 'Loja Exemplo', plano: 'Pro', ate: '23/12/2026', dias: 2, email: 'voce@exemplo.com', link: `${config.publicUrl}/app`, minutos: 60,
    id: 1, lote: 'Kit Skincare 16/12', campanhas: 12, erros: 0, contas: 12, anuncios: 288, modo: 'act', resumo: 'pausou 3 conjuntos',
    tabela: '<p style="color:#8A8A93">(a tabela real aparece aqui)</p>', conexao: 'Business Center principal', desde: '15/12/2026', erro: 'access token invalid',
    periodo: '08/12 a 14/12', gasto: 'R$ 4.812,30', receita: 'R$ 9.130,00', cards: '' });
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(render(t).html);
}, { open: true });
r.on('GET', '/api/admin/billing', async (req, res) => {
  await superAdmin(req);
  const b = await billingConfig();
  await refreshPending(null, 20).catch(() => 0);
  send(res, 200, {
    hubpay: await hubpayStatus(),
    charges: await all(`SELECT c.id, c.created_at, c.paid_at, c.status, c.plan, c.period, c.amount, c.hubpay_id, c.error, w.name AS workspace
      FROM billing_charges c JOIN workspaces w ON w.id=c.workspace_id ORDER BY c.id DESC LIMIT 100`),
    webhook_url: `${config.publicUrl}/webhooks/hubpay/${b.webhook_secret}`,
    events: await all(`SELECT e.id, e.received_at, e.email, e.status, e.amount, e.plan, e.days, e.applied, e.note, e.workspace_id, w.name AS workspace
      FROM billing_events e LEFT JOIN workspaces w ON w.id=e.workspace_id ORDER BY e.id DESC LIMIT 200`),
  });
}, { open: true });
r.on('PUT', '/api/admin/hubpay', async (req, res) => { await superAdmin(req); send(res, 200, await saveHubpayKey((await readBody(req)).api_key)); }, { open: true });
r.on('POST', '/api/admin/hubpay/test', async (req, res) => { await superAdmin(req); send(res, 200, await testHubpay()); }, { open: true });
r.on('GET', '/api/admin/billing/:id', async (req, res, p) => { await superAdmin(req); send(res, 200, await one('SELECT * FROM billing_events WHERE id=$1', [p.id])); }, { open: true });

/* ---------------- Site público ---------------- */
r.on('GET', '/', async (req, res) => { await ensureMigrated(); send(res, 200, landingPage(await getPlans())); }, { public: true });
r.on('GET', '/empresa', (req, res) => send(res, 200, companyPage()), { public: true });
r.on('GET', '/console', (req, res) => redirect(res, '/home'), { public: true });
r.on('GET', '/home', (req, res) => send(res, 200, homePage()), { public: true });
r.on('GET', '/privacy', (req, res) => send(res, 200, privacyPage()), { public: true });
r.on('GET', '/terms', (req, res) => send(res, 200, termsPage()), { public: true });
r.on('GET', '/precos', (req, res) => redirect(res, '/#planos'), { public: true });
r.on('GET', '/extensao/privacidade', (req, res) => send(res, 200, extensionPrivacyPage()), { public: true });
r.on('GET', '/app', (req, res) => serveFile(res, ROOT, 'app/index.html'), { public: true });
r.on('GET', '/app/:file', (req, res, p) => serveFile(res, ROOT, `app/${p.file}`), { public: true });
r.on('GET', '/catalogo/:file', (req, res, p) => serveFile(res, ROOT, `catalogo/${p.file}`), { public: true });
r.on('GET', '/favicon.ico', (req, res) => serveFile(res, ROOT, 'app/favicon.svg'), { public: true });
// /health?db=1 também testa o banco (sem expor detalhes do erro; ele vai para o log)
r.on('GET', '/health', async (req, res) => {
  if (!new URL(req.url, 'http://x').searchParams.get('db')) return send(res, 200, { ok: true });
  try { await one('SELECT 1 AS ok FROM settings LIMIT 1'); send(res, 200, { ok: true, db: 'ok' }); }
  catch (e) { console.error('health db', e.message); send(res, 503, { ok: false, db: 'erro' }); }
}, { public: true });

/* ---------------- Autorização do TikTok ---------------- */
r.on('GET', '/tiktok/connect', (req, res) => {
  if (!tiktokReady()) throw new HttpError(400, 'Configure TIKTOK_APP_ID e TIKTOK_APP_SECRET (o app precisa estar aprovado).');
  const state = randomId();
  setCookie(res, 'tt_state', state, { maxAge: 600, secure: secure() });
  redirect(res, authUrl(state));
});
r.on('GET', '/tiktok/business/callback', async (req, res) => {
  const url = new URL(req.url, config.publicUrl);
  const code = url.searchParams.get('auth_code') || url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const expected = parseCookies(req).tt_state;
  setCookie(res, 'tt_state', '', { maxAge: 0, secure: secure() });
  if (!code) return send(res, 200, callbackPage('Esta é a rota de retorno da autorização do TikTok. Volte ao painel e clique em "Conectar TikTok".'));
  const ctx = await loadCtx(req);
  if (!ctx) return send(res, 401, callbackPage('Entre no painel antes de autorizar.'));
  if (!state || !expected || !safeEqual(state, expected)) return send(res, 400, callbackPage('A autorização expirou ou não confere (state). Tente de novo pelo painel.'));
  try {
    const id = await withWs(ctx.workspace.id, () => exchangeCode(code));
    redirect(res, `/app#conexoes?nova=${id}`);
  } catch (e) {
    await withWs(ctx.workspace.id, () => logEvent('error', 'conexoes', `callback: ${e.message}`));
    send(res, 500, callbackPage(`Não foi possível concluir: ${e.message}`));
  }
}, { public: true });
const callbackPage = (msg) => `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/app/site.css"><main class="doc"><h1>TikTok</h1><p>${msg.replace(/</g, '&lt;')}</p><p><a class="btn" href="/app#conexoes">Ir ao painel</a></p></main>`;

/* ---------------- Situação geral ---------------- */
r.on('GET', '/api/status', async (req, res) => {
  const counts = await one(`SELECT (SELECT count(*) FROM connections WHERE workspace_id=$1 AND NOT revoked)::int AS connections, (SELECT count(*) FROM accounts WHERE workspace_id=$1)::int AS accounts,
    (SELECT count(*) FROM videos WHERE workspace_id=$1)::int AS videos, (SELECT count(*) FROM templates WHERE workspace_id=$1)::int AS templates,
    (SELECT count(*) FROM batch_items i JOIN batches b ON b.id=i.batch_id WHERE b.workspace_id=$1 AND i.state IN ('pending','working'))::int AS queue`, [ws()]);
  send(res, 200, {
    tiktok: tiktokReady(), simulator: !config.tiktok.apiBase.includes('business-api.tiktok.com'), apiBase: config.tiktok.apiBase,
    cdn: !!config.cdn.password && ws() === 1, telegram: !!config.telegram.token, publicUrl: config.publicUrl, qps: config.tiktok.qps,
    callback: `${config.publicUrl}/tiktok/business/callback`, today: dayIn('America/Sao_Paulo'), kinds: KINDS, defaultUtm: DEFAULT_UTM, ...counts,
  });
});

/* ---------------- Painel ---------------- */
// Painel: gasto e vendas por BC, conta, campanha ou conjunto, com filtro opcional de BC e de conta.
// Com filtro, só entram vendas atribuídas a campanhas dessas contas (as sem atribuição ficam de fora).
r.on('GET', '/api/overview', async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const today = dayIn('America/Sao_Paulo');
  const from = u.searchParams.get('from') || today, to = u.searchParams.get('to') || from;
  const level = ['bc', 'account', 'campaign', 'adgroup'].includes(u.searchParams.get('level')) ? u.searchParams.get('level') : 'campaign';
  const bc = u.searchParams.get('bc') || null, acc = u.searchParams.get('acc') || null;
  let adv = null;
  if (bc || acc) {
    adv = (await all(`SELECT advertiser_id FROM accounts WHERE workspace_id=$1 AND ($2::text IS NULL OR COALESCE(bc_id,'')=$2) AND ($3::text IS NULL OR advertiser_id=$3)`,
      [ws(), bc === 'manual' ? '' : bc, acc])).map((x) => x.advertiser_id);
  }
  const key = { bc: "COALESCE(a.bc_id,'')", account: 'sd.advertiser_id', campaign: 'sd.campaign_id', adgroup: 'sd.adgroup_id' }[level];
  const nameOf = { bc: "COALESCE(max(b.name), '')", account: 'max(a.name)', campaign: 'max(sd.campaign_name)', adgroup: 'max(sd.adgroup_name)' }[level];
  const saleKey = { bc: "COALESCE(m.bc_id,'')", account: 'm.advertiser_id', campaign: 's.campaign_id', adgroup: 's.adgroup_id' }[level];
  const P = [from, to, ws(), adv];
  const rows = await all(`
    WITH sp AS (
      SELECT ${key} AS id, ${nameOf} AS name,
             max(a.name) AS account, max(a.currency) AS currency, sum(sd.spend) AS spend, sum(sd.impressions) AS impressions, sum(sd.clicks) AS clicks,
             max(sd.read_at) AS read_at, bool_or(g.status = 'ENABLE') AS active, bool_or(g.paused_by_rule) AS paused_by_rule,
             count(DISTINCT sd.advertiser_id)::int AS accounts, max(sd.advertiser_id) AS advertiser_id, max(sd.campaign_id) AS campaign_id
      FROM spend_daily sd LEFT JOIN accounts a ON a.advertiser_id = sd.advertiser_id LEFT JOIN adgroups g ON g.adgroup_id = sd.adgroup_id
        LEFT JOIN bcs b ON b.bc_id = a.bc_id
      WHERE sd.workspace_id = $3 AND sd.day BETWEEN $1 AND $2 AND ($4::text[] IS NULL OR sd.advertiser_id = ANY($4)) GROUP BY 1),
    camp AS (SELECT DISTINCT sd.campaign_id, sd.advertiser_id, a.bc_id FROM spend_daily sd LEFT JOIN accounts a ON a.advertiser_id = sd.advertiser_id
      WHERE sd.workspace_id = $3 AND sd.campaign_id IS NOT NULL),
    sl AS (
      SELECT ${saleKey} AS id, count(*) FILTER (WHERE s.status='approved') AS sales, COALESCE(sum(s.amount) FILTER (WHERE s.status='approved'), 0) AS revenue,
             count(*) FILTER (WHERE s.status='refunded') AS refunds
      FROM sales s LEFT JOIN camp m ON m.campaign_id = s.campaign_id
      WHERE s.workspace_id = $3 AND (s.sold_at AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN $1 AND $2 AND m.advertiser_id IS NOT NULL
        AND ($4::text[] IS NULL OR m.advertiser_id = ANY($4)) AND ${saleKey} IS NOT NULL GROUP BY 1)
    SELECT COALESCE(sp.id, sl.id) AS id, sp.name, sp.account, sp.currency, COALESCE(sp.spend,0) AS spend, COALESCE(sp.impressions,0) AS impressions,
           COALESCE(sp.clicks,0) AS clicks, sp.read_at, sp.active, sp.paused_by_rule, COALESCE(sp.accounts,0) AS accounts, sp.advertiser_id, sp.campaign_id,
           COALESCE(sl.sales,0)::int AS sales, COALESCE(sl.revenue,0) AS revenue, COALESCE(sl.refunds,0)::int AS refunds
    FROM sp FULL JOIN sl ON sl.id = sp.id ORDER BY COALESCE(sp.spend,0) DESC LIMIT 500`, P);
  if (level === 'bc') for (const r0 of rows) if (r0.id === '') r0.name = 'Contas sem BC';
  // gestão na tabela: status da campanha e orçamento (o worker lê do TikTok a cada 5 min)
  if (level === 'campaign' && rows.length) {
    const cs = new Map((await all('SELECT campaign_id, status, budget, budget_mode, cbo FROM campaigns WHERE workspace_id=$1 AND campaign_id = ANY($2)', [ws(), rows.map((x) => x.id)])).map((c) => [c.campaign_id, c]));
    for (const r0 of rows) { const c = cs.get(r0.id); if (!c) continue; if (c.status) r0.active = c.status === 'ENABLE'; r0.budget = c.cbo === false ? null : c.budget; r0.budget_mode = c.budget_mode; r0.budget_on = c.cbo === false ? 'adgroup' : 'campaign'; }
  }
  if (level === 'adgroup' && rows.length) {
    const gs = new Map((await all('SELECT g.adgroup_id, g.budget, g.budget_mode, c.cbo FROM adgroups g LEFT JOIN campaigns c ON c.campaign_id = g.campaign_id AND c.workspace_id = g.workspace_id WHERE g.workspace_id=$1 AND g.adgroup_id = ANY($2)', [ws(), rows.map((x) => x.id)])).map((g) => [g.adgroup_id, g]));
    for (const r0 of rows) { const g = gs.get(r0.id); if (!g) continue; r0.budget = g.cbo === true ? null : g.budget; r0.budget_mode = g.budget_mode; r0.budget_on = g.cbo === true ? 'campaign' : 'adgroup'; }
  }
  // vendas do período: todas (sem filtro) ou só as atribuídas às contas do filtro
  const saleScope = `s.workspace_id=$3 AND (s.sold_at AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN $1 AND $2
    AND ($4::text[] IS NULL OR s.campaign_id IN (SELECT campaign_id FROM spend_daily WHERE workspace_id=$3 AND advertiser_id = ANY($4)))`;
  const totals = await one(`SELECT
      (SELECT COALESCE(sum(spend),0) FROM spend_daily WHERE workspace_id=$3 AND day BETWEEN $1 AND $2 AND ($4::text[] IS NULL OR advertiser_id = ANY($4))) AS spend,
      (SELECT count(*) FROM sales s WHERE ${saleScope} AND s.status='approved')::int AS sales,
      (SELECT COALESCE(sum(amount),0) FROM sales s WHERE ${saleScope} AND s.status='approved') AS revenue,
      (SELECT count(*) FROM sales s WHERE ${saleScope} AND s.status='approved' AND s.adgroup_id IS NULL)::int AS unattributed,
      (SELECT max(read_at) FROM spend_daily WHERE workspace_id=$3) AS last_read`, P);
  const series = await all(`SELECT d::date AS day,
      (SELECT COALESCE(sum(spend),0) FROM spend_daily WHERE workspace_id=$3 AND day = d::date AND ($4::text[] IS NULL OR advertiser_id = ANY($4))) AS spend,
      (SELECT COALESCE(sum(amount),0) FROM sales s WHERE s.workspace_id=$3 AND s.status='approved' AND (s.sold_at AT TIME ZONE 'America/Sao_Paulo')::date = d::date
        AND ($4::text[] IS NULL OR s.campaign_id IN (SELECT campaign_id FROM spend_daily WHERE workspace_id=$3 AND advertiser_id = ANY($4)))) AS revenue
    FROM generate_series($1::date - 13, $2::date, interval '1 day') d ORDER BY 1`, [to, to, ws(), adv]);
  send(res, 200, { from, to, level, bc, acc, rows, totals, series });
});

/* ---------------- Conexões e contas ---------------- */
r.on('GET', '/api/connections', async (req, res) => send(res, 200, {
  connections: await all('SELECT id, label, created_at, revoked, last_ok_at, last_error FROM connections WHERE workspace_id=$1 ORDER BY id', [ws()]),
  bcs: await all('SELECT bc_id, name, connection_id, removed FROM bcs WHERE workspace_id=$1 ORDER BY name', [ws()]),
  accounts: await all('SELECT * FROM accounts WHERE workspace_id=$1 ORDER BY name', [ws()]),
}));
r.on('POST', '/api/connections/:id/sync', async (req, res, p) => { await syncConnection(Number(p.id), { force: true }); send(res, 200, { ok: true }); });
r.on('POST', '/api/connections/:id/revoke', async (req, res, p) => {
  const r2 = await q(`UPDATE connections SET revoked = true, token_enc = '' WHERE workspace_id=$2 AND id = $1`, [p.id, ws()]);
  if (!r2.rowCount) throw new HttpError(404, 'conexão não encontrada');
  await logEvent('info', 'conexoes', `conexão #${p.id} removida (token apagado)`);
  send(res, 200, { ok: true });
});
r.on('PATCH', '/api/accounts/:id', async (req, res, p) => {
  const b = await readBody(req);
  const acc = await one('SELECT enabled FROM accounts WHERE workspace_id=$1 AND advertiser_id=$2', [ws(), p.id]);
  if (!acc) throw new HttpError(404, 'conta não encontrada');
  if (b.enabled && !acc.enabled) await checkLimit('accounts');
  await q('UPDATE accounts SET enabled = $2 WHERE workspace_id=$3 AND advertiser_id = $1', [p.id, !!b.enabled, ws()]);
  send(res, 200, { ok: true });
});

// Conta manual: só para montar a planilha de campanhas antes da API (não sobe nada pelo console)
r.on('POST', '/api/accounts', async (req, res) => {
  const b = await readBody(req);
  const id = String(b.advertiser_id || '').replace(/\D/g, '');
  if (!id) throw new HttpError(400, 'informe o ID da conta de anúncio (números)');
  const ex = await one('SELECT connection_id, workspace_id FROM accounts WHERE advertiser_id=$1', [id]);
  if (ex && ex.workspace_id !== ws()) throw new HttpError(400, 'essa conta já está ligada a outro cliente do console');
  if (ex?.connection_id) throw new HttpError(400, 'essa conta já está conectada pelo TikTok');
  if (!ex) await checkLimit('accounts');
  send(res, 200, await one(`INSERT INTO accounts(advertiser_id, name, currency, timezone, status, workspace_id) VALUES ($1,$2,$3,$4,'MANUAL',$5)
    ON CONFLICT (advertiser_id) DO UPDATE SET name=$2, currency=$3, timezone=$4 WHERE accounts.workspace_id=$5 RETURNING *`,
  [id, String(b.name || id).trim(), String(b.currency || 'BRL').toUpperCase(), b.timezone || 'America/Sao_Paulo', ws()]));
});
r.on('DELETE', '/api/accounts/:id', async (req, res, p) => {
  const r2 = await q('DELETE FROM accounts WHERE workspace_id=$2 AND advertiser_id=$1 AND connection_id IS NULL', [p.id, ws()]);
  if (!r2.rowCount) throw new HttpError(400, 'só contas manuais podem ser removidas (as conectadas vêm do TikTok)');
  send(res, 200, { ok: true });
});

/* ---------------- Criativos ---------------- */
r.on('GET', '/api/videos', async (req, res) => send(res, 200, await listVideos()));
r.on('POST', '/api/videos/import-cdn', async (req, res) => {
  if (ws() !== 1) throw new HttpError(403, 'o CDN de vídeos é só da Digital Mastery Hub: adicione seus vídeos por link');
  send(res, 200, await importFromCdn());
});
r.on('POST', '/api/videos', async (req, res) => {
  const b = await readBody(req);
  const urls = String(b.urls || b.url || '').split(/\s+/).filter(Boolean);
  const out = [];
  for (const url of urls) out.push(await addVideoUrl(url, urls.length === 1 ? b.name : undefined));
  send(res, 200, out);
});
r.on('DELETE', '/api/videos/:id', async (req, res, p) => { await q('DELETE FROM videos WHERE workspace_id=$2 AND id=$1', [p.id, ws()]); send(res, 200, { ok: true }); });

/* ---------------- Modelos ---------------- */
r.on('GET', '/api/templates', async (req, res) => send(res, 200, await all('SELECT * FROM templates WHERE workspace_id=$1 ORDER BY updated_at DESC', [ws()])));
r.on('POST', '/api/templates', async (req, res) => {
  const b = await readBody(req);
  if (!KINDS[b.kind]) throw new HttpError(400, 'tipo de modelo inválido');
  if (!b.name) throw new HttpError(400, 'dê um nome ao modelo');
  send(res, 200, await one('INSERT INTO templates(name, kind, config, workspace_id) VALUES ($1,$2,$3,$4) RETURNING *', [b.name, b.kind, JSON.stringify(b.config || {}), ws()]));
});
r.on('PUT', '/api/templates/:id', async (req, res, p) => {
  const b = await readBody(req);
  if (!KINDS[b.kind]) throw new HttpError(400, 'tipo de modelo inválido');
  send(res, 200, await one('UPDATE templates SET name=$2, kind=$3, config=$4, updated_at=now() WHERE workspace_id=$5 AND id=$1 RETURNING *', [p.id, b.name, b.kind, JSON.stringify(b.config || {}), ws()]));
});
r.on('DELETE', '/api/templates/:id', async (req, res, p) => { await q('DELETE FROM templates WHERE workspace_id=$2 AND id=$1', [p.id, ws()]); send(res, 200, { ok: true }); });

/* ---------------- Subida em massa ---------------- */
r.on('POST', '/api/batches/preview', async (req, res) => send(res, 200, await planBatch(await readBody(req))));
r.on('POST', '/api/batches', async (req, res) => send(res, 200, await createBatch(await readBody(req))));
r.on('GET', '/api/batches', async (req, res) => send(res, 200, await all(`
  SELECT b.id, b.name, b.kind, b.status, b.created_at, b.activated_at, t.name AS template,
    count(i.*)::int AS total, count(*) FILTER (WHERE i.state='done')::int AS done, count(*) FILTER (WHERE i.state='error')::int AS errors,
    count(*) FILTER (WHERE i.state IN ('pending','working'))::int AS open,
    COALESCE(sum((i.review->>'pending')::int), 0)::int AS in_review
  FROM batches b LEFT JOIN templates t ON t.id=b.template_id LEFT JOIN batch_items i ON i.batch_id=b.id
  WHERE b.workspace_id=$1 GROUP BY b.id, t.name ORDER BY b.id DESC LIMIT 100`, [ws()])));
r.on('GET', '/api/batches/:id', async (req, res, p) => {
  const batch = await one('SELECT * FROM batches WHERE workspace_id=$2 AND id=$1', [p.id, ws()]);
  if (!batch) throw new HttpError(404, 'lote não encontrado');
  send(res, 200, { batch, items: await all(`SELECT i.*, a.name AS account, a.bc_id, b.name AS bc_name FROM batch_items i LEFT JOIN accounts a ON a.advertiser_id=i.advertiser_id LEFT JOIN bcs b ON b.bc_id=a.bc_id WHERE batch_id=$1 ORDER BY seq`, [p.id]) });
});
r.on('POST', '/api/batches/:id/activate', async (req, res, p) => send(res, 200, await activateBatch(Number(p.id), await readBody(req))));
r.on('POST', '/api/batches/:id/retry', async (req, res, p) => { await retryErrors(Number(p.id)); send(res, 200, { ok: true }); });
r.on('POST', '/api/batches/:id/cancel', async (req, res, p) => { await cancelBatch(Number(p.id)); send(res, 200, { ok: true }); });

/* ---------------- Catálogos ---------------- */
const csvFile = (res, name, csv) => send(res, 200, csv, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name.replace(/[^\w.-]+/g, '_')}"` });
const qs = (req) => new URL(req.url, 'http://x').searchParams;
r.on('GET', '/api/catalogs', async (req, res) => {
  const bc = qs(req).get('bc_id');
  if (bc && qs(req).get('sync')) await syncCatalogs(bc);
  send(res, 200, { catalogs: await listCatalogs(bc), sets: await all('SELECT s.* FROM product_sets s JOIN catalogs c ON c.catalog_id=s.catalog_id WHERE c.workspace_id=$1 ORDER BY s.name', [ws()]) });
});
r.on('GET', '/api/catalogs/fields', async (req, res) => send(res, 200, FIELDS));
r.on('GET', '/api/catalogs/google-categories', async (req, res) => send(res, 200, GOOGLE_CATEGORIES));
r.on('GET', '/api/catalogs/template.csv', async (req, res) => csvFile(res, 'modelo-catalogo-tiktok.csv', templateCsv(qs(req).get('currency') || 'BRL')));
r.on('POST', '/api/catalogs', async (req, res) => send(res, 200, { catalog_id: await createCatalog(await readBody(req)) }));
r.on('GET', '/api/catalogs/:id', async (req, res, p) => send(res, 200, { ...(await getCatalog(p.id)), sets: await all('SELECT * FROM product_sets WHERE catalog_id=$1 ORDER BY name', [p.id]) }));
r.on('PATCH', '/api/catalogs/:id', async (req, res, p) => send(res, 200, await updateCatalog(p.id, await readBody(req))));
r.on('DELETE', '/api/catalogs/:id', async (req, res, p) => send(res, 200, await deleteCatalog(p.id)));
r.on('POST', '/api/catalogs/:id/feed-token', async (req, res, p) => send(res, 200, await rotateFeedToken(p.id)));
r.on('GET', '/api/catalogs/:id/products', async (req, res, p) => {
  const u = qs(req);
  send(res, 200, await listProducts(p.id, { status: u.get('status'), review: u.get('review'), search: u.get('q'), limit: u.get('limit'), offset: u.get('offset') }));
});
// Importa: { csv | text (CSV, TSV, XML) | products[] | url, mode: upsert|replace, send: true envia ao TikTok se o catálogo estiver ligado }
// Mídia do cliente: o navegador envia direto ao armazenamento do console (sem o limite de 4,5 MB da função)
r.on('POST', '/api/media/upload', async (req, res) => send(res, 200, await uploadToken(await readBody(req))));
r.on('POST', '/api/uploads/video', async (req, res) => send(res, 200, await uploadToken({ ...(await readBody(req)), kind: 'video' }))); // compatível
r.on('POST', '/api/media', async (req, res) => {
  const m = await registerMedia(await readBody(req));
  if (m.kind === 'video') await addVideoUrl(m.url, m.name).catch(() => {}); // também vira criativo para campanhas
  send(res, 200, m);
});
r.on('GET', '/api/media', async (req, res) => {
  const u = new URL(req.url, 'http://x');
  send(res, 200, await listMedia({ kind: ['image', 'video'].includes(u.searchParams.get('kind')) ? u.searchParams.get('kind') : null, q: u.searchParams.get('q') || '' }));
});
r.on('DELETE', '/api/media/:id', async (req, res, p) => send(res, 200, await deleteMedia(Number(p.id) || 0)));
r.on('POST', '/api/catalogs/:id/products', async (req, res, p) => {
  const b = await readBody(req, 20 * 1024 * 1024);
  const report = b.url ? await importFromUrl(p.id, b) : await importProducts(p.id, b);
  const cat = await getCatalog(p.id);
  if (b.send && cat.bc_id && report.valid) report.push = await pushCatalog(p.id);
  send(res, 200, report);
});
r.on('PUT', '/api/catalogs/:id/products/:sku', async (req, res, p) => send(res, 200, await upsertProduct(p.id, p.sku, await readBody(req))));
r.on('DELETE', '/api/catalogs/:id/products/:sku', async (req, res, p) => send(res, 200, await deleteProducts(p.id, { sku_ids: [p.sku] })));
r.on('POST', '/api/catalogs/:id/products/delete', async (req, res, p) => send(res, 200, await deleteProducts(p.id, await readBody(req))));
r.on('GET', '/api/catalogs/:id/export.csv', async (req, res, p) => {
  const { catalog, csv } = await exportCsv(p.id, { includeInvalid: !!qs(req).get('all') });
  csvFile(res, `catalogo-${catalog.name}.csv`, csv);
});
r.on('POST', '/api/catalogs/:id/push', async (req, res, p) => send(res, 200, await pushCatalog(p.id, await readBody(req))));
r.on('POST', '/api/catalogs/:id/review', async (req, res, p) => send(res, 200, await syncProductReview(p.id)));
r.on('POST', '/api/catalogs/:id/feed', async (req, res, p) => send(res, 200, await createFeed(p.id, await readBody(req))));
r.on('POST', '/api/catalogs/:id/sets', async (req, res, p) => send(res, 200, { product_set_id: await createProductSet(p.id, await readBody(req)) }));
// Link público do feed (o TikTok baixa daqui). Só produtos válidos.
r.on('GET', '/feeds/:file', async (req, res, p) => {
  const token = p.file.replace(/\.(csv|txt)$/i, '');
  const cat = token.length >= 16 ? await catalogByFeedToken(token) : null;
  if (!cat) throw new HttpError(404, 'feed não encontrado');
  const access = accessOf(await one('SELECT * FROM workspaces WHERE id=$1', [cat.workspace_id]));
  if (!access.ok) throw new HttpError(402, 'feed pausado: a assinatura deste console não está ativa');
  const rows = await all('SELECT data FROM catalog_products WHERE catalog_id=$1 AND valid ORDER BY sku_id', [cat.catalog_id]);
  send(res, 200, productsCsv(rows.map((x) => withCatalogDefaults(x.data, cat)), cat.currency || 'BRL'), { 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'public, max-age=300', 'X-Robots-Tag': 'noindex' });
}, { public: true });

/* ---------------- Gestão (ligar/pausar) e planilha de campanhas ---------------- */
r.on('POST', '/api/status-update', async (req, res) => send(res, 200, await setStatus(await readBody(req))));
r.on('POST', '/api/budget-update', async (req, res) => send(res, 200, await setBudget(await readBody(req))));
r.on('GET', '/api/adgroups', async (req, res) => {
  const u = qs(req), args = [dayIn('America/Sao_Paulo'), ws()], where = ['g.workspace_id=$2'];
  if (u.get('advertiser_id')) { args.push(u.get('advertiser_id')); where.push(`g.advertiser_id=$${args.length}`); }
  if (u.get('campaign_id')) { args.push(u.get('campaign_id')); where.push(`g.campaign_id=$${args.length}`); }
  send(res, 200, await all(`SELECT g.*, a.name AS account, COALESCE(sd.spend,0) AS spend_today FROM adgroups g LEFT JOIN accounts a ON a.advertiser_id=g.advertiser_id
    LEFT JOIN spend_daily sd ON sd.adgroup_id=g.adgroup_id AND sd.day=$1 WHERE ${where.join(' AND ')} ORDER BY a.name, g.name LIMIT 1000`, args));
});
r.on('POST', '/api/batches/plan.csv', async (req, res) => { const r2 = await planCsvFromInput(await readBody(req)); csvFile(res, 'plano-campanhas.csv', r2.csv); });
r.on('GET', '/api/batches/:id/plan.csv', async (req, res, p) => { const r2 = await planCsvFromBatch(Number(p.id)); csvFile(res, `lote-${p.id}-${r2.name}.csv`, r2.csv); });

/* ---------------- MCP (Claude) ---------------- */
// URL para o conector do Claude: /mcp/<MCP_TOKEN>. Também aceita /mcp com Authorization: Bearer <MCP_TOKEN>.
r.on('*', '/mcp/:token', (req, res, p) => mcpHandler(req, res, p.token, handler), { public: true });
// Chave do MCP do cliente (Ajustes)
r.on('GET', '/api/mcp', async (req, res) => {
  const w = await one('SELECT mcp_token FROM workspaces WHERE id=$1', [ws()]);
  const token = w.mcp_token || (ws() === 1 ? config.mcpToken : '');
  send(res, 200, { enabled: await hasFeature('mcp'), url: token ? `${config.publicUrl}/mcp/${token}` : null });
});
r.on('POST', '/api/mcp/rotate', async (req, res) => {
  if (!(await hasFeature('mcp'))) throw new HttpError(403, 'o conector do Claude (MCP) faz parte dos planos Pro e Escala');
  const token = randomId(24);
  await q('UPDATE workspaces SET mcp_token=$2 WHERE id=$1', [ws(), token]);
  send(res, 200, { url: `${config.publicUrl}/mcp/${token}` });
});
r.on('*', '/mcp', (req, res) => mcpHandler(req, res, (req.headers.authorization || '').replace(/^Bearer\s+/i, ''), handler), { public: true });

/* ---------------- Vendas ---------------- */
r.on('GET', '/api/sales', async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const f = u.searchParams.get('filter');
  const where = `WHERE workspace_id=$1${f === 'unattributed' ? ` AND adgroup_id IS NULL AND status='approved'` : f === 'refunded' ? ` AND status='refunded'` : ''}`;
  send(res, 200, await all(`SELECT id, gateway, status, amount, currency, campaign_id, adgroup_id, ad_id, utm, sold_at, received_at, event_sent FROM sales ${where} ORDER BY sold_at DESC LIMIT 300`, [ws()]));
});
r.on('GET', '/api/gateways', async (req, res) => {
  const g = await getSetting('gateways', { list: [] });
  send(res, 200, g.list.map((x) => ({ ...x, url: `${config.publicUrl}/webhooks/sales/${x.key}?s=${x.secret}` })));
});
r.on('POST', '/api/gateways', async (req, res) => {
  const b = await readBody(req);
  const key = String(b.key || b.name || '').toLowerCase().replace(/[^a-z0-9-]/g, '');
  if (!key) throw new HttpError(400, 'nome do gateway inválido');
  const g = await getSetting('gateways', { list: [] });
  const prev = g.list.find((x) => x.key === key);
  const item = { key, name: b.name || key, cents: !!b.cents, currency: b.currency || 'BRL', secret: prev?.secret || randomId(18) };
  g.list = [...g.list.filter((x) => x.key !== key), item];
  await setSetting('gateways', g);
  send(res, 200, { ...item, url: `${config.publicUrl}/webhooks/sales/${key}?s=${item.secret}` });
});
r.on('DELETE', '/api/gateways/:key', async (req, res, p) => {
  const g = await getSetting('gateways', { list: [] });
  g.list = g.list.filter((x) => x.key !== p.key);
  await setSetting('gateways', g);
  send(res, 200, { ok: true });
});
r.on('POST', '/webhooks/sales/:key', async (req, res, p) => {
  // o segredo do link diz de qual cliente é o gateway
  const given = new URL(req.url, 'http://x').searchParams.get('s') || req.headers['x-webhook-secret'] || '';
  const rows = await all(`SELECT workspace_id, value FROM settings WHERE key='gateways'`);
  let g = null, wsId = null, known = false;
  for (const row of rows) for (const x of row.value?.list || []) {
    if (x.key !== p.key) continue;
    known = true;
    if (given && x.secret && safeEqual(given, x.secret)) { g = x; wsId = row.workspace_id; }
  }
  if (!known) throw new HttpError(404, 'gateway não cadastrado');
  if (!g) throw new HttpError(401, 'segredo inválido');
  const body = await readBody(req);
  await withWs(wsId, async () => {
    try {
      const s = await recordSale(g.key, body, g);
      send(res, 200, { ok: true, id: s.id, status: s.status, attributed: !!s.adgroup_id, duplicate: s.duplicate });
    } catch (e) {
      await logEvent('warn', 'webhook', `${g.key}: ${e.message}`);
      throw new HttpError(400, e.message);
    }
  });
}, { public: true });

/* ---------------- Regras ---------------- */
r.on('GET', '/api/rules', async (req, res) => {
  const { settings, decisions } = await evaluate();
  send(res, 200, { settings, decisions, actions: await all('SELECT ra.*, g.name AS adgroup_name, a.name AS account FROM rule_actions ra LEFT JOIN adgroups g ON g.adgroup_id = ra.adgroup_id LEFT JOIN accounts a ON a.advertiser_id = g.advertiser_id WHERE ra.workspace_id=$1 ORDER BY ra.at DESC LIMIT 200', [ws()]), feature: await hasFeature('rules') });
});
r.on('PUT', '/api/rules', async (req, res) => {
  const b = await readBody(req);
  const cur = await getSetting('rules', RULE_DEFAULTS);
  const next = { ...cur };
  for (const k of Object.keys(RULE_DEFAULTS)) if (k in b) next[k] = typeof RULE_DEFAULTS[k] === 'number' ? Number(b[k]) : b[k];
  if (!['notify', 'act'].includes(next.mode)) next.mode = 'notify';
  if ((next.pause_enabled || next.resume_enabled) && !(await hasFeature('rules'))) throw new HttpError(403, 'a regra automática faz parte dos planos Pro e Escala');
  await setSetting('rules', next);
  await logEvent('info', 'regra', `ajustes da regra alterados: pausar ${next.pause_enabled ? 'ligado' : 'desligado'}, religar ${next.resume_enabled ? 'ligado' : 'desligado'}, modo ${next.mode}`);
  send(res, 200, next);
});

/* ---------------- Ajustes ---------------- */
r.on('GET', '/api/settings', async (req, res) => {
  const ev = await getSetting('events', { enabled: false });
  send(res, 200, {
    telegram: await getSetting('telegram', { enabled: true, chat_id: ws() === 1 ? config.telegram.chatId : '' }),
    events: { enabled: !!ev.enabled, pixel_code: ev.pixel_code || '', test_event_code: ev.test_event_code || '', has_token: !!ev.token_enc },
    emails: { on: mailReady(), prefs: await emailPrefs(ws()), labels: AVISOS },
  });
});
r.on('PUT', '/api/settings', async (req, res) => {
  const b = await readBody(req);
  if (b.emails) await setSetting('emails', Object.fromEntries(Object.keys(AVISOS).map((k) => [k, b.emails[k] !== false])));
  if (b.telegram) await setSetting('telegram', { enabled: b.telegram.enabled !== false, chat_id: String(b.telegram.chat_id || '') });
  if (b.events) {
    const cur = await getSetting('events', {});
    await setSetting('events', {
      enabled: !!b.events.enabled, pixel_code: String(b.events.pixel_code || ''), test_event_code: String(b.events.test_event_code || ''),
      token_enc: b.events.token ? encrypt(b.events.token) : cur.token_enc || null,
    });
  }
  send(res, 200, { ok: true });
});
r.on('POST', '/api/telegram/test', async (req, res) => send(res, 200, { ok: await notify('✅ Teste do Kardume: alertas funcionando.') }));
r.on('GET', '/api/events', async (req, res) => send(res, 200, await all('SELECT * FROM events_log WHERE workspace_id=$1 ORDER BY id DESC LIMIT 200', [ws()])));

/* ---------------- Entrada ---------------- */
// Na Vercel o rewrite manda o caminho original em ?__p= (veja vercel.json); aqui ele é restaurado
export function restoreUrl(req) {
  const u = new URL(req.url, 'http://x');
  const p = u.searchParams.get('__p');
  if (p === null) return;
  u.searchParams.delete('__p');
  const qs = u.searchParams.toString();
  req.url = `/${p.replace(/^\/+/, '')}${qs ? `?${qs}` : ''}`;
}

const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:", "media-src 'self' blob: https:", "font-src 'self'",
  "connect-src 'self' https://vercel.com https://*.public.blob.vercel-storage.com",
  "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'", "object-src 'none'",
].join('; ');
function securityHeaders(res) {
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains');
}
// Pedido que muda dados vindo de outro site é recusado (o cookie já é SameSite=Lax; isto é a segunda tranca)
export function crossSite(req, pathname) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || !pathname.startsWith('/api/')) return false;
  const origin = req.headers.origin;
  if (origin) {
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase();
    try { return new URL(origin).host.toLowerCase() !== host; } catch { return true; }
  }
  return req.headers['sec-fetch-site'] === 'cross-site';
}
const internalError = (e) => !e.status && (e.severity || /^[0-9A-Z]{5}$/.test(String(e.code || '')) || /ECONN|ETIMEDOUT|relation |column |syntax error|password authentication/i.test(String(e.message)));

export async function handler(req, res) {
  restoreUrl(req);
  const url = new URL(req.url, 'http://x');
  securityHeaders(res);
  try {
    if (crossSite(req, url.pathname)) throw new HttpError(403, 'pedido de outro site recusado');
    const m = r.match(req.method, url.pathname);
    if (!m) throw new HttpError(404, `não encontrado: ${url.pathname}`);
    if (/^\/(api|webhooks|mcp|feeds|tiktok)\b/.test(url.pathname)) await ensureMigrated();
    if (m.opts.public) return await m.handler(req, res, m.params);
    const ctx = await loadCtx(req);
    if (!ctx) {
      if (url.pathname.startsWith('/api/')) throw new HttpError(401, 'entre no painel');
      return redirect(res, '/app');
    }
    // assinatura vencida: só Assinatura e Minha conta respondem (o admin do SaaS passa)
    if (!m.opts.open && !ctx.access.ok && !ctx.user?.is_admin) throw new HttpError(402, `Acesso pausado (${ctx.access.reason}). Escolha um plano em Assinatura para continuar.`);
    await withWs(ctx.workspace.id, () => m.handler(req, res, m.params));
  } catch (e) {
    const status = e.status || 500;
    if (status >= 500) console.error(req.method, url.pathname, e);
    if (internalError(e)) e.message = 'erro interno; tente de novo em instantes';
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/webhooks/') || url.pathname.startsWith('/mcp')) send(res, status, { error: e.message });
    else send(res, status, `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/app/site.css"><main class="doc"><h1>${status}</h1><p>${String(e.message).replace(/</g, '&lt;')}</p></main>`);
  }
}
