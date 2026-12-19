// letra da plataforma antes do nome (só em "Todas"): T = TikTok, M = Meta (conta act_)
const cpPlatTag = (r) => (/^act_/.test(String(r.advertiser_id)) ? '<span class="cp-tag m" title="Meta">M</span>' : '<span class="cp-tag" title="TikTok">T</span>');
// Kardume: tela "campanhas" (tabela de gestão: níveis BC/Conta/Campanha/Conjunto/Anúncio, busca, filtros, seleção em massa,
// orçamento num popover e colunas de ROI e lucro). Busca, filtro, ordem e página vêm prontos do servidor (/api/overview com limit).
// Usa o período e o filtro comuns de app-painel.js (PN). Colunas e tamanho da página ficam salvos por usuário (/api/prefs/campanhas).
const CP_COLS_KEY = 'kardume-campanhas-colunas';
const CP_EXTRA = [['cpa', 'CPA'], ['clicks', 'Cliques'], ['ctr', 'CTR'], ['impressions', 'Impressões']];
const CP_LEVELS = [['bc', 'BC'], ['account', 'Conta'], ['campaign', 'Campanha'], ['adgroup', 'Conjunto'], ['ad', 'Anúncio']];
const CP_WORD = { bc: ['BC', 'BCs'], account: ['conta', 'contas'], campaign: ['campanha', 'campanhas'], adgroup: ['conjunto', 'conjuntos'], ad: ['anúncio', 'anúncios'] };
const CP_SORTS = { name: 'nome', spend: 'gasto', sales: 'vendas', revenue: 'receita', roi: 'ROI', profit: 'lucro', cpa: 'CPA', clicks: 'cliques', ctr: 'CTR', impressions: 'impressões' };
const CP_SIZES = [25, 50, 100];
const cpManaged = (level) => level === 'campaign' || level === 'adgroup' || level === 'ad';
const cpHasBudget = (level) => level === 'campaign' || level === 'adgroup';
const cpFem = (level) => level === 'campaign' || level === 'account';

// Traduz as recusas mais comuns do TikTok ao mudar orçamento; o resto aparece como veio.
// Recusas do TikTok (em inglês) em português; o que não reconhece volta como veio. Usado também em app-lote.js.
const cpErrPt = (m) => {
  const t = String(m || 'erro');
  let r;
  if ((r = t.match(/budget\D*(?:must be )?(?:at least|no less than|not less than|minimum[^0-9]*)\s*([\d.,]+)\s*([A-Z]{3})?/i))) return `Orçamento abaixo do mínimo do TikTok (${r[1]}${r[2] ? ` ${r[2]}` : ''}).`;
  if (/budget.*(once|times|frequen|limit).*(day|today)|modif.*budget.*(times|limit)/i.test(t)) return 'O TikTok limita quantas vezes o orçamento muda por dia. Tente amanhã.';
  if (/budget.*(lower|less) than.*spen|spent/i.test(t)) return 'O orçamento novo é menor do que já foi gasto hoje.';
  if (/rate limit|too many|qps/i.test(t)) return 'O TikTok pediu para ir mais devagar. Tente de novo em instantes.';
  if (/access.?token|permission|unauthori/i.test(t)) return 'Sem permissão nesta conta. Reconecte em Conexões.';
  if (/(in|under|pending) review/i.test(t)) return 'Ainda em revisão no TikTok. Espere a aprovação e tente de novo.';
  if (/(advertiser|account).*(suspend|disabled|not active|inactive|frozen)/i.test(t)) return 'A conta está suspensa ou fora de uso no TikTok.';
  if (/insufficient|balance/i.test(t)) return 'Conta sem saldo no TikTok.';
  if (/has been deleted|already deleted|is deleted/i.test(t)) return 'Já foi apagado no TikTok.';
  if (/does not exist|not exist|not found/i.test(t)) return 'Não encontrado no TikTok (pode ter sido apagado).';
  if (/internal error|system error|system busy|timed? ?out|service unavailable/i.test(t)) return 'O TikTok ficou instável. Tente de novo em instantes.';
  return t;
};
// Preferências do usuário no servidor (cai para o navegador se o servidor não responder)
async function cpPrefs() {
  const R = ROUTES.campanhas;
  if (R.prefs) return R.prefs;
  let local = []; try { local = JSON.parse(localStorage.getItem(CP_COLS_KEY) || '[]'); } catch {}
  const srv = await api('GET', '/api/prefs/campanhas').catch(() => null);
  if (srv && Array.isArray(srv.cols)) R.prefs = srv;
  else { R.prefs = { cols: Array.isArray(local) ? local : [] }; if (srv && R.prefs.cols.length) api('PUT', '/api/prefs/campanhas', R.prefs).catch(() => {}); }
  return R.prefs;
}
function cpSavePrefs(patch) {
  const p = ROUTES.campanhas.prefs = { ...(ROUTES.campanhas.prefs || {}), ...patch };
  try { localStorage.setItem(CP_COLS_KEY, JSON.stringify(p.cols || [])); } catch {}
  api('PUT', '/api/prefs/campanhas', p).catch(() => toast('Erro: não deu para salvar a escolha no servidor'));
}
function cpQs(st, { limit, offset } = {}) {
  const p = new URLSearchParams({ from: PN.from, to: PN.to, level: st.level, limit: String(limit ?? st.size), offset: String(offset ?? st.page * st.size), sort: st.sort, dir: st.dir < 0 ? 'desc' : 'asc' });
  if (st.q.trim()) p.set('q', st.q.trim());
  if (cpManaged(st.level) && st.status !== 'all') p.set('status', st.status);
  if (st.camp) p.set('campaign_id', st.camp.id);
  if (st.grp && st.level === 'ad') p.set('adgroup_id', st.grp.id);
  return `/api/overview?${p}${pnScopeQs()}`;
}
const cpNum = (r) => ({ ...r, spend: Number(r.spend) || 0, revenue: Number(r.revenue) || 0, profit: Number(r.profit) || 0, sales: Number(r.sales) || 0 });
// Todas as linhas do filtro atual (para exportar ou selecionar tudo), de 500 em 500
async function cpAllRows(st, cap = 5000) {
  const out = [];
  for (let off = 0; off < cap; off += 500) {
    const d = await api('GET', cpQs(st, { limit: 500, offset: off }));
    out.push(...d.rows.map(cpNum));
    if (out.length >= d.total || !d.rows.length) break;
  }
  return out;
}

// Anúncio sem linhas: diz se o histórico de 30 dias por anúncio já foi recuperado (ad_history do /api/overview)
function cpAdEmpty(h) {
  const btn = '<button type="button" class="btn sm" data-l="adgroup">Ver por conjunto</button>';
  if (!h?.complete) return emptyState('activity', 'Sem gasto por anúncio no período', `Os últimos ${h?.days || 30} dias de cada conta estão sendo lidos do TikTok${h?.accounts ? ` (${num(h.done)} de ${num(h.accounts)} ${h.accounts === 1 ? 'conta' : 'contas'})` : ''}. Enquanto isso, veja por conjunto.`, btn);
  const lim = new Date(`${today()}T12:00:00Z`); lim.setUTCDate(lim.getUTCDate() - ((h.days || 30) - 1));
  if (PN.from < lim.toISOString().slice(0, 10)) return emptyState('activity', 'Sem gasto por anúncio no período', `O gasto por anúncio cobre os últimos ${h.days || 30} dias. Datas anteriores aparecem por campanha e conjunto.`, btn);
  return emptyState('activity', 'Sem gasto por anúncio no período', 'Nenhum anúncio gastou nessas datas.', btn);
}

ROUTES.campanhas = async (arg) => {
  pnInit();
  const st = ROUTES.campanhas.st ||= { level: 'campaign', q: '', status: 'all', sort: 'spend', dir: -1, page: 0, size: 25, sel: new Set(), selRows: new Map(), camp: null, grp: null };
  if (arg === 'semvenda') { st.level = 'campaign'; st.status = 'nosale'; st.page = 0; history.replaceState(null, '', '#campanhas'); }
  else if (arg === 'regra') { st.status = 'rule'; st.page = 0; history.replaceState(null, '', '#campanhas'); }
  const prefs = await cpPrefs();
  if (!st.sizeSet && CP_SIZES.includes(Number(prefs.size))) { st.size = Number(prefs.size); st.sizeSet = true; }
  const cols = Array.isArray(prefs.cols) ? prefs.cols : [];
  const conns0 = api('GET', '/api/connections').catch(() => ({ bcs: [], accounts: [] }));
  let d = await api('GET', cpQs(st));
  if (st.page > 0 && st.page * st.size >= d.total) { st.page = Math.max(0, Math.ceil(d.total / st.size) - 1); d = await api('GET', cpQs(st)); }
  const conns = await conns0;
  const manage = cpManaged(st.level), hasBud = cpHasBudget(st.level);
  const meta = d.rule?.min_roi || 2;
  const W = CP_WORD[st.level];
  const rows = d.rows.map(cpNum);
  const counts = d.counts || { all: d.total };
  const total = d.total, pages = Math.max(1, Math.ceil(total / st.size));
  const showAcc = st.level !== 'account' && st.level !== 'bc' && !PN.acc;
  const extra = CP_EXTRA.filter(([k]) => cols.includes(k));
  const sortTh = (k, l, n = true, help = '') => `<th class="${n ? 'n' : ''}${st.sort === k ? ' on' : ''}" aria-sort="${st.sort === k ? (st.dir < 0 ? 'descending' : 'ascending') : 'none'}"><button type="button" class="cp-sort" data-sort="${k}">${l}${st.sort === k ? pnIc(st.dir < 0 ? 'down' : 'up') : pnIc('caret')}</button>${help ? tip(help) : ''}</th>`;
  const tot = d.sum || { spend: 0, revenue: 0, sales: 0, clicks: 0, impressions: 0, budget: 0 };
  const allSel = rows.length && rows.every((r) => st.sel.has(String(r.id)));
  const someSel = rows.some((r) => st.sel.has(String(r.id)));
  const from = total ? st.page * st.size + 1 : 0, to = Math.min(total, st.page * st.size + rows.length);
  const fem = cpFem(st.level);
  const chips = [['all', fem ? 'Todas' : 'Todos'], ['on', fem ? 'Ligadas' : 'Ligados'], ['off', fem ? 'Pausadas' : 'Pausados'], ...(st.level === 'ad' ? [] : [['rule', 'Pela regra']]), ...(counts.nosale ? [['nosale', 'Sem venda']] : [])];
  const filtered = st.q.trim() || st.status !== 'all' || st.camp || st.grp;
  const levelTip = st.level === 'ad' ? tip('Gasto por anúncio lido do TikTok a cada 5 minutos. Vendas pelo ID do anúncio na UTM. Ligar e pausar valem na hora.') : '';

  view().innerHTML = `<div class="head"><div class="eyebrow">${ic('painel')}Visão geral</div><h1>Campanhas</h1>
    <span class="sub">Gasto, vendas, ROI e lucro de cada ${W[0]}${manage ? `, com ligar, pausar${hasBud ? ' e orçamento' : ''}` : ''}${tip('Ligar, pausar e mudar orçamento valem na hora no TikTok. O gasto é lido a cada minuto (por anúncio, a cada 5 minutos); o status e o orçamento, a cada 5 minutos.')}<span class="pn-sep"></span>${pnLive(d.totals.last_read, 'gasto lido')}</span>
    <div class="push">${pnPeriodHtml()}</div></div>
  <div class="pn-bar">${pnScopeHtml(conns)}<span class="pn-bar-r"><button type="button" class="btn sm" id="cpCsv">${ic('download')}Exportar CSV</button></span></div>
  <div class="card cp-card">
    <div class="cp-top"><div class="cp-title"><h2>Por ${W[0]}${levelTip}</h2><span class="cp-count mono">${num(total)}</span></div>
      <div class="cp-levels" role="tablist" aria-label="Nível">${CP_LEVELS.map(([k, l]) => `<button type="button" role="tab" aria-selected="${st.level === k}" class="${st.level === k ? 'on' : ''}" data-l="${k}">${l}</button>`).join('')}</div></div>
    <div class="cp-tools"><label class="cp-search">${ic('search')}<input id="cpQ" value="${esc(st.q)}" placeholder="Buscar ${W[0]}, conta ou ID" aria-label="Buscar"></label>
      ${manage ? `<div class="cp-chips" role="group" aria-label="Status">${chips.map(([k, l]) => `<button type="button" class="cp-chip${st.status === k ? ' on' : ''}${k === 'nosale' ? ' err' : ''}" data-st="${k}" aria-pressed="${st.status === k}">${l}<span class="mono">${num(counts[k] || 0)}</span></button>`).join('')}</div>` : ''}
      ${st.camp ? `<span class="chip">Campanha: ${esc(st.camp.name || '')}<button type="button" class="chip-x" id="cpCampX" aria-label="Tirar o filtro de campanha">${ic('x')}</button></span>` : ''}
      ${st.grp && st.level === 'ad' ? `<span class="chip">Conjunto: ${esc(st.grp.name || '')}<button type="button" class="chip-x" id="cpGrpX" aria-label="Tirar o filtro de conjunto">${ic('x')}</button></span>` : ''}
      <div class="cp-colwrap"><button type="button" class="btn sm" id="cpCols" aria-haspopup="true" aria-expanded="false">${pnIc('columns')}Colunas</button>
        <div class="pn-pop cp-colpop" id="cpColPop" hidden>${CP_EXTRA.map(([k, l]) => `<label class="inline"><input type="checkbox" data-col="${k}" ${cols.includes(k) ? 'checked' : ''}>${l}</label>`).join('')}<small class="faint cp-colnote">Fica salvo na sua conta</small></div></div></div>
    ${manage ? `<div class="cp-bulk${st.sel.size ? ' on' : ''}" id="cpBulk">${st.sel.size ? cpBulkHtml(st, W, total) : `${ic('check')}<span>Marque ${W[1]} para pausar, ligar${hasBud ? ' ou mudar o orçamento' : ''} de ${fem ? 'várias' : 'vários'} de uma vez.</span>`}</div>` : ''}
    ${rows.length ? `<table class="cp-table${manage ? ' managed' : ''}"><thead><tr>
      ${manage ? `<th class="cp-ck"><label class="cp-box"><input type="checkbox" id="cpAll" ${allSel ? 'checked' : ''} aria-label="Selecionar as linhas desta página"><i></i></label></th><th class="tg-h"><span class="sr">Ligado</span></th>` : ''}
      ${sortTh('name', 'Nome', false)}${manage ? `<th>Status</th>${hasBud ? `<th>Orçamento${tip('Clique no valor para mudar. Vale na hora no TikTok. A barra mostra quanto do orçamento de hoje já foi gasto.')}</th>` : ''}` : ''}${st.level === 'bc' ? '<th class="n">Contas</th>' : ''}
      ${sortTh('spend', 'Gasto')}${sortTh('sales', 'Vendas')}${sortTh('revenue', 'Receita')}${sortTh('roi', 'ROI', true, `Receita ÷ gasto. Verde a partir de ${num(meta, 2)}×, a meta da regra automática.`)}${sortTh('profit', 'Lucro')}
      ${extra.map(([k, l]) => sortTh(k, l)).join('')}</tr></thead>
      <tbody>${rows.map((r) => cpRow(r, st, { manage, hasBud, showAcc, meta, extra })).join('')}</tbody>
      <tfoot><tr>${manage ? '<td></td><td></td>' : ''}<td><b>Total · ${num(total)} ${total === 1 ? W[0] : W[1]}</b></td>${manage ? `<td></td>${hasBud ? `<td class="mono">${tot.budget ? `${money(tot.budget)}<small class="faint">/dia</small>` : ''}</td>` : ''}` : ''}${st.level === 'bc' ? '<td></td>' : ''}
        <td class="n">${money(tot.spend)}</td><td class="n">${num(tot.sales)}</td><td class="n">${money(tot.revenue)}</td><td class="n"><span class="roi ${tot.spend ? (tot.revenue / tot.spend >= meta ? 'ok' : 'err') : ''}">${tot.spend ? `${num(tot.revenue / tot.spend, 2)}×` : '—'}</span></td>
        <td class="n ${tot.revenue - tot.spend >= 0 ? 'ok-t' : 'err-t'}">${money(tot.revenue - tot.spend)}</td>${extra.map(([k]) => `<td class="n">${k === 'cpa' ? (tot.sales ? money(tot.spend / tot.sales) : '—') : k === 'ctr' ? (tot.impressions ? `${num((tot.clicks / tot.impressions) * 100, 2)}%` : '—') : num(k === 'clicks' ? tot.clicks : tot.impressions)}</td>`).join('')}</tr></tfoot></table>
      <div class="cp-cards">${rows.map((r) => cpCard(r, { manage, hasBud, meta })).join('')}</div>
      <div class="cp-foot"><span class="small faint">${num(from)}–${num(to)} de ${num(total)} · ordenado por ${CP_SORTS[st.sort] || 'gasto'}</span>
        <div class="cp-pager"><label class="cp-size"><span class="faint small">Por página</span><select id="cpSize" aria-label="Linhas por página">${CP_SIZES.map((n) => `<option value="${n}"${n === st.size ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
          ${pages > 1 ? `<span class="mono faint small">${st.page + 1}/${pages}</span><button type="button" class="btn icon sm" data-pg="-1" aria-label="Página anterior"${st.page ? '' : ' disabled'}>${ic('back')}</button><button type="button" class="btn icon sm" data-pg="1" aria-label="Próxima página"${st.page < pages - 1 ? '' : ' disabled'}>${ic('arrow')}</button>` : ''}</div></div>`
    : filtered && counts.all ? emptyState('search', 'Nada com esse filtro', 'Troque a busca ou o filtro de status.', '<button type="button" class="btn sm" id="cpReset">Limpar filtros</button>')
    : st.level === 'ad' ? cpAdEmpty(d.ad_history)
    : emptyState('activity', STATUS.accounts ? 'Sem gasto nem vendas no período' : 'Suas campanhas aparecem aqui', 'Com gasto, vendas, ROI e lucro de cada uma, e o botão para pausar ou ligar.', `<a class="btn primary" href="#massa">${ic('upload')}Subir em massa</a>`)}
  </div>`;
  if ($('#cpAll')) $('#cpAll').indeterminate = !allSel && someSel;

  const reload = (fn) => { fn(); route(); };
  pnBindPeriod(route); pnBindScope(route);
  $$('[data-l]').forEach((b) => (b.onclick = () => reload(() => { const to = b.dataset.l; st.level = to; st.sel.clear(); st.selRows.clear(); st.page = 0; st.camp = null; st.grp = null; if (!cpManaged(to) || (to === 'ad' && st.status === 'rule')) st.status = 'all'; })));
  $$('[data-st]').forEach((b) => (b.onclick = () => reload(() => { st.status = b.dataset.st; st.page = 0; })));
  $$('[data-sort]').forEach((b) => (b.onclick = () => reload(() => { const k = b.dataset.sort; if (st.sort === k) st.dir = -st.dir; else { st.sort = k; st.dir = k === 'name' ? 1 : -1; } st.page = 0; })));
  let tq; $('#cpQ').oninput = (e) => { clearTimeout(tq); tq = setTimeout(async () => { st.q = e.target.value; st.page = 0; const pos = e.target.selectionStart; await route(); const i = $('#cpQ'); if (i) { i.focus(); i.setSelectionRange(pos, pos); } }, 300); };
  $$('[data-pg]').forEach((b) => (b.onclick = () => reload(() => { st.page = Math.max(0, Math.min(pages - 1, st.page + Number(b.dataset.pg))); })));
  $('#cpSize') && ($('#cpSize').onchange = (e) => reload(() => { st.size = Number(e.target.value) || 25; st.page = 0; cpSavePrefs({ size: st.size }); }));
  $('#cpReset') && ($('#cpReset').onclick = () => reload(() => { st.q = ''; st.status = 'all'; st.camp = null; st.grp = null; st.page = 0; }));
  $('#cpCampX') && ($('#cpCampX').onclick = () => reload(() => { st.camp = null; st.grp = null; st.page = 0; }));
  $('#cpGrpX') && ($('#cpGrpX').onclick = () => reload(() => { st.grp = null; st.page = 0; }));
  const cpop = $('#cpColPop');
  $('#cpCols').onclick = (e) => { cpop.hidden = !cpop.hidden; e.currentTarget.setAttribute('aria-expanded', String(!cpop.hidden)); };
  $$('[data-col]').forEach((c) => (c.onchange = () => { cpSavePrefs({ cols: $$('[data-col]').filter((x) => x.checked).map((x) => x.dataset.col) }); route(); }));
  $('#cpCsv').onclick = (e) => run(e.currentTarget, async () => {
    const all = await cpAllRows(st);
    pnCsv(`${W[1]}-${PN.from}_${PN.to}.csv`, ['nome', 'conta', 'id', ...(st.level === 'ad' ? ['conjunto', 'campanha'] : []), 'status', 'orçamento', 'gasto', 'vendas', 'receita', 'ROI', 'lucro', 'cliques', 'impressões'],
      all.map((r) => [r.name || '', r.account || '', r.id || '', ...(st.level === 'ad' ? [r.adgroup_name || '', r.campaign_name || ''] : []), r.active === true ? 'ligado' : r.active === false ? 'pausado' : '', r.budget ?? '', r.spend, r.sales, r.revenue, r.roi != null ? Math.round(r.roi * 100) / 100 : '', Math.round(r.profit * 100) / 100, Number(r.clicks || 0), Number(r.impressions || 0)]));
  });
  $$('[data-ads]').forEach((b) => (b.onclick = () => reload(() => { const r = rows.find((x) => String(x.id) === b.dataset.ads); st.level = 'ad'; st.grp = { id: r.id, name: r.name }; st.status = 'all'; st.page = 0; st.sel.clear(); st.selRows.clear(); })));
  if (manage) cpBindManage(st, rows, total);
};

// Pausada pela regra: a campanha (ou conjunto) não gasta agora, mesmo com a campanha ligada
function cpHeld(r) { return !!(r.paused_by_rule && r.active === false || (r.rule_paused && r.rule_paused === r.groups)); }
function cpTgl(r, id) {
  const held = cpHeld(r), lbl = held ? 'Pausado pela regra' : r.active ? 'Pausar' : 'Ligar';
  return `<label class="tgl${held ? ' held' : ''}" title="${lbl}"><input type="checkbox" data-tg="${esc(id)}" data-adv="${esc(r.advertiser_id)}" data-name="${esc(r.name || id)}" ${r.active ? 'checked' : ''} aria-label="${held ? `${esc(r.name || id)}: pausado pela regra, ${r.active ? 'clique para pausar a campanha' : 'clique para ligar'}` : `${lbl} ${esc(r.name || id)}`}"><i>${held ? pnIc('zap') : ''}</i></label>`;
}
function cpStatus(r) {
  const lv = ROUTES.campanhas.st?.level, word = lv === 'campaign' ? 'a' : 'o';
  if (lv === 'ad' && /REJECT/i.test(r.secondary_status || '')) return pill('err', 'Reprovado');
  if (lv === 'ad' && /REVIEW|AUDIT/i.test(r.secondary_status || '')) return pill('warn', 'Em análise');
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
function cpRow(r, st, { manage, hasBud, showAcc, meta, extra }) {
  const id = String(r.id), sel = st.sel.has(id);
  const canTg = r.advertiser_id && r.active !== null && r.active !== undefined;
  return `<tr class="${manage && r.active === false ? 'off' : ''}${sel ? ' sel' : ''}">
    ${manage ? `<td class="cp-ck"><label class="cp-box"><input type="checkbox" data-sel="${esc(id)}" ${sel ? 'checked' : ''} aria-label="Selecionar ${esc(r.name || id)}"><i></i></label></td>
      <td class="tg-c">${canTg ? `${cpTgl(r, id)}` : ''}</td>` : ''}
    <td class="cp-name" title="ID ${esc(id)}"><b>${PN.plat === 'all' && r.advertiser_id ? cpPlatTag(r) : ''}${esc(r.name || (st.level === 'bc' ? 'BC' : 'Sem nome'))}</b>${cpSub(r, st, showAcc)}</td>
    ${manage ? `<td>${cpStatus(r)}</td>${hasBud ? `<td class="cp-budc">${cpBudget(r, st.level)}</td>` : ''}` : ''}${st.level === 'bc' ? `<td class="n">${num(r.accounts)}</td>` : ''}
    <td class="n dim">${money(r.spend, r.currency)}</td><td class="n dim">${num(r.sales)}${r.refunds ? ` <small class="faint" title="${num(r.refunds)} venda${r.refunds > 1 ? 's' : ''} reembolsada${r.refunds > 1 ? 's' : ''} no período, fora da receita">· ${num(r.refunds)} reemb.</small>` : ''}</td><td class="n dim">${money(r.revenue)}</td>
    <td class="n"><span class="roi ${r.roi === null ? '' : r.roi >= meta ? 'ok' : 'err'}">${r.roi === null ? '—' : `${num(r.roi, 2)}×`}</span></td>
    <td class="n dim ${r.profit >= 0 ? 'ok-t' : 'err-t'}">${r.profit < 0 ? '−' : ''}${money(Math.abs(r.profit))}</td>
    ${extra.map(([k]) => `<td class="n dim">${k === 'cpa' ? (r.cpa != null ? money(r.cpa) : '—') : k === 'ctr' ? (r.ctr != null ? `${num(r.ctr, 2)}%` : '—') : num(r[k])}</td>`).join('')}</tr>`;
}
// Linha de baixo do nome: conta, conjunto do anúncio, selo da regra e atalho para os anúncios do conjunto
function cpSub(r, st, showAcc) {
  const bits = [showAcc && r.account ? `<span>${esc(r.account)}</span>` : '', st.level === 'ad' && r.adgroup_name && !st.grp ? `<span title="Conjunto">${esc(r.adgroup_name)}</span>` : '',
    st.level === 'ad' ? (r.paused_by_rule ? `<span class="cp-rule">${pnIc('zap')}conjunto pausado pela regra</span>` : '') : cpRuleBadge(r, st.level), st.level === 'adgroup' ? `<button type="button" class="cp-drill" data-ads="${esc(r.id)}">Ver anúncios${ic('chevron')}</button>` : ''].filter(Boolean);
  return bits.length ? `<small>${bits.join('')}</small>` : '';
}
// Celular: cartões com chave, gasto, ROI e orçamento
function cpCard(r, { manage, hasBud, meta }) {
  const id = String(r.id), canTg = manage && r.advertiser_id && r.active !== null && r.active !== undefined;
  return `<div class="cp-mcard${r.active === false ? ' off' : ''}"><div class="cp-mtop">${canTg ? `${cpTgl(r, id)}` : ''}
    <div><b>${esc(r.name || 'Sem nome')}</b><small>${esc(r.account || '')}</small></div>${manage ? `<span class="push">${cpStatus(r)}</span>` : ''}</div>
    <div class="cp-mrow"><span>Gasto <b class="mono">${money(r.spend, r.currency)}</b></span><span>ROI <b class="mono ${r.roi == null ? '' : r.roi >= meta ? 'ok-t' : 'err-t'}">${r.roi == null ? '—' : `${num(r.roi, 2)}×`}</b></span>${hasBud ? `<span class="push">${cpBudget(r, ROUTES.campanhas.st.level)}</span>` : `<span class="push">Lucro <b class="mono ${r.profit >= 0 ? 'ok-t' : 'err-t'}">${money(r.profit)}</b></span>`}</div></div>`;
}
function cpBulkHtml(st, W, total) {
  const sel = [...st.selRows.values()], fem = cpFem(st.level);
  const spent = sel.reduce((a, r) => a + (Number(r.spend) || 0), 0);
  return `<span class="cp-bulk-l"><span class="cp-bulk-n mono">${sel.length}</span><b>${sel.length === 1 ? `1 ${W[0]} selecionad${fem ? 'a' : 'o'}` : `${sel.length} ${W[1]} selecionad${fem ? 'a' : 'o'}s`}</b><span class="faint">${money(spent)} gastos</span>
    ${total > sel.length && total <= 2000 ? `<button type="button" class="cp-drill" id="cpSelAll">Selecionar ${fem ? 'as' : 'os'} ${num(total)}</button>` : ''}</span>
    <span class="cp-bulk-r"><button type="button" class="btn sm danger" id="cpBPause">${ic('pause')}Pausar</button><button type="button" class="btn sm" id="cpBOn">${ic('play')}Ligar</button>
    ${cpHasBudget(st.level) ? `<button type="button" class="btn sm" id="cpBBud">${ic('pencil')}Ajustar orçamento</button>` : ''}<button type="button" class="btn sm ghost" id="cpBClear">${ic('x')}Limpar</button></span>`;
}

function cpBindManage(st, rows, total) {
  const level = st.level, nome = { campaign: 'campanha', adgroup: 'conjunto', ad: 'anúncio' }[level], a = level === 'campaign' ? 'a' : 'o', Nome = nome[0].toUpperCase() + nome.slice(1);
  const byId = (id) => rows.find((x) => String(x.id) === String(id)) || st.selRows.get(String(id));
  const mark = (r, on) => { const k = String(r.id); if (on) { st.sel.add(k); st.selRows.set(k, r); } else { st.sel.delete(k); st.selRows.delete(k); } };
  // seleção (vale entre páginas)
  $$('[data-sel]').forEach((c) => (c.onchange = () => { const r = byId(c.dataset.sel); if (r) mark(r, c.checked); route(); }));
  $('#cpAll') && ($('#cpAll').onchange = (e) => { rows.forEach((r) => mark(r, e.target.checked)); route(); });
  $('#cpSelAll') && ($('#cpSelAll').onclick = (e) => run(e.currentTarget, async () => { (await cpAllRows(st, 2000)).forEach((r) => mark(r, true)); route(); }));
  // ligar/pausar uma linha: ligar pede confirmação (volta a gastar); pausar tem "Desfazer"
  $$('[data-tg]').forEach((el) => (el.onchange = async () => {
    const on = el.checked, name = el.dataset.name, r = byId(el.dataset.tg);
    if (on && !(await confirmBox(`Ligar ${a === 'a' ? 'a' : 'o'} ${nome}?`, `<b>${esc(name)}</b> volta a entregar e a gastar no TikTok agora.`, 'Ligar'))) { el.checked = false; return; }
    el.disabled = true;
    try {
      await api('POST', '/api/status-update', { advertiser_id: el.dataset.adv, level, ids: [el.dataset.tg], status: on ? 'ENABLE' : 'DISABLE' });
      if (r) r.active = on;
      const msg = `${Nome} ${on ? 'ligad' : 'pausad'}${a}`;
      if (on) toast(msg);
      else toastUndo(msg, async () => { try { await api('POST', '/api/status-update', { advertiser_id: el.dataset.adv, level, ids: [el.dataset.tg], status: 'ENABLE' }); toast(`${Nome} religad${a}`); } catch (e) { toast(`Erro: ${cpErrPt(e.message)}`, 6000); } route(); });
      route();
    } catch (e) { el.checked = !on; el.disabled = false; toast(`Erro: ${cpErrPt(e.message)}`, 6000); }
  }));
  // orçamento numa linha: popover preso à célula
  $$('[data-bud]').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); const r = byId(b.dataset.bud); if (r) cpBudgetPop(b, r, level); }));
  $$('[data-ingroups]').forEach((b) => (b.onclick = () => { const r = byId(b.dataset.ingroups); st.level = 'adgroup'; st.camp = { id: r.id, name: r.name }; st.status = 'all'; st.page = 0; st.sel.clear(); st.selRows.clear(); route(); }));
  // ações em massa
  const picked = () => [...st.selRows.values()];
  $('#cpBClear') && ($('#cpBClear').onclick = () => { st.sel.clear(); st.selRows.clear(); route(); });
  $('#cpBPause') && ($('#cpBPause').onclick = async (e) => {
    const list = picked().filter((r) => r.active !== false);
    if (!list.length) return toast(`Erro: ${a === 'a' ? 'as' : 'os'} ${nome}s selecionad${a}s já estão pausad${a}s`);
    if (!(await confirmBox(`Pausar ${list.length} ${nome}${list.length > 1 ? 's' : ''}?`, `Param de entregar e de gastar no TikTok agora. Hoje ${list.length > 1 ? 'gastaram' : 'gastou'} ${money(list.reduce((x, r) => x + (r.spend_today || 0), 0))}.`, 'Pausar', true))) return;
    await run(e.currentTarget, async () => { const res = await pnSetStatus(level, list, false); cpReport(res, nome, a, 'pausad'); st.sel.clear(); st.selRows.clear(); route(); });
  });
  $('#cpBOn') && ($('#cpBOn').onclick = async (e) => {
    const list = picked().filter((r) => r.active !== true);
    if (!list.length) return toast(`Erro: ${a === 'a' ? 'as' : 'os'} ${nome}s selecionad${a}s já estão ligad${a}s`);
    const bud = list.reduce((x, r) => x + (r.budget && r.budget_mode !== 'BUDGET_MODE_TOTAL' ? Number(r.budget) : 0), 0);
    if (!(await confirmBox(`Ligar ${list.length} ${nome}${list.length > 1 ? 's' : ''}?`, `Voltam a entregar e a <b>gastar dinheiro</b> no TikTok agora.${bud ? ` Orçamento somado: ${money(bud)} por dia.` : ''}`, `Ligar ${list.length}`))) return;
    await run(e.currentTarget, async () => { const res = await pnSetStatus(level, list, true); cpReport(res, nome, a, 'ligad'); st.sel.clear(); st.selRows.clear(); route(); });
  });
  $('#cpBBud') && ($('#cpBBud').onclick = () => cpBulkBudget(picked(), level, st));
}
function cpReport(res, nome, a, verb) {
  if (res.ok) toast(`${res.ok} ${nome}${res.ok > 1 ? 's' : ''} ${verb}${a}${res.ok > 1 ? 's' : ''}`);
  if (res.errs.length) toast(`Erro: ${cpErrPt(res.errs[0])}`, 6000);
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
    await api('POST', '/api/budget-update', { advertiser_id: r.advertiser_id, level, id: r.id, budget: Math.round(v * 100) / 100 }).catch((e) => { throw new Error(cpErrPt(e.message)); });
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

// Orçamento em massa: mesmo percentual para todas as selecionadas que têm orçamento próprio.
// Vai num pedido só ao servidor; cada item volta com o próprio resultado, e a janela mostra o que falhou e por quê.
function cpBulkBudget(list, level, st) {
  const ok = list.filter((r) => r.advertiser_id && r.budget > 0 && !(level === 'campaign' && r.budget_on === 'adgroup') && !(level === 'adgroup' && r.budget_on === 'campaign'));
  const skip = list.length - ok.length;
  if (!ok.length) return toast('Erro: nenhuma das selecionadas tem orçamento próprio para mudar');
  modal(`Ajustar orçamento de ${ok.length}`, `<p class="muted small" style="margin:0 0 12px">Mesmo percentual para cada uma. ${skip ? `${skip} sem orçamento próprio fica${skip > 1 ? 'm' : ''} de fora.` : ''}</p>
    <div class="cp-pop-sc cp-bulk-sc">${[-20, -10, 10, 20, 30, 50].map((p) => `<button type="button" data-pct="${p}" class="${p === 20 ? 'on' : ''}">${p > 0 ? '+' : '−'}${Math.abs(p)}%</button>`).join('')}</div>
    <div class="cp-pop-warn" id="cpBW" hidden></div><ul class="cp-bulk-list" id="cpBL"></ul>`,
  `<button class="btn primary" id="cpBGo">Aplicar</button>`, (dlg) => {
    let pct = 20, done = false;
    const nv = (r) => Math.round(r.budget * (1 + pct / 100) * 100) / 100;
    const paint = () => {
      dlg.querySelectorAll('[data-pct]').forEach((b) => b.classList.toggle('on', Number(b.dataset.pct) === pct));
      const w = dlg.querySelector('#cpBW'); w.hidden = pct <= 30;
      w.innerHTML = `${ic('alert')}<span><b>Aumento de ${pct}% de uma vez.</b> Acima de 30% o TikTok pode reaprender a entrega.</span>`;
      dlg.querySelector('#cpBL').innerHTML = ok.slice(0, 8).map((r) => `<li><span>${esc(r.name || r.id)}</span><span class="mono">${money(r.budget, r.currency)} → <b>${money(nv(r), r.currency)}</b></span></li>`).join('') + (ok.length > 8 ? `<li class="faint">e mais ${ok.length - 8}</li>` : '');
      const add = ok.reduce((x, r) => x + r.budget * (pct / 100), 0);
      dlg.querySelector('#cpBGo').textContent = `Aplicar ${pct > 0 ? '+' : '−'}${Math.abs(pct)}%${add > 0 ? ` · +${money(add)}/dia` : ''}`;
    };
    dlg.querySelectorAll('[data-pct]').forEach((b) => (b.onclick = () => { if (!done) { pct = Number(b.dataset.pct); paint(); } }));
    dlg.querySelector('#cpBGo').onclick = (e) => {
      if (done) { dlg.close(); return; }
      run(e.currentTarget, async () => {
        const res = await api('POST', '/api/budget-update/bulk', { items: ok.map((r) => ({ advertiser_id: r.advertiser_id, level, id: r.id, budget: nv(r) })) });
        st.sel.clear(); st.selRows.clear();
        if (!res.failed) { dlg.close(); toast(`Orçamento atualizado em ${res.ok}`); route(); return; }
        // mostra item a item o que deu certo e o que o TikTok recusou
        done = true;
        const name = (x) => ok.find((r) => String(r.id) === String(x.id))?.name || x.id;
        dlg.querySelectorAll('.cp-bulk-sc, #cpBW').forEach((x) => (x.style.display = 'none'));
        dlg.querySelector('#cpBL').innerHTML = `<li class="cp-bres-h"><b>${res.ok} atualizad${res.ok === 1 ? 'o' : 'os'} · <span class="err-t">${res.failed} com erro</span></b></li>`
          + res.results.map((x) => `<li class="cp-bres ${x.ok ? 'ok' : 'err'}"><span>${ic(x.ok ? 'tick' : 'alert')}${esc(name(x))}</span><span class="${x.ok ? 'mono' : 'err-t small'}">${x.ok ? money(x.budget) : esc(cpErrPt(x.error))}</span></li>`).join('');
        const go = dlg.querySelector('#cpBGo'); setTimeout(() => { go.textContent = 'Fechar'; go.disabled = false; });
        dlg.addEventListener('close', () => route(), { once: true });
      });
    };
    paint();
  });
}
