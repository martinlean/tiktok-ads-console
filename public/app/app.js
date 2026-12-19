// Painel do Console TikTok (sem framework). Rotas por hash: #painel, #conexoes, #criativos, #modelos, #massa, #lote/ID, #catalogos, #vendas, #regras, #ajustes
// Tema: escuro é o padrão; a escolha fica neste aparelho
const THEME_KEY = 'kardume-tema';
const getTheme = () => { try { return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'; } catch { return 'dark'; } };
const applyTheme = (t) => { if (t === 'light') document.documentElement.dataset.theme = 'light'; else delete document.documentElement.dataset.theme; };
applyTheme(getTheme());
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const money = (v, cur = 'BRL') => { try { return Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: cur || 'BRL' }); } catch { return Number(v || 0).toFixed(2); } };
const num = (v, d = 0) => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: d, minimumFractionDigits: d });
const when = (d) => (d ? new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
const ago = (d) => { if (!d) return 'nunca'; const s = (Date.now() - new Date(d)) / 1000; return s < 60 ? 'agora' : s < 3600 ? `há ${Math.round(s / 60)} min` : s < 86400 ? `há ${Math.round(s / 3600)} h` : when(d); };
const localDay = (ms = Date.now()) => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 10);
// "Hoje" é o dia de São Paulo informado pelo servidor (o gasto é gravado no fuso da conta)
const today = () => STATUS?.today || localDay();
const daysBefore = (day, n) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };

// Ícones Lucide (ISC), só os usados
const ICONS = {"pencil": "<path d=\"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z\" /> <path d=\"m15 5 4 4\" />", "painel": "<rect width=\"7\" height=\"9\" x=\"3\" y=\"3\" rx=\"1\" /> <rect width=\"7\" height=\"5\" x=\"14\" y=\"3\" rx=\"1\" /> <rect width=\"7\" height=\"9\" x=\"14\" y=\"12\" rx=\"1\" /> <rect width=\"7\" height=\"5\" x=\"3\" y=\"16\" rx=\"1\" />", "conexoes": "<path d=\"M12 22v-5\" /> <path d=\"M15 8V2\" /> <path d=\"M17 8a1 1 0 0 1 1 1v4a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1z\" /> <path d=\"M9 8V2\" />", "criativos": "<path d=\"m12.296 3.464 3.02 3.956\" /> <path d=\"M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3z\" /> <path d=\"M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z\" /> <path d=\"m6.18 5.276 3.1 3.899\" />", "modelos": "<rect width=\"18\" height=\"7\" x=\"3\" y=\"3\" rx=\"1\" /> <rect width=\"9\" height=\"7\" x=\"3\" y=\"14\" rx=\"1\" /> <rect width=\"5\" height=\"7\" x=\"16\" y=\"14\" rx=\"1\" />", "massa": "<path d=\"M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5\" /> <path d=\"M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09\" /> <path d=\"M9 12a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.4 22.4 0 0 1-4 2z\" /> <path d=\"M9 12H4s.55-3.03 2-4c1.62-1.08 5 .05 5 .05\" />", "catalogos": "<path d=\"M16 10a4 4 0 0 1-8 0\" /> <path d=\"M3.103 6.034h17.794\" /> <path d=\"M3.4 5.467a2 2 0 0 0-.4 1.2V20a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6.667a2 2 0 0 0-.4-1.2l-2-2.667A2 2 0 0 0 17 2H7a2 2 0 0 0-1.6.8z\" />", "vendas": "<path d=\"M12 17V7\" /> <path d=\"M16 8h-6a2 2 0 0 0 0 4h4a2 2 0 0 1 0 4H8\" /> <path d=\"M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z\" />", "regras": "<path d=\"M15.914 4a1.5 1.5 0 0 0-2.474-1.561l-9 9A1.5 1.5 0 0 0 5.5 14h4.002a.5.5 0 0 1 .471.666L8.086 20a1.5 1.5 0 0 0 2.475 1.56l9-9A1.5 1.5 0 0 0 18.5 10h-3.997a.5.5 0 0 1-.472-.667z\" />", "ajustes": "<path d=\"M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915\" /> <circle cx=\"12\" cy=\"12\" r=\"3\" />", "sun": "<circle cx=\"12\" cy=\"12\" r=\"4\" /> <path d=\"M12 2v2\" /> <path d=\"M12 20v2\" /> <path d=\"m4.93 4.93 1.41 1.41\" /> <path d=\"m17.66 17.66 1.41 1.41\" /> <path d=\"M2 12h2\" /> <path d=\"M20 12h2\" /> <path d=\"m6.34 17.66-1.41 1.41\" /> <path d=\"m19.07 4.93-1.41 1.41\" />", "moon": "<path d=\"M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401\" />", "logout": "<path d=\"m16 17 5-5-5-5\" /> <path d=\"M21 12H9\" /> <path d=\"M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4\" />", "menu": "<path d=\"M4 5h16\" /> <path d=\"M4 12h16\" /> <path d=\"M4 19h16\" />", "x": "<path d=\"M18 6 6 18\" /> <path d=\"m6 6 12 12\" />", "plus": "<path d=\"M5 12h14\" /> <path d=\"M12 5v14\" />", "download": "<path d=\"M12 15V3\" /> <path d=\"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4\" /> <path d=\"m7 10 5 5 5-5\" />", "copy": "<rect width=\"14\" height=\"14\" x=\"8\" y=\"8\" rx=\"2\" ry=\"2\" /> <path d=\"M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2\" />", "refresh": "<path d=\"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8\" /> <path d=\"M21 3v5h-5\" /> <path d=\"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16\" /> <path d=\"M8 16H3v5\" />", "trash": "<path d=\"M10 11v6\" /> <path d=\"M14 11v6\" /> <path d=\"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6\" /> <path d=\"M3 6h18\" /> <path d=\"M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2\" />", "check": "<circle cx=\"12\" cy=\"12\" r=\"10\" /> <path d=\"m16 9-5.5 5.5L8 12\" />", "alert": "<path d=\"m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3\" /> <path d=\"M12 9v4\" /> <path d=\"M12 17h.01\" />", "error": "<circle cx=\"12\" cy=\"12\" r=\"10\" /> <path d=\"m15 9-6 6\" /> <path d=\"m9 9 6 6\" />", "clock": "<circle cx=\"12\" cy=\"12\" r=\"10\" /> <path d=\"M12 6v6l4 2\" />", "external": "<path d=\"M15 3h6v6\" /> <path d=\"M10 14 21 3\" /> <path d=\"M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6\" />", "search": "<path d=\"m21 21-4.34-4.34\" /> <circle cx=\"11\" cy=\"11\" r=\"8\" />", "wallet": "<path d=\"M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1\" /> <path d=\"M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4\" />", "cart": "<path d=\"m2.05 2.05 1.099-.028a1 1 0 0 1 1.008.815l2.69 14.347A1 1 0 0 0 7.83 18H18\" /> <path d=\"M4.563 5h16.435a1 1 0 0 1 .981 1.204l-1.026 6.226A2 2 0 0 1 18.962 14H6.25\" /> <circle cx=\"18\" cy=\"20\" r=\"2\" /> <circle cx=\"8\" cy=\"20\" r=\"2\" />", "coins": "<path d=\"M13.744 17.736a6 6 0 1 1-7.48-7.48\" /> <path d=\"M15 6h1v4\" /> <path d=\"m6.134 14.768.866-.5 2 3.464\" /> <circle cx=\"16\" cy=\"8\" r=\"6\" />", "trending": "<path d=\"M16 7h6v6\" /> <path d=\"m22 7-8.5 8.5-5-5L2 17\" />", "percent": "<line x1=\"19\" x2=\"5\" y1=\"5\" y2=\"19\" /> <circle cx=\"6.5\" cy=\"6.5\" r=\"2.5\" /> <circle cx=\"17.5\" cy=\"17.5\" r=\"2.5\" />", "unlink": "<path d=\"m11 6 1.5-1.5a5 5 0 0 1 8.415 3.51A5 5 0 0 1 19.5 11.5L18 13\" /> <path d=\"m13 18-1.5 1.5a5 5 0 0 1-8.415-3.51A5 5 0 0 1 4.5 12.5L6 11\" /> <path d=\"M17 20v2\" /> <path d=\"M2 7h2\" /> <path d=\"M20 17h2\" /> <path d=\"M7 2v2\" />", "upload": "<path d=\"M12 3v12\" /> <path d=\"m17 8-5-5-5 5\" /> <path d=\"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4\" />", "link": "<path d=\"m11 6 1.5-1.5a5 5 0 0 1 8.415 3.51A5 5 0 0 1 19.5 11.5L18 13\" /> <path d=\"m13 18-1.5 1.5a5 5 0 0 1-8.415-3.51A5 5 0 0 1 4.5 12.5L6 11\" /> <path d=\"m9 15 6-6\" />", "video": "<path d=\"m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5\" /> <rect x=\"2\" y=\"6\" width=\"14\" height=\"12\" rx=\"2\" />", "package": "<path d=\"M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z\" /> <path d=\"M12 22V12\" /> <polyline points=\"3.29 7 12 12 20.71 7\" /> <path d=\"m7.5 4.27 9 5.15\" />", "info": "<circle cx=\"12\" cy=\"12\" r=\"10\" /> <path d=\"M12 16v-4\" /> <path d=\"M12 8h.01\" />", "chevron": "<path d=\"m9 18 6-6-6-6\" />", "back": "<path d=\"m12 19-7-7 7-7\" /> <path d=\"M19 12H5\" />", "sparkles": "<path d=\"M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z\" /> <path d=\"M20 2v4\" /> <path d=\"M22 4h-4\" /> <circle cx=\"4\" cy=\"20\" r=\"2\" />", "calendar": "<path d=\"M8 2v3\" /> <path d=\"M16 2v3\" /> <rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\" /> <path d=\"M3 9h18\" />", "lock": "<rect width=\"18\" height=\"11\" x=\"3\" y=\"11\" rx=\"2\" ry=\"2\" /> <path d=\"M7 11V7a5 5 0 0 1 10 0v4\" />", "play": "<path d=\"M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z\" />", "eye": "<path d=\"M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0\" /> <circle cx=\"12\" cy=\"12\" r=\"3\" />", "shield": "<path d=\"M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z\" /> <path d=\"m9 12 2 2 4-4\" />", "image": "<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\" ry=\"2\" /> <circle cx=\"9\" cy=\"9\" r=\"2\" /> <path d=\"m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21\" />", "file": "<path d=\"M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z\" /> <path d=\"M14 2v5a1 1 0 0 0 1 1h5\" /> <path d=\"M8 13h2\" /> <path d=\"M14 13h2\" /> <path d=\"M8 17h2\" /> <path d=\"M14 17h2\" />", "pause": "<rect x=\"14\" y=\"3\" width=\"5\" height=\"18\" rx=\"1\" /> <rect x=\"5\" y=\"3\" width=\"5\" height=\"18\" rx=\"1\" />", "users": "<path d=\"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2\" /> <path d=\"M16 3.128a4 4 0 0 1 0 7.744\" /> <path d=\"M22 21v-2a4 4 0 0 0-3-3.87\" /> <circle cx=\"9\" cy=\"7\" r=\"4\" />", "activity": "<path d=\"M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2\" />"};
const ic = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;
const emptyState = (icon, title, text = '', action = '') => `<div class="empty"><div class="ico">${ic(icon, 'lg')}</div><b>${title}</b>${text ? `<p>${text}</p>` : ''}${action ? `<div style="margin-top:8px">${action}</div>` : ''}</div>`;

let STATUS = null;
const view = () => $('#view');

// Cada troca de tela muda ROUTE_GEN: leitura (GET) que volta depois da troca é descartada,
// para uma tela lenta não desenhar por cima da que foi aberta depois. Gravações sempre terminam.
let ROUTE_GEN = 0;
async function api(method, path, body) {
  const gen = ROUTE_GEN;
  const res = await fetch(path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !/^\/api\/(login|signup|account)/.test(path)) { showLogin(); throw new Error(data.error || 'entre no painel'); }
  if (res.status === 402 && location.hash !== '#assinatura') { location.hash = 'assinatura'; throw new Error(data.error || 'assinatura vencida'); }
  if (!res.ok) throw new Error(data.error || `erro ${res.status}`);
  if (method === 'GET' && gen !== ROUTE_GEN) return new Promise(() => {});
  return data;
}
function toast(text, ms = 3200) {
  const bad = /^Erro/.test(text);
  const t = document.createElement('div'); t.className = `toast${bad ? ' err' : ''}`; t.innerHTML = `${ic(bad ? 'error' : 'check')}<span></span>`; t.lastChild.textContent = text;
  document.body.append(t); setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, ms);
}
async function run(btn, fn) {
  const old = btn?.innerHTML, w = btn?.offsetWidth;
  if (btn) { btn.disabled = true; btn.style.minWidth = `${w}px`; btn.innerHTML = '<span class="spin"></span>'; }
  try { return await fn(); } catch (e) { toast(`Erro: ${e.message}`, 6000); } finally { if (btn && btn.isConnected) { btn.disabled = false; btn.innerHTML = old; btn.style.minWidth = ''; } }
}
async function download(method, path, body, filename) {
  const res = await fetch(path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `erro ${res.status}`);
  const a = document.createElement('a'); a.href = URL.createObjectURL(await res.blob()); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function copy(text) { await navigator.clipboard.writeText(text); toast('Copiado'); }

const NAV = [
  ['Visão geral', [['painel', 'painel', 'Painel'], ['campanhas', 'activity', 'Campanhas'], ['vendas', 'vendas', 'Vendas']]],
  ['Anúncios', [['massa', 'massa', 'Subir em massa'], ['modelos', 'modelos', 'Modelos'], ['criativos', 'criativos', 'Criativos'], ['regras', 'regras', 'Regras']]],
  ['Catálogo', [['catalogos', 'catalogos', 'Catálogos'], ['midia', 'image', 'Mídia']]],
  ['Conta', [['conexoes', 'conexoes', 'Conexões'], ['assinatura', 'wallet', 'Assinatura'], ['ajustes', 'ajustes', 'Ajustes']]],
];
let ME = null;
// Plataforma escolhida no topo do menu (TikTok ou Meta): filtra modelos, contas e lotes. Lembrada neste navegador.
const PLAT = () => { try { return localStorage.getItem('kd-plat') === 'meta' ? 'meta' : 'tiktok'; } catch { return 'tiktok'; } };
const PLAT_NAME = () => (PLAT() === 'meta' ? 'a Meta' : 'o TikTok');
const setPlat = (p) => { try { localStorage.setItem('kd-plat', p === 'meta' ? 'meta' : 'tiktok'); } catch { /* sem armazenamento */ } $$('[data-plat]').forEach((b) => { const on = b.dataset.plat === PLAT(); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); };
// Plataforma da tela aberta (ex.: um lote da Meta) vale mais que a do menu; route() zera a cada troca de tela
let PCTX = null;
const PNAME = () => ((PCTX ?? PLAT()) === 'meta' ? 'Meta' : 'TikTok');
const PW = (k) => ({ do: ['do TikTok', 'da Meta'], no: ['no TikTok', 'na Meta'], o: ['o TikTok', 'a Meta'], O: ['O TikTok', 'A Meta'], pelo: ['pelo TikTok', 'pela Meta'], ao: ['ao TikTok', 'à Meta'] })[k][PNAME() === 'Meta' ? 1 : 0];
const platSwitch = () => `<div class="platsw" role="group" aria-label="Plataforma">${[['tiktok', 'TikTok'], ['meta', 'Meta']].map(([k, l]) => `<button type="button" data-plat="${k}" class="${PLAT() === k ? 'on' : ''}" aria-pressed="${PLAT() === k}">${l}</button>`).join('')}</div>`;
const navGroups = () => (ME?.user?.is_admin ? [...NAV, ['Administração', [['admin', 'shield', 'Clientes e planos']]]] : NAV);
const BRAND = `<div class="brand"><span class="logo"></span><div>Kardume<small>Escala no TikTok Ads</small></div></div>`;

// Barra de baixo no celular: as telas do dia a dia + "Mais" (folha com o resto do menu)
const MOBILE_TABS = () => {
  const has = (k) => navGroups().some(([, l]) => l.some(([x]) => x === k));
  return has('campanhas') ? ['painel', 'campanhas', 'massa', 'vendas'] : ['painel', 'vendas', 'massa', 'catalogos'];
};
const TAB_LABEL = { massa: 'Subir' };
function shell() {
  const navItem = (k) => navGroups().flatMap(([, l]) => l).find(([x]) => x === k);
  const tabs = MOBILE_TABS().map(navItem).filter(Boolean);
  const who = esc(initials(ME?.user?.name || ME?.user?.email || '?'));
  document.body.innerHTML = `<div class="topbar">${BRAND}<button class="btn icon ghost" id="mSearch" aria-label="Buscar">${ic('search', 'lg')}</button><button class="avatar sm" id="mWho" aria-label="Conta e mais opções">${who}</button></div>
  <div class="shell"><aside>${BRAND}${platSwitch()}<button class="searchbtn" id="palBtn">${ic('search')}<span>Buscar</span><kbd>${/Mac/.test(navigator.platform) ? '⌘' : 'Ctrl'} K</kbd></button>
  ${navGroups().map(([g, items]) => `<div class="navgroup">${g}</div>${items.map(([k, i, l]) => `<a class="nav" href="#${k}" data-nav="${k}">${ic(i)}${l}</a>`).join('')}`).join('')}
  <div class="foot"><a class="plancard" href="#assinatura" id="planInfo"></a><div class="envcard" id="envInfo"></div>
  <div class="who"><span class="avatar sm">${who}</span><div><b>${esc(ME?.user?.name || '')}</b><small>${esc(ME?.user?.email || '')}</small></div><a href="#" class="logout" id="themeBtn" data-theme-btn title="Trocar tema" aria-label="Trocar entre tema claro e escuro">${ic(getTheme() === 'light' ? 'moon' : 'sun')}</a><a href="#" class="logout" id="logout" data-logout title="Sair" aria-label="Sair">${ic('logout')}</a></div></div></aside>
  <main id="view"></main></div>
  <nav class="tabbar" aria-label="Navegação principal">${tabs.map(([k, i, l]) => `<a href="#${k}" data-nav="${k}" class="${k === 'massa' ? 'hot' : ''}"><span>${ic(i)}</span>${TAB_LABEL[k] || l}</a>`).join('')}<button type="button" id="moreBtn" data-nav="__mais" aria-haspopup="dialog"><span>${ic('more')}</span>Mais</button></nav>
  <div class="sheet" id="more" role="dialog" aria-modal="true" aria-label="Mais opções" hidden><div class="sheet-grab"></div>${platSwitch()}
    ${navGroups().map(([g, items]) => { const rest = items.filter(([k]) => !MOBILE_TABS().includes(k)); return rest.length ? `<div class="navgroup">${g}</div><div class="sheet-grid">${rest.map(([k, i, l]) => `<a href="#${k}" data-nav="${k}">${ic(i)}<span>${l}</span></a>`).join('')}</div>` : ''; }).join('')}
    <div class="sheet-foot"><span class="dot ok" id="moreDot"></span><div><b>${esc(ME?.workspace?.name || '')}</b><small id="moreEnv"></small></div><button class="btn icon ghost" data-theme-btn aria-label="Trocar tema">${ic(getTheme() === 'light' ? 'moon' : 'sun')}</button><button class="btn icon ghost" data-logout aria-label="Sair">${ic('logout')}</button></div>
  </div><div class="scrim" id="scrim"></div><div id="progress"></div>`;
  $$('[data-plat]').forEach((b) => (b.onclick = () => { if (b.dataset.plat === PLAT()) return; setPlat(b.dataset.plat); toast(b.dataset.plat === 'meta' ? 'Mostrando a Meta (Facebook e Instagram)' : 'Mostrando o TikTok'); route(); }));
  $$('[data-theme-btn]').forEach((b) => (b.onclick = (e) => { e.preventDefault(); const t = getTheme() === 'light' ? 'dark' : 'light'; try { localStorage.setItem(THEME_KEY, t); } catch {} applyTheme(t); $$('[data-theme-btn]').forEach((x) => (x.innerHTML = ic(t === 'light' ? 'moon' : 'sun'))); }));
  $$('[data-logout]').forEach((b) => (b.onclick = async (e) => { e.preventDefault(); await api('POST', '/api/logout'); location.reload(); }));
  const sheet = (open) => { $('#more').hidden = !open; document.body.classList.toggle('nav-open', open); $('#moreBtn').classList.toggle('on', open); if (open) $('#moreEnv').textContent = $('#envInfo')?.innerText.replace(/\n+/g, ' · ') || ''; };
  $('#moreBtn').onclick = () => sheet($('#more').hidden);
  $('#mWho').onclick = () => sheet(true);
  $('#more').onclick = (e) => { if (e.target.closest('a')) sheet(false); };
  $('#mSearch').onclick = () => palette();
  $('#palBtn').onclick = () => { sheet(false); palette(); };
  $('#scrim').onclick = () => sheet(false);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#more')?.hidden) sheet(false); });
  // tabelas largas rolam de lado dentro do cartão (no celular)
  new MutationObserver(() => $$('#view table').forEach((t) => { if (!t.parentElement.classList.contains('tbl')) { const w = document.createElement('div'); w.className = 'tbl'; t.before(w); w.append(t); } }))
    .observe(document.body, { childList: true, subtree: true });
}

const initials = (s) => String(s).replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';

// Entrar / criar conta (7 dias grátis)
// Tela de entrada em duas colunas: formulário à esquerda, quadro do produto (subir em massa) à direita. No celular só o formulário.
const AUTH_ROWS = Array.from({ length: 12 }, (_, i) => 4 + i * 21);
const AUTH_TH = [0, 1, 2, 3, 1, 0, 3, 2, 4, 1, 0, 3];
const authFan = () => {
  const W = 400, hub = 128, rowL = 246, end = rowL - 6, cy = 128;
  const paths = AUTH_ROWS.map((y) => `M${hub} ${cy} C ${hub + 50} ${cy}, ${hub + 64} ${y + 10}, ${end} ${y + 10}`);
  return `<div class="af" style="width:${W}px">
  <div class="af-th">${AUTH_TH.map((g) => `<i class="af-g${g}"></i>`).join('')}</div>
  <span class="af-cap mono">24 vídeos · 9:16</span>
  <svg width="${W}" height="256" viewBox="0 0 ${W} 256" aria-hidden="true">${paths.map((d) => `<path class="af-flow" d="${d}"/>`).join('')}<circle cx="${hub}" cy="${cy}" r="4" class="af-hub"/><circle cx="${hub}" cy="${cy}" r="9" class="af-ring"/></svg>
  ${paths.map((d, i) => `<i class="af-dot" style="offset-path:path('${d}');animation-delay:${(i * 0.14).toFixed(2)}s"></i>`).join('')}
  ${AUTH_ROWS.map((y, i) => `<div class="af-row" style="left:${rowL}px;top:${y}px"><span><i class="af-sw af-s${[0, 0, 1, 1, 2, 2, 2, 3, 3, 4, 4, 0][i]}"></i>Conta ${String(i + 1).padStart(2, '0')}</span><span class="af-chk" style="animation-delay:${(i * 0.14).toFixed(2)}s"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3 3 7-7"/></svg></span></div>`).join('')}
</div>`;
};
const authSide = (signup) => `<div class="auth-side"><div class="auth-side-in">
  <div class="af-card" role="img" aria-label="Exemplo: 24 vídeos sendo enviados para 12 contas de anúncio de uma vez">
    <div class="af-head"><div><b>Subir em massa</b><span>24 vídeos para 12 contas, de uma vez</span></div><span class="af-pill mono"><i></i>288 anúncios</span></div>
    <div class="af-box">${authFan()}</div>
  </div>
  <ul class="auth-points">
    <li>${ic('check')}<span><b>Vários BCs, um login.</b> Todas as contas de anúncio na mesma tela.</span></li>
    <li>${ic('check')}<span><b>Tudo nasce pausado.</b> Você confere antes de gastar um real.</span></li>
    <li>${ic('check')}<span><b>Gasto × vendas por campanha.</b> Vendas atribuídas por UTM, sem planilha.</span></li>
  </ul>
  ${signup ? `<p class="auth-trial">${ic('sparkles')}<span>7 dias grátis do plano Pro. Sem cartão.</span></p>` : ''}
</div></div>`;
const authShell = (inner, { side = true, signup = false, foot = '' } = {}) => `<div class="auth${side ? '' : ' solo'}">
  <div class="auth-main"><div class="auth-card">
    <a class="auth-brand" href="/" aria-label="Kardume, página inicial"><img src="/app/mark.svg" alt="" width="32" height="32"><span>Kardume</span></a>
    ${inner}
    ${foot}
  </div></div>
  ${side ? authSide(signup) : ''}
</div>`;
function showLogin(mode = /criar|cadastro/.test(location.hash) ? 'signup' : 'login') {
  const signup = mode === 'signup';
  document.body.innerHTML = authShell(`
  <h1>${signup ? 'Criar sua conta' : 'Entrar no console'}</h1><p class="auth-lead">${signup ? '7 dias grátis com tudo do plano Pro. Sem cartão.' : 'Escale no TikTok Ads em todas as suas contas.'}</p>
  <div class="auth-tabs" role="group" aria-label="Entrar ou criar conta"><button type="button" data-m="login" class="${signup ? '' : 'on'}" aria-pressed="${!signup}">Entrar</button><button type="button" data-m="signup" class="${signup ? 'on' : ''}" aria-pressed="${signup}">Criar conta</button></div>
  <form id="lf" class="auth-form">
    ${signup ? `<label>Seu nome<input id="nm" autocomplete="name" required></label><label><span>Empresa <span class="opt">opcional</span></span><input id="co" autocomplete="organization"></label>` : ''}
    <label>E-mail<input type="email" id="em" autocomplete="email" required ${signup ? '' : 'autofocus'}></label>
    <label><span class="lbl-row">Senha${signup ? ' <span class="opt">8 ou mais caracteres</span>' : '<a href="#esqueci" id="forgot">Esqueci a senha</a>'}</span><input type="password" id="pw" minlength="${signup ? 8 : 1}" required autocomplete="${signup ? 'new-password' : 'current-password'}"></label>
    <button class="btn primary auth-go">${signup ? 'Começar teste grátis' : 'Entrar'}${ic('chevron')}</button><p class="auth-err" id="lerr" role="alert"></p>
    ${signup ? '<p class="auth-legal">Ao criar a conta você aceita os <a href="/terms" target="_blank">termos</a> e a <a href="/privacy" target="_blank">política de privacidade</a>.</p>' : ''}
  </form>`, { signup, foot: '<p class="auth-foot"><a href="/precos">Ver planos e preços</a></p>' });
  $$('[data-m]').forEach((b) => (b.onclick = () => { history.replaceState(null, '', b.dataset.m === 'signup' ? '#criar' : '#'); showLogin(b.dataset.m); }));
  if (signup) $('#nm').focus();
  $('#forgot') && ($('#forgot').onclick = (e) => { e.preventDefault(); history.replaceState(null, '', '#esqueci'); showForgot($('#em').value); });
  $('#lf').onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.submitter; btn.disabled = true;
    try {
      if (signup) await api('POST', '/api/signup', { name: $('#nm').value, company: $('#co').value, email: $('#em').value, password: $('#pw').value });
      else await api('POST', '/api/login', { email: $('#em').value, password: $('#pw').value });
      if (/criar/.test(location.hash)) history.replaceState(null, '', '#painel');
      start();
    } catch (err) { $('#lerr').textContent = err.message; btn.disabled = false; }
  };
}

// Esqueci a senha: pede o link por e-mail (ou mostra o contato do suporte, se o envio não estiver ligado)
const authCard = (inner) => { document.body.innerHTML = authShell(inner, { foot: '<p class="auth-foot"><a href="#" id="toLogin">Voltar para entrar</a></p>' }); $('#toLogin').onclick = (e) => { e.preventDefault(); history.replaceState(null, '', '#'); showLogin('login'); }; };
async function showForgot(email = '') {
  const info = await api('GET', '/api/password/info').catch(() => ({ mail: false }));
  if (!info.mail) {
    authCard(`<span class="auth-ico">${ic('lock')}</span><h1>Esqueceu a senha?</h1><p class="auth-lead">Fale com o suporte${info.contact ? ` em <a href="mailto:${esc(info.contact)}">${esc(info.contact)}</a>` : ''} pelo e-mail da sua conta. Mandamos um link para você criar uma senha nova.</p>`);
    return;
  }
  authCard(`<span class="auth-ico">${ic('lock')}</span><h1>Esqueceu a senha?</h1><p class="auth-lead">Digite o e-mail da conta. Mandamos um link para criar uma senha nova (vale 1 hora).</p>
  <form id="ff" class="auth-form"><label>E-mail<input type="email" id="em" autocomplete="email" required value="${esc(email)}"></label>
  <button class="btn primary auth-go">Enviar link${ic('chevron')}</button><p class="auth-err" id="lerr" role="alert"></p></form>`);
  $('#em').focus();
  $('#ff').onsubmit = async (e) => {
    e.preventDefault(); const btn = e.submitter; btn.disabled = true; const em = $('#em').value;
    try {
      await api('POST', '/api/password/forgot', { email: em });
      authCard(`<span class="auth-ico ok">${ic('check')}</span><h1>Confira seu e-mail</h1><p class="auth-lead">Se existir uma conta com <b>${esc(em)}</b>, o link chega em alguns minutos. Olhe também o spam.</p>`);
    } catch (err) { $('#lerr').textContent = err.message; btn.disabled = false; }
  };
}
// Link do e-mail: #redefinir/<token>
async function showReset(token) {
  let who;
  try { who = await api('POST', '/api/password/check', { token }); } catch (err) {
    authCard(`<span class="auth-ico err">${ic('clock')}</span><h1>Link vencido</h1><p class="auth-lead">${esc(err.message)}</p><a class="btn primary auth-go" href="#esqueci" id="again">Pedir outro link${ic('chevron')}</a>`);
    $('#again').onclick = (e) => { e.preventDefault(); history.replaceState(null, '', '#esqueci'); showForgot(); };
    return;
  }
  authCard(`<span class="auth-ico">${ic('lock')}</span><h1>Senha nova</h1><p class="auth-lead">Para <b>${esc(who.email)}</b>. Depois de salvar, os outros aparelhos saem da conta.</p>
  <form id="rf" class="auth-form"><input type="email" autocomplete="username" value="${esc(who.email)}" hidden>
  <label><span class="lbl-row">Senha nova <span class="opt">8 ou mais caracteres</span></span><input type="password" id="pw" minlength="8" required autocomplete="new-password"></label>
  <label>Repita a senha<input type="password" id="pw2" minlength="8" required autocomplete="new-password"></label>
  <button class="btn primary auth-go">Salvar e entrar${ic('chevron')}</button><p class="auth-err" id="lerr" role="alert"></p></form>`);
  $('#pw').focus();
  $('#rf').onsubmit = async (e) => {
    e.preventDefault(); const btn = e.submitter;
    if ($('#pw').value !== $('#pw2').value) { $('#lerr').textContent = 'as senhas não são iguais'; return; }
    btn.disabled = true;
    try { await api('POST', '/api/password/reset', { token, password: $('#pw').value }); history.replaceState(null, '', '#painel'); start(); }
    catch (err) { $('#lerr').textContent = err.message; btn.disabled = false; }
  };
}

const ROUTES = {};
// tabela larga rola dentro do cartão (no celular) em vez de empurrar a página
function wrapTables(root = document) {
  $$('.card table', root).forEach((t) => { if (t.parentElement.classList.contains('tbl')) return; const w = document.createElement('div'); w.className = 'tbl'; t.before(w); w.append(t); });
}
new MutationObserver(() => wrapTables()).observe(document.documentElement, { childList: true, subtree: true });
async function route() {
  ROUTE_GEN++;
  PCTX = null;
  const [name, arg] = (location.hash.slice(1) || 'painel').split(/[/?]/);
  $$('[data-nav]').forEach((a) => a.classList.toggle('on', a.dataset.nav === name || (name === 'lote' && a.dataset.nav === 'massa')));
  document.body.classList.remove('nav-open'); if ($('#more')) { $('#more').hidden = true; $('#moreBtn').classList.toggle('on', !MOBILE_TABS().includes(name === 'lote' ? 'massa' : name)); }
  const changed = !view().children.length || view().dataset.route !== name;
  if (changed) { view().classList.remove('enter'); view().innerHTML = SKELETON; }
  view().dataset.route = name;
  document.body.classList.add('loading-route');
  try { await (ROUTES[name] || ROUTES.painel)(arg); } catch (e) { view().innerHTML = `<div class="card err-t">Erro: ${esc(e.message)}</div>`; }
  document.body.classList.remove('loading-route');
  planNotice(name);
  if (changed) { window.scrollTo(0, 0); animateIn(); }
}

// Aviso antes de acabar: teste grátis nos 3 últimos dias, plano pago nos 5 últimos
function planNotice(name) {
  const a = ME?.access; $('#planNotice')?.remove();
  if (!a || !a.ok || name === 'assinatura' || ME.user?.is_admin && ME.workspace?.id !== ME.user?.own_workspace) return;
  const soon = a.state === 'trial' ? a.days_left <= 3 : a.state === 'paid' ? a.days_left <= 5 : false;
  const key = `kardume-aviso-${new Date().toISOString().slice(0, 10)}`;
  if (!soon || localStorage.getItem(key)) return;
  const d = a.days_left, when = d <= 0 ? 'hoje' : d === 1 ? 'amanhã' : `em ${d} dias`;
  const el = document.createElement('div'); el.id = 'planNotice'; el.className = 'plan-notice';
  el.innerHTML = `<span class="pn-ico">${ic('clock')}</span><div><b>${a.state === 'trial' ? `Seu teste grátis termina ${when}` : `Seu plano vence ${when}`}</b>
    <span>${a.state === 'trial' ? 'Escolha um plano para não parar as subidas e a regra automática. Suas contas, catálogos e lotes continuam guardados.' : 'Renove para manter a regra automática e o painel funcionando sem pausa.'}</span></div>
    <a class="btn sm primary" href="#assinatura">${ic('wallet')}${a.state === 'trial' ? 'Ver planos' : 'Renovar'}</a><button class="btn sm ghost icon" aria-label="Fechar aviso">${ic('x')}</button>`;
  el.querySelector('button').onclick = () => { localStorage.setItem(key, '1'); el.remove(); };
  view().prepend(el);
}
const SKELETON = '<div class="skeleton" aria-busy="true"><div class="sk h"></div><div class="row4"><div class="sk"></div><div class="sk"></div><div class="sk"></div><div class="sk"></div></div><div class="sk big"></div></div>';
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// entrada da página: cascata via CSS (.enter) + contagem dos números dos indicadores
function animateIn() {
  const v = view(); if (reduced()) return;
  void v.offsetWidth; v.classList.add('enter');
  clearTimeout(animateIn.t); animateIn.t = setTimeout(() => v.classList.remove('enter'), 1400);
  $$('.kpi .v', v).forEach(countUp);
}
function countUp(el) {
  if (el.children.length) return;
  const txt = el.textContent, m = txt.match(/-?\d[\d.]*(,\d+)?/);
  if (!m) return;
  const dec = m[1] ? m[1].length - 1 : 0, target = Number(m[0].replace(/\./g, '').replace(',', '.'));
  if (!isFinite(target) || target === 0) return;
  const fmt = (n) => txt.slice(0, m.index) + n.toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + txt.slice(m.index + m[0].length);
  const t0 = performance.now(), dur = 900;
  const step = (now) => { const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 4); el.textContent = fmt(target * e); if (k < 1) requestAnimationFrame(step); else el.textContent = txt; };
  requestAnimationFrame(step);
}

async function start() {
  const hm = location.hash.match(/^#redefinir\/(.+)$/);
  if (hm) return showReset(decodeURIComponent(hm[1]));
  ME = await api('GET', '/api/me');
  if (!ME.user) return location.hash === '#esqueci' ? showForgot() : showLogin();
  shell();
  paintPlan();
  if (!ME.access.ok && !ME.user.is_admin) { location.hash = 'assinatura'; window.onhashchange = route; STATUS = {}; return route(); }
  STATUS = await api('GET', '/api/status');
  const env = STATUS.simulator ? ['warn', 'Simulador da API', 'nada vai ao TikTok'] : STATUS.tiktok ? ['ok', 'TikTok conectado', `${STATUS.accounts} conta(s) · ${STATUS.connections} conexão(ões)`] : ['', 'App do TikTok pendente', 'catálogos funcionam sem a API'];
  $('#envInfo').innerHTML = `<span class="dot ${env[0]}"></span><div><b>${env[1]}</b>${env[2]}</div>`;
  window.onhashchange = route;
  route();
}

// Plano no rodapé do menu e aviso quando o admin está no espaço de um cliente
function paintPlan() {
  const a = ME.access, el = $('#planInfo');
  const label = a.state === 'internal' ? 'Plano interno' : a.state === 'trial' ? `Teste · ${a.days_left} dia${a.days_left === 1 ? '' : 's'}` : a.state === 'paid' ? `Plano ${ME.plan.name} · ${a.days_left} dias` : a.state === 'blocked' ? 'Acesso bloqueado' : a.reason === 'teste grátis terminou' ? 'Teste encerrado' : 'Assinatura vencida';
  const tone = a.ok ? (a.state === 'trial' || a.days_left <= 5 ? 'warn' : 'ok') : 'err';
  el.innerHTML = `<span class="dot ${tone}"></span><div><b>${esc(ME.workspace.name)}</b>${label}</div>${a.state === 'internal' ? '' : `<span class="tag ${a.ok && a.state === 'paid' ? '' : 'accent'}">${a.ok && a.state === 'paid' ? 'Plano' : 'Assinar'}</span>`}`;
  $('#wsbar')?.remove();
  if (ME.user.is_admin && ME.workspace.id !== ME.user.own_workspace) {
    const bar = document.createElement('div'); bar.id = 'wsbar'; bar.className = 'wsbar';
    bar.innerHTML = `${ic('eye')}<span>Você está vendo o espaço de <b>${esc(ME.workspace.name)}</b></span><button class="btn sm">Voltar ao meu</button>`;
    bar.querySelector('button').onclick = async () => { await api('POST', `/api/admin/workspaces/${ME.user.own_workspace}/enter`); location.hash = 'admin'; location.reload(); };
    document.body.append(bar);
  }
}

// Janela (modal) e painel lateral (drawer) com <dialog>: Esc fecha, fundo escurece, foco fica dentro.
function dialogBox(kind, title, html, footer, init) {
  const d = document.createElement('dialog');
  d.className = kind;
  d.innerHTML = `<div class="dlg-head"><h2>${title}</h2><button class="btn icon ghost" data-x aria-label="Fechar">${ic('x')}</button></div>
    <div class="dlg-body">${html}</div>${footer ? `<div class="dlg-foot"><button class="btn ghost" data-x>Cancelar</button>${footer}</div>` : ''}`;
  document.body.append(d);
  const close = d.close.bind(d);
  d.close = () => { if (!d.open) return; d.classList.add('closing'); setTimeout(() => { close(); d.remove(); }, 220); };
  d.addEventListener('cancel', (e) => { e.preventDefault(); d.close(); });
  d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-x]')) d.close(); });
  d.showModal();
  init?.(d);
  return d;
}
const modal = (t, h, f, i) => dialogBox('modal', t, h, f, i);
const drawer = (t, h, f, i) => dialogBox('drawer', t, h, f, i);

// Minigráfico de tendência dentro dos indicadores
function spark(values, color = 'var(--s1)') {
  const v = values.map(Number), max = Math.max(...v, 0), min = Math.min(...v, 0), W = 120, H = 34;
  if (v.length < 2) return '';
  const x = (i) => (i * W) / (v.length - 1), y = (n) => (max === min ? H - 3 : 3 + (1 - (n - min) / (max - min)) * (H - 6));
  const d = v.map((n, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(n).toFixed(1)}`).join('');
  const id = `sp${Math.random().toString(36).slice(2, 7)}`;
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".25"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
    <path d="${d}L${W} ${H}L0 ${H}Z" fill="url(#${id})"/><path class="draw" pathLength="1" d="${d}" fill="none" stroke="${color}" stroke-width="1.6" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

// Paleta de comandos (Ctrl/⌘ + K): telas (inclusive admin), ações, catálogos, lotes, modelos e clientes (admin)
const PAL_RECENT = 'kardume-busca-recentes';
const GO_KEYS = { painel: 'P', campanhas: 'C', vendas: 'V', massa: 'S', modelos: 'M', catalogos: 'L', regras: 'R', ajustes: 'A' };
async function palette() {
  if ($('dialog.palette')) return;
  const pages = navGroups().flatMap(([g, list]) => list.map(([k, i, l]) => ({ l, g, i, go: `#${k}`, sec: 'Ir para', keys: GO_KEYS[k] ? `G ${GO_KEYS[k]}` : '' })));
  const actions = [
    { l: 'Subir campanhas em massa', i: 'plus', go: '#massa', sec: 'Ações', g: 'Ação' },
    { l: 'Novo modelo de campanha', i: 'plus', go: '#modelos/novo', sec: 'Ações', g: 'Ação' },
    { l: 'Novo catálogo', i: 'plus', go: '#catalogos/novo', sec: 'Ações', g: 'Ação' },
    { l: 'Conectar TikTok', i: 'link', go: '/tiktok/connect', sec: 'Ações', g: 'Ação' },
    { l: 'Trocar tema claro/escuro', i: getTheme() === 'light' ? 'moon' : 'sun', run: () => $('[data-theme-btn]')?.click(), sec: 'Ações', g: 'Ação' },
  ];
  const extra = [];
  let recent = []; try { recent = JSON.parse(localStorage.getItem(PAL_RECENT) || '[]'); } catch {}
  const d = dialogBox('palette', `${ic('search')}<input id="pal" placeholder="Ir para telas, catálogos, lotes, ações…" autocomplete="off" aria-label="Buscar"><kbd class="pal-esc">Esc</kbd><button type="button" class="pal-cancel" data-x>Cancelar</button>`, '<div id="palList" class="pal-list" role="listbox"></div>', '');
  d.insertAdjacentHTML('beforeend', `<div class="pal-foot"><span><kbd>↑</kbd><kbd>↓</kbd>mover</span><span><kbd>Enter</kbd>abrir</span><span><kbd>Esc</kbd>fechar</span><span class="pal-any"><kbd>${/Mac/.test(navigator.platform) ? '⌘' : 'Ctrl'} K</kbd>de qualquer tela</span></div>`);
  const inp = $('#pal', d), box = $('#palList', d);
  let sel = 0, shown = [];
  const draw = () => {
    const q = inp.value.trim();
    const match = (x) => fold(`${x.l} ${x.g} ${x.alt || ''}`).includes(fold(q));
    let groups;
    if (!q) {
      const rec = recent.map((r) => [...pages, ...extra].find((x) => x.go === r.go) || r).filter((x) => x.l).slice(0, 4).map((x) => ({ ...x, sec: 'Recentes' }));
      groups = [['Recentes', rec], ['Ações', actions.slice(0, 4)], ['Ir para', pages]];
    } else {
      const ex = extra.filter(match), secs = [...new Set(ex.map((x) => x.sec))];
      groups = [['Ir para', pages.filter(match)], ['Ações', actions.filter(match)], ...secs.map((s) => [s, ex.filter((x) => x.sec === s).slice(0, 6)])];
    }
    groups = groups.filter(([, l]) => l.length);
    shown = groups.flatMap(([, l]) => l);
    sel = Math.min(sel, Math.max(0, shown.length - 1));
    let n = 0;
    box.innerHTML = shown.length ? groups.map(([s, l]) => `<div class="pal-sec">${esc(s)}${q && !['Ir para', 'Ações'].includes(s) ? ` · ${l.length}` : ''}</div>${l.map((x) => { const k = n++; return `<a href="${x.go || '#'}" role="option" class="${k === sel ? 'on' : ''}" data-n="${k}" aria-selected="${k === sel}">${ic(x.i)}<span>${hilite(x.l, q)}</span>${x.keys && !q ? `<kbd>${x.keys}</kbd>` : `<small>${esc(x.g)}</small>`}</a>`; }).join('')}`).join('')
      : `<div class="pal-none"><b>Nada com “${esc(q)}”</b><span>Tente o nome de uma tela, catálogo, lote ou conta.</span></div>`;
    box.querySelector('a.on')?.scrollIntoView({ block: 'nearest' });
  };
  const go = (x) => {
    d.close();
    if (x.go) { recent = [{ l: x.l, g: x.g, i: x.i, go: x.go }, ...recent.filter((r) => r.go !== x.go)].slice(0, 6); try { localStorage.setItem(PAL_RECENT, JSON.stringify(recent)); } catch {} }
    if (x.run) x.run(); else if (x.go.startsWith('#')) location.hash = x.go; else location.href = x.go;
  };
  inp.oninput = () => { sel = 0; draw(); };
  inp.onkeydown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % Math.max(1, shown.length); draw(); }
    if (e.key === 'Enter' && shown[sel]) { e.preventDefault(); go(shown[sel]); }
  };
  box.onclick = (e) => { const a = e.target.closest('a'); if (a) { e.preventDefault(); go(shown[a.dataset.n]); } };
  box.onmousemove = (e) => { const a = e.target.closest('a'); if (a && Number(a.dataset.n) !== sel) { sel = Number(a.dataset.n); $$('a', box).forEach((x) => x.classList.toggle('on', x === a)); } };
  draw(); inp.focus();
  const add = (list) => { extra.push(...list); if (d.open && inp.value.trim()) draw(); };
  api('GET', '/api/catalogs').then((r) => add(r.catalogs.map((c) => ({ l: c.name, g: 'Catálogo', i: 'catalogos', sec: 'Catálogos', go: `#catalogos/${encodeURIComponent(c.catalog_id)}` })))).catch(() => {});
  api('GET', '/api/batches').then((r) => add(r.slice(0, 50).map((b) => ({ l: `Lote #${b.id} · ${b.name}`, alt: b.template, g: 'Lote', i: 'massa', sec: 'Lotes', go: `#lote/${b.id}` })))).catch(() => {});
  api('GET', '/api/templates').then((r) => add(r.map((t) => ({ l: t.name, alt: t.config?.product, g: 'Modelo', i: 'modelos', sec: 'Modelos', go: `#modelos/${t.id}` })))).catch(() => {});
  if (ME?.user?.is_admin) api('GET', '/api/admin/overview').then((r) => add((r.workspaces || []).map((w) => ({ l: w.name, alt: (w.users || []).map((u) => u.email).join(' '), g: 'Cliente', i: 'users', sec: 'Clientes', go: '#admin' })))).catch(() => {});
}
addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && $('#view')) { e.preventDefault(); palette(); return; }
  // atalhos "G + letra" (fora de campos de texto)
  if (e.metaKey || e.ctrlKey || e.altKey || !$('#view') || $('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable) return;
  const k = e.key.toUpperCase();
  if (k === 'G') { palette.g = Date.now(); return; }
  if (palette.g && Date.now() - palette.g < 1200) {
    palette.g = 0;
    const to = Object.entries(GO_KEYS).find(([r, x]) => x === k && navGroups().some(([, l]) => l.some(([n]) => n === r)));
    if (to) { e.preventDefault(); location.hash = to[0]; }
  }
});

/* ======================= Painel ======================= */
// Gráfico de linhas (receita x gasto): 2 séries com cores validadas para daltonismo, grade discreta, dica ao passar o mouse.
function lineChart(series, wide = 1) {
  const W = Math.max(300, Math.round(((view()?.clientWidth || 940) - (innerWidth <= 900 ? 28 : 88)) * (innerWidth > 1100 ? wide : 1) - (innerWidth <= 900 ? 4 : 44))), H = innerWidth <= 900 ? 180 : 220, L = 50, R = 10, T = 14, B = 26;
  const vals = series.flatMap((s) => [Number(s.spend), Number(s.revenue)]);
  const raw = Math.max(1, ...vals);
  const step = (() => { const p = 10 ** Math.floor(Math.log10(raw / 4)); return [1, 2, 2.5, 5, 10].map((m) => m * p).find((x) => raw / x <= 4) || p * 10; })();
  const max = Math.ceil(raw / step) * step;
  const x = (i) => L + (i * (W - L - R)) / Math.max(1, series.length - 1);
  const y = (v) => T + (1 - Number(v) / max) * (H - T - B);
  const path = (k) => series.map((s, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(s[k]).toFixed(1)}`).join('');
  const area = (k) => `${path(k)}L${x(series.length - 1).toFixed(1)} ${y(0)}L${x(0).toFixed(1)} ${y(0)}Z`;
  const short = (v) => (v >= 1000 ? `${num(v / 1000, v % 1000 ? 1 : 0)} mil` : num(v, step < 1 ? 2 : 0));
  const ticks = []; for (let v = 0; v <= max + 1e-9; v += step) ticks.push(v);
  const every = Math.ceil(series.length / Math.max(3, Math.floor(W / 110)));
  const empty = !vals.some((v) => v > 0);
  const id = `c${Math.random().toString(36).slice(2, 7)}`;
  setTimeout(() => {
    const svg = document.getElementById(id); if (!svg) return;
    const tip = svg.nextElementSibling, cross = svg.querySelector('.cross');
    svg.onpointermove = (e) => {
      const r = svg.getBoundingClientRect(), px = ((e.clientX - r.left) / r.width) * W;
      const i = Math.max(0, Math.min(series.length - 1, Math.round(((px - L) / (W - L - R)) * (series.length - 1))));
      const s = series[i];
      cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.style.opacity = 1;
      svg.querySelectorAll('.pt').forEach((c) => { const k = c.dataset.k; c.setAttribute('cx', x(i)); c.setAttribute('cy', y(s[k])); c.style.opacity = 1; });
      tip.innerHTML = `<b>${s.day.slice(8, 10)}/${s.day.slice(5, 7)}</b><div><i style="background:var(--s1);width:8px;height:8px;border-radius:2px"></i><span>Receita</span><span>${money(s.revenue)}</span></div><div><i style="background:var(--s2);width:8px;height:8px;border-radius:2px"></i><span>Gasto</span><span>${money(s.spend)}</span></div>`;
      tip.style.left = `${(x(i) / W) * r.width}px`; tip.style.top = `${(Math.min(y(s.spend), y(s.revenue)) / H) * r.height - 10}px`; tip.style.opacity = 1;
    };
    svg.onpointerleave = () => { tip.style.opacity = 0; cross.style.opacity = 0; svg.querySelectorAll('.pt').forEach((c) => (c.style.opacity = 0)); };
  });
  return `<div class="chart-wrap"><svg id="${id}" class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Receita e gasto por dia">
    <defs><linearGradient id="${id}g" x1="0" x2="0" y1="0" y2="1"><stop offset="0" style="stop-color:var(--s1)" stop-opacity=".22"/><stop offset="1" style="stop-color:var(--s1)" stop-opacity="0"/></linearGradient></defs>
    <g class="grid">${(empty ? [0] : ticks).map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 10}" y="${y(v) + 4}" text-anchor="end">${short(v)}</text>`).join('')}</g>
    ${empty ? `<text x="${(L + W - R) / 2}" y="${(H - B) / 2}" text-anchor="middle" style="font-size:13px;fill:var(--muted)">Sem gasto nem receita no período</text>` : `<path class="area" d="${area('revenue')}" fill="url(#${id}g)"/>`}
    <path class="draw" pathLength="1" d="${path('revenue')}" fill="none" stroke="var(--s1)" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>
    <path class="draw" pathLength="1" d="${path('spend')}" fill="none" stroke="var(--s2)" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>
    <line class="cross" y1="${T}" y2="${H - B}" stroke="var(--line2)" stroke-dasharray="3 3" vector-effect="non-scaling-stroke" style="opacity:0"/>
    <circle class="pt" data-k="revenue" r="4.5" fill="var(--s1)" stroke="var(--panel)" stroke-width="2" vector-effect="non-scaling-stroke" style="opacity:0"/>
    <circle class="pt" data-k="spend" r="4.5" fill="var(--s2)" stroke="var(--panel)" stroke-width="2" vector-effect="non-scaling-stroke" style="opacity:0"/>
    ${series.map((s, i) => (i % every === 0 || i === series.length - 1 ? `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${s.day.slice(8, 10)}/${s.day.slice(5, 7)}</text>` : '')).join('')}
    <rect x="${L}" y="0" width="${W - L - R}" height="${H}" fill="transparent"/>
  </svg><div class="chart-tip"></div></div>`;
}
