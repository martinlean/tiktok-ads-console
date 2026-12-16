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
  ['Visão geral', [['painel', 'painel', 'Painel'], ['vendas', 'vendas', 'Vendas']]],
  ['Anúncios', [['massa', 'massa', 'Subir em massa'], ['modelos', 'modelos', 'Modelos'], ['criativos', 'criativos', 'Criativos'], ['regras', 'regras', 'Regras']]],
  ['Catálogo', [['catalogos', 'catalogos', 'Catálogos'], ['midia', 'image', 'Mídia']]],
  ['Conta', [['conexoes', 'conexoes', 'Conexões'], ['assinatura', 'wallet', 'Assinatura'], ['ajustes', 'ajustes', 'Ajustes']]],
];
let ME = null;
const navGroups = () => (ME?.user?.is_admin ? [...NAV, ['Administração', [['admin', 'shield', 'Clientes e planos']]]] : NAV);
const BRAND = `<div class="brand"><span class="logo"></span><div>Kardume<small>Escala no TikTok Ads</small></div></div>`;

function shell() {
  document.body.innerHTML = `<div class="topbar">${BRAND}<button class="btn icon ghost" id="menuBtn" aria-label="Abrir menu">${ic('menu', 'lg')}</button></div>
  <div class="shell"><aside>${BRAND}<button class="searchbtn" id="palBtn">${ic('search')}<span>Buscar</span><kbd>${/Mac/.test(navigator.platform) ? '⌘' : 'Ctrl'} K</kbd></button>
  ${navGroups().map(([g, items]) => `<div class="navgroup">${g}</div>${items.map(([k, i, l]) => `<a class="nav" href="#${k}" data-nav="${k}">${ic(i)}${l}</a>`).join('')}`).join('')}
  <div class="foot"><a class="plancard" href="#assinatura" id="planInfo"></a><div class="envcard" id="envInfo"></div>
  <div class="who"><span class="avatar sm">${esc(initials(ME?.user?.name || ME?.user?.email || '?'))}</span><div><b>${esc(ME?.user?.name || '')}</b><small>${esc(ME?.user?.email || '')}</small></div><a href="#" class="logout" id="themeBtn" title="Trocar tema" aria-label="Trocar entre tema claro e escuro">${ic(getTheme() === 'light' ? 'moon' : 'sun')}</a><a href="#" class="logout" id="logout" title="Sair" aria-label="Sair">${ic('logout')}</a></div></div></aside>
  <main id="view"></main></div><div class="scrim" id="scrim"></div><div id="progress"></div>`;
  $('#themeBtn').onclick = (e) => { e.preventDefault(); const t = getTheme() === 'light' ? 'dark' : 'light'; try { localStorage.setItem(THEME_KEY, t); } catch {} applyTheme(t); e.currentTarget.innerHTML = ic(t === 'light' ? 'moon' : 'sun'); };
  $('#logout').onclick = async (e) => { e.preventDefault(); await api('POST', '/api/logout'); location.reload(); };
  $('#menuBtn').onclick = () => document.body.classList.toggle('nav-open');
  $('#palBtn').onclick = () => { document.body.classList.remove('nav-open'); palette(); };
  $('#scrim').onclick = () => document.body.classList.remove('nav-open');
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
  const [name, arg] = (location.hash.slice(1) || 'painel').split(/[/?]/);
  $$('[data-nav]').forEach((a) => a.classList.toggle('on', a.dataset.nav === name || (name === 'lote' && a.dataset.nav === 'massa')));
  document.body.classList.remove('nav-open');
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

// Paleta de comandos (Ctrl/⌘ + K): vai para qualquer tela ou catálogo digitando
async function palette() {
  if ($('dialog.palette')) return;
  const items = [
    ...NAV.flatMap(([g, list]) => list.map(([k, i, l]) => ({ l, g, i, go: `#${k}` }))),
    { l: 'Novo catálogo', g: 'Ação', i: 'plus', go: '#catalogos/novo' },
    { l: 'Novo modelo de campanha', g: 'Ação', i: 'plus', go: '#modelos/novo' },
    { l: 'Conectar TikTok', g: 'Ação', i: 'link', go: '/tiktok/connect' },
  ];
  const d = dialogBox('palette', `${ic('search')}<input id="pal" placeholder="Ir para… (telas, catálogos, ações)" autocomplete="off">`, '<div id="palList" class="pal-list"></div>', '');
  const inp = $('#pal', d), box = $('#palList', d);
  let sel = 0, shown = items;
  const draw = () => {
    const q = inp.value.trim().toLowerCase();
    shown = items.filter((x) => !q || `${x.l} ${x.g}`.toLowerCase().includes(q)).slice(0, 12);
    sel = Math.min(sel, Math.max(0, shown.length - 1));
    box.innerHTML = shown.length ? shown.map((x, n) => `<a href="${x.go}" class="${n === sel ? 'on' : ''}" data-n="${n}">${ic(x.i)}<span>${esc(x.l)}</span><small>${esc(x.g)}</small></a>`).join('') : '<p class="small muted" style="padding:14px">Nada encontrado.</p>';
  };
  const go = (x) => { d.close(); if (x.go.startsWith('#')) location.hash = x.go; else location.href = x.go; };
  inp.oninput = () => { sel = 0; draw(); };
  inp.onkeydown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % Math.max(1, shown.length); draw(); }
    if (e.key === 'Enter' && shown[sel]) { e.preventDefault(); go(shown[sel]); }
  };
  box.onclick = (e) => { const a = e.target.closest('a'); if (a) { e.preventDefault(); go(shown[a.dataset.n]); } };
  draw(); inp.focus();
  api('GET', '/api/catalogs').then((r) => { items.push(...r.catalogs.map((c) => ({ l: c.name, g: 'Catálogo', i: 'catalogos', go: `#catalogos/${encodeURIComponent(c.catalog_id)}` }))); if (d.open) draw(); }).catch(() => {});
}
addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && $('#view')) { e.preventDefault(); palette(); } });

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

ROUTES.painel = async () => {
  const state = ROUTES.painel.state ||= { from: today(), to: today(), level: 'campaign', bc: '', acc: '' };
  const fq = `${state.bc ? `&bc=${encodeURIComponent(state.bc)}` : ''}${state.acc ? `&acc=${encodeURIComponent(state.acc)}` : ''}`;
  const [conns, d, events, cats, tpls, batches] = await Promise.all([api('GET', '/api/connections').catch(() => ({ bcs: [], accounts: [] })),api('GET', `/api/overview?from=${state.from}&to=${state.to}&level=${state.level}${fq}`),
    api('GET', '/api/events').catch(() => []), api('GET', '/api/catalogs').catch(() => ({ catalogs: [] })), api('GET', '/api/templates').catch(() => []), api('GET', '/api/batches').catch(() => [])]);
  const t = d.totals;
  const manage = state.level === 'campaign' || state.level === 'adgroup';
  const roi = t.spend > 0 ? t.revenue / t.spend : 0;
  const profit = t.revenue - t.spend;
  const RANGES = [['0', 'Hoje'], ['6', '7 dias'], ['29', '30 dias']];
  const curRange = state.to === today() ? RANGES.find(([n]) => daysBefore(state.to, Number(n)) === state.from)?.[0] : null;
  const ser = d.series;
  const kpi = (icon, label, value, cls = '', hint = '', hero = false, sp = '') => `<div class="kpi${hero ? ' hero' : ''}"><div class="l">${ic(icon)}${label}</div><div class="v ${cls}">${value}</div>${hint ? `<div class="h">${hint}</div>` : ''}${sp}</div>`;
  const cpa = t.sales ? t.spend / t.sales : null;
  const hour = Number(new Date().toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'America/Sao_Paulo' }));
  const hello = hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite';
  const steps = [
    [STATUS.connections > 0, 'Conectar o TikTok', 'autorize os Business Centers', '#conexoes'],
    [STATUS.accounts > 0, 'Escolher as contas de anúncio', `${STATUS.accounts || 0} conta(s) conectada(s)`, '#conexoes'],
    [cats.catalogs.length > 0, 'Montar um catálogo', `${cats.catalogs.length} catálogo(s)`, '#catalogos'],
    [tpls.length > 0, 'Salvar um modelo de campanha', 'orçamento, público, textos e link', '#modelos/novo'],
    [batches.length > 0, 'Subir o primeiro lote', 'tudo nasce pausado', '#massa'],
  ];
  const done = steps.filter((x) => x[0]).length;
  const SRC = { catalogo: 'catalogos', conexoes: 'conexoes', regra: 'regras', regras: 'regras', lote: 'massa', vendas: 'vendas', mcp: 'shield', webhook: 'vendas' };
  view().innerHTML = `<div class="head"><div class="eyebrow">${ic('sparkles')}${hello}</div><h1>Painel</h1><span class="sub">Gasto e vendas atribuídas por UTM · ${t.last_read ? `gasto lido ${ago(t.last_read)}` : 'gasto ainda não lido'}</span>
    <div class="push"><div class="seg">${RANGES.map(([n, l]) => `<button class="btn sm ${curRange === n ? 'primary' : ''}" data-r="${n}">${l}</button>`).join('')}</div>
    <div class="dates">${ic('calendar')}<input type="date" id="from" value="${state.from}"><span>→</span><input type="date" id="to" value="${state.to}"></div></div></div>
  ${scopeBar(conns, state)}
  ${!STATUS.accounts ? `<div class="banner info"><span>Nenhuma conta conectada ainda. Comece por <a href="#conexoes">Conexões</a>.</span></div>` : ''}
  <div class="kpis">
    ${kpi('trending', 'Lucro', money(profit), profit > 0 ? 'ok' : profit < 0 ? 'err' : '', `receita ${money(t.revenue)} − gasto ${money(t.spend)}`, true, spark(ser.map((x) => x.revenue - x.spend), 'var(--accent)'))}
    ${kpi('wallet', 'Gasto', money(t.spend), '', cpa != null ? `${money(cpa)} por venda` : 'sem vendas no período', false, spark(ser.map((x) => x.spend), 'var(--s2)'))}
    ${kpi('coins', 'Receita', money(t.revenue), '', `${ser.length} dias no gráfico`, false, spark(ser.map((x) => x.revenue), 'var(--s1)'))}
    ${kpi('cart', 'Vendas', num(t.sales), '', t.unattributed ? `<span class="warn-t">${num(t.unattributed)} sem atribuição</span>` : 'todas atribuídas')}
    ${kpi('percent', 'ROI', t.spend ? `${num(roi, 2)}×` : '—', roi >= 2 ? 'ok' : t.spend ? 'err' : '', 'receita ÷ gasto')}
  </div>
  <div class="grid2">
    <div class="card"><div class="chart-head"><h2>Receita e gasto</h2><span class="small faint">últimos ${ser.length} dias</span>
      <div class="push legend"><span><i style="background:var(--s1)"></i>Receita</span><span><i style="background:var(--s2)"></i>Gasto</span></div></div>${lineChart(ser, 0.64)}</div>
    ${done < steps.length ? `<div class="card setup"><div class="setup-head"><div><h2>Primeiros passos</h2><span class="small muted">${done ? 'Falta pouco para a primeira subida.' : 'Cinco passos e sua operação está no ar.'}</span></div><span class="setup-count mono" aria-label="${done} de ${steps.length} feitos"><b>${done}</b>/${steps.length}</span></div>
      <div class="setup-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${steps.length}" aria-valuenow="${done}" aria-label="Progresso dos primeiros passos"><i style="width:${(done / steps.length) * 100}%"></i></div>
      <ol class="checklist">${(() => { const next = steps.findIndex((x) => !x[0]); return steps.map(([ok, l, h, go], i) => `<li class="${ok ? 'done' : i === next ? 'next' : ''}"><span class="ck" aria-hidden="true">${ok ? ic('check') : i + 1}</span><span class="ck-t"><b>${l}</b><small>${ok ? 'feito' : h}</small></span>${ok ? '' : `<a class="btn sm ${i === next ? 'primary' : 'ghost'}" href="${go}" aria-label="${i === next ? 'Começar' : 'Abrir'}: ${l}">${i === next ? 'Começar' : 'Abrir'}${ic('chevron')}</a>`}</li>`).join(''); })()}</ol></div>`
    : `<div class="card"><div class="chart-head"><h2>Operação</h2></div><ul class="facts"><li><span>Contas</span><b>${num(STATUS.accounts)}</b></li><li><span>Catálogos</span><b>${num(cats.catalogs.length)}</b></li><li><span>Modelos</span><b>${num(tpls.length)}</b></li><li><span>Lotes</span><b>${num(batches.length)}</b></li></ul></div>`}
  </div>
  <div class="grid2 rev">
    <div class="card"><div class="row" style="margin-bottom:12px"><h2 style="margin:0">Por ${{ bc: 'BC', account: 'conta', campaign: 'campanha', adgroup: 'conjunto' }[state.level]}</h2>
      <div class="push"><div class="seg">${[['bc', 'BC'], ['account', 'Conta'], ['campaign', 'Campanha'], ['adgroup', 'Conjunto']].map(([k, l]) => `<button class="btn sm ${state.level === k ? 'primary' : ''}" data-l="${k}">${l}</button>`).join('')}</div></div></div>
    ${d.rows.length ? `<div class="tbl"><table class="${manage ? 'managed' : ''}"><thead><tr>${manage ? '<th class="tg-h"><span class="sr">Ligado</span></th>' : ''}<th>Nome</th>${manage ? '<th>Orçamento</th>' : ''}${state.level === 'bc' ? '<th class="n">Contas</th>' : state.level !== 'account' && !state.acc ? '<th>Conta</th>' : ''}<th class="n">Gasto</th><th class="n">Vendas</th><th class="n">Receita</th><th class="n">ROI</th><th class="n">Lucro</th><th class="n">Cliques</th>${manage ? '' : state.level === 'bc' ? '' : '<th>Status</th>'}</tr></thead><tbody>
    ${d.rows.map((r) => { const rr = r.spend > 0 ? r.revenue / r.spend : null; return `<tr class="${manage && r.active === false ? 'off' : ''}">${manage ? `<td class="tg-c">${r.advertiser_id && r.active !== null && r.active !== undefined ? `<label class="tgl" title="${r.active ? 'Pausar' : 'Ligar'}"><input type="checkbox" data-tg="${esc(r.id)}" data-adv="${esc(r.advertiser_id)}" data-name="${esc(r.name || r.id)}" ${r.active ? 'checked' : ''} aria-label="${r.active ? 'Pausar' : 'Ligar'} ${esc(r.name || r.id)}"><i></i></label>` : ''}</td>` : ''}<td><b>${esc(r.name || r.id)}</b>${r.id ? `<div class="small mono faint">${esc(r.id)}${r.paused_by_rule ? ' <span class="tag warn">pausado pela regra</span>' : ''}</div>` : ''}</td>${manage ? `<td>${budgetCell(r, state.level)}</td>` : ''}${state.level === 'bc' ? `<td class="n">${num(r.accounts)}</td>` : state.level !== 'account' && !state.acc ? `<td class="muted">${esc(r.account || '')}</td>` : ''}
      <td class="n">${money(r.spend, r.currency)}</td><td class="n">${r.sales}${r.refunds ? ` <span class="muted">(-${r.refunds})</span>` : ''}</td><td class="n">${money(r.revenue)}</td>
      <td class="n"><span class="roi ${rr === null ? '' : rr >= 2 ? 'ok' : 'err'}">${rr === null ? '—' : `${num(rr, 2)}×`}</span></td><td class="n ${r.revenue - r.spend >= 0 ? 'ok-t' : 'err-t'}">${money(r.revenue - r.spend)}</td><td class="n">${num(r.clicks)}</td>
      ${manage ? ''
        : state.level === 'bc' ? '' : `<td>${r.active === true ? '<span class="tag ok">ativo</span>' : r.active === false ? '<span class="tag">pausado</span>' : ''}${r.paused_by_rule ? ' <span class="tag warn">pela regra</span>' : ''}</td>`}</tr>`; }).join('')}
    </tbody></table></div>` : emptyState('activity', 'Sem gasto nem vendas no período', 'Quando as campanhas rodarem, cada uma aparece aqui com gasto, vendas, ROI e lucro.')}</div>
    <div class="card"><div class="chart-head"><h2>Atividade</h2><a class="small faint push" href="#ajustes">ver tudo</a></div>
      ${events.length ? `<ol class="timeline">${events.slice(0, 7).map((e) => `<li class="${e.level === 'error' ? 'err' : e.level === 'warn' ? 'warn' : ''}"><span class="tl-ico">${ic(SRC[e.source] || 'activity')}</span>
        <div><span class="tl-msg">${esc(e.message)}</span><span class="small faint">${ago(e.at)} · ${esc(e.source)}</span></div></li>`).join('')}</ol>` : '<p class="small muted">Nada ainda.</p>'}</div>
  </div>`;
  $('#from').onchange = (e) => { state.from = e.target.value; route(); };
  $('#to').onchange = (e) => { state.to = e.target.value; route(); };
  $$('[data-r]').forEach((b) => (b.onclick = () => { state.to = today(); state.from = daysBefore(state.to, Number(b.dataset.r)); route(); }));
  $$('[data-l]').forEach((b) => (b.onclick = () => { state.level = b.dataset.l; route(); }));
  bindScope(state);
  bindManage(state.level, d.rows);
};

// Orçamento na tabela do Painel: valor clicável; no conjunto de campanha com orçamento único, avisa onde mudar
function budgetCell(r, level) {
  if (!r.advertiser_id) return '';
  if (level === 'adgroup' && r.budget_on === 'campaign') return '<span class="small faint">na campanha</span>';
  if (level === 'campaign' && r.budget_on === 'adgroup') return '<span class="small faint">nos conjuntos</span>';
  const total = r.budget_mode === 'BUDGET_MODE_TOTAL';
  return `<button class="btn sm ghost budget" data-bud="${esc(r.id)}">${r.budget ? `${money(r.budget, r.currency)}<small>${total ? ' total' : '/dia'}</small>` : '<span class="faint">definir</span>'}${ic('pencil')}</button>`;
}
function bindManage(level, rows) {
  if (!['campaign', 'adgroup'].includes(level)) return;
  const nome = level === 'campaign' ? 'campanha' : 'conjunto';
  $$('[data-tg]').forEach((el) => (el.onchange = async () => {
    const on = el.checked, name = el.dataset.name;
    if (on && !confirm(`Ligar ${nome === 'campanha' ? 'a campanha' : 'o conjunto'} "${name}"?\n\nEla volta a entregar e a gastar no TikTok.`)) { el.checked = false; return; }
    el.disabled = true;
    try {
      await api('POST', '/api/status-update', { advertiser_id: el.dataset.adv, level, ids: [el.dataset.tg], status: on ? 'ENABLE' : 'DISABLE' });
      toast(`${nome[0].toUpperCase() + nome.slice(1)} ${on ? 'ligad' : 'pausad'}${nome === 'campanha' ? 'a' : 'o'}`);
      el.closest('label').title = on ? 'Pausar' : 'Ligar'; el.closest('tr')?.classList.toggle('off', !on);
    } catch (e) { el.checked = !on; toast(`Erro: ${e.message}`, 6000); }
    el.disabled = false;
  }));
  $$('[data-bud]').forEach((b) => (b.onclick = () => {
    const r = rows.find((x) => String(x.id) === b.dataset.bud); if (!r) return;
    const total = r.budget_mode === 'BUDGET_MODE_TOTAL';
    modal(`Orçamento ${level === 'campaign' ? 'da campanha' : 'do conjunto'}`, `<p class="small muted" style="margin:0 0 12px"><b style="color:var(--text)">${esc(r.name || r.id)}</b>${r.account ? ` · ${esc(r.account)}` : ''}</p>
      <label>Novo orçamento ${total ? 'total' : 'por dia'} (${esc(r.currency || 'BRL')})<input id="budV" type="number" min="1" step="0.01" inputmode="decimal" value="${r.budget ?? ''}" placeholder="50,00"></label>
      <p class="small faint" style="margin:10px 0 0">Vale na hora no TikTok. Mudanças grandes de uma vez (mais de 30%) podem fazer o TikTok reaprender a entrega; prefira subir aos poucos.${r.spend ? ` Gasto no período: ${money(r.spend, r.currency)}.` : ''}</p>`,
      `<button class="btn primary" id="budOk">${ic('check')}Salvar orçamento</button>`, (d) => {
        const inp = d.querySelector('#budV'); inp.focus(); inp.select();
        const save = (e) => run(e?.target || d.querySelector('#budOk'), async () => {
          const v = Number(String(inp.value).replace(',', '.'));
          if (!(v > 0)) throw new Error('Informe um valor maior que zero');
          if (r.budget && v > r.budget * 1.5 && !confirm(`Subir de ${money(r.budget, r.currency)} para ${money(v, r.currency)} de uma vez?`)) return;
          await api('POST', '/api/budget-update', { advertiser_id: r.advertiser_id, level, id: r.id, budget: v });
          d.close(); toast('Orçamento atualizado no TikTok'); route();
        });
        d.querySelector('#budOk').onclick = save;
        inp.onkeydown = (e) => { if (e.key === 'Enter') save(); };
      });
  }));
}

// Filtro de BC e conta (Painel e Vendas): some quando há uma conta só
function scopeBar(conns, state) {
  const accs = conns.accounts || [];
  if (accs.length < 2) return '';
  const bcs = (conns.bcs || []).filter((b) => !b.removed && accs.some((a) => a.bc_id === b.bc_id));
  const manual = accs.some((a) => !a.bc_id);
  const inBc = accs.filter((a) => !state.bc || (state.bc === 'manual' ? !a.bc_id : a.bc_id === state.bc));
  const label = state.acc ? (accs.find((a) => a.advertiser_id === state.acc)?.name || state.acc) : state.bc ? (bcs.find((b) => b.bc_id === state.bc)?.name || 'Contas sem BC') : '';
  return `<div class="scope">${ic('users')}<span class="small faint">Mostrando</span>
    ${bcs.length + (manual ? 1 : 0) > 1 ? `<select id="fbc" aria-label="Business Center"><option value="">Todos os BCs (${bcs.length + (manual ? 1 : 0)})</option>${bcs.map((b) => `<option value="${esc(b.bc_id)}" ${state.bc === b.bc_id ? 'selected' : ''}>${esc(b.name || b.bc_id)}</option>`).join('')}${manual ? `<option value="manual" ${state.bc === 'manual' ? 'selected' : ''}>Contas sem BC</option>` : ''}</select>` : ''}
    <select id="facc" aria-label="Conta de anúncio"><option value="">Todas as contas (${inBc.length})</option>${inBc.map((a) => `<option value="${esc(a.advertiser_id)}" ${state.acc === a.advertiser_id ? 'selected' : ''}>${esc(a.name || a.advertiser_id)}</option>`).join('')}</select>
    ${label ? `<button class="btn sm" id="fclear">${ic('x')}Limpar filtro</button><span class="small faint">vendas sem atribuição ficam de fora</span>` : ''}</div>`;
}
function bindScope(state) {
  $('#fbc') && ($('#fbc').onchange = (e) => { state.bc = e.target.value; state.acc = ''; route(); });
  $('#facc') && ($('#facc').onchange = (e) => { state.acc = e.target.value; route(); });
  $('#fclear') && ($('#fclear').onclick = () => { state.bc = ''; state.acc = ''; route(); });
}

/* ======================= Conexões ======================= */
// Agrupa contas pelo BC (contas sem BC = cadastradas à mão), na ordem dos BCs
function byBc(accounts, bcs) {
  const name = Object.fromEntries((bcs || []).map((b) => [b.bc_id, b.name || b.bc_id]));
  const map = new Map();
  for (const a of accounts) { const k = a.bc_id || ''; if (!map.has(k)) map.set(k, { bc_id: k, name: k ? (name[k] || k) : 'Contas sem BC', accounts: [] }); map.get(k).accounts.push(a); }
  return [...map.values()].sort((x, y) => (x.bc_id === '') - (y.bc_id === '') || x.name.localeCompare(y.name));
}
const accStatus = (s) => (s === 'MANUAL' ? '<span class="tag">manual (só planilha)</span>' : s === 'STATUS_ENABLE' ? '<span class="tag ok">ativa</span>' : s === 'STATUS_LIMIT' ? '<span class="tag err">suspensa</span>' : `<span class="tag warn">${esc((s || '?').replace('STATUS_', '').toLowerCase())}</span>`);
ROUTES.conexoes = async () => {
  const d = await api('GET', '/api/connections');
  const bcName = Object.fromEntries(d.bcs.map((b) => [b.bc_id, b.name]));
  view().innerHTML = `<div class="head"><div class="eyebrow">${ic('conexoes')}Conta</div><h1>Conexões</h1><span class="sub">Business Centers e contas autorizadas</span>
    <div class="push"><a class="btn primary" href="/tiktok/connect" id="connect">${ic('plus')}Conectar TikTok</a></div></div>
  ${!STATUS.tiktok ? `<div class="banner">O botão "Conectar TikTok" funciona quando o app estiver aprovado e o App ID e o Secret estiverem nas variáveis do servidor. Rota de retorno para cadastrar no app: <b class="mono copy" data-copy="${esc(STATUS.callback)}">${esc(STATUS.callback)}</b></div>` : ''}
  <div class="banner info">Na tela do TikTok, marque <b>todos os BCs</b> que quiser conectar: só entram os marcados. Cada autorização vira uma conexão nova e não apaga as anteriores.</div>
  <div class="card"><h2>Conexões (${d.connections.filter((c) => !c.revoked).length})</h2>
  ${d.connections.length ? `<table><thead><tr><th>#</th><th>Nome</th><th>Criada</th><th>Última leitura</th><th>Situação</th><th></th></tr></thead><tbody>
    ${d.connections.map((c) => `<tr><td>${c.id}</td><td>${esc(c.label)}</td><td>${when(c.created_at)}</td><td>${ago(c.last_ok_at)}</td>
    <td>${c.revoked ? '<span class="tag">removida</span>' : c.last_error ? `<span class="tag err" title="${esc(c.last_error)}">erro</span> <span class="small muted">${esc(c.last_error)}</span>` : '<span class="tag ok">ok</span>'}</td>
    <td class="n">${c.revoked ? '' : `<button class="btn sm" data-sync="${c.id}">${ic('refresh')}Atualizar</button> <button class="btn sm danger" data-revoke="${c.id}">${ic('unlink')}Remover</button>`}</td></tr>`).join('')}</tbody></table>` : emptyState('conexoes', 'Nenhuma conexão', 'Clique em "Conectar TikTok" e autorize os Business Centers.')}</div>
  <div class="card"><div class="row" style="margin-bottom:14px"><h2 style="margin:0">Contas de anúncio</h2><span class="small faint" id="accN">${d.accounts.filter((a) => a.enabled).length} em uso de ${d.accounts.length}</span>
    ${d.accounts.length > 6 ? `<div class="push search">${ic('search')}<input id="accQ" placeholder="Buscar conta ou ID"></div>` : ''}</div>
  ${d.accounts.length ? byBc(d.accounts, d.bcs).map((g) => { const on = g.accounts.filter((a) => a.enabled).length; return `<section class="bcgroup" data-bcg="${esc(g.bc_id)}">
    <div class="bc-head"><span class="bc-ico">${ic(g.bc_id ? 'conexoes' : 'file')}</span><div><b>${esc(g.name)}</b><span class="small faint">${g.bc_id ? `BC <span class="mono">${esc(g.bc_id)}</span> · ` : ''}<span data-bcn>${on} em uso de ${g.accounts.length}</span></span></div>
      <div class="push row"><button class="btn sm" data-bcset="1">Usar todas</button><button class="btn sm" data-bcset="0">Nenhuma</button></div></div>
    <div class="accgrid">${g.accounts.map((a) => { const ini = (a.name || '?').replace(/^\d+\s*-\s*/, '').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
    const hue = [...String(a.advertiser_id)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
    return `<div class="acc ${a.enabled ? '' : 'off'}" data-name="${esc(`${a.name} ${a.advertiser_id}`.toLowerCase())}">
      <span class="avatar" style="--h:${hue}">${esc(ini)}</span>
      <div class="acc-main"><b title="${esc(a.name)}">${esc(a.name)}</b><span class="mono small faint">${a.advertiser_id}</span>
        <div class="acc-meta">${accStatus(a.status)}<span class="small faint">${esc(a.currency || '')} · ${esc((a.timezone || '').replace('Etc/', ''))}</span><span class="small">${a.balance != null ? money(a.balance, a.currency) : ''}</span></div></div>
      <label class="inline toggle" title="usar esta conta nos lotes"><input type="checkbox" data-acc="${a.advertiser_id}" ${a.enabled ? 'checked' : ''}></label>
      ${a.connection_id ? '' : `<button class="btn sm icon danger" data-delacc="${a.advertiser_id}" aria-label="Remover">${ic('trash')}</button>`}</div>`; }).join('')}</div></section>`; }).join('')
  : emptyState('users', 'Nenhuma conta ainda', 'As contas de anúncio aparecem aqui depois da primeira conexão com o TikTok.')}
  <details style="margin-top:12px"><summary>Cadastrar conta à mão (antes da API: serve para gerar a planilha de campanhas)</summary>
    <div class="form" style="margin-top:10px"><label>ID da conta de anúncio<input id="macc" class="mono" placeholder="7xxxxxxxxxxxxxxxxx"></label><label>Nome<input id="mname" placeholder="Conta 01"></label>
    <label>Moeda<input id="mcur" value="BRL"></label><label>&nbsp;<button class="btn" id="madd">${ic('plus')}Cadastrar</button></label></div></details></div>`;
  $$('[data-copy]').forEach((el) => (el.onclick = () => copy(el.dataset.copy)));
  $$('[data-sync]').forEach((b) => (b.onclick = () => run(b, async () => { await api('POST', `/api/connections/${b.dataset.sync}/sync`); toast('Contas atualizadas'); route(); })));
  $$('[data-revoke]').forEach((b) => (b.onclick = () => confirm('Remover esta conexão? O token é apagado. Para voltar, autorize de novo.') && run(b, async () => { await api('POST', `/api/connections/${b.dataset.revoke}/revoke`); route(); })));
  $('#madd').onclick = (e) => run(e.target, async () => { await api('POST', '/api/accounts', { advertiser_id: $('#macc').value.trim(), name: $('#mname').value.trim(), currency: $('#mcur').value.trim() }); toast('Conta cadastrada'); route(); });
  $$('[data-delacc]').forEach((b) => (b.onclick = () => confirm('Remover esta conta manual?') && run(b, async () => { await api('DELETE', `/api/accounts/${b.dataset.delacc}`); route(); })));
  const counts = () => {
    $('#accN').textContent = `${$$('[data-acc]').filter((x) => x.checked).length} em uso de ${$$('[data-acc]').length}`;
    $$('[data-bcg]').forEach((g) => { const cs = $$('[data-acc]', g); $('[data-bcn]', g).textContent = `${cs.filter((x) => x.checked).length} em uso de ${cs.length}`; });
  };
  const setAcc = async (c, on) => { await api('PATCH', `/api/accounts/${c.dataset.acc}`, { enabled: on }); c.checked = on; c.closest('.acc').classList.toggle('off', !on); };
  $$('[data-acc]').forEach((c) => (c.onchange = () => setAcc(c, c.checked).then(() => { toast(c.checked ? 'Conta em uso' : 'Conta ignorada'); counts(); })
    .catch((err) => { c.checked = !c.checked; toast(err.message); })));
  $$('[data-bcset]').forEach((b) => (b.onclick = () => run(b, async () => {
    const on = b.dataset.bcset === '1', g = b.closest('[data-bcg]');
    let n = 0;
    try { for (const c of $$('[data-acc]', g).filter((x) => x.checked !== on)) { await setAcc(c, on); n++; } }
    finally { counts(); }
    toast(on ? `${n} conta(s) em uso` : `${n} conta(s) ignorada(s)`);
  })));
  $('#accQ') && ($('#accQ').oninput = (e) => { const q = e.target.value.trim().toLowerCase(); $$('.acc').forEach((el) => (el.hidden = !!q && !el.dataset.name.includes(q))); });
  if (!STATUS.tiktok && !STATUS.simulator) $('#connect').onclick = (e) => { e.preventDefault(); toast('O app do TikTok ainda não está configurado.'); };
};

/* ======================= Criativos ======================= */
ROUTES.criativos = async () => {
  const [videos, conns] = await Promise.all([api('GET', '/api/videos'), api('GET', '/api/connections')]);
  const accName = Object.fromEntries(conns.accounts.map((a) => [a.advertiser_id, a.name]));
  view().innerHTML = `<div class="head"><div class="eyebrow">${ic('criativos')}Anúncios</div><h1>Criativos</h1><span class="sub">${videos.length} vídeos · o TikTok baixa cada vídeo pelo link público</span>
    ${STATUS.cdn ? `<div class="push"><button class="btn" id="imp">${ic('download')}Importar do CDN</button></div>` : ''}</div>
  <div class="card"><h2>Adicionar por link</h2><p class="muted small">Cole um ou mais links públicos (https) de vídeo MP4, um por linha.</p>
    <textarea id="urls" placeholder="https://...public.blob.vercel-storage.com/videos/criativo-01.mp4"></textarea>
    <div class="row" style="margin-top:8px"><button class="btn primary" id="add">${ic('plus')}Adicionar</button></div></div>
  <div class="card">${videos.length ? `<table><thead><tr><th style="width:120px">Prévia</th><th>Vídeo</th><th>Enviado às contas</th><th></th></tr></thead><tbody>
  ${videos.map((v) => `<tr><td><video src="${esc(v.url)}#t=0.5" preload="metadata" muted style="width:110px;height:70px;object-fit:cover;border-radius:6px;background:#000"></video></td>
    <td><b>${esc(v.name)}</b><div class="small muted">${v.size ? num(v.size / 1048576, 1) + ' MB · ' : ''}<a href="${esc(v.url)}" target="_blank">abrir</a></div></td>
    <td>${v.uploads.length ? v.uploads.map((u) => `<span class="tag ${u.status === 'done' ? 'ok' : u.status === 'error' ? 'err' : ''}" title="${esc(u.error || '')}">${esc(accName[u.advertiser_id] || u.advertiser_id)}</span>`).join(' ') : '<span class="muted small">ainda em nenhuma (sobe sozinho no primeiro lote)</span>'}</td>
    <td class="n"><button class="btn sm danger" data-del="${v.id}">${ic('trash')}Excluir</button></td></tr>`).join('')}</tbody></table>` : emptyState('video', 'Nenhum vídeo na biblioteca', 'Importe do CDN de vídeos ou cole os links públicos acima. Cada vídeo sobe sozinho para as contas no primeiro lote.')}</div>`;
  if ($('#imp')) $('#imp').onclick = (e) => run(e.target, async () => { const r = await api('POST', '/api/videos/import-cdn'); toast(`${r.added} vídeo(s) novos do CDN`); route(); });
  $('#add').onclick = (e) => run(e.target, async () => { await api('POST', '/api/videos', { urls: $('#urls').value }); route(); });
  $$('[data-del]').forEach((b) => (b.onclick = () => confirm('Excluir da biblioteca? (não apaga do TikTok nem do CDN)') && run(b, async () => { await api('DELETE', `/api/videos/${b.dataset.del}`); route(); })));
};

/* ======================= Modelos ======================= */
const AGES = [['AGE_13_17', '13-17'], ['AGE_18_24', '18-24'], ['AGE_25_34', '25-34'], ['AGE_35_44', '35-44'], ['AGE_45_54', '45-54'], ['AGE_55_100', '55+']];
const CTAS = ['SHOP_NOW', 'LEARN_MORE', 'ORDER_NOW', 'BUY_NOW', 'SIGN_UP', 'CONTACT_US', 'DOWNLOAD_NOW', 'GET_QUOTE', 'APPLY_NOW'];
const EVENTS = [['SHOPPING', 'Compra (CompletePayment)'], ['ON_WEB_ORDER', 'Pedido (PlaceAnOrder)'], ['INITIATE_ORDER', 'Início de checkout'], ['ON_WEB_CART', 'Adicionar ao carrinho'], ['FORM', 'Cadastro'], ['LANDING_PAGE_VIEW', 'Visualização da página']];

ROUTES.modelos = async (arg) => {
  const list = await api('GET', '/api/templates');
  if (arg) return editTemplate(arg === 'novo' ? null : list.find((t) => String(t.id) === arg));
  view().innerHTML = `<div class="head"><div class="eyebrow">${ic('modelos')}Anúncios</div><h1>Modelos</h1><span class="sub">configuração salva de campanha + conjunto + anúncio</span>
    <div class="push"><a class="btn primary" href="#modelos/novo">${ic('plus')}Novo modelo</a></div></div>
  <div class="card">${list.length ? `<table><thead><tr><th>Nome</th><th>Tipo</th><th class="n">Orçamento</th><th>Link</th><th>Atualizado</th><th></th></tr></thead><tbody>
  ${list.map((t) => `<tr><td><b>${esc(t.name)}</b></td><td><span class="tag info">${esc(STATUS.kinds[t.kind]?.label || t.kind)}</span></td>
    <td class="n">${money(t.config.budget?.amount)} <span class="muted small">/dia por ${t.config.budget?.level === 'campaign' ? 'campanha' : 'conjunto'}</span></td>
    <td class="small">${esc((t.config.ad?.landing_page_url || '').slice(0, 50))}</td><td>${when(t.updated_at)}</td>
    <td class="n"><a class="btn sm" href="#modelos/${t.id}">Editar</a> <a class="btn sm" href="#massa?modelo=${t.id}">${ic('massa')}Usar</a> <button class="btn sm danger" data-del="${t.id}">Excluir</button></td></tr>`).join('')}
  </tbody></table>` : emptyState('modelos', 'Nenhum modelo ainda', 'Um modelo guarda tipo de campanha, orçamento, público, textos e link. Depois é só escolher em "Subir em massa".', '<a class="btn primary" href="#modelos/novo">' + ic('plus') + 'Criar o primeiro modelo</a>')}</div>`;
  $$('[data-del]').forEach((b) => (b.onclick = () => confirm('Excluir o modelo?') && run(b, async () => { await api('DELETE', `/api/templates/${b.dataset.del}`); route(); })));
};

async function editTemplate(t) {
  const cats = await api('GET', '/api/catalogs');
  const c = t?.config || {};
  const kind = t?.kind || 'web';
  const sel = (v, x) => (v === x ? 'selected' : '');
  view().innerHTML = `<div class="head"><h1>${t ? 'Editar modelo' : 'Novo modelo'}</h1><div class="push"><a class="btn" href="#modelos">${ic('back')}Voltar</a><button class="btn primary" id="save">${ic('check')}Salvar modelo</button></div></div>
  <div class="card"><h2>Geral</h2><div class="form">
    <label>Nome do modelo<input id="name" value="${esc(t?.name || '')}" placeholder="Ex.: Produto X — conversão BR"></label>
    <label>Tipo<select id="kind">${Object.entries(STATUS.kinds).map(([k, v]) => `<option value="${k}" ${sel(kind, k)}>${esc(v.label)}</option>`).join('')}</select><span class="muted small">Tudo sai pelo Smart+ do TikTok. Controle manual: orçamento, público, posicionamento e lance exatamente como abaixo, 1 vídeo por anúncio e sem criativos automáticos. Automático: o TikTok amplia público e combina vídeos e textos.</span></label>
    <label>Produto (entra no nome como {produto})<input id="product" value="${esc(c.product || '')}" placeholder="produtoX"></label>
  </div>
  <h3>Nomes</h3><div class="form">
    <label>Campanha<input id="nc" class="mono" value="${esc(c.naming?.campaign || '{produto}_{data}_L{lote}_{conta}_{n}')}"></label>
    <label>Conjunto<input id="ng" class="mono" value="${esc(c.naming?.adgroup || '{campanha}_cj{g}')}"></label>
    <label>Anúncio<input id="na" class="mono" value="${esc(c.naming?.ad || '{conjunto}_ad{a}')}"></label>
    <p class="muted small full">Variáveis: {produto} {data} (ddmm) {lote} {conta} {conta_id} {n} (número no lote) {c} (número na conta) {campanha} {g} {conjunto} {a} {video}. Os nomes precisam ser únicos: é por eles que o sistema evita criar em dobro.</p>
  </div></div>
  <div class="card"><h2>Orçamento e entrega</h2><div class="form">
    <label>Orçamento em<select id="blevel"><option value="adgroup" ${sel(c.budget?.level, 'adgroup')}>Conjunto (ABO)</option><option value="campaign" ${sel(c.budget?.level, 'campaign')}>Campanha (CBO)</option></select></label>
    <label>Valor diário (moeda da conta)<input id="bamount" type="number" step="0.01" value="${esc(c.budget?.amount ?? 50)}"></label>
    <label>Evento de otimização<select id="event">${EVENTS.map(([k, l]) => `<option value="${k}" ${sel(c.optimization_event || 'SHOPPING', k)}>${l}</option>`).join('')}</select></label>
    <label>Lance<select id="bid"><option value="BID_TYPE_NO_BID" ${sel(c.bid?.type, 'BID_TYPE_NO_BID')}>Menor custo (sem lance)</option><option value="BID_TYPE_CUSTOM" ${sel(c.bid?.type, 'BID_TYPE_CUSTOM')}>Custo-alvo</option></select></label>
    <label>Custo-alvo (se escolhido)<input id="bidamt" type="number" step="0.01" value="${esc(c.bid?.amount ?? '')}"></label>
    <label>Início<input id="start" type="datetime-local" value="${esc(c.schedule?.start || '')}"><span class="muted small">vazio = 10 min depois de criar (tudo nasce pausado)</span></label>
    <label>Pixel<select id="pxmode"><option value="first" ${sel(c.pixel?.mode, 'first')}>Primeiro pixel da conta</option><option value="name" ${sel(c.pixel?.mode, 'name')}>Pelo nome</option></select></label>
    <label>Nome do pixel (se "pelo nome")<input id="pxname" value="${esc(c.pixel?.name || '')}"></label>
  </div></div>
  <div class="card"><h2>Público e posicionamento</h2><div class="form">
    <label>Localização (IDs do TikTok)<input id="loc" class="mono" value="${esc((c.targeting?.location_ids || ['3469034']).join(', '))}"><span class="muted small">3469034 = Brasil</span></label>
    <label>Gênero<select id="gender"><option value="GENDER_UNLIMITED">Todos</option><option value="GENDER_FEMALE" ${sel(c.targeting?.gender, 'GENDER_FEMALE')}>Feminino</option><option value="GENDER_MALE" ${sel(c.targeting?.gender, 'GENDER_MALE')}>Masculino</option></select></label>
    <label>Posicionamento<select id="place"><option value="auto">Automático</option><option value="tiktok" ${Array.isArray(c.placements) && c.placements.length ? 'selected' : ''}>Só TikTok</option></select></label>
    <div class="full"><span class="muted small">Idade (nenhuma marcada = todas)</span><div class="pick" style="margin-top:6px">${AGES.map(([k, l]) => `<label><input type="checkbox" data-age="${k}" ${(c.targeting?.age_groups || []).includes(k) ? 'checked' : ''}>${l}</label>`).join('')}</div></div>
  </div></div>
  <div class="card"><h2>Anúncio</h2><div class="form">
    <label>Nome que aparece no anúncio (identidade)<input id="idname" value="${esc(c.identity?.display_name || '')}" placeholder="Ex.: Loja X"><span class="muted small">usa a identidade com esse nome; se não existir, cria</span></label>
    <label>Chamada (CTA)<select id="cta">${CTAS.map((k) => `<option ${sel(c.ad?.call_to_action || 'SHOP_NOW', k)}>${k}</option>`).join('')}</select></label>
    <label class="full">Link de destino<input id="url" type="url" value="${esc(c.ad?.landing_page_url || '')}" placeholder="https://seusite.com/oferta"></label>
    <label class="inline full"><input type="checkbox" id="utm" ${c.ad?.utm === false ? '' : 'checked'}>Adicionar as UTMs com os IDs do TikTok (necessário para ligar cada venda ao anúncio)</label>
    <p class="muted small mono full">${esc(STATUS.defaultUtm)}</p>
    <label class="full">Textos do anúncio (um por linha; o sistema alterna entre eles)<textarea id="texts" style="font-family:inherit;font-size:13px">${esc((c.ad?.texts || []).join('\n'))}</textarea></label>
  </div></div>
  <div class="card" id="catCard"><h2>Catálogo</h2><div class="form">
    <label>Catálogo<select id="catalog"><option value="">—</option>${cats.catalogs.filter((k) => k.bc_id).map((k) => `<option value="${k.catalog_id}" data-bc="${k.bc_id}" ${sel(c.catalog?.catalog_id, k.catalog_id)}>${esc(k.name)} (${k.products} produtos)</option>`).join('')}</select></label>
    <label>Conjunto de produtos<select id="pset"><option value="">Todos os produtos</option>${cats.sets.map((s) => `<option value="${s.product_set_id}" data-cat="${s.catalog_id}" ${sel(c.catalog?.product_set_id, s.product_set_id)}>${esc(s.name)}</option>`).join('')}</select></label>
    <p class="muted small full">Aparecem aqui os catálogos ligados ao TikTok (com ID do TikTok). Crie e ligue em <a href="#catalogos">Catálogos</a>.</p></div></div>
  <div class="card"><details><summary>Avançado: campos extras enviados ao TikTok (JSON)</summary>
    <p class="muted small">Mesclados por cima do que o sistema monta, por nível: campaign, adgroup, ad, creative. Use para ajustar um campo sem mudar o código.</p>
    <textarea id="extra">${esc(JSON.stringify(c.extra || {}, null, 2))}</textarea></details></div>`;
  const syncKind = () => { $('#catCard').hidden = !STATUS.kinds[$('#kind').value]?.catalog; };
  $('#kind').onchange = syncKind; syncKind();
  $('#save').onclick = (e) => run(e.target, async () => {
    let extra = {};
    try { extra = JSON.parse($('#extra').value || '{}'); } catch { throw new Error('JSON do avançado inválido'); }
    const catOpt = $('#catalog').selectedOptions[0];
    const config = {
      product: $('#product').value.trim(),
      naming: { campaign: $('#nc').value.trim(), adgroup: $('#ng').value.trim(), ad: $('#na').value.trim() },
      budget: { level: $('#blevel').value, mode: 'BUDGET_MODE_DAY', amount: Number($('#bamount').value) },
      optimization_event: $('#event').value,
      bid: { type: $('#bid').value, amount: $('#bidamt').value ? Number($('#bidamt').value) : undefined },
      schedule: { start: $('#start').value || '' },
      pixel: { mode: $('#pxmode').value, name: $('#pxname').value.trim() },
      targeting: { location_ids: $('#loc').value.split(/[,\s]+/).filter(Boolean), gender: $('#gender').value, age_groups: $$('[data-age]').filter((x) => x.checked).map((x) => x.dataset.age) },
      placements: $('#place').value === 'tiktok' ? ['PLACEMENT_TIKTOK'] : 'auto',
      identity: { display_name: $('#idname').value.trim() },
      ad: { call_to_action: $('#cta').value, landing_page_url: $('#url').value.trim(), utm: $('#utm').checked, texts: $('#texts').value.split('\n').map((s) => s.trim()).filter(Boolean) },
      catalog: { catalog_id: $('#catalog').value, bc_id: catOpt?.dataset.bc || '', product_set_id: $('#pset').value },
      extra,
    };
    if (!config.ad.landing_page_url) throw new Error('informe o link de destino');
    if (!config.ad.texts.length) throw new Error('escreva ao menos um texto de anúncio');
    if (STATUS.kinds[$('#kind').value]?.catalog && !config.catalog.catalog_id) throw new Error('escolha o catálogo');
    const body = { name: $('#name').value.trim(), kind: $('#kind').value, config };
    if (t) await api('PUT', `/api/templates/${t.id}`, body); else await api('POST', '/api/templates', body);
    toast('Modelo salvo'); location.hash = '#modelos';
  });
}

/* ======================= Subir em massa ======================= */
ROUTES.massa = async () => {
  const qs = new URLSearchParams(location.hash.split('?')[1] || '');
  const [tpls, conns, videos, batches] = await Promise.all([api('GET', '/api/templates'), api('GET', '/api/connections'), api('GET', '/api/videos'), api('GET', '/api/batches')]);
  const w = ROUTES.massa.w ||= { step: 1, template_id: '', advertiser_ids: [], video_ids: [], campaigns_per_account: 10, adgroups_per_campaign: 1, ads_per_adgroup: 1, distribution: 'rotate', name: '' };
  if (qs.get('modelo')) { w.template_id = qs.get('modelo'); history.replaceState(null, '', '#massa'); }
  const accounts = conns.accounts.filter((a) => a.enabled);
  const steps = ['Modelo', 'Contas', 'Vídeos e quantidade', 'Revisão'];
  view().innerHTML = `<div class="head"><div class="eyebrow">${ic('massa')}Anúncios</div><h1>Subir em massa</h1><span class="sub">tudo é criado pausado; você ativa depois de revisar</span></div>
  <div class="steps">${steps.map((s, i) => `<span class="${w.step === i + 1 ? 'on' : w.step > i + 1 ? 'done' : ''}">${i + 1}. ${s}</span>`).join('')}</div>
  <div class="card" id="wiz"></div>
  <div class="card"><h2>Lotes</h2>${batches.length ? `<table><thead><tr><th>#</th><th>Lote</th><th>Modelo</th><th>Progresso</th><th>Situação</th><th>Criado</th><th></th></tr></thead><tbody>
  ${batches.map((b) => `<tr><td>${b.id}</td><td><a href="#lote/${b.id}">${esc(b.name)}</a></td><td>${esc(b.template || '')}</td>
    <td style="min-width:160px"><div class="bar"><i style="width:${b.total ? (100 * b.done) / b.total : 0}%"></i></div><span class="small muted">${b.done}/${b.total} criadas${b.errors ? ` · <span class="err-t">${b.errors} erro(s)</span>` : ''}${b.in_review ? ` · ${b.in_review} em revisão` : ''}</span></td>
    <td>${batchTag(b)}</td><td>${when(b.created_at)}</td><td class="n"><a class="btn sm" href="#lote/${b.id}">Abrir</a></td></tr>`).join('')}</tbody></table>` : emptyState('massa', 'Nenhum lote ainda', 'Cada subida em massa vira um lote aqui, com o progresso e a revisão do TikTok de cada campanha.')}</div>`;
  const wiz = $('#wiz');
  const nav = (back, nextLabel = 'Continuar') => `<div class="row" style="margin-top:14px">${back ? `<button class="btn" id="back">${ic('back')}Voltar</button>` : ''}<button class="btn primary" id="next">${nextLabel}</button></div>`;
  const bindNav = (onNext) => { $('#back') && ($('#back').onclick = () => { w.step--; route(); }); $('#next').onclick = (e) => run(e.target, onNext); };

  if (w.step === 1) {
    wiz.innerHTML = tpls.length ? `<h2>Escolha o modelo</h2><div class="pick">${tpls.map((t) => `<label><input type="radio" name="tpl" value="${t.id}" ${String(w.template_id) === String(t.id) ? 'checked' : ''}><span><b>${esc(t.name)}</b><br><span class="small muted">${esc(STATUS.kinds[t.kind]?.label)} · ${money(t.config.budget?.amount)}/dia</span></span></label>`).join('')}</div>${nav(false)}`
      : emptyState('modelos', 'Primeiro, um modelo', 'A subida em massa usa um modelo salvo (orçamento, público, textos e link). Tudo nasce pausado.', '<a class="btn primary" href="#modelos/novo">' + ic('plus') + 'Criar modelo</a>');
    if (tpls.length) bindNav(async () => { const v = $('[name=tpl]:checked')?.value; if (!v) throw new Error('escolha um modelo'); w.template_id = v; w.step = 2; route(); });
  } else if (w.step === 2) {
    const groups = byBc(accounts, conns.bcs);
    wiz.innerHTML = `<h2>Em quais contas?</h2><div class="row" style="margin-bottom:8px"><button class="btn sm" id="all">Marcar todas as ativas</button><button class="btn sm" id="none">Limpar</button><span class="small faint" id="selN"></span></div>
      ${groups.map((g) => `<div class="bcpick" data-bcg="${esc(g.bc_id)}"><div class="bc-head sm"><b>${esc(g.name)}</b><span class="small faint">${g.accounts.length} conta(s)</span>
        <div class="push row"><button class="btn sm" data-bcall>Marcar este BC</button></div></div>
        <div class="pick">${g.accounts.map((a) => `<label><input type="checkbox" data-a="${a.advertiser_id}" ${w.advertiser_ids.includes(a.advertiser_id) ? 'checked' : ''} ${a.status === 'STATUS_ENABLE' ? '' : 'disabled'}><span><b>${esc(a.name)}</b><br><span class="small muted">${esc(a.currency || '')} · ${a.status === 'STATUS_ENABLE' ? 'ativa' : a.status === 'STATUS_LIMIT' ? 'suspensa' : esc(a.status || '')}</span></span></label>`).join('')}</div></div>`).join('') || emptyState('users', 'Nenhuma conta em uso', 'Escolha as contas em Conexões.', '<a class="btn" href="#conexoes">Ir para Conexões</a>')}
      ${nav(true)}`;
    const selN = () => { const n = $$('[data-a]').filter((c) => c.checked).length; $('#selN').textContent = `${n} de ${$$('[data-a]').length} marcadas`; };
    $$('[data-a]').forEach((c) => (c.onchange = selN)); selN();
    $('#all').onclick = () => { $$('[data-a]:not(:disabled)').forEach((c) => (c.checked = true)); selN(); };
    $('#none').onclick = () => { $$('[data-a]').forEach((c) => (c.checked = false)); selN(); };
    $$('[data-bcall]').forEach((b) => (b.onclick = () => { $$('[data-a]:not(:disabled)', b.closest('[data-bcg]')).forEach((c) => (c.checked = true)); selN(); }));
    bindNav(async () => { w.advertiser_ids = $$('[data-a]').filter((c) => c.checked).map((c) => c.dataset.a); if (!w.advertiser_ids.length) throw new Error('marque ao menos uma conta'); w.step = 3; route(); });
  } else if (w.step === 3) {
    wiz.innerHTML = `<h2>Vídeos e quantidade</h2><div class="row" style="margin-bottom:8px"><button class="btn sm" id="vall">Marcar todos</button><button class="btn sm" id="vnone">Limpar</button><span class="muted small">${w.video_ids.length} marcados</span></div>
      <div class="pick">${videos.map((v) => `<label><input type="checkbox" data-v="${v.id}" ${w.video_ids.includes(v.id) ? 'checked' : ''}><span class="small">${esc(v.name)}</span></label>`).join('') || emptyState('video', 'Nenhum vídeo', 'Adicione os vídeos em Criativos.')}</div>
      <div class="form" style="margin-top:14px">
        <label>Campanhas por conta<input type="number" id="cpa" min="1" max="500" value="${w.campaigns_per_account}"></label>
        <label>Conjuntos por campanha<input type="number" id="apc" min="1" max="50" value="${w.adgroups_per_campaign}"></label>
        <label>Distribuição dos vídeos<select id="dist"><option value="rotate" ${w.distribution === 'rotate' ? 'selected' : ''}>Rodízio: N vídeos por conjunto</option><option value="all" ${w.distribution === 'all' ? 'selected' : ''}>Todos os vídeos em cada conjunto</option></select></label>
        <label>Vídeos por conjunto (no rodízio)<span class="muted small">no controle manual, 1 anúncio por vídeo; no Smart+ automático, 1 anúncio com todos eles</span><input type="number" id="adp" min="1" max="20" value="${w.ads_per_adgroup}"></label>
        <label class="full">Nome do lote<input id="bname" value="${esc(w.name)}" placeholder="Ex.: Produto X — teste de ganchos 12/12"></label>
      </div>${nav(true, 'Ver revisão')}`;
    $('#vall').onclick = () => $$('[data-v]').forEach((c) => (c.checked = true));
    $('#vnone').onclick = () => $$('[data-v]').forEach((c) => (c.checked = false));
    bindNav(async () => {
      w.video_ids = $$('[data-v]').filter((c) => c.checked).map((c) => Number(c.dataset.v));
      Object.assign(w, { campaigns_per_account: Number($('#cpa').value), adgroups_per_campaign: Number($('#apc').value), ads_per_adgroup: Number($('#adp').value), distribution: $('#dist').value, name: $('#bname').value.trim() });
      if (!w.video_ids.length) throw new Error('marque ao menos um vídeo');
      w.step = 4; route();
    });
  } else {
    const p = await api('POST', '/api/batches/preview', w);
    const t = p.totals;
    wiz.innerHTML = `<h2>Revisão</h2>
      <div class="kpis"><div class="kpi"><div class="l">Campanhas</div><div class="v">${t.campaigns}</div></div><div class="kpi"><div class="l">Conjuntos</div><div class="v">${t.adgroups}</div></div>
      <div class="kpi"><div class="l">Anúncios</div><div class="v">${t.ads}</div></div><div class="kpi"><div class="l">Contas</div><div class="v">${t.accounts}</div></div>
      <div class="kpi"><div class="l">Orçamento diário total</div><div class="v" style="font-size:18px">${Object.entries(t.dailyBudget).map(([c, v]) => money(v, c === '?' ? 'BRL' : c)).join(' + ')}</div></div>
      <div class="kpi"><div class="l">Chamadas à API (aprox.)</div><div class="v">${num(t.apiCalls)}</div></div></div>
      ${p.warnings.map((x) => `<div class="banner">${esc(x)}</div>`).join('')}
      <table><thead><tr><th>#</th><th>Conta</th><th>Campanha</th><th>Conjuntos e anúncios</th></tr></thead><tbody>
      ${p.items.slice(0, 200).map((i) => `<tr><td>${i.seq}</td><td>${esc(i.account)}</td><td class="mono">${esc(i.campaign_name)}</td><td class="small">${i.plan.adgroups.map((g) => `${esc(g.name)}: ${g.ads.length} anúncio(s)`).join('<br>')}</td></tr>`).join('')}
      </tbody></table>${p.items.length > 200 ? `<p class="muted small">… e mais ${p.items.length - 200}</p>` : ''}
      <div class="row" style="margin-top:12px"><button class="btn" id="plancsv">${ic('file')}Baixar planilha (uma linha por anúncio)</button><span class="muted small">para criar à mão no Gerenciador ou conferir antes</span></div>
      ${nav(true, `Criar ${t.campaigns} campanhas (pausadas)`)}`;
    $('#plancsv').onclick = (e) => run(e.target, () => download('POST', '/api/batches/plan.csv', w, `plano-${(w.name || 'campanhas').replace(/[^\w-]+/g, '_')}.csv`));
    if (p.blocked || !STATUS.tiktok) $('#next').disabled = true;
    if (!STATUS.tiktok) $('#next').title = 'precisa do app do TikTok aprovado; use a planilha';
    bindNav(async () => {
      const r = await api('POST', '/api/batches', w);
      ROUTES.massa.w = null;
      toast(`Lote #${r.batch.id} na fila`);
      location.hash = `#lote/${r.batch.id}`;
    });
  }
};
// Lote: uma barra por conta, agrupada por BC (só aparece com 2+ contas)
function lotByAccount(items, b) {
  const accs = new Map();
  for (const i of items) {
    const k = i.advertiser_id;
    if (!accs.has(k)) accs.set(k, { name: i.account || k, bc: i.bc_name || (i.bc_id ? i.bc_id : 'Contas sem BC'), total: 0, done: 0, err: 0, open: 0 });
    const a = accs.get(k); a.total++;
    if (i.state === 'done') a.done++; else if (i.state === 'error') a.err++; else if (['pending', 'working'].includes(i.state)) a.open++;
  }
  if (accs.size < 2) return '';
  const bcs = new Map();
  for (const a of accs.values()) { if (!bcs.has(a.bc)) bcs.set(a.bc, []); bcs.get(a.bc).push(a); }
  const bar = (a) => `<div class="lot-acc"><div class="lot-top"><b title="${esc(a.name)}">${esc(a.name)}</b><span class="small ${a.err ? 'err-t' : a.done === a.total ? 'ok-t' : 'faint'}">${a.done}/${a.total}${a.err ? ` · ${a.err} erro(s)` : ''}${a.open ? ` · ${a.open} na fila` : ''}</span></div>
    <div class="bar split"><i class="ok" style="width:${(100 * a.done) / a.total}%"></i><i class="er" style="width:${(100 * a.err) / a.total}%"></i></div></div>`;
  return `<div class="card"><div class="chart-head"><h2>Por conta</h2><span class="small faint">${accs.size} contas · ${bcs.size} BC(s)</span></div>
    ${[...bcs.entries()].map(([bc, list]) => { const t = list.reduce((x, a) => ({ total: x.total + a.total, done: x.done + a.done, err: x.err + a.err }), { total: 0, done: 0, err: 0 });
      return `<div class="lot-bc"><div class="bc-head sm"><b>${esc(bc)}</b><span class="small faint">${t.done}/${t.total} criadas${t.err ? ` · <span class="err-t">${t.err} erro(s)</span>` : ''}</span></div><div class="lot-grid">${list.map(bar).join('')}</div></div>`; }).join('')}</div>`;
}
const batchTag = (b) => ({ running: '<span class="tag info">subindo</span>', done: b.activated_at ? '<span class="tag ok">ativado</span>' : '<span class="tag ok">criado (pausado)</span>', error: '<span class="tag err">com erros</span>', canceled: '<span class="tag">cancelado</span>' }[b.status] || esc(b.status));

ROUTES.lote = async (id) => {
  const d = await api('GET', `/api/batches/${id}`);
  const b = d.batch;
  const done = d.items.filter((i) => i.state === 'done').length, err = d.items.filter((i) => i.state === 'error').length, open = d.items.filter((i) => ['pending', 'working'].includes(i.state)).length;
  const rejected = d.items.flatMap((i) => (i.review?.ads || []).filter((a) => /REJECT/i.test(a.status || '')).map((a) => ({ ...a, campaign: i.campaign_name })));
  view().innerHTML = `<div class="head"><h1>Lote #${b.id}</h1><span class="sub">${esc(b.name)} · ${esc(STATUS.kinds[b.kind]?.label || b.kind)}</span>
    <div class="push"><a class="btn" href="#massa">${ic('back')}Voltar</a><a class="btn" href="/api/batches/${b.id}/plan.csv">${ic('file')}Planilha</a>${err ? '<button class="btn" id="retry">Tentar de novo os erros</button>' : ''}${open ? '<button class="btn danger" id="cancel">Cancelar o que falta</button>' : ''}
    <button class="btn" id="actApproved" ${done ? '' : 'disabled'}>Ativar só aprovados</button><button class="btn primary" id="act" ${done ? '' : 'disabled'}>${ic('play')}Ativar tudo</button></div></div>
  <div class="kpis"><div class="kpi"><div class="l">Criadas</div><div class="v ok">${done}/${d.items.length}</div></div><div class="kpi"><div class="l">Na fila</div><div class="v">${open}</div></div>
    <div class="kpi"><div class="l">Erros</div><div class="v ${err ? 'err' : ''}">${err}</div></div><div class="kpi"><div class="l">Anúncios reprovados</div><div class="v ${rejected.length ? 'err' : ''}">${rejected.length}</div></div>
    <div class="kpi"><div class="l">Ativado</div><div class="v" style="font-size:16px">${b.activated_at ? when(b.activated_at) : 'ainda não'}</div></div></div>
  ${lotByAccount(d.items, b)}
  ${rejected.length ? `<div class="card"><h2>Reprovados pelo TikTok</h2><ul class="rej">${rejected.map((a) => `<li><span class="err-t">${esc(a.reason || a.status)}</span><span class="small mono faint">${esc(a.campaign)} · anúncio ${esc(a.ad_id)}</span></li>`).join('')}</ul></div>` : ''}
  <div class="card"><table><thead><tr><th>#</th><th>Conta</th><th>Campanha</th><th>Etapa</th><th>Revisão</th><th>Situação</th></tr></thead><tbody>
  ${d.items.map((i) => { const ads = i.review?.ads || []; const ok = ads.filter((a) => /DELIVERY_OK|APPROV|DISABLE|NOT_DELIVER/i.test(a.status) && !/REJECT|REVIEW/i.test(a.status)).length; return `<tr><td>${i.seq}</td><td>${esc(i.account || i.advertiser_id)}</td>
    <td class="mono small">${esc(i.campaign_name)}${i.campaign_id ? `<div class="muted">${i.campaign_id}</div>` : ''}</td><td class="small">${esc(i.state === 'done' && b.activated_at ? 'criado e ativado' : i.step || '')}</td>
    <td class="small">${ads.length ? `${ok}/${ads.length} ok${i.review.pending ? ` · ${i.review.pending} em análise` : ''}` : '—'}</td>
    <td>${{ pending: '<span class="tag">na fila</span>', working: '<span class="tag info">subindo</span>', done: '<span class="tag ok">criada</span>', error: `<span class="tag err">erro</span><div class="small err-t">${esc(i.error || '')}</div>`, canceled: '<span class="tag">cancelada</span>' }[i.state]}
    ${i.state === 'pending' && i.error ? `<div class="small warn-t">vai tentar de novo: ${esc(i.error)}</div>` : ''}</td></tr>`; }).join('')}
  </tbody></table></div>`;
  const act = (onlyApproved) => async (e) => {
    if (!confirm(onlyApproved ? 'Ativar campanhas, conjuntos e anúncios aprovados deste lote?' : `Ativar TUDO deste lote (${done} campanhas)? Começa a gastar.`)) return;
    await run(e.target, async () => { const r = await api('POST', `/api/batches/${id}/activate`, { onlyApproved }); toast(`Ativados: ${r.campaigns} campanhas, ${r.adgroups} conjuntos, ${r.ads} anúncios${r.errors.length ? ` · ${r.errors.length} erro(s)` : ''}`, 6000); route(); });
  };
  $('#act').onclick = act(false); $('#actApproved').onclick = act(true);
  $('#retry') && ($('#retry').onclick = (e) => run(e.target, async () => { await api('POST', `/api/batches/${id}/retry`); route(); }));
  $('#cancel') && ($('#cancel').onclick = (e) => confirm('Cancelar os itens que ainda não subiram?') && run(e.target, async () => { await api('POST', `/api/batches/${id}/cancel`); route(); }));
  if (open) setTimeout(() => location.hash === `#lote/${id}` && route(), 3000);
};

/* ======================= Catálogos ======================= */
// Um catálogo vive aqui no console. Sobe no TikTok de 3 jeitos: link de feed (o TikTok relê todo dia),
// planilha no modelo do TikTok, ou pela API (depois do app aprovado).
// Lista em cartões (#catalogos) e página própria de cada catálogo com abas (#catalogos/<id>).
const GCAT = {};
const googleCats = () => (GCAT.v ||= api('GET', '/api/catalogs/google-categories'));
const thumbStack = (imgs = []) => `<div class="stack">${[0, 1, 2].map((i) => imgs[i]
  ? `<span class="th" style="--i:${i}"><img src="${esc(imgs[i])}" alt="" loading="lazy" data-err="remove"></span>`
  : `<span class="th ph" style="--i:${i}">${ic('package')}</span>`).join('')}</div>`;

ROUTES.catalogos = async (arg) => {
  const st = ROUTES.catalogos.st ||= { open: null, filter: '', review: '', q: '', page: 0, tab: 'produtos', grid: true };
  if (arg && arg !== 'novo') {
    const id = decodeURIComponent(arg);
    if (st.open !== id) Object.assign(st, { open: id, filter: '', review: '', q: '', page: 0, tab: 'produtos' });
    return catalogPage(id);
  }
  st.open = null;
  const [conns, d] = await Promise.all([api('GET', '/api/connections'), api('GET', '/api/catalogs')]);
  const bcName = Object.fromEntries(conns.bcs.map((b) => [b.bc_id, b.name]));
  const total = d.catalogs.reduce((a, c) => a + c.products, 0);
  view().innerHTML = `<div class="head"><div class="eyebrow">${ic('catalogos')}Catálogo</div><h1>Catálogos</h1>
    <span class="sub">${d.catalogs.length} catálogo(s) · ${num(total)} produto(s). Monte aqui e suba no TikTok por link de feed, planilha ou API.</span>
    <div class="push"><a class="btn" href="/api/catalogs/template.csv">${ic('download')}Planilha modelo</a>
    ${conns.bcs.length && STATUS.tiktok ? `<button class="btn" id="sync">${ic('refresh')}Ler catálogos do BC</button>` : ''}
    <button class="btn primary" id="newCat">${ic('plus')}Novo catálogo</button></div></div>
  ${d.catalogs.length ? `<div class="catgrid">${d.catalogs.map((c) => {
    const rs = c.review_summary;
    const pct = c.products ? Math.round((c.valid / c.products) * 100) : 0;
    return `<a class="catcard" href="#catalogos/${encodeURIComponent(c.catalog_id)}">
      ${thumbStack(c.thumbs || [])}
      <div class="cc-body"><div class="cc-top">${c.source === 'local' ? '<span class="tag">só no console</span>' : '<span class="tag info">TikTok</span>'}
        ${rs?.approved ? `<span class="tag ok">${rs.approved} aprovado(s)</span>` : ''}${rs?.processing ? `<span class="tag warn">${rs.processing} em análise</span>` : ''}${rs?.rejected ? `<span class="tag err">${rs.rejected} reprovado(s)</span>` : ''}</div>
        <b class="cc-name">${esc(c.name)}</b>
        <span class="small faint">${c.source === 'local' ? 'planilha e link de feed' : esc(bcName[c.bc_id] || c.bc_id || '')} · ${esc(c.currency || 'BRL')}</span>
        <div class="meter" title="${c.valid} válidos de ${c.products}"><i style="width:${pct}%"></i></div>
        <div class="cc-foot"><span><b>${num(c.products)}</b> produtos</span><span class="ok-t">${num(c.valid)} válidos</span>${c.invalid ? `<span class="err-t">${num(c.invalid)} com erro</span>` : ''}
          <span class="cc-go">${ic('chevron')}</span></div></div></a>`;
  }).join('')}
    <button class="catcard new" id="newCat2"><span class="plus">${ic('plus', 'xl')}</span><b>Novo catálogo</b><span class="small faint">só no console ou direto no BC</span></button></div>`
    : `<div class="card">${emptyState('catalogos', 'Nenhum catálogo ainda', 'Crie o primeiro e importe a planilha ou o link de produtos da loja.', `<button class="btn primary" id="newCat3">${ic('plus')}Novo catálogo</button>`)}</div>`}`;
  const open = () => modal('Novo catálogo', `<div class="form" style="grid-template-columns:1fr 1fr">
      <label class="full">Nome<input id="cname" placeholder="Ex.: Loja X — Brasil" autofocus></label>
      <label>Moeda<input id="ccur" value="BRL"></label><label>País<input id="creg" value="BR"></label>
      <label class="full">Onde fica<select id="cwhere"><option value="">Só no console (planilha e link de feed)</option>${conns.bcs.map((b) => `<option value="${b.bc_id}" ${STATUS.tiktok ? '' : 'disabled'}>No BC ${esc(b.name)} (pela API)</option>`).join('')}</select>
        <span class="small muted">Dá para ligar ao TikTok depois, pela aba "Publicar".</span></label></div>`,
    `<button class="btn primary" id="create">${ic('plus')}Criar catálogo</button>`, (m) => {
      $('#create', m).onclick = (e) => run(e.target, async () => {
        const r = await api('POST', '/api/catalogs', { name: $('#cname', m).value.trim(), currency: $('#ccur', m).value.trim(), region: $('#creg', m).value.trim(), bc_id: $('#cwhere', m).value || undefined });
        m.close(); toast('Catálogo criado'); st.tab = 'importar'; location.hash = `#catalogos/${encodeURIComponent(r.catalog_id)}`;
      });
    });
  ['#newCat', '#newCat2', '#newCat3'].forEach((s) => $(s) && ($(s).onclick = open));
  $('#sync') && ($('#sync').onclick = (e) => run(e.target, async () => { for (const b of conns.bcs) await api('GET', `/api/catalogs?bc_id=${b.bc_id}&sync=1`); toast('Catálogos lidos do TikTok'); route(); }));
  if (location.hash.includes('novo')) open();
};

async function catalogPage(id) {
  const st = ROUTES.catalogos.st;
  const enc = encodeURIComponent(id);
  const PAGE = 100;
  const [conns, cat, fields, list] = await Promise.all([
    api('GET', '/api/connections'), api('GET', `/api/catalogs/${enc}`), FIELDS_CACHE.v ||= api('GET', '/api/catalogs/fields'),
    api('GET', `/api/catalogs/${enc}/products?limit=${PAGE}&offset=${st.page * PAGE}${st.filter ? `&status=${st.filter}` : ''}${st.review ? `&review=${st.review}` : ''}${st.q ? `&q=${encodeURIComponent(st.q)}` : ''}`),
  ]);
  if (view().dataset.route !== 'catalogos' || st.open !== id) return; // saiu da tela antes de carregar
  const bcName = Object.fromEntries(conns.bcs.map((b) => [b.bc_id, b.name]));
  const cur = cat.currency || 'BRL';
  const local = cat.source === 'local';
  const rs = cat.review_summary;
  const pages = Math.ceil(list.total / PAGE);
  const issues = (p) => [...(p.issues?.errors || []).map((x) => `✗ ${x}`), ...(p.issues?.warnings || []).map((x) => `! ${x}`)].join('\n');
  const RV = { approved: ['ok', 'aprovado'], rejected: ['err', 'reprovado'], processing: ['warn', 'em análise'], sent: ['warn', 'enviado, aguardando'], not_found: ['err', 'não está no TikTok'], not_sent: ['', 'não enviado'] };
  const why = (p) => { const i = p.review_info || {}; return [...(i.reasons || []).map((r) => `${r.reason || ''}${r.suggestion ? ` → ${r.suggestion}` : ''}`), ...(i.image_problem ? [i.image_problem] : []),
    ...(i.upload_issues || []).map((u) => `${u.kind} no envio${u.field ? ` (${u.field})` : ''}: ${u.issue || ''}${u.suggestion ? ` → ${u.suggestion}` : ''}`)]; };
  const rvTag = (p) => { const k = p.review_status || (p.sent_at ? 'sent' : 'not_sent'), [cls, label] = RV[k] || ['', k];
    return `<span class="tag ${cls}">${label}</span>${p.review_info?.eligible ? ' <span class="tag ok" title="aprovado, ativo e em estoque">pode anunciar</span>' : ''}`; };
  const okTag = (p) => (p.valid ? (p.issues?.warnings?.length ? `<span class="tag warn" title="${esc(issues(p))}">${p.issues.warnings.length} aviso(s)</span>` : '<span class="tag ok">válido</span>') : `<span class="tag err" title="${esc(issues(p))}">com erro</span>`);
  const price = (d) => (d.sale_price != null ? `<s>${money(d.price, cur)}</s> ${money(d.sale_price, cur)}` : d.price != null ? money(d.price, cur) : '—');
  const ago = (t) => { if (!t) return 'nunca'; const m = Math.round((Date.now() - new Date(t)) / 60000); return m < 1 ? 'agora' : m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.round(m / 60)} h` : new Date(t).toLocaleString('pt-BR'); };
  const TABS = [['produtos', 'Produtos', 'package'], ['importar', 'Importar', 'upload'], ['publicar', 'Publicar no TikTok', 'massa'], ['config', 'Configurações', 'ajustes']];
  const kpi = (icon, l, v, cls = '', h = '') => `<div class="kpi"><div class="l">${ic(icon)}${l}</div><div class="v ${cls}">${v}</div>${h ? `<div class="h">${h}</div>` : ''}</div>`;

  /* ---- abas ---- */
  const productsTab = () => `
    ${!local ? `<div class="review-strip"><div class="rs-l">${ic('shield')}<div><b>Aprovação no TikTok</b><span class="small faint">conferido ${ago(cat.review_checked_at)}${rs?.processing || rs?.not_found ? ' · a análise leva de minutos a algumas horas' : ''}</span></div></div>
      <div class="row">${rs ? [['approved', 'ok', 'aprovados'], ['processing', 'warn', 'em análise'], ['rejected', 'err', 'reprovados'], ['not_found', 'err', 'fora do TikTok'], ['not_sent', '', 'não enviados']]
        .filter(([k]) => rs[k]).map(([k, c, l]) => `<button class="chip ${st.review === k ? 'on' : ''}" data-rv="${st.review === k ? '' : k}"><span class="tag ${c}">${rs[k]}</span>${l}</button>`).join('')
        + `<span class="chip static"><span class="tag ok">${rs.eligible || 0}</span>podem ir para anúncio</span>` : `<span class="small muted">${cat.sent ? 'Ainda não conferido.' : 'Envie pela aba "Publicar" para ver a aprovação.'}</span>`}
      ${STATUS.tiktok && cat.sent ? `<button class="btn sm" id="review2">${ic('refresh')}Atualizar</button>` : ''}</div></div>` : ''}
    <div class="toolbar"><div class="seg">${[['', 'Todos'], ['valid', 'Válidos'], ['invalid', 'Com erro'], ...(!local ? [['unsent', 'Não enviados']] : [])].map(([k, l]) => `<button class="btn sm ${st.filter === k ? 'primary' : ''}" data-f="${k}">${l}</button>`).join('')}</div>
      <div class="search">${ic('search')}<input id="pq" placeholder="Buscar SKU ou nome" value="${esc(st.q)}"></div>
      <div class="push"><div class="seg" title="modo de exibição"><button class="btn sm icon ${st.grid ? 'primary' : ''}" data-v="1" aria-label="grade">${ic('painel')}</button><button class="btn sm icon ${st.grid ? '' : 'primary'}" data-v="0" aria-label="lista">${ic('menu')}</button></div>
      <button class="btn sm primary" id="padd">${ic('plus')}Produto</button></div></div>
    ${list.items.length ? (st.grid ? `<div class="pgrid">${list.items.map((p) => { const d = p.data, w = why(p); return `<div class="pcard ${p.valid ? '' : 'bad'}" data-edit="${esc(p.sku_id)}" tabindex="0">
        <label class="pc-check" data-stop><input type="checkbox" data-sku="${esc(p.sku_id)}"></label>
        <div class="pc-img">${d.image_link ? `<img src="${esc(d.image_link)}" alt="" loading="lazy" data-err="noimg">` : '<span class="pc-noimg">sem imagem</span>'}</div>
        <div class="pc-body"><span class="pc-title">${esc(d.title || '(sem título)')}</span><span class="pc-price">${price(d)}</span>
          <span class="small faint mono">${esc(p.sku_id)}</span>
          <div class="pc-tags">${okTag(p)}${local ? '' : rvTag(p)}</div>
          ${w.length ? `<span class="small ${p.review_status === 'rejected' ? 'err-t' : 'muted'} pc-why" title="${esc(w.join('\n'))}">${esc(w[0])}</span>` : ''}</div></div>`; }).join('')}</div>`
      : `<table><thead><tr><th><input type="checkbox" id="pall"></th><th></th><th>SKU</th><th>Produto</th><th class="n">Preço</th><th>Estoque</th><th>Situação</th>${local ? '' : '<th>Aprovação TikTok</th>'}</tr></thead><tbody>
      ${list.items.map((p) => `<tr><td><input type="checkbox" data-sku="${esc(p.sku_id)}"></td>
        <td>${p.data.image_link ? `<img class="thumb" src="${esc(p.data.image_link)}" alt="" loading="lazy" data-err="hide">` : ''}</td>
        <td class="mono">${esc(p.sku_id)}</td><td><a href="#" data-edit="${esc(p.sku_id)}">${esc(p.data.title || '(sem título)')}</a>${p.data.brand ? `<div class="small muted">${esc(p.data.brand)}</div>` : ''}</td>
        <td class="n">${price(p.data)}</td><td class="small">${esc(p.data.availability || '')}</td><td>${okTag(p)}${p.valid ? '' : `<div class="small err-t">${esc(p.issues?.errors?.[0] || '')}</div>`}</td>
        ${local ? '' : `<td class="small">${rvTag(p)}${why(p).length ? `<div class="small muted" style="max-width:320px">${why(p).slice(0, 2).map(esc).join('<br>')}</div>` : ''}</td>`}</tr>`).join('')}</tbody></table>`)
      : emptyState('package', st.q || st.filter || st.review ? 'Nada com esse filtro' : 'Nenhum produto ainda', st.q || st.filter || st.review ? 'Mude o filtro ou a busca.' : 'Importe a planilha ou o link de produtos da loja.', st.q || st.filter || st.review ? '' : '<button class="btn primary" data-tab="importar">Importar produtos</button>')}
    <div class="row" style="margin-top:14px">${pages > 1 ? `<button class="btn sm" id="pprev" ${st.page ? '' : 'disabled'}>‹</button><span class="small muted">página ${st.page + 1} de ${pages}</span><button class="btn sm" id="pnext" ${st.page + 1 < pages ? '' : 'disabled'}>›</button>` : `<span class="small faint">${list.total} produto(s)</span>`}</div>
    <div class="bulk" id="bulk"><span id="bulkn"></span><button class="btn sm ghost" id="pnone">Desmarcar</button>
      ${!local ? `<input id="psname" placeholder="nome do conjunto"><button class="btn sm" id="pset">${ic('plus')}Criar conjunto</button>` : ''}<button class="btn sm danger" id="pdel">${ic('trash')}Remover</button></div>`;

  const importTab = () => `<div class="split"><div>
      <h2>Importar produtos</h2><p class="muted small">Atualiza pelo SKU: o que já existe é atualizado, o que é novo entra.</p>
      <label class="drop" id="drop">${ic('upload', 'xl')}<b>Solte o arquivo aqui ou clique para escolher</b><span class="small faint">CSV, TSV, XML do Google Shopping ou JSON</span><span class="small" id="fname"></span>
        <input type="file" id="pfile" accept=".csv,.tsv,.txt,.xml,.json,text/csv,text/xml" hidden></label>
      <div class="or"><span>ou</span></div>
      <div class="form" style="grid-template-columns:1fr"><label>Link (Google Planilhas aberto para leitura, CSV ou feed XML da loja)<input id="purl" type="url" placeholder="https://docs.google.com/spreadsheets/d/..."></label>
        <label>Modo<select id="pmode"><option value="upsert">Atualizar e acrescentar (pelo SKU)</option><option value="replace">Substituir o catálogo inteiro</option></select></label></div>
      <div class="row" style="margin-top:14px"><button class="btn primary" id="pimport">${ic('upload')}Importar</button><a class="btn ghost" href="/api/catalogs/template.csv">${ic('download')}Planilha modelo</a></div>
      <div id="report"></div></div>
    <div class="side-note"><h3>Colunas aceitas</h3><p class="small muted">As do TikTok (sku_id, title, description, price, sale_price, link, image_link, brand, availability, google_product_category…) ou em português (código, nome, descrição, preço, preço promocional, url, imagem, marca, disponibilidade, categoria_google…).</p>
      <h3>Preço</h3><p class="small muted">Pode vir como 199,90 · R$ 1.299,90 · 199.90 BRL.</p>
      <h3>Categoria do Google</h3><p class="small muted">Quem vier sem categoria herda a do catálogo (aba Configurações)${cat.google_category ? `: <b>${esc(cat.google_category)}</b>` : ', que ainda não foi definida'}.</p></div></div>`;

  const publishTab = () => `<div class="split"><div>
      <h2>Pela API do TikTok</h2>
      ${STATUS.tiktok ? `<p class="muted small">${local ? 'Liga este catálogo a um BC e envia os produtos válidos. Depois disso, "Enviar o que mudou" manda só o que foi alterado.' : `Ligado ao BC <b>${esc(bcName[cat.bc_id] || cat.bc_id)}</b>. ${cat.sent} de ${cat.valid} válido(s) já enviados.`}</p>
        <div class="form">${local ? `<label>Business Center<select id="pushbc">${conns.bcs.map((b) => `<option value="${b.bc_id}">${esc(b.name)}</option>`).join('')}</select></label>
          <label>Catálogo do TikTok<input id="pushcat" placeholder="vazio = criar um novo no BC"></label>` : ''}</div>
        <div class="row" style="margin-top:12px"><button class="btn primary" id="push" ${local && !conns.bcs.length ? 'disabled' : ''}>${ic('upload')}${local ? 'Ligar ao TikTok e enviar' : `Enviar o que mudou${cat.valid - cat.sent > 0 ? ` (${cat.valid - cat.sent})` : ''}`}</button>
          ${!local ? `<button class="btn" id="feedApi">${ic('link')}Cadastrar o link de feed no TikTok</button>` : ''}</div>`
      : '<p class="muted small">Disponível quando o app do TikTok estiver configurado. Até lá, use o link de feed ou a planilha.</p>'}
      <hr><h2>Pelo link de feed</h2><p class="muted small">O TikTok relê o link sozinho todo dia: o que você mudar aqui chega lá no dia seguinte. Só produtos válidos entram.</p>
      <div class="copybox"><span class="mono">${esc(cat.feed_url || '')}</span><button class="btn sm" data-copy="${esc(cat.feed_url || '')}">${ic('copy')}Copiar</button></div>
      <ol class="steps-v"><li>No TikTok Ads Manager abra <b>Ferramentas → Catálogos</b>.</li><li>Crie um catálogo de e-commerce em <b>${esc(cur)}</b> (ou abra o que já existe).</li>
        <li><b>Adicionar produtos → Feed de dados</b>: cole o link e escolha atualização <b>diária</b>.</li></ol>
      <hr><h2>Pela planilha</h2><p class="muted small">No Catalog Manager, <b>Adicionar produtos → Planilha</b> com este arquivo.</p>
      <a class="btn" href="/api/catalogs/${enc}/export.csv">${ic('download')}Baixar planilha TikTok</a></div>
    <div class="side-note"><h3>Resumo</h3><ul class="facts"><li><span>Válidos</span><b>${num(cat.valid)}</b></li><li><span>Com erro</span><b class="${cat.invalid ? 'err-t' : ''}">${num(cat.invalid)}</b></li>
      ${!local ? `<li><span>Enviados pela API</span><b>${num(cat.sent)}</b></li><li><span>Aprovados</span><b class="ok-t">${num(rs?.approved || 0)}</b></li>` : ''}<li><span>Moeda</span><b>${esc(cur)}</b></li></ul>
      ${(rs?.uploads || []).filter((u) => u.status || u.error).map((u) => `<p class="small muted">Último envio: ${u.error ? `<span class="err-t">${esc(u.error)}</span>` : `${esc(u.status || '')} · ${u.added ?? 0} novo(s), ${u.updated ?? 0} atualizado(s)${u.errors ? `, <span class="err-t">${u.errors} erro(s)</span>` : ''}${u.warnings ? `, ${u.warnings} aviso(s)` : ''}`}</p>`).join('')}</div></div>`;

  const configTab = () => `<div class="split"><div>
      <h2>Catálogo</h2><div class="form" style="grid-template-columns:2fr 1fr 1fr"><label>Nome<input id="ename" value="${esc(cat.name)}"></label><label>Moeda<input id="ecur" value="${esc(cur)}"></label><label>País<input id="ereg" value="${esc(cat.region || 'BR')}"></label></div>
      <h2 style="margin-top:26px">Categoria do Google</h2>
      <p class="muted small">O TikTok usa a categoria para entender o produto e entregar melhor o anúncio. Produtos sem categoria própria herdam esta (no envio pela API, no feed e na planilha).</p>
      <div class="form" style="grid-template-columns:1fr"><label>Categoria padrão<select id="egcat"><option value="">— sem categoria padrão —</option></select>
        <span class="small faint" id="egpath">${cat.google_category ? esc(cat.google_category) : ''}</span></label>
        <label>Ou outra (número ou caminho em inglês da lista do Google)<input id="egfree" placeholder="ex.: 5598 ou Apparel & Accessories > Clothing > Outerwear"></label></div>
      <div class="row" style="margin-top:14px"><button class="btn primary" id="esavecat">${ic('check')}Salvar</button></div></div>
    <div class="side-note danger-zone"><h3>Zona de cuidado</h3>
      <p class="small muted">Trocar o link do feed faz o link antigo parar de funcionar: troque também no TikTok.</p><button class="btn sm" id="rotate">${ic('refresh')}Trocar link do feed</button>
      <p class="small muted" style="margin-top:18px">Remover apaga o catálogo e os ${cat.products} produto(s) só do console. No TikTok nada muda.</p><button class="btn sm danger" id="delCat">${ic('trash')}Remover catálogo</button></div></div>`;

  const body = { produtos: productsTab, importar: importTab, publicar: publishTab, config: configTab }[st.tab] || productsTab;
  view().innerHTML = `<div class="head"><a class="eyebrow link" href="#catalogos">${ic('back')}Catálogos</a><h1>${esc(cat.name)}</h1>
      <span class="sub">${local ? '<span class="tag">só no console</span>' : `<span class="tag info">TikTok</span> ${esc(bcName[cat.bc_id] || cat.bc_id)}`} · <span class="mono">${esc(cat.catalog_id)}</span>${cat.google_category ? ` · <span title="categoria do Google padrão">${esc(cat.google_category.split(' > ').pop())}</span>` : ''}</span>
      <div class="push"><button class="btn" data-copy="${esc(cat.feed_url || '')}">${ic('link')}Copiar link do feed</button><a class="btn" href="/api/catalogs/${enc}/export.csv">${ic('download')}Planilha</a></div></div>
    <div class="kpis">${kpi('package', 'Produtos', num(cat.products))}${kpi('check', 'Válidos', num(cat.valid), cat.valid ? 'ok' : '', cat.products ? `${Math.round((cat.valid / cat.products) * 100)}% do catálogo` : '')}
      ${kpi('alert', 'Com erro', num(cat.invalid), cat.invalid ? 'err' : '', cat.invalid ? 'corrija ou remova' : 'nenhum')}
      ${local ? kpi('link', 'Feed', 'ativo', '', 'o TikTok relê todo dia') : kpi('shield', 'Aprovados no TikTok', num(rs?.approved || 0), rs?.approved ? 'ok' : '', rs ? `${num(rs.processing || 0)} em análise · ${num(rs.rejected || 0)} reprovado(s)` : 'ainda não conferido')}</div>
    <nav class="tabs" role="tablist">${TABS.map(([k, l, i]) => `<button role="tab" class="${st.tab === k ? 'on' : ''}" data-tab="${k}">${ic(i)}${l}${k === 'produtos' ? `<span class="count">${num(cat.products)}</span>` : ''}</button>`).join('')}</nav>
    <div class="card tabbody">${body()}</div>`;

  /* ---- ações ---- */
  const again = () => catalogPage(id);
  $$('[data-tab]').forEach((b) => (b.onclick = () => { st.tab = b.dataset.tab; again().then(() => $('.tabbody')?.classList.add('swap')); }));
  $$('[data-copy]').forEach((el) => (el.onclick = () => copy(el.dataset.copy)));

  if (st.tab === 'produtos') {
    $$('[data-f]').forEach((b) => (b.onclick = () => { st.filter = b.dataset.f; st.page = 0; again(); }));
    $$('[data-rv]').forEach((b) => (b.onclick = () => { st.review = b.dataset.rv; st.page = 0; again(); }));
    $$('[data-v]').forEach((b) => (b.onclick = () => { st.grid = b.dataset.v === '1'; again(); }));
    $('#pq').onchange = (e) => { st.q = e.target.value.trim(); st.page = 0; again(); };
    $('#pprev') && ($('#pprev').onclick = () => { st.page--; again(); });
    $('#pnext') && ($('#pnext').onclick = () => { st.page++; again(); });
    const marked = () => $$('[data-sku]').filter((c) => c.checked).map((c) => c.dataset.sku);
    const bulk = () => { const n = marked().length; $('#bulk').classList.toggle('on', n > 0); $('#bulkn').textContent = `${n} marcado(s)`; $$('.pcard').forEach((c) => c.classList.toggle('sel', !!$('[data-sku]', c)?.checked)); };
    $$('[data-sku]').forEach((c) => (c.onchange = bulk));
    $('#pall') && ($('#pall').onchange = (e) => { $$('[data-sku]').forEach((c) => (c.checked = e.target.checked)); bulk(); });
    $('#pnone').onclick = () => { $$('[data-sku]').forEach((c) => (c.checked = false)); bulk(); };
    $('#pdel').onclick = (e) => { const s = marked(); confirm(`Remover ${s.length} produto(s)?`) && run(e.target, async () => { await api('POST', `/api/catalogs/${enc}/products/delete`, { sku_ids: s }); toast('Produtos removidos'); again(); }); };
    $('#pset') && ($('#pset').onclick = (e) => run(e.target, async () => {
      const s = marked(); if (!$('#psname').value.trim()) throw new Error('dê um nome ao conjunto');
      await api('POST', `/api/catalogs/${enc}/sets`, { name: $('#psname').value.trim(), sku_ids: s }); toast('Conjunto criado'); again();
    }));
    const doReview = async () => { const r = await api('POST', `/api/catalogs/${enc}/review`); AR[id] = Date.now(); toast(`${r.approved} aprovado(s), ${r.processing} em análise, ${r.rejected} reprovado(s)`); again(); };
    $('#review2') && ($('#review2').onclick = (e) => run(e.target, doReview));
    $('#padd').onclick = () => productEditor(null);
    $$('[data-edit]').forEach((a) => {
      const openIt = (ev) => { if (ev.target.closest('[data-stop]')) return; ev.preventDefault(); productEditor(list.items.find((x) => x.sku_id === a.dataset.edit)); };
      a.onclick = openIt; a.onkeydown = (ev) => ev.key === 'Enter' && openIt(ev);
    });
  }
  if (st.tab === 'importar') {
    const drop = $('#drop'), file = $('#pfile');
    const pick = () => { $('#fname').textContent = file.files[0] ? `Escolhido: ${file.files[0].name}` : ''; drop.classList.toggle('has', !!file.files[0]); };
    file.onchange = pick;
    drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); file.files = e.dataTransfer.files; pick(); };
    $('#pimport').onclick = (e) => run(e.target, async () => {
      const mode = $('#pmode').value, url = $('#purl').value.trim(), f = file.files[0];
      if (!f && !url) throw new Error('escolha o arquivo ou cole o link');
      if (mode === 'replace' && !confirm('Substituir: os produtos que não estiverem no arquivo serão removidos. Continuar?')) return;
      let r;
      if (url) r = await api('POST', `/api/catalogs/${enc}/products`, { url, mode });
      else {
        const parts = splitCsv(await f.text(), f.name);
        r = null;
        for (let i = 0; i < parts.length; i++) {
          const x = await api('POST', `/api/catalogs/${enc}/products`, { text: parts[i], filename: f.name, mode: i === 0 ? mode : 'upsert' });
          r = r ? { ...x, received: r.received + x.received, saved: r.saved + x.saved, valid: r.valid + x.valid, invalid: r.invalid + x.invalid, errors: [...r.errors, ...x.errors].slice(0, 100), duplicates: [...r.duplicates, ...x.duplicates], ignored_columns: [...new Set([...r.ignored_columns, ...x.ignored_columns])] } : x;
        }
      }
      ROUTES.catalogos.lastReport = r;
      toast(`${r.valid} válidos, ${r.invalid} com erro`); again();
    });
    const rep = ROUTES.catalogos.lastReport;
    if (rep) {
      ROUTES.catalogos.lastReport = null;
      $('#report').innerHTML = `<div class="banner ${rep.invalid ? '' : 'info'}" style="margin-top:16px"><b>Importação:</b> ${rep.received} linha(s), ${rep.saved} produto(s) salvos: <span class="ok-t">${rep.valid} válidos</span>, <span class="${rep.invalid ? 'err-t' : ''}">${rep.invalid} com erro</span>.
        ${rep.duplicates.length ? `<br>SKU repetido no arquivo (ficou a última linha): ${esc(rep.duplicates.slice(0, 10).join(', '))}${rep.duplicates.length > 10 ? '…' : ''}` : ''}
        ${rep.ignored_columns.length ? `<br>Colunas ignoradas: ${esc(rep.ignored_columns.join(', '))}` : ''}
        ${rep.errors.length ? `<ul class="small" style="margin:6px 0 0;padding-left:18px">${rep.errors.slice(0, 15).map((x) => `<li>linha ${x.line}${x.sku_id ? ` (${esc(x.sku_id)})` : ''}: ${esc(x.errors.join('; '))}</li>`).join('')}</ul>` : ''}
        <div class="row" style="margin-top:8px"><button class="btn sm" data-tab="produtos">Ver produtos</button></div></div>`;
      $$('#report [data-tab]').forEach((b) => (b.onclick = () => { st.tab = 'produtos'; st.filter = rep.invalid ? 'invalid' : ''; again(); }));
    }
  }
  if (st.tab === 'publicar') {
    $('#push') && ($('#push').onclick = (e) => run(e.target, async () => {
      const r = await api('POST', `/api/catalogs/${enc}/push`, local ? { bc_id: $('#pushbc').value, tiktok_catalog_id: $('#pushcat').value.trim() || undefined } : {});
      toast(`${r.sent} produto(s) enviados ao TikTok`); st.tab = 'produtos';
      if (r.catalog_id !== id) { st.open = r.catalog_id; location.hash = `#catalogos/${encodeURIComponent(r.catalog_id)}`; } else again();
    }));
    $('#feedApi') && ($('#feedApi').onclick = (e) => run(e.target, async () => { await api('POST', `/api/catalogs/${enc}/feed`, {}); toast('Feed cadastrado no TikTok (relê todo dia)'); }));
  }
  if (st.tab === 'config') {
    googleCats().then((cats) => {
      const sel = $('#egcat'); if (!sel) return;
      const curPath = cat.google_category || '';
      sel.innerHTML += cats.map((c) => `<option value="${c.id}" ${c.path === curPath ? 'selected' : ''}>${esc(c.label)} · ${c.id}</option>`).join('');
      if (curPath && !cats.some((c) => c.path === curPath)) $('#egfree').value = curPath;
      sel.onchange = () => { $('#egpath').textContent = cats.find((c) => String(c.id) === sel.value)?.path || ''; };
    });
    $('#esavecat').onclick = (e) => run(e.target, async () => {
      const google = $('#egfree').value.trim() || $('#egcat').value;
      const before = cat.google_category || '';
      const r = await api('PATCH', `/api/catalogs/${enc}`, { name: $('#ename').value.trim(), currency: $('#ecur').value.trim(), region: $('#ereg').value.trim(), google_category: google });
      toast(r.google_category !== (before || null) && !local && r.sent < r.valid ? 'Salvo. Envie de novo pela aba "Publicar" para o TikTok receber a categoria.' : 'Salvo', 5000);
      again();
    });
    $('#rotate').onclick = (e) => confirm('Trocar o link? O link antigo para de funcionar e precisa ser trocado no TikTok.') && run(e.target, async () => { await api('POST', `/api/catalogs/${enc}/feed-token`); toast('Link trocado'); again(); });
    $('#delCat').onclick = (e) => confirm(`Remover "${cat.name}" e os ${cat.products} produtos do console? No TikTok nada muda.`) && run(e.target, async () => { await api('DELETE', `/api/catalogs/${enc}`); st.open = null; location.hash = '#catalogos'; });
  }

  // confere a aprovação sozinho ao abrir (no máximo a cada 10 min), sem travar a tela
  const AR = (ROUTES.catalogos.autoReview ||= {});
  const lastAuto = Math.max(AR[id] || 0, cat.review_checked_at ? new Date(cat.review_checked_at).getTime() : 0);
  if (!local && STATUS.tiktok && cat.sent && Date.now() - lastAuto > 10 * 60000) {
    AR[id] = Date.now();
    api('POST', `/api/catalogs/${enc}/review`).then(() => { if (st.open === id && st.tab === 'produtos' && view().dataset.route === 'catalogos') again(); }).catch(() => {});
  }

  // editor do produto: painel lateral
  async function productEditor(p) {
    const data = p?.data || {};
    const shown = fields.filter((f) => !/^custom_label_[1-4]$/.test(f.key));
    const cats = await googleCats().catch(() => []);
    const groups = [['Essencial', ['sku_id', 'title', 'description', 'price', 'sale_price', 'availability', 'condition']], ['Links e mídia', ['link', 'image_link', 'additional_image_link', 'video_link']],
      ['Categoria', ['google_product_category', 'product_type', 'brand', 'item_group_id']]];
    const inGroups = new Set(groups.flatMap((g) => g[1]));
    groups.push(['Detalhes', shown.map((f) => f.key).filter((k) => !inGroups.has(k))]);
    const fld = (k) => { const f = shown.find((x) => x.key === k); if (!f) return '';
      if (MEDIA_FIELDS[k]) return mediaField(k, data[k] ?? '');
      const val = k === 'sku_id' ? p?.sku_id || '' : data[k] ?? '';
      const input = k === 'description' ? `<textarea data-k="${k}" style="font-family:inherit;min-height:84px">${esc(val)}</textarea>`
        : `<input data-k="${k}" value="${esc(val)}" ${k === 'sku_id' && p ? 'readonly' : ''} ${k === 'google_product_category' ? `list="gcats" placeholder="${esc(cat.google_category ? `herda: ${cat.google_category}` : 'ex.: 201 ou Relógios')}"` : ''}>`;
      return `<label class="${['description', 'title', 'link', 'image_link', 'additional_image_link', 'google_product_category'].includes(k) ? 'full' : ''}">${k}${f.req ? ' *' : ''}${input}${f.help ? `<span class="muted small">${esc(f.help)}</span>` : ''}</label>`; };
    drawer(p ? esc(data.title || p.sku_id) : 'Novo produto', `${p?.data?.image_link ? `<img class="dr-img" src="${esc(p.data.image_link)}" alt="" data-err="remove">` : ''}
      ${p && !p.valid ? `<div class="banner">${esc(p.issues.errors.join(' · '))}</div>` : ''}
      ${p && why(p).length ? `<div class="banner info">${why(p).map(esc).join('<br>')}</div>` : ''}
      <datalist id="gcats">${cats.map((c) => `<option value="${c.id}">${esc(c.label)} — ${esc(c.path)}</option>`).join('')}</datalist>
      ${groups.map(([g, keys]) => `<h3>${g}</h3><div class="form" style="grid-template-columns:1fr 1fr">${keys.map(fld).join('')}</div>`).join('')}`,
    `${cat.source === 'tiktok' ? '<label class="inline small" style="margin-right:auto"><input type="checkbox" id="epush" checked>Enviar ao TikTok ao salvar</label>' : ''}<button class="btn primary" id="esave">${ic('check')}Salvar</button>`, (dr) => {
      bindMediaFields(dr, () => $('[data-k=title]', dr)?.value || p?.sku_id || '');
      $('#esave', dr).onclick = (e) => run(e.target, async () => {
        const body = {};
        $$('[data-k]', dr).forEach((el) => { if (el.dataset.k !== 'sku_id') body[el.dataset.k] = el.value.trim(); });
        const sku = p?.sku_id || $('[data-k=sku_id]', dr).value.trim();
        if (!sku) throw new Error('informe o SKU');
        for (const k of Object.keys(body)) if (body[k] === '' && (data[k] === undefined || data[k] === '')) delete body[k];
        if ($('[data-mf][data-busy]', dr)) throw new Error('espere o envio da mídia terminar');
        const r = await api('PUT', `/api/catalogs/${enc}/products/${encodeURIComponent(sku)}`, body);
        let msg = r.valid ? 'Produto salvo e válido' : `Salvo com erro: ${r.errors[0]}`;
        if (r.valid && $('#epush', dr)?.checked) {
          try { const pr = await api('POST', `/api/catalogs/${enc}/push`, {}); msg = `Produto salvo e enviado ao TikTok (${pr.sent} na fila de aprovação)`; }
          catch (err) { msg = `Produto salvo, mas o envio ao TikTok falhou: ${err.message}`; }
        }
        toast(msg, 6000); dr.close(); again();
      });
    });
  }
}
const FIELDS_CACHE = {};
/* ---------------- Mídia (fotos e vídeos guardados no console) ---------------- */
const MB = 1048576;
const fmtBytes = (b) => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(2)} GB` : b >= MB ? `${(b / MB).toFixed(1)} MB` : (b > 0 ? `${Math.max(1, Math.round(b / 1024))} KB` : "0 KB"));
const fmtDur = (d) => (d ? `${Math.floor(d / 60)}:${String(Math.round(d % 60)).padStart(2, '0')}` : '');
let blobPut = null;
const putBlob = async (...a) => { blobPut ||= (await import('/app/blob-client.js')).put; return blobPut(...a); };

// Foto: lê no navegador, deixa entre 500 e 2048 px, fundo branco, JPG (o formato que o TikTok sempre aceita)
async function processImage(file) {
  const bmp = await createImageBitmap(file).catch(() => { throw new Error('não consegui abrir esta imagem (use JPG, PNG ou WEBP)'); });
  const min = Math.min(bmp.width, bmp.height), max = Math.max(bmp.width, bmp.height);
  let k = 1, notes = [];
  if (min < 500) { k = 500 / min; notes.push(`foto pequena (${bmp.width}×${bmp.height}): ampliada para o mínimo de 500 px`); }
  if (max * k > 2048) k = 2048 / max;
  const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  const cv = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, w, h); cx.imageSmoothingQuality = 'high'; cx.drawImage(bmp, 0, 0, w, h);
  const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.88));
  return { blob, width: w, height: h, notes, name: file.name.replace(/\.[^.]*$/, '') + '.jpg' };
}
// Vídeo: lê duração e tamanho e tira a capa (quadro de ~1 s)
function probeVideo(file) {
  return new Promise((resolve) => {
    const v = document.createElement('video'); const url = URL.createObjectURL(file);
    let done = false; const end = (r) => { if (done) return; done = true; URL.revokeObjectURL(url); resolve(r); };
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
    v.onloadedmetadata = () => { v.currentTime = Math.min(1, (v.duration || 2) / 3); };
    v.onseeked = () => {
      const w = v.videoWidth, h = v.videoHeight, k = Math.min(1, 720 / Math.max(w, h));
      const cv = Object.assign(document.createElement('canvas'), { width: Math.round(w * k), height: Math.round(h * k) });
      try { cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height); cv.toBlob((b) => end({ width: w, height: h, duration: v.duration, poster: b }), 'image/jpeg', 0.82); }
      catch { end({ width: w, height: h, duration: v.duration, poster: null }); }
    };
    v.onerror = () => end({ width: null, height: null, duration: null, poster: null });
    setTimeout(() => end({ width: v.videoWidth || null, height: v.videoHeight || null, duration: v.duration || null, poster: null }), 12000);
  });
}
function videoNotes(m) {
  const n = [];
  if (m.width && m.height && m.width >= m.height) n.push('o TikTok entrega melhor vídeo vertical (9:16)');
  if (m.duration && m.duration < 5) n.push('vídeo curto demais (menos de 5 s)');
  if (m.duration && m.duration > 60) n.push('vídeo com mais de 60 s: o TikTok recomenda até 60 s no catálogo');
  if (m.width && Math.min(m.width, m.height) < 540) n.push('resolução baixa (menos de 540 px no lado menor)');
  if (!m.width) n.push('o navegador não conseguiu ler este vídeo (ex.: HEVC); ele foi guardado assim mesmo');
  return n;
}
// Envia um arquivo à mídia do cliente. onStep(texto, porcentagem)
async function uploadMedia(file, onStep = () => {}) {
  const isImg = /^image\//.test(file.type) || /\.(jpe?g|png|webp|heic)$/i.test(file.name);
  const isVid = /^video\//.test(file.type) || /\.(mp4|mov|m4v|webm)$/i.test(file.name);
  if (!isImg && !isVid) throw new Error(`${file.name}: envie foto (JPG, PNG, WEBP) ou vídeo (MP4, MOV)`);
  if (isImg) {
    onStep('Tratando a foto…', 3);
    const im = await processImage(file);
    const t = await api('POST', '/api/media/upload', { kind: 'image', name: im.name, size: im.blob.size, type: 'image/jpeg' });
    const b = await putBlob(t.pathname, im.blob, { access: 'public', token: t.token, contentType: 'image/jpeg', onUploadProgress: (e) => onStep('Enviando…', e.percentage) });
    const m = await api('POST', '/api/media', { kind: 'image', url: b.url, name: im.name, size: im.blob.size, width: im.width, height: im.height });
    return { ...m, notes: im.notes };
  }
  onStep('Lendo o vídeo…', 2);
  const info = await probeVideo(file);
  const type = file.type || (/\.mov$/i.test(file.name) ? 'video/quicktime' : 'video/mp4');
  const t = await api('POST', '/api/media/upload', { kind: 'video', name: file.name, size: file.size, type });
  const b = await putBlob(t.pathname, file, { access: 'public', token: t.token, contentType: type, multipart: file.size > 20 * MB, onUploadProgress: (e) => onStep('Enviando…', Math.min(97, e.percentage)) });
  let poster_url = null;
  if (info.poster) {
    try { const pt = await api('POST', '/api/media/upload', { kind: 'image', poster: true, name: file.name.replace(/\.[^.]*$/, '') + '-capa.jpg', size: info.poster.size, type: 'image/jpeg' });
      poster_url = (await putBlob(pt.pathname, info.poster, { access: 'public', token: pt.token, contentType: 'image/jpeg' })).url; } catch { /* sem capa */ }
  }
  const m = await api('POST', '/api/media', { kind: 'video', url: b.url, name: file.name, size: file.size, width: info.width, height: info.height, duration: info.duration, poster_url });
  return { ...m, notes: videoNotes(info) };
}
// Escolher um arquivo já enviado
function pickMedia(kind, multiple = false) {
  return new Promise((resolve) => {
    let chosen = new Set(), got = null;
    const d = modal(kind === 'video' ? 'Escolher vídeo da sua mídia' : 'Escolher foto da sua mídia', `<div class="mgrid pick" id="pk"><div class="muted small">Carregando…</div></div>`,
      `<button class="btn primary" id="pkok">${ic('check')}Usar</button>`, async (dlg) => {
        const r = await api('GET', `/api/media?kind=${kind}`);
        $('#pk', dlg).innerHTML = r.items.length ? r.items.map((m) => mediaCard(m, true)).join('') : emptyState(kind === 'video' ? 'video' : 'image', 'Nada enviado ainda', 'Envie pelo botão ao lado do campo ou na página Mídia.');
        $$('[data-mid]', dlg).forEach((c) => (c.onclick = () => {
          const id = c.dataset.mid;
          if (!multiple) { chosen = new Set([id]); $$('[data-mid]', dlg).forEach((x) => x.classList.toggle('on', x === c)); }
          else { chosen.has(id) ? chosen.delete(id) : chosen.add(id); c.classList.toggle('on'); }
        }));
        $('#pkok', dlg).onclick = () => { got = r.items.filter((m) => chosen.has(String(m.id))); dlg.close(); };
        dlg.addEventListener('close', () => resolve(got || []));
      });
    d.addEventListener('close', () => resolve(got || []));
  });
}
function mediaCard(m, pick = false) {
  const thumb = m.kind === 'image' ? m.url : m.poster_url;
  return `<div class="mcard" ${pick ? `data-mid="${m.id}" role="button" tabindex="0"` : `data-card="${m.id}"`}>
    <div class="mthumb ${m.kind}">${thumb ? `<img src="${esc(thumb)}" alt="" loading="lazy">` : `<span>${ic(m.kind === 'video' ? 'video' : 'image', 'lg')}</span>`}
      ${m.kind === 'video' ? `<i class="mbadge">${ic('play')}${fmtDur(Number(m.duration))}</i>` : ''}${pick ? `<i class="mcheck">${ic('check')}</i>` : ''}</div>
    <div class="minfo"><b title="${esc(m.name)}">${esc(m.name)}</b><span>${m.width ? `${m.width}×${m.height} · ` : ''}${fmtBytes(Number(m.size))}</span></div>
    ${pick ? '' : `<div class="mact"><button class="btn sm ghost" data-copy="${esc(m.url)}" title="Copiar link">${ic('copy')}</button><a class="btn sm ghost" href="${esc(m.url)}" target="_blank" rel="noopener" title="Abrir">${ic('external')}</a><button class="btn sm ghost danger" data-mdel="${m.id}" title="Apagar">${ic('trash')}</button></div>`}
  </div>`;
}
// Campo de mídia no editor do produto (image_link, additional_image_link, video_link)
const MEDIA_FIELDS = { image_link: ['image', 'Foto principal', 'JPG ou PNG, mínimo 500×500 (tratamos a foto sozinhos)'], additional_image_link: ['image', 'Outras fotos', 'até 10 fotos'], video_link: ['video', 'Vídeo do produto', 'MP4 ou MOV, vertical 9:16, 5 a 60 s'] };
function mediaField(k, val) {
  const [kind, label, help] = MEDIA_FIELDS[k];
  const multi = k === 'additional_image_link';
  return `<div class="full mf" data-mf="${k}" data-kind="${kind}"><span class="lbl">${label} <span class="muted small">· ${help}</span></span>
    <div class="mf-prev"></div>
    <div class="mf-drop" tabindex="0">${ic('upload')}<span><b>${multi ? 'Arraste as fotos' : kind === 'video' ? 'Arraste o vídeo' : 'Arraste a foto'}</b> ou clique para escolher do computador</span>
      <input type="file" hidden ${multi ? 'multiple' : ''} accept="${kind === 'video' ? 'video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v' : 'image/jpeg,image/png,image/webp'}"></div>
    <div class="row mf-tools"><button type="button" class="btn sm ghost" data-lib>${ic('image')}Da minha mídia</button><button type="button" class="btn sm ghost" data-link>${ic('link')}Colar link</button><button type="button" class="btn sm ghost danger" data-clear hidden>Remover</button></div>
    <input data-k="${k}" value="${esc(val || '')}" hidden placeholder="https://…">
    <div class="vup-bar" hidden><i></i></div><span class="mf-msg muted small"></span></div>`;
}
function bindMediaFields(root, titleOf) {
  $$('[data-mf]', root).forEach((box) => {
    const k = box.dataset.mf, kind = box.dataset.kind, multi = k === 'additional_image_link';
    const input = $('[data-k]', box), prev = $('.mf-prev', box), file = $('input[type=file]', box), drop = $('.mf-drop', box);
    const bar = $('.vup-bar', box), fill = $('.vup-bar i', box), msg = $('.mf-msg', box), clear = $('[data-clear]', box);
    const list = () => input.value.split(',').map((x) => x.trim()).filter(Boolean);
    const paint = () => {
      const urls = list();
      prev.innerHTML = urls.map((u, i) => kind === 'video' ? `<video src="${esc(u)}" muted playsinline controls preload="metadata"></video>`
        : `<figure><img src="${esc(u)}" alt="" loading="lazy" data-err="fade">${multi ? `<button type="button" class="x" data-rm="${i}" aria-label="Tirar">${ic('x')}</button>` : ''}</figure>`).join('');
      prev.hidden = !urls.length; clear.hidden = !urls.length || multi;
      drop.classList.toggle('has', urls.length > 0 && !multi);
      $$('[data-rm]', prev).forEach((b) => (b.onclick = () => { const u = list(); u.splice(Number(b.dataset.rm), 1); input.value = u.join(','); paint(); }));
    };
    const set = (urls) => { input.value = (multi ? [...list(), ...urls].slice(0, 10) : urls.slice(0, 1)).join(','); paint(); };
    const run1 = async (files) => {
      files = [...files].slice(0, multi ? 10 : 1);
      if (!files.length) return;
      box.dataset.busy = '1'; bar.hidden = false; const notes = [], urls = [];
      try {
        for (const [i, f] of files.entries()) {
          const m = await uploadMedia(f, (t, pc) => { msg.textContent = `${files.length > 1 ? `${i + 1}/${files.length} · ` : ''}${t} ${f.name}`; fill.style.width = `${Math.max(2, pc)}%`; });
          urls.push(m.url); notes.push(...(m.notes || []));
          if (kind === 'video') api('POST', '/api/videos', { url: m.url, name: `Produto · ${titleOf() || f.name}` }).catch(() => {});
        }
        set(urls); fill.style.width = '100%';
        msg.innerHTML = `${ic('check')} Enviado para a sua mídia. Salve o produto para ir ao catálogo.${notes.length ? `<br><span class="warn-t">${notes.map(esc).join(' · ')}</span>` : ''}`;
      } catch (e) { msg.textContent = `Não enviou: ${e.message}`; }
      finally { delete box.dataset.busy; setTimeout(() => (bar.hidden = true), 800); }
    };
    drop.onclick = () => file.click();
    drop.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } };
    file.onchange = () => { run1(file.files); file.value = ''; };
    ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); if (ev === 'drop') run1(e.dataTransfer.files); }));
    $('[data-lib]', box).onclick = async () => { const got = await pickMedia(kind, multi); if (got.length) set(got.map((m) => m.url)); };
    $('[data-link]', box).onclick = () => { const u = prompt('Cole o link público (https://…)'); if (u && /^https:\/\//.test(u.trim())) set([u.trim()]); };
    clear.onclick = () => { input.value = ''; paint(); msg.textContent = ''; };
    paint();
  });
}

/* Página Mídia: a biblioteca do cliente */
ROUTES.midia = async () => {
  const st = ROUTES.midia.st ||= { kind: '', q: '' };
  const r = await api('GET', `/api/media?${st.kind ? `kind=${st.kind}&` : ''}q=${encodeURIComponent(st.q)}`);
  const pct = r.quota_bytes >= 1e15 ? 1 : Math.min(100, (r.used_bytes / Math.max(1, r.quota_bytes)) * 100);
  view().innerHTML = `<div class="head"><div class="eyebrow">${ic('image')}Catálogo</div><h1>Mídia</h1><span class="sub">fotos e vídeos dos seus produtos e criativos, guardados no console</span></div>
  <div class="card mdrop" id="mdz" tabindex="0">${ic('upload', 'lg')}<div><b>Arraste fotos e vídeos aqui</b><span class="muted small">ou clique para escolher. Fotos viram JPG entre 500 e 2048 px; vídeos ganham capa e conferência de formato. Só você vê esta lista; o link de cada arquivo é secreto e vai para o TikTok.</span></div>
    <input type="file" id="mfile" multiple hidden accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm,.mov,.m4v"><div class="vup-bar" hidden><i></i></div><span class="muted small" id="mmsg"></span></div>
  <div class="toolbar"><div class="seg">${[['', 'Tudo'], ['image', 'Fotos'], ['video', 'Vídeos']].map(([k, l]) => `<button class="btn sm ${st.kind === k ? 'primary' : ''}" data-kf="${k}">${l}</button>`).join('')}</div>
    <div class="search">${ic('search')}<input id="mq" placeholder="Buscar pelo nome" value="${esc(st.q)}"></div>
    <div class="use mini push"><div class="use-h"><span>Espaço usado</span><b>${fmtBytes(r.used_bytes)}${r.quota_bytes < 1e15 ? ` <small>de ${fmtBytes(r.quota_bytes)}</small>` : ' <small>· sem limite</small>'}</b></div><div class="meter ${pct >= 90 ? 'hot' : ''}"><i style="width:${pct}%"></i></div></div></div>
  ${r.items.length ? `<div class="mgrid">${r.items.map((m) => mediaCard(m)).join('')}</div>` : emptyState('image', 'Sua mídia está vazia', 'Envie as fotos e os vídeos dos produtos. Depois é só escolher no editor do produto: o link entra sozinho no catálogo.')}`;
  const dz = $('#mdz'), fi = $('#mfile'), bar = $('.vup-bar', dz), fill = $('.vup-bar i', dz), msg = $('#mmsg');
  const send = async (files) => {
    files = [...files]; if (!files.length) return;
    bar.hidden = false; let ok = 0; const notes = [];
    for (const [i, f] of files.entries()) {
      try { const m = await uploadMedia(f, (t, pc) => { msg.textContent = `${i + 1}/${files.length} · ${t} ${f.name}`; fill.style.width = `${Math.max(2, pc)}%`; }); ok++; if (m.notes?.length) notes.push(`${f.name}: ${m.notes.join(', ')}`); }
      catch (e) { notes.push(`${f.name}: ${e.message}`); }
    }
    toast(`${ok} de ${files.length} arquivo(s) enviados`, 4000);
    if (notes.length) setTimeout(() => modal('Observações do envio', `<ul class="small">${notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>`), 300);
    route();
  };
  dz.onclick = (e) => { if (!e.target.closest('input')) fi.click(); };
  dz.onkeydown = (e) => { if (e.key === 'Enter') fi.click(); };
  fi.onchange = () => send(fi.files);
  ['dragenter', 'dragover'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('over'); if (ev === 'drop') send(e.dataTransfer.files); }));
  $$('[data-kf]').forEach((b) => (b.onclick = () => { st.kind = b.dataset.kf; route(); }));
  let qt; $('#mq').oninput = (e) => { clearTimeout(qt); qt = setTimeout(() => { st.q = e.target.value; route(); }, 350); };
  $$('[data-copy]').forEach((el) => (el.onclick = () => copy(el.dataset.copy)));
  $$('[data-mdel]').forEach((b) => (b.onclick = () => confirm('Apagar este arquivo? Se ele estiver num produto, o TikTok deixa de conseguir baixar.') && run(b, async () => {
    const x = await api('DELETE', `/api/media/${b.dataset.mdel}`); toast(x.was_in_products ? `Apagado (estava em ${x.was_in_products} produto(s): troque a mídia deles)` : 'Apagado', 5000); route(); })));
};
// Arquivo grande: manda em partes (o servidor aceita ~4 MB por envio). Repete o cabeçalho em cada parte.
function splitCsv(text, name) {
  if (text.length < 3_000_000 || /\.xml$/i.test(name) || text.trimStart().startsWith('<')) return [text];
  const lines = text.split(/\r?\n/);
  const head = lines.shift();
  const parts = []; let cur = [], size = 0;
  for (const l of lines) {
    cur.push(l); size += l.length;
    // só corta fora de aspas abertas (conta aspas da parte)
    if (size > 2_500_000 && (cur.join('\n').split('"').length - 1) % 2 === 0) { parts.push([head, ...cur].join('\n')); cur = []; size = 0; }
  }
  if (cur.some((l) => l.trim())) parts.push([head, ...cur].join('\n'));
  return parts;
}

/* ======================= Vendas ======================= */
ROUTES.vendas = async () => {
  const st = ROUTES.vendas.st ||= { filter: '' };
  const [gws, sales] = await Promise.all([api('GET', '/api/gateways'), api('GET', `/api/sales?filter=${st.filter}`)]);
  view().innerHTML = `<div class="head"><div class="eyebrow">${ic('vendas')}Visão geral</div><h1>Vendas</h1><span class="sub">cada venda ligada ao anúncio pelas UTMs</span></div>
  <div class="card"><h2>Webhooks dos gateways</h2><p class="muted small">Cadastre o link no gateway (venda aprovada, reembolso e chargeback). O segredo no link impede vendas falsas.</p>
    ${gws.length ? `<table><tbody>${gws.map((g) => `<tr><td><b>${esc(g.name)}</b><div class="small muted">${g.cents ? 'valor em centavos' : 'valor em reais'} · ${esc(g.currency)}</div></td><td class="mono small copy" data-copy="${esc(g.url)}" title="clique para copiar">${esc(g.url)}</td><td class="n"><button class="btn sm" data-copy="${esc(g.url)}">Copiar</button> <button class="btn sm danger" data-del="${esc(g.key)}">Remover</button></td></tr>`).join('')}</tbody></table>` : ''}
    <div class="form" style="margin-top:10px"><label>Gateway<input id="gname" placeholder="hubpay, perfectpay…"></label><label>Moeda<input id="gcur" value="BRL"></label><label class="inline"><input type="checkbox" id="gcents">Valor chega em centavos</label><label>&nbsp;<button class="btn primary" id="gadd">Gerar link</button></label></div></div>
  <div class="card"><div class="row" style="margin-bottom:8px"><h2 style="margin:0">Vendas recebidas</h2><div class="push">${[['', 'Todas'], ['unattributed', 'Sem atribuição'], ['refunded', 'Estornos']].map(([k, l]) => `<button class="btn sm ${st.filter === k ? 'primary' : ''}" data-f="${k}">${l}</button>`).join('')}</div></div>
  ${sales.length ? `<table><thead><tr><th>Quando</th><th>Venda</th><th class="n">Valor</th><th>Situação</th><th>Campanha / conjunto / anúncio</th><th>TikTok</th></tr></thead><tbody>
  ${sales.map((s) => `<tr><td>${when(s.sold_at)}</td><td class="mono small">${esc(s.id)}</td><td class="n">${money(s.amount, s.currency)}</td>
    <td>${{ approved: '<span class="tag ok">aprovada</span>', refunded: '<span class="tag err">estornada</span>', canceled: '<span class="tag">cancelada</span>', pending: '<span class="tag warn">pendente</span>' }[s.status]}</td>
    <td class="mono small">${s.adgroup_id ? `${esc(s.campaign_id || '—')}<br>${esc(s.adgroup_id)}<br>${esc(s.ad_id || '—')}` : '<span class="warn-t">sem atribuição</span>'}</td><td>${s.event_sent ? '<span class="tag ok">enviada</span>' : ''}</td></tr>`).join('')}
  </tbody></table>` : emptyState('vendas', 'Nenhuma venda ainda', 'As vendas chegam pelo webhook do gateway de pagamento e são ligadas ao anúncio pelas UTMs.')}</div>`;
  $$('[data-copy]').forEach((el) => (el.onclick = () => copy(el.dataset.copy)));
  $$('[data-f]').forEach((b) => (b.onclick = () => { st.filter = b.dataset.f; route(); }));
  $$('[data-del]').forEach((b) => (b.onclick = () => confirm('Remover o webhook? O link para de funcionar.') && run(b, async () => { await api('DELETE', `/api/gateways/${b.dataset.del}`); route(); })));
  $('#gadd').onclick = (e) => run(e.target, async () => { await api('POST', '/api/gateways', { name: $('#gname').value.trim(), currency: $('#gcur').value.trim(), cents: $('#gcents').checked }); route(); });
};

/* ======================= Regras ======================= */
ROUTES.regras = async () => {
  const d = await api('GET', '/api/rules');
  const s = d.settings;
  view().innerHTML = `<div class="head"><div class="eyebrow">${ic('regras')}Anúncios</div><h1>Regras</h1><span class="sub">roda a cada minuto no worker</span></div>
  ${s.mode !== 'act' ? '<div class="banner info">Modo "só avisar": a regra calcula e avisa no Telegram, mas não pausa nada. Deixe assim por 2 a 3 dias e compare com o que você faria.</div>' : '<div class="banner">Modo "agir": a regra pausa e religa conjuntos no TikTok.</div>'}
  <div class="card"><h2>Chaves</h2>
    <div class="switch"><div><b>Pausar</b><div class="small muted">conjunto ativo com gasto do dia ≥ mínimo e ROI abaixo do alvo (sem venda = ROI 0)</div></div><input type="checkbox" id="pause" ${s.pause_enabled ? 'checked' : ''}></div>
    <div class="switch"><div><b>Religar</b><div class="small muted">só o que a própria regra pausou, quando a venda atrasada chega e o ROI volta ao alvo</div></div><input type="checkbox" id="resume" ${s.resume_enabled ? 'checked' : ''}></div>
    <div class="switch"><div><b>Modo</b><div class="small muted">comece em "só avisar"</div></div><select id="mode" style="width:auto"><option value="notify" ${s.mode !== 'act' ? 'selected' : ''}>Só avisar</option><option value="act" ${s.mode === 'act' ? 'selected' : ''}>Agir no TikTok</option></select></div>
    <div class="switch"><div><b>Fonte de vendas no ar</b><div class="small muted">desligue se o webhook do gateway estiver com problema: a regra para de agir (erro nunca vira "zero vendas")</div></div><input type="checkbox" id="srcok" ${s.sales_source_ok ? 'checked' : ''}></div>
  <h3>Limites</h3><div class="form">
    <label>Gasto mínimo do dia para pausar<input type="number" step="0.01" id="minspend" value="${s.min_spend}"></label>
    <label>ROI mínimo (receita ÷ gasto)<input type="number" step="0.1" id="minroi" value="${s.min_roi}"></label>
    <label>Máximo de ações por rodada<input type="number" id="maxact" value="${s.max_actions}"></label>
    <label>Conversão de moeda (JSON)<input id="fx" class="mono" value="${esc(JSON.stringify(s.fx || {}))}" placeholder='{"USD:BRL": 5.4}'></label>
  </div><div class="row" style="margin-top:12px"><button class="btn primary" id="save">Salvar</button></div></div>
  <div class="card"><h2>Agora (prévia do que a regra faria)</h2>${d.decisions.length ? `<table><thead><tr><th>Conjunto</th><th>Conta</th><th class="n">Gasto</th><th class="n">Vendas</th><th class="n">ROI</th><th>Decisão</th></tr></thead><tbody>
    ${d.decisions.map((x) => `<tr><td>${esc(x.name)}<div class="mono small muted">${x.adgroup_id}</div></td><td>${esc(x.account)}</td><td class="n">${money(x.spend)}</td><td class="n">${x.sales}</td><td class="n">${x.roi === null ? '—' : num(x.roi, 2)}</td>
    <td><span class="tag ${x.action === 'pause' ? 'err' : x.action === 'resume' ? 'ok' : ''}">${{ pause: 'pausar', resume: 'religar', skip: 'não julga' }[x.action]}</span> <span class="small muted">${esc(x.reason)}</span></td></tr>`).join('')}</tbody></table>` : emptyState('check', 'Nada a fazer agora', 'Nenhum conjunto para pausar ou religar.')}</div>
  <div class="card"><h2>Histórico</h2>${d.actions.length ? `<table><thead><tr><th>Quando</th><th>Conjunto</th><th>Ação</th><th class="n">Gasto</th><th class="n">Vendas</th><th class="n">ROI</th><th>Motivo</th><th>Resultado</th></tr></thead><tbody>
    ${d.actions.map((a) => `<tr><td>${when(a.at)}</td><td class="small">${esc(a.adgroup_name || '')}${a.account ? ` <span class="muted">· ${esc(a.account)}</span>` : ''}<div class="muted mono">${a.adgroup_id}</div></td><td>${a.action === 'pause' ? 'pausar' : 'religar'}${a.mode === 'notify' ? ' <span class="muted small">(aviso)</span>' : ''}</td><td class="n">${money(a.spend)}</td><td class="n">${a.sales}</td><td class="n">${num(a.roi, 2)}</td><td class="small">${esc(a.reason)}</td><td>${a.ok === true ? '<span class="tag ok">feito</span>' : a.ok === false ? `<span class="tag err" title="${esc(a.error)}">falhou</span>` : '<span class="muted">—</span>'}</td></tr>`).join('')}</tbody></table>` : emptyState('clock', 'Nenhuma ação ainda', 'O que a regra pausar ou religar aparece aqui.')}</div>`;
  $('#save').onclick = (e) => run(e.target, async () => {
    let fx; try { fx = JSON.parse($('#fx').value || '{}'); } catch { throw new Error('conversão de moeda: JSON inválido'); }
    if ($('#mode').value === 'act' && !confirm('Modo "agir": a regra vai pausar e religar conjuntos de verdade. Confirmar?')) return;
    await api('PUT', '/api/rules', { pause_enabled: $('#pause').checked, resume_enabled: $('#resume').checked, mode: $('#mode').value, sales_source_ok: $('#srcok').checked,
      min_spend: $('#minspend').value, min_roi: $('#minroi').value, max_actions: $('#maxact').value, fx });
    toast('Regra salva'); route();
  });
};

/* ======================= Ajustes ======================= */
ROUTES.ajustes = async () => {
  const [s, logs] = await Promise.all([api('GET', '/api/settings'), api('GET', '/api/events')]);
  const chk = (ok, label, hint) => `<div class="switch"><div><b>${label}</b><div class="small muted">${hint}</div></div>${ok ? '<span class="tag ok">ok</span>' : '<span class="tag warn">pendente</span>'}</div>`;
  const mcp = await api('GET', '/api/mcp').catch(() => ({ enabled: false }));
  view().innerHTML = `<div class="head"><div class="eyebrow">${ic('ajustes')}Conta</div><h1>Ajustes</h1></div>
  <div class="grid2 even"><div class="card"><h2>Minha conta</h2><div class="form" style="grid-template-columns:1fr 1fr">
    <label>Seu nome<input id="acName" value="${esc(ME.user.name)}"></label><label>Empresa<input id="acCo" value="${esc(ME.workspace.name)}"></label>
    <label>E-mail<input value="${esc(ME.user.email)}" disabled></label><label>&nbsp;<button class="btn primary" id="acSave">Salvar</button></label></div>
    <h3 class="sub-h">Trocar senha</h3><div class="form" style="grid-template-columns:1fr 1fr">
    <label>Senha atual<input type="password" id="pw0" autocomplete="current-password"></label><label>Nova senha (8+)<input type="password" id="pw1" autocomplete="new-password"></label>
    <label>&nbsp;<button class="btn" id="pwSave">${ic('lock')}Trocar senha</button></label></div>
    <h3 class="sub-h">Sessões</h3><p class="muted small">Trocar a senha já desconecta os outros aparelhos. Se esqueceu o painel aberto em outro computador, use o botão.</p>
    <button class="btn ghost" id="outAll">Sair de todos os aparelhos</button></div>
  <div class="card"><h2>Conector do Claude (MCP)</h2><p class="muted small">Cole este link em Claude → Configurações → Conectores → Adicionar conector personalizado. O Claude passa a operar este console (catálogos, lotes, planilhas). Quem tem o link tem acesso: não compartilhe.</p>
    ${!mcp.enabled ? `<div class="banner">Disponível nos planos Pro e Escala. <a href="#assinatura">Ver planos</a></div>` : mcp.url ? `<div class="copybox"><span class="mono">${esc(mcp.url)}</span><button class="btn sm" data-copy="${esc(mcp.url)}">${ic('copy')}Copiar</button></div><div class="row" style="margin-top:10px"><button class="btn sm ghost" id="mcpNew">${ic('refresh')}Gerar link novo</button></div>` : `<button class="btn primary" id="mcpNew">${ic('link')}Gerar link do conector</button>`}</div></div>
  ${ME.user.is_admin ? `<div class="card"><h2>Situação do servidor</h2>
    ${chk(STATUS.tiktok, 'App do TikTok', 'TIKTOK_APP_ID e TIKTOK_APP_SECRET nas variáveis do servidor')}
    ${chk(STATUS.cdn, 'CDN de vídeos', 'CDN_PASSWORD para importar a lista de vídeos')}
    ${chk(STATUS.telegram, 'Bot do Telegram', 'TELEGRAM_BOT_TOKEN nas variáveis do servidor')}
    <div class="switch"><div><b>API em uso</b><div class="small muted mono">${esc(STATUS.apiBase)}</div></div>${STATUS.simulator ? '<span class="tag warn">simulador</span>' : '<span class="tag ok">TikTok</span>'}</div>
    <div class="switch"><div><b>Limite de chamadas</b><div class="small muted">TIKTOK_QPS: fique abaixo do aprovado (começa em 10)</div></div><span>${STATUS.qps}/s</span></div>
    <div class="switch"><div><b>Rota de retorno do app</b><div class="small muted mono">${esc(STATUS.callback)}</div></div><button class="btn sm" data-copy="${esc(STATUS.callback)}">Copiar</button></div></div>` : ''}
  <div class="card"><h2>E-mails de aviso</h2><p class="muted small">Vão para o e-mail de quem entra nesta conta. Avisos de teste, plano e pagamento sempre chegam.</p>
    ${s.emails?.on ? `<div class="form">${Object.entries(s.emails.labels).map(([k, l]) => `<div class="switch"><div><b>${esc(l)}</b></div><input type="checkbox" data-mail="${k}" ${s.emails.prefs[k] ? 'checked' : ''} aria-label="${esc(l)}"></div>`).join('')}</div>` : '<div class="banner">O envio de e-mail ainda não está ligado no servidor.</div>'}</div>
  <div class="card"><h2>Telegram</h2><p class="muted small">Adicione o bot do console ao seu grupo e cole o ID do grupo para receber alertas de contas suspensas, regra e vendas sem UTM.</p><div class="form"><label>ID do grupo (chat_id)<input id="tgchat" value="${esc(s.telegram.chat_id || '')}" placeholder="-100…"></label>
    <label class="inline"><input type="checkbox" id="tgon" ${s.telegram.enabled !== false ? 'checked' : ''}>Mandar alertas</label>
    <label>&nbsp;<span class="row"><button class="btn primary" id="tgsave">Salvar</button><button class="btn" id="tgtest">Mandar teste</button></span></label></div></div>
  <div class="card"><h2>Enviar vendas ao TikTok (Events API)</h2><p class="muted small">Usa o token do pixel (Events Manager → Pixel → Settings → Generate Access Token). Não depende do app. E-mail e telefone vão em SHA-256.</p>
    <div class="form"><label class="inline"><input type="checkbox" id="evon" ${s.events.enabled ? 'checked' : ''}>Ligado</label>
    <label>Código do pixel<input id="evpx" value="${esc(s.events.pixel_code)}"></label>
    <label>Token do pixel<input id="evtk" type="password" placeholder="${s.events.has_token ? 'salvo (deixe vazio para manter)' : 'cole o token'}"></label>
    <label>Código de teste (opcional)<input id="evtest" value="${esc(s.events.test_event_code)}"></label>
    <label>&nbsp;<button class="btn primary" id="evsave">Salvar</button></label></div></div>
  <div class="card"><h2>Registro</h2>${logs.length ? `<table><tbody>${logs.map((l) => `<tr><td class="small" style="white-space:nowrap">${when(l.at)}</td><td><span class="tag ${l.level === 'error' ? 'err' : l.level === 'warn' ? 'warn' : ''}">${esc(l.source)}</span></td><td class="small">${esc(l.message)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">Vazio.</div>'}</div>`;
  $$('[data-copy]').forEach((el) => (el.onclick = () => copy(el.dataset.copy)));
  $('#acSave').onclick = (e) => run(e.target, async () => { await api('PUT', '/api/account', { name: $('#acName').value, company: $('#acCo').value }); ME = await api('GET', '/api/me'); toast('Salvo'); });
  $('#outAll').onclick = (e) => confirm('Desconectar este e todos os outros aparelhos?') && run(e.target, async () => { await api('POST', '/api/logout-all'); location.reload(); });
  $('#pwSave').onclick = (e) => run(e.target, async () => { await api('PUT', '/api/account', { password: $('#pw0').value, new_password: $('#pw1').value }); $('#pw0').value = $('#pw1').value = ''; toast('Senha trocada'); });
  if ($('#mcpNew')) $('#mcpNew').onclick = (e) => (!mcp.url || confirm('O link atual para de funcionar. Gerar outro?')) && run(e.target, async () => { await api('POST', '/api/mcp/rotate'); route(); });
  $$('[data-mail]').forEach((el) => (el.onchange = async () => { try { await api('PUT', '/api/settings', { emails: Object.fromEntries($$('[data-mail]').map((x) => [x.dataset.mail, x.checked])) }); toast('Salvo'); } catch (e) { toast(e.message); } }));
  $('#tgsave').onclick = (e) => run(e.target, async () => { await api('PUT', '/api/settings', { telegram: { chat_id: $('#tgchat').value.trim(), enabled: $('#tgon').checked } }); toast('Salvo'); });
  $('#tgtest').onclick = (e) => run(e.target, async () => { const r = await api('POST', '/api/telegram/test'); toast(r.ok ? 'Mensagem enviada' : 'Não enviou: confira o token do bot e o chat_id'); });
  $('#evsave').onclick = (e) => run(e.target, async () => { await api('PUT', '/api/settings', { events: { enabled: $('#evon').checked, pixel_code: $('#evpx').value.trim(), token: $('#evtk').value.trim(), test_event_code: $('#evtest').value.trim() } }); toast('Salvo'); route(); });
};

/* ---------------- Assinatura (cliente) ---------------- */
const FEATURES = (p) => [
  `${p.accounts >= 1e6 ? 'Contas ilimitadas' : `Até ${num(p.accounts)} contas de anúncio`}`,
  `${p.catalogs >= 1e6 ? 'Catálogos ilimitados' : `${num(p.catalogs)} catálogos`} · ${num(p.products)} produtos`,
  'Subida em massa e planilhas',
  'Vendas por webhook e painel de ROI',
  [p.rules, 'Regra automática de pausar/religar'],
  [p.mcp, 'Conector do Claude (MCP)'],
];
ROUTES.assinatura = async () => {
  const b = await api('GET', '/api/billing');
  const a = b.access, cur = b.current;
  let period = ROUTES.assinatura.period || 'month';
  const until = a.until ? new Date(a.until).toLocaleDateString('pt-BR') : '';
  const dias = (n) => `${n} dia${n === 1 ? '' : 's'}`;
  const goPlans = (label, primary = true) => `<button type="button" class="btn ${primary ? 'primary' : ''}" data-goplans>${label}${ic('chevron')}</button>`;
  // cartão de situação: teste (dias e barra dos 7 dias), pago (plano e validade), vencido (mensagem e escolher plano)
  let hero;
  if (a.state === 'internal') hero = `<div class="sub-hero ok"><span class="sub-ico">${ic('shield')}</span><div class="sub-txt"><span class="sub-k">Plano interno</span><b>Sem cobrança</b><span>Este espaço usa o console sem assinatura.</span></div></div>`;
  else if (a.state === 'trial') {
    const total = 7, used = Math.min(total, Math.max(0, total - a.days_left));
    hero = `<div class="sub-hero trial"><div class="sub-txt"><span class="sub-k">Teste grátis · plano Pro</span><b class="sub-big"><span class="mono">${a.days_left}</span> ${a.days_left === 1 ? 'dia restante' : 'dias restantes'}</b><span>Termina em ${until}. Suas contas, catálogos e lotes continuam guardados quando você assinar.</span>
      <div class="sub-prog" role="progressbar" aria-label="Dias de teste usados" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${used}"><i style="width:${Math.max(4, (used / total) * 100)}%"></i></div><span class="sub-scale mono"><span>dia ${Math.min(total, used + 1)} de ${total}</span><span>${until}</span></span></div>
      <div class="sub-act">${goPlans('Escolher plano')}</div></div>`;
  } else if (a.state === 'paid') hero = `<div class="sub-hero ok"><span class="sub-ico">${ic('check')}</span><div class="sub-txt"><span class="sub-k">Assinatura ativa</span><b>Plano ${esc(cur.name)}</b><span>Pago até ${until} · faltam ${dias(a.days_left)}. Cada pagamento soma dias, sem renovação automática.</span></div><div class="sub-act">${goPlans('Renovar', a.days_left <= 5)}</div></div>`;
  else if (a.state === 'blocked') hero = `<div class="sub-hero err"><span class="sub-ico">${ic('lock')}</span><div class="sub-txt"><span class="sub-k">Acesso</span><b>Acesso bloqueado</b><span>Fale com o suporte${b.contact ? ` em <a href="mailto:${esc(b.contact)}">${esc(b.contact)}</a>` : ''} para liberar este espaço.</span></div></div>`;
  else hero = `<div class="sub-hero err"><span class="sub-ico">${ic('clock')}</span><div class="sub-txt"><span class="sub-k">${a.reason === 'teste grátis terminou' ? 'Teste grátis' : 'Assinatura'}</span><b>${a.reason === 'teste grátis terminou' ? 'Seu teste grátis terminou' : 'Assinatura vencida'}</b><span>Escolha um plano para voltar a usar o console. Seus dados continuam guardados: contas, catálogos, modelos e lotes.</span></div><div class="sub-act">${goPlans('Escolher plano')}</div></div>`;
  const meter = (k, l) => { const lim = cur[k], used = b.usage[k] || 0; const inf = lim >= 1e6; const pct = inf ? 2 : Math.min(100, (used / Math.max(1, lim)) * 100);
    return `<div class="use"><div class="use-h"><span>${l}</span><b class="mono">${num(used)}${inf ? ' <small>sem limite</small>' : ` <small>/ ${num(lim)}</small>`}</b></div><div class="meter ${pct >= 90 ? 'hot' : ''}" role="progressbar" aria-label="${l}" aria-valuemin="0" aria-valuemax="${inf ? used : lim}" aria-valuenow="${used}"><i style="width:${pct}%"></i></div></div>`; };
  const card = (p) => {
    const price = period === 'year' ? p.price_year : p.price;
    const url = period === 'year' ? p.checkout_url_year : p.checkout_url;
    const isCur = a.state === 'paid' && b.workspace.plan === p.id;
    return `<div class="plan ${p.highlight ? 'hl' : ''} ${isCur ? 'cur' : ''}">
      <div class="plan-h"><h3>${esc(p.name)}</h3>${isCur ? '<span class="tag ok">Seu plano</span>' : p.highlight ? '<span class="ribbon">Mais escolhido</span>' : ''}</div><p class="muted small">${esc(p.pitch || '')}</p>
      <div class="price"><small>R$</small><b>${num(period === 'year' ? price / 12 : price, period === 'year' ? 2 : 0)}</b><span>/mês</span></div>
      <div class="small muted price-note">${period === 'year' ? `R$ ${num(price, 2)} por ano (2 meses grátis)` : 'cobrança mensal'}</div>
      <ul>${FEATURES(p).map((f) => (Array.isArray(f) ? `<li class="${f[0] ? '' : 'off'}">${ic(f[0] ? 'check' : 'x')}${f[1]}</li>` : `<li>${ic('check')}${f}</li>`)).join('')}</ul>
      ${b.pix ? `<button class="btn ${p.highlight || isCur ? 'primary' : ''}" data-buy="${esc(p.id)}">${isCur ? 'Renovar' : `Assinar ${esc(p.name)}`} · Pix</button>`
        : isCur ? `<a class="btn" ${url ? `href="${esc(url)}" target="_blank" rel="noopener"` : 'aria-disabled="true"'}>${ic('refresh')}Renovar</a>`
        : url ? `<a class="btn ${p.highlight ? 'primary' : ''}" href="${esc(url)}" target="_blank" rel="noopener">Assinar ${esc(p.name)}${ic('external')}</a>`
        : `<button class="btn" disabled>Em breve</button>`}</div>`;
  };
  const pending = (b.charges || []).filter((c) => c.status === 'pending');
  const ST = { approved: ['ok', 'aprovado'], refunded: ['err', 'reembolsado'], pending: ['warn', 'pendente'], canceled: ['', 'cancelado'] };
  view().innerHTML = `<div class="head"><div class="eyebrow">${ic('wallet')}Conta</div><h1>Assinatura</h1><span class="sub">${esc(b.workspace.name)}</span></div>
  ${hero}
  ${a.state === 'internal' ? '' : `
  ${pending.map((c) => `<div class="pix-pending"><span class="pp-dot" aria-hidden="true"></span><div><b>Pix em aberto · ${money(c.amount)}</b><span>Plano ${esc(b.plans.find((p) => p.id === c.plan)?.name || c.plan)} (${c.period === 'year' ? 'anual' : 'mensal'}). Pague para liberar o acesso.</span></div><button class="btn sm primary" data-open="${c.id}">Ver Pix</button></div>`).join('')}
  <div class="card use-card"><div class="chart-head"><h2>Uso do plano ${esc(cur.name)}</h2></div><div class="uses">${meter('accounts', 'Contas de anúncio ativas')}${meter('catalogs', 'Catálogos')}${meter('products', 'Produtos')}</div></div>
  <div class="plans-head" id="planos"><div><h2>Planos</h2><span class="small muted">${b.pix ? 'Pague com Pix aqui mesmo. O acesso libera em segundos.' : 'Escolha o plano que cabe na sua operação.'}</span></div><div class="seg" role="group" aria-label="Período de cobrança"><button class="btn sm ${period === 'month' ? 'primary' : ''}" data-p="month" aria-pressed="${period === 'month'}">Mensal</button><button class="btn sm ${period === 'year' ? 'primary' : ''}" data-p="year" aria-pressed="${period === 'year'}">Anual <span class="seg-off">2 meses grátis</span></button></div></div>
  <div class="plans">${b.plans.map(card).join('')}</div>
  ${!b.pix && !b.plans.some((p) => p.checkout_url || p.checkout_url_year) ? `<div class="banner info"><span><b>A assinatura pelo console abre em breve.</b> ${a.ok ? 'Seu acesso continua normal até lá.' : 'Para liberar seu acesso agora,'} ${b.contact ? `fale com a gente em <a href="mailto:${esc(b.contact)}?subject=${encodeURIComponent('Assinatura Kardume: ' + b.workspace.name)}">${esc(b.contact)}</a>.` : 'fale com o suporte que te passou o acesso.'}</span></div>` : ''}
  ${b.pix || b.plans.some((p) => p.checkout_url || p.checkout_url_year) ? `<p class="pay-note">${ic('shield')}<span>${b.pix ? `Pagamento por <b>Pix</b> aqui mesmo, processado pela <b>HubPay</b>. O acesso é liberado sozinho em segundos depois do pagamento. Cada pagamento soma ${period === 'year' ? '365' : '30'} dias, sem renovação automática.`
    : `O pagamento é feito pela <b>HubPay</b>. Use no checkout o mesmo e-mail da sua conta: <b>${esc(b.email || '')}</b>. O acesso é liberado sozinho assim que o pagamento é aprovado. Cada pagamento soma ${period === 'year' ? '365' : '30'} dias.`}</span></p>` : ''}
  <div class="card"><h2>Pagamentos</h2>${b.history.length ? `<table class="pay-hist"><thead><tr><th>Data</th><th>Plano</th><th>Situação</th><th class="n">Valor</th></tr></thead><tbody>${b.history.map((h) => `<tr><td class="mono">${when(h.received_at)}</td><td>${esc(h.plan || '—')}${h.days ? ` <span class="muted">· ${h.days} dias</span>` : ''}</td><td><span class="tag ${(ST[h.status] || [''])[0]}">${esc((ST[h.status] || [0, h.status])[1])}</span></td><td class="n mono">${h.amount ? money(h.amount) : '—'}</td></tr>`).join('')}</tbody></table>` : `<div class="empty pay-empty">${ic('coins', 'lg')}<span>Nenhum pagamento ainda. Quando você assinar, o recibo aparece aqui.</span></div>`}</div>`}`;
  $$('[data-goplans]').forEach((x) => (x.onclick = () => { const t = $('#planos'); if (t) t.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' }); }));
  $$('[data-p]').forEach((x) => (x.onclick = () => { ROUTES.assinatura.period = x.dataset.p; route(); }));
  $$('[data-buy]').forEach((x) => (x.onclick = () => run(x, async () => pixDrawer(await api('POST', '/api/billing/charge', { plan: x.dataset.buy, period }), b.plans))));
  $$('[data-open]').forEach((x) => (x.onclick = () => run(x, async () => pixDrawer(await api('GET', `/api/billing/charge/${x.dataset.open}`), b.plans))));
};
// Pix do plano: QR, copia e cola e a confirmação sozinha
function pixDrawer(c, plans) {
  const plan = plans.find((p) => p.id === c.plan);
  let timer = null, done = false;
  const img = c.qr_base64 ? (c.qr_base64.startsWith('data:') ? c.qr_base64 : `data:image/png;base64,${c.qr_base64}`) : '';
  const stHtml = (cls, title, sub) => `<span class="ps-ico" aria-hidden="true">${cls === 'ok' ? '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>' : cls === 'err' ? ic('x') : '<i></i>'}</span><div><b>${title}</b><span>${sub}</span></div>`;
  drawer(`Pagar com Pix · ${esc(plan?.name || c.plan)}`, `<div class="pix">
      <div class="pix-amount"><span class="small muted">${c.period === 'year' ? 'Plano anual · 365 dias' : 'Plano mensal · 30 dias'}</span><b class="mono">${money(c.amount)}</b></div>
      ${img ? `<div class="pix-qr-tile"><img class="pix-qr" src="${img}" alt="QR Code do Pix" width="200" height="200"></div>` : ''}
      <ol class="pix-steps"><li>Abra o app do seu banco e escolha <b>Pix › Ler QR Code</b> ou <b>Pix copia e cola</b>.</li><li>Confira o valor e pague.</li><li>Esta tela confirma sozinha e libera o acesso.</li></ol>
      <div class="pix-cc"><span class="small muted">Pix copia e cola</span><div class="pix-code mono">${esc(c.qr_code || '')}</div></div>
      <button class="btn primary pix-copy" id="pixcopy">${ic('copy')}Copiar código Pix</button>
      <div class="pix-status wait" id="pixst" role="status" aria-live="polite">${stHtml('wait', 'Aguardando pagamento', c.expires_at ? `vale até ${new Date(c.expires_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} · confirmação automática` : 'confirmação automática')}</div>
    </div>`, '', (dr) => {
    $('#pixcopy', dr).onclick = () => copy(c.qr_code || '');
    const st = $('#pixst', dr);
    const tick = async () => {
      if (done || !dr.isConnected) return clearInterval(timer);
      try {
        const r = await api('GET', `/api/billing/charge/${c.id}`);
        if (r.status === 'paid') {
          done = true; clearInterval(timer);
          st.className = 'pix-status ok'; st.innerHTML = stHtml('ok', 'Pagamento confirmado', `plano ${esc(plan?.name || c.plan)} liberado${r.access?.until ? ` até ${new Date(r.access.until).toLocaleDateString('pt-BR')}` : ''}`);
          toast('Pagamento confirmado. Obrigado!', 6000);
          ME = await api('GET', '/api/me'); if (typeof paintPlan === 'function') paintPlan();
          setTimeout(() => { if (dr.close) dr.close(); route(); }, 2500);
        } else if (r.status === 'expired') {
          done = true; clearInterval(timer);
          st.className = 'pix-status err'; st.innerHTML = stHtml('err', 'Este Pix venceu', 'feche e gere outro');
        }
      } catch { /* tenta de novo */ }
    };
    timer = setInterval(tick, 4000);
  });
}

/* ---------------- Administração do SaaS ---------------- */
ROUTES.admin = async (arg) => {
  if (!ME.user.is_admin) { location.hash = 'painel'; return; }
  const tab = ['clientes', 'planos', 'cobranca'].includes(arg) ? arg : 'clientes';
  const [o, bill] = await Promise.all([api('GET', '/api/admin/overview'), api('GET', '/api/admin/billing')]);
  const t = o.totals;
  const stateTag = (w) => ({ internal: '<span class="tag">interno</span>', trial: `<span class="tag warn">teste · ${w.access.days_left}d</span>`, paid: `<span class="tag ok">pago · ${w.access.days_left}d</span>`, expired: '<span class="tag err">vencido</span>', blocked: '<span class="tag err">bloqueado</span>' }[w.access.state] || '');
  const planOpts = (cur) => ['trial', ...o.plans.map((p) => p.id), 'interno'].map((id) => `<option value="${id}" ${cur === id ? 'selected' : ''}>${id === 'trial' ? 'Teste grátis' : id === 'interno' ? 'Interno' : esc(o.plans.find((p) => p.id === id).name)}</option>`).join('');
  const clientes = `<div class="card"><div class="toolbar"><div class="search">${ic('search')}<input id="cq" placeholder="Buscar cliente ou e-mail"></div><span class="muted small" id="cn"></span></div>
    <table class="clients"><thead><tr><th>Cliente</th><th>Plano</th><th>Situação</th><th class="n">Uso</th><th>Criado</th><th></th></tr></thead><tbody>
    ${o.workspaces.map((w) => { const u = (w.users || [])[0] || {}; return `<tr data-w="${w.id}" data-s="${esc(`${w.name} ${(w.users || []).map((x) => x.email).join(' ')}`.toLowerCase())}">
      <td><div class="who-c"><span class="avatar sm">${esc(initials(w.name))}</span><div><b>${esc(w.name)}</b><small>${esc(u.email || '—')}${u.last_login_at ? ` · entrou ${ago(u.last_login_at)}` : ''}</small></div></div></td>
      <td><select data-plan="${w.id}" class="sm">${planOpts(w.plan)}</select></td>
      <td>${stateTag(w)}</td>
      <td class="n small">${num(w.accounts)} contas · ${num(w.catalogs)} cat. · ${num(w.products)} prod.</td>
      <td class="small">${new Date(w.created_at).toLocaleDateString('pt-BR')}</td>
      <td class="n"><div class="row end">
        <button class="btn sm" data-ext="${w.id}" title="Somar 30 dias">+30 dias</button>
        <button class="btn sm ghost" data-enter="${w.id}" title="Abrir o console deste cliente">${ic('eye')}Entrar</button>
        <details class="menu"><summary class="btn sm ghost icon" aria-label="Mais">⋯</summary><div>
          <button data-ext7="${w.id}">Somar 7 dias</button>
          <button data-end="${w.id}">Encerrar acesso agora</button>
          <button data-block="${w.id}" data-on="${w.status === 'blocked' ? 0 : 1}">${w.status === 'blocked' ? 'Desbloquear' : 'Bloquear'}</button>
          ${u.id ? `<button data-rl="${u.id}" data-email="${esc(u.email)}">Link para nova senha</button><button data-pw="${u.id}" data-email="${esc(u.email)}">Gerar nova senha</button>` : ''}
        </div></details></div></td></tr>`; }).join('')}</tbody></table></div>`;
  const field = (p, k, l, type = 'text', hint = '') => `<label class="${k === 'pitch' ? 'full' : ''}">${l}${type === 'checkbox' ? '' : `<input data-pk="${k}" data-pid="${p.id}" type="${type}" value="${esc(p[k] ?? '')}" ${hint ? `placeholder="${esc(hint)}"` : ''}>`}</label>`;
  const planos = `<div class="banner info"><span>Para cobrar pela HubPay: crie na HubPay um produto (pagamento único) para cada plano e período, cole aqui o <b>link do checkout</b> e o <b>ID do produto ou da oferta</b>, e cadastre o webhook da aba Cobrança. Cada pagamento aprovado soma 30 dias (mensal) ou 365 dias (anual) ao cliente com o mesmo e-mail.</span></div>
    <div class="plans admin">${o.plans.map((p) => `<div class="plan card-form"><h3>${esc(p.name)} <small class="muted mono">${p.id}</small></h3>
      <div class="form two">${field(p, 'name', 'Nome')}${field(p, 'pitch', 'Frase')}
      ${field(p, 'price', 'Preço mensal (R$)', 'number')}${field(p, 'price_year', 'Preço anual (R$)', 'number')}
      ${field(p, 'accounts', 'Contas ativas', 'number')}${field(p, 'catalogs', 'Catálogos', 'number')}${field(p, 'products', 'Produtos', 'number')}
      <label class="inline"><input type="checkbox" data-pk="rules" data-pid="${p.id}" ${p.rules ? 'checked' : ''}>Regra automática</label>
      <label class="inline"><input type="checkbox" data-pk="mcp" data-pid="${p.id}" ${p.mcp ? 'checked' : ''}>Conector do Claude</label>
      <label class="inline"><input type="checkbox" data-pk="highlight" data-pid="${p.id}" ${p.highlight ? 'checked' : ''}>Destacar</label></div>
      <div class="form" style="grid-template-columns:1fr">${field(p, 'checkout_url', 'Checkout mensal (link da HubPay)', 'url', 'https://www.hubpay.tech/c/...')}${field(p, 'hubpay_ids', 'IDs do produto/oferta mensal', 'text', 'separe por vírgula')}
      ${field(p, 'checkout_url_year', 'Checkout anual (link da HubPay)', 'url', 'https://www.hubpay.tech/c/...')}${field(p, 'hubpay_ids_year', 'IDs do produto/oferta anual', 'text', 'separe por vírgula')}</div></div>`).join('')}</div>
    <div class="row end"><button class="btn primary" id="savePlans">${ic('check')}Salvar planos</button></div>`;
  const hp = bill.hubpay || {};
  const chTag = (st) => ({ paid: '<span class="tag ok">pago</span>', pending: '<span class="tag warn">aguardando</span>', expired: '<span class="tag">venceu</span>', refunded: '<span class="tag err">reembolsado</span>', failed: '<span class="tag err">falhou</span>', creating: '<span class="tag">criando</span>' }[st] || esc(st));
  const cobranca = `<div class="card"><div class="chart-head"><h2>API da HubPay</h2>${hp.configured ? '<span class="tag ok">ligada</span>' : '<span class="tag warn">falta a chave</span>'}</div>
    <p class="muted small">O cliente paga o plano por Pix na própria tela de Assinatura: o console cria a cobrança pela API da HubPay (sem checkout e sem produto cadastrado lá) e confere o pagamento sozinho. Crie a chave na HubPay em <b>API e chaves › Nova chave</b>, com a permissão <b>Ler e criar cobranças</b>, e cole aqui. A chave é testada antes de salvar e fica guardada criptografada.</p>
    ${hp.configured ? `<div class="copybox"><span class="mono">${esc(hp.key || '')}</span><span class="muted small">${hp.from_env ? 'variável da Vercel' : hp.checked_at ? `conferida ${ago(hp.checked_at)}` : ''}</span><button class="btn sm" id="hptest">${ic('refresh')}Testar</button></div>` : ''}
    <div class="form" style="margin-top:10px"><label class="full">${hp.configured ? 'Trocar a chave' : 'Chave secreta (hp_live_…)'}<input id="hpkey" type="password" autocomplete="off" placeholder="hp_live_..."></label>
      <label>&nbsp;<button class="btn primary" id="hpsave">${ic('check')}Testar e salvar</button></label>${hp.configured && !hp.from_env ? `<label>&nbsp;<button class="btn ghost" id="hpdel">Remover chave</button></label>` : ''}</div></div>
    <div class="card"><h2>Pix gerados pelo console</h2>${(bill.charges || []).length ? `<table><thead><tr><th>Criado</th><th>Cliente</th><th>Plano</th><th>Situação</th><th class="n">Valor</th><th>ID na HubPay</th></tr></thead><tbody>${bill.charges.map((c) => `<tr><td class="small">${when(c.created_at)}</td><td class="small">${esc(c.workspace)}</td><td>${esc(c.plan)} · ${c.period === 'year' ? 'anual' : 'mensal'}</td><td>${chTag(c.status)}${c.error ? `<div class="small err-t">${esc(c.error)}</div>` : ''}</td><td class="n">${money(c.amount)}</td><td class="mono small">${esc(c.hubpay_id || '—')}</td></tr>`).join('')}</tbody></table>` : emptyState('coins', 'Nenhum Pix ainda', 'Quando um cliente escolher um plano, a cobrança aparece aqui.')}</div>
    <div class="card"><h2>Aviso da HubPay (opcional)</h2><p class="muted small">Não é preciso: o console confere o Pix sozinho. Se quiser a confirmação instantânea mesmo com a tela fechada, cadastre este link num webhook da HubPay só com o evento <b>purchase.completed</b>. O aviso só faz o console perguntar à HubPay; nada é liberado pelo conteúdo do aviso. Não altere os webhooks de outros funis.</p>
    <div class="copybox"><span class="mono">${esc(bill.webhook_url)}</span><button class="btn sm" data-copy="${esc(bill.webhook_url)}">${ic('copy')}Copiar</button></div></div>
    <div class="card"><h2>Eventos recebidos</h2>${bill.events.length ? `<table><thead><tr><th>Quando</th><th>E-mail</th><th>Situação</th><th>Plano</th><th>Cliente</th><th>Resultado</th><th></th></tr></thead><tbody>${bill.events.map((e) => `<tr><td class="small">${when(e.received_at)}</td><td class="small">${esc(e.email || '—')}</td><td><span class="tag ${e.status === 'approved' ? 'ok' : e.status === 'refunded' ? 'err' : ''}">${esc(e.status)}</span></td><td>${esc(e.plan || '—')}${e.days ? ` · ${e.days}d` : ''}</td><td class="small">${esc(e.workspace || '—')}</td><td class="small ${e.applied ? 'ok-t' : 'muted'}">${esc(e.note || '')}</td><td><button class="btn sm ghost" data-raw="${e.id}">Ver</button></td></tr>`).join('')}</tbody></table>` : emptyState('wallet', 'Nenhum evento ainda', 'Quando a HubPay mandar a primeira venda, ela aparece aqui com o que o console fez.')}</div>`;
  view().innerHTML = `<div class="head"><div class="eyebrow">${ic('shield')}Administração</div><h1>Clientes e planos</h1><span class="sub">só você vê esta área</span></div>
  <div class="kpis"><div class="kpi hero"><div class="l">${ic('coins')}Receita mensal (MRR)</div><div class="v">${money(t.mrr)}</div><div class="h">assinaturas pagas e ativas</div></div>
    <div class="kpi"><div class="l">${ic('users')}Clientes</div><div class="v">${num(t.clients)}</div></div>
    <div class="kpi"><div class="l">${ic('check')}Pagantes</div><div class="v ok">${num(t.paying)}</div></div>
    <div class="kpi"><div class="l">${ic('clock')}Em teste</div><div class="v">${num(t.trial)}</div></div>
    <div class="kpi"><div class="l">${ic('alert')}Vencidos</div><div class="v ${t.expired ? 'err' : ''}">${num(t.expired)}</div></div></div>
  <div class="tabs">${[['clientes', 'users', 'Clientes', o.workspaces.length], ['planos', 'wallet', 'Planos e preços'], ['cobranca', 'coins', 'Cobrança HubPay', bill.events.length]].map(([k, i, l, n]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${ic(i)}${l}${n !== undefined ? `<span class="count">${n}</span>` : ''}</button>`).join('')}</div>
  <div id="atab">${{ clientes, planos, cobranca }[tab]}</div>`;
  $$('[data-tab]').forEach((b) => (b.onclick = () => { location.hash = `admin/${b.dataset.tab}`; }));
  $$('[data-copy]').forEach((el) => (el.onclick = () => copy(el.dataset.copy)));
  const patch = (id, body, msg) => api('PATCH', `/api/admin/workspaces/${id}`, body).then(() => { toast(msg); route(); });
  $$('[data-plan]').forEach((s) => (s.onchange = () => run(null, () => patch(s.dataset.plan, { plan: s.value }, 'Plano alterado'))));
  $$('[data-ext]').forEach((b) => (b.onclick = () => run(b, () => patch(b.dataset.ext, { extend_days: 30 }, '+30 dias'))));
  $$('[data-ext7]').forEach((b) => (b.onclick = () => run(null, () => patch(b.dataset.ext7, { extend_days: 7 }, '+7 dias'))));
  $$('[data-end]').forEach((b) => (b.onclick = () => confirm('Encerrar o acesso deste cliente agora?') && run(null, () => patch(b.dataset.end, { end_now: true }, 'Acesso encerrado'))));
  $$('[data-block]').forEach((b) => (b.onclick = () => run(null, () => patch(b.dataset.block, { status: b.dataset.on === '1' ? 'blocked' : 'active' }, b.dataset.on === '1' ? 'Bloqueado' : 'Desbloqueado'))));
  $$('[data-enter]').forEach((b) => (b.onclick = () => run(b, async () => { await api('POST', `/api/admin/workspaces/${b.dataset.enter}/enter`); location.hash = 'painel'; location.reload(); })));
  $$('[data-rl]').forEach((b) => (b.onclick = () => run(null, async () => {
    const r = await api('POST', `/api/admin/users/${b.dataset.rl}/reset-link`);
    modal('Link para nova senha', `<p>Envie ao cliente <b>${esc(b.dataset.email)}</b>. Ele cria a senha que quiser; o link vale ${r.minutes} minutos e só uma vez.</p><div class="copybox"><span class="mono" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.link)}</span><button class="btn sm" id="crl">${ic('copy')}Copiar</button></div>`);
    $('#crl').onclick = () => navigator.clipboard.writeText(r.link).then(() => toast('Link copiado'));
  })));
  $$('[data-pw]').forEach((b) => (b.onclick = () => confirm(`Gerar uma senha nova para ${b.dataset.email}? A atual para de funcionar.`) && run(null, async () => {
    const r = await api('POST', `/api/admin/users/${b.dataset.pw}/password`);
    modal('Senha nova', `<p>Envie ao cliente <b>${esc(b.dataset.email)}</b>:</p><div class="copybox"><span class="mono">${esc(r.password)}</span><button class="btn sm" id="cpw">${ic('copy')}Copiar</button></div><p class="small muted">Ele pode trocar em Ajustes → Minha conta.</p>`, '', (d) => { $('#cpw', d).onclick = () => copy(r.password); });
  })));
  $('#hpsave') && ($('#hpsave').onclick = (e) => run(e.target, async () => { const k = $('#hpkey').value.trim(); if (!k) throw new Error('cole a chave'); await api('PUT', '/api/admin/hubpay', { api_key: k }); toast('Chave da HubPay conferida e salva'); route(); }));
  $('#hptest') && ($('#hptest').onclick = (e) => run(e.target, async () => { await api('POST', '/api/admin/hubpay/test'); toast('HubPay respondeu: chave ok'); route(); }));
  $('#hpdel') && ($('#hpdel').onclick = (e) => confirm('Remover a chave? Os clientes não conseguirão pagar até cadastrar outra.') && run(e.target, async () => { await api('PUT', '/api/admin/hubpay', { api_key: '' }); route(); }));
  $$('[data-raw]').forEach((b) => (b.onclick = () => run(null, async () => { const e = await api('GET', `/api/admin/billing/${b.dataset.raw}`); drawer('Evento da HubPay', `<pre class="raw">${esc(JSON.stringify(e.raw, null, 2))}</pre>`); })));
  if ($('#cq')) {
    const rows = $$('tr[data-w]');
    const f = () => { const v = $('#cq').value.trim().toLowerCase(); let n = 0; rows.forEach((r) => { const show = !v || r.dataset.s.includes(v); r.hidden = !show; n += show; }); $('#cn').textContent = `${n} cliente(s)`; };
    $('#cq').oninput = f; f();
  }
  if ($('#savePlans')) $('#savePlans').onclick = (e) => run(e.target, async () => {
    const plans = o.plans.map((p) => { const out = { id: p.id }; $$(`[data-pid="${p.id}"]`).forEach((i) => { out[i.dataset.pk] = i.type === 'checkbox' ? i.checked : i.type === 'number' ? Number(i.value) : i.value; }); return out; });
    await api('PUT', '/api/admin/plans', { plans }); toast('Planos salvos');
  });
};

start().catch((e) => { document.body.innerHTML = `<div class="card" style="margin:40px">Erro: ${esc(e.message)}</div>`; });

// Sem atributos on*= no HTML (a CSP não permite script embutido): erros de imagem e cliques tratados aqui
document.addEventListener('error', (e) => {
  const el = e.target; const k = el?.dataset?.err; if (!k) return;
  if (k === 'remove') el.remove();
  else if (k === 'hide') el.style.visibility = 'hidden';
  else if (k === 'fade') el.style.opacity = '.25';
  else if (k === 'noimg') el.replaceWith(Object.assign(document.createElement('span'), { className: 'pc-noimg', textContent: 'sem imagem' }));
}, true);
