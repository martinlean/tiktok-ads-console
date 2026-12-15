// Painel do Console TikTok (sem framework). Rotas por hash: #painel, #conexoes, #criativos, #modelos, #massa, #lote/ID, #catalogos, #vendas, #regras, #ajustes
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

let STATUS = null;
const view = () => $('#view');

async function api(method, path, body) {
  const res = await fetch(path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/api/login') { showLogin(); throw new Error(data.error || 'entre no painel'); }
  if (!res.ok) throw new Error(data.error || `erro ${res.status}`);
  return data;
}
function toast(text, ms = 3200) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = text; document.body.append(t); setTimeout(() => t.remove(), ms);
}
async function run(btn, fn) {
  const old = btn?.textContent; if (btn) { btn.disabled = true; btn.textContent = 'Aguarde…'; }
  try { return await fn(); } catch (e) { toast(`Erro: ${e.message}`, 6000); } finally { if (btn) { btn.disabled = false; btn.textContent = old; } }
}
async function download(method, path, body, filename) {
  const res = await fetch(path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `erro ${res.status}`);
  const a = document.createElement('a'); a.href = URL.createObjectURL(await res.blob()); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function copy(text) { await navigator.clipboard.writeText(text); toast('Copiado'); }

const NAV = [
  ['painel', '◔', 'Painel'], ['conexoes', '⛓', 'Conexões'], ['criativos', '▶', 'Criativos'], ['modelos', '▤', 'Modelos'],
  ['massa', '⇪', 'Subir em massa'], ['catalogos', '▦', 'Catálogos'], ['vendas', '$', 'Vendas'], ['regras', '⚙', 'Regras'], ['ajustes', '☰', 'Ajustes'],
];

function shell() {
  document.body.innerHTML = `<div class="shell"><aside><div class="brand"><span class="logo">▲</span>Console TikTok</div>
  ${NAV.map(([k, i, l]) => `<a href="#${k}" data-nav="${k}"><span class="ic">${i}</span>${l}</a>`).join('')}
  <div class="foot"><span id="envInfo"></span><a href="#" id="logout" style="padding:0">Sair</a></div></aside><main id="view"></main></div>`;
  $('#logout').onclick = async (e) => { e.preventDefault(); await api('POST', '/api/logout'); location.reload(); };
}

function showLogin() {
  document.body.innerHTML = `<div class="login card"><div class="brand" style="display:flex;gap:9px;align-items:center;font-weight:700;margin-bottom:14px"><span class="logo">▲</span>Console TikTok</div>
  <form id="lf" class="form" style="grid-template-columns:1fr"><label>Senha do administrador<input type="password" id="pw" autofocus></label>
  <button class="btn primary">Entrar</button><p class="muted small" id="lerr"></p></form></div>`;
  $('#lf').onsubmit = async (e) => {
    e.preventDefault();
    try { await api('POST', '/api/login', { password: $('#pw').value }); start(); } catch (err) { $('#lerr').textContent = err.message; }
  };
}

const ROUTES = {};
async function route() {
  const [name, arg] = (location.hash.slice(1) || 'painel').split(/[/?]/);
  $$('[data-nav]').forEach((a) => a.classList.toggle('on', a.dataset.nav === name || (name === 'lote' && a.dataset.nav === 'massa')));
  view().innerHTML = '<div class="empty">Carregando…</div>';
  try { await (ROUTES[name] || ROUTES.painel)(arg); } catch (e) { view().innerHTML = `<div class="card err-t">Erro: ${esc(e.message)}</div>`; }
}

async function start() {
  const me = await api('GET', '/api/me');
  if (!me.admin) return showLogin();
  shell();
  STATUS = await api('GET', '/api/status');
  $('#envInfo').innerHTML = STATUS.simulator ? '<span class="tag warn">Simulador da API</span>' : STATUS.tiktok ? '<span class="tag ok">API do TikTok</span>' : '<span class="tag">App do TikTok pendente</span>';
  window.onhashchange = route;
  route();
}

/* ======================= Painel ======================= */
function lineChart(series) {
  const W = 900, H = 180, P = 28;
  const max = Math.max(1, ...series.map((s) => Math.max(Number(s.spend), Number(s.revenue))));
  const x = (i) => P + (i * (W - P * 2)) / Math.max(1, series.length - 1);
  const y = (v) => H - P - (Number(v) / max) * (H - P * 2);
  const path = (k) => series.map((s, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(s[k]).toFixed(1)}`).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
    <line x1="${P}" x2="${W - P}" y1="${H - P}" y2="${H - P}" stroke="#262c3a"/>
    <path d="${path('spend')}" fill="none" stroke="#ff8a8a" stroke-width="2"/><path d="${path('revenue')}" fill="none" stroke="#35c48a" stroke-width="2"/>
    ${series.map((s, i) => (i % 2 === 0 || i === series.length - 1 ? `<text x="${x(i)}" y="${H - 8}" fill="#8b93a7" font-size="11" text-anchor="middle">${s.day.slice(8, 10)}/${s.day.slice(5, 7)}</text>` : '')).join('')}
  </svg><div class="row small"><span style="color:#ff8a8a">━ gasto</span><span style="color:#35c48a">━ receita</span><span class="muted">últimos 14 dias</span></div>`;
}

ROUTES.painel = async () => {
  const state = ROUTES.painel.state ||= { from: today(), to: today(), level: 'campaign' };
  const d = await api('GET', `/api/overview?from=${state.from}&to=${state.to}&level=${state.level}`);
  const t = d.totals;
  const roi = t.spend > 0 ? t.revenue / t.spend : 0;
  const profit = t.revenue - t.spend;
  view().innerHTML = `<div class="head"><h1>Painel</h1><span class="sub">gasto lido ${ago(t.last_read)}</span>
    <div class="push"><input type="date" id="from" value="${state.from}"><span class="muted">até</span><input type="date" id="to" value="${state.to}">
    <button class="btn sm" data-r="0">Hoje</button><button class="btn sm" data-r="6">7 dias</button><button class="btn sm" data-r="29">30 dias</button></div></div>
  ${!STATUS.accounts ? `<div class="banner info">Nenhuma conta conectada ainda. Comece por <a href="#conexoes">Conexões</a>.</div>` : ''}
  <div class="kpis">
    <div class="kpi"><div class="l">Gasto</div><div class="v">${money(t.spend)}</div></div>
    <div class="kpi"><div class="l">Vendas</div><div class="v">${num(t.sales)}</div></div>
    <div class="kpi"><div class="l">Receita</div><div class="v">${money(t.revenue)}</div></div>
    <div class="kpi"><div class="l">ROI</div><div class="v ${roi >= 2 ? 'ok' : t.spend ? 'err' : ''}">${num(roi, 2)}</div></div>
    <div class="kpi"><div class="l">Lucro</div><div class="v ${profit >= 0 ? 'ok' : 'err'}">${money(profit)}</div></div>
    <div class="kpi"><div class="l">Vendas sem atribuição</div><div class="v ${t.unattributed ? 'err' : ''}">${num(t.unattributed)}</div></div>
  </div>
  <div class="card">${lineChart(d.series)}</div>
  <div class="card"><div class="row" style="margin-bottom:8px"><h2 style="margin:0">Por ${{ account: 'conta', campaign: 'campanha', adgroup: 'conjunto' }[state.level]}</h2>
    <div class="push">${[['account', 'Conta'], ['campaign', 'Campanha'], ['adgroup', 'Conjunto']].map(([k, l]) => `<button class="btn sm ${state.level === k ? 'primary' : ''}" data-l="${k}">${l}</button>`).join('')}</div></div>
  ${d.rows.length ? `<table><thead><tr><th>Nome</th>${state.level !== 'account' ? '<th>Conta</th>' : ''}<th class="n">Gasto</th><th class="n">Vendas</th><th class="n">Receita</th><th class="n">ROI</th><th class="n">Lucro</th><th class="n">Cliques</th><th>Status</th></tr></thead><tbody>
  ${d.rows.map((r) => { const rr = r.spend > 0 ? r.revenue / r.spend : null; return `<tr><td>${esc(r.name || r.id)}<div class="muted small mono">${esc(r.id)}</div></td>${state.level !== 'account' ? `<td>${esc(r.account || '')}</td>` : ''}
    <td class="n">${money(r.spend, r.currency)}</td><td class="n">${r.sales}${r.refunds ? ` <span class="muted">(-${r.refunds})</span>` : ''}</td><td class="n">${money(r.revenue)}</td>
    <td class="n ${rr === null ? '' : rr >= 2 ? 'ok-t' : 'err-t'}">${rr === null ? '—' : num(rr, 2)}</td><td class="n ${r.revenue - r.spend >= 0 ? 'ok-t' : 'err-t'}">${money(r.revenue - r.spend)}</td><td class="n">${num(r.clicks)}</td>
    <td>${r.active === true ? '<span class="tag ok">ativo</span>' : r.active === false ? '<span class="tag">pausado</span>' : ''}${r.paused_by_rule ? ' <span class="tag warn">pela regra</span>' : ''}</td></tr>`; }).join('')}
  </tbody></table>` : '<div class="empty">Sem gasto nem vendas no período.</div>'}</div>`;
  $('#from').onchange = (e) => { state.from = e.target.value; route(); };
  $('#to').onchange = (e) => { state.to = e.target.value; route(); };
  $$('[data-r]').forEach((b) => (b.onclick = () => { state.to = today(); state.from = daysBefore(state.to, Number(b.dataset.r)); route(); }));
  $$('[data-l]').forEach((b) => (b.onclick = () => { state.level = b.dataset.l; route(); }));
};

/* ======================= Conexões ======================= */
const accStatus = (s) => (s === 'MANUAL' ? '<span class="tag">manual (só planilha)</span>' : s === 'STATUS_ENABLE' ? '<span class="tag ok">ativa</span>' : s === 'STATUS_LIMIT' ? '<span class="tag err">suspensa</span>' : `<span class="tag warn">${esc((s || '?').replace('STATUS_', '').toLowerCase())}</span>`);
ROUTES.conexoes = async () => {
  const d = await api('GET', '/api/connections');
  const bcName = Object.fromEntries(d.bcs.map((b) => [b.bc_id, b.name]));
  view().innerHTML = `<div class="head"><h1>Conexões</h1><span class="sub">Business Centers e contas autorizadas</span>
    <div class="push"><a class="btn primary" href="/tiktok/connect" id="connect">Conectar TikTok</a></div></div>
  ${!STATUS.tiktok ? `<div class="banner">O botão "Conectar TikTok" funciona quando o app estiver aprovado e o App ID e o Secret estiverem nas variáveis do servidor. Rota de retorno para cadastrar no app: <b class="mono copy" data-copy="${esc(STATUS.callback)}">${esc(STATUS.callback)}</b></div>` : ''}
  <div class="banner info">Na tela do TikTok, marque <b>todos os BCs</b> que quiser conectar: só entram os marcados. Cada autorização vira uma conexão nova e não apaga as anteriores.</div>
  <div class="card"><h2>Conexões (${d.connections.filter((c) => !c.revoked).length})</h2>
  ${d.connections.length ? `<table><thead><tr><th>#</th><th>Nome</th><th>Criada</th><th>Última leitura</th><th>Situação</th><th></th></tr></thead><tbody>
    ${d.connections.map((c) => `<tr><td>${c.id}</td><td>${esc(c.label)}</td><td>${when(c.created_at)}</td><td>${ago(c.last_ok_at)}</td>
    <td>${c.revoked ? '<span class="tag">removida</span>' : c.last_error ? `<span class="tag err" title="${esc(c.last_error)}">erro</span> <span class="small muted">${esc(c.last_error)}</span>` : '<span class="tag ok">ok</span>'}</td>
    <td class="n">${c.revoked ? '' : `<button class="btn sm" data-sync="${c.id}">Atualizar</button> <button class="btn sm danger" data-revoke="${c.id}">Remover</button>`}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">Nenhuma conexão. Clique em "Conectar TikTok".</div>'}</div>
  <div class="card"><h2>Contas de anúncio (${d.accounts.length})</h2>
  ${d.accounts.length ? `<table><thead><tr><th>Usar</th><th>Conta</th><th>BC</th><th>Moeda</th><th>Fuso</th><th class="n">Saldo</th><th>Status</th></tr></thead><tbody>
  ${d.accounts.map((a) => `<tr><td><input type="checkbox" data-acc="${a.advertiser_id}" ${a.enabled ? 'checked' : ''}></td><td>${esc(a.name)}<div class="muted small mono">${a.advertiser_id}</div></td>
    <td>${esc(bcName[a.bc_id] || a.bc_id || '—')}</td><td>${esc(a.currency || '')}</td><td class="small">${esc(a.timezone || '')}</td><td class="n">${a.balance != null ? money(a.balance, a.currency) : '—'}</td><td>${accStatus(a.status)}${a.connection_id ? '' : ` <button class="btn sm danger" data-delacc="${a.advertiser_id}">Remover</button>`}</td></tr>`).join('')}
  </tbody></table>` : '<div class="empty">As contas aparecem aqui depois da primeira conexão.</div>'}
  <details style="margin-top:12px"><summary>Cadastrar conta à mão (antes da API: serve para gerar a planilha de campanhas)</summary>
    <div class="form" style="margin-top:10px"><label>ID da conta de anúncio<input id="macc" class="mono" placeholder="7xxxxxxxxxxxxxxxxx"></label><label>Nome<input id="mname" placeholder="Conta 01"></label>
    <label>Moeda<input id="mcur" value="BRL"></label><label>&nbsp;<button class="btn" id="madd">Cadastrar</button></label></div></details></div>`;
  $$('[data-copy]').forEach((el) => (el.onclick = () => copy(el.dataset.copy)));
  $$('[data-sync]').forEach((b) => (b.onclick = () => run(b, async () => { await api('POST', `/api/connections/${b.dataset.sync}/sync`); toast('Contas atualizadas'); route(); })));
  $$('[data-revoke]').forEach((b) => (b.onclick = () => confirm('Remover esta conexão? O token é apagado. Para voltar, autorize de novo.') && run(b, async () => { await api('POST', `/api/connections/${b.dataset.revoke}/revoke`); route(); })));
  $('#madd').onclick = (e) => run(e.target, async () => { await api('POST', '/api/accounts', { advertiser_id: $('#macc').value.trim(), name: $('#mname').value.trim(), currency: $('#mcur').value.trim() }); toast('Conta cadastrada'); route(); });
  $$('[data-delacc]').forEach((b) => (b.onclick = () => confirm('Remover esta conta manual?') && run(b, async () => { await api('DELETE', `/api/accounts/${b.dataset.delacc}`); route(); })));
  $$('[data-acc]').forEach((c) => (c.onchange = () => api('PATCH', `/api/accounts/${c.dataset.acc}`, { enabled: c.checked }).then(() => toast(c.checked ? 'Conta em uso' : 'Conta ignorada'))));
  if (!STATUS.tiktok && !STATUS.simulator) $('#connect').onclick = (e) => { e.preventDefault(); toast('O app do TikTok ainda não está configurado.'); };
};

/* ======================= Criativos ======================= */
ROUTES.criativos = async () => {
  const [videos, conns] = await Promise.all([api('GET', '/api/videos'), api('GET', '/api/connections')]);
  const accName = Object.fromEntries(conns.accounts.map((a) => [a.advertiser_id, a.name]));
  view().innerHTML = `<div class="head"><h1>Criativos</h1><span class="sub">${videos.length} vídeos · o TikTok baixa cada vídeo pelo link público</span>
    <div class="push"><button class="btn" id="imp">Importar do CDN</button></div></div>
  <div class="card"><h2>Adicionar por link</h2><p class="muted small">Cole um ou mais links públicos (https), um por linha. Use os links do CDN de vídeos.</p>
    <textarea id="urls" placeholder="https://...public.blob.vercel-storage.com/videos/criativo-01.mp4"></textarea>
    <div class="row" style="margin-top:8px"><button class="btn primary" id="add">Adicionar</button></div></div>
  <div class="card">${videos.length ? `<table><thead><tr><th style="width:120px">Prévia</th><th>Vídeo</th><th>Enviado às contas</th><th></th></tr></thead><tbody>
  ${videos.map((v) => `<tr><td><video src="${esc(v.url)}#t=0.5" preload="metadata" muted style="width:110px;height:70px;object-fit:cover;border-radius:6px;background:#000"></video></td>
    <td><b>${esc(v.name)}</b><div class="small muted">${v.size ? num(v.size / 1048576, 1) + ' MB · ' : ''}<a href="${esc(v.url)}" target="_blank">abrir</a></div></td>
    <td>${v.uploads.length ? v.uploads.map((u) => `<span class="tag ${u.status === 'done' ? 'ok' : u.status === 'error' ? 'err' : ''}" title="${esc(u.error || '')}">${esc(accName[u.advertiser_id] || u.advertiser_id)}</span>`).join(' ') : '<span class="muted small">ainda em nenhuma (sobe sozinho no primeiro lote)</span>'}</td>
    <td class="n"><button class="btn sm danger" data-del="${v.id}">Excluir</button></td></tr>`).join('')}</tbody></table>` : '<div class="empty">Nenhum vídeo. Importe do CDN ou cole os links.</div>'}</div>`;
  $('#imp').onclick = (e) => run(e.target, async () => { const r = await api('POST', '/api/videos/import-cdn'); toast(`${r.added} vídeo(s) novos do CDN`); route(); });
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
  view().innerHTML = `<div class="head"><h1>Modelos</h1><span class="sub">configuração salva de campanha + conjunto + anúncio</span>
    <div class="push"><a class="btn primary" href="#modelos/novo">Novo modelo</a></div></div>
  <div class="card">${list.length ? `<table><thead><tr><th>Nome</th><th>Tipo</th><th class="n">Orçamento</th><th>Link</th><th>Atualizado</th><th></th></tr></thead><tbody>
  ${list.map((t) => `<tr><td><b>${esc(t.name)}</b></td><td><span class="tag info">${esc(STATUS.kinds[t.kind]?.label || t.kind)}</span></td>
    <td class="n">${money(t.config.budget?.amount)} <span class="muted small">/dia por ${t.config.budget?.level === 'campaign' ? 'campanha' : 'conjunto'}</span></td>
    <td class="small">${esc((t.config.ad?.landing_page_url || '').slice(0, 50))}</td><td>${when(t.updated_at)}</td>
    <td class="n"><a class="btn sm" href="#modelos/${t.id}">Editar</a> <a class="btn sm" href="#massa?modelo=${t.id}">Usar</a> <button class="btn sm danger" data-del="${t.id}">Excluir</button></td></tr>`).join('')}
  </tbody></table>` : '<div class="empty">Crie o primeiro modelo: tipo, orçamento, público, texto e link. Depois use em "Subir em massa".</div>'}</div>`;
  $$('[data-del]').forEach((b) => (b.onclick = () => confirm('Excluir o modelo?') && run(b, async () => { await api('DELETE', `/api/templates/${b.dataset.del}`); route(); })));
};

async function editTemplate(t) {
  const cats = await api('GET', '/api/catalogs');
  const c = t?.config || {};
  const kind = t?.kind || 'web';
  const sel = (v, x) => (v === x ? 'selected' : '');
  view().innerHTML = `<div class="head"><h1>${t ? 'Editar modelo' : 'Novo modelo'}</h1><div class="push"><a class="btn" href="#modelos">Voltar</a><button class="btn primary" id="save">Salvar modelo</button></div></div>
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
  view().innerHTML = `<div class="head"><h1>Subir em massa</h1><span class="sub">tudo é criado pausado; você ativa depois de revisar</span></div>
  <div class="steps">${steps.map((s, i) => `<span class="${w.step === i + 1 ? 'on' : w.step > i + 1 ? 'done' : ''}">${i + 1}. ${s}</span>`).join('')}</div>
  <div class="card" id="wiz"></div>
  <div class="card"><h2>Lotes</h2>${batches.length ? `<table><thead><tr><th>#</th><th>Lote</th><th>Modelo</th><th>Progresso</th><th>Situação</th><th>Criado</th><th></th></tr></thead><tbody>
  ${batches.map((b) => `<tr><td>${b.id}</td><td><a href="#lote/${b.id}">${esc(b.name)}</a></td><td>${esc(b.template || '')}</td>
    <td style="min-width:160px"><div class="bar"><i style="width:${b.total ? (100 * b.done) / b.total : 0}%"></i></div><span class="small muted">${b.done}/${b.total} criadas${b.errors ? ` · <span class="err-t">${b.errors} erro(s)</span>` : ''}${b.in_review ? ` · ${b.in_review} em revisão` : ''}</span></td>
    <td>${batchTag(b)}</td><td>${when(b.created_at)}</td><td class="n"><a class="btn sm" href="#lote/${b.id}">Abrir</a></td></tr>`).join('')}</tbody></table>` : '<div class="empty">Nenhum lote ainda.</div>'}</div>`;
  const wiz = $('#wiz');
  const nav = (back, nextLabel = 'Continuar') => `<div class="row" style="margin-top:14px">${back ? '<button class="btn" id="back">Voltar</button>' : ''}<button class="btn primary" id="next">${nextLabel}</button></div>`;
  const bindNav = (onNext) => { $('#back') && ($('#back').onclick = () => { w.step--; route(); }); $('#next').onclick = (e) => run(e.target, onNext); };

  if (w.step === 1) {
    wiz.innerHTML = tpls.length ? `<h2>Escolha o modelo</h2><div class="pick">${tpls.map((t) => `<label><input type="radio" name="tpl" value="${t.id}" ${String(w.template_id) === String(t.id) ? 'checked' : ''}><span><b>${esc(t.name)}</b><br><span class="small muted">${esc(STATUS.kinds[t.kind]?.label)} · ${money(t.config.budget?.amount)}/dia</span></span></label>`).join('')}</div>${nav(false)}`
      : '<div class="empty">Crie um modelo primeiro em <a href="#modelos/novo">Modelos</a>.</div>';
    if (tpls.length) bindNav(async () => { const v = $('[name=tpl]:checked')?.value; if (!v) throw new Error('escolha um modelo'); w.template_id = v; w.step = 2; route(); });
  } else if (w.step === 2) {
    wiz.innerHTML = `<h2>Em quais contas?</h2><div class="row" style="margin-bottom:8px"><button class="btn sm" id="all">Marcar todas as ativas</button><button class="btn sm" id="none">Limpar</button></div>
      <div class="pick">${accounts.map((a) => `<label><input type="checkbox" data-a="${a.advertiser_id}" ${w.advertiser_ids.includes(a.advertiser_id) ? 'checked' : ''} ${a.status === 'STATUS_ENABLE' ? '' : 'disabled'}><span><b>${esc(a.name)}</b><br><span class="small muted">${esc(a.currency || '')} · ${a.status === 'STATUS_ENABLE' ? 'ativa' : a.status === 'STATUS_LIMIT' ? 'suspensa' : esc(a.status || '')}</span></span></label>`).join('') || '<div class="empty">Nenhuma conta. Conecte em Conexões.</div>'}</div>${nav(true)}`;
    $('#all').onclick = () => $$('[data-a]:not(:disabled)').forEach((c) => (c.checked = true));
    $('#none').onclick = () => $$('[data-a]').forEach((c) => (c.checked = false));
    bindNav(async () => { w.advertiser_ids = $$('[data-a]').filter((c) => c.checked).map((c) => c.dataset.a); if (!w.advertiser_ids.length) throw new Error('marque ao menos uma conta'); w.step = 3; route(); });
  } else if (w.step === 3) {
    wiz.innerHTML = `<h2>Vídeos e quantidade</h2><div class="row" style="margin-bottom:8px"><button class="btn sm" id="vall">Marcar todos</button><button class="btn sm" id="vnone">Limpar</button><span class="muted small">${w.video_ids.length} marcados</span></div>
      <div class="pick">${videos.map((v) => `<label><input type="checkbox" data-v="${v.id}" ${w.video_ids.includes(v.id) ? 'checked' : ''}><span class="small">${esc(v.name)}</span></label>`).join('') || '<div class="empty">Nenhum vídeo. Adicione em Criativos.</div>'}</div>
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
      <div class="row" style="margin-top:12px"><button class="btn" id="plancsv">Baixar planilha (uma linha por anúncio)</button><span class="muted small">para criar à mão no Gerenciador ou conferir antes</span></div>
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
const batchTag = (b) => ({ running: '<span class="tag info">subindo</span>', done: b.activated_at ? '<span class="tag ok">ativado</span>' : '<span class="tag ok">criado (pausado)</span>', error: '<span class="tag err">com erros</span>', canceled: '<span class="tag">cancelado</span>' }[b.status] || esc(b.status));

ROUTES.lote = async (id) => {
  const d = await api('GET', `/api/batches/${id}`);
  const b = d.batch;
  const done = d.items.filter((i) => i.state === 'done').length, err = d.items.filter((i) => i.state === 'error').length, open = d.items.filter((i) => ['pending', 'working'].includes(i.state)).length;
  const rejected = d.items.flatMap((i) => (i.review?.ads || []).filter((a) => /REJECT/i.test(a.status || '')).map((a) => ({ ...a, campaign: i.campaign_name })));
  view().innerHTML = `<div class="head"><h1>Lote #${b.id}</h1><span class="sub">${esc(b.name)} · ${esc(STATUS.kinds[b.kind]?.label || b.kind)}</span>
    <div class="push"><a class="btn" href="#massa">Voltar</a><a class="btn" href="/api/batches/${b.id}/plan.csv">Planilha</a>${err ? '<button class="btn" id="retry">Tentar de novo os erros</button>' : ''}${open ? '<button class="btn danger" id="cancel">Cancelar o que falta</button>' : ''}
    <button class="btn" id="actApproved" ${done ? '' : 'disabled'}>Ativar só aprovados</button><button class="btn primary" id="act" ${done ? '' : 'disabled'}>Ativar tudo</button></div></div>
  <div class="kpis"><div class="kpi"><div class="l">Criadas</div><div class="v ok">${done}/${d.items.length}</div></div><div class="kpi"><div class="l">Na fila</div><div class="v">${open}</div></div>
    <div class="kpi"><div class="l">Erros</div><div class="v ${err ? 'err' : ''}">${err}</div></div><div class="kpi"><div class="l">Anúncios reprovados</div><div class="v ${rejected.length ? 'err' : ''}">${rejected.length}</div></div>
    <div class="kpi"><div class="l">Ativado</div><div class="v" style="font-size:16px">${b.activated_at ? when(b.activated_at) : 'ainda não'}</div></div></div>
  ${rejected.length ? `<div class="card"><h2>Reprovados pelo TikTok</h2><table><tbody>${rejected.map((a) => `<tr><td class="mono small">${esc(a.campaign)}</td><td class="mono small">${a.ad_id}</td><td class="err-t">${esc(a.reason || a.status)}</td></tr>`).join('')}</tbody></table></div>` : ''}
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
ROUTES.catalogos = async (arg) => {
  const st = ROUTES.catalogos.st ||= { open: null, filter: '', review: '', q: '', page: 0 };
  if (arg) st.open = decodeURIComponent(arg);
  const [conns, d] = await Promise.all([api('GET', '/api/connections'), api('GET', '/api/catalogs')]);
  const bcName = Object.fromEntries(conns.bcs.map((b) => [b.bc_id, b.name]));
  view().innerHTML = `<div class="head"><h1>Catálogos</h1><span class="sub">monte aqui e suba no TikTok por link de feed, planilha ou API</span>
    <div class="push"><a class="btn" href="/api/catalogs/template.csv">Baixar planilha modelo</a>
    ${conns.bcs.length ? `<select id="bc" style="width:auto">${conns.bcs.map((b) => `<option value="${b.bc_id}">${esc(b.name)}</option>`).join('')}</select><button class="btn" id="sync" ${STATUS.tiktok ? '' : 'disabled title="precisa do app do TikTok aprovado"'}>Ler catálogos do BC</button>` : ''}</div></div>
  <div class="card"><h2>Novo catálogo</h2><div class="form">
    <label>Nome<input id="cname" placeholder="Ex.: Loja X — Brasil"></label><label>Moeda<input id="ccur" value="BRL"></label><label>País<input id="creg" value="BR"></label>
    <label>Onde<select id="cwhere"><option value="">Só no console (planilha e link de feed)</option>${conns.bcs.map((b) => `<option value="${b.bc_id}" ${STATUS.tiktok ? '' : 'disabled'}>No BC ${esc(b.name)} (pela API)</option>`).join('')}</select></label>
    <label>&nbsp;<button class="btn primary" id="create">Criar catálogo</button></label></div></div>
  <div class="card"><h2>Catálogos</h2>${d.catalogs.length ? `<table><thead><tr><th>Catálogo</th><th>Onde</th><th class="n">Válidos</th><th class="n">Com erro</th><th>Link do feed</th><th></th></tr></thead><tbody>
    ${d.catalogs.map((c) => `<tr><td><b>${esc(c.name)}</b><div class="muted small mono">${esc(c.catalog_id)} · ${esc(c.currency || '')}</div></td>
      <td>${c.source === 'local' ? '<span class="tag">só no console</span>' : `<span class="tag info">TikTok</span> <span class="small muted">${esc(bcName[c.bc_id] || c.bc_id || '')}</span>`}</td>
      <td class="n ok-t">${c.valid}</td><td class="n ${c.invalid ? 'err-t' : 'muted'}">${c.invalid}</td>
      <td>${c.feed_url ? `<button class="btn sm" data-copy="${esc(c.feed_url)}">Copiar link</button>` : '—'}</td>
      <td class="n"><a class="btn sm ${st.open === c.catalog_id ? 'primary' : ''}" href="#catalogos/${encodeURIComponent(c.catalog_id)}">Abrir</a></td></tr>`).join('')}</tbody></table>`
    : '<div class="empty">Nenhum catálogo ainda. Crie um acima e importe a planilha.</div>'}</div>
  <div id="detail"></div>`;
  $$('[data-copy]').forEach((el) => (el.onclick = () => copy(el.dataset.copy)));
  $('#sync') && ($('#sync').onclick = (e) => run(e.target, async () => { await api('GET', `/api/catalogs?bc_id=${$('#bc').value}&sync=1`); route(); }));
  $('#create').onclick = (e) => run(e.target, async () => {
    const r = await api('POST', '/api/catalogs', { name: $('#cname').value.trim(), currency: $('#ccur').value.trim(), region: $('#creg').value.trim(), bc_id: $('#cwhere').value || undefined });
    toast('Catálogo criado'); location.hash = `#catalogos/${encodeURIComponent(r.catalog_id)}`;
  });
  if (st.open && d.catalogs.some((c) => c.catalog_id === st.open)) await catalogDetail(st.open, conns, bcName);
};

async function catalogDetail(id, conns, bcName) {
  const st = ROUTES.catalogos.st;
  const enc = encodeURIComponent(id);
  const PAGE = 100;
  const [cat, fields, list] = await Promise.all([
    api('GET', `/api/catalogs/${enc}`), FIELDS_CACHE.v ||= api('GET', '/api/catalogs/fields'),
    api('GET', `/api/catalogs/${enc}/products?limit=${PAGE}&offset=${st.page * PAGE}${st.filter ? `&status=${st.filter}` : ''}${st.review ? `&review=${st.review}` : ''}${st.q ? `&q=${encodeURIComponent(st.q)}` : ''}`),
  ]);
  const cur = cat.currency || 'BRL';
  const local = cat.source === 'local';
  const issues = (p) => [...(p.issues?.errors || []).map((x) => `✗ ${x}`), ...(p.issues?.warnings || []).map((x) => `! ${x}`)].join('\n');
  const pages = Math.ceil(list.total / PAGE);
  const RV = { approved: ['ok', 'aprovado'], rejected: ['err', 'reprovado'], processing: ['warn', 'em análise'], sent: ['warn', 'enviado, aguardando'], not_found: ['err', 'não está no TikTok'], not_sent: ['', 'não enviado'] };
  const rvTag = (p) => {
    const k = p.review_status || (p.sent_at ? 'sent' : 'not_sent'), [cls, label] = RV[k] || ['', k], i = p.review_info || {};
    const why = [...(i.reasons || []).map((r) => `${r.reason || ''}${r.suggestion ? ` → ${r.suggestion}` : ''}`), ...(i.image_problem ? [i.image_problem] : []),
      ...(i.upload_issues || []).map((u) => `${u.kind} no envio${u.field ? ` (${u.field})` : ''}: ${u.issue || ''}${u.suggestion ? ` → ${u.suggestion}` : ''}`)];
    return `<span class="tag ${cls}">${label}</span>${i.eligible ? ' <span class="tag ok" title="aprovado, ativo e em estoque">pode anunciar</span>' : ''}${i.active === 'DEACTIVATED' ? ' <span class="tag">desativado</span>' : ''}`
      + (why.length ? `<div class="small ${k === 'rejected' ? 'err-t' : 'muted'}" style="max-width:340px">${why.slice(0, 3).map(esc).join('<br>')}</div>` : '');
  };
  const rs = cat.review_summary;
  const ago = (t) => { if (!t) return 'nunca'; const m = Math.round((Date.now() - new Date(t)) / 60000); return m < 1 ? 'agora' : m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.round(m / 60)} h` : new Date(t).toLocaleString('pt-BR'); };
  const reviewCard = local ? '' : `<div class="card"><div class="row" style="margin-bottom:8px"><h2 style="margin:0">Aprovação no TikTok</h2>
      <span class="small muted">conferido ${ago(cat.review_checked_at)}</span>
      <div class="push">${STATUS.tiktok ? '<button class="btn primary" id="review2">Atualizar aprovação</button>' : ''}</div></div>
    ${rs ? `<div class="row" style="gap:8px;flex-wrap:wrap">
        ${[['approved', 'ok', 'aprovados'], ['processing', 'warn', 'em análise'], ['rejected', 'err', 'reprovados'], ['not_found', 'err', 'não estão no TikTok'], ['not_sent', '', 'não enviados']]
          .filter(([k]) => rs[k]).map(([k, c, l]) => `<button class="btn sm ${st.review === k ? 'primary' : ''}" data-rv="${k}"><span class="tag ${c}">${rs[k]}</span> ${l}</button>`).join('')}
        <span class="tag ok" title="aprovados, ativos e em estoque">${rs.eligible || 0} podem ir para anúncio</span>
        ${st.review ? '<button class="btn sm" data-rv="">ver todos</button>' : ''}</div>
      ${(rs.uploads || []).filter((u) => u.status || u.error).map((u) => `<p class="small muted" style="margin:8px 0 0">Último envio (${esc(u.feed_log_id)}): ${u.error ? `<span class="err-t">não consegui ler o relatório: ${esc(u.error)}</span>`
          : `${esc(u.status || '')} · ${u.added ?? 0} novo(s), ${u.updated ?? 0} atualizado(s)${u.errors ? `, <span class="err-t">${u.errors} erro(s)</span>` : ''}${u.warnings ? `, ${u.warnings} aviso(s)` : ''}`}</p>`).join('')}
      ${rs.processing || rs.not_found ? '<p class="small muted" style="margin:8px 0 0">A análise do TikTok leva de minutos a algumas horas. A tela confere sozinha quando você abre o catálogo (a cada 10 min no máximo).</p>' : ''}`
    : `<p class="muted small">${cat.sent ? 'Ainda não conferido. Clique em "Atualizar aprovação".' : 'Envie os produtos pela API para ver a aprovação de cada um.'}</p>`}</div>`;
  $('#detail').innerHTML = `<div class="card"><div class="row" style="margin-bottom:10px"><h2 style="margin:0">${esc(cat.name)}</h2>
      ${local ? '<span class="tag">só no console</span>' : `<span class="tag info">TikTok · ${esc(bcName[cat.bc_id] || cat.bc_id)}</span>`}
      <span class="tag ok">${cat.valid} válidos</span>${cat.invalid ? `<span class="tag err">${cat.invalid} com erro</span>` : ''}${!local ? `<span class="tag">${cat.sent} enviados pela API</span>` : ''}
      <div class="push"><a class="btn" href="/api/catalogs/${enc}/export.csv">Baixar planilha TikTok</a><button class="btn danger" id="delCat">Remover</button></div></div>
    <div class="banner info"><b>Subir no TikTok sem a API:</b> no TikTok Ads Manager abra <b>Ferramentas → Catálogos</b> (Catalog Manager), crie um catálogo de e-commerce
      (${esc(cur)}) e em <b>Adicionar produtos → Feed de dados</b> cole o link abaixo com atualização <b>diária</b>. O TikTok relê o link sozinho: tudo o que você mudar aqui chega lá no dia seguinte.
      Também dá para usar <b>Adicionar produtos → Planilha</b> com o arquivo do botão "Baixar planilha TikTok". Só produtos válidos entram nos dois.</div>
    <div class="form"><label class="full">Link do feed (público, só leitura)<div class="row"><input class="mono" readonly value="${esc(cat.feed_url || '')}" style="flex:1">
      <button class="btn" data-copy="${esc(cat.feed_url || '')}">Copiar</button><button class="btn" id="rotate" title="o link antigo para de funcionar">Trocar link</button></div></label></div>
    <h3>Importar produtos</h3>
    <div class="form"><label>Arquivo (CSV, TSV, XML do Google Shopping)<input type="file" id="pfile" accept=".csv,.tsv,.txt,.xml,.json,text/csv,text/xml"></label>
      <label>Ou link (Google Planilhas aberto para leitura, CSV ou feed XML da loja)<input id="purl" type="url" placeholder="https://docs.google.com/spreadsheets/d/..."></label>
      <label>Modo<select id="pmode"><option value="upsert">Atualizar e acrescentar (pelo SKU)</option><option value="replace">Substituir o catálogo inteiro</option></select></label>
      <label>&nbsp;<button class="btn primary" id="pimport">Importar</button></label>
      <p class="muted small full">Colunas aceitas: as do TikTok (sku_id, title, description, price, sale_price, link, image_link, brand, availability…) ou em português (código, nome, descrição, preço, preço promocional, url, imagem, marca, disponibilidade…). Preço pode vir como 199,90, R$ 1.299,90 ou 199.90 BRL.</p></div>
    <div id="report"></div>
    <h3>Enviar pela API do TikTok</h3>
    ${STATUS.tiktok ? `<div class="form">${local ? `<label>Business Center<select id="pushbc">${conns.bcs.map((b) => `<option value="${b.bc_id}">${esc(b.name)}</option>`).join('')}</select></label>
        <label>Catálogo do TikTok<input id="pushcat" placeholder="vazio = criar um novo no BC"></label>` : ''}
      <label>&nbsp;<button class="btn" id="push" ${local && !conns.bcs.length ? 'disabled' : ''}>${local ? 'Ligar ao TikTok e enviar' : 'Enviar o que mudou'}</button></label>
      ${!local ? '<label>&nbsp;<button class="btn" id="feedApi">Cadastrar o link de feed no TikTok</button></label>' : ''}</div>`
    : '<p class="muted small">Disponível quando o app do TikTok for aprovado. Até lá, use o link de feed ou a planilha.</p>'}
  </div>
  ${reviewCard}
  <div class="card"><div class="row" style="margin-bottom:8px"><h2 style="margin:0">Produtos <span class="muted small">(${list.total})</span></h2>
    <div class="push">${[['', 'Todos'], ['invalid', 'Com erro'], ['valid', 'Válidos'], ...(!local ? [['unsent', 'Não enviados']] : [])].map(([k, l]) => `<button class="btn sm ${st.filter === k ? 'primary' : ''}" data-f="${k}">${l}</button>`).join('')}
    <input id="pq" placeholder="buscar SKU ou nome" value="${esc(st.q)}" style="width:180px"><button class="btn sm" id="padd">+ Produto</button></div></div>
    <div id="pedit"></div>
    ${list.items.length ? `<table><thead><tr><th><input type="checkbox" id="pall"></th><th></th><th>SKU</th><th>Produto</th><th class="n">Preço</th><th>Estoque</th><th>Situação</th>${local ? '' : '<th>Aprovação TikTok</th>'}</tr></thead><tbody>
    ${list.items.map((p) => `<tr><td><input type="checkbox" data-sku="${esc(p.sku_id)}"></td>
      <td>${p.data.image_link ? `<img src="${esc(p.data.image_link)}" alt="" loading="lazy" style="width:38px;height:38px;object-fit:cover;border-radius:6px;background:var(--panel2)" onerror="this.style.visibility='hidden'">` : ''}</td>
      <td class="mono">${esc(p.sku_id)}</td><td><a href="#" data-edit="${esc(p.sku_id)}">${esc(p.data.title || '(sem título)')}</a>${p.data.brand ? `<div class="small muted">${esc(p.data.brand)}</div>` : ''}</td>
      <td class="n">${p.data.sale_price != null ? `<s class="muted small">${money(p.data.price, cur)}</s><br>${money(p.data.sale_price, cur)}` : p.data.price != null ? money(p.data.price, cur) : '—'}</td>
      <td class="small">${esc(p.data.availability || '')}</td>
      <td title="${esc(issues(p))}">${p.valid ? (p.issues?.warnings?.length ? `<span class="tag warn">ok, ${p.issues.warnings.length} aviso(s)</span>` : '<span class="tag ok">ok</span>') : `<span class="tag err">erro</span><div class="small err-t">${esc(p.issues?.errors?.[0] || '')}</div>`}</td>
      ${local ? '' : `<td class="small">${rvTag(p)}</td>`}</tr>`).join('')}
    </tbody></table>` : '<div class="empty">Nenhum produto aqui.</div>'}
    <div class="row" style="margin-top:10px">${pages > 1 ? `<button class="btn sm" id="pprev" ${st.page ? '' : 'disabled'}>‹</button><span class="small muted">página ${st.page + 1} de ${pages}</span><button class="btn sm" id="pnext" ${st.page + 1 < pages ? '' : 'disabled'}>›</button>` : ''}
      <div class="push"><button class="btn sm danger" id="pdel">Remover marcados</button>${cat.invalid ? '<button class="btn sm danger" id="pdelbad">Remover todos com erro</button>' : ''}
      ${!local ? '<input id="psname" placeholder="nome do conjunto" style="width:160px"><button class="btn sm" id="pset">Criar conjunto com os marcados</button>' : ''}</div></div></div>`;
  const again = () => catalogDetail(id, conns, bcName);
  $$('#detail [data-copy]').forEach((el) => (el.onclick = () => copy(el.dataset.copy)));
  $$('[data-f]').forEach((b) => (b.onclick = () => { st.filter = b.dataset.f; st.page = 0; again(); }));
  $('#pq').onchange = (e) => { st.q = e.target.value.trim(); st.page = 0; again(); };
  $('#pprev') && ($('#pprev').onclick = () => { st.page--; again(); });
  $('#pnext') && ($('#pnext').onclick = () => { st.page++; again(); });
  $('#pall') && ($('#pall').onchange = (e) => $$('[data-sku]').forEach((c) => (c.checked = e.target.checked)));
  const marked = () => $$('[data-sku]').filter((c) => c.checked).map((c) => c.dataset.sku);
  $('#rotate').onclick = (e) => confirm('Trocar o link? O link antigo para de funcionar e precisa ser trocado no TikTok.') && run(e.target, async () => { await api('POST', `/api/catalogs/${enc}/feed-token`); toast('Link trocado'); route(); });
  $('#delCat').onclick = (e) => confirm(`Remover "${cat.name}" e os ${cat.products} produtos do console? No TikTok nada muda.`) && run(e.target, async () => { await api('DELETE', `/api/catalogs/${enc}`); st.open = null; location.hash = '#catalogos'; });
  $('#pimport').onclick = (e) => run(e.target, async () => {
    const mode = $('#pmode').value, url = $('#purl').value.trim(), f = $('#pfile').files[0];
    if (!f && !url) throw new Error('escolha o arquivo ou cole o link');
    if (mode === 'replace' && !confirm('Substituir: os produtos que não estiverem no arquivo serão removidos. Continuar?')) return;
    let r;
    if (url) r = await api('POST', `/api/catalogs/${enc}/products`, { url, mode });
    else {
      const text = await f.text();
      const parts = splitCsv(text, f.name);
      r = null;
      for (let i = 0; i < parts.length; i++) {
        e.target.textContent = parts.length > 1 ? `Enviando ${i + 1}/${parts.length}…` : 'Aguarde…';
        const x = await api('POST', `/api/catalogs/${enc}/products`, { text: parts[i], filename: f.name, mode: i === 0 ? mode : 'upsert' });
        r = r ? { ...x, received: r.received + x.received, saved: r.saved + x.saved, valid: r.valid + x.valid, invalid: r.invalid + x.invalid, errors: [...r.errors, ...x.errors].slice(0, 100), duplicates: [...r.duplicates, ...x.duplicates], ignored_columns: [...new Set([...r.ignored_columns, ...x.ignored_columns])] } : x;
      }
    }
    ROUTES.catalogos.lastReport = r;
    toast(`${r.valid} válidos, ${r.invalid} com erro`); route();
  });
  const rep = ROUTES.catalogos.lastReport;
  if (rep) {
    ROUTES.catalogos.lastReport = null;
    $('#report').innerHTML = `<div class="banner ${rep.invalid ? '' : 'info'}" style="margin-top:12px"><b>Importação:</b> ${rep.received} linha(s), ${rep.saved} produto(s) salvos: <span class="ok-t">${rep.valid} válidos</span>, <span class="${rep.invalid ? 'err-t' : ''}">${rep.invalid} com erro</span>.
      ${rep.duplicates.length ? `<br>SKU repetido no arquivo (ficou a última linha): ${esc(rep.duplicates.slice(0, 10).join(', '))}${rep.duplicates.length > 10 ? '…' : ''}` : ''}
      ${rep.ignored_columns.length ? `<br>Colunas ignoradas: ${esc(rep.ignored_columns.join(', '))}` : ''}
      ${rep.errors.length ? `<ul class="small" style="margin:6px 0 0;padding-left:18px">${rep.errors.slice(0, 15).map((x) => `<li>linha ${x.line}${x.sku_id ? ` (${esc(x.sku_id)})` : ''}: ${esc(x.errors.join('; '))}</li>`).join('')}</ul>${rep.errors.length > 15 ? '<span class="small">… veja todos no filtro "Com erro".</span>' : ''}` : ''}</div>`;
  }
  $('#push') && ($('#push').onclick = (e) => run(e.target, async () => {
    const r = await api('POST', `/api/catalogs/${enc}/push`, local ? { bc_id: $('#pushbc').value, tiktok_catalog_id: $('#pushcat').value.trim() || undefined } : {});
    toast(`${r.sent} produto(s) enviados ao TikTok`); st.open = r.catalog_id; location.hash = `#catalogos/${encodeURIComponent(r.catalog_id)}`; route();
  }));
  $('#feedApi') && ($('#feedApi').onclick = (e) => run(e.target, async () => { await api('POST', `/api/catalogs/${enc}/feed`, {}); toast('Feed cadastrado no TikTok (relê todo dia às 3h)'); }));
  $$('[data-rv]').forEach((b) => (b.onclick = () => { st.review = b.dataset.rv; st.page = 0; again(); }));
  const AR = (ROUTES.catalogos.autoReview ||= {});
  const doReview = async () => {
    const r = await api('POST', `/api/catalogs/${enc}/review`);
    AR[id] = Date.now();
    toast(`${r.approved} aprovado(s), ${r.processing} em análise, ${r.rejected} reprovado(s)`); again();
  };
  $('#review2') && ($('#review2').onclick = (e) => run(e.target, doReview));
  // confere sozinho ao abrir (no máximo a cada 10 min), sem travar a tela
  const lastAuto = Math.max(AR[id] || 0, cat.review_checked_at ? new Date(cat.review_checked_at).getTime() : 0);
  if (!local && STATUS.tiktok && cat.sent && Date.now() - lastAuto > 10 * 60000) {
    AR[id] = Date.now();
    api('POST', `/api/catalogs/${enc}/review`).then(() => { if (ROUTES.catalogos.st.open === id) again(); }).catch(() => {});
  }
  $('#pdel').onclick = (e) => { const s = marked(); if (!s.length) return toast('marque os produtos'); confirm(`Remover ${s.length} produto(s)?`) && run(e.target, async () => { await api('POST', `/api/catalogs/${enc}/products/delete`, { sku_ids: s }); route(); }); };
  $('#pdelbad') && ($('#pdelbad').onclick = (e) => confirm(`Remover os ${cat.invalid} produtos com erro?`) && run(e.target, async () => { await api('POST', `/api/catalogs/${enc}/products/delete`, { invalid: true }); route(); }));
  $('#pset') && ($('#pset').onclick = (e) => run(e.target, async () => {
    const s = marked(); if (!s.length) throw new Error('marque os produtos'); if (!$('#psname').value.trim()) throw new Error('dê um nome ao conjunto');
    await api('POST', `/api/catalogs/${enc}/sets`, { name: $('#psname').value.trim(), sku_ids: s }); toast('Conjunto criado'); route();
  }));
  const editor = (p) => {
    const data = p?.data || {};
    const shown = fields.filter((f) => !/^custom_label_[1-4]$/.test(f.key));
    $('#pedit').innerHTML = `<div class="card" style="background:var(--panel2)"><h2>${p ? `Editar ${esc(p.sku_id)}` : 'Novo produto'}</h2>
      ${p && !p.valid ? `<div class="banner">${esc(p.issues.errors.join(' · '))}</div>` : ''}<div class="form">
      ${shown.map((f) => `<label class="${f.key === 'description' ? 'full' : ''}">${f.key}${f.req ? ' *' : ''}${f.key === 'description' ? `<textarea data-k="${f.key}" style="font-family:inherit;min-height:60px">${esc(data[f.key] ?? '')}</textarea>`
        : `<input data-k="${f.key}" value="${esc(f.key === 'sku_id' ? p?.sku_id || '' : data[f.key] ?? '')}" ${f.key === 'sku_id' && p ? 'readonly' : ''}>`}${f.help ? `<span class="muted small">${esc(f.help)}</span>` : ''}</label>`).join('')}
      </div><div class="row" style="margin-top:10px"><button class="btn primary" id="esave">Salvar</button><button class="btn" id="ecancel">Fechar</button></div></div>`;
    $('#ecancel').onclick = () => ($('#pedit').innerHTML = '');
    $('#esave').onclick = (e) => run(e.target, async () => {
      const body = {};
      $$('#pedit [data-k]').forEach((el) => { if (el.dataset.k !== 'sku_id') body[el.dataset.k] = el.value.trim(); });
      const sku = p?.sku_id || $('#pedit [data-k=sku_id]').value.trim();
      if (!sku) throw new Error('informe o SKU');
      for (const k of Object.keys(body)) if (body[k] === '' && (data[k] === undefined || data[k] === '')) delete body[k];
      const r = await api('PUT', `/api/catalogs/${enc}/products/${encodeURIComponent(sku)}`, body);
      toast(r.valid ? 'Produto salvo e válido' : `Salvo com erro: ${r.errors[0]}`, 5000); again();
    });
    $('#pedit').scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  $('#padd').onclick = () => editor(null);
  $$('[data-edit]').forEach((a) => (a.onclick = (ev) => { ev.preventDefault(); editor(list.items.find((x) => x.sku_id === a.dataset.edit)); }));
}
const FIELDS_CACHE = {};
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
  view().innerHTML = `<div class="head"><h1>Vendas</h1><span class="sub">cada venda ligada ao anúncio pelas UTMs</span></div>
  <div class="card"><h2>Webhooks dos gateways</h2><p class="muted small">Cadastre o link no gateway (venda aprovada, reembolso e chargeback). O segredo no link impede vendas falsas.</p>
    ${gws.length ? `<table><tbody>${gws.map((g) => `<tr><td><b>${esc(g.name)}</b><div class="small muted">${g.cents ? 'valor em centavos' : 'valor em reais'} · ${esc(g.currency)}</div></td><td class="mono small copy" data-copy="${esc(g.url)}" title="clique para copiar">${esc(g.url)}</td><td class="n"><button class="btn sm" data-copy="${esc(g.url)}">Copiar</button> <button class="btn sm danger" data-del="${esc(g.key)}">Remover</button></td></tr>`).join('')}</tbody></table>` : ''}
    <div class="form" style="margin-top:10px"><label>Gateway<input id="gname" placeholder="hubpay, perfectpay…"></label><label>Moeda<input id="gcur" value="BRL"></label><label class="inline"><input type="checkbox" id="gcents">Valor chega em centavos</label><label>&nbsp;<button class="btn primary" id="gadd">Gerar link</button></label></div></div>
  <div class="card"><div class="row" style="margin-bottom:8px"><h2 style="margin:0">Vendas recebidas</h2><div class="push">${[['', 'Todas'], ['unattributed', 'Sem atribuição'], ['refunded', 'Estornos']].map(([k, l]) => `<button class="btn sm ${st.filter === k ? 'primary' : ''}" data-f="${k}">${l}</button>`).join('')}</div></div>
  ${sales.length ? `<table><thead><tr><th>Quando</th><th>Venda</th><th class="n">Valor</th><th>Situação</th><th>Campanha / conjunto / anúncio</th><th>TikTok</th></tr></thead><tbody>
  ${sales.map((s) => `<tr><td>${when(s.sold_at)}</td><td class="mono small">${esc(s.id)}</td><td class="n">${money(s.amount, s.currency)}</td>
    <td>${{ approved: '<span class="tag ok">aprovada</span>', refunded: '<span class="tag err">estornada</span>', canceled: '<span class="tag">cancelada</span>', pending: '<span class="tag warn">pendente</span>' }[s.status]}</td>
    <td class="mono small">${s.adgroup_id ? `${esc(s.campaign_id || '—')}<br>${esc(s.adgroup_id)}<br>${esc(s.ad_id || '—')}` : '<span class="warn-t">sem atribuição</span>'}</td><td>${s.event_sent ? '<span class="tag ok">enviada</span>' : ''}</td></tr>`).join('')}
  </tbody></table>` : '<div class="empty">Nenhuma venda.</div>'}</div>`;
  $$('[data-copy]').forEach((el) => (el.onclick = () => copy(el.dataset.copy)));
  $$('[data-f]').forEach((b) => (b.onclick = () => { st.filter = b.dataset.f; route(); }));
  $$('[data-del]').forEach((b) => (b.onclick = () => confirm('Remover o webhook? O link para de funcionar.') && run(b, async () => { await api('DELETE', `/api/gateways/${b.dataset.del}`); route(); })));
  $('#gadd').onclick = (e) => run(e.target, async () => { await api('POST', '/api/gateways', { name: $('#gname').value.trim(), currency: $('#gcur').value.trim(), cents: $('#gcents').checked }); route(); });
};

/* ======================= Regras ======================= */
ROUTES.regras = async () => {
  const d = await api('GET', '/api/rules');
  const s = d.settings;
  view().innerHTML = `<div class="head"><h1>Regras</h1><span class="sub">roda a cada minuto no worker</span></div>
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
    <td><span class="tag ${x.action === 'pause' ? 'err' : x.action === 'resume' ? 'ok' : ''}">${{ pause: 'pausar', resume: 'religar', skip: 'não julga' }[x.action]}</span> <span class="small muted">${esc(x.reason)}</span></td></tr>`).join('')}</tbody></table>` : '<div class="empty">Nenhum conjunto para pausar ou religar agora.</div>'}</div>
  <div class="card"><h2>Histórico</h2>${d.actions.length ? `<table><thead><tr><th>Quando</th><th>Conjunto</th><th>Ação</th><th class="n">Gasto</th><th class="n">Vendas</th><th class="n">ROI</th><th>Motivo</th><th>Resultado</th></tr></thead><tbody>
    ${d.actions.map((a) => `<tr><td>${when(a.at)}</td><td class="small">${esc(a.adgroup_name || '')}${a.account ? ` <span class="muted">· ${esc(a.account)}</span>` : ''}<div class="muted mono">${a.adgroup_id}</div></td><td>${a.action === 'pause' ? 'pausar' : 'religar'}${a.mode === 'notify' ? ' <span class="muted small">(aviso)</span>' : ''}</td><td class="n">${money(a.spend)}</td><td class="n">${a.sales}</td><td class="n">${num(a.roi, 2)}</td><td class="small">${esc(a.reason)}</td><td>${a.ok === true ? '<span class="tag ok">feito</span>' : a.ok === false ? `<span class="tag err" title="${esc(a.error)}">falhou</span>` : '<span class="muted">—</span>'}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">Nenhuma ação ainda.</div>'}</div>`;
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
  view().innerHTML = `<div class="head"><h1>Ajustes</h1></div>
  <div class="card"><h2>Situação</h2>
    ${chk(STATUS.tiktok, 'App do TikTok', 'TIKTOK_APP_ID e TIKTOK_APP_SECRET nas variáveis do servidor')}
    ${chk(STATUS.cdn, 'CDN de vídeos', 'CDN_PASSWORD para importar a lista de vídeos')}
    ${chk(STATUS.telegram, 'Bot do Telegram', 'TELEGRAM_BOT_TOKEN nas variáveis do servidor')}
    <div class="switch"><div><b>API em uso</b><div class="small muted mono">${esc(STATUS.apiBase)}</div></div>${STATUS.simulator ? '<span class="tag warn">simulador</span>' : '<span class="tag ok">TikTok</span>'}</div>
    <div class="switch"><div><b>Limite de chamadas</b><div class="small muted">TIKTOK_QPS: fique abaixo do aprovado (começa em 10)</div></div><span>${STATUS.qps}/s</span></div>
    <div class="switch"><div><b>Rota de retorno do app</b><div class="small muted mono">${esc(STATUS.callback)}</div></div><button class="btn sm" data-copy="${esc(STATUS.callback)}">Copiar</button></div></div>
  <div class="card"><h2>Telegram</h2><div class="form"><label>ID do grupo (chat_id)<input id="tgchat" value="${esc(s.telegram.chat_id || '')}" placeholder="-100…"></label>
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
  $('#tgsave').onclick = (e) => run(e.target, async () => { await api('PUT', '/api/settings', { telegram: { chat_id: $('#tgchat').value.trim(), enabled: $('#tgon').checked } }); toast('Salvo'); });
  $('#tgtest').onclick = (e) => run(e.target, async () => { const r = await api('POST', '/api/telegram/test'); toast(r.ok ? 'Mensagem enviada' : 'Não enviou: confira o token do bot e o chat_id'); });
  $('#evsave').onclick = (e) => run(e.target, async () => { await api('PUT', '/api/settings', { events: { enabled: $('#evon').checked, pixel_code: $('#evpx').value.trim(), token: $('#evtk').value.trim(), test_event_code: $('#evtest').value.trim() } }); toast('Salvo'); route(); });
};

start().catch((e) => { document.body.innerHTML = `<div class="card" style="margin:40px">Erro: ${esc(e.message)}</div>`; });
