// Kardume: tela "vendas" (totais, webhooks dos gateways, saúde da atribuição e lista com o caminho de cada venda).
// Usa o período comum de app-painel.js (PN). Carregado antes de app-boot.js; escopo global único.
const VD_GWS = [
  ['hubpay', 'HubPay', 'HP', true, 'No painel da <b>HubPay</b>, abra <b>Integrações › Webhooks</b>, cole este link e marque <b>venda aprovada</b>, <b>reembolso</b> e <b>chargeback</b>. Salve e faça uma venda de teste.'],
  ['perfectpay', 'Perfect Pay', 'PP', false, 'No painel da <b>Perfect Pay</b>, abra a área de <b>Webhooks / Postback</b>, crie um novo, cole este link e marque <b>venda aprovada</b>, <b>reembolso</b> e <b>chargeback</b>. Salve e faça uma venda de teste.'],
  ['kiwify', 'Kiwify', 'KW', true, 'Na <b>Kiwify</b>, abra <b>Apps › Webhooks</b>, crie um webhook com este link e marque <b>compra aprovada</b>, <b>reembolso</b> e <b>chargeback</b>.'],
  ['hotmart', 'Hotmart', 'HT', false, 'Na <b>Hotmart</b>, abra <b>Ferramentas › Webhook</b>, cadastre este link e marque <b>compra aprovada</b>, <b>reembolsada</b> e <b>chargeback</b>.'],
  ['eduzz', 'Eduzz', 'ED', false, 'Na <b>Eduzz</b>, abra <b>Configurações › Webhook</b>, cole este link e ative <b>fatura paga</b>, <b>reembolso</b> e <b>chargeback</b>.'],
  ['monetizze', 'Monetizze', 'MZ', false, 'Na <b>Monetizze</b>, abra <b>Ferramentas › Postback</b>, cadastre este link e marque <b>finalizada</b>, <b>devolvida</b> e <b>chargeback</b>.'],
  ['braip', 'Braip', 'BR', false, 'Na <b>Braip</b>, abra <b>Ferramentas › Postback</b>, cole este link e marque <b>pagamento aprovado</b>, <b>reembolso</b> e <b>chargeback</b>.'],
];
const vdGw = (key) => VD_GWS.find((g) => g[0] === key);
const vdGwName = (key, gws = []) => { const n = gws.find((g) => g.key === key)?.name; return (n && n !== key ? n : vdGw(key)?.[1]) || n || (key ? key[0].toUpperCase() + key.slice(1) : ''); };
const VD_TZ = { timeZone: 'America/Sao_Paulo' };
const vdDay = (d) => new Date(d).toLocaleDateString('en-CA', VD_TZ);
const vdIni = (name) => (vdGw(String(name).toLowerCase().replace(/[^a-z0-9]/g, ''))?.[2] || String(name).replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || '·');
// tip() escapa o texto; aqui a dica tem negrito, então o balão é montado à mão com o mesmo estilo
const vdTip = (html, label = 'Como configurar') => `<span class="tip vd-howto" tabindex="0" role="note" aria-label="${esc(html.replace(/<[^>]+>/g, ''))}"><span>${label}</span>${ic('info')}<span class="tip-box" role="tooltip">${html}</span></span>`;
const vdNamePart = (v) => (v ? String(v).split('|')[0].trim() : '');
const VD_REASON = { no_utm: 'Chegou sem UTM de campanha', other_source: 'Veio de outro canal', no_id: 'UTM sem o ID da campanha', outside: 'Campanha fora das contas conectadas' };
function vdSource(s) {
  const v = String(s || '').toLowerCase();
  if (!v) return '<span class="vd-src none">Sem UTM</span>';
  if (/tiktok|^tt$/.test(v)) return `<span class="vd-src tt">${pnIc('tiktok')}TikTok</span>`;
  if (/^ig$|insta/.test(v)) return '<span class="vd-src">Instagram</span>';
  if (/^fb$|face|meta/.test(v)) return '<span class="vd-src">Facebook</span>';
  if (/google|gads/.test(v)) return '<span class="vd-src">Google</span>';
  return `<span class="vd-src">${esc(s)}</span>`;
}
const vdStatus = (s) => ({ approved: pill('ok', 'Aprovada'), refunded: pill('err', 'Estornada'), canceled: pill('off', 'Cancelada'), pending: pill('warn', 'Pendente') }[s] || '');
const vdOrder = (id) => String(id).replace(/^[^:]+:/, '');
const vdMask = (url) => url.replace(/([?&]s=)([^&]+)/, (_, a, sec) => `${a}••••${sec.slice(-4)}`);

ROUTES.vendas = async (arg) => {
  pnInit();
  const st = ROUTES.vendas.st ||= { tab: '', q: '', gateway: '', show: 50, open: null, add: null, cur: 'BRL', cents: null, reveal: {} };
  if (arg === 'sem') { st.tab = 'unattributed'; history.replaceState(null, '', '#vendas'); }
  const base = `from=${PN.from}&to=${PN.to}${st.gateway ? `&gateway=${encodeURIComponent(st.gateway)}` : ''}${st.q ? `&q=${encodeURIComponent(st.q)}` : ''}`;
  const [gws, sales, sum] = await Promise.all([api('GET', '/api/gateways'), api('GET', `/api/sales?${base}&filter=${st.tab}&limit=${st.show}`), api('GET', `/api/sales/summary?${base}`)]);
  const first = !gws.length && !sum.last_any;
  const pct = (a, b) => (b ? (a / b) * 100 : 0);
  const attrPct = pct(sum.attributed, sum.approved);
  const tabN = { '': sum.total, attributed: sum.attributed, unattributed: sum.unattributed, refunded: sum.refunded };
  const card = ({ icon, label, help, value, sub, bar, cls = '' }) => `<div class="kpi vd-kpi ${cls}"><div class="l">${icon}${label}${tip(help)}</div><div class="v">${value}</div><div class="h">${sub}</div><div class="vd-kbar"><i style="width:${Math.max(0, Math.min(100, bar)).toFixed(1)}%"></i></div></div>`;

  view().innerHTML = `<div class="head"><div class="eyebrow">${ic('vendas')}Visão geral</div><h1>Vendas</h1>
    <span class="sub">Cada venda do gateway, ligada ao anúncio que a trouxe${tip('O link do anúncio leva as UTMs com o ID da campanha, do conjunto e do anúncio. O gateway devolve essas UTMs no webhook e o Kardume liga a venda à campanha certa.')}<span class="pn-sep"></span>${pnLive(sum.last_any, 'última venda')}</span>
    <div class="push">${pnPeriodHtml()}</div></div>
  <div class="pn-bar">${gws.length > 1 ? `<label class="pn-pill${st.gateway ? ' on' : ''}">${ic('link')}<span>Gateway</span><select id="vdGw" aria-label="Gateway"><option value="">Todos (${gws.length})</option>${gws.map((g) => `<option value="${esc(g.key)}" ${st.gateway === g.key ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select>${pnIc('caret')}</label>` : ''}
    <span class="pn-bar-r"><button type="button" class="btn sm" id="vdCsv">${ic('download')}Exportar CSV</button></span></div>
  ${first ? vdFirst(st) : `<div class="kpis vd-kpis">
    ${card({ icon: ic('cart'), label: 'Vendas aprovadas', help: 'Vendas com pagamento aprovado no período, de todos os gateways.', value: num(sum.approved), sub: `${money(sum.approved_amount)}${sum.approved ? ` · ticket ${money(sum.approved_amount / sum.approved)}` : ''}`, bar: sum.approved ? 100 : 0 })}
    ${card({ icon: ic('link'), label: 'Atribuídas', help: 'Vendas ligadas a uma campanha das suas contas. Só estas entram no ROI de cada campanha.', value: sum.approved ? `${num(attrPct, 1)}%` : '—', sub: `${num(sum.attributed)} de ${num(sum.approved)} ligadas a um anúncio`, bar: attrPct })}
    ${card({ icon: ic('unlink'), label: 'Sem atribuição', help: 'Vendas que chegaram sem UTM de campanha, de outro canal ou de uma campanha fora das contas conectadas. Contam no total, mas em nenhuma campanha.', value: num(sum.unattributed), sub: `${money(sum.unattributed_amount)} fora do ROI`, bar: pct(sum.unattributed, sum.approved), cls: sum.unattributed ? 'vd-bad' : '' })}
    ${card({ icon: ic('refresh'), label: 'Estornos', help: 'Reembolsos e chargebacks no período. Saem da receita.', value: num(sum.refunded), sub: `${money(sum.refunded_amount)} devolvidos`, bar: pct(sum.refunded, sum.total) })}
    ${card({ icon: pnIc('send'), label: 'Enviadas ao TikTok', help: 'Vendas aprovadas mandadas ao TikTok como evento de compra (Events API). Ajudam o algoritmo a achar quem compra.', value: sum.events_on ? num(sum.sent) : '—', sub: sum.events_on ? `${num(pct(sum.sent, sum.approved), 1)}% como evento de compra` : '<a href="#ajustes">ligue em Ajustes</a>', bar: pct(sum.sent, sum.approved) })}
  </div>`}
  ${first ? '' : `<div class="grid2">${vdHooks(gws, st)}${vdHealth(sum, attrPct)}</div>`}
  ${first ? '' : `<div class="card vd-list"><div class="vd-list-h"><h2>Vendas recebidas</h2>
      <div class="cp-levels" role="tablist" aria-label="Filtro">${[['', 'Todas'], ['attributed', 'Atribuídas'], ['unattributed', 'Sem atribuição'], ['refunded', 'Estornos']].map(([k, l]) => `<button type="button" role="tab" aria-selected="${st.tab === k}" class="${st.tab === k ? 'on' : ''}${k === 'unattributed' && tabN[k] ? ' bad' : ''}" data-tab="${k}">${l}<span class="mono">${num(tabN[k] || 0)}</span></button>`).join('')}</div></div>
    <div class="cp-tools"><label class="cp-search">${ic('search')}<input id="vdQ" value="${esc(st.q)}" placeholder="Buscar pedido, produto ou campanha" aria-label="Buscar venda"></label><span class="small faint push">Clique numa venda para ver o caminho até o anúncio</span></div>
    ${sales.length ? `<table class="vd-table"><thead><tr><th class="vd-x"></th><th>Quando</th><th>Pedido</th><th>Produto</th><th>Origem${tip('De onde veio o clique, pelo utm_source do link.')}</th><th>Campanha ligada${tip('Campanha, conta e conjunto do anúncio que trouxe a venda.')}</th><th class="n">Valor</th><th>Situação</th><th class="vd-tt">TikTok${tip('Evento de compra enviado ao TikTok.')}</th></tr></thead>
      <tbody>${sales.map((s) => vdRow(s, gws, st)).join('')}</tbody></table>
      <div class="vd-cards">${sales.map((s) => vdCard(s)).join('')}</div>
      <div class="cp-foot"><span class="small faint vd-tot">Mostrando ${num(sales.length)} de ${num(tabN[st.tab] || 0)} <span>Aprovadas <b class="mono">${money(sum.approved_amount)}</b></span><span>Estornadas <b class="mono err-t">${money(sum.refunded_amount)}</b></span><span>Sem atribuição <b class="mono ${sum.unattributed ? 'err-t' : ''}">${money(sum.unattributed_amount)}</b></span></span>
        ${(tabN[st.tab] || 0) > sales.length ? `<button type="button" class="btn sm" id="vdMore">Mostrar mais ${Math.min(50, tabN[st.tab] - sales.length)}</button>` : ''}</div>`
    : emptyState('vendas', st.q || st.tab ? 'Nenhuma venda com esse filtro' : 'Nenhuma venda no período', st.q || st.tab ? 'Troque a busca, a aba ou o período.' : 'As vendas chegam pelo webhook do gateway e aparecem aqui em segundos.')}</div>`}`;

  pnBindPeriod(route);
  $('#vdGw') && ($('#vdGw').onchange = (e) => { st.gateway = e.target.value; route(); });
  $$('[data-tab]').forEach((b) => (b.onclick = () => { st.tab = b.dataset.tab; st.show = 50; route(); }));
  $('#vdMore') && ($('#vdMore').onclick = () => { st.show += 50; route(); });
  let tq; $('#vdQ') && ($('#vdQ').oninput = (e) => { clearTimeout(tq); tq = setTimeout(async () => { st.q = e.target.value.trim(); st.show = 50; await route(); const i = $('#vdQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 300); });
  $('#vdCsv').onclick = (e) => run(e.currentTarget, async () => {
    const all = await api('GET', `/api/sales?${base}&filter=${st.tab}&limit=500`);
    pnCsv(`vendas-${PN.from}_${PN.to}.csv`, ['quando', 'gateway', 'pedido', 'produto', 'situação', 'valor', 'moeda', 'origem', 'campanha', 'conjunto', 'conta', 'atribuída', 'enviada ao TikTok'],
      all.map((s) => [new Date(s.sold_at).toLocaleString('pt-BR'), vdGwName(s.gateway, gws), vdOrder(s.id), s.product || '', s.status, Number(s.amount), s.currency, s.source || '', s.campaign_name || vdNamePart(s.utm?.utm_campaign), s.adgroup_name || vdNamePart(s.utm?.utm_medium), s.account || '', s.matched ? 'sim' : 'não', s.event_sent ? 'sim' : 'não']));
  });
  // linha expansível
  $$('[data-open]').forEach((tr) => {
    const toggle = () => { st.open = st.open === tr.dataset.open ? null : tr.dataset.open; route(); };
    tr.onclick = (e) => { if (!e.target.closest('a, .vd-act')) toggle(); };
    tr.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } };
  });
  $$('[data-raw]').forEach((b) => (b.onclick = () => vdDetails(sales.find((s) => s.id === b.dataset.raw), gws)));
  $$('[data-panel]').forEach((b) => (b.onclick = () => { const s = sales.find((x) => x.id === b.dataset.panel); const c = ROUTES.campanhas.st ||= { level: 'campaign', q: '', status: 'all', sort: 'spend', dir: -1, show: 25, sel: new Set(), camp: null }; c.level = 'campaign'; c.status = 'all'; c.camp = null; c.q = s.campaign_name || s.campaign_id || ''; location.hash = 'campanhas'; }));
  vdBindHooks(gws, st);
};

function vdRow(s, gws, st) {
  const open = st.open === s.id, bad = s.status === 'approved' && !s.matched;
  const strike = s.status === 'refunded' || s.status === 'canceled';
  const camp = s.campaign_name || vdNamePart(s.utm?.utm_campaign), grp = s.adgroup_name || vdNamePart(s.utm?.utm_medium);
  const d = new Date(s.sold_at), isToday = vdDay(d) === today();
  return `<tr class="vd-row${bad ? ' bad' : ''}${open ? ' open' : ''}" data-open="${esc(s.id)}" tabindex="0" aria-expanded="${open}">
    <td class="vd-x">${ic('chevron')}</td>
    <td class="vd-when"><b class="mono">${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', ...VD_TZ })}</b><small>${isToday ? 'hoje' : d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', ...VD_TZ }).replace('.', '')}</small></td>
    <td><b class="mono">${esc(vdOrder(s.id))}</b><small>${esc(vdGwName(s.gateway, gws))}</small></td>
    <td class="vd-prod">${s.product ? esc(s.product) : '<span class="faint">—</span>'}</td>
    <td>${vdSource(s.source)}</td>
    <td class="vd-camp">${s.matched ? `<b>${esc(camp || 'Campanha')}</b><small>${[s.account, grp].filter(Boolean).map(esc).join(' · ')}</small>` : s.status === 'approved' ? `<span class="vd-why">${ic('unlink')}${VD_REASON[s.reason] || 'Sem atribuição'}</span>` : camp ? `<b>${esc(camp)}</b>` : '<span class="faint">—</span>'}</td>
    <td class="n mono${strike ? ' vd-strike' : ''}">${money(s.amount, s.currency)}</td>
    <td>${vdStatus(s.status)}</td>
    <td class="vd-tt">${s.event_sent ? `<span class="vd-sent" title="Evento de compra enviado">${ic('check')}</span>` : '<span class="faint">—</span>'}</td></tr>
  ${open ? `<tr class="vd-path"><td></td><td colspan="8">${vdPath(s)}</td></tr>` : ''}`;
}
function vdPath(s) {
  const u = s.utm || {}, camp = s.campaign_name || vdNamePart(u.utm_campaign), grp = s.adgroup_name || vdNamePart(u.utm_medium), ad = vdNamePart(u.utm_content);
  const utmTxt = Object.entries(u).filter(([k]) => k.startsWith('utm_')).map(([k, v]) => `${k}: ${v}`).join(' · ') || 'Nenhuma UTM veio no webhook.';
  const t = (d) => new Date(d).toLocaleTimeString('pt-BR', VD_TZ);
  return `<div class="vd-path-in"><div class="vd-crumbs"><span class="vd-ph">Caminho da venda${tip(`UTMs recebidas: ${utmTxt}`)}</span>
    ${s.matched || camp ? `<span class="vd-crumb">${pnIc('tiktok')}${esc(s.account ? `TikTok · ${s.account}` : 'TikTok')}</span>${ic('chevron')}
      <span class="vd-crumb"><small>Campanha</small>${esc(camp || '—')}</span>${ic('chevron')}<span class="vd-crumb"><small>Conjunto</small>${esc(grp || '—')}</span>${ic('chevron')}<span class="vd-crumb on"><small>Anúncio</small>${esc(ad || '—')}</span>`
    : `<span class="vd-why">${ic('unlink')}${VD_REASON[s.reason] || 'Sem atribuição'}: a venda conta no total, mas em nenhuma campanha.</span>`}</div>
    <div class="vd-time"><span>Pago às ${t(s.sold_at)}</span><span>Recebido pelo webhook às ${t(s.received_at)}</span>${s.event_sent ? `<span class="ok-t">${pnIc('send')}Compra enviada ao TikTok</span>` : ''}
      <span class="vd-act">${s.matched ? `<button type="button" class="btn sm" data-panel="${esc(s.id)}">Ver em Campanhas</button>` : ''}<button type="button" class="btn sm" data-raw="${esc(s.id)}">${ic('eye')}Dados do pedido</button></span></div></div>`;
}
function vdCard(s) {
  const camp = s.campaign_name || vdNamePart(s.utm?.utm_campaign), bad = s.status === 'approved' && !s.matched;
  return `<div class="vd-mcard${bad ? ' bad' : ''}"><div><b>${esc(s.product || vdOrder(s.id))}</b><small>${bad ? `<span class="err-t">${ic('unlink')}Sem atribuição</span>` : camp ? `${pnIc('tiktok')}${esc(camp)}` : ''}</small></div>
    <div class="n"><b class="mono${s.status === 'refunded' || s.status === 'canceled' ? ' vd-strike' : ''}">${money(s.amount, s.currency)}</b><small class="mono">${new Date(s.sold_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', ...VD_TZ })}</small></div></div>`;
}
function vdDetails(s, gws) {
  if (!s) return;
  const u = s.utm || {};
  const rows = [['Pedido', vdOrder(s.id)], ['Gateway', vdGwName(s.gateway, gws)], ['Produto', s.product || '—'], ['Valor', money(s.amount, s.currency)], ['Situação', { approved: 'Aprovada', refunded: 'Estornada', canceled: 'Cancelada', pending: 'Pendente' }[s.status]],
    ['Pago em', new Date(s.sold_at).toLocaleString('pt-BR')], ['Recebido em', new Date(s.received_at).toLocaleString('pt-BR')], ['Evento no TikTok', s.event_sent ? 'enviado' : 'não enviado'],
    ['Campanha', s.campaign_name || vdNamePart(u.utm_campaign) || '—'], ['Conjunto', s.adgroup_name || vdNamePart(u.utm_medium) || '—'], ['Conta', s.account || '—']];
  const utm = Object.entries(u).filter(([k]) => k.startsWith('utm_') || k === 'ttclid');
  modal('Dados do pedido', `<dl class="vd-dl">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    <h3 class="vd-dl-h">UTMs recebidas</h3>${utm.length ? `<dl class="vd-dl">${utm.map(([k, v]) => `<dt>${esc(k.replace('utm_', ''))}</dt><dd class="mono">${esc(v)}</dd>`).join('')}</dl>` : '<p class="small muted">Nenhuma UTM veio no webhook desta venda.</p>'}`);
}

function vdHooks(gws, st) {
  return `<div class="card vd-hooks"><div class="chart-head"><h2>Webhooks dos gateways${tip('Cada gateway tem um link próprio com um segredo. O segredo impede que alguém registre vendas falsas.')}</h2><span class="small faint push">${gws.length ? `${gws.length} conectado${gws.length > 1 ? 's' : ''}` : ''}</span></div>
    ${gws.map((g) => { const k = vdGw(g.key), shown = st.reveal[g.key]; return `<div class="vd-gw"><div class="vd-gw-h"><span class="vd-ini mono">${esc(vdIni(g.name))}</span><div><b>${esc(vdGwName(g.key, gws))}</b>${vdTip(k ? k[4] : 'No painel do gateway, procure <b>Webhook</b> ou <b>Postback</b>, cole este link e marque <b>venda aprovada</b>, <b>reembolso</b> e <b>chargeback</b>. Depois faça uma venda de teste.')}
        <small>${esc(g.currency)} · valor em ${g.cents ? 'centavos' : 'reais'} · ${num(g.sales || 0)} venda${g.sales === 1 ? '' : 's'}</small></div>
        <span class="vd-gw-st">${g.last_at ? `<span class="pn-live"><i></i>recebendo · ${ago(g.last_at)}</span>` : '<span class="pn-live off"><i></i>aguardando a primeira venda</span>'}</span>
        <div class="vd-menu"><button type="button" class="btn icon sm ghost" data-menu="${esc(g.key)}" aria-label="Mais opções de ${esc(g.name)}" aria-haspopup="true">${pnIc('dots')}</button>
          <div class="pn-pop vd-menu-pop" data-menupop="${esc(g.key)}" hidden><button type="button" class="btn sm ghost danger" data-del="${esc(g.key)}" data-name="${esc(g.name)}">${ic('trash')}Remover webhook</button></div></div></div>
      <div class="vd-url"><span class="vd-url-t mono">${ic('link')}<span>${esc(shown ? g.url : vdMask(g.url))}</span></span><button type="button" class="btn icon sm ghost" data-reveal="${esc(g.key)}" aria-label="${shown ? 'Esconder' : 'Mostrar'} o segredo do link">${shown ? pnIc('eyeoff') : ic('eye')}</button>
        <button type="button" class="btn sm" data-copy="${esc(g.url)}">${ic('copy')}<span>Copiar link</span></button></div></div>`; }).join('')}
    <div class="vd-add"><div class="chart-head"><h3>Adicionar gateway</h3><span class="small faint push">o link sai pronto para colar</span></div>${vdAddForm(gws, st)}</div></div>`;
}
function vdAddForm(gws, st) {
  const have = new Set(gws.map((g) => g.key));
  const sel = st.add, g = sel && sel !== 'outro' ? vdGw(sel) : null;
  const cents = st.cents ?? (g ? g[3] : false);
  return `<div class="fld"><label>Qual gateway?</label><div class="vd-chips">${[...VD_GWS.map((x) => [x[0], x[1], x[2]]), ['outro', 'Outro', '+']].map(([k, l, i]) => `<button type="button" class="vd-chip${sel === k ? ' on' : ''}${have.has(k) ? ' have' : ''}" data-add="${k}" ${have.has(k) ? 'disabled title="Já conectado"' : ''} aria-pressed="${sel === k}"><span class="vd-ini mono">${i}</span>${l}${have.has(k) ? ic('check') : ''}</button>`).join('')}</div></div>
    ${sel ? `<div class="vd-add-row">${sel === 'outro' ? field('Nome do gateway', '<input id="vdName" autocomplete="off">') : ''}
      ${field('Moeda das vendas', seg('vdCur', [['BRL', 'BRL'], ['USD', 'USD'], ['EUR', 'EUR']], st.cur), 'A moeda em que o gateway manda o valor. Se for diferente da moeda da conta do TikTok, configure o câmbio em Regras.')}
      ${field('Valor em centavos', `<label class="inline vd-cents"><input type="checkbox" id="vdCents" role="switch" ${cents ? 'checked' : ''}><span>${cents ? '29700 vira R$ 297,00' : '297.00 vira R$ 297,00'}</span></label>`, 'Alguns gateways mandam o valor sem vírgula, em centavos. Ligue se a venda de R$ 297,00 chega como 29700.')}
      <button type="button" class="btn primary" id="vdGen">${ic('link')}Gerar link${g ? ` da ${esc(g[1])}` : ''}</button></div>` : ''}`;
}
function vdBindHooks(gws, st) {
  $$('[data-copy]').forEach((b) => (b.onclick = async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy); } catch { return toast('Erro: não deu para copiar'); }
    b.classList.add('copied'); b.innerHTML = `${ic('check')}<span>Copiado</span>`;
    setTimeout(() => { if (b.isConnected) { b.classList.remove('copied'); b.innerHTML = `${ic('copy')}<span>Copiar link</span>`; } }, 2000);
  }));
  $$('[data-reveal]').forEach((b) => (b.onclick = () => { st.reveal[b.dataset.reveal] = !st.reveal[b.dataset.reveal]; route(); }));
  $$('[data-menu]').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); const p = $(`[data-menupop="${b.dataset.menu}"]`); const was = p.hidden; $$('.vd-menu-pop').forEach((x) => (x.hidden = true)); p.hidden = !was; }));
  document.addEventListener('click', vdCloseMenus);
  $$('[data-del]').forEach((b) => (b.onclick = async () => {
    if (!(await confirmBox(`Remover o webhook da ${esc(b.dataset.name)}?`, 'O link para de funcionar na hora: vendas novas desse gateway deixam de chegar. As vendas já recebidas continuam aqui.', 'Remover', true))) return;
    await run(b, async () => { await api('DELETE', `/api/gateways/${encodeURIComponent(b.dataset.del)}`); toast('Webhook removido'); route(); });
  }));
  $$('[data-add]').forEach((b) => (b.onclick = () => { st.add = st.add === b.dataset.add ? null : b.dataset.add; st.cents = null; route(); }));
  $('#vdCur') && $('#vdCur').addEventListener('change', (e) => { st.cur = segValue(e.currentTarget); });
  $('#vdCents') && ($('#vdCents').onchange = (e) => { st.cents = e.target.checked; e.target.nextElementSibling.textContent = st.cents ? '29700 vira R$ 297,00' : '297.00 vira R$ 297,00'; });
  $('#vdGen') && ($('#vdGen').onclick = (e) => run(e.currentTarget, async () => {
    const g = vdGw(st.add);
    const name = g ? g[1] : ($('#vdName')?.value || '').trim();
    if (!name) throw new Error('informe o nome do gateway');
    const cents = st.cents ?? (g ? g[3] : false);
    const r = await api('POST', '/api/gateways', { key: g ? g[0] : undefined, name, currency: st.cur, cents });
    st.add = null; st.cents = null; st.reveal[r.key] = false;
    toast(`Link da ${name} gerado: copie e cole no gateway`); route();
  }));
}
function vdCloseMenus(e) { if (!e.target.closest?.('.vd-menu')) $$('.vd-menu-pop').forEach((x) => (x.hidden = true)); if (!$('.vd-menu')) document.removeEventListener('click', vdCloseMenus); }

function vdHealth(sum, attrPct) {
  const R = 52, C = 2 * Math.PI * R, ok = attrPct >= 95;
  const check = (good, title, sub, act = '') => `<li class="${good ? 'ok' : 'bad'}"><span class="vd-ck">${good ? ic('check') : ic('alert')}</span><div><b>${title}</b><small>${sub}</small></div>${act}</li>`;
  return `<div class="card vd-health"><div class="chart-head"><h2>Saúde da atribuição${tip('Quanto das vendas aprovadas chegou com UTM e foi ligada a uma campanha das suas contas, no período escolhido.')}</h2></div>
    <div class="vd-ring-row"><svg class="vd-ring" viewBox="0 0 120 120" width="120" height="120" role="img" aria-label="${num(attrPct, 1)}% atribuídas"><circle cx="60" cy="60" r="${R}" class="bg"/><circle cx="60" cy="60" r="${R}" class="fg${ok ? '' : ' low'}" stroke-dasharray="${((attrPct / 100) * C).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 60 60)"/>
      <text x="60" y="62" text-anchor="middle" class="v">${sum.approved ? `${num(attrPct, 1)}%` : '—'}</text><text x="60" y="80" text-anchor="middle" class="l">atribuídas</text></svg>
      <div><b>${num(sum.attributed)} de ${num(sum.approved)} vendas</b><p class="small muted">ligadas a uma campanha das suas contas no período.</p></div></div>
    <ul class="vd-checks">
      ${check(!!sum.last_any, 'Webhooks recebendo', sum.last_any ? `última venda ${ago(sum.last_any)}` : 'nenhuma venda chegou ainda')}
      ${check(sum.events_on, 'Eventos de compra no TikTok', sum.events_on ? `${num(sum.sent)} enviados no período` : 'desligado', sum.events_on ? '' : '<a class="btn sm" href="#ajustes">Ligar</a>')}
      ${sum.unattributed ? check(false, `${num(sum.unattributed)} venda${sum.unattributed > 1 ? 's' : ''} sem atribuição`, `${money(sum.unattributed_amount)} fora do ROI`, '<button type="button" class="btn sm" data-tab="unattributed">Ver</button>') : check(true, 'Todas as vendas com campanha', 'nenhuma sem UTM no período')}
    </ul></div>`;
}

// Primeiro acesso: nenhum gateway e nenhuma venda
function vdFirst(st) {
  return `<div class="card vd-first"><div class="vd-first-h"><span class="vd-first-ico">${ic('link', 'lg')}</span><div><h2>Ligue seu gateway em 2 minutos</h2><p class="muted">Sem isso o Painel mostra só o gasto. Com isso, cada venda entra no ROI da campanha certa.</p></div></div>
    <ol class="vd-steps"><li class="${st.add ? 'done' : 'next'}"><span>1</span><div><b>Escolha o gateway</b><small>HubPay, Perfect Pay, Kiwify e outros</small></div></li><li><span>2</span><div><b>Copie o link que o Kardume gerar</b><small>um link por gateway, com segredo</small></div></li><li><span>3</span><div><b>Cole no gateway e faça uma venda de teste</b><small>ela aparece aqui em segundos</small></div></li></ol>
    ${vdAddForm([], st)}
    <p class="small faint vd-first-f">As vendas recebidas aparecem aqui, com produto, origem e campanha.</p></div>`;
}
