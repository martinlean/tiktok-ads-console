// Aplicação web: site público, autorização do TikTok, API do painel e webhook de vendas.
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { config, tiktokReady, metaReady } from './config.js';
import { q, one, all, getSetting, setSetting, logEvent } from './db.js';
import { withWs, ws } from './tenant.js';
import { ensureMigrated } from './migrate.js';
import { hashPassword, checkPassword, validEmail, normEmail, sessionValue, readSession, SESSION_DAYS } from './auth.js';
import { TRIAL_DAYS, getPlans, savePlans, accessOf, planOf, usage, billingConfig, recordBilling, applyPendingFor, checkLimit, hasFeature } from './services/plans.js';
import { sign, unsign, randomId, encrypt, decrypt, safeEqual } from './crypto.js';
import { Router, HttpError, send, redirect, readBody, parseCookies, setCookie, serveFile } from './http.js';
import { companyPage, homePage, privacyPage, termsPage, extensionPrivacyPage } from './pages.js';
import { landingPage } from './lp.js';
import { authUrl, exchangeCode, syncConnection } from './services/connections.js';
import { metaAuthUrl, metaExchangeCode, syncMeta, metaOverview, metaRevoke } from './services/meta.js';
import { META_KIND, META_CTA, META_DEFAULT_UTM } from './services/meta-bulk.js';
import { publishToMeta, ensureMetaFeed, setMetaFeedSchedule, metaCatalogPixels, bindMetaPixel, syncMetaReview } from './services/meta-catalog.js';
import { dayIn } from './util.js';
import { importFromCdn, addVideoUrl, listVideos, fillVideoMeta } from './services/creatives.js';
import { planBatch, createBatch, activateBatch, pauseBatch, retryErrors, cancelBatch, errorKind, retryItem, retryVideo, etaOf, checkAccounts } from './services/bulk.js';
import {
  syncCatalogs, createCatalog, listCatalogs, getCatalog, updateCatalog, deleteCatalog, rotateFeedToken, importProducts, importFromUrl, listProducts,
  upsertProduct, deleteProducts, exportCsv, catalogByFeedToken, pushCatalog, ensureTikTokFeed, setFeedSchedule, readStoreFeed, catalogPixels, bindPixel, createProductSet, syncProductReview,
  renameProductSet, deleteProductSet, compareSkus,
} from './services/catalog.js';
import { catalogIssues } from './services/catalog-issues.js';
import { FIELDS, templateCsv, productsCsv, productsCsvMeta, columnKey } from './services/products.js';
import { planCsvFromInput, planCsvFromBatch } from './services/sheets.js';
import { setStatus, setBudget, setBudgets } from './services/manage.js';
import { mcpHandler } from './mcp/server.js';
import { recordSale, productOf, unattributedReason, utmCheck } from './services/sales.js';
import { evaluate, RULE_DEFAULTS } from './services/rules.js';
import { notify, botInfo } from './services/telegram.js';
import { KINDS, DEFAULT_UTM, offeredKinds } from './tiktok/payloads.js';
import { GOOGLE_CATEGORIES, withCatalogDefaults } from './services/google-categories.js';
import { createCharge, getCharge, refreshPending, chargeFromWebhook, chargesOf, hubpayStatus, saveHubpayKey, testHubpay } from './services/hubpay.js';
import { uploadToken, registerMedia, listMedia, deleteMedia } from './services/media.js';
import { mailReady, sendMail, TEXTOS, render, welcome, AVISOS, emailPrefs } from './services/emails.js';
import { regions as targetingRegions, options as targetingOptions, audiences as targetingAudiences } from './services/targeting.js';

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
  // sessão por aparelho: encerrada em Ajustes › Segurança deixa de valer na hora. Cookie antigo (sem sid) vale até /api/me trocar.
  if (s.sid) {
    const ss = await one('SELECT id, revoked_at, last_seen_at < now() - interval \'2 minutes\' AS stale FROM user_sessions WHERE token=$1 AND user_id=$2', [s.sid, u.id]).catch(() => undefined);
    if (ss === null || ss?.revoked_at) return null;
    if (ss?.stale) await q('UPDATE user_sessions SET last_seen_at=now(), ip=$2 WHERE id=$1', [ss.id, shortIp(clientIp(req))]).catch(() => {});
    req.sid = ss ? s.sid : null;
  }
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
// IP resumido: só o começo (a sessão não guarda o IP inteiro)
export const shortIp = (ip) => {
  const v = String(ip || '').replace(/^::ffff:/, '');
  if (/^\d+\.\d+\.\d+\.\d+$/.test(v)) return `${v.split('.').slice(0, 3).join('.')}.x`;
  if (v.includes(':')) return `${v.split(':').filter(Boolean).slice(0, 3).join(':')}:…`;
  return v.slice(0, 40) || null;
};
// Cria a sessão deste aparelho (ou reaproveita sid, quando o admin troca de espaço) e grava o cookie
const startSession = async (res, uid, wsId, req = null, sid = null) => {
  const u = await one('SELECT session_gen, workspace_id FROM users WHERE id=$1', [uid]);
  if (!sid) {
    sid = randomId(24);
    await q('INSERT INTO user_sessions(token, user_id, workspace_id, ua, ip) VALUES ($1,$2,$3,$4,$5)',
      [sid, uid, u?.workspace_id || wsId, req ? String(req.headers['user-agent'] || '').slice(0, 300) : null, req ? shortIp(clientIp(req)) : null]).catch(() => { sid = null; });
    q(`DELETE FROM user_sessions WHERE user_id=$1 AND (revoked_at < now() - interval '30 days' OR last_seen_at < now() - interval '${SESSION_DAYS + 1} days')`, [uid]).catch(() => {});
  }
  setCookie(res, 'sess', sessionValue(uid, wsId, u?.session_gen || 0, sid || ''), { maxAge: SESSION_DAYS * 86400, secure: secure() });
};
const endSessions = (uid) => q('UPDATE user_sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL', [uid]).catch(() => {});

r.on('POST', '/api/login', async (req, res) => {
  const { email, password } = await readBody(req);
  const t = await throttle(req, validEmail(email) ? email : null);
  const u = validEmail(email) ? await one('SELECT * FROM users WHERE email=$1', [normEmail(email)]) : null;
  if (!u || !password || !checkPassword(password, u.pass_hash)) { await t.fail(); throw new HttpError(401, 'e-mail ou senha incorretos'); }
  await t.ok();
  await q('UPDATE users SET last_login_at=now() WHERE id=$1', [u.id]);
  await startSession(res, u.id, u.workspace_id, req);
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
  await withWs(w.id, () => logEvent('info', 'conta', `conta criada por ${email}${applied ? ` (${applied} pagamento(s) aplicados)` : ''}`, 'conta.criada', { email, applied }));
  await t.ok();
  await welcome(w.id).catch(() => {}); // e-mail de boas-vindas (falha não impede o cadastro)
  await startSession(res, u.id, w.id, req);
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
  if (u) await sendResetMail(u).catch((e) => logEvent('error', 'conta', `recuperar senha: ${e.message}`, 'conta.recuperar_falhou'));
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
  await withWs(u.workspace_id, () => logEvent('info', 'conta', 'senha redefinida pelo link', 'conta.senha_redefinida'));
  await endSessions(u.id);
  await startSession(res, u.id, u.workspace_id, req);
  send(res, 200, { ok: true });
}, { public: true });

r.on('POST', '/api/logout', async (req, res) => {
  const s = readSession(req);
  if (s?.sid) await q('UPDATE user_sessions SET revoked_at=now() WHERE token=$1 AND user_id=$2 AND revoked_at IS NULL', [s.sid, s.uid]).catch(() => {});
  setCookie(res, 'sess', '', { maxAge: 0, secure: secure() }); send(res, 200, { ok: true });
}, { public: true });
r.on('POST', '/api/logout-all', async (req, res) => {
  const c = await loadCtx(req);
  if (!c?.user) throw new HttpError(401, 'entre no painel');
  await q('UPDATE users SET session_gen=session_gen+1 WHERE id=$1', [c.user.id]);
  await endSessions(c.user.id);
  setCookie(res, 'sess', '', { maxAge: 0, secure: secure() });
  send(res, 200, { ok: true });
}, { public: true, open: true });
// Sessões por aparelho (Ajustes › Segurança): as ativas do usuário, com a deste aparelho marcada
r.on('GET', '/api/sessions', async (req, res) => {
  const c = await loadCtx(req);
  if (!c?.user) throw new HttpError(401, 'entre no painel');
  const rows = await all(`SELECT id, token, ua, ip, created_at, last_seen_at FROM user_sessions WHERE user_id=$1 AND revoked_at IS NULL
    AND last_seen_at > now() - interval '${SESSION_DAYS} days' ORDER BY last_seen_at DESC LIMIT 50`, [c.user.id]);
  send(res, 200, rows.map(({ token, ...x }) => ({ ...x, current: token === req.sid })));
}, { open: true });
r.on('DELETE', '/api/sessions/:id', async (req, res, p) => {
  const c = await loadCtx(req);
  if (!c?.user) throw new HttpError(401, 'entre no painel');
  const s = await one('UPDATE user_sessions SET revoked_at=now() WHERE id=$1 AND user_id=$2 AND revoked_at IS NULL RETURNING token', [Number(p.id) || 0, c.user.id]);
  if (!s) throw new HttpError(404, 'sessão não encontrada ou já encerrada');
  if (s.token === req.sid) setCookie(res, 'sess', '', { maxAge: 0, secure: secure() });
  send(res, 200, { ok: true, current: s.token === req.sid });
}, { open: true });
r.on('GET', '/api/me', async (req, res) => {
  const c = await loadCtx(req);
  if (!c?.user) return send(res, 200, { admin: false, user: null });
  if (!req.sid) await startSession(res, c.user.id, c.workspace.id, req); // cookie antigo: ganha a sessão deste aparelho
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
    await endSessions(c.user.id);
    await startSession(res, c.user.id, c.workspace.id, req);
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
      (SELECT count(*) FROM batches b WHERE b.workspace_id=w.id)::int AS batches,
      -- ciclo de cobrança do último pagamento aplicado: Pix do console (period) ou link de checkout da HubPay (dias do produto/oferta)
      (SELECT x.cycle FROM (SELECT c.paid_at AS at, c.period AS cycle FROM billing_charges c WHERE c.workspace_id=w.id AND c.status='paid'
         UNION ALL SELECT e.received_at, CASE WHEN e.days >= 365 THEN 'year' ELSE 'month' END FROM billing_events e WHERE e.workspace_id=w.id AND e.applied AND e.days IS NOT NULL) x
       ORDER BY x.at DESC NULLS LAST LIMIT 1) AS cycle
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
  await withWs(w.id, () => logEvent('info', 'admin', `assinatura ajustada pelo administrador: ${JSON.stringify(b)}`, 'admin.assinatura', b));
  const nw = await one('SELECT * FROM workspaces WHERE id=$1', [w.id]);
  send(res, 200, { ...nw, mcp_token: undefined, access: accessOf(nw) });
}, { open: true });
// Entrar no espaço de um cliente (suporte) e voltar ao seu
r.on('POST', '/api/admin/workspaces/:id/enter', async (req, res, p) => {
  const c = await superAdmin(req);
  const w = await one('SELECT id FROM workspaces WHERE id=$1', [p.id]);
  if (!w) throw new HttpError(404, 'cliente não encontrado');
  await startSession(res, c.user.id, w.id, req, req.sid);
  send(res, 200, { ok: true });
}, { open: true });
r.on('POST', '/api/admin/users/:id/password', async (req, res, p) => {
  await superAdmin(req);
  const pw = randomId(9);
  const r2 = await q('UPDATE users SET pass_hash=$2, session_gen=session_gen+1 WHERE id=$1', [p.id, hashPassword(pw)]);
  if (!r2.rowCount) throw new HttpError(404, 'usuário não encontrado');
  await endSessions(Number(p.id));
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
    charges: await all(`SELECT c.id, c.created_at, c.paid_at, c.status, c.plan, c.period, c.amount, c.hubpay_id, c.error, c.workspace_id, w.name AS workspace
      FROM billing_charges c JOIN workspaces w ON w.id=c.workspace_id ORDER BY c.id DESC LIMIT 100`),
    webhook_url: `${config.publicUrl}/webhooks/hubpay/${b.webhook_secret}`,
    events: await all(`SELECT e.id, e.received_at, e.email, e.status, e.amount, e.plan, e.days, e.applied, e.note, e.workspace_id, w.name AS workspace
      FROM billing_events e LEFT JOIN workspaces w ON w.id=e.workspace_id ORDER BY e.id DESC LIMIT 200`),
  });
}, { open: true });
r.on('PUT', '/api/admin/hubpay', async (req, res) => { await superAdmin(req); send(res, 200, await saveHubpayKey((await readBody(req)).api_key)); }, { open: true });
r.on('POST', '/api/admin/hubpay/test', async (req, res) => { await superAdmin(req); send(res, 200, await testHubpay()); }, { open: true });
r.on('GET', '/api/admin/billing/:id', async (req, res, p) => { await superAdmin(req); send(res, 200, await one('SELECT * FROM billing_events WHERE id=$1', [p.id])); }, { open: true });
// Situação do servidor (aba Servidor): só nomes e estado, nunca o valor das variáveis
r.on('GET', '/api/admin/server', async (req, res) => {
  await superAdmin(req);
  const t0 = Date.now();
  const db = await one(`SELECT 1 AS ok, (SELECT value FROM app_settings WHERE key='worker') AS worker,
    (SELECT count(*) FROM batch_items WHERE state IN ('pending','working'))::int AS queue,
    (SELECT count(*) FROM events_log WHERE level='error' AND at > now() - interval '24 hours')::int AS errors_24h`).catch(() => null);
  send(res, 200, {
    db: { ok: !!db, ms: Date.now() - t0 },
    worker: { seen_at: db?.worker?.seen_at || null, queue: db?.queue ?? null },
    errors_24h: db?.errors_24h ?? null,
    tiktok: { ready: tiktokReady(), simulator: !config.tiktok.apiBase.includes('business-api.tiktok.com'), qps: config.tiktok.qps },
    cdn: !!config.cdn.password, telegram: !!config.telegram.token, mail: mailReady(),
    hubpay: (await hubpayStatus()).configured,
    callback: `${config.publicUrl}/tiktok/business/callback`,
  });
}, { open: true });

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
  // ?reconnect=ID: a autorização troca o token dessa conexão em vez de criar outra
  const rc = Number(new URL(req.url, 'http://x').searchParams.get('reconnect')) || 0;
  setCookie(res, 'tt_reconnect', rc ? String(rc) : '', { maxAge: rc ? 600 : 0, secure: secure() });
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
    const reconnect = Number(parseCookies(req).tt_reconnect) || 0;
    setCookie(res, 'tt_reconnect', '', { maxAge: 0, secure: secure() });
    const id = await withWs(ctx.workspace.id, () => exchangeCode(code, { reconnect }));
    redirect(res, reconnect === id ? `/app#conexoes?reconectada=${id}` : `/app#conexoes?nova=${id}`);
  } catch (e) {
    await withWs(ctx.workspace.id, () => logEvent('error', 'conexoes', `callback: ${e.message}`, 'conexao.callback_erro', { tiktok_code: e.code ?? null }));
    send(res, 500, callbackPage(`Não foi possível concluir: ${e.message}`));
  }
}, { public: true });
/* ---------------- Conexão com a Meta (Facebook Login for Business) ---------------- */
r.on('GET', '/meta/connect', (req, res) => {
  if (!metaReady()) throw new HttpError(400, 'O app da Meta ainda não foi configurado (META_APP_ID, META_APP_SECRET e META_LOGIN_CONFIG_ID).');
  const state = randomId();
  setCookie(res, 'mt_state', state, { maxAge: 600, secure: secure() });
  redirect(res, metaAuthUrl(state));
});
r.on('GET', '/meta/callback', async (req, res) => {
  const url = new URL(req.url, config.publicUrl);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const expected = parseCookies(req).mt_state;
  setCookie(res, 'mt_state', '', { maxAge: 0, secure: secure() });
  const page = (msg) => callbackPage(msg).replace('<h1>TikTok</h1>', '<h1>Meta</h1>');
  // a pessoa fechou ou recusou na janela da Meta
  if (url.searchParams.get('error')) return redirect(res, '/app#conexoes?meta=cancelada');
  if (!code) return send(res, 200, page('Esta é a rota de retorno da conexão com a Meta. Volte ao painel e clique em "Conectar Meta".'));
  const ctx = await loadCtx(req);
  if (!ctx) return send(res, 401, page('Entre no painel antes de conectar.'));
  if (!state || !expected || !safeEqual(state, expected)) return send(res, 400, page('A conexão expirou ou não confere (state). Tente de novo pelo painel.'));
  try {
    const id = await withWs(ctx.workspace.id, () => metaExchangeCode(code));
    redirect(res, `/app#conexoes?meta=${id}`);
  } catch (e) {
    await withWs(ctx.workspace.id, () => logEvent('error', 'conexoes', `Meta, retorno da conexão: ${e.message}`, 'meta.callback_erro', { meta_code: e.code ?? null }));
    send(res, 500, page(`Não foi possível concluir: ${e.message}`));
  }
}, { public: true });
const callbackPage = (msg) => `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/app/site.css"><main class="doc"><h1>TikTok</h1><p>${msg.replace(/</g, '&lt;')}</p><p><a class="btn" href="/app#conexoes">Ir ao painel</a></p></main>`;

/* ---------------- Situação geral ---------------- */
r.on('GET', '/api/status', async (req, res) => {
  const counts = await one(`SELECT (SELECT count(*) FROM connections WHERE workspace_id=$1 AND NOT revoked)::int AS connections, (SELECT count(*) FROM accounts WHERE workspace_id=$1)::int AS accounts,
    (SELECT count(*) FROM videos WHERE workspace_id=$1)::int AS videos, (SELECT count(*) FROM templates WHERE workspace_id=$1)::int AS templates,
    (SELECT count(*) FROM batch_items i JOIN batches b ON b.id=i.batch_id WHERE b.workspace_id=$1 AND i.state IN ('pending','working'))::int AS queue`, [ws()]);
  send(res, 200, {
    tiktok: tiktokReady(), meta: metaReady(), metaCta: META_CTA, metaDefaultUtm: META_DEFAULT_UTM, simulator: !config.tiktok.apiBase.includes('business-api.tiktok.com'), apiBase: config.tiktok.apiBase,
    cdn: !!config.cdn.password && ws() === 1, telegram: !!config.telegram.token, publicUrl: config.publicUrl, qps: config.tiktok.qps,
    callback: `${config.publicUrl}/tiktok/business/callback`, today: dayIn('America/Sao_Paulo'), kinds: KINDS, kindsOffered: offeredKinds(config.kindsOffered), defaultUtm: DEFAULT_UTM, ...counts,
  });
});

/* ---------------- Painel ---------------- */
// Painel: gasto e vendas por BC, conta, campanha ou conjunto, com filtro opcional de BC e de conta.
// Com filtro, só entram vendas atribuídas a campanhas dessas contas (as sem atribuição ficam de fora).
r.on('GET', '/api/overview', async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const today = dayIn('America/Sao_Paulo');
  const from = u.searchParams.get('from') || today, to = u.searchParams.get('to') || from;
  const level = ['bc', 'account', 'campaign', 'adgroup', 'ad'].includes(u.searchParams.get('level')) ? u.searchParams.get('level') : 'campaign';
  // Com limit: a tabela de Campanhas pede busca, filtro, ordem e página prontos do servidor (sem limit: tudo, como antes)
  const paged = u.searchParams.has('limit');
  const bc = u.searchParams.get('bc') || null, acc = u.searchParams.get('acc') || null;
  let adv = null;
  if (bc || acc) {
    adv = (await all(`SELECT advertiser_id FROM all_accounts WHERE workspace_id=$1 AND ($2::text IS NULL OR COALESCE(bc_id,'')=$2) AND ($3::text IS NULL OR advertiser_id=$3)`,
      [ws(), bc === 'manual' ? '' : bc, acc])).map((x) => x.advertiser_id);
  }
  // plataforma: tiktok | meta | all (padrão). Só uma plataforma = só as contas dela (as da Meta começam com act_)
  const plat = ['tiktok', 'meta'].includes(u.searchParams.get('plat')) ? u.searchParams.get('plat') : null;
  if (plat) {
    const mine = (await all('SELECT advertiser_id FROM all_accounts WHERE workspace_id=$1 AND platform=$2', [ws(), plat])).map((x) => x.advertiser_id);
    adv = adv ? adv.filter((x) => mine.includes(x)) : mine;
  }
  const key = { bc: "COALESCE(a.bc_id,'')", account: 'sd.advertiser_id', campaign: 'sd.campaign_id', adgroup: 'sd.adgroup_id' }[level];
  const nameOf = { bc: "COALESCE(max(b.name), '')", account: 'max(a.name)', campaign: 'max(sd.campaign_name)', adgroup: 'max(sd.adgroup_name)' }[level];
  const saleKey = { bc: "COALESCE(m.bc_id,'')", account: 'm.advertiser_id', campaign: 's.campaign_id', adgroup: 's.adgroup_id' }[level];
  const P = [from, to, ws(), adv];
  const rows = level === 'ad' ? await adRows(P, today, paged ? 5000 : 500) : await all(`
    WITH sp AS (
      SELECT ${key} AS id, ${nameOf} AS name,
             max(a.name) AS account, max(a.currency) AS currency, sum(sd.spend) AS spend, sum(sd.impressions) AS impressions, sum(sd.clicks) AS clicks,
             max(sd.read_at) AS read_at, bool_or(g.status = 'ENABLE') AS active, bool_or(g.paused_by_rule) AS paused_by_rule,
             count(DISTINCT sd.advertiser_id)::int AS accounts, max(sd.advertiser_id) AS advertiser_id, max(sd.campaign_id) AS campaign_id
      FROM spend_daily sd LEFT JOIN all_accounts a ON a.advertiser_id = sd.advertiser_id LEFT JOIN adgroups g ON g.adgroup_id = sd.adgroup_id
        LEFT JOIN all_bcs b ON b.bc_id = a.bc_id AND b.workspace_id = a.workspace_id
      WHERE sd.workspace_id = $3 AND sd.day BETWEEN $1 AND $2 AND ($4::text[] IS NULL OR sd.advertiser_id = ANY($4)) GROUP BY 1),
    camp AS (SELECT DISTINCT sd.campaign_id, sd.advertiser_id, a.bc_id FROM spend_daily sd LEFT JOIN all_accounts a ON a.advertiser_id = sd.advertiser_id
      WHERE sd.workspace_id = $3 AND sd.campaign_id IS NOT NULL),
    sl AS (
      SELECT ${saleKey} AS id, count(*) FILTER (WHERE s.status='approved') AS sales, COALESCE(sum(s.amount) FILTER (WHERE s.status='approved'), 0) AS revenue,
             count(*) FILTER (WHERE s.status IN ('refunded','chargeback')) AS refunds
      FROM sales s LEFT JOIN camp m ON m.campaign_id = s.campaign_id
      WHERE s.workspace_id = $3 AND NOT s.is_test AND (s.sold_at AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN $1 AND $2 AND m.advertiser_id IS NOT NULL
        AND ($4::text[] IS NULL OR m.advertiser_id = ANY($4)) AND ${saleKey} IS NOT NULL GROUP BY 1)
    SELECT COALESCE(sp.id, sl.id) AS id, sp.name, sp.account, sp.currency, COALESCE(sp.spend,0) AS spend, COALESCE(sp.impressions,0) AS impressions,
           COALESCE(sp.clicks,0) AS clicks, sp.read_at, sp.active, sp.paused_by_rule, COALESCE(sp.accounts,0) AS accounts, sp.advertiser_id, sp.campaign_id,
           COALESCE(sl.sales,0)::int AS sales, COALESCE(sl.revenue,0) AS revenue, COALESCE(sl.refunds,0)::int AS refunds
    FROM sp FULL JOIN sl ON sl.id = sp.id ORDER BY COALESCE(sp.spend,0) DESC LIMIT ${paged ? 5000 : 500}`, P);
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
  const saleScope = `s.workspace_id=$3 AND NOT s.is_test AND (s.sold_at AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN $1 AND $2
    AND ($4::text[] IS NULL OR s.campaign_id IN (SELECT campaign_id FROM spend_daily WHERE workspace_id=$3 AND advertiser_id = ANY($4)))`;
  const totalsSql = `SELECT
      (SELECT COALESCE(sum(spend),0) FROM spend_daily WHERE workspace_id=$3 AND day BETWEEN $1 AND $2 AND ($4::text[] IS NULL OR advertiser_id = ANY($4))) AS spend,
      (SELECT count(*) FROM sales s WHERE ${saleScope} AND s.status='approved')::int AS sales,
      (SELECT COALESCE(sum(amount),0) FROM sales s WHERE ${saleScope} AND s.status='approved') AS revenue,
      (SELECT count(*) FROM sales s WHERE ${saleScope} AND s.status='approved' AND s.adgroup_id IS NULL)::int AS unattributed,
      (SELECT COALESCE(sum(amount),0) FROM sales s WHERE ${saleScope} AND s.status='approved' AND s.adgroup_id IS NULL) AS unattributed_amount,
      (SELECT max(read_at) FROM spend_daily WHERE workspace_id=$3) AS last_read`;
  const totals = await one(totalsSql, P);
  // comparação: período anterior do mesmo tamanho
  const nDays = Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / 864e5) + 1);
  const shift = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const prev = { from: shift(from, -nDays), to: shift(from, -1), ...(await one(totalsSql, [shift(from, -nDays), shift(from, -1), ws(), adv])) };
  const series = await all(`SELECT d::date AS day,
      (SELECT COALESCE(sum(spend),0) FROM spend_daily WHERE workspace_id=$3 AND day = d::date AND ($4::text[] IS NULL OR advertiser_id = ANY($4))) AS spend,
      (SELECT COALESCE(sum(amount),0) FROM sales s WHERE s.workspace_id=$3 AND s.status='approved' AND NOT s.is_test AND (s.sold_at AT TIME ZONE 'America/Sao_Paulo')::date = d::date
        AND ($4::text[] IS NULL OR s.campaign_id IN (SELECT campaign_id FROM spend_daily WHERE workspace_id=$3 AND advertiser_id = ANY($4)))) AS revenue,
      (SELECT count(*) FROM sales s WHERE s.workspace_id=$3 AND s.status='approved' AND NOT s.is_test AND (s.sold_at AT TIME ZONE 'America/Sao_Paulo')::date = d::date
        AND ($4::text[] IS NULL OR s.campaign_id IN (SELECT campaign_id FROM spend_daily WHERE workspace_id=$3 AND advertiser_id = ANY($4))))::int AS sales
    FROM generate_series(GREATEST(LEAST($1::date, $2::date - 13), $2::date - 91), $2::date, interval '1 day') d ORDER BY 1`, [from, to, ws(), adv]);
  const extra = await overviewExtras({ level, rows, adv, today });
  // Anúncio: quantas contas já têm os últimos 30 dias recuperados (antes disso o gasto por anúncio só existia dali para frente)
  if (level === 'ad') {
    const h = await one(`SELECT count(*)::int AS accounts, count(*) FILTER (WHERE a.ad_backfill_at IS NOT NULL)::int AS done,
        count(*) FILTER (WHERE a.ad_backfill_at IS NULL AND a.ad_backfill_tries >= 5)::int AS failed, max(a.ad_backfill_at) AS done_at
      FROM accounts a JOIN connections c ON c.id = a.connection_id AND NOT c.revoked WHERE a.workspace_id=$1 AND a.enabled AND ($2::text[] IS NULL OR a.advertiser_id = ANY($2))`, [ws(), adv]);
    extra.ad_history = { ...h, days: 30, complete: h.accounts > 0 && h.done + h.failed >= h.accounts };
  }
  if (paged) return send(res, 200, { from, to, level, bc, acc, ...pageRows(rows, u.searchParams), totals, prev, series, ...extra });
  send(res, 200, { from, to, level, bc, acc, rows, totals, prev, series, ...extra });
});

// Anúncios: gasto por anúncio (relatório AUCTION_AD, lido a cada 5 min), vendas pelo ID do anúncio na UTM e status do anúncio
async function adRows(P, today, limit) {
  const rows = await all(`
    WITH sp AS (
      SELECT sd.ad_id AS id, max(sd.ad_name) AS name, max(a.name) AS account, max(a.currency) AS currency, COALESCE(sum(sd.spend) FILTER (WHERE sd.day BETWEEN $1 AND $2), 0) AS spend,
             COALESCE(sum(sd.impressions) FILTER (WHERE sd.day BETWEEN $1 AND $2), 0) AS impressions, COALESCE(sum(sd.clicks) FILTER (WHERE sd.day BETWEEN $1 AND $2), 0) AS clicks, max(sd.read_at) AS read_at, count(DISTINCT sd.advertiser_id)::int AS accounts,
             max(sd.advertiser_id) AS advertiser_id, max(sd.campaign_id) AS campaign_id, max(sd.adgroup_id) AS adgroup_id,
             max(sd.campaign_name) AS campaign_name, max(sd.adgroup_name) AS adgroup_name, COALESCE(sum(sd.spend) FILTER (WHERE sd.day = $5::date), 0) AS spend_today
      FROM ad_spend_daily sd LEFT JOIN all_accounts a ON a.workspace_id = sd.workspace_id AND a.advertiser_id = sd.advertiser_id
      WHERE sd.workspace_id = $3 AND sd.day BETWEEN LEAST($1::date, $5::date) AND GREATEST($2::date, $5::date) AND ($4::text[] IS NULL OR sd.advertiser_id = ANY($4))
      GROUP BY 1 HAVING bool_or(sd.day BETWEEN $1 AND $2)),
    sl AS (
      SELECT s.ad_id AS id, count(*) FILTER (WHERE s.status='approved') AS sales, COALESCE(sum(s.amount) FILTER (WHERE s.status='approved'), 0) AS revenue,
             count(*) FILTER (WHERE s.status IN ('refunded','chargeback')) AS refunds
      FROM sales s WHERE s.workspace_id = $3 AND NOT s.is_test AND s.ad_id IS NOT NULL AND (s.sold_at AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN $1 AND $2 GROUP BY 1)
    SELECT sp.id, sp.name, sp.account, sp.currency, sp.impressions, sp.clicks, sp.read_at, sp.accounts, sp.advertiser_id, sp.campaign_id, sp.adgroup_id,
           sp.campaign_name, sp.adgroup_name, sp.spend_today, ad.status, ad.secondary_status, sp.spend,
           COALESCE(sl.sales, 0)::int AS sales, COALESCE(sl.revenue, 0) AS revenue, COALESCE(sl.refunds, 0)::int AS refunds, g.paused_by_rule, g.status AS adgroup_status
    FROM sp LEFT JOIN sl ON sl.id = sp.id LEFT JOIN ads ad ON ad.workspace_id = $3 AND ad.ad_id = sp.id
      LEFT JOIN adgroups g ON g.workspace_id = $3 AND g.adgroup_id = sp.adgroup_id
    ORDER BY sp.spend DESC LIMIT ${Number(limit) || 500}`, [...P, today]);
  for (const r0 of rows) {
    r0.active = r0.status === 'ENABLE' ? true : r0.status === 'DISABLE' ? false : null;
    r0.paused_by_rule = !!r0.paused_by_rule && r0.adgroup_status !== 'ENABLE';
    r0.spend_today = Number(r0.spend_today) || 0;
  }
  return rows;
}

// Busca, filtro de status, ordem e página feitos aqui (a tela recebe só a página e as contagens)
const SORTS = ['name', 'spend', 'sales', 'revenue', 'roi', 'profit', 'cpa', 'clicks', 'ctr', 'impressions', 'budget'];
function pageRows(rows, sp) {
  const all0 = rows.map((r) => {
    const spend = Number(r.spend) || 0, revenue = Number(r.revenue) || 0, imp = Number(r.impressions) || 0;
    return { ...r, roi: spend > 0 ? revenue / spend : null, profit: revenue - spend, cpa: r.sales ? spend / r.sales : null, ctr: imp > 0 ? (Number(r.clicks) / imp) * 100 : null };
  });
  const rule = (r) => !!(r.paused_by_rule || r.rule_paused > 0);
  const counts = { all: all0.length, on: all0.filter((r) => r.active === true).length, off: all0.filter((r) => r.active === false).length,
    rule: all0.filter(rule).length, nosale: all0.filter((r) => r.nosale_days > 0).length };
  const term = String(sp.get('q') || '').trim().toLowerCase();
  const st = sp.get('status') || 'all', camp = sp.get('campaign_id'), grp = sp.get('adgroup_id');
  const list = all0.filter((r) => (!camp || r.campaign_id === camp) && (!grp || r.adgroup_id === grp)
    && (!term || [r.name, r.account, r.id, r.campaign_name, r.adgroup_name].some((x) => String(x || '').toLowerCase().includes(term)))
    && (st === 'all' || (st === 'on' && r.active === true) || (st === 'off' && r.active === false) || (st === 'rule' && rule(r)) || (st === 'nosale' && r.nosale_days > 0)));
  const key = SORTS.includes(sp.get('sort')) ? sp.get('sort') : 'spend', dir = sp.get('dir') === 'asc' ? 1 : -1;
  const val = (r) => (key === 'name' ? null : r[key] === null || r[key] === undefined || r[key] === '' ? null : Number(r[key]));
  list.sort((a, b) => {
    if (key === 'name') return dir * String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR');
    const x = val(a), y = val(b);
    if (x === null && y === null) return 0; if (x === null) return 1; if (y === null) return -1; // vazios sempre no fim
    return dir * (x - y);
  });
  const limit = Math.max(1, Math.min(500, Number(sp.get('limit')) || 25)), offset = Math.max(0, Number(sp.get('offset')) || 0);
  const sum = list.reduce((a, r) => { a.spend += Number(r.spend) || 0; a.revenue += Number(r.revenue) || 0; a.sales += Number(r.sales) || 0; a.clicks += Number(r.clicks) || 0;
    a.impressions += Number(r.impressions) || 0; if (r.budget && r.budget_mode !== 'BUDGET_MODE_TOTAL') a.budget += Number(r.budget); return a; },
  { spend: 0, revenue: 0, sales: 0, clicks: 0, impressions: 0, budget: 0 });
  return { rows: list.slice(offset, offset + limit), total: list.length, offset, limit, sort: key, dir: dir > 0 ? 'asc' : 'desc', counts, sum };
}

// Painel e Campanhas: gasto de hoje por linha (barra de ritmo do orçamento), selo da regra com horário,
// campanhas gastando sem vender há N dias, o que a regra fez hoje (por hora) e contas suspensas.
async function overviewExtras({ level, rows, adv, today }) {
  const rs = await getSetting('rules', RULE_DEFAULTS);
  if ((level === 'campaign' || level === 'adgroup') && rows.length) {
    const col = level === 'campaign' ? 'campaign_id' : 'adgroup_id', ids = rows.map((x) => x.id).filter(Boolean);
    const tm = new Map((await all(`SELECT ${col} AS id, sum(spend) AS spend FROM spend_daily WHERE workspace_id=$1 AND day=$2 AND ${col} = ANY($3) GROUP BY 1`, [ws(), today, ids])).map((x) => [x.id, Number(x.spend)]));
    const rm = new Map((await all(`SELECT g.${col} AS id, count(*) FILTER (WHERE g.paused_by_rule)::int AS rule_paused, count(*)::int AS groups,
        max(ra.at) FILTER (WHERE g.paused_by_rule) AS rule_at
      FROM adgroups g LEFT JOIN LATERAL (SELECT max(at) AS at FROM rule_actions r WHERE r.workspace_id = g.workspace_id AND r.adgroup_id = g.adgroup_id AND r.action = 'pause' AND r.ok) ra ON true
      WHERE g.workspace_id=$1 AND g.${col} = ANY($2) GROUP BY 1`, [ws(), ids])).map((x) => [x.id, x]));
    for (const r0 of rows) { r0.spend_today = tm.get(r0.id) || 0; const x = rm.get(r0.id); if (x) { r0.rule_paused = x.rule_paused; r0.groups = x.groups; r0.rule_at = x.rule_at; } }
  }
  // dias seguidos (até hoje) com gasto e sem venda aprovada, por campanha ativa
  const spendDays = await all(`SELECT campaign_id AS id, day::text AS day, sum(spend) AS spend, max(campaign_name) AS name, max(advertiser_id) AS advertiser_id
    FROM spend_daily WHERE workspace_id=$1 AND day > $2::date - 14 AND campaign_id IS NOT NULL AND ($3::text[] IS NULL OR advertiser_id = ANY($3)) GROUP BY 1, 2`, [ws(), today, adv]);
  const soldDays = new Set((await all(`SELECT DISTINCT campaign_id || '|' || (sold_at AT TIME ZONE 'America/Sao_Paulo')::date::text AS k FROM sales
    WHERE workspace_id=$1 AND status='approved' AND NOT is_test AND campaign_id IS NOT NULL AND sold_at > now() - interval '16 days'`, [ws()])).map((x) => x.k));
  const status = new Map((await all(`SELECT c.campaign_id AS id, c.status FROM campaigns c WHERE c.workspace_id=$1
    UNION ALL SELECT campaign_id, CASE WHEN bool_or(status='ENABLE') THEN 'ENABLE' ELSE 'DISABLE' END FROM adgroups WHERE workspace_id=$1 AND campaign_id IS NOT NULL
      AND campaign_id NOT IN (SELECT campaign_id FROM campaigns WHERE workspace_id=$1) GROUP BY campaign_id`, [ws()])).map((x) => [x.id, x.status]));
  // campanha ligada mas com todos os conjuntos pausados (pela regra ou à mão) não está queimando
  const liveGroups = new Map((await all(`SELECT campaign_id AS id, bool_or(status='ENABLE') AS on FROM adgroups WHERE workspace_id=$1 AND campaign_id IS NOT NULL GROUP BY 1`, [ws()])).map((x) => [x.id, x.on]));
  const camp = new Map();
  for (const d of spendDays) { if (!camp.has(d.id)) camp.set(d.id, { id: d.id, name: d.name, advertiser_id: d.advertiser_id, by: {} }); camp.get(d.id).by[d.day] = Number(d.spend); }
  const back = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() - n); return x.toISOString().slice(0, 10); };
  const nosale = [];
  for (const c of camp.values()) {
    if (status.get(c.id) !== 'ENABLE' || liveGroups.get(c.id) === false) continue;
    let i = c.by[today] > 0 ? 0 : 1, days = 0, spend = 0;
    for (; i < 14; i++) { const d = back(today, i); if (!(c.by[d] > 0) || soldDays.has(`${c.id}|${d}`)) break; days++; spend += c.by[d]; }
    if (days && spend >= Number(rs.min_spend || 0)) nosale.push({ id: c.id, name: c.name, advertiser_id: c.advertiser_id, days, spend: Math.round(spend * 100) / 100 });
  }
  nosale.sort((a, b) => b.spend - a.spend);
  if (level === 'campaign') { const nm = new Map(nosale.map((x) => [x.id, x])); for (const r0 of rows) if (nm.has(r0.id)) r0.nosale_days = nm.get(r0.id).days; }
  const hours = await all(`SELECT extract(hour FROM at AT TIME ZONE 'America/Sao_Paulo')::int AS h, action, mode, ok, count(*)::int AS n FROM rule_actions
    WHERE workspace_id=$1 AND (at AT TIME ZONE 'America/Sao_Paulo')::date = $2::date GROUP BY 1, 2, 3, 4`, [ws(), today]);
  const sum = (f) => hours.filter(f).reduce((x, h) => x + h.n, 0);
  const suspended = (await one(`SELECT count(*)::int AS n FROM accounts WHERE workspace_id=$1 AND enabled AND status='STATUS_LIMIT'`, [ws()]))?.n || 0;
  return {
    attention: { nosale: nosale.slice(0, 20), suspended },
    rule: {
      on: !!(rs.pause_enabled || rs.resume_enabled), mode: rs.mode, min_roi: Number(rs.min_roi), min_spend: Number(rs.min_spend), feature: await hasFeature('rules'),
      today: { paused: sum((h) => h.action === 'pause' && h.mode === 'act' && h.ok), resumed: sum((h) => h.action === 'resume' && h.mode === 'act' && h.ok),
        notify: sum((h) => h.mode === 'notify'), failed: sum((h) => h.ok === false) },
      hours: Array.from({ length: 24 }, (_, h) => ({ h, pause: sum((x) => x.h === h && x.action === 'pause' && x.mode === 'act' && x.ok), resume: sum((x) => x.h === h && x.action === 'resume' && x.mode === 'act' && x.ok) })),
    },
  };
}

/* ---------------- Conexões e contas ---------------- */
r.on('GET', '/api/connections', async (req, res) => {
  const plan = await planOf(await one('SELECT * FROM workspaces WHERE id=$1', [ws()]));
  send(res, 200, {
    connections: await all('SELECT id, label, created_at, revoked, last_ok_at, last_error FROM connections WHERE workspace_id=$1 ORDER BY id', [ws()]),
    bcs: await all('SELECT bc_id, name, connection_id, removed FROM bcs WHERE workspace_id=$1 ORDER BY name', [ws()]),
    accounts: await all('SELECT * FROM accounts WHERE workspace_id=$1 ORDER BY name', [ws()]),
    meta_accounts: await all(`SELECT account_id AS advertiser_id, name, business_id AS bc_id, currency, enabled FROM meta_accounts WHERE workspace_id=$1 ORDER BY name`, [ws()]),
    meta_bcs: await all(`SELECT DISTINCT ON (business_id) business_id AS bc_id, business_name AS name FROM meta_connections WHERE workspace_id=$1 AND NOT revoked AND business_id IS NOT NULL ORDER BY business_id, id DESC`, [ws()]),
    // limite do plano (contas em uso) e avisos da última leitura (contas que entraram fora de uso, ligadas a outro espaço)
    plan: { name: plan.name, accounts_limit: plan.accounts >= 1e9 ? null : plan.accounts, accounts_in_use: (await usage()).accounts },
    notices: await all(`SELECT at, message FROM events_log WHERE workspace_id=$1 AND source='conexoes' AND level='warn' AND at > now() - interval '1 day'
      AND (message LIKE '%entraram desligadas%' OR message LIKE '%ligadas a outro cliente%') ORDER BY id DESC LIMIT 3`, [ws()]),
  });
});
r.on('GET', '/api/meta', async (req, res) => send(res, 200, await metaOverview()));
r.on('POST', '/api/meta/connections/:id/sync', async (req, res, p) => send(res, 200, { ok: true, ...(await syncMeta(Number(p.id), { force: true })) }));
r.on('POST', '/api/meta/connections/:id/revoke', async (req, res, p) => send(res, 200, await metaRevoke(Number(p.id))));
r.on('PATCH', '/api/meta/accounts/:id', async (req, res, p) => {
  const b = await readBody(req);
  const r2 = await q('UPDATE meta_accounts SET enabled=$3 WHERE workspace_id=$1 AND account_id=$2', [ws(), p.id, !!b.enabled]);
  if (!r2.rowCount) throw new HttpError(404, 'conta não encontrada');
  send(res, 200, { ok: true });
});
r.on('PATCH', '/api/connections/:id', async (req, res, p) => {
  const label = String((await readBody(req)).label || '').trim().slice(0, 80);
  if (!label) throw new HttpError(400, 'dê um nome à conexão');
  const r2 = await q('UPDATE connections SET label=$3 WHERE workspace_id=$2 AND id=$1', [p.id, ws(), label]);
  if (!r2.rowCount) throw new HttpError(404, 'conexão não encontrada');
  send(res, 200, { ok: true, label });
});
r.on('POST', '/api/connections/:id/sync', async (req, res, p) => { await syncConnection(Number(p.id), { force: true }); send(res, 200, { ok: true }); });
r.on('POST', '/api/connections/:id/revoke', async (req, res, p) => {
  const r2 = await q(`UPDATE connections SET revoked = true, token_enc = '' WHERE workspace_id=$2 AND id = $1`, [p.id, ws()]);
  if (!r2.rowCount) throw new HttpError(404, 'conexão não encontrada');
  await logEvent('info', 'conexoes', `conexão #${p.id} removida (token apagado)`, 'conexao.removida', { connection_id: Number(p.id) });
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
  const b = await readBody(req);
  send(res, 200, await importFromCdn(b.offset !== undefined ? { offset: b.offset, limit: b.limit } : {}));
});
r.on('POST', '/api/videos', async (req, res) => {
  const b = await readBody(req);
  const urls = String(b.urls || b.url || '').split(/\s+/).filter(Boolean);
  const out = [];
  for (const url of urls) out.push(await addVideoUrl(url, urls.length === 1 ? b.name : undefined, urls.length === 1 ? b : {}));
  send(res, 200, out);
});
// Duração e tamanho medidos no navegador para vídeos que ainda não têm (só preenche o vazio)
r.on('PATCH', '/api/videos/meta', async (req, res) => send(res, 200, await fillVideoMeta((await readBody(req)).items)));
// Refaz o envio do vídeo numa conta e devolve à fila as campanhas com erro dessa conta que usam o vídeo
r.on('POST', '/api/videos/:id/retry', async (req, res, p) => send(res, 200, await retryVideo(Number(p.id) || 0, (await readBody(req)).advertiser_id)));
r.on('DELETE', '/api/videos/:id', async (req, res, p) => { await q('DELETE FROM videos WHERE workspace_id=$2 AND id=$1', [p.id, ws()]); send(res, 200, { ok: true }); });
// Exclusão em grupo (só da biblioteca: não apaga do TikTok nem do CDN)
r.on('POST', '/api/videos/delete', async (req, res) => {
  const ids = ((await readBody(req)).ids || []).map(Number).filter((n) => n > 0).slice(0, 500);
  const r2 = await q('DELETE FROM videos WHERE workspace_id=$1 AND id = ANY($2)', [ws(), ids]);
  send(res, 200, { deleted: r2.rowCount });
});

/* ---------------- Modelos ---------------- */
// uses/last_used: quantos lotes usaram o modelo e quando foi o último (para a lista e o passo 1 do Subir em massa)
r.on('GET', '/api/templates', async (req, res) => send(res, 200, await all(`SELECT t.*, COALESCE(u.uses, 0)::int AS uses, u.last_used FROM templates t
  LEFT JOIN (SELECT template_id, count(*) AS uses, max(created_at) AS last_used FROM batches WHERE workspace_id=$1 GROUP BY template_id) u ON u.template_id = t.id
  WHERE t.workspace_id=$1 ORDER BY t.updated_at DESC`, [ws()])));
r.on('POST', '/api/templates', async (req, res) => {
  const b = await readBody(req);
  if (b.platform === 'meta' || b.kind === META_KIND) {
    if (!b.name) throw new HttpError(400, 'dê um nome ao modelo');
    return send(res, 200, await one(`INSERT INTO templates(name, kind, config, workspace_id, platform) VALUES ($1,$2,$3,$4,'meta') RETURNING *`, [b.name, META_KIND, JSON.stringify(b.config || {}), ws()]));
  }
  if (!KINDS[b.kind]) throw new HttpError(400, 'tipo de modelo inválido');
  if (!offeredKinds(config.kindsOffered).includes(b.kind)) throw new HttpError(400, 'o Kardume sobe só anúncio de catálogo: escolha o tipo "Anúncio de catálogo"');
  if (!b.name) throw new HttpError(400, 'dê um nome ao modelo');
  send(res, 200, await one('INSERT INTO templates(name, kind, config, workspace_id) VALUES ($1,$2,$3,$4) RETURNING *', [b.name, b.kind, JSON.stringify(b.config || {}), ws()]));
});
r.on('PUT', '/api/templates/:id', async (req, res, p) => {
  const b = await readBody(req);
  const cur = await one('SELECT kind, platform FROM templates WHERE workspace_id=$2 AND id=$1', [p.id, ws()]);
  if (cur?.platform === 'meta') return send(res, 200, await one('UPDATE templates SET name=$2, config=$3, updated_at=now() WHERE workspace_id=$4 AND id=$1 RETURNING *', [p.id, b.name, JSON.stringify(b.config || {}), ws()]));
  if (!KINDS[b.kind]) throw new HttpError(400, 'tipo de modelo inválido');
  if (cur && cur.kind !== b.kind && !offeredKinds(config.kindsOffered).includes(b.kind)) throw new HttpError(400, 'o Kardume sobe só anúncio de catálogo: escolha o tipo "Anúncio de catálogo"');
  send(res, 200, await one('UPDATE templates SET name=$2, kind=$3, config=$4, updated_at=now() WHERE workspace_id=$5 AND id=$1 RETURNING *', [p.id, b.name, b.kind, JSON.stringify(b.config || {}), ws()]));
});
// Público do modelo: listas do TikTok lidas por uma conta conectada (países, idiomas, interesses, comportamentos, sistema)
r.on('GET', '/api/targeting/regions', async (req, res) => send(res, 200, await targetingRegions(qs(req).get('advertiser_id'))));
r.on('GET', '/api/targeting/options', async (req, res) => send(res, 200, await targetingOptions(qs(req).get('advertiser_id'))));
// Públicos personalizados e semelhantes de todas as contas, agrupados pelo nome
r.on('GET', '/api/targeting/audiences', async (req, res) => send(res, 200, await targetingAudiences((qs(req).get('advertiser_ids') || '').split(',').filter(Boolean))));
r.on('DELETE', '/api/templates/:id', async (req, res, p) => {
  // os lotes guardam a cópia do modelo: só perdem o vínculo (aparecem como "modelo excluído")
  await q('UPDATE batches SET template_id=NULL WHERE workspace_id=$2 AND template_id=$1', [p.id, ws()]);
  await q('DELETE FROM templates WHERE workspace_id=$2 AND id=$1', [p.id, ws()]); send(res, 200, { ok: true }); });

/* ---------------- Subida em massa ---------------- */
r.on('POST', '/api/batches/preview', async (req, res) => send(res, 200, await planBatch(await readBody(req))));
// Antes de criar: pixel e identidade conta por conta (quais vão falhar e por quê)
r.on('POST', '/api/batches/check', async (req, res) => send(res, 200, await checkAccounts(await readBody(req))));
r.on('POST', '/api/batches', async (req, res) => send(res, 200, await createBatch(await readBody(req))));
r.on('GET', '/api/batches', async (req, res) => send(res, 200, await all(`
  SELECT b.id, b.name, b.kind, b.platform, b.status, b.created_at, b.activated_at, b.paused_at, t.name AS template, b.template_id,
    count(DISTINCT i.advertiser_id)::int AS accounts, b.config->'input' AS input,
    count(i.*)::int AS total, count(*) FILTER (WHERE i.state='done')::int AS done, count(*) FILTER (WHERE i.state='error')::int AS errors,
    count(*) FILTER (WHERE i.state IN ('pending','working'))::int AS open,
    COALESCE(sum((i.review->>'pending')::int), 0)::int AS in_review,
    count(c.campaign_id) FILTER (WHERE c.status = 'ENABLE')::int AS camps_on, count(c.campaign_id)::int AS camps_known
  FROM batches b LEFT JOIN templates t ON t.id=b.template_id LEFT JOIN batch_items i ON i.batch_id=b.id
    LEFT JOIN campaigns c ON c.campaign_id = i.campaign_id AND c.workspace_id = b.workspace_id
  WHERE b.workspace_id=$1 GROUP BY b.id, t.name ORDER BY b.id DESC LIMIT 100`, [ws()])));
r.on('GET', '/api/batches/:id', async (req, res, p) => {
  const batch = await one('SELECT * FROM batches WHERE workspace_id=$2 AND id=$1', [p.id, ws()]);
  if (!batch) throw new HttpError(404, 'lote não encontrado');
  const items = await all(`SELECT i.*, COALESCE(a.name, ma.name) AS account, a.bc_id, COALESCE(a.currency, ma.currency) AS currency, b.name AS bc_name, c.status AS campaign_status FROM batch_items i LEFT JOIN accounts a ON a.advertiser_id=i.advertiser_id LEFT JOIN meta_accounts ma ON ma.account_id=i.advertiser_id AND ma.workspace_id=$2 LEFT JOIN bcs b ON b.bc_id=a.bc_id
    LEFT JOIN campaigns c ON c.campaign_id = i.campaign_id AND c.workspace_id = $2 WHERE batch_id=$1 ORDER BY seq`, [p.id, ws()]);
  // quantas campanhas do lote estão ligadas agora no TikTok (lidas a cada 5 min)
  batch.camps_on = items.filter((i) => i.campaign_status === 'ENABLE').length;
  batch.camps_known = items.filter((i) => i.campaign_status).length;
  // error_kind: causa do erro em código estável (pixel, video, identity, token, rate, balance, account, other) para a tela agrupar
  for (const i of items) i.error_kind = i.error ? errorKind(i.error) : null;
  // vídeos que falharam ao subir em cada conta com erro (para o botão "refazer o vídeo nesta conta")
  const errAccs = [...new Set(items.filter((i) => i.state === 'error').map((i) => i.advertiser_id))];
  if (errAccs.length) {
    const vu = await all(`SELECT u.video_id, u.advertiser_id, u.error, v.name FROM video_uploads u JOIN videos v ON v.id = u.video_id
      WHERE v.workspace_id=$1 AND u.advertiser_id = ANY($2) AND u.status = 'error'`, [ws(), errAccs]);
    for (const i of items) {
      if (i.state !== 'error') continue;
      const mine = new Set((i.plan?.adgroups || []).flatMap((g) => g.ads.flatMap((a) => (a.video_ids?.length ? a.video_ids : a.video_id != null ? [a.video_id] : []))).map(Number));
      i.video_errors = vu.filter((u) => u.advertiser_id === i.advertiser_id && mine.has(Number(u.video_id))).map((u) => ({ video_id: u.video_id, name: u.name, error: u.error }));
    }
  }
  send(res, 200, { batch, items, eta: etaOf(items) });
});
r.on('POST', '/api/batches/:id/activate', async (req, res, p) => send(res, 200, await activateBatch(Number(p.id), await readBody(req))));
r.on('POST', '/api/batches/:id/pause', async (req, res, p) => send(res, 200, await pauseBatch(Number(p.id))));
r.on('POST', '/api/batches/:id/retry', async (req, res, p) => { await retryErrors(Number(p.id)); send(res, 200, { ok: true }); });
r.on('POST', '/api/batches/:id/items/:item/retry', async (req, res, p) => send(res, 200, await retryItem(Number(p.id) || 0, Number(p.item) || 0)));
r.on('POST', '/api/batches/:id/cancel', async (req, res, p) => { await cancelBatch(Number(p.id)); send(res, 200, { ok: true }); });

/* ---------------- Catálogos ---------------- */
const csvFile = (res, name, csv) => send(res, 200, csv, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name.replace(/[^\w.-]+/g, '_')}"` });
const qs = (req) => new URL(req.url, 'http://x').searchParams;
r.on('GET', '/api/catalogs', async (req, res) => {
  const bc = qs(req).get('bc_id');
  if (bc && qs(req).get('sync')) await syncCatalogs(bc);
  const catalogs = await listCatalogs(bc);
  // maior problema de cada catálogo (o grupo com mais produtos), para o atalho "Corrigir" da lista
  if (qs(req).get('issues')) for (const c of catalogs) c.top_issue = c.products ? (await catalogIssues(c.catalog_id)).groups[0] || null : null;
  send(res, 200, { catalogs, sets: await all('SELECT s.* FROM product_sets s JOIN catalogs c ON c.catalog_id=s.catalog_id WHERE c.workspace_id=$1 ORDER BY s.name', [ws()]) });
});
r.on('GET', '/api/catalogs/fields', async (req, res) => send(res, 200, FIELDS));
// "Como lemos o seu arquivo": cada coluna do arquivo e o campo do TikTok correspondente (null = ignorada)
r.on('POST', '/api/catalogs/columns', async (req, res) => send(res, 200, ((await readBody(req)).headers || []).slice(0, 200).map((h) => ({ header: String(h), field: columnKey(String(h)) }))));
r.on('GET', '/api/catalogs/google-categories', async (req, res) => send(res, 200, GOOGLE_CATEGORIES));
r.on('GET', '/api/catalogs/template.csv', async (req, res) => csvFile(res, 'modelo-catalogo-tiktok.csv', templateCsv(qs(req).get('currency') || 'BRL')));
r.on('POST', '/api/catalogs', async (req, res) => send(res, 200, { catalog_id: await createCatalog(await readBody(req)) }));
r.on('GET', '/api/catalogs/:id', async (req, res, p) => send(res, 200, { ...(await getCatalog(p.id)), sets: await all('SELECT * FROM product_sets WHERE catalog_id=$1 ORDER BY name', [p.id]) }));
r.on('PATCH', '/api/catalogs/:id', async (req, res, p) => send(res, 200, await updateCatalog(p.id, await readBody(req))));
r.on('DELETE', '/api/catalogs/:id', async (req, res, p) => send(res, 200, await deleteCatalog(p.id)));
r.on('POST', '/api/catalogs/:id/feed-token', async (req, res, p) => send(res, 200, await rotateFeedToken(p.id)));
r.on('GET', '/api/catalogs/:id/products', async (req, res, p) => {
  const u = qs(req);
  const skus = u.get('issue') ? await catalogIssues(p.id, { skusFor: u.get('issue') }) : u.get('skus') ? u.get('skus').split(',').filter(Boolean).slice(0, 2000) : undefined;
  send(res, 200, await listProducts(p.id, { status: u.get('status'), review: u.get('review'), search: u.get('q'), skus, limit: u.get('limit'), offset: u.get('offset') }));
});
r.on('GET', '/api/catalogs/:id/issues', async (req, res, p) => send(res, 200, await catalogIssues(p.id)));
// Edição em massa: os mesmos campos em vários produtos (ex.: preencher a marca)
r.on('PATCH', '/api/catalogs/:id/products', async (req, res, p) => {
  const b = await readBody(req);
  const skus = (b.sku_ids || []).map(String).slice(0, 5000), fields = b.fields || {};
  if (!skus.length || !Object.keys(fields).length) throw new HttpError(400, 'informe os produtos e o campo');
  if ('sku_id' in fields) throw new HttpError(400, 'o SKU não muda em massa');
  let valid = 0, invalid = 0;
  for (const sku of skus) {
    if (!(await one('SELECT 1 AS x FROM catalog_products WHERE catalog_id=$1 AND sku_id=$2', [p.id, sku]))) continue;
    const r2 = await upsertProduct(p.id, sku, fields); r2.valid ? valid++ : invalid++;
  }
  send(res, 200, { updated: valid + invalid, valid, invalid });
});
// Importa: { csv | text (CSV, TSV, XML) | products[] | url, mode: upsert|replace, send: true envia ao TikTok se o catálogo estiver ligado }
// Mídia do cliente: o navegador envia direto ao armazenamento do console (sem o limite de 4,5 MB da função)
r.on('POST', '/api/media/upload', async (req, res) => send(res, 200, await uploadToken(await readBody(req))));
r.on('POST', '/api/uploads/video', async (req, res) => send(res, 200, await uploadToken({ ...(await readBody(req)), kind: 'video' }))); // compatível
r.on('POST', '/api/media', async (req, res) => {
  const m = await registerMedia(await readBody(req));
  if (m.kind === 'video') await addVideoUrl(m.url, m.name, m).catch(() => {}); // também vira criativo para campanhas (com capa e duração)
  send(res, 200, m);
});
r.on('GET', '/api/media', async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const g = (k) => u.searchParams.get(k);
  send(res, 200, await listMedia({ kind: ['image', 'video'].includes(g('kind')) ? g('kind') : null, q: g('q') || '', sort: g('sort') || 'new', shape: g('shape') || '', limit: g('limit'), offset: g('offset') }));
});
r.on('DELETE', '/api/media/:id', async (req, res, p) => send(res, 200, await deleteMedia(Number(p.id) || 0)));
r.on('POST', '/api/catalogs/:id/products', async (req, res, p) => {
  const b = await readBody(req, 20 * 1024 * 1024);
  const report = b.url ? await importFromUrl(p.id, b) : await importProducts(p.id, b);
  if (report.dry_run) { if (b.url) delete report.skus; return send(res, 200, report); } // prévia: nada foi gravado
  const cat = await getCatalog(p.id);
  if (b.send && cat.bc_id && report.valid) report.push = await pushCatalog(p.id);
  send(res, 200, report);
});
// "Substituir tudo": quantos produtos saem se o catálogo ficar só com estes SKUs (arquivo grande vem em partes)
r.on('POST', '/api/catalogs/:id/products/compare', async (req, res, p) => send(res, 200, await compareSkus(p.id, (await readBody(req, 20 * 1024 * 1024)).skus || [])));
// Leituras do link do feed: quando o TikTok (ou outro) buscou e o que respondemos
r.on('GET', '/api/catalogs/:id/feed-reads', async (req, res, p) => {
  const cat = await getCatalog(p.id);
  const reads = await all('SELECT id, at, status, products, ms, ua, platform FROM feed_reads WHERE workspace_id=$1 AND catalog_id=$2 ORDER BY id DESC LIMIT 30', [ws(), cat.catalog_id]);
  const sum = await one(`SELECT count(*) FILTER (WHERE at > now() - interval '7 days')::int AS n_7d, max(at) FILTER (WHERE status IN (200,304)) AS last_ok_at FROM feed_reads WHERE workspace_id=$1 AND catalog_id=$2`, [ws(), cat.catalog_id]);
  // o robô do TikTok que relê o feed se identifica como curl (visto em produção); leitura no link da Meta é da Meta
  send(res, 200, { reads: reads.map((x) => ({ ...x, tiktok: x.platform !== 'meta' && /tiktok|bytedance|bytespider|^curl\//i.test(x.ua || '') })), n_7d: sum.n_7d, last_ok_at: sum.last_ok_at });
});
r.on('PUT', '/api/catalogs/:id/products/:sku', async (req, res, p) => send(res, 200, await upsertProduct(p.id, p.sku, await readBody(req))));
r.on('DELETE', '/api/catalogs/:id/products/:sku', async (req, res, p) => send(res, 200, await deleteProducts(p.id, { sku_ids: [p.sku] })));
r.on('POST', '/api/catalogs/:id/products/delete', async (req, res, p) => send(res, 200, await deleteProducts(p.id, await readBody(req))));
r.on('GET', '/api/catalogs/:id/export.csv', async (req, res, p) => {
  const { catalog, csv } = await exportCsv(p.id, { includeInvalid: !!qs(req).get('all') });
  csvFile(res, `catalogo-${catalog.name}.csv`, csv);
});
r.on('POST', '/api/catalogs/:id/push', async (req, res, p) => send(res, 200, await pushCatalog(p.id, await readBody(req))));
r.on('GET', '/api/catalogs/:id/pixels', async (req, res, p) => send(res, 200, await catalogPixels(p.id, { fresh: !!qs(req).get('fresh') })));
r.on('POST', '/api/catalogs/:id/pixels', async (req, res, p) => send(res, 200, await bindPixel(p.id, await readBody(req))));
// Meta: publicar o catálogo (feed), frequência, pixel e aprovação
r.on('POST', '/api/catalogs/:id/meta', async (req, res, p) => send(res, 200, await publishToMeta(p.id, await readBody(req))));
r.on('POST', '/api/catalogs/:id/meta/feed', async (req, res, p) => send(res, 200, await ensureMetaFeed(p.id)));
r.on('PUT', '/api/catalogs/:id/meta/feed', async (req, res, p) => send(res, 200, await setMetaFeedSchedule(p.id, await readBody(req))));
r.on('GET', '/api/catalogs/:id/meta/pixels', async (req, res, p) => send(res, 200, await metaCatalogPixels(p.id)));
r.on('POST', '/api/catalogs/:id/meta/pixels', async (req, res, p) => send(res, 200, await bindMetaPixel(p.id, await readBody(req))));
r.on('POST', '/api/catalogs/:id/meta/review', async (req, res, p) => send(res, 200, await syncMetaReview(p.id)));
r.on('POST', '/api/catalogs/:id/store-feed/read', async (req, res, p) => send(res, 200, await readStoreFeed(p.id)));
r.on('POST', '/api/catalogs/:id/review', async (req, res, p) => send(res, 200, await syncProductReview(p.id)));
r.on('POST', '/api/catalogs/:id/feed', async (req, res, p) => send(res, 200, await ensureTikTokFeed(p.id)));
r.on('PUT', '/api/catalogs/:id/feed', async (req, res, p) => send(res, 200, await setFeedSchedule(p.id, await readBody(req))));
r.on('POST', '/api/catalogs/:id/sets', async (req, res, p) => send(res, 200, { product_set_id: await createProductSet(p.id, await readBody(req)) }));
r.on('PATCH', '/api/catalogs/:id/sets/:set', async (req, res, p) => send(res, 200, await renameProductSet(p.id, p.set, await readBody(req))));
r.on('DELETE', '/api/catalogs/:id/sets/:set', async (req, res, p) => send(res, 200, await deleteProductSet(p.id, p.set)));
// Link público do feed (o TikTok baixa daqui). Só produtos válidos.
r.on('GET', '/feeds/:file', async (req, res, p) => {
  const raw = p.file.replace(/\.(csv|txt)$/i, '');
  const isMeta = raw.endsWith('-meta'); // mesmo catálogo, no formato da Meta
  const token = isMeta ? raw.slice(0, -5) : raw;
  const cat = token.length >= 16 ? await catalogByFeedToken(token) : null;
  if (!cat) throw new HttpError(404, 'feed não encontrado');
  const t0 = Date.now();
  // cada leitura fica registrada (aba Publicar do catálogo); guarda as 500 últimas por catálogo
  const read = (status, products = null) => q(`INSERT INTO feed_reads(workspace_id, catalog_id, status, products, ms, ua, ip, platform) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [cat.workspace_id, cat.catalog_id, status, products, Date.now() - t0, String(req.headers['user-agent'] || '').slice(0, 200), shortIp(clientIp(req)), isMeta ? 'meta' : null])
    .then(() => Math.random() < 0.05 && q(`DELETE FROM feed_reads WHERE workspace_id=$1 AND catalog_id=$2 AND id < (SELECT min(id) FROM (SELECT id FROM feed_reads WHERE workspace_id=$1 AND catalog_id=$2 ORDER BY id DESC LIMIT 500) x)`, [cat.workspace_id, cat.catalog_id]))
    .catch(() => {});
  const access = accessOf(await one('SELECT * FROM workspaces WHERE id=$1', [cat.workspace_id]));
  if (!access.ok) { await read(402); throw new HttpError(402, 'feed pausado: a assinatura deste console não está ativa'); }
  const rows = await all('SELECT data FROM catalog_products WHERE catalog_id=$1 AND valid ORDER BY sku_id', [cat.catalog_id]);
  const csv = (isMeta ? productsCsvMeta : productsCsv)(rows.map((x) => withCatalogDefaults(x.data, cat)), cat.currency || 'BRL');
  // no-cache: toda leitura chega ao servidor (CDN/TikTok revalidam) e fica no histórico; sem mudança responde 304 sem corpo
  const etag = `"${createHash('sha1').update(csv).digest('base64url').slice(0, 27)}"`;
  const hdr = { 'Cache-Control': 'no-cache', ETag: etag, 'X-Robots-Tag': 'noindex' };
  const inm = String(req.headers['if-none-match'] || '');
  if (inm && inm.split(',').some((t) => t.trim().replace(/^W\//, '') === etag || t.trim() === '*')) {
    await read(304, rows.length);
    res.writeHead(304, hdr); return res.end();
  }
  await read(200, rows.length);
  send(res, 200, csv, { 'Content-Type': 'text/csv; charset=utf-8', ...hdr });
}, { public: true });

/* ---------------- Gestão (ligar/pausar) e planilha de campanhas ---------------- */
r.on('POST', '/api/status-update', async (req, res) => send(res, 200, await setStatus(await readBody(req))));
r.on('POST', '/api/budget-update', async (req, res) => send(res, 200, await setBudget(await readBody(req))));
// Orçamento em massa: { items: [{ advertiser_id, level, id, budget }] } → resultado por item
r.on('POST', '/api/budget-update/bulk', async (req, res) => send(res, 200, await setBudgets((await readBody(req)).items)));
// Preferências do usuário (ex.: colunas da tabela de Campanhas), por espaço de trabalho
const PREF_KEYS = ['campanhas'];
r.on('GET', '/api/prefs/:key', async (req, res, p) => {
  if (!PREF_KEYS.includes(p.key)) throw new HttpError(404, 'preferência desconhecida');
  const c = await loadCtx(req);
  const row = c?.user ? await one('SELECT value FROM user_prefs WHERE user_id=$1 AND workspace_id=$2 AND key=$3', [c.user.id, ws(), p.key]) : null;
  send(res, 200, row?.value ?? {});
});
r.on('PUT', '/api/prefs/:key', async (req, res, p) => {
  if (!PREF_KEYS.includes(p.key)) throw new HttpError(404, 'preferência desconhecida');
  const c = await loadCtx(req);
  if (!c?.user) throw new HttpError(401, 'entre no painel');
  const b = await readBody(req);
  const v = JSON.stringify(b ?? {});
  if (v.length > 4000 || typeof b !== 'object' || Array.isArray(b)) throw new HttpError(400, 'preferência inválida');
  await q(`INSERT INTO user_prefs(user_id, workspace_id, key, value) VALUES ($1,$2,$3,$4)
    ON CONFLICT (user_id, workspace_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [c.user.id, ws(), p.key, v]);
  send(res, 200, { ok: true });
});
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
  const w = await one('SELECT * FROM workspaces WHERE id=$1', [ws()]);
  const token = w.mcp_token || (ws() === 1 ? config.mcpToken : '');
  // created_at: quando o link atual foi gerado (null = link do servidor, MCP_TOKEN); used_at: última chamada do Claude com ele
  send(res, 200, { enabled: await hasFeature('mcp'), url: token ? `${config.publicUrl}/mcp/${token}` : null,
    created_at: w.mcp_token ? w.mcp_token_at || null : null, server_token: !w.mcp_token && !!token, used_at: token ? w.mcp_used_at || null : null });
});
r.on('POST', '/api/mcp/rotate', async (req, res) => {
  if (!(await hasFeature('mcp'))) throw new HttpError(403, 'o conector do Claude (MCP) faz parte dos planos Pro e Escala');
  const token = randomId(24);
  await q('UPDATE workspaces SET mcp_token=$2, mcp_token_at=now(), mcp_used_at=NULL WHERE id=$1', [ws(), token]);
  send(res, 200, { url: `${config.publicUrl}/mcp/${token}` });
});
r.on('*', '/mcp', (req, res) => mcpHandler(req, res, (req.headers.authorization || '').replace(/^Bearer\s+/i, ''), handler), { public: true });

/* ---------------- Vendas ---------------- */
// Vendas: período (from/to no dia de São Paulo), gateway, busca (pedido, produto, campanha), aba e paginação.
// Cada venda volta com o nome da campanha/conjunto/conta, o produto lido do webhook e o motivo quando está sem atribuição.
function salesScope(u, args) {
  const w = ['s.workspace_id=$1'];
  const add = (v, sql) => { args.push(v); w.push(sql.replace('?', `$${args.length}`)); };
  if (u.get('from')) add(u.get('from'), `(s.sold_at AT TIME ZONE 'America/Sao_Paulo')::date >= ?::date`);
  if (u.get('to')) add(u.get('to'), `(s.sold_at AT TIME ZONE 'America/Sao_Paulo')::date <= ?::date`);
  if (u.get('gateway')) add(u.get('gateway'), 's.gateway = ?');
  // BC e conta (o mesmo filtro do Painel): só vendas ligadas a uma conta do recorte
  const bc = u.get('bc') || null, acc = u.get('acc') || null;
  if (bc || acc) {
    args.push(bc === 'manual' ? '' : bc, acc);
    const i = args.length - 1;
    w.push(`COALESCE(c.advertiser_id, g.advertiser_id, n.advertiser_id) IN (SELECT advertiser_id FROM all_accounts WHERE workspace_id=$1
      AND ($${i}::text IS NULL OR COALESCE(bc_id,'')=$${i}) AND ($${i + 1}::text IS NULL OR advertiser_id=$${i + 1}))`);
  }
  if (u.get('q')) add(`%${u.get('q').replace(/[%_\\]/g, '\\$&')}%`, '(s.id ILIKE ? OR s.raw::text ILIKE $X OR c.name ILIKE $X OR g.name ILIKE $X OR n.campaign_name ILIKE $X)'.replace(/\$X/g, () => `$${args.length + 1}`));
  // plataforma: só vendas de campanhas dela (conta da Meta começa com act_)
  const plat = u.get('plat');
  if (plat === 'meta') w.push(`COALESCE(c.advertiser_id, g.advertiser_id, n.advertiser_id) LIKE 'act\\_%'`);
  if (plat === 'tiktok') w.push(`COALESCE(c.advertiser_id, g.advertiser_id, n.advertiser_id) NOT LIKE 'act\\_%'`);
  return w;
}
const SALES_FROM = `FROM sales s
  LEFT JOIN campaigns c ON c.workspace_id = s.workspace_id AND c.campaign_id = s.campaign_id
  LEFT JOIN adgroups g ON g.workspace_id = s.workspace_id AND g.adgroup_id = s.adgroup_id
  LEFT JOIN LATERAL (SELECT max(campaign_name) AS campaign_name, max(adgroup_name) FILTER (WHERE adgroup_id = s.adgroup_id) AS adgroup_name, max(advertiser_id) AS advertiser_id
    FROM spend_daily WHERE workspace_id = s.workspace_id AND campaign_id = s.campaign_id) n ON s.campaign_id IS NOT NULL`;
const OUTSIDE = `(s.adgroup_id IS NOT NULL AND c.campaign_id IS NULL AND g.adgroup_id IS NULL AND n.advertiser_id IS NULL
  AND NOT EXISTS (SELECT 1 FROM batch_items bi JOIN batches b ON b.id = bi.batch_id WHERE b.workspace_id = s.workspace_id AND bi.campaign_id = s.campaign_id))`;
r.on('GET', '/api/sales', async (req, res) => {
  const u = qs(req), args = [ws()];
  const w = salesScope(u, args);
  const f = u.get('filter');
  if (f === 'unattributed') w.push(`s.status='approved' AND NOT s.is_test AND (s.adgroup_id IS NULL OR ${OUTSIDE})`);
  else if (f === 'attributed') w.push(`s.status='approved' AND NOT s.is_test AND s.adgroup_id IS NOT NULL AND NOT ${OUTSIDE}`);
  else if (f === 'refunded') w.push(`s.status IN ('refunded','chargeback')`);
  else if (f === 'chargeback') w.push(`s.status='chargeback'`);
  else if (f === 'test') w.push('s.is_test');
  // venda de teste: test=exclude tira, test=only deixa só elas (o filtro "test" acima faz o mesmo que only)
  if (u.get('test') === 'exclude') w.push('NOT s.is_test'); else if (u.get('test') === 'only') w.push('s.is_test');
  const limit = Math.min(500, Math.max(1, Number(u.get('limit')) || 300)), offset = Math.max(0, Number(u.get('offset')) || 0);
  const rows = await all(`SELECT s.id, s.gateway, s.status, s.amount, s.currency, s.campaign_id, s.adgroup_id, s.ad_id, s.utm, s.sold_at, s.received_at, s.event_sent, s.raw,
      s.is_test, s.test_source, s.event_at, s.event_status, s.event_error,
      COALESCE(c.name, n.campaign_name) AS campaign_name, COALESCE(g.name, n.adgroup_name) AS adgroup_name,
      COALESCE(c.advertiser_id, g.advertiser_id, n.advertiser_id) AS advertiser_id, a.name AS account, ${OUTSIDE} AS outside
    ${SALES_FROM} LEFT JOIN accounts a ON a.workspace_id = s.workspace_id AND a.advertiser_id = COALESCE(c.advertiser_id, g.advertiser_id, n.advertiser_id)
    WHERE ${w.join(' AND ')} ORDER BY s.sold_at DESC LIMIT ${limit} OFFSET ${offset}`, args);
  send(res, 200, rows.map(({ raw, ...x }) => ({ ...x, product: productOf(raw), source: x.utm?.utm_source || null,
    matched: !!x.adgroup_id && !x.outside, reason: !x.adgroup_id || x.outside ? unattributedReason(x.utm, x.outside) : null })));
});
// Totais do recorte (mesmos filtros da lista, sem a aba) e contagem por aba
r.on('GET', '/api/sales/summary', async (req, res) => {
  const u = qs(req), args = [ws()];
  const w = salesScope(u, args);
  const t = await one(`SELECT count(*)::int AS total,
      count(*) FILTER (WHERE s.status='approved' AND NOT s.is_test)::int AS approved, COALESCE(sum(s.amount) FILTER (WHERE s.status='approved' AND NOT s.is_test), 0) AS approved_amount,
      count(*) FILTER (WHERE s.status='approved' AND NOT s.is_test AND s.adgroup_id IS NOT NULL AND NOT ${OUTSIDE})::int AS attributed,
      count(*) FILTER (WHERE s.status='approved' AND NOT s.is_test AND (s.adgroup_id IS NULL OR ${OUTSIDE}))::int AS unattributed,
      COALESCE(sum(s.amount) FILTER (WHERE s.status='approved' AND NOT s.is_test AND (s.adgroup_id IS NULL OR ${OUTSIDE})), 0) AS unattributed_amount,
      count(*) FILTER (WHERE s.status IN ('refunded','chargeback') AND NOT s.is_test)::int AS refunded,
      COALESCE(sum(s.amount) FILTER (WHERE s.status IN ('refunded','chargeback') AND NOT s.is_test), 0) AS refunded_amount,
      count(*) FILTER (WHERE s.status='chargeback' AND NOT s.is_test)::int AS chargeback, COALESCE(sum(s.amount) FILTER (WHERE s.status='chargeback' AND NOT s.is_test), 0) AS chargeback_amount,
      count(*) FILTER (WHERE s.is_test)::int AS test,
      count(*) FILTER (WHERE s.status='approved' AND NOT s.is_test AND s.event_sent)::int AS sent,
      count(*) FILTER (WHERE s.status='approved' AND NOT s.is_test AND s.event_status='error')::int AS event_errors, max(s.received_at) AS last_at
    ${SALES_FROM} WHERE ${w.join(' AND ')}`, args);
  const ev = await getSetting('events', { enabled: false });
  send(res, 200, { ...t, events_on: !!(ev.enabled && ev.pixel_code), last_any: (await one('SELECT max(received_at) AS at FROM sales WHERE workspace_id=$1', [ws()]))?.at || null });
});
r.on('GET', '/api/gateways', async (req, res) => {
  const g = await getSetting('gateways', { list: [] });
  const st = new Map((await all('SELECT gateway, count(*)::int AS n, max(received_at) AS last_at FROM sales WHERE workspace_id=$1 GROUP BY 1', [ws()])).map((x) => [x.gateway, x]));
  send(res, 200, g.list.map((x) => ({ ...x, url: `${config.publicUrl}/webhooks/sales/${x.key}?s=${x.secret}`, sales: st.get(x.key)?.n || 0, last_at: st.get(x.key)?.last_at || null })));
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
// Marcar/desmarcar venda de teste à mão (fica fora de receita, ROI, lucro e regra)
r.on('PATCH', '/api/sales/:id', async (req, res, p) => {
  const b = await readBody(req);
  if (typeof b.is_test !== 'boolean') throw new HttpError(400, 'informe is_test');
  const row = await one(`UPDATE sales SET is_test=$3, test_source='manual' WHERE workspace_id=$1 AND id=$2 RETURNING id, is_test, test_source`, [ws(), p.id, b.is_test]);
  if (!row) throw new HttpError(404, 'venda não encontrada');
  await logEvent('info', 'vendas', `${b.is_test ? 'marcou como teste' : 'tirou a marca de teste de'} a venda ${p.id.replace(/^[^:]+:/, '')}`);
  send(res, 200, row);
});
// "Enviar venda de teste": manda uma venda de R$ 1,00 marcada como teste para o próprio link do gateway (confere link e segredo)
r.on('POST', '/api/gateways/:key/test', async (req, res, p) => {
  const g = (await getSetting('gateways', { list: [] })).list.find((x) => x.key === p.key);
  if (!g) throw new HttpError(404, 'gateway não cadastrado');
  const code = `TESTE-${randomId(6).toUpperCase()}`;
  const body = { code, status: 'approved', amount: g.cents ? 100 : 1, currency: g.currency || 'BRL', test: true, kardume_test: true,
    product: { name: 'Venda de teste' }, created_at: new Date().toISOString() };
  let r0, data;
  try {
    r0 = await fetch(`${config.publicUrl}/webhooks/sales/${encodeURIComponent(g.key)}?s=${encodeURIComponent(g.secret)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
    data = await r0.json().catch(() => ({}));
  } catch (e) { throw new HttpError(502, `o link do webhook não respondeu (${e.message})`); }
  if (!r0.ok) throw new HttpError(502, `o link do webhook respondeu ${r0.status}: ${data?.error || 'erro'}`);
  send(res, 200, { ok: true, id: data.id, status: data.status, order: code });
});
// Verificação de UTM dos modelos e lotes (também usada pela tela de Modelos)
r.on('GET', '/api/utm-check', async (req, res) => send(res, 200, await utmCheck()));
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
      await logEvent('warn', 'webhook', `${g.key}: ${e.message}`, 'webhook.erro', { gateway: g.key });
      throw new HttpError(400, e.message);
    }
  });
}, { public: true });

/* ---------------- Regras ---------------- */
r.on('GET', '/api/rules', async (req, res) => {
  const u = qs(req);
  const { settings, decisions, active } = await evaluate();
  const args = [ws()], w = ['ra.workspace_id=$1'];
  if (u.get('before')) { args.push(u.get('before')); w.push(`ra.at < $${args.length}`); }
  const actions = await all(`SELECT ra.*, g.name AS adgroup_name, a.name AS account FROM rule_actions ra LEFT JOIN adgroups g ON g.adgroup_id = ra.adgroup_id LEFT JOIN accounts a ON a.advertiser_id = g.advertiser_id WHERE ${w.join(' AND ')} ORDER BY ra.at DESC LIMIT 200`, args);
  // resumo de hoje e dos últimos 7 dias (dia de São Paulo)
  const days = await all(`SELECT (at AT TIME ZONE 'America/Sao_Paulo')::date::text AS day, action, mode, ok, count(*)::int AS n FROM rule_actions
    WHERE workspace_id=$1 AND at > now() - interval '8 days' GROUP BY 1, 2, 3, 4 ORDER BY 1`, [ws()]);
  const run = await getSetting('rules_run', {});
  const lastSale = await one('SELECT max(received_at) AS at FROM sales WHERE workspace_id=$1', [ws()]);
  send(res, 200, { settings, decisions, active, actions, days, today: dayIn('America/Sao_Paulo'), last_run: run.at || null, last_sale_at: lastSale?.at || null, feature: await hasFeature('rules') });
});
// Simulação com o rascunho da tela (nada é salvo)
r.on('POST', '/api/rules/preview', async (req, res) => {
  const b = await readBody(req), draft = {};
  for (const k of Object.keys(RULE_DEFAULTS)) if (k in b) draft[k] = typeof RULE_DEFAULTS[k] === 'number' ? Number(b[k]) : b[k];
  const { decisions, active } = await evaluate(draft);
  send(res, 200, { decisions, active });
});
r.on('PUT', '/api/rules', async (req, res) => {
  const b = await readBody(req);
  const cur = await getSetting('rules', RULE_DEFAULTS);
  const next = { ...cur };
  for (const k of Object.keys(RULE_DEFAULTS)) if (k in b) next[k] = typeof RULE_DEFAULTS[k] === 'number' ? Number(b[k]) : b[k];
  if (!['notify', 'act'].includes(next.mode)) next.mode = 'notify';
  if (next.mode !== cur.mode || !cur.mode_since) next.mode_since = new Date().toISOString(); // "em modo aviso há N dias"
  if ((next.pause_enabled || next.resume_enabled) && !(await hasFeature('rules'))) throw new HttpError(403, 'a regra automática faz parte dos planos Pro e Escala');
  await setSetting('rules', next);
  await logEvent('info', 'regra', `ajustes da regra alterados: pausar ${next.pause_enabled ? 'ligado' : 'desligado'}, religar ${next.resume_enabled ? 'ligado' : 'desligado'}, modo ${next.mode}`, 'regra.ajustes', { pause: !!next.pause_enabled, resume: !!next.resume_enabled, mode: next.mode });
  send(res, 200, next);
});

/* ---------------- Ajustes ---------------- */
// Frequência de cada aviso por e-mail (mesmos limites do worker) e prévia curta saída dos modelos do servidor
const AVISO_FREQ = { lote: 'quando terminar', regra: 'no máximo 1 por hora', conexao: 'no máximo 1 por dia', catalogo: 'quando a análise terminar', resumo: 'segunda de manhã' };
const AVISO_MODELO = { catalogo: 'catalogo', lote: 'lote_pronto', regra: 'regra', conexao: 'conexao_caiu', resumo: 'resumo' };
const AVISO_EXEMPLO = { catalogo: 'Catálogo de exemplo', aprovados: 48, reprovados: 0, motivos: '', id: 1, lote: 'Lote de exemplo', campanhas: 12, erros: 0, contas: 3, anuncios: 36, modo: 'act', resumo: 'pausou 2 conjuntos', tabela: '', cards: '',
  conexao: 'Business Center principal', desde: '', erro: '', periodo: 'da semana', gasto: 'R$ 0,00', receita: 'R$ 0,00', link: '' };
const plain = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').replace(/ ([.,;:!?])/g, '$1').trim();
function avisoPreviews() {
  return Object.fromEntries(Object.entries(AVISO_MODELO).filter(([, k]) => TEXTOS[k]).map(([a, k]) => {
    const t = TEXTOS[k](AVISO_EXEMPLO);
    return [a, { assunto: t.assunto, titulo: t.titulo, texto: plain(t.corpo).slice(0, 180), botao: t.botao }];
  }));
}
// Só os 4 últimos caracteres do token salvo (para a pessoa reconhecer qual é)
const tokenTail = (enc) => { if (!enc) return null; try { return String(decrypt(enc)).slice(-4); } catch { return null; } };
r.on('GET', '/api/settings', async (req, res) => {
  const ev = await getSetting('events', { enabled: false });
  // última venda enviada ao TikTok (Events API): sales.event_at/event_status (migração 8); sem as colunas, cai para null
  const lastSent = await one(`SELECT max(event_at) AS at FROM sales WHERE workspace_id=$1 AND event_status='sent'`, [ws()]).catch(() => null);
  send(res, 200, {
    telegram: await getSetting('telegram', { enabled: true, chat_id: ws() === 1 ? config.telegram.chatId : '' }),
    telegram_test: await getSetting('telegram_test', null),
    email_test: await getSetting('email_test', null),
    telegram_bot: await botInfo(),
    events: { enabled: !!ev.enabled, pixel_code: ev.pixel_code || '', test_event_code: ev.test_event_code || '', has_token: !!ev.token_enc, token_tail: tokenTail(ev.token_enc), last_sent_at: lastSent?.at || null },
    meta_events: { ...(await getSetting('meta_events', { enabled: false, test_event_code: '' })), connected: !!(await one('SELECT 1 FROM meta_connections WHERE workspace_id=$1 AND NOT revoked LIMIT 1', [ws()])) },
    emails: { on: mailReady(), prefs: await emailPrefs(ws()), labels: AVISOS, freq: AVISO_FREQ, previews: avisoPreviews() },
  });
});
r.on('PUT', '/api/settings', async (req, res) => {
  const b = await readBody(req);
  if (b.emails) await setSetting('emails', Object.fromEntries(Object.keys(AVISOS).map((k) => [k, b.emails[k] !== false])));
  if (b.telegram) await setSetting('telegram', { enabled: b.telegram.enabled !== false, chat_id: String(b.telegram.chat_id || '') });
  if (b.meta_events) await setSetting('meta_events', { enabled: !!b.meta_events.enabled, test_event_code: String(b.meta_events.test_event_code || '').trim().slice(0, 40) });
  if (b.events) {
    const cur = await getSetting('events', {});
    await setSetting('events', {
      enabled: !!b.events.enabled, pixel_code: String(b.events.pixel_code || ''), test_event_code: String(b.events.test_event_code || ''),
      token_enc: b.events.token ? encrypt(b.events.token) : cur.token_enc || null,
    });
  }
  send(res, 200, { ok: true });
});
// E-mail de teste: só para quem pediu (o e-mail do login), no máximo 1 por minuto por conta
r.on('POST', '/api/emails/test', async (req, res) => {
  if (!mailReady()) throw new HttpError(400, 'O envio de e-mail ainda não está ligado no servidor.');
  const c = await loadCtx(req);
  if (!c?.user?.email) throw new HttpError(401, 'Entre de novo para mandar o teste.');
  const last = await getSetting('email_test', null);
  if (last?.at && Date.now() - new Date(last.at).getTime() < 60e3) throw new HttpError(429, 'Espere 1 minuto para mandar outro teste.');
  let ok = true, error = null;
  try { await sendMail(c.user.email, TEXTOS.teste({ nome: String(c.user.name || '').split(' ')[0] })); }
  catch (e) { ok = false; error = e.message; await logEvent('error', 'emails', `e-mail de teste: ${e.message}`, 'emails.falhou', { kind: 'teste' }); }
  await setSetting('email_test', { at: new Date().toISOString(), ok, to: c.user.email });
  send(res, 200, { ok, to: c.user.email, error });
});
r.on('POST', '/api/telegram/test', async (req, res) => {
  const ok = await notify('✅ Teste do Kardume: alertas funcionando.');
  await setSetting('telegram_test', { at: new Date().toISOString(), ok: !!ok });
  send(res, 200, { ok });
});
// Registro: sem filtros devolve os 200 últimos. Filtros: level, source, q (texto), before (id, para "carregar anteriores"), limit (até 1000)
r.on('GET', '/api/events', async (req, res) => {
  const u = new URL(req.url, 'http://x'), sp = u.searchParams;
  const where = ['workspace_id=$1'], args = [ws()];
  const add = (cond, v) => { args.push(v); where.push(cond.replace('?', `$${args.length}`)); };
  if (['error', 'warn', 'info'].includes(sp.get('level'))) add('level=?', sp.get('level'));
  if (sp.get('source')) add('source=?', sp.get('source').slice(0, 40));
  if (sp.get('q')) add('message ILIKE ?', `%${sp.get('q').slice(0, 100).replace(/[%_\\]/g, (c) => `\\${c}`)}%`);
  if (Number(sp.get('before')) > 0) add('id<?', Number(sp.get('before')));
  const limit = Math.min(1000, Math.max(1, Number(sp.get('limit')) || 200));
  send(res, 200, await all(`SELECT * FROM events_log WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT ${limit}`, args));
});
// Resumo do registro: contagem por gravidade e por hora nas últimas 24 h, e as origens que aparecem
r.on('GET', '/api/events/summary', async (req, res) => {
  const rows = await all(`SELECT level, date_trunc('hour', at) AS h, count(*)::int AS n FROM events_log WHERE workspace_id=$1 AND at > now() - interval '24 hours' GROUP BY 1, 2`, [ws()]);
  const now = new Date(); now.setUTCMinutes(0, 0, 0);
  const hours = Array.from({ length: 24 }, (_, i) => ({ at: new Date(now.getTime() - (23 - i) * 36e5).toISOString(), error: 0, warn: 0, info: 0 }));
  const counts = { error: 0, warn: 0, info: 0 };
  for (const r2 of rows) {
    const lv = counts[r2.level] !== undefined ? r2.level : 'info';
    counts[lv] += r2.n;
    const slot = hours.find((x) => new Date(x.at).getTime() === new Date(r2.h).getTime());
    if (slot) slot[lv] += r2.n;
  }
  const sources = await all('SELECT source, count(*)::int AS n FROM events_log WHERE workspace_id=$1 GROUP BY 1 ORDER BY 2 DESC LIMIT 30', [ws()]);
  send(res, 200, { counts, hours, sources });
});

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
