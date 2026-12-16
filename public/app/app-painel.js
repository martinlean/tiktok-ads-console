// Kardume: tela "painel". Carregado depois de app.js (núcleo) e antes de app-boot.js; tudo no mesmo escopo global.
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
