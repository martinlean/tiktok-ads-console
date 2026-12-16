// Kardume: tela "campanhas" (tabela de gestão: níveis BC/Conta/Campanha/Conjunto, busca, filtros, seleção em massa,
// orçamento num popover e colunas de ROI e lucro). Usa o período e o filtro comuns de app-painel.js (PN).
const CP_COLS_KEY = 'kardume-campanhas-colunas';
const CP_EXTRA = [['cpa', 'CPA'], ['clicks', 'Cliques'], ['ctr', 'CTR'], ['impressions', 'Impressões']];
const CP_LEVELS = [['bc', 'BC'], ['account', 'Conta'], ['campaign', 'Campanha'], ['adgroup', 'Conjunto']];
const CP_WORD = { bc: ['BC', 'BCs'], account: ['conta', 'contas'], campaign: ['campanha', 'campanhas'], adgroup: ['conjunto', 'conjuntos'] };

ROUTES.campanhas = async (arg) => {
  pnInit();
  const st = ROUTES.campanhas.st ||= { level: 'campaign', q: '', status: 'all', sort: 'spend', dir: -1, show: 25, sel: new Set(), camp: null };
  if (arg === 'semvenda') { st.level = 'campaign'; st.status = 'nosale'; history.replaceState(null, '', '#campanhas'); }
  else if (arg === 'regra') { st.status = 'rule'; history.replaceState(null, '', '#campanhas'); }
  let cols = []; try { cols = JSON.parse(localStorage.getItem(CP_COLS_KEY) || '[]'); } catch {}
  const [conns, d] = await Promise.all([api('GET', '/api/connections').catch(() => ({ bcs: [], accounts: [] })),
    api('GET', `/api/overview?from=${PN.from}&to=${PN.to}&level=${st.level}${pnScopeQs()}`)]);
  const manage = st.level === 'campaign' || st.level === 'adgroup';
  const meta = d.rule?.min_roi || 2;
  const W = CP_WORD[st.level];
  const rows0 = d.rows.map((r) => ({ ...r, spend: Number(r.spend), revenue: Number(r.revenue), roi: r.spend > 0 ? r.revenue / r.spend : null, profit: r.revenue - r.spend,
    cpa: r.sales ? r.spend / r.sales : null, ctr: r.impressions > 0 ? (r.clicks / r.impressions) * 100 : null }));
  const isRule = (r) => r.active === false && (r.paused_by_rule || r.rule_paused > 0);
  const counts = { all: rows0.length, on: rows0.filter((r) => r.active === true).length, off: rows0.filter((r) => r.active === false).length,
    rule: rows0.filter((r) => r.paused_by_rule || r.rule_paused > 0).length, nosale: rows0.filter((r) => r.nosale_days > 0).length };
  const term = st.q.trim().toLowerCase();
  let rows = rows0.filter((r) => (!st.camp || r.campaign_id === st.camp.id)
    && (!term || [r.name, r.account, r.id].some((x) => String(x || '').toLowerCase().includes(term)))
    && (!manage || st.status === 'all' || (st.status === 'on' && r.active === true) || (st.status === 'off' && r.active === false)
      || (st.status === 'rule' && (r.paused_by_rule || r.rule_paused > 0)) || (st.status === 'nosale' && r.nosale_days > 0)));
  const key = st.sort;
  rows.sort((a, b) => { const x = a[key], y = b[key]; if (key === 'name') return st.dir * String(x || '').localeCompare(String(y || '')); return st.dir * ((x ?? -Infinity) - (y ?? -Infinity)); });
  const shown = rows.slice(0, st.show);
  for (const id of [...st.sel]) if (!rows0.some((r) => String(r.id) === id)) st.sel.delete(id);
  const showAcc = st.level !== 'account' && st.level !== 'bc' && !PN.acc;
  const extra = CP_EXTRA.filter(([k]) => cols.includes(k));
  const sortTh = (k, l, n = true, help = '') => `<th class="${n ? 'n' : ''}${st.sort === k ? ' on' : ''}" aria-sort="${st.sort === k ? (st.dir < 0 ? 'descending' : 'ascending') : 'none'}"><button type="button" class="cp-sort" data-sort="${k}">${l}${st.sort === k ? pnIc(st.dir < 0 ? 'down' : 'up') : pnIc('caret')}</button>${help ? tip(help) : ''}</th>`;
  const tot = rows.reduce((a, r) => { a.spend += r.spend; a.revenue += r.revenue; a.sales += r.sales; a.clicks += Number(r.clicks || 0); a.imp += Number(r.impressions || 0); if (r.budget && r.budget_mode !== 'BUDGET_MODE_TOTAL') a.budget += Number(r.budget); return a; }, { spend: 0, revenue: 0, sales: 0, clicks: 0, imp: 0, budget: 0 });
  const allSel = shown.length && shown.every((r) => st.sel.has(String(r.id)));
  const someSel = shown.some((r) => st.sel.has(String(r.id)));

  view().innerHTML = `<div class="head"><div class="eyebrow">${ic('painel')}Visão geral</div><h1>Campanhas</h1>
    <span class="sub">Gasto, vendas, ROI e lucro de cada ${W[0]}${manage ? ', com ligar, pausar e orçamento' : ''}${tip('Ligar, pausar e mudar orçamento valem na hora no TikTok. O gasto é lido a cada minuto; o status e o orçamento, a cada 5 minutos.')}<span class="pn-sep"></span>${pnLive(d.totals.last_read, 'gasto lido')}</span>
    <div class="push">${pnPeriodHtml()}</div></div>
  <div class="pn-bar">${pnScopeHtml(conns)}<span class="pn-bar-r"><button type="button" class="btn sm" id="cpCsv">${ic('download')}Exportar CSV</button></span></div>
  <div class="card cp-card">
    <div class="cp-top"><div class="cp-title"><h2>Por ${W[0]}</h2><span class="cp-count mono">${num(rows.length)}</span></div>
      <div class="cp-levels" role="tablist" aria-label="Nível">${CP_LEVELS.map(([k, l]) => `<button type="button" role="tab" aria-selected="${st.level === k}" class="${st.level === k ? 'on' : ''}" data-l="${k}">${l}</button>`).join('')}</div></div>
    <div class="cp-tools"><label class="cp-search">${ic('search')}<input id="cpQ" value="${esc(st.q)}" placeholder="Buscar ${W[0]}, conta ou ID" aria-label="Buscar"></label>
      ${manage ? `<div class="cp-chips" role="group" aria-label="Status">${[['all', 'Todas'], ['on', st.level === 'campaign' ? 'Ligadas' : 'Ligados'], ['off', st.level === 'campaign' ? 'Pausadas' : 'Pausados'], ['rule', 'Pela regra'], ...(counts.nosale ? [['nosale', 'Sem venda']] : [])].map(([k, l]) => `<button type="button" class="cp-chip${st.status === k ? ' on' : ''}${k === 'nosale' ? ' err' : ''}" data-st="${k}" aria-pressed="${st.status === k}">${l}<span class="mono">${counts[k]}</span></button>`).join('')}</div>` : ''}
      ${st.camp ? `<span class="chip">Campanha: ${esc(st.camp.name || '')}<button type="button" class="chip-x" id="cpCampX" aria-label="Tirar o filtro de campanha">${ic('x')}</button></span>` : ''}
      <div class="cp-colwrap"><button type="button" class="btn sm" id="cpCols" aria-haspopup="true" aria-expanded="false">${pnIc('columns')}Colunas</button>
        <div class="pn-pop cp-colpop" id="cpColPop" hidden>${CP_EXTRA.map(([k, l]) => `<label class="inline"><input type="checkbox" data-col="${k}" ${cols.includes(k) ? 'checked' : ''}>${l}</label>`).join('')}</div></div></div>
    ${manage ? `<div class="cp-bulk${st.sel.size ? ' on' : ''}" id="cpBulk">${st.sel.size ? cpBulkHtml(st, rows0, W) : `${ic('check')}<span>Marque ${W[1]} para pausar, ligar ou mudar o orçamento de várias de uma vez.</span>`}</div>` : ''}
    ${rows.length ? `<table class="cp-table${manage ? ' managed' : ''}"><thead><tr>
      ${manage ? `<th class="cp-ck"><label class="cp-box"><input type="checkbox" id="cpAll" ${allSel ? 'checked' : ''} aria-label="Selecionar todas as linhas visíveis"><i></i></label></th><th class="tg-h"><span class="sr">Ligado</span></th>` : ''}
      ${sortTh('name', 'Nome', false)}${manage ? `<th>Status</th><th>Orçamento${tip('Clique no valor para mudar. Vale na hora no TikTok. A barra mostra quanto do orçamento de hoje já foi gasto.')}</th>` : ''}${st.level === 'bc' ? '<th class="n">Contas</th>' : ''}
      ${sortTh('spend', 'Gasto')}${sortTh('sales', 'Vendas')}${sortTh('revenue', 'Receita')}${sortTh('roi', 'ROI', true, `Receita ÷ gasto. Verde a partir de ${num(meta, 2)}×, a meta da regra automática.`)}${sortTh('profit', 'Lucro')}
      ${extra.map(([k, l]) => sortTh(k, l)).join('')}</tr></thead>
      <tbody>${shown.map((r) => cpRow(r, st, { manage, showAcc, meta, extra })).join('')}</tbody>
      <tfoot><tr>${manage ? '<td></td><td></td>' : ''}<td><b>Total · ${num(rows.length)} ${rows.length === 1 ? W[0] : W[1]}</b></td>${manage ? `<td></td><td class="mono">${tot.budget ? `${money(tot.budget)}<small class="faint">/dia</small>` : ''}</td>` : ''}${st.level === 'bc' ? '<td></td>' : ''}
        <td class="n">${money(tot.spend)}</td><td class="n">${num(tot.sales)}</td><td class="n">${money(tot.revenue)}</td><td class="n"><span class="roi ${tot.spend ? (tot.revenue / tot.spend >= meta ? 'ok' : 'err') : ''}">${tot.spend ? `${num(tot.revenue / tot.spend, 2)}×` : '—'}</span></td>
        <td class="n ${tot.revenue - tot.spend >= 0 ? 'ok-t' : 'err-t'}">${money(tot.revenue - tot.spend)}</td>${extra.map(([k]) => `<td class="n">${k === 'cpa' ? (tot.sales ? money(tot.spend / tot.sales) : '—') : k === 'ctr' ? (tot.imp ? `${num((tot.clicks / tot.imp) * 100, 2)}%` : '—') : num(k === 'clicks' ? tot.clicks : tot.imp)}</td>`).join('')}</tr></tfoot></table>
      <div class="cp-cards">${shown.map((r) => cpCard(r, { manage, meta })).join('')}</div>
      <div class="cp-foot"><span class="small faint">Mostrando ${num(shown.length)} de ${num(rows.length)} · ordenado por ${{ name: 'nome', spend: 'gasto', sales: 'vendas', revenue: 'receita', roi: 'ROI', profit: 'lucro', cpa: 'CPA', clicks: 'cliques', ctr: 'CTR', impressions: 'impressões' }[st.sort]}</span>
        ${rows.length > shown.length ? `<button type="button" class="btn sm" id="cpMore">Mostrar mais ${Math.min(25, rows.length - shown.length)}</button>` : ''}</div>`
    : rows0.length ? emptyState('search', 'Nada com esse filtro', 'Troque a busca ou o filtro de status.', '<button type="button" class="btn sm" id="cpReset">Limpar filtros</button>')
    : emptyState('activity', STATUS.accounts ? 'Sem gasto nem vendas no período' : 'Suas campanhas aparecem aqui', 'Com gasto, vendas, ROI e lucro de cada uma, e o botão para pausar ou ligar.', `<a class="btn primary" href="#massa">${ic('upload')}Subir em massa</a>`)}
  </div>`;
  if ($('#cpAll')) $('#cpAll').indeterminate = !allSel && someSel;

  pnBindPeriod(route); pnBindScope(route);
  $$('[data-l]').forEach((b) => (b.onclick = () => { st.level = b.dataset.l; st.sel.clear(); st.show = 25; st.camp = null; if (!['campaign', 'adgroup'].includes(st.level)) st.status = 'all'; route(); }));
  $$('[data-st]').forEach((b) => (b.onclick = () => { st.status = b.dataset.st; st.show = 25; route(); }));
  $$('[data-sort]').forEach((b) => (b.onclick = () => { const k = b.dataset.sort; if (st.sort === k) st.dir = -st.dir; else { st.sort = k; st.dir = k === 'name' ? 1 : -1; } route(); }));
  let tq; $('#cpQ').oninput = (e) => { clearTimeout(tq); tq = setTimeout(async () => { st.q = e.target.value; st.show = 25; const pos = e.target.selectionStart; await route(); const i = $('#cpQ'); i.focus(); i.setSelectionRange(pos, pos); }, 250); };
  $('#cpMore') && ($('#cpMore').onclick = () => { st.show += 25; route(); });
  $('#cpReset') && ($('#cpReset').onclick = () => { st.q = ''; st.status = 'all'; st.camp = null; route(); });
  $('#cpCampX') && ($('#cpCampX').onclick = () => { st.camp = null; route(); });
  const cpop = $('#cpColPop');
  $('#cpCols').onclick = (e) => { cpop.hidden = !cpop.hidden; e.currentTarget.setAttribute('aria-expanded', String(!cpop.hidden)); };
  $$('[data-col]').forEach((c) => (c.onchange = () => { const v = $$('[data-col]').filter((x) => x.checked).map((x) => x.dataset.col); try { localStorage.setItem(CP_COLS_KEY, JSON.stringify(v)); } catch {} route(); }));
  $('#cpCsv').onclick = () => pnCsv(`${W[1]}-${PN.from}_${PN.to}.csv`, ['nome', 'conta', 'id', 'status', 'orçamento', 'gasto', 'vendas', 'receita', 'ROI', 'lucro', 'cliques', 'impressões'],
    rows.map((r) => [r.name || '', r.account || '', r.id || '', r.active === true ? 'ligada' : r.active === false ? 'pausada' : '', r.budget ?? '', r.spend, r.sales, r.revenue, r.roi != null ? Math.round(r.roi * 100) / 100 : '', Math.round(r.profit * 100) / 100, Number(r.clicks || 0), Number(r.impressions || 0)]));
  if (manage) cpBindManage(st, rows0, shown);
};

// Pausada pela regra: a campanha (ou conjunto) não gasta agora, mesmo com a campanha ligada
function cpHeld(r) { return !!(r.paused_by_rule && r.active === false || (r.rule_paused && r.rule_paused === r.groups)); }
function cpTgl(r, id) {
  const held = cpHeld(r), lbl = held ? 'Pausado pela regra' : r.active ? 'Pausar' : 'Ligar';
  return `<label class="tgl${held ? ' held' : ''}" title="${lbl}"><input type="checkbox" data-tg="${esc(id)}" data-adv="${esc(r.advertiser_id)}" data-name="${esc(r.name || id)}" ${r.active ? 'checked' : ''} aria-label="${held ? `${esc(r.name || id)}: pausado pela regra, ${r.active ? 'clique para pausar a campanha' : 'clique para ligar'}` : `${lbl} ${esc(r.name || id)}`}"><i>${held ? pnIc('zap') : ''}</i></label>`;
}
function cpStatus(r) {
  const word = ROUTES.campanhas.st?.level === 'adgroup' ? 'o' : 'a';
  if (cpHeld(r)) return `<span class="cp-held">${pill('warn', 'Pela regra')}${tip(ROUTES.campanhas.st?.level === 'adgroup' ? 'O conjunto foi pausado pela regra e não está gastando. Ela religa sozinha quando voltar a vender.' : 'A campanha está ligada, mas a regra pausou os conjuntos, então não está gastando agora. Ela religa quando voltar a vender.')}</span>`;
  if (r.active === true && r.nosale_days > 0) return pill('err', `Sem venda · ${r.nosale_days} dia${r.nosale_days > 1 ? 's' : ''}`);
  if (r.active === true) return pill('ok', `Ligad${word}`);
  if (r.active === false) return pill('off', `Pausad${word}`);
  return '';
}
function cpRuleBadge(r, level) {
  if (!(r.paused_by_rule || r.rule_paused > 0)) return '';
  const at = r.rule_at ? new Date(r.rule_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
  const txt = level === 'campaign' && r.groups > 1 ? `regra pausou ${r.rule_paused} de ${r.groups} conjuntos${at ? ` · ${at}` : ''}` : `regra pausou${at ? ` às ${at}` : ''}`;
  return `<span class="cp-rule">${pnIc('zap')}${txt}</span>`;
}
function cpBudget(r, level) {
  if (!r.advertiser_id) return '';
  if (level === 'adgroup' && r.budget_on === 'campaign') return '<span class="cp-bud-na">na campanha</span>';
  if (level === 'campaign' && r.budget_on === 'adgroup') return `<button type="button" class="cp-bud-dash" data-ingroups="${esc(r.id)}">nos conjuntos</button>`;
  const total = r.budget_mode === 'BUDGET_MODE_TOTAL';
  const pace = !total && r.budget > 0 ? Math.min(1, (r.spend_today || 0) / r.budget) : null;
  return `<button type="button" class="cp-bud" data-bud="${esc(r.id)}" aria-label="Mudar orçamento de ${esc(r.name || r.id)}">${r.budget ? `<span class="mono">${money(r.budget, r.currency)}</span><small>${total ? 'total' : '/dia'}</small>` : '<span class="faint">definir</span>'}${ic('pencil')}</button>
    ${pace !== null ? `<span class="cp-pace${pace >= 0.85 ? ' hi' : ''}" title="Gasto hoje ${money(r.spend_today || 0, r.currency)} de ${money(r.budget, r.currency)}"><i style="width:${(pace * 100).toFixed(0)}%"></i></span>` : ''}`;
}
function cpRow(r, st, { manage, showAcc, meta, extra }) {
  const id = String(r.id), sel = st.sel.has(id);
  const canTg = r.advertiser_id && r.active !== null && r.active !== undefined;
  return `<tr class="${manage && r.active === false ? 'off' : ''}${sel ? ' sel' : ''}">
    ${manage ? `<td class="cp-ck"><label class="cp-box"><input type="checkbox" data-sel="${esc(id)}" ${sel ? 'checked' : ''} aria-label="Selecionar ${esc(r.name || id)}"><i></i></label></td>
      <td class="tg-c">${canTg ? `${cpTgl(r, id)}` : ''}</td>` : ''}
    <td class="cp-name" title="ID ${esc(id)}"><b>${esc(r.name || (st.level === 'bc' ? 'BC' : 'Sem nome'))}</b>${showAcc && r.account || cpRuleBadge(r, st.level) ? `<small>${showAcc && r.account ? `<span>${esc(r.account)}</span>` : ''}${cpRuleBadge(r, st.level)}</small>` : ''}</td>
    ${manage ? `<td>${cpStatus(r)}</td><td class="cp-budc">${cpBudget(r, st.level)}</td>` : ''}${st.level === 'bc' ? `<td class="n">${num(r.accounts)}</td>` : ''}
    <td class="n dim">${money(r.spend, r.currency)}</td><td class="n dim">${num(r.sales)}${r.refunds ? ` <small class="faint" title="${num(r.refunds)} venda${r.refunds > 1 ? 's' : ''} reembolsada${r.refunds > 1 ? 's' : ''} no período, fora da receita">· ${num(r.refunds)} reemb.</small>` : ''}</td><td class="n dim">${money(r.revenue)}</td>
    <td class="n"><span class="roi ${r.roi === null ? '' : r.roi >= meta ? 'ok' : 'err'}">${r.roi === null ? '—' : `${num(r.roi, 2)}×`}</span></td>
    <td class="n dim ${r.profit >= 0 ? 'ok-t' : 'err-t'}">${r.profit < 0 ? '−' : ''}${money(Math.abs(r.profit))}</td>
    ${extra.map(([k]) => `<td class="n dim">${k === 'cpa' ? (r.cpa != null ? money(r.cpa) : '—') : k === 'ctr' ? (r.ctr != null ? `${num(r.ctr, 2)}%` : '—') : num(r[k])}</td>`).join('')}</tr>`;
}
// Celular: cartões com chave, gasto, ROI e orçamento
function cpCard(r, { manage, meta }) {
  const id = String(r.id), canTg = manage && r.advertiser_id && r.active !== null && r.active !== undefined;
  return `<div class="cp-mcard${r.active === false ? ' off' : ''}"><div class="cp-mtop">${canTg ? `${cpTgl(r, id)}` : ''}
    <div><b>${esc(r.name || 'Sem nome')}</b><small>${esc(r.account || '')}</small></div>${manage ? `<span class="push">${cpStatus(r)}</span>` : ''}</div>
    <div class="cp-mrow"><span>Gasto <b class="mono">${money(r.spend, r.currency)}</b></span><span>ROI <b class="mono ${r.roi == null ? '' : r.roi >= meta ? 'ok-t' : 'err-t'}">${r.roi == null ? '—' : `${num(r.roi, 2)}×`}</b></span>${manage ? `<span class="push">${cpBudget(r, ROUTES.campanhas.st.level)}</span>` : `<span class="push">Lucro <b class="mono ${r.profit >= 0 ? 'ok-t' : 'err-t'}">${money(r.profit)}</b></span>`}</div></div>`;
}
function cpBulkHtml(st, rows, W) {
  const sel = rows.filter((r) => st.sel.has(String(r.id)));
  const spent = sel.reduce((a, r) => a + r.spend, 0);
  return `<span class="cp-bulk-l"><span class="cp-bulk-n mono">${sel.length}</span><b>${sel.length === 1 ? `1 ${W[0]} selecionad${W[0] === 'campanha' || W[0] === 'conta' ? 'a' : 'o'}` : `${sel.length} ${W[1]} selecionad${W[0] === 'campanha' || W[0] === 'conta' ? 'a' : 'o'}s`}</b><span class="faint">${money(spent)} gastos</span></span>
    <span class="cp-bulk-r"><button type="button" class="btn sm danger" id="cpBPause">${ic('pause')}Pausar</button><button type="button" class="btn sm" id="cpBOn">${ic('play')}Ligar</button>
    <button type="button" class="btn sm" id="cpBBud">${ic('pencil')}Ajustar orçamento</button><button type="button" class="btn sm ghost" id="cpBClear">${ic('x')}Limpar</button></span>`;
}

function cpBindManage(st, rows, shown) {
  const level = st.level, nome = level === 'campaign' ? 'campanha' : 'conjunto', a = level === 'campaign' ? 'a' : 'o';
  const byId = (id) => rows.find((x) => String(x.id) === String(id));
  // seleção
  $$('[data-sel]').forEach((c) => (c.onchange = () => { c.checked ? st.sel.add(c.dataset.sel) : st.sel.delete(c.dataset.sel); route(); }));
  $('#cpAll') && ($('#cpAll').onchange = (e) => { shown.forEach((r) => (e.target.checked ? st.sel.add(String(r.id)) : st.sel.delete(String(r.id)))); route(); });
  // ligar/pausar uma linha: ligar pede confirmação (volta a gastar); pausar tem "Desfazer"
  $$('[data-tg]').forEach((el) => (el.onchange = async () => {
    const on = el.checked, name = el.dataset.name, r = byId(el.dataset.tg);
    if (on && !(await confirmBox(`Ligar ${level === 'campaign' ? 'a campanha' : 'o conjunto'}?`, `<b>${esc(name)}</b> volta a entregar e a gastar no TikTok agora.`, 'Ligar'))) { el.checked = false; return; }
    el.disabled = true;
    try {
      await api('POST', '/api/status-update', { advertiser_id: el.dataset.adv, level, ids: [el.dataset.tg], status: on ? 'ENABLE' : 'DISABLE' });
      if (r) r.active = on;
      const msg = `${nome[0].toUpperCase() + nome.slice(1)} ${on ? 'ligad' : 'pausad'}${a}`;
      if (on) toast(msg);
      else toastUndo(msg, async () => { await api('POST', '/api/status-update', { advertiser_id: el.dataset.adv, level, ids: [el.dataset.tg], status: 'ENABLE' }); toast(`${nome[0].toUpperCase() + nome.slice(1)} religad${a}`); route(); });
      route();
    } catch (e) { el.checked = !on; el.disabled = false; toast(`Erro: ${e.message}`, 6000); }
  }));
  // orçamento numa linha: popover preso à célula
  $$('[data-bud]').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); const r = byId(b.dataset.bud); if (r) cpBudgetPop(b, r, level); }));
  $$('[data-ingroups]').forEach((b) => (b.onclick = () => { const r = byId(b.dataset.ingroups); st.level = 'adgroup'; st.camp = { id: r.id, name: r.name }; st.status = 'all'; st.sel.clear(); route(); }));
  // ações em massa
  const picked = () => rows.filter((r) => st.sel.has(String(r.id)));
  $('#cpBClear') && ($('#cpBClear').onclick = () => { st.sel.clear(); route(); });
  $('#cpBPause') && ($('#cpBPause').onclick = async (e) => {
    const list = picked().filter((r) => r.active !== false);
    if (!list.length) return toast(`Erro: as ${nome}s selecionad${a}s já estão pausad${a}s`);
    if (!(await confirmBox(`Pausar ${list.length} ${nome}${list.length > 1 ? 's' : ''}?`, `Param de entregar e de gastar no TikTok agora. Hoje ${list.length > 1 ? 'elas gastaram' : 'gastou'} ${money(list.reduce((x, r) => x + (r.spend_today || 0), 0))}.`, 'Pausar', true))) return;
    await run(e.currentTarget, async () => { const res = await pnSetStatus(level, list, false); cpReport(res, nome, a, 'pausad'); st.sel.clear(); route(); });
  });
  $('#cpBOn') && ($('#cpBOn').onclick = async (e) => {
    const list = picked().filter((r) => r.active !== true);
    if (!list.length) return toast(`Erro: as ${nome}s selecionad${a}s já estão ligad${a}s`);
    const bud = list.reduce((x, r) => x + (r.budget && r.budget_mode !== 'BUDGET_MODE_TOTAL' ? Number(r.budget) : 0), 0);
    if (!(await confirmBox(`Ligar ${list.length} ${nome}${list.length > 1 ? 's' : ''}?`, `Voltam a entregar e a <b>gastar dinheiro</b> no TikTok agora.${bud ? ` Orçamento somado: ${money(bud)} por dia.` : ''}`, `Ligar ${list.length}`))) return;
    await run(e.currentTarget, async () => { const res = await pnSetStatus(level, list, true); cpReport(res, nome, a, 'ligad'); st.sel.clear(); route(); });
  });
  $('#cpBBud') && ($('#cpBBud').onclick = () => cpBulkBudget(picked(), level, st));
}
function cpReport(res, nome, a, verb) {
  if (res.ok) toast(`${res.ok} ${nome}${res.ok > 1 ? 's' : ''} ${verb}${a}${res.ok > 1 ? 's' : ''}`);
  if (res.errs.length) toast(`Erro: ${res.errs[0]}`, 6000);
}

// Popover de orçamento: atalhos −20%…+50%, aviso acima de 30%, "subir só 30%"
function cpBudgetPop(anchor, r, level) {
  $('#cpPop')?.remove();
  const old = Number(r.budget) || 0, cur = r.currency || 'BRL', total = r.budget_mode === 'BUDGET_MODE_TOTAL';
  const pop = document.createElement('div'); pop.id = 'cpPop'; pop.className = 'cp-pop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Orçamento');
  pop.innerHTML = `<div class="cp-pop-h"><div><b>Orçamento ${total ? 'total' : 'por dia'}</b><small>${esc(r.name || r.id)}${r.account ? ` · ${esc(r.account)}` : ''}</small></div><button type="button" class="btn icon ghost sm" data-x aria-label="Fechar">${ic('x')}</button></div>
    <div class="cp-pop-in"><button type="button" class="btn icon" data-step="-1" aria-label="Diminuir">${pnIc('minus')}</button>
      <label class="cp-pop-v"><span class="faint">${cur === 'BRL' ? 'R$' : esc(cur)}</span><input id="cpBudV" inputmode="decimal" value="${old ? num(old, 2) : ''}" aria-label="Novo orçamento">${old ? `<small>antes ${money(old, cur)}</small>` : ''}</label>
      <button type="button" class="btn icon" data-step="1" aria-label="Aumentar">${ic('plus')}</button></div>
    ${old ? `<div class="cp-pop-sc">${[-20, 10, 20, 30, 50].map((p) => `<button type="button" data-pct="${p}">${p > 0 ? '+' : '−'}${Math.abs(p)}%</button>`).join('')}</div>` : ''}
    <div class="cp-pop-warn" id="cpWarn" hidden></div>
    <div class="cp-pop-act"><button type="button" class="btn" id="cpSafe" hidden></button><button type="button" class="btn primary" id="cpOk">Confirmar</button></div>
    <div class="cp-pop-f">Vale na hora no TikTok${r.spend_today != null ? ` · gasto hoje ${money(r.spend_today, cur)}` : ''}</div>`;
  document.body.append(pop);
  const place = () => { const b = anchor.getBoundingClientRect(), w = pop.offsetWidth; if (innerWidth <= 720) { pop.style.left = ''; pop.style.top = ''; return; } pop.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, b.left + b.width / 2 - w / 2))}px`; const below = b.bottom + 8 + pop.offsetHeight < innerHeight; pop.style.top = `${below ? b.bottom + 8 : Math.max(8, b.top - pop.offsetHeight - 8)}px`; };
  const inp = pop.querySelector('#cpBudV');
  const val = () => Number(String(inp.value).replace(/\./g, '').replace(',', '.'));
  const set = (v) => { inp.value = num(Math.max(0, Math.round(v * 100) / 100), 2); paint(); };
  const paint = () => {
    const v = val(), up = old ? (v - old) / old : 0, w = pop.querySelector('#cpWarn'), safe = pop.querySelector('#cpSafe');
    pop.querySelectorAll('[data-pct]').forEach((b) => b.classList.toggle('on', old && Math.abs(v - old * (1 + Number(b.dataset.pct) / 100)) < 0.01));
    w.hidden = !(up > 0.3);
    if (up > 0.3) w.innerHTML = `${ic('alert')}<span><b>Aumento de ${num(up * 100, 0)}% de uma vez.</b> Acima de 30% o TikTok pode reaprender a entrega. Subir aos poucos costuma manter o ROI.</span>`;
    safe.hidden = !(up > 0.3); safe.textContent = `Subir só 30% · ${money(old * 1.3, cur)}`;
    pop.querySelector('#cpOk').textContent = v > 0 ? `Confirmar ${money(v, cur)}` : 'Confirmar';
  };
  const close = () => { pop.remove(); document.removeEventListener('pointerdown', outside, true); anchor.focus(); };
  const outside = (e) => { if (!pop.contains(e.target) && e.target !== anchor) close(); };
  const save = (v, btn) => run(btn, async () => {
    if (!(v > 0)) throw new Error('informe um valor maior que zero');
    await api('POST', '/api/budget-update', { advertiser_id: r.advertiser_id, level, id: r.id, budget: Math.round(v * 100) / 100 });
    close(); toast('Orçamento atualizado no TikTok'); route();
  });
  pop.querySelectorAll('[data-pct]').forEach((b) => (b.onclick = () => set(old * (1 + Number(b.dataset.pct) / 100))));
  pop.querySelectorAll('[data-step]').forEach((b) => (b.onclick = () => set((val() || 0) + Number(b.dataset.step) * Math.max(1, Math.round((old || val() || 10) * 0.05)))));
  pop.querySelector('[data-x]').onclick = close;
  pop.querySelector('#cpOk').onclick = (e) => save(val(), e.currentTarget);
  pop.querySelector('#cpSafe').onclick = (e) => save(old * 1.3, e.currentTarget);
  inp.oninput = paint;
  pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); if (e.key === 'Enter' && e.target === inp) save(val(), pop.querySelector('#cpOk')); });
  paint(); place(); inp.focus(); inp.select();
  setTimeout(() => document.addEventListener('pointerdown', outside, true));
}

// Orçamento em massa: mesmo percentual para todas as selecionadas que têm orçamento próprio
function cpBulkBudget(list, level, st) {
  const ok = list.filter((r) => r.advertiser_id && r.budget > 0 && !(level === 'campaign' && r.budget_on === 'adgroup') && !(level === 'adgroup' && r.budget_on === 'campaign'));
  const skip = list.length - ok.length;
  if (!ok.length) return toast('Erro: nenhuma das selecionadas tem orçamento próprio para mudar');
  modal(`Ajustar orçamento de ${ok.length}`, `<p class="muted small" style="margin:0 0 12px">Mesmo percentual para cada uma. ${skip ? `${skip} sem orçamento próprio fica${skip > 1 ? 'm' : ''} de fora.` : ''}</p>
    <div class="cp-pop-sc cp-bulk-sc">${[-20, -10, 10, 20, 30, 50].map((p) => `<button type="button" data-pct="${p}" class="${p === 20 ? 'on' : ''}">${p > 0 ? '+' : '−'}${Math.abs(p)}%</button>`).join('')}</div>
    <div class="cp-pop-warn" id="cpBW" hidden></div><ul class="cp-bulk-list" id="cpBL"></ul>`,
  `<button class="btn primary" id="cpBGo">Aplicar</button>`, (dlg) => {
    let pct = 20;
    const paint = () => {
      dlg.querySelectorAll('[data-pct]').forEach((b) => b.classList.toggle('on', Number(b.dataset.pct) === pct));
      const w = dlg.querySelector('#cpBW'); w.hidden = pct <= 30;
      w.innerHTML = `${ic('alert')}<span><b>Aumento de ${pct}% de uma vez.</b> Acima de 30% o TikTok pode reaprender a entrega.</span>`;
      dlg.querySelector('#cpBL').innerHTML = ok.slice(0, 8).map((r) => `<li><span>${esc(r.name || r.id)}</span><span class="mono">${money(r.budget, r.currency)} → <b>${money(r.budget * (1 + pct / 100), r.currency)}</b></span></li>`).join('') + (ok.length > 8 ? `<li class="faint">e mais ${ok.length - 8}</li>` : '');
      const add = ok.reduce((x, r) => x + r.budget * (pct / 100), 0);
      dlg.querySelector('#cpBGo').textContent = `Aplicar ${pct > 0 ? '+' : '−'}${Math.abs(pct)}%${add > 0 ? ` · +${money(add)}/dia` : ''}`;
    };
    dlg.querySelectorAll('[data-pct]').forEach((b) => (b.onclick = () => { pct = Number(b.dataset.pct); paint(); }));
    dlg.querySelector('#cpBGo').onclick = (e) => run(e.currentTarget, async () => {
      let done = 0; const errs = [];
      for (const r of ok) {
        try { await api('POST', '/api/budget-update', { advertiser_id: r.advertiser_id, level, id: r.id, budget: Math.round(r.budget * (1 + pct / 100) * 100) / 100 }); done++; } catch (err) { errs.push(`${r.name || r.id}: ${err.message}`); }
      }
      dlg.close();
      if (done) toast(`Orçamento atualizado em ${done}`);
      if (errs.length) toast(`Erro: ${errs[0]}${errs.length > 1 ? ` (e mais ${errs.length - 1})` : ''}`, 7000);
      st.sel.clear(); route();
    });
    paint();
  });
}
