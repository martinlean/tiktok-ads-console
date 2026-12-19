// Kardume: tela "painel" (indicadores, gráfico, faixa Atenção, atividade e regra) e peças comuns de período e filtro
// usadas também por Campanhas e Vendas. Carregado depois de app.js/app-ui.js e antes das outras telas; escopo global único.

/* ---------- Ícones que faltam no conjunto do núcleo (Lucide, ISC) ---------- */
const PN_ICONS = {
  minus: '<path d="M5 12h14"/>',
  zap: '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
  send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
  columns: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18M15 3v18"/>',
  down: '<path d="M12 5v14M19 12l-7 7-7-7"/>',
  up: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  dots: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  eyeoff: '<path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.53 13.53 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><path d="M2 2l20 20"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/>',
  tiktok: '<path d="M9 12a4 4 0 1 0 4 4V4a5 5 0 0 0 5 5"/>',
  caret: '<path d="m6 9 6 6 6-6"/>',
  history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
  sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  lightning: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>',
};
const pnIc = (n, cls = '') => (PN_ICONS[n] ? `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${PN_ICONS[n]}</svg>` : ic(n, cls));

/* ---------- Período e filtro (um só para Painel, Campanhas e Vendas) ---------- */
const PN = { from: null, to: null, bc: '', acc: '', cmp: true, plat: 'all' };
const pnInit = () => { if (!PN.from) { PN.to = today(); PN.from = PN.to; } return PN; };
const PN_MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
function pnRange(from, to, year = true) {
  const [fy, fm, fd] = from.split('-'), [ty, tm, td] = to.split('-'), y = year ? ` ${ty}` : '';
  if (from === to) return `${fd} ${PN_MES[tm - 1]}${y}`;
  if (fy === ty && fm === tm) return `${fd} – ${td} ${PN_MES[tm - 1]}${y}`;
  return `${fd} ${PN_MES[fm - 1]}${fy !== ty ? ` ${fy}` : ''} – ${td} ${PN_MES[tm - 1]}${y}`;
}
const pnDays = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5) + 1;
function pnPreset() {
  const t = today();
  if (PN.from === t && PN.to === t) return 'd0';
  const y = daysBefore(t, 1);
  if (PN.from === y && PN.to === y) return 'd1';
  if (PN.to === t && PN.from === daysBefore(t, 6)) return 'd6';
  if (PN.to === t && PN.from === daysBefore(t, 29)) return 'd29';
  return 'custom';
}
// Período: segmentado + pílula de datas (com a comparação embaixo)
function pnPeriodHtml({ compare = false } = {}) {
  pnInit();
  const n = pnDays(PN.from, PN.to), pf = daysBefore(PN.from, n), pt = daysBefore(PN.from, 1);
  return `<div class="pn-period">${seg('pnPer', [['d0', 'Hoje'], ['d1', 'Ontem'], ['d6', '7 dias'], ['d29', '30 dias'], ['custom', 'Personalizado']], pnPreset())}
    <div class="pn-datewrap"><button type="button" class="pn-date" id="pnDate" aria-haspopup="dialog" aria-expanded="false">${ic('calendar')}<span><b>${pnRange(PN.from, PN.to)}</b>${compare && PN.cmp ? `<small>vs. ${pnRange(pf, pt, false)}</small>` : ''}</span>${pnIc('caret')}</button>
    <div class="pn-pop pn-datepop" id="pnDatePop" hidden><div class="pn-dates">${field('De', `<input type="date" id="pnFrom" value="${PN.from}" max="${today()}">`)}${field('Até', `<input type="date" id="pnTo" value="${PN.to}" max="${today()}">`)}</div>
      <div class="pn-pop-foot"><button type="button" class="btn sm ghost" id="pnDateX">Cancelar</button><button type="button" class="btn sm primary" id="pnDateOk">Aplicar</button></div></div></div></div>`;
}
function pnBindPeriod(onChange) {
  const pop = $('#pnDatePop'), btn = $('#pnDate');
  const open = (v) => { pop.hidden = !v; btn.setAttribute('aria-expanded', String(v)); if (v) $('#pnFrom').focus(); };
  btn.onclick = () => open(pop.hidden);
  $('#pnDateX').onclick = () => open(false);
  $('#pnDateOk').onclick = () => {
    let f = $('#pnFrom').value, t = $('#pnTo').value;
    if (!f || !t) return toast('Erro: escolha as duas datas');
    if (f > t) [f, t] = [t, f];
    PN.from = f; PN.to = t; open(false); onChange();
  };
  pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') { open(false); btn.focus(); } });
  $('#pnPer').addEventListener('change', (e) => {
    const v = segValue(e.currentTarget);
    if (v === 'custom') return open(true);
    const t = today();
    if (v === 'd1') { PN.from = PN.to = daysBefore(t, 1); } else { PN.to = t; PN.from = daysBefore(t, Number(v.slice(1))); }
    onChange();
  });
}
// Filtro de BC e conta em pílulas (com contagem). Some só quando não há conta.
function pnScopeHtml(conns) {
  const metaAccs = conns.meta_accounts || [];
  // plataforma: Todas (as duas somadas), TikTok ou Meta; o filtro de BC e conta mostra só as da plataforma escolhida
  const accs = PN.plat === 'meta' ? metaAccs : PN.plat === 'tiktok' ? (conns.accounts || []) : [...(conns.accounts || []), ...metaAccs];
  const platPill = metaAccs.length ? `<span class="pn-plat">${seg('pnPlat', [['all', 'Todas'], ['tiktok', 'TikTok'], ['meta', 'Meta']], PN.plat)}</span>` : '';
  if (!accs.length) return platPill;
  const bcs = [...(conns.bcs || []), ...(conns.meta_bcs || [])].filter((b) => !b.removed && accs.some((a) => a.bc_id === b.bc_id));
  const manual = accs.some((a) => !a.bc_id);
  const inBc = accs.filter((a) => !PN.bc || (PN.bc === 'manual' ? !a.bc_id : a.bc_id === PN.bc));
  const nBc = bcs.length + (manual ? 1 : 0);
  return `${platPill}<label class="pn-pill${PN.bc ? ' on' : ''}">${ic('shield')}<span>${PN.plat === 'meta' ? 'Portfólio' : 'BC'}</span><select id="pnBc" aria-label="Business Center"><option value="">Todos (${nBc})</option>${bcs.map((b) => `<option value="${esc(b.bc_id)}" ${PN.bc === b.bc_id ? 'selected' : ''}>${esc(b.name || b.bc_id)}</option>`).join('')}${manual ? `<option value="manual" ${PN.bc === 'manual' ? 'selected' : ''}>Contas sem BC</option>` : ''}</select>${pnIc('caret')}</label>
    <label class="pn-pill${PN.acc ? ' on' : ''}">${ic('wallet')}<span>Conta</span><select id="pnAcc" aria-label="Conta de anúncio"><option value="">Todas (${inBc.length})</option>${inBc.map((a) => `<option value="${esc(a.advertiser_id)}" ${PN.acc === a.advertiser_id ? 'selected' : ''}>${esc(a.name || a.advertiser_id)}</option>`).join('')}</select>${pnIc('caret')}</label>
    ${PN.bc || PN.acc ? `<button type="button" class="btn sm ghost" id="pnClear">${ic('x')}Limpar</button>${tip('Com BC ou conta escolhidos, as vendas sem atribuição ficam de fora: elas não pertencem a nenhuma conta.')}` : ''}`;
}
function pnBindScope(onChange) {
  $('#pnPlat') && $('#pnPlat').addEventListener('change', () => { PN.plat = segValue($('#pnPlat')); PN.bc = ''; PN.acc = ''; onChange(); });
  $('#pnBc') && ($('#pnBc').onchange = (e) => { PN.bc = e.target.value; PN.acc = ''; onChange(); });
  $('#pnAcc') && ($('#pnAcc').onchange = (e) => { PN.acc = e.target.value; onChange(); });
  $('#pnClear') && ($('#pnClear').onclick = () => { PN.bc = ''; PN.acc = ''; onChange(); });
}
const pnScopeQs = () => `${PN.plat && PN.plat !== 'all' ? `&plat=${PN.plat}` : ''}${PN.bc ? `&bc=${encodeURIComponent(PN.bc)}` : ''}${PN.acc ? `&acc=${encodeURIComponent(PN.acc)}` : ''}`;

// Planilha CSV (separador ;, para abrir no Excel em português)
function pnCsv(filename, head, rows) {
  const cell = (v) => { const s = v === null || v === undefined ? '' : typeof v === 'number' ? String(v).replace('.', ',') : String(v); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const text = '﻿' + [head, ...rows].map((r) => r.map(cell).join(';')).join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
// Variação contra o período anterior
function pnDelta(cur, prev, kind = 'up') {
  cur = Number(cur || 0); prev = Number(prev || 0);
  if (!prev) return '';
  const d = (cur - prev) / Math.abs(prev), cls = kind === 'neutral' ? 'neu' : d >= 0 ? 'good' : 'bad';
  return `<span class="pn-delta ${cls}">${pnIc(d >= 0 ? 'up' : 'down')}${d >= 0 ? '+' : '−'}${num(Math.abs(d) * 100, 1)}%</span>`;
}
const pnHello = () => { const h = Number(new Date().toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'America/Sao_Paulo' })); return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'; };
const pnLive = (at, word) => `<span class="pn-live${at ? '' : ' off'}"><i></i>${at ? `${word} ${ago(at)}` : `${word.replace(/ .*/, '')} ainda não lido`}</span>`;

/* ---------- Pausar em massa (Painel e Campanhas) ---------- */
// Agrupa por conta: /api/status-update recebe uma conta por vez
async function pnSetStatus(level, items, on) {
  const by = new Map();
  for (const r of items) { if (!r.advertiser_id) continue; if (!by.has(r.advertiser_id)) by.set(r.advertiser_id, []); by.get(r.advertiser_id).push(String(r.id)); }
  let ok = 0; const errs = [];
  for (const [adv, ids] of by) {
    try { await api('POST', '/api/status-update', { advertiser_id: adv, level, ids, status: on ? 'ENABLE' : 'DISABLE' }); ok += ids.length; } catch (e) { errs.push(e.message); }
  }
  return { ok, errs };
}

/* ======================= Painel ======================= */
ROUTES.painel = async () => {
  pnInit();
  const [conns, d, events, cats, tpls, batches] = await Promise.all([api('GET', '/api/connections').catch(() => ({ bcs: [], accounts: [] })),
    api('GET', `/api/overview?from=${PN.from}&to=${PN.to}&level=campaign${pnScopeQs()}`),
    api('GET', '/api/events').catch(() => []), api('GET', '/api/catalogs').catch(() => ({ catalogs: [] })), api('GET', '/api/templates').catch(() => []), api('GET', '/api/batches').catch(() => [])]);
  const t = d.totals, p = d.prev || {}, rule = d.rule || {};
  const roi = t.spend > 0 ? t.revenue / t.spend : null, profit = t.revenue - t.spend;
  const proi = p.spend > 0 ? p.revenue / p.spend : 0, pprofit = (p.revenue || 0) - (p.spend || 0);
  const n = pnDays(PN.from, PN.to);
  const inPer = d.series.filter((s) => s.day >= PN.from && s.day <= PN.to);
  const ser = inPer.length >= 2 ? inPer : d.series;
  const fresh = !STATUS.accounts;
  const steps = [
    [STATUS.connections > 0, 'Conectar o TikTok', 'autorize os Business Centers', '#conexoes'],
    [STATUS.accounts > 0, 'Escolher as contas de anúncio', `${num(STATUS.accounts || 0)} conta${STATUS.accounts === 1 ? '' : 's'} conectada${STATUS.accounts === 1 ? '' : 's'}`, '#conexoes'],
    [cats.catalogs.length > 0, 'Montar um catálogo', `${cats.catalogs.length} catálogo${cats.catalogs.length === 1 ? '' : 's'}`, '#catalogos'],
    [tpls.length > 0, 'Salvar um modelo de campanha', 'orçamento, público, textos e link', '#modelos/novo'],
    [batches.length > 0, 'Subir o primeiro lote', 'tudo nasce pausado', '#massa'],
  ];
  const done = steps.filter((x) => x[0]).length, left = steps.length - done;
  const cmp = PN.cmp;
  const sub = (txt) => `<div class="h">${txt}</div>`;
  const kpi = ({ icon, label, value, cls = '', help, delta = '', hint = '', hero = false, sp = '' }) => `<div class="kpi${hero ? ' hero' : ''}${fresh ? ' pn-zero' : ''}"><div class="l">${ic(icon)}${label}${tip(help)}</div><div class="v ${cls}">${value}</div>
    ${delta || hint ? `<div class="pn-kh">${cmp ? delta : ''}${hint ? `<span>${hint}</span>` : ''}</div>` : ''}${sp}</div>`;
  const cpa = t.sales ? t.spend / t.sales : null, ticket = t.sales ? t.revenue / t.sales : null;
  const vsTxt = `vs. ${pnRange(p.from || PN.from, p.to || PN.to, false)}`;

  view().innerHTML = `<div class="head pn-head"><div class="eyebrow">${ic('sparkles')}${pnHello()}${ME?.user?.name ? `, ${esc(ME.user.name.split(' ')[0])}` : ''}</div><h1>Painel</h1>
    <span class="sub">Gasto ${PN.plat === 'meta' ? 'da Meta' : PN.plat === 'tiktok' ? 'do TikTok' : 'dos anúncios'} e vendas do gateway, lado a lado${tip('O gasto vem do TikTok (lido a cada minuto) e da Meta (a cada 5 minutos). As vendas chegam pelo webhook do gateway e são ligadas à campanha pelas UTMs do link.')}<span class="pn-sep"></span>${pnLive(t.last_read, 'gasto lido')}</span>
    <div class="push">${pnPeriodHtml({ compare: true })}</div></div>
  <div class="pn-bar">${pnScopeHtml(conns)}
    <label class="pn-pill pn-cmp"><span>Comparar com período anterior</span><input type="checkbox" id="pnCmp" ${cmp ? 'checked' : ''} role="switch"></label>
    <span class="pn-bar-r"><button type="button" class="btn sm" id="pnRefresh">${ic('refresh')}Atualizar agora</button><button type="button" class="btn sm" id="pnCsv">${ic('download')}Exportar CSV</button></span></div>
  ${fresh ? `<div class="banner info"><span>Nenhuma conta conectada ainda. Comece por <a href="#conexoes">Conexões</a>.</span></div>` : pnAttention(d, rule)}
  <div class="kpis pn-kpis">
    ${kpi({ icon: 'trending', label: 'Lucro', value: money(profit), cls: fresh ? '' : profit > 0 ? 'ok' : profit < 0 ? 'err' : '', hero: true, help: 'Receita das vendas aprovadas menos o gasto no TikTok, no período.', delta: pnDelta(profit, pprofit), hint: cmp && p.spend ? vsTxt : '', sp: fresh ? '' : spark(ser.map((x) => x.revenue - x.spend), 'var(--accent)') })}
    ${kpi({ icon: 'wallet', label: 'Gasto', value: money(t.spend), help: 'Quanto o TikTok cobrou no período, somando as contas do filtro.', delta: pnDelta(t.spend, p.spend, 'neutral'), hint: cpa != null ? `${money(cpa)}/venda` : '', sp: fresh ? '' : spark(ser.map((x) => x.spend), 'var(--s2)') })}
    ${kpi({ icon: 'coins', label: 'Receita', value: money(t.revenue), help: 'Soma das vendas aprovadas no período. Estornos saem da conta.', delta: pnDelta(t.revenue, p.revenue), hint: ticket != null ? `ticket ${money(ticket)}` : '', sp: fresh ? '' : spark(ser.map((x) => x.revenue), 'var(--s1)') })}
    ${kpi({ icon: 'cart', label: 'Vendas', value: num(t.sales), help: 'Vendas aprovadas. "Sem atribuição" são as que chegaram sem UTM de campanha: contam aqui, mas em nenhuma campanha.', delta: pnDelta(t.sales, p.sales), hint: t.unattributed ? `<a href="#vendas/sem" class="pn-warn">${num(t.unattributed)} sem atribuição</a>` : t.sales ? 'todas atribuídas' : '', sp: fresh ? '' : spark(ser.map((x) => x.sales || 0), 'var(--s1)') })}
    ${kpi({ icon: 'percent', label: 'ROI', value: roi != null ? `${num(roi, 2)}×` : '—', cls: fresh || roi == null ? '' : roi >= (rule.min_roi || 2) ? 'ok' : 'err', help: `ROI = receita ÷ gasto. ${num(rule.min_roi || 2, 2)}× quer dizer R$ ${num(rule.min_roi || 2, 2)} de venda para cada R$ 1 no TikTok. Abaixo da meta, a regra automática pausa o conjunto.`, delta: roi != null ? pnDelta(roi, proi) : '', hint: rule.min_roi ? `meta da regra ${num(rule.min_roi, 2)}×` : '', sp: fresh ? '' : spark(ser.map((x) => (x.spend > 0 ? x.revenue / x.spend : 0)), 'var(--s1)') })}
  </div>
  ${fresh ? `<p class="small faint pn-zero-note">Os números aparecem aqui assim que a primeira campanha gastar.</p>` : ''}
  <div class="grid2">
    <div class="card pn-chart"><div class="chart-head"><div><h2>Gasto × vendas${tip('Barras: gasto do dia no TikTok. Linha cheia: vendas aprovadas (R$). Linha pontilhada: lucro. A faixa clara marca o período escolhido.')}</h2><span class="small faint">${d.series.length} dias${n < d.series.length ? ' · período escolhido em destaque' : ''}</span></div>
      <div class="push legend"><span><i style="background:var(--s2)"></i>Gasto</span><span><i class="pn-lg-line"></i>Vendas</span><span><i class="pn-lg-dash"></i>Lucro</span>${seg('pnMode', [['dia', 'Por dia'], ['acum', 'Acumulado']], pnChart.mode || 'dia')}</div></div>
      <div id="pnChartBox">${pnChart(d.series)}</div></div>
    ${done < steps.length ? pnSteps(steps, done, left) : pnRuleCard(rule)}
  </div>
  <div class="grid2">
    ${fresh || !d.rows.length ? `<div class="card pn-ghost"><div class="chart-head"><h2>Campanhas</h2></div>${[1, 2, 3].map(() => '<div class="pn-ghost-row"><i></i><i></i><i></i><i></i></div>').join('')}
      ${emptyState('activity', fresh ? 'Suas campanhas aparecem aqui' : 'Sem gasto nem vendas no período', 'Com gasto, vendas, ROI e lucro de cada uma, e o botão para pausar ou ligar.', `<a class="btn primary" href="#massa">${ic('upload')}Subir em massa</a>`)}</div>`
    : pnTop(d.rows, rule)}
    <div class="card"><div class="chart-head"><h2>Atividade</h2><a class="small push pn-more" href="#ajustes/registro">Ver tudo${ic('chevron')}</a></div>${pnActivity(events)}</div>
  </div>
  ${done < steps.length && !fresh ? `<div class="pn-rule-solo">${pnRuleCard(rule)}</div>` : ''}`;

  pnBindPeriod(route); pnBindScope(route);
  $('#pnCmp').onchange = (e) => { PN.cmp = e.target.checked; route(); };
  $('#pnRefresh').onclick = (e) => run(e.currentTarget, async () => { await route(); toast('Atualizado'); });
  $('#pnCsv').onclick = () => pnCsv(`painel-${PN.from}_${PN.to}.csv`, ['dia', 'gasto', 'vendas (R$)', 'pedidos', 'lucro', 'ROI'],
    d.series.map((s) => [s.day, Number(s.spend), Number(s.revenue), s.sales || 0, Number(s.revenue) - Number(s.spend), s.spend > 0 ? Math.round((s.revenue / s.spend) * 100) / 100 : '']));
  $('#pnMode').addEventListener('change', (e) => { pnChart.mode = segValue(e.currentTarget); $('#pnChartBox').innerHTML = pnChart(d.series); pnBindChart(d.series); });
  pnBindChart(d.series);
  pnBindAttention(d);
};

// Faixa "Atenção": até 3 cartões que pedem ação hoje
function pnAttention(d, rule) {
  const hideKey = 'kardume-atencao-oculta';
  let hidden = ''; try { hidden = localStorage.getItem(hideKey); } catch {}
  if (hidden === today()) return '';
  const cards = [];
  const ns = d.attention?.nosale || [];
  if (ns.length) {
    const spent = ns.reduce((x, c) => x + Number(c.spend), 0), days = Math.max(...ns.map((c) => c.days));
    cards.push(`<div class="pn-att err"><span class="pn-att-ico">${ic('alert')}</span><div><b>${ns.length} campanha${ns.length > 1 ? 's' : ''} sem venda</b><small>${days > 1 ? `até ${days} dias` : 'hoje'} · ${money(spent)} gastos</small></div>
      <span class="pn-att-act"><a class="btn sm ghost" href="#campanhas/semvenda">Ver</a><button type="button" class="btn sm danger" id="pnPauseNs">${ic('pause')}Pausar ${ns.length > 1 ? `as ${ns.length}` : ''}</button></span></div>`);
  }
  const rt = rule.today || {};
  if (rt.paused || rt.resumed) cards.push(`<div class="pn-att"><span class="pn-att-ico">${pnIc('zap')}</span><div><b>Regra pausou ${rt.paused} conjunto${rt.paused === 1 ? '' : 's'}${rt.resumed ? ` e religou ${rt.resumed}` : ''}</b><small>hoje · ROI abaixo de ${num(rule.min_roi, 2)}×</small></div><span class="pn-att-act"><a class="btn sm" href="#regras">Ver</a></span></div>`);
  else if (rt.notify && rule.mode !== 'act') cards.push(`<div class="pn-att"><span class="pn-att-ico">${pnIc('zap')}</span><div><b>${rt.notify} aviso${rt.notify === 1 ? '' : 's'} da regra hoje</b><small>modo só avisar · nada foi pausado</small></div><span class="pn-att-act"><a class="btn sm" href="#regras">Ver</a></span></div>`);
  if (d.totals.unattributed) cards.push(`<div class="pn-att"><span class="pn-att-ico">${ic('unlink')}</span><div><b>${num(d.totals.unattributed)} venda${d.totals.unattributed === 1 ? '' : 's'} sem atribuição</b><small>${money(d.totals.unattributed_amount)} fora do ROI</small></div><span class="pn-att-act"><a class="btn sm" href="#vendas/sem">Revisar</a></span></div>`);
  if (d.attention?.suspended) cards.push(`<div class="pn-att err"><span class="pn-att-ico">${ic('error')}</span><div><b>${d.attention.suspended} conta${d.attention.suspended === 1 ? '' : 's'} suspensa${d.attention.suspended === 1 ? '' : 's'}</b><small>o TikTok limitou a entrega</small></div><span class="pn-att-act"><a class="btn sm" href="#conexoes">Ver</a></span></div>`);
  if (!cards.length) return '';
  return `<section class="pn-attention" aria-label="Atenção"><div class="pn-att-head"><h2>Atenção <span class="pn-count">${Math.min(3, cards.length)}</span>${tip('O que pede ação hoje: campanhas gastando sem vender, o que a regra automática fez e vendas que não chegaram a nenhuma campanha.')}</h2>
    <button type="button" class="btn sm ghost push" id="pnHide">Ocultar por hoje</button></div><div class="pn-att-row">${cards.slice(0, 3).join('')}</div></section>`;
}
function pnBindAttention(d) {
  $('#pnHide') && ($('#pnHide').onclick = () => { try { localStorage.setItem('kardume-atencao-oculta', today()); } catch {} $('.pn-attention')?.remove(); });
  const b = $('#pnPauseNs'); if (!b) return;
  b.onclick = async () => {
    const ns = d.attention.nosale;
    const list = ns.slice(0, 6).map((c) => `<li><b>${esc(c.name || 'Campanha')}</b> · ${money(c.spend)} em ${c.days} dia${c.days > 1 ? 's' : ''}</li>`).join('');
    if (!(await confirmBox(`Pausar ${ns.length} campanha${ns.length > 1 ? 's' : ''}?`, `Elas param de entregar e de gastar no TikTok agora.</p><ul class="pn-list">${list}${ns.length > 6 ? `<li>e mais ${ns.length - 6}</li>` : ''}</ul><p class="muted">Dá para religar depois em Campanhas.`, 'Pausar', true))) return;
    await run(b, async () => {
      const r = await pnSetStatus('campaign', ns, false);
      if (r.errs.length) toast(`Erro: ${r.errs[0]}`, 6000);
      if (r.ok) toast(`${r.ok} campanha${r.ok > 1 ? 's' : ''} pausada${r.ok > 1 ? 's' : ''}`);
      route();
    });
  };
}

// Gráfico: barras de gasto, linha de vendas, lucro pontilhado e faixa do período escolhido
function pnChart(series) {
  const acc = pnChart.mode === 'acum';
  let cs = 0, cr = 0;
  const S = series.map((s) => { const sp = Number(s.spend), rv = Number(s.revenue); cs += sp; cr += rv; return { ...s, sp: acc ? cs : sp, rv: acc ? cr : rv, pf: acc ? cr - cs : rv - sp }; });
  const mob = innerWidth <= 900;
  const W = Math.max(300, Math.round(((view()?.clientWidth || 940) - (mob ? 28 : 88)) * (innerWidth > 1100 ? 0.64 : 1) - (mob ? 4 : 44))), H = mob ? 190 : 250, L = 62, R = 8, T = 22, B = 26;
  const hi = Math.max(1, ...S.flatMap((s) => [s.sp, s.rv, s.pf])), lo = Math.min(0, ...S.map((s) => s.pf));
  const raw = hi - lo;
  const step = (() => { const p = 10 ** Math.floor(Math.log10(raw / 4)); return [1, 2, 2.5, 5, 10].map((m) => m * p).find((x) => raw / x <= 4) || p * 10; })();
  const max = Math.ceil(hi / step) * step, min = Math.floor(lo / step) * step;
  const bw = (W - L - R) / S.length;
  const x = (i) => L + bw * i + bw / 2;
  const y = (v) => T + (1 - (v - min) / (max - min)) * (H - T - B);
  const short = (v) => (Math.abs(v) >= 1000 ? `${num(v / 1000, v % 1000 ? 1 : 0)} mil` : num(v, step < 1 ? 2 : 0));
  const ticks = []; for (let v = min; v <= max + 1e-9; v += step) ticks.push(v);
  const line = (k) => S.map((s, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(s[k]).toFixed(1)}`).join('');
  const i0 = S.findIndex((s) => s.day >= PN.from), i1 = S.map((s) => s.day <= PN.to).lastIndexOf(true);
  const band = i0 >= 0 && i1 >= i0 && (i1 - i0 + 1) < S.length;
  const n = pnDays(PN.from, PN.to), pi0 = S.findIndex((s) => s.day >= daysBefore(PN.from, n)), pi1 = i0 - 1;
  const every = Math.ceil(S.length / Math.max(3, Math.floor(W / 64)));
  const empty = !S.some((s) => s.sp > 0 || s.rv > 0);
  return `<div class="pn-cv"><svg id="pnSvg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Gasto e vendas por dia">
    ${band ? `<rect class="pn-band" x="${L + bw * i0}" y="${T - 16}" width="${bw * (i1 - i0 + 1)}" height="${H - B - T + 16}" rx="6"/>${bw * (i1 - i0 + 1) > 150 ? `<text class="pn-band-t" x="${L + bw * i0 + 8}" y="${T - 4}">${pnRange(S[i0].day, S[i1].day, false)} · escolhido</text>` : ''}` : ''}
    ${band && PN.cmp && pi0 >= 0 && pi1 >= pi0 && bw * (pi1 - pi0 + 1) > 150 ? `<text class="pn-band-t faint" x="${L + bw * pi0 + 8}" y="${T - 4}">${pnRange(S[pi0].day, S[pi1].day, false)} · anterior</text>` : ''}
    ${ticks.map((v) => `<line class="pn-grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="pn-ax" x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${short(v)}</text>`).join('')}
    ${S.map((s, i) => `<rect class="pn-cbar${i >= i0 && i <= i1 ? ' in' : ''}" x="${(x(i) - Math.min(14, bw * 0.32)).toFixed(1)}" y="${y(Math.max(0, s.sp)).toFixed(1)}" width="${Math.min(28, bw * 0.64).toFixed(1)}" height="${Math.max(0, y(0) - y(Math.max(0, s.sp))).toFixed(1)}" rx="3"/>`).join('')}
    <path class="pn-area" d="${line('rv')}L${x(S.length - 1)} ${y(0)}L${x(0)} ${y(0)}Z"/>
    <path class="pn-rv" d="${line('rv')}"/><path class="pn-pf" d="${line('pf')}"/>
    ${S.map((s, i) => ((i % every === 0 && (i === S.length - 1 || S.length - 1 - i >= Math.max(2, every * 0.6))) || i === S.length - 1 ? `<text class="pn-ax${s.day >= PN.from && s.day <= PN.to ? ' on' : ''}" x="${x(i)}" y="${H - 6}" text-anchor="middle">${s.day.slice(8, 10)}/${s.day.slice(5, 7)}</text>` : '')).join('')}
    <line class="pn-cross" id="pnCross" x1="0" x2="0" y1="${T - 8}" y2="${H - B}"/><circle class="pn-dot" id="pnDot" r="5" cx="-20" cy="-20"/>
    ${S.map((s, i) => `<rect class="pn-hit" data-i="${i}" x="${L + bw * i}" y="0" width="${bw}" height="${H - B}"/>`).join('')}
  </svg><div class="pn-tt" id="pnTip" role="status"></div>${empty ? '<div class="pn-chart-empty">Sem gasto nem vendas nesses dias</div>' : ''}</div>`;
}
function pnBindChart(series) {
  const svg = $('#pnSvg'); if (!svg) return;
  const tipEl = $('#pnTip'), cross = $('#pnCross'), dot = $('#pnDot'), acc = pnChart.mode === 'acum';
  const hits = $$('.pn-hit', svg);
  let cs = 0, cr = 0, co = 0;
  const S = series.map((s) => { cs += Number(s.spend); cr += Number(s.revenue); co += s.sales || 0; return acc ? { ...s, spend: cs, revenue: cr, sales: co } : s; });
  const show = (i) => {
    const s = S[i], h = hits[i], bx = Number(h.getAttribute('x')) + Number(h.getAttribute('width')) / 2;
    const vb = svg.viewBox.baseVal, r = svg.getBoundingClientRect(), k = r.width / vb.width;
    cross.setAttribute('x1', bx); cross.setAttribute('x2', bx); cross.style.opacity = 1;
    const pts = svg.querySelector('.pn-rv').getAttribute('d').split(/[ML]/).filter(Boolean)[i].split(' ').map(Number);
    dot.setAttribute('cx', pts[0]); dot.setAttribute('cy', pts[1]); dot.style.opacity = 1;
    const sp = Number(s.spend), rv = Number(s.revenue), pf = rv - sp;
    const d = new Date(`${s.day}T12:00:00Z`).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short', timeZone: 'UTC' }).replace('.', '');
    tipEl.innerHTML = `<div class="pn-tt-h"><b>${d}</b>${sp > 0 ? `<span class="${rv / sp >= 1 ? 'ok-t' : 'err-t'}">ROI ${num(rv / sp, 2)}×</span>` : ''}</div>
      <div><i class="pn-lg-line"></i>Vendas<span>${money(rv)}</span></div><div><i style="background:var(--s2)"></i>Gasto<span>${money(sp)}</span></div>
      <div><i class="pn-lg-dash"></i>Lucro<span class="${pf >= 0 ? 'ok-t' : 'err-t'}">${money(pf)}</span></div><div><i></i>Pedidos<span>${num(s.sales || 0)}</span></div>`;
    const left = bx * k, w = 210;
    tipEl.style.left = `${Math.min(Math.max(0, left - w / 2), r.width - w)}px`; tipEl.style.opacity = 1;
  };
  hits.forEach((h) => { h.onpointerenter = () => show(Number(h.dataset.i)); });
  svg.onpointerleave = () => { tipEl.style.opacity = 0; cross.style.opacity = 0; dot.style.opacity = 0; };
}

function pnSteps(steps, done, left) {
  const next = steps.findIndex((x) => !x[0]);
  return `<div class="card setup"><div class="setup-head"><div><h2>Primeiros passos</h2><span class="small muted">${done ? `Falta${left > 1 ? 'm' : ''} ${left} passo${left > 1 ? 's' : ''} para fechar a configuração.` : 'Cinco passos e sua operação está no ar.'}</span></div><span class="setup-count mono" aria-label="${done} de ${steps.length} feitos"><b>${done}</b>/${steps.length}</span></div>
    <div class="setup-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${steps.length}" aria-valuenow="${done}" aria-label="Progresso dos primeiros passos"><i style="width:${(done / steps.length) * 100}%"></i></div>
    <ol class="checklist">${steps.map(([ok, l, h, go], i) => `<li class="${ok ? 'done' : i === next ? 'next' : ''}"><span class="ck" aria-hidden="true">${ok ? ic('check') : i + 1}</span><span class="ck-t"><b>${l}</b><small>${ok ? `feito${/\d/.test(h) ? ` · ${h}` : ''}` : h}</small></span>${ok ? '' : `<a class="btn sm ${i === next ? 'primary' : 'ghost'}" href="${go}" aria-label="${i === next ? 'Começar' : 'Abrir'}: ${l}">${i === next ? 'Começar' : 'Abrir'}${ic('chevron')}</a>`}</li>`).join('')}</ol></div>`;
}

function pnRuleCard(rule) {
  const st = !rule.feature ? ['', 'Planos Pro e Escala'] : !rule.on ? ['off', 'Desligada'] : rule.mode === 'act' ? ['ok', 'Agindo'] : ['warn', 'Só avisando'];
  const hrs = rule.hours || [], mx = Math.max(1, ...hrs.map((h) => h.pause + h.resume)), now = Number(new Date().toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'America/Sao_Paulo' })) % 24;
  return `<div class="card pn-rule"><div class="chart-head"><h2>Regra automática${tip('Pausa sozinha o conjunto que gasta sem vender e religa quando a venda atrasada chega. Ela olha o gasto e as vendas do dia.')}</h2><span class="push">${pill(st[0] || 'info', st[1])}</span></div>
    <div class="pn-rule-v"><div><small>Pausa abaixo de</small><b class="mono">${num(rule.min_roi ?? 2, 2)}×</b></div><div><small>Depois de gastar</small><b class="mono">${money(rule.min_spend ?? 0)}</b></div></div>
    <div class="pn-rule-h"><small class="faint">Hoje, por hora</small><div class="pn-hours" aria-hidden="true">${hrs.slice(0, now + 1).map((h) => `<span title="${String(h.h).padStart(2, '0')}h">${h.pause ? `<i class="p" style="height:${Math.max(4, (h.pause / mx) * 30)}px"></i>` : ''}${h.resume ? `<i class="r" style="height:${Math.max(4, (h.resume / mx) * 30)}px"></i>` : ''}${!h.pause && !h.resume ? '<i class="z"></i>' : ''}</span>`).join('')}</div>
      <div class="legend"><span><i class="pn-sw-p"></i>${num(rule.today?.paused || 0)} pausado${rule.today?.paused === 1 ? '' : 's'}</span><span><i class="pn-sw-r"></i>${num(rule.today?.resumed || 0)} religado${rule.today?.resumed === 1 ? '' : 's'}</span>${rule.today?.notify ? `<span>${num(rule.today.notify)} aviso${rule.today.notify === 1 ? '' : 's'}</span>` : ''}</div></div>
    <a class="btn pn-rule-btn" href="${rule.feature ? '#regras' : '#assinatura'}">${pnIc('zap')}${rule.feature ? 'Ajustar regra' : 'Ver planos'}</a></div>`;
}

// As 5 campanhas que mais gastaram (a lista completa fica em Campanhas)
function pnTop(rows, rule) {
  const top = rows.slice(0, 5), meta = rule.min_roi || 2;
  return `<div class="card pn-top"><div class="chart-head"><h2>Top campanhas</h2><span class="small faint">por gasto</span><a class="small push pn-more" href="#campanhas">Ver todas${rows.length > 5 ? ` (${rows.length})` : ''}${ic('chevron')}</a></div>
    <div class="pn-top-list">${top.map((r) => { const roi = r.spend > 0 ? r.revenue / r.spend : null, pf = r.revenue - r.spend; return `<a class="pn-top-row" href="#campanhas">
      <span class="pn-top-n"><b>${esc(r.name || 'Campanha sem nome')}</b><small>${esc(r.account || '')}${r.active === false ? ' · pausada' : ''}</small></span>
      <span class="n"><small>Gasto</small>${money(r.spend, r.currency)}</span><span class="n"><small>Vendas</small>${num(r.sales)}</span>
      <span class="n"><small>ROI</small><span class="roi ${roi == null ? '' : roi >= meta ? 'ok' : 'err'}">${roi == null ? '—' : `${num(roi, 2)}×`}</span></span>
      <span class="n"><small>Lucro</small><span class="${pf >= 0 ? 'ok-t' : 'err-t'}">${money(pf)}</span></span></a>`; }).join('')}</div></div>`;
}

// Atividade em frases: título e link pelo código do evento (o mesmo mapa do Registro, regHuman em app-ajustes.js); ícone por tipo, sem e-mail
function pnActivity(events) {
  const KIND = { regra: ['zap', 'Regra'], regras: ['zap', 'Regra'], gestao: ['pencil', 'Gestão'], lote: ['upload', 'Lote'], lotes: ['upload', 'Lote'], vendas: ['vendas', 'Vendas'], webhook: ['vendas', 'Vendas'], catalogo: ['catalogos', 'Catálogo'], conexoes: ['conexoes', 'Conexões'], gasto: ['wallet', 'Gasto'], anuncios: ['wallet', 'Anúncios'], mcp: ['sparkles', 'Claude'], 'events-api': ['send', 'Eventos'], cobranca: ['coins', 'Cobrança'] };
  if (!events.length) return emptyState('clock', 'Nada ainda', 'Pausas, mudanças de orçamento, lotes e vendas aparecem aqui.');
  const clean = (m) => String(m || '').replace(/\s*\(?\b[\w.+-]+@[\w-]+\.[\w.]+\)?/g, '').replace(/\s{2,}/g, ' ').trim();
  return `<ol class="pn-act">${events.slice(0, 6).map((e) => {
    const k = KIND[e.source] || ['activity', typeof regSrc === 'function' ? regSrc(e.source) : e.source];
    const h = typeof regHuman === 'function' ? regHuman(e) : { title: e.message, sub: '', acts: [] };
    const title = clean(h.title), sub = clean(h.sub), href = (h.acts || [])[0]?.[1] || '';
    const msg = href ? `<a class="pn-act-msg" href="${esc(href)}">${esc(title)}</a>` : `<span class="pn-act-msg">${esc(title)}</span>`;
    return `<li class="${e.level === 'error' ? 'err' : e.level === 'warn' ? 'warn' : ''} k-${esc(e.source)}"${e.code ? ` data-code="${esc(e.code)}"` : ''}><span class="pn-act-ico">${pnIc(k[0])}</span><div>${msg}${sub ? `<small>${esc(sub)}</small>` : ''}</div><span class="pn-act-t">${ago(e.at)}<small>${esc(k[1])}</small></span></li>`; }).join('')}</ol>`;
}

/* ======================= Conexões (usado também por Subir em massa) ======================= */
// Agrupa contas pelo BC (contas sem BC = cadastradas à mão), na ordem dos BCs
function byBc(accounts, bcs) {
  const name = Object.fromEntries((bcs || []).map((b) => [b.bc_id, b.name || b.bc_id]));
  const map = new Map();
  for (const a of accounts) { const k = a.bc_id || ''; if (!map.has(k)) map.set(k, { bc_id: k, name: k ? (name[k] || k) : 'Contas sem BC', accounts: [] }); map.get(k).accounts.push(a); }
  return [...map.values()].sort((x, y) => (x.bc_id === '') - (y.bc_id === '') || x.name.localeCompare(y.name));
}
const accStatus = (s) => (s === 'MANUAL' ? '<span class="tag">manual (só planilha)</span>' : s === 'STATUS_ENABLE' ? '<span class="tag ok">ativa</span>' : s === 'STATUS_LIMIT' ? '<span class="tag err">suspensa</span>' : `<span class="tag warn">${esc((s || '?').replace('STATUS_', '').toLowerCase())}</span>`);
