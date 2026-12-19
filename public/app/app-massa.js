// Kardume: tela "Subir em massa" (assistente em 4 passos + lista de lotes).
// Carregado depois de app.js, app-ui.js e app-modelos.js (usa os ajudantes TPL_*); tudo no mesmo escopo global.

const MASSA_NEW = () => ({ step: 1, template_id: '', advertiser_ids: [], video_ids: [], campaigns_per_account: 1, adgroups_per_campaign: 1, ads_per_adgroup: 1, distribution: 'rotate', name: '', product: '' });
// Agrupa contas pelo BC (contas sem BC = cadastradas à mão)
function massaByBc(accounts, bcs) {
  const name = Object.fromEntries((bcs || []).map((b) => [b.bc_id, b.name || b.bc_id]));
  const map = new Map();
  for (const a of accounts) { const k = a.bc_id || ''; if (!map.has(k)) map.set(k, { bc_id: k, name: k ? (name[k] || k) : 'Contas sem BC', accounts: [] }); map.get(k).accounts.push(a); }
  return [...map.values()].sort((x, y) => (x.bc_id === '') - (y.bc_id === '') || x.name.localeCompare(y.name));
}
const accOk = (a) => a.status === 'STATUS_ENABLE' || (a.status === 'MANUAL');
// conta da Meta: situação em palavras vem do servidor (sem pagamento, desativada...)
const msMetaAcc = (a) => ({ advertiser_id: a.account_id, name: a.name, status: a.usable ? 'STATUS_ENABLE' : 'META_OFF', meta_label: a.status_label, currency: a.currency, bc_id: a.business_id || '', balance: null, connection_id: a.connection_id, enabled: a.enabled });
// tipo do modelo em palavras (TikTok ou Meta)
const msKind = (t) => (t?.platform === 'meta' ? `Meta · catálogo ${t.config?.mode === 'manual' ? 'manual' : 'Advantage+'}` : tplKindShort(t.kind));
const accState = (a) => a.meta_label && a.status !== 'STATUS_ENABLE' ? ['warn', a.meta_label] : (a.status === 'STATUS_ENABLE' ? ['ok', 'ativa'] : a.status === 'MANUAL' ? ['off', 'só planilha'] : a.status === 'STATUS_LIMIT' ? ['err', 'suspensa'] : ['warn', String(a.status || '?').replace('STATUS_', '').toLowerCase()]);
const fmtSize = (b) => (!b ? '' : b >= 1e9 ? `${num(b / 1e9, 1)} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`);
const fmtDur = (s) => (s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '');
const batchState = (b) => (b.status === 'running' ? 'run' : b.status === 'canceled' ? 'cancel' : b.activated_at && !b.paused_at ? 'active' : b.paused_at ? 'wait' : b.errors ? 'err' : b.status === 'error' ? 'err' : 'wait');
// parte do lote ligada e parte pausada (status das campanhas lido do TikTok a cada 5 min)
const lotPartial = (b) => b.activated_at && !b.paused_at && b.camps_known > 0 && b.camps_on > 0 && b.camps_on < b.camps_known;
const batchTag = (b) => (batchState(b) === 'active' && lotPartial(b) ? pill('warn', `${b.camps_on} de ${b.camps_known} ligadas`) : { run: '<span class="pill info live"><i></i>Subindo</span>', active: pill('ok', 'Ativado'), err: pill('err', 'Com erros'), wait: pill('off', 'Pausado'), cancel: pill('off', 'Cancelado') }[batchState(b)]);

// Contas do plano: o que vai ser criado com as escolhas atuais (espelha planBatch)
function massaCount(w, tpl, nAcc, nVid) {
  const manual = tpl ? tplKind(tpl.kind).manual : true, cbo = tpl ? tplCbo(tpl.kind, tpl.config) : false;
  const campaigns = nAcc * w.campaigns_per_account, adgroups = campaigns * w.adgroups_per_campaign;
  const perGroup = tpl && tplKind(tpl.kind).generated ? 1 : manual ? (w.distribution === 'all' ? nVid : w.ads_per_adgroup) : 1;
  const budget = Number(tpl?.config?.budget?.amount) || 0;
  const perCampaign = cbo ? budget : budget * w.adgroups_per_campaign;
  return { campaigns, adgroups, ads: adgroups * perGroup, perGroup, perCampaign, daily: perCampaign * campaigns, cbo, manual, budget };
}

ROUTES.massa = async () => {
  const qs = new URLSearchParams(location.hash.split('?')[1] || '');
  const meta = PLAT() === 'meta';
  const [tplsAll, conns0, videos, batchesAll, md] = await Promise.all([api('GET', '/api/templates'), api('GET', '/api/connections'), api('GET', '/api/videos'), api('GET', '/api/batches'), meta ? api('GET', '/api/meta') : null]);
  // só o que é da plataforma escolhida no menu
  const tpls = tplsAll.filter((t) => (t.platform || 'tiktok') === PLAT());
  const batches = batchesAll.filter((b) => (b.platform || 'tiktok') === PLAT());
  const conns = meta ? { accounts: md.accounts.map(msMetaAcc), bcs: md.connections.map((c) => ({ bc_id: c.business_id || '', name: c.business_name || 'Portfólio' })), plan: null } : conns0;
  const BCW = meta ? ['portfólio', 'portfólios'] : ['BC', 'BCs'];
  if (ROUTES.massa.w && ROUTES.massa.w.plat !== PLAT()) ROUTES.massa.w = null; // trocou de plataforma: assistente do zero
  const w = ROUTES.massa.w ||= { ...MASSA_NEW(), plat: PLAT() };
  if (qs.get('modelo')) { w.template_id = qs.get('modelo'); if (w.step === 1) w.step = 2; history.replaceState(null, '', '#massa'); }
  // "Usar em lote" (Criativos) abre #massa?videos=id1,id2: já chegam marcados, na ordem do link
  if (qs.get('videos')) { w.video_ids = [...new Set(qs.get('videos').split(',').map(Number).filter((n) => n > 0))]; history.replaceState(null, '', '#massa'); if (w.step > 1 && w.advertiser_ids.length) w.step = 3; }
  const accounts = conns.accounts.filter((a) => a.enabled);
  const tpl = tpls.find((t) => String(t.id) === String(w.template_id));
  if (!tpl && w.step > 1) w.step = 1;
  const vidOk = new Set(videos.map((v) => v.id));
  w.video_ids = w.video_ids.filter((id) => vidOk.has(id));
  const accIds = new Set(accounts.map((a) => a.advertiser_id));
  w.advertiser_ids = w.advertiser_ids.filter((id) => accIds.has(id));
  const bcCount = new Set(accounts.filter((a) => w.advertiser_ids.includes(a.advertiser_id)).map((a) => a.bc_id || '')).size;
  const C = massaCount(w, tpl, w.advertiser_ids.length, w.video_ids.length);
  const gen = !!tpl && (tpl.platform === 'meta' || tplKind(tpl.kind).generated); // anúncio de catálogo: o vídeo de cada produto
  const steps = [
    ['Modelo', tpl ? `${esc(tpl.name)} · ${money(tpl.config?.budget?.amount)}/dia` : `Escolha 1 de ${tpls.length} modelo${tpls.length === 1 ? '' : 's'}`],
    ['Contas', w.advertiser_ids.length ? `${w.advertiser_ids.length} conta${w.advertiser_ids.length === 1 ? '' : 's'} · ${bcCount} ${BCW[bcCount === 1 ? 0 : 1]}` : 'Ainda não escolhido'],
    gen ? ['Quantidade', w.advertiser_ids.length ? `${num(C.campaigns)} campanha${C.campaigns === 1 ? '' : 's'} de catálogo · 1 anúncio por produto` : 'Ainda não escolhido']
      : ['Vídeos e quantidade', w.video_ids.length ? `${w.video_ids.length} vídeo${w.video_ids.length === 1 ? '' : 's'} · ${num(C.ads)} anúncio${C.ads === 1 ? '' : 's'}` : 'Ainda não escolhido'],
    ['Revisão', w.step === 4 ? 'Confira e crie' : 'Custo, nomes e avisos'],
  ];
  const canGo = (n) => n === 1 || (n === 2 && tpl) || (n === 3 && tpl && w.advertiser_ids.length) || (n === 4 && tpl && w.advertiser_ids.length && (gen || w.video_ids.length));
  view().innerHTML = `<div class="head"><div class="eyebrow">${ic('massa')}Anúncios</div><h1>Subir em massa</h1>
    <span class="ms-paused">${pill('ok', 'Tudo nasce pausado')}${tip(`Campanhas, conjuntos e anúncios são criados pausados. Nada gasta até você clicar em Ativar na página do lote, depois da revisão ${PW('do')}.`)}</span>
    ${w.step === 1 ? '<span class="sub">Um modelo, várias contas, todos os vídeos. Em 4 passos.</span>' : ''}
    <div class="push">${w.step === 1 ? `<a class="btn" href="#modelos">${ic('modelos')}Gerenciar modelos</a>` : `<button class="btn" id="quit">${ic('x')}Sair do assistente</button>`}</div></div>
  <nav class="ms-steps" aria-label="Passos">${steps.map(([l, s], i) => { const n = i + 1, st = w.step === n ? 'on' : w.step > n ? 'done' : ''; return `<button type="button" class="${st}" data-step="${n}"${canGo(n) && n !== w.step ? '' : ' disabled'}${st === 'on' ? ' aria-current="step"' : ''}><span class="ms-n">${st === 'done' ? ic('tick') : n}</span><span class="ms-t"><b>${l}</b><small>${s}</small></span></button>${n < 4 ? `<i class="ms-arrow">${ic('chevron')}</i>` : ''}`; }).join('')}</nav>
  <div id="wiz"></div>
  ${w.step === 1 ? '<section id="lotes"></section>' : ''}`;
  $$('[data-step]').forEach((b) => (b.onclick = () => { w.step = Number(b.dataset.step); route(); }));
  $('#quit') && ($('#quit').onclick = () => { ROUTES.massa.w = null; route(); });
  const wiz = $('#wiz');
  const go = (n) => { w.step = n; route(); };
  const foot = (left, back, nextLabel, why = '') => `<div class="ms-foot">${left}<div class="push">${back ? `<button class="btn" id="back">${ic('back')}Voltar</button>` : ''}<span class="ms-why small" id="why">${why}</span><button class="btn primary" id="next"${why ? ' disabled' : ''}>${nextLabel}${ic('arrow')}</button></div></div>`;
  const bindBack = () => { $('#back') && ($('#back').onclick = () => go(w.step - 1)); };

  /* ---------- Passo 1: modelo ---------- */
  if (w.step === 1) {
    if (!tpls.length) {
      wiz.innerHTML = meta && !md.connections.length ? `<div class="card ms-first"><span class="ms-first-ico">${ic('conexoes', 'lg')}</span><h2>Conecte a Meta primeiro</h2><p class="muted">Para subir na Meta, o Kardume precisa do portfólio com as contas, a Página e o pixel.</p><a class="btn primary" href="#conexoes">${ic('link')}Ir para Conexões</a></div>`
        : `<div class="card ms-first"><span class="ms-first-ico">${ic('modelos', 'lg')}</span><h2>Primeiro, um modelo${meta ? ' da Meta' : ''}</h2><p class="muted">O modelo guarda orçamento, público, textos e link. Depois você só escolhe as contas e os vídeos.</p>
        <ul class="ms-ticks"><li>${ic('tick')}Pontos de partida prontos: site ou catálogo</li><li>${ic('tick')}Use em quantos lotes quiser</li></ul><a class="btn primary" href="#modelos/novo">${ic('plus')}Criar modelo</a></div>`;
    } else {
      const st = ROUTES.massa.st1 ||= { q: '', f: 'all' };
      const n = { all: tpls.length, site: tpls.filter((t) => !tplKind(t.kind).catalog).length, cat: tpls.filter((t) => tplKind(t.kind).catalog).length };
      wiz.innerHTML = `<div class="card ms-card"><div class="ms-ch"><div><h2>Escolha o modelo${tip('Os lotes herdam tudo do modelo: orçamento, público, textos e link. Aqui você só escolhe contas e vídeos.')}</h2><p class="muted small">Os lotes herdam tudo do modelo. Você só escolhe contas e vídeos.</p></div>
        <div class="push"><label class="tpl-search ms-q">${ic('search')}<input id="tq1" type="search" placeholder="Buscar modelo" value="${esc(st.q)}" aria-label="Buscar modelo"></label>${seg('tf1', [['all', `Todos <span class="n">${n.all}</span>`], ['site', `Site <span class="n">${n.site}</span>`], ['cat', `Catálogo <span class="n">${n.cat}</span>`]], st.f)}</div></div>
        <div class="ms-tpls" id="tgrid" role="radiogroup" aria-label="Modelos"></div>
        <div id="f1"></div></div>`;
      const drawGrid = () => {
        const q = fold(st.q);
        const rows = tpls.filter((t) => (st.f === 'all' || (st.f === 'cat') === tplKind(t.kind).catalog) && (!q || fold(`${t.name} ${t.config?.product}`).includes(q)));
        $('#tgrid').innerHTML = rows.map((t) => { const c = t.config || {}, k = tplKind(t.kind), on = String(t.id) === String(w.template_id);
          return `<button type="button" role="radio" aria-checked="${on}" class="opt-card ms-tpl${on ? ' on' : ''}" data-tpl="${t.id}"><span class="ms-tpl-k"><span class="tpl-ico sm">${ic(k.catalog || t.platform === 'meta' ? 'catalogos' : 'globe')}</span>${esc(msKind(t))}</span><span class="radio"></span>
            <b class="ms-tpl-n">${esc(t.name)}</b><span class="ms-tpl-b"><span class="mono">${money(c.budget?.amount)}</span><small>/dia ${tplBudgetLabel(t.kind, c)}</small></span>
            <span class="ms-tpl-chips">${t.platform === 'meta' ? `<span>${esc(mtAudience(c))}</span><span>${esc(c.page_name || 'Página')}</span>` : `<span>${esc((c.targeting?.location_ids?.length ? c.targeting.location_ids : ['3469034']).map((id) => tplCountry(id)?.[1] || id).join(', '))}</span><span>${esc(tplAgeText(c.targeting?.age_groups))}</span><span>${esc(tplEvent(c.optimization_event))}</span>`}</span>
            <span class="ms-tpl-name"><small>Nome das campanhas</small><code class="mono">${esc(tplNames(c, { lote: (batches[0]?.id || 0) + 1 }).campaign)}</code></span>
            <span class="ms-tpl-f"><span>${t.uses ? `Usado em ${t.uses} lote${t.uses === 1 ? '' : 's'}` : 'Nunca usado'}</span><span>editado ${new Date(t.updated_at).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}</span></span></button>`; }).join('')
          + `<a class="tpl-new ms-new" href="#modelos/novo"><span>${ic('plus')}</span><b>Novo modelo</b><small>Leva uns 3 minutos</small></a>`;
        const t = tpls.find((x) => String(x.id) === String(w.template_id));
        $('#f1').innerHTML = foot(t ? `<span class="ms-sel">Selecionado <b>${esc(t.name)}</b><span class="mono">${money(t.config?.budget?.amount)}/dia ${t.platform === 'meta' ? 'por conjunto' : tplBudgetLabel(t.kind, t.config)}</span><span>${esc(msKind(t))}</span></span>` : '<span class="ms-sel muted">Nenhum modelo escolhido</span>', false, 'Continuar para contas', t ? '' : 'Escolha um modelo');
        $('#next').onclick = () => go(2);
      };
      drawGrid();
      $('#tgrid').onclick = (e) => { const b = e.target.closest('[data-tpl]'); if (!b) return; w.template_id = b.dataset.tpl; drawGrid(); };
      $('#tgrid').ondblclick = (e) => { if (e.target.closest('[data-tpl]')) go(2); };
      $('#tq1').oninput = (e) => { st.q = e.target.value; drawGrid(); };
      $('#tf1').onchange = () => { st.f = segValue($('#tf1')); drawGrid(); };
    }
    drawLotes(batches);
    return;
  }

  /* ---------- Passo 2: contas ---------- */
  if (w.step === 2) {
    const st = ROUTES.massa.st2 ||= { q: '', f: 'all', closed: {} };
    const groups = massaByBc(accounts, conns.bcs);
    const selectable = (a) => accOk(a);
    const perAccDay = C.perCampaign * w.campaigns_per_account;
    const lowBal = (a) => a.balance != null && Number(a.balance) < perAccDay && perAccDay > 0;
    const problem = (a) => !selectable(a) || lowBal(a) || a.status === 'MANUAL';
    const nActive = accounts.filter(selectable).length;
    wiz.innerHTML = `<div class="ms-2col"><div class="card ms-card"><div class="ms-ch"><div><h2>Em quais contas?${tip('Cada conta marcada recebe as campanhas deste lote. Conta suspensa não pode receber campanhas.')}</h2><p class="muted small">${accounts.length} conta${accounts.length === 1 ? '' : 's'} em ${groups.length} ${meta ? (groups.length === 1 ? 'portfólio' : 'portfólios') : `Business Center${groups.length === 1 ? '' : 's'}`}. Só contas ativas${meta ? ' e com forma de pagamento' : ''} podem receber campanhas.</p></div></div>
        ${accounts.length ? `<div class="ms-tools"><label class="tpl-search ms-q">${ic('search')}<input id="aq" type="search" placeholder="Buscar conta ou ID" value="${esc(st.q)}" aria-label="Buscar conta"></label><span id="af"></span></div>
        <div class="row ms-acts"><button class="btn sm" id="all">${ic('tick')}Marcar todas as ativas</button><button class="btn sm ghost" id="none">Limpar</button></div>
        <div id="bcs"></div>` : emptyState('users', 'Nenhuma conta em uso', 'Escolha as contas que o Kardume pode usar em Conexões.', `<a class="btn primary" href="#conexoes">${ic('conexoes')}Ir para Conexões</a>`)}
        <div id="f2"></div></div>
      <aside class="ms-side" id="sel2"></aside></div>`;
    const sel = new Set(w.advertiser_ids);
    const order = () => { w.advertiser_ids = accounts.filter((a) => sel.has(a.advertiser_id)).map((a) => a.advertiser_id); };
    const draw = () => {
      const q = fold(st.q);
      const nSel = sel.size, nProb = accounts.filter(problem).length;
      if ($('#af')) $('#af').innerHTML = seg('af2', [['all', `Todas <span class="n">${accounts.length}</span>`], ['sel', `Marcadas <span class="n">${nSel}</span>`], ['prob', `Com problema <span class="n">${nProb}</span>`]], st.f);
      if ($('#bcs')) $('#bcs').innerHTML = groups.map((g) => {
        const list = g.accounts.filter((a) => (!q || fold(`${a.name} ${a.advertiser_id}`).includes(q)) && (st.f === 'all' || (st.f === 'sel' ? sel.has(a.advertiser_id) : problem(a))));
        if (!list.length) return '';
        const avail = g.accounts.filter(selectable), on = avail.filter((a) => sel.has(a.advertiser_id)).length;
        const tri = on === 0 ? 'none' : on === avail.length ? 'all' : 'some', closed = st.closed[g.bc_id];
        return `<div class="ms-bc${closed ? ' closed' : ''}" data-bcg="${esc(g.bc_id)}"><div class="ms-bc-h"><button type="button" class="ms-tri ${tri}" data-bctog aria-label="${tri === 'all' ? 'Desmarcar' : 'Marcar'} ${esc(g.name)}"></button><div class="ms-bc-t"><b>${esc(g.name)}</b><small class="mono">${on} de ${avail.length} marcada${avail.length === 1 ? '' : 's'}</small></div>
          <span class="ms-mini"><i style="width:${avail.length ? (100 * on) / avail.length : 0}%"></i></span><button type="button" class="btn sm ghost" data-bctog>${tri === 'all' ? `Desmarcar este ${BCW[0]}` : `Marcar este ${BCW[0]}`}</button><button type="button" class="btn icon ghost sm ms-col" data-bccol aria-label="${closed ? 'Abrir' : 'Recolher'} grupo">${ic('down')}</button></div>
          <div class="ms-accs">${list.map((a) => { const [k, l] = accState(a), on2 = sel.has(a.advertiser_id), dis = !selectable(a);
            return `<button type="button" class="ms-acc${on2 ? ' on' : ''}${dis ? ' off' : ''}" data-acc="${esc(a.advertiser_id)}"${dis ? ' aria-disabled="true"' : ''} aria-pressed="${on2}"><span class="tpl-ck"></span><span class="ms-acc-t"><b>${esc(a.name)}<em class="ms-st ${k}"><i></i>${l}</em></b><small class="mono">${esc(a.advertiser_id)} · ${esc(a.currency || '—')}</small></span>
              <span class="ms-bal">${a.meta_label && dis ? tip(`${a.meta_label}: fica de fora deste lote. Resolva no Gerenciador de Anúncios da Meta e clique em Atualizar em Conexões.`) : ''}${a.balance != null ? `<small>Saldo</small><span class="mono${lowBal(a) ? ' err-t' : ''}">${money(a.balance, a.currency)}</span>` : ''}${dis && !a.meta_label ? tip(a.status === 'STATUS_LIMIT' ? `Conta suspensa ${PW('pelo')}: fica de fora deste lote. Resolva no Gerenciador ${PW('do')} e clique em Sincronizar em Conexões.` : `Esta conta não está ativa ${PW('no')} e fica de fora deste lote.`) : ''}</span></button>`; }).join('')}</div></div>`;
      }).join('') || `<div class="tpl-none">${ic('search')}<div><b>Nenhuma conta encontrada</b><small>Tente outro nome ou ID</small></div></div>`;
      // painel lateral
      const chosen = accounts.filter((a) => sel.has(a.advertiser_id));
      const lim = conns.plan || {};
      const curr = [...new Set(chosen.map((a) => a.currency || '?'))];
      const warn = [
        ...accounts.filter((a) => a.status === 'STATUS_LIMIT').slice(0, 3).map((a) => [ic('alert'), `<b>${esc(a.name)}</b> está suspensa e fica de fora.`]),
        ...chosen.filter(lowBal).slice(0, 3).map((a) => [ic('wallet'), `<b>${esc(a.name)}</b> tem ${money(a.balance, a.currency)} de saldo: menos de 1 dia de orçamento.`]),
        ...chosen.filter((a) => a.status === 'MANUAL' || !a.connection_id).slice(0, 3).map((a) => [ic('file'), `<b>${esc(a.name)}</b> foi adicionada à mão: só entra na planilha, não ${PW('no')}.`]),
        ...(chosen.length && curr.length === 1 ? [[ic('tick'), `Todas em <b>${esc(curr[0])}</b>: o orçamento soma numa moeda só.`]] : curr.length > 1 ? [[ic('coins'), `Moedas diferentes (${esc(curr.join(', '))}): o custo aparece separado por moeda.`]] : []),
      ];
      $('#sel2').innerHTML = `<div class="card"><div class="ms-sel-h"><h2>Seleção</h2>${chosen.length ? `<span class="pill">${bcCountOf(chosen)} BC${bcCountOf(chosen) === 1 ? '' : 's'} · ${esc(curr.join(', '))}</span>` : ''}</div>
        <div class="ms-big"><b>${chosen.length}</b><span class="muted">de ${nActive} conta${nActive === 1 ? '' : 's'} ativa${nActive === 1 ? '' : 's'}</span></div>
        ${groups.map((g) => { const av = g.accounts.filter(selectable), on = av.filter((a) => sel.has(a.advertiser_id)).length; return `<div class="ms-bcbar"><span>${esc(g.name)}</span><span class="mono">${on}/${av.length}</span><i><b style="width:${av.length ? (100 * on) / av.length : 0}%"></b></i></div>`; }).join('')}
        ${chosen.length ? `<p class="faint small ms-lbl">Contas marcadas</p><div class="ms-chips">${chosen.slice(0, 24).map((a) => `<span class="mono" title="${esc(a.name)}">${esc(a.name.length > 12 ? `${a.name.slice(0, 11)}…` : a.name)}</span>`).join('')}${chosen.length > 24 ? `<span class="mono">+${chosen.length - 24}</span>` : ''}</div>` : ''}</div>
        ${lim.accounts_limit ? `<div class="card"><h2 class="ms-h3">Limite do plano ${esc(lim.name || '')}${tip('O limite vale para as contas em uso no Kardume (ligadas em Conexões), não para cada lote.')}</h2><div class="ms-lim"><span class="mono">${lim.accounts_in_use} / ${lim.accounts_limit} contas em uso</span><span class="faint small">${Math.max(0, lim.accounts_limit - lim.accounts_in_use)} livres</span></div><div class="ms-mini wide"><i style="width:${Math.min(100, (100 * lim.accounts_in_use) / lim.accounts_limit)}%"></i></div><a class="ms-link" href="#conexoes">Usar mais contas em Conexões${ic('arrow')}</a></div>` : ''}
        ${warn.length ? `<div class="card"><h2 class="ms-h3">Atenção</h2><ul class="ms-warn">${warn.map(([i, t]) => `<li>${i}<span>${t}</span></li>`).join('')}</ul></div>` : ''}`;
      if ($('#f2')) { $('#f2').innerHTML = foot(`<span class="ms-sel">${chosen.length ? `<b>${chosen.length} conta${chosen.length === 1 ? '' : 's'}</b><span>${bcCountOf(chosen)} BC${bcCountOf(chosen) === 1 ? '' : 's'}</span>` : '<span class="muted">Nenhuma conta marcada</span>'}</span>`, true, gen ? 'Continuar para quantidade' : 'Continuar para vídeos', chosen.length ? '' : 'Marque ao menos uma conta'); bindBack(); $('#next').onclick = () => { order(); go(3); }; }
    };
    const bcCountOf = (list) => new Set(list.map((a) => a.bc_id || '')).size;
    draw();
    wiz.addEventListener('click', (e) => {
      const a = e.target.closest('[data-acc]'), t = e.target.closest('[data-bctog]'), c = e.target.closest('[data-bccol]');
      if (e.target.closest('.tip')) return;
      if (a) { if (a.getAttribute('aria-disabled')) return; const id = a.dataset.acc; sel.has(id) ? sel.delete(id) : sel.add(id); }
      else if (t) { const g = groups.find((x) => x.bc_id === t.closest('[data-bcg]').dataset.bcg); const av = g.accounts.filter(selectable); const all = av.every((x) => sel.has(x.advertiser_id)); av.forEach((x) => (all ? sel.delete(x.advertiser_id) : sel.add(x.advertiser_id))); }
      else if (c) { const k = c.closest('[data-bcg]').dataset.bcg; st.closed[k] = !st.closed[k]; }
      else if (e.target.closest('#all')) accounts.filter(selectable).forEach((x) => sel.add(x.advertiser_id));
      else if (e.target.closest('#none')) sel.clear();
      else return;
      order(); draw();
    });
    wiz.addEventListener('change', (e) => { if (e.target.id === 'af2') { st.f = segValue(e.target); draw(); } });
    $('#aq') && ($('#aq').oninput = (e) => { st.q = e.target.value; draw(); });
    return;
  }

  /* ---------- Passo 3: vídeos e quantidade ---------- */
  if (w.step === 3) {
    const st = ROUTES.massa.st3 ||= { q: '', f: 'all', all: false };
    const nAcc = w.advertiser_ids.length;
    const isNew = (v) => !(v.uploads || []).some((u) => w.advertiser_ids.includes(u.advertiser_id) || u.status === 'done');
    if (gen) w.video_ids = [];
    wiz.innerHTML = `${gen ? `<div class="card ms-card ms-gen"><div class="ms-ch"><div><h2>Criativos: o vídeo de cada produto${tip('No anúncio de catálogo, cada produto da planilha vira um anúncio com o vídeo dele (coluna video_link) e ligado a ele no catálogo. O clique leva ao link do produto. Produto sem vídeo fica de fora.')}</h2>
      <p class="muted small">1 anúncio por produto do catálogo do modelo, com o vídeo da coluna <span class="mono">video_link</span>. Produto sem vídeo fica de fora.</p></div><div class="push"><a class="btn" href="#catalogos/${encodeURIComponent(tpl.config?.catalog?.catalog_id || '')}">${ic('catalogos')}Ver catálogo</a></div></div></div>` : `<div class="card ms-card"><div class="ms-ch"><div><h2>Quais vídeos?${tip('A ordem em que você marca é a ordem do rodízio: o 1º vídeo vai para o 1º conjunto, e assim por diante.')}</h2><p class="muted small">A ordem em que você marca é a ordem do rodízio.</p></div><div class="push"><a class="btn" href="#criativos">${ic('plus')}Adicionar vídeos</a></div></div>
      ${videos.length ? `<div class="ms-tools"><label class="tpl-search ms-q">${ic('search')}<input id="vq" type="search" placeholder="Buscar vídeo" value="${esc(st.q)}" aria-label="Buscar vídeo"></label><span id="vf"></span><div class="push"><button class="btn sm" id="vall"></button><button class="btn sm ghost" id="vnone">Limpar</button></div></div>
      <div class="ms-vids" id="vgrid"></div><div class="ms-vfoot" id="vmore"></div>` : emptyState('video', 'Nenhum vídeo ainda', 'Adicione os vídeos em Criativos (por link ou enviando o arquivo).', `<a class="btn primary" href="#criativos">${ic('plus')}Adicionar vídeos</a>`)}</div>`}
    <div class="ms-2col q${gen ? ' gen' : ''}"><div class="card ms-card"><h2>Quantidade${tip('Quantas campanhas em cada conta e quantos conjuntos em cada campanha.')}</h2>
        <div class="ms-pre ms-novid"><span class="muted small">Atalhos</span><div class="pchips">${[['all', 'Todos juntos'], ['hooks', 'Teste de ganchos'], ['vol', 'Volume']].map(([k, l]) => `<button type="button" class="pchip" data-pre="${k}">${l}</button>`).join('')}</div></div>
        <div class="ms-qrow"><span>Campanhas por conta${tip('De 1 a 500 campanhas em cada conta marcada.')}</span>${stepper('cpa', w.campaigns_per_account, { min: 1, max: 500, label: 'Campanhas por conta' })}</div>
        <div class="ms-qrow"><span>Conjuntos por campanha${tip('De 1 a 50 conjuntos em cada campanha.')}</span>${stepper('apc', w.adgroups_per_campaign, { min: 1, max: 50, label: 'Conjuntos por campanha' })}</div>
        <div class="ms-qcol ms-novid"><span>Como espalhar os vídeos${tip('Rodízio: poucos vídeos por conjunto, girando na ordem marcada. Todos em cada conjunto: cada conjunto recebe todos os vídeos marcados.')}</span><div class="ms-dist">
          <button type="button" class="opt-card" data-dist="rotate"><span><b>Rodízio</b><small>Poucos vídeos por conjunto, girando entre os conjuntos.</small></span><span class="radio"></span><span class="ms-dia">${[[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((r, i) => `<span><small class="mono">CJ${i + 1}</small>${r.map((x) => `<i class="${x ? 'on' : ''}"></i>`).join('')}</span>`).join('')}</span></button>
          <button type="button" class="opt-card" data-dist="all"><span><b>Todos em cada conjunto</b><small>Cada conjunto testa todos os vídeos marcados.</small></span><span class="radio"></span><span class="ms-dia">${[1, 2, 3].map((i) => `<span><small class="mono">CJ${i}</small><i class="on"></i><i class="on"></i><i class="on"></i></span>`).join('')}</span></button></div></div>
        <div class="ms-qrow ms-novid" id="adpRow"><span>Vídeos por conjunto${tip('No controle manual, cada vídeo vira 1 anúncio. No Smart+ automático, vira 1 anúncio com todos esses vídeos (até 50). Só vale no rodízio.')}</span><span class="faint small" id="adpAll"></span>${stepper('adp', w.ads_per_adgroup, { min: 1, max: 20, label: 'Vídeos por conjunto' })}</div>
        <div class="ms-qcol"><span>Nome do lote${tip('Só aparece no Kardume, para você achar o lote depois.')}</span><div class="ms-bname"><input id="bname" value="${esc(w.name)}" maxlength="80" aria-label="Nome do lote"><span class="mono faint" id="bcnt"></span></div>
          <div class="ms-sug"><span class="muted small">Sugestões</span>${[tpl.name, new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }), `${nAcc} conta${nAcc === 1 ? '' : 's'}`].map((s) => `<button type="button" class="pchip" data-sug="${esc(s)}">${ic('plus')}${esc(s)}</button>`).join('')}</div></div>
      </div>
      <aside class="card ms-live" id="live"></aside></div>`;
    const sel = w.video_ids;
    const drawVids = () => {
      if (!$('#vgrid')) return;
      const q = fold(st.q);
      const nNew = videos.filter(isNew).length;
      $('#vf').innerHTML = seg('vf2', [['all', `Todos <span class="n">${videos.length}</span>`], ['sel', `Marcados <span class="n">${sel.length}</span>`], ['new', `Novos <span class="n">${nNew}</span>`]], st.f);
      $('#vall').innerHTML = `${ic('tick')}Marcar todos (${videos.length})`;
      let rows = videos.filter((v) => (!q || fold(v.name).includes(q)) && (st.f === 'all' || (st.f === 'sel' ? sel.includes(v.id) : isNew(v))));
      if (st.f === 'sel') rows = sel.map((id) => rows.find((v) => v.id === id)).filter(Boolean);
      const shown = st.all ? rows : rows.slice(0, 16);
      $('#vgrid').innerHTML = shown.map((v) => { const i = sel.indexOf(v.id), up = (v.uploads || []).filter((u) => u.status !== 'error').length;
        return `<button type="button" class="ms-vid${i >= 0 ? ' on' : ''}" data-vid="${v.id}" aria-pressed="${i >= 0}"><span class="ms-th">${v.poster_url ? `<img src="${esc(v.poster_url)}" alt="" loading="lazy" decoding="async" data-vurl="${esc(v.url)}">` : `<video data-src="${esc(v.url)}#t=0.5" data-id="${v.id}" preload="none" muted playsinline></video>`}<span class="ms-ord">${i >= 0 ? i + 1 : ''}</span><span class="ms-dur mono" data-dur>${v.duration ? fmtDur(Number(v.duration)) : ''}</span>${isNew(v) ? '<span class="ms-newb">novo</span>' : ''}</span>
          <b title="${esc(v.name)}">${esc(v.name)}</b><small>${[fmtSize(v.size), up ? `em ${up} conta${up === 1 ? '' : 's'}` : 'sobe no 1º lote'].filter(Boolean).join(' · ')}</small></button>`; }).join('') || `<div class="tpl-none">${ic('search')}<div><b>Nenhum vídeo encontrado</b></div></div>`;
      const off = sel.filter((id) => !shown.some((v) => v.id === id)).length;
      $('#vmore').innerHTML = `<span class="faint small">Mostrando ${shown.length} de ${rows.length}${off ? ` · ${off} marcado${off === 1 ? '' : 's'} fora da tela` : ''}</span>${rows.length > 16 ? `<button class="btn sm ghost" id="vtog">${st.all ? 'Mostrar menos' : `Mostrar os ${rows.length}`}${ic('down')}</button>` : ''}`;
      $('#vtog') && ($('#vtog').onclick = () => { st.all = !st.all; drawVids(); });
      lazyThumbs();
    };
    const io = new IntersectionObserver((es) => es.forEach((en) => { if (en.isIntersecting) { const v = en.target; v.src = v.dataset.src; v.preload = 'metadata'; io.unobserve(v); } }), { rootMargin: '200px' });
    // Capa e duração vêm do servidor quando já são conhecidas; sem elas, o navegador lê do vídeo e guarda a duração no servidor
    const measured = ROUTES.massa.measured ||= new Map();
    const flush = () => { clearTimeout(ROUTES.massa.mt); ROUTES.massa.mt = setTimeout(() => { const items = [...measured.entries()].map(([vid, m]) => ({ id: vid, ...m })); measured.clear(); if (items.length) api('PATCH', '/api/videos/meta', { items }).catch(() => {}); }, 1500); };
    const lazyThumbs = () => { $$('#vgrid img[data-vurl]').forEach((im) => im.addEventListener('error', () => im.closest('.ms-th').classList.add('noimg'), { once: true })); $$('#vgrid video[data-src]:not([src])').forEach((v) => {
      v.addEventListener('loadedmetadata', () => {
        const d = v.closest('.ms-th').querySelector('[data-dur]'); if (!d.textContent) d.textContent = fmtDur(v.duration);
        const vid = Number(v.dataset.id), row = videos.find((x) => x.id === vid);
        if (row && !row.duration && v.duration > 0 && Number.isFinite(v.duration)) { row.duration = Math.round(v.duration * 100) / 100; row.width ||= v.videoWidth || null; row.height ||= v.videoHeight || null; measured.set(vid, { duration: row.duration, width: v.videoWidth || null, height: v.videoHeight || null }); flush(); }
      }, { once: true });
      v.addEventListener('error', () => v.closest('.ms-th').classList.add('noimg'), { once: true });
      io.observe(v);
    }); };
    addEventListener('hashchange', () => io.disconnect(), { once: true });
    const drawLive = () => {
      const K = massaCount(w, tpl, nAcc, sel.length);
      const cur = [...new Set(accounts.filter((a) => w.advertiser_ids.includes(a.advertiser_id)).map((a) => a.currency || 'BRL'))];
      const one = cur.length === 1 ? cur[0] : 'BRL';
      $('#adpRow').classList.toggle('off', w.distribution === 'all');
      $('#adp').disabled = w.distribution === 'all';
      $('#adpAll').textContent = w.distribution === 'all' ? `usa todos (${sel.length})` : '';
      $$('[data-dist]').forEach((b) => b.classList.toggle('on', b.dataset.dist === w.distribution));
      $('#bcnt').textContent = `${(w.name || '').length}/80`;
      const slots = K.adgroups * (w.distribution === 'all' ? sel.length : w.ads_per_adgroup);
      const cover = gen ? 'Cada produto com vídeo vira 1 anúncio, repartidos entre os conjuntos (até 20 por conjunto). O total exato aparece na revisão.' : w.distribution === 'all' || !sel.length ? `Todos os ${sel.length} vídeos entram em cada conjunto.` : slots < sel.length ? `<span class="warn-t">${sel.length - slots} vídeo${sel.length - slots === 1 ? '' : 's'} fica${sel.length - slots === 1 ? '' : 'm'} de fora</span>: aumente campanhas, conjuntos ou vídeos por conjunto.` : `Cada vídeo aparece ~${num(slots / sel.length, slots % sel.length ? 1 : 0)} vez${slots / sel.length >= 2 ? 'es' : ''}.`;
      $('#live').innerHTML = `<div class="ms-live-h">${ic('sparkles')}<span>O que vai ser criado</span><small class="mono faint">ao vivo</small></div>
        <div class="ms-eq">${gen ? '' : `<span><b class="mono">${sel.length}</b> vídeo${sel.length === 1 ? '' : 's'}</span>×`}<span><b class="mono">${nAcc}</b> conta${nAcc === 1 ? '' : 's'}</span>×<span><b class="mono">${w.campaigns_per_account}</b> campanha${w.campaigns_per_account === 1 ? '' : 's'}</span>×<span><b class="mono">${w.adgroups_per_campaign}</b> conjunto${w.adgroups_per_campaign === 1 ? '' : 's'}</span>=</div>
        <div class="ms-hero">${gen ? `<b class="mono">${num(K.campaigns)}</b><span>campanha${K.campaigns === 1 ? '' : 's'} de catálogo</span>` : `<b class="mono">${num(K.ads)}</b><span>anúncio${K.ads === 1 ? '' : 's'}</span>`}</div>
        <p class="muted small">${gen ? '1 anúncio por produto, com o vídeo do produto' : K.manual ? `${K.perGroup} vídeo${K.perGroup === 1 ? '' : 's'} em cada conjunto, em ${nAcc} conta${nAcc === 1 ? '' : 's'}` : '1 anúncio Smart+ por conjunto com os vídeos combinados'}</p>
        <div class="ms-kp"><div><small>Campanhas</small><b class="mono">${num(K.campaigns)}</b></div><div><small>Conjuntos</small><b class="mono">${num(K.adgroups)}</b></div></div>
        <div class="ms-kp1"><div><small>Orçamento somado${tip('Se tudo for ativado e o orçamento for gasto inteiro.')}</small><b class="mono">${money(K.daily, one)}<em>/dia</em></b></div><span class="faint small">7 dias: até ${money(K.daily * 7, one)}</span></div>
        <p class="faint small ms-lbl">Em cada conta</p><div class="ms-flow"><span>${w.campaigns_per_account} campanha${w.campaigns_per_account === 1 ? '' : 's'}</span>${ic('arrow')}<span>${w.campaigns_per_account * w.adgroups_per_campaign} conjunto${w.campaigns_per_account * w.adgroups_per_campaign === 1 ? '' : 's'}</span>${ic('arrow')}<span class="on">${num(K.ads / Math.max(1, nAcc))} anúncio${K.ads / Math.max(1, nAcc) === 1 ? '' : 's'}</span></div>
        <p class="small muted ms-cover">${ic('info')}<span>${cover}</span></p>
        <div class="ms-live-f"><button class="btn" id="back">${ic('back')}Voltar</button><button class="btn primary" id="next"${sel.length || gen ? '' : ' disabled'}>${sel.length || gen ? `Ver revisão${ic('arrow')}` : 'Marque ao menos um vídeo'}</button></div>`;
      bindBack();
      $('#next').onclick = () => go(4);
      $$('[data-pre]').forEach((b) => b.classList.toggle('on', presetOf() === b.dataset.pre));
    };
    const presets = { all: { campaigns_per_account: 1, adgroups_per_campaign: 1, distribution: 'all' }, hooks: () => ({ campaigns_per_account: 1, adgroups_per_campaign: Math.max(1, Math.min(50, sel.length)), ads_per_adgroup: 1, distribution: 'rotate' }), vol: { campaigns_per_account: 10, adgroups_per_campaign: 1, ads_per_adgroup: 1, distribution: 'rotate' } };
    const presetOf = () => Object.keys(presets).find((k) => { const p = typeof presets[k] === 'function' ? presets[k]() : presets[k]; return Object.entries(p).every(([a, b]) => w[a] === b); });
    drawVids(); drawLive();
    wiz.addEventListener('click', (e) => {
      const v = e.target.closest('[data-vid]');
      if (v) { const id = Number(v.dataset.vid), i = sel.indexOf(id); i >= 0 ? sel.splice(i, 1) : sel.push(id); drawVids(); drawLive(); return; }
      if (e.target.closest('#vall')) { videos.forEach((x) => { if (!sel.includes(x.id)) sel.push(x.id); }); drawVids(); drawLive(); return; }
      if (e.target.closest('#vnone')) { sel.length = 0; drawVids(); drawLive(); return; }
      const d = e.target.closest('[data-dist]'); if (d) { w.distribution = d.dataset.dist; drawLive(); return; }
      const p = e.target.closest('[data-pre]');
      if (p) { const x = typeof presets[p.dataset.pre] === 'function' ? presets[p.dataset.pre]() : presets[p.dataset.pre]; Object.assign(w, x); $('#cpa').value = w.campaigns_per_account; $('#apc').value = w.adgroups_per_campaign; $('#adp').value = w.ads_per_adgroup; drawLive(); return; }
      const s = e.target.closest('[data-sug]'); if (s) { const i = $('#bname'); i.value = (i.value ? `${i.value} · ` : '') + s.dataset.sug; w.name = i.value.slice(0, 80); drawLive(); }
    });
    wiz.addEventListener('input', (e) => {
      const id = e.target.id;
      if (id === 'vq') { st.q = e.target.value; drawVids(); return; }
      if (id === 'bname') { w.name = e.target.value; $('#bcnt').textContent = `${w.name.length}/80`; return; }
      if (['cpa', 'apc', 'adp'].includes(id)) { w[{ cpa: 'campaigns_per_account', apc: 'adgroups_per_campaign', adp: 'ads_per_adgroup' }[id]] = Math.max(1, Math.round(stepValue(e.target)) || 1); drawLive(); }
    });
    wiz.addEventListener('change', (e) => { if (e.target.id === 'vf2') { st.f = segValue(e.target); drawVids(); } });
    return;
  }

  /* ---------- Passo 4: revisão ---------- */
  let p;
  try { p = await api('POST', '/api/batches/preview', w); }
  catch (e) {
    const msg = String(e.message || e).replace(/^Erro:\s*/, '');
    const cat = tpl.config?.catalog?.catalog_id;
    wiz.innerHTML = `<div class="ms-block">${ic('error')}<div><b>Não dá para montar este lote</b><span>${esc(msg)}</span></div>${cat ? `<a class="btn" href="#catalogos/${esc(cat)}">${ic('catalogos')}Ver o catálogo</a>` : ''}</div>
      <div class="ms-foot"><div class="push"><button class="btn" id="back">${ic('back')}Voltar</button><button class="btn" id="toTpl">${ic('modelos')}Trocar o modelo</button></div></div>`;
    bindBack(); $('#toTpl').onclick = () => go(1);
    return;
  }
  const t = p.totals;
  const cur = Object.keys(t.dailyBudget);
  const one = cur.length === 1 ? (cur[0] === '?' ? 'BRL' : cur[0]) : null;
  const bcN = new Set(accounts.filter((a) => w.advertiser_ids.includes(a.advertiser_id)).map((a) => a.bc_id || '')).size;
  const first = p.items[0];
  const names = { campaign: first?.campaign_name || '', adgroup: first?.plan.adgroups[0]?.name || '', ad: first?.plan.adgroups[0]?.ads[0]?.name || '' };
  const cbo = tplCbo(tpl.kind, tpl.config), budget = Number(tpl.config?.budget?.amount) || 0;
  const perCamp = cbo ? budget : budget * w.adgroups_per_campaign;
  const cw = p.catalog_wait, clash = p.blocked && !cw, stop = p.blocked;
  const warns = [
    ...p.warnings.map((x) => ['alert', 'warn', esc(x)]),
    ...(clash || p.warnings.some((x) => /nome\(s\) já usados/.test(x)) ? [] : [['tick', 'ok', 'Nenhum nome repetido de outros lotes.']]),
    ...(p.warnings.some((x) => /conta/.test(x)) ? [] : [['tick', 'ok', `As ${t.accounts} conta${t.accounts === 1 ? '' : 's'} estão conectadas e ativas.`]]),
  ];
  const moneyCur = (d) => cur.map((c) => money(t.dailyBudget[c] * d, c === '?' ? 'BRL' : c)).join(' + ');
  const daily = cur.map((c) => money(t.dailyBudget[c], c === '?' ? 'BRL' : c)).join(' + ');
  const byAcc = new Map(); for (const i of p.items) { if (!byAcc.has(i.account)) byAcc.set(i.account, []); byAcc.get(i.account).push(i); }
  const locked = meta ? !STATUS.meta : !STATUS.tiktok;
  const pieces = parseName(tpl.config?.naming?.campaign || TPL_NAMING.campaign);
  const today = new Date(), pv = { produto: tplSlug(w.product || tpl.config?.product || 'produto') || 'produto', data: tplPad(today.getDate()) + tplPad(today.getMonth() + 1), lote: 'nº', conta: tplSlug(first?.account || ''), conta_id: first?.advertiser_id || '', n: '01', c: '01' };
  wiz.innerHTML = `<div class="card ms-ready"><div class="ms-ch"><div><h2>Pronto para criar <span class="ms-paused">${pill('ok', 'Tudo nasce pausado')}${tip(`Campanhas, conjuntos e anúncios são criados pausados. Nada gasta até você clicar em Ativar na página do lote, depois da revisão ${PW('do')}.`)}</span></h2><p class="muted small">Confira o custo, os nomes e os avisos. Você ainda pode voltar e mudar.</p></div>
      <div class="push ms-tplname"><small class="faint">Modelo</small><b>${esc(tpl.name)}</b><small class="muted">${esc(msKind(tpl))}</small></div></div>
    <div class="ms-flowbig">${[[t.videos, gen ? 'vídeos de produto' : 'vídeos'], [t.accounts, `conta${t.accounts === 1 ? '' : 's'} em ${bcN} ${BCW[bcN === 1 ? 0 : 1]}`], [t.campaigns, 'campanhas'], [t.adgroups, 'conjuntos'], [t.ads, 'anúncios']].map(([n, l], i, a) => `<div class="${i === a.length - 1 ? 'on' : ''}"><b class="mono">${num(n)}</b><span>${l}</span></div>${i < a.length - 1 ? ic('arrow') : ''}`).join('')}</div></div>
  ${cw ? `<div class="ms-block info">${ic('clock')}<div><b>Catálogo novo: espere ${esc(String(cw.minutes_left))} min para subir</b><span>${esc(cw.message)} Subir campanha para um catálogo com menos de ${cw.wait_min} min aumenta o risco de bloqueio.</span></div><button class="btn" id="cwAgain">${ic('refresh')}Conferir de novo</button></div>` : ''}
  ${clash ? `<div class="ms-block">${ic('error')}<div><b>Nomes repetidos: o lote não pode ser criado assim</b><span>${esc(p.warnings.find((x) => /nome\(s\) já usados/.test(x)) || p.warnings.at(-1) || '')}</span></div><button class="btn" id="fixProd">${ic('pencil')}Trocar o produto no nome</button></div>` : ''}
  ${locked ? (meta ? `<div class="ms-block info">${ic('lock')}<div><b>O app da Meta ainda não foi configurado</b><span>Sem o app, o Kardume não cria campanhas na Meta. Veja o que falta em Conexões → Meta.</span></div><a class="btn" href="#conexoes">${ic('conexoes')}Abrir Conexões</a></div>`
    : `<div class="ms-block info">${ic('lock')}<div><b>App ${PW('do')} em aprovação</b><span>Enquanto isso, baixe a planilha do plano para criar as campanhas à mão no Gerenciador.</span></div><button class="btn primary" id="plancsv2">${ic('download')}Baixar planilha</button></div>`) : ''}
  <div class="ms-2col r"><div class="ms-colm">
    <div class="card"><div class="ms-ch"><h2>Custo por dia${tip(`O máximo que o lote pode gastar por dia depois de ativado, se ${PW('o')} gastar o orçamento inteiro.`)}</h2><span class="pill">${one ? `Tudo em ${esc(one)}` : 'Moedas diferentes'}</span></div>
      <div class="ms-cost"><b class="mono">${daily}</b><em>/dia</em></div>
      <div class="ms-cost-s"><span class="muted small">${money(perCamp, one || 'BRL')} por campanha × ${num(t.campaigns)} campanhas · orçamento ${cbo ? 'na campanha' : `em cada conjunto (${w.adgroups_per_campaign} por campanha)`}</span><a class="ms-link" href="#modelos/${tpl.id}">Mudar orçamento no modelo${ic('arrow')}</a></div>
      <p class="faint small ms-lbl">Se tudo for ativado e gastar o orçamento inteiro${tip('Projeção simples: o valor diário vezes o número de dias. O Smart+ pode variar um pouco por dia mantendo a média.')}</p>
      ${[[1, '1 dia'], [7, '7 dias'], [30, '30 dias']].map(([d, l]) => `<div class="ms-proj"><span>${l}</span><i><b style="width:${(100 * d) / 30}%"></b></i><span class="mono">${moneyCur(d)}</span></div>`).join('')}</div>
    <div class="card"><div class="ms-ch"><h2>Nomes${tip('Os nomes seguem o padrão do modelo. O produto no nome pode ser trocado só neste lote.')}</h2><a class="ms-link" href="#modelos/${tpl.id}">Mudar padrão no modelo${ic('arrow')}</a></div>
      <div class="ms-pieces">${pieces.map((x) => (x.v ? `<span class="ms-pc${x.v === 'produto' ? ' on' : ''}"><code class="mono">${esc(pv[x.v] ?? x.v)}</code><small>${esc(varLabel('campaign', x.v))}</small></span>` : `<span class="ms-pcs mono">${esc(x.t)}</span>`)).join('')}</div>
      <div class="ms-names">${[['Campanha', names.campaign], ['Conjunto', names.adgroup], ['Anúncio', names.ad]].map(([l, v]) => `<div><span class="muted">${l}</span><code class="mono">${esc(v)}</code><button class="btn icon ghost sm" data-copy="${esc(v)}" aria-label="Copiar ${l}">${ic('copy')}</button></div>`).join('')}</div>
      <div class="ms-prod"><span>Produto no nome${tip('Troca só a parte do produto no nome das campanhas deste lote. O modelo não muda.')}</span><label class="tpl-prod"><input id="prod" value="${esc(w.product || tpl.config?.product || '')}" maxlength="80" aria-label="Produto no nome"><span class="mono" id="prodS"></span></label></div></div>
    <div class="card"><div class="ms-ch"><h2>Prévia por conta</h2><span class="faint small">${byAcc.size} conta${byAcc.size === 1 ? '' : 's'} · ${num(t.campaigns)} campanhas</span></div>
      <div class="ms-acc-prev">${[...byAcc.entries()].slice(0, 60).map(([acc, items], i) => `<details${i === 0 ? ' open' : ''}><summary><b>${esc(acc)}</b><span class="faint small">${items.length} campanha${items.length === 1 ? '' : 's'} · ${((n) => `${num(n)} anúncio${n === 1 ? '' : 's'}`)(items.reduce((s, x) => s + x.plan.adgroups.reduce((a, g) => a + g.ads.length, 0), 0))}</span></summary>
        <ul>${items.slice(0, 20).map((x) => `<li><code class="mono">${esc(x.campaign_name)}</code><span class="faint small">${x.plan.adgroups.length} conjunto${x.plan.adgroups.length === 1 ? '' : 's'} · ${x.plan.adgroups.reduce((a, g) => a + g.ads.length, 0)} anúncio${x.plan.adgroups.reduce((a, g) => a + g.ads.length, 0) === 1 ? '' : 's'}</span></li>`).join('')}${items.length > 20 ? `<li class="faint small">… e mais ${items.length - 20}</li>` : ''}</ul></details>`).join('')}${byAcc.size > 60 ? `<p class="faint small">… e mais ${byAcc.size - 60} contas na planilha</p>` : ''}</div></div>
  </div><aside class="ms-colm">
    <div class="card ms-pxcard" id="msPx" hidden></div>
    <div class="card"><div class="ms-ch"><h2>Avisos</h2>${warns.some((x) => x[1] !== 'ok') ? `<span class="pill warn">${warns.filter((x) => x[1] !== 'ok').length} para olhar</span>` : pill('ok', 'Tudo certo')}</div><ul class="ms-warn">${warns.map(([i, k, x]) => `<li class="${k}">${ic(i)}<span>${x}</span></li>`).join('')}</ul><div id="msCheck"></div></div>
    <div class="card"><h2>Depois que você criar</h2><ol class="ms-next"><li>${ic('clock')}<div><b>Sobe em fila</b><span>O Kardume cria tudo ${PW('no')} aos poucos. Pode fechar a página.</span></div></li><li>${ic('eye')}<div><b>${PW('O')} revisa</b><span>Os anúncios entram em análise. Reprovados aparecem com o motivo.</span></div></li><li>${ic('play')}<div><b>Você ativa</b><span>Na página do lote: tudo ou só os aprovados. Aí começa a gastar.</span></div></li></ol></div>
${meta ? '' : `    <div class="card"><h2>Planilha do plano${tip(`Uma linha por anúncio, no formato para criar à mão no Gerenciador ${PW('do')} ou conferir antes.`)}</h2><div class="ms-sheet">${ic('file')}<div><code class="mono">plano-${esc(tplSlug(w.name || tpl.name).toLowerCase() || 'campanhas')}.csv</code><small class="faint">${num(t.ads)} linhas</small></div><button class="btn sm" id="plancsv">${ic('download')}Baixar</button></div></div>`}
  </aside></div>
  <div class="ms-foot sticky"><span class="ms-sel"><b>${num(t.ads)} anúncios em ${t.accounts} conta${t.accounts === 1 ? '' : 's'}</b><span class="mono">${daily}/dia quando você ativar</span></span><div class="push"><button class="btn" id="back">${ic('back')}Voltar</button>
    ${locked ? `<span class="ms-lock">${ic('lock')}Criar ${PW('no')}${tip(`O app ${PW('do')} ainda está em aprovação. Use a planilha para criar à mão.`)}</span>` : `<span class="faint small" id="nextWhy" hidden>Conferindo o pixel das contas…</span><button class="btn primary" id="next" disabled>${ic('play')}Criar ${num(t.campaigns)} campanha${t.campaigns === 1 ? '' : 's'} pausada${t.campaigns === 1 ? '' : 's'}</button>`}</div></div>`;
  bindBack();
  massaCheck(w, tpl, locked, stop);
  if ($('#cwAgain')) $('#cwAgain').onclick = () => route();
  $$('[data-copy]').forEach((b) => (b.onclick = () => copy(b.dataset.copy)));
  const dl = (e) => run(e.currentTarget, () => download('POST', '/api/batches/plan.csv', w, `plano-${(w.name || tpl.name || 'campanhas').replace(/[^\w-]+/g, '_')}.csv`));
  $('#plancsv') && ($('#plancsv').onclick = dl); $('#plancsv2') && ($('#plancsv2').onclick = dl);
  const prodS = () => { $('#prodS').textContent = tplSlug($('#prod').value) || ''; $('#prodS').hidden = !tplSlug($('#prod').value); };
  prodS();
  $('#prod').oninput = () => { prodS(); clearTimeout(ROUTES.massa.pt); ROUTES.massa.pt = setTimeout(() => { w.product = $('#prod').value.trim(); route(); }, 700); };
  $('#fixProd') && ($('#fixProd').onclick = () => { $('#prod').focus(); $('#prod').select(); $('#prod').scrollIntoView({ block: 'center', behavior: 'smooth' }); });
  $('#next') && ($('#next').onclick = (e) => run(e.currentTarget, async () => {
    if (!pxReady(w)) throw new Error('escolha o pixel de cada conta antes de criar');
    const r = await api('POST', '/api/batches', { ...w, step: undefined, cat_px_missing: undefined, cat_px_gap: undefined });
    ROUTES.massa.w = null;
    toast(`Lote #${r.batch.id} na fila`);
    location.hash = `#lote/${r.batch.id}`;
  }));
};

// Passo 4: confere pixel e identidade em cada conta antes de criar e avisa quais vão falhar (com opção de tirar do lote).
// O pixel de cada conta é escolhido aqui por quem cria o lote: um vem marcado e a pessoa troca se quiser.
const pxReady = (w) => w.advertiser_ids.every((id) => w.pixels?.[id]);
function massaSyncNext(w, clash) {
  const b = $('#next'); if (!b) return;
  b.disabled = !!clash || !pxReady(w);
  const why = $('#nextWhy'); if (why) { why.hidden = !!clash || pxReady(w); why.textContent = w.cat_px_missing ? 'Vincule um pixel ao catálogo' : w.cat_px_gap ? 'Há conta sem o pixel escolhido' : 'Conferindo o pixel das contas…'; }
}
// Pixel do catálogo no passo 4: mostra o(s) pixel(s) vinculado(s) e escolhe um para o lote; sem nenhum, vincula aqui mesmo
function massaCatPx(w, r, cp, tpl, sync) {
  const box = $('#msPx'); if (!box) return;
  const catLink = `#catalogos/${encodeURIComponent(cp.catalog_id)}`;
  w.cat_px_missing = !cp.bound.length && !cp.error;
  if (cp.error) {
    box.innerHTML = `<div class="ms-ch"><h2>Pixel do catálogo</h2></div><p class="small err-t">${ic('alert')}Não deu para ler os pixels do catálogo ${PW('no')} (${esc(cp.error)}).</p><button class="btn sm" id="cpAgain">${ic('refresh')}Tentar de novo</button>`;
    $('#cpAgain').onclick = () => { ROUTES.massa.ck = null; massaCheck(w, tpl, false, null); };
    return;
  }
  if (!cp.bound.length) {
    box.innerHTML = `<div class="ms-ch"><h2>Pixel do catálogo${tip(`${PW('O')} mede as compras do anúncio de catálogo pelo pixel vinculado ao catálogo. Vinculado uma vez, todo lote deste catálogo já sai com ele.`)}</h2>${pill('warn', 'falta')}</div>
      <p class="small muted">O catálogo <b>${esc(cp.catalog || '')}</b> ainda não tem pixel. Vincule um e ele passa a valer para todos os lotes deste catálogo.</p>
      ${cp.options?.length ? `<div class="ms-px"><label class="ms-px-row"><span><b>Pixel</b><small class="faint">dos pixels das contas do lote</small></span><select id="cpPick">${cp.options.map((p) => `<option value="${esc(p.code)}">${esc(p.name || 'Pixel sem nome')}${p.accounts != null ? ` · ${p.accounts} de ${r.accounts.length} conta${r.accounts.length === 1 ? '' : 's'}` : ''}</option>`).join('')}</select></label></div>
        <div class="row"><button class="btn primary sm" id="cpBind">${ic('link')}Vincular ao catálogo</button><a class="btn sm ghost" href="${catLink}">Abrir o catálogo</a></div>`
      : `<p class="small warn-t">${ic('alert')}As contas do lote não têm pixel. Crie um pixel ${PW('no')} e libere nas contas.</p>`}`;
    $('#cpBind') && ($('#cpBind').onclick = (e) => run(e.currentTarget, async () => {
      if (cp.platform === 'meta') await api('POST', `/api/catalogs/${encodeURIComponent(cp.catalog_id)}/meta/pixels`, { pixel_id: $('#cpPick').value });
      else await api('POST', `/api/catalogs/${encodeURIComponent(cp.catalog_id)}/pixels`, { pixel_code: $('#cpPick').value });
      toast('Pixel vinculado ao catálogo');
      ROUTES.massa.ck = null; w.pixel_code = $('#cpPick').value;
      await massaCheck(w, tpl, false, null);
    }));
    return;
  }
  const chosen = cp.bound.find((p) => p.code === w.pixel_code) || cp.bound[0];
  const missing = r.accounts.filter((a) => a.ok && !(a.pixels || []).some((p) => p.code === chosen.code));
  const noEvent = r.accounts.filter((a) => (a.pixels || []).find((p) => p.code === chosen.code)?.has_event === false);
  w.cat_px_gap = missing.length;
  box.innerHTML = `<div class="ms-ch"><h2>Pixel do catálogo${tip('Os pixels vêm do catálogo. Para vincular outro, abra o catálogo → Publicar.')}</h2>${pill('ok', 'do catálogo')}</div>
    ${cp.bound.length === 1 ? `<div class="ms-cpx">${ic('check')}<div><b>${esc(chosen.name || 'Pixel sem nome')}</b><small class="faint mono">${esc(chosen.code)}</small></div></div>`
      : `<div class="ms-px"><label class="ms-px-row"><span><b>Pixel do lote</b><small class="faint">${cp.bound.length} vinculados ao catálogo</small></span><select id="cpSel">${cp.bound.map((p) => `<option value="${esc(p.code)}"${p.code === chosen.code ? ' selected' : ''}>${esc(p.name || 'Pixel sem nome')} · ${esc(p.code.slice(-6))}</option>`).join('')}</select></label></div>`}
    ${missing.length ? `<p class="small warn-t">${ic('alert')}${missing.length === 1 ? `A conta <b>${esc(missing[0].name)}</b> não tem` : `${missing.length} contas não têm`} este pixel liberado: escolha outro ou tire ${missing.length === 1 ? 'a conta' : 'as contas'} do lote.</p>` : ''}
    ${noEvent.length ? `<p class="small warn-t">${ic('alert')}Este pixel não tem o evento “${esc(tplEvent(noEvent[0].event))}” que o modelo usa: ${PW('o')} recusa o conjunto.</p>` : ''}
    <a class="small" href="${catLink}">Ver os pixels do catálogo</a>`;
  $('#cpSel') && ($('#cpSel').onchange = (e) => { w.pixel_code = e.target.value; cp.fill(); massaCatPx(w, r, cp, tpl, sync); sync(); });
}
async function massaCheck(w, tpl, locked, clash) {
  const box = $('#msCheck');
  if (!box || locked || !w.advertiser_ids.length) return;
  w.pixels ||= {};
  const key = `${tpl.id}|${w.advertiser_ids.join(',')}|${tpl.updated_at || ''}`;
  const cache = ROUTES.massa.ck;
  const paint = (r) => {
    if (!$('#msCheck')) return;
    const bad = r.accounts.filter((a) => !a.ok), n = r.accounts.length;
    const created = r.accounts.filter((a) => a.ok && a.identity?.create).length;
    // pré-seleção: a escolha que já existe (se o pixel ainda está na conta) ou a sugestão do servidor
    const keep = {};
    for (const a of r.accounts) {
      if (!a.pixels?.length) continue;
      const cur = String(w.pixels[a.advertiser_id] || '');
      keep[a.advertiser_id] = a.pixels.some((p) => p.id === cur) ? cur : a.pixel?.id || a.pixels[0].id;
    }
    w.pixels = keep;
    const cp = r.catalog_pixels;
    // Lote de catálogo: um pixel só para o lote inteiro, entre os vinculados ao catálogo
    if (cp) {
      const codes = cp.bound.map((p) => p.code);
      if (!codes.length) w.pixels = {};
      else {
        if (!codes.includes(w.pixel_code)) w.pixel_code = r.accounts.find((a) => a.pixel?.code && codes.includes(a.pixel.code))?.pixel.code || codes[0];
        const fill = () => { const next = {}; for (const a of r.accounts) { const p = (a.pixels || []).find((x) => x.code === w.pixel_code); if (p) next[a.advertiser_id] = p.id; } w.pixels = next; };
        fill(); cp.fill = fill;
      }
    }
    const withPx = cp ? [] : r.accounts.filter((a) => a.pixels?.length);
    const hint = (a) => a.pixel?.name_missing ? `<small class="warn-t">sem o pixel “${esc(a.pixel.name_missing)}” do modelo: escolha um</small>`
      : a.pixels.length === 1 ? '<small class="faint">único pixel da conta</small>'
      : `<small class="faint">${a.pixels.length} pixels na conta${a.pixel?.by === 'nome' ? ' · marcado pelo nome do modelo' : ''}</small>`;
    $('#msCheck').innerHTML = `<ul class="ms-warn ms-ck">${bad.length ? bad.map((a) => `<li class="err">${ic('error')}<span><b>${esc(a.name)}</b> vai falhar: ${esc(a.problems.map((p) => p.text).join('; '))}</span></li>`).join('')
      : `<li class="ok">${ic('tick')}<span>Contas e identidade conferidas nas ${n} conta${n === 1 ? '' : 's'}.</span></li>`}
      ${created ? `<li class="info">${ic('info')}<span>${created} conta${created === 1 ? '' : 's'} sem a identidade do modelo: o nome do anúncio é criado na hora.</span></li>` : ''}</ul>
      ${bad.length ? `<div class="ms-ck-act">${bad.length < n ? `<button class="btn sm" id="ckDrop">${ic('x')}Tirar ${bad.length === 1 ? 'esta conta' : `estas ${bad.length} contas`} do lote</button>` : ''}<a class="btn sm ghost" href="#modelos/${tpl.id}">${ic('pencil')}Abrir o modelo</a></div>` : ''}
`;
    // Pixel de cada conta: cartão próprio, acima dos avisos
    const pxBox = $('#msPx');
    pxBox.hidden = !withPx.length && !cp;
    if (cp) { massaCatPx(w, r, cp, tpl, () => massaSyncNext(w, clash)); massaSyncNext(w, clash); return; }
    pxBox.innerHTML = withPx.length ? `<div class="ms-ch"><h2>Pixel de cada conta${tip('O conjunto de anúncios usa o pixel escolhido aqui para medir as compras. Confira conta por conta: o sistema nunca escolhe sozinho.')}</h2></div>
      <div class="ms-px">${withPx.map((a) => `<label class="ms-px-row"><span><b>${esc(a.name)}</b>${hint(a)}</span><select data-px="${esc(a.advertiser_id)}" aria-label="Pixel da conta ${esc(a.name)}">${a.pixels.map((p) => `<option value="${esc(p.id)}"${p.id === String(w.pixels[a.advertiser_id]) ? ' selected' : ''}>${esc(p.name || 'Pixel sem nome')} · final ${esc(p.id.slice(-6))}${p.has_event === false ? ' · sem o evento' : ''}</option>`).join('')}</select><small class="warn-t" data-evw="${esc(a.advertiser_id)}"></small></label>`).join('')}</div>` : '';
    $('#ckDrop') && ($('#ckDrop').onclick = () => { const drop = new Set(bad.map((a) => a.advertiser_id)); w.advertiser_ids = w.advertiser_ids.filter((x) => !drop.has(x)); ROUTES.massa.ck = null; toast(`${drop.size} conta${drop.size === 1 ? '' : 's'} fora do lote`); route(); });
    // Aviso quando o pixel escolhido não tem o evento que o modelo otimiza (o TikTok recusa o conjunto)
    const evWarn = (adv) => {
      const a = withPx.find((x) => x.advertiser_id === adv), p = a?.pixels.find((x) => x.id === String(w.pixels[adv]));
      const box = $(`#msPx [data-evw="${CSS.escape(adv)}"]`); if (!box) return;
      box.textContent = p?.has_event === false ? `Este pixel não tem o evento “${tplEvent(a.event)}” que o modelo usa: ${PW('o')} recusa o conjunto. Escolha outro pixel, crie o evento no Gerenciador de eventos ou troque o evento no modelo.` : '';
      box.hidden = !box.textContent;
    };
    withPx.forEach((a) => evWarn(a.advertiser_id));
    $$('#msPx [data-px]').forEach((el) => (el.onchange = () => { w.pixels[el.dataset.px] = el.value; evWarn(el.dataset.px); }));
    massaSyncNext(w, clash);
  };
  if (cache?.key === key && Date.now() - cache.at < 120000) return paint(cache.res);
  box.innerHTML = `<p class="ms-ck-wait faint small"><span class="spin"></span>Conferindo pixel e identidade em ${w.advertiser_ids.length} conta${w.advertiser_ids.length === 1 ? '' : 's'}…</p>`;
  try {
    const res = await api('POST', '/api/batches/check', { template_id: tpl.id, advertiser_ids: w.advertiser_ids, pixels: w.pixels });
    ROUTES.massa.ck = { key, res, at: Date.now() };
    paint(res);
  } catch (e) {
    if (!$('#msCheck')) return;
    $('#msCheck').innerHTML = `<ul class="ms-warn"><li class="warn">${ic('alert')}<span>Não deu para ler os pixels das contas agora (${esc(e.message)}). Sem o pixel de cada conta o lote não pode ser criado.</span></li></ul><div class="ms-ck-act"><button class="btn sm" id="ckAgain">${ic('refresh')}Tentar de novo</button></div>`;
    $('#ckAgain').onclick = () => massaCheck(w, tpl, locked, clash);
  }
}

/* ---------- Lista de lotes (passo 1) ---------- */
function drawLotes(batches) {
  const box = $('#lotes'); if (!box) return;
  const st = ROUTES.massa.lst ||= { f: 'all', q: '' };
  if (!batches.length) {
    box.innerHTML = `<div class="ms-lh"><h2>Lotes</h2></div><div class="card ms-nolot"><div class="ms-fan" aria-hidden="true"><div class="ms-fan-v">${'<i></i>'.repeat(6)}</div><svg viewBox="0 0 120 100">${[14, 38, 62, 86].map((y) => `<path d="M4 50 C 50 50, 60 ${y}, 116 ${y}"/>`).join('')}<circle cx="4" cy="50" r="3"/></svg><div class="ms-fan-a">${[1, 2, 3, 4].map((n) => `<span><i></i>Conta ${String(n).padStart(2, '0')}</span>`).join('')}</div></div>
      <div><h3>Seu primeiro lote aparece aqui</h3><p class="muted">Escolha um modelo, as contas e os vídeos. O Kardume cria tudo pausado e mostra o progresso de cada conta.</p></div></div>`;
    return;
  }
  const cnt = { all: batches.length, run: 0, wait: 0, err: 0, active: 0 };
  for (const b of batches) { const s = batchState(b); if (cnt[s] != null) cnt[s]++; }
  const created = batches.reduce((s, b) => s + b.done, 0), planned = batches.reduce((s, b) => s + b.total, 0);
  box.innerHTML = `<div class="ms-lh"><div><h2>Lotes${tip(`Cada subida vira um lote, com o progresso e a revisão ${PW('do')} de cada campanha. A lista atualiza sozinha enquanto um lote está subindo.`)}</h2></div>
    <div class="ms-tot"><div><small>Lotes</small><b class="mono">${batches.length}</b></div><div><small>Campanhas criadas</small><b class="mono">${num(created)} <span class="faint">/ ${num(planned)}</span></b></div><div><small>Esperando ativação</small><b class="mono ok-t">${cnt.wait}</b></div><div><small>Com erros</small><b class="mono${cnt.err ? ' err-t' : ''}">${cnt.err}</b></div></div></div>
  <div class="card ms-lots"><div class="ms-tools">${seg('lf', [['all', `Todos <span class="n">${cnt.all}</span>`], ['run', `Subindo <span class="n">${cnt.run}</span>`], ['wait', `Esperando ativação <span class="n">${cnt.wait}</span>`], ['err', `Com erros <span class="n">${cnt.err}</span>`], ['active', `Ativados <span class="n">${cnt.active}</span>`]], st.f)}
    <div class="push"><label class="tpl-search ms-q">${ic('search')}<input id="lq" type="search" placeholder="Buscar lote ou modelo" value="${esc(st.q)}" aria-label="Buscar lote"></label></div></div><div id="ltab"></div></div>`;
  const draw = () => {
    const q = fold(st.q);
    const rows = batches.filter((b) => (st.f === 'all' || batchState(b) === st.f) && (!q || fold(`${b.id} ${b.name} ${b.template}`).includes(q)));
    $('#ltab').innerHTML = rows.length ? `<table class="ms-ltable"><thead><tr><th>Nº</th><th>Lote</th><th>Progresso</th><th>Situação</th><th>Criado</th><th></th></tr></thead><tbody>${rows.map((b) => { const s = batchState(b);
      const note = b.errors ? `<span class="err-t">${b.errors} erro${b.errors === 1 ? '' : 's'}</span>${b.open ? ` · ${b.open} na fila` : ''}` : b.open ? `${b.open} na fila` : b.in_review ? `${b.in_review} em análise` : s === 'wait' ? 'tudo pausado' : 'tudo certo';
      const sub = s === 'run' ? 'subindo agora' : b.paused_at ? `pausado ${when(b.paused_at)}` : lotPartial(b) ? `${b.camps_on} de ${b.camps_known} campanhas ligadas` : b.activated_at ? `ativado ${when(b.activated_at)}` : s === 'wait' ? 'esperando você ativar' : s === 'cancel' ? 'cancelado' : '';
      const act = s === 'wait' ? `<a class="btn sm ms-act" href="#lote/${b.id}">Revisar e ativar</a>` : s === 'err' ? `<a class="btn sm" href="#lote/${b.id}">Ver erros</a>` : `<a class="btn sm" href="#lote/${b.id}">Abrir</a>`;
      return `<tr><td class="mono faint">#${b.id}</td><td><a class="ms-lname" href="#lote/${b.id}"><b>${esc(b.name)}</b><small>${esc(b.template || 'modelo excluído')}${b.accounts ? ` · ${b.accounts} conta${b.accounts === 1 ? '' : 's'}` : ''}</small></a></td>
        <td class="ms-lprog">${splitBar([[b.done, 'ok'], [b.open, s === 'run' ? 'run' : 'wait'], [b.errors, 'err']], b.total)}<small><span class="mono">${b.done}/${b.total} criadas</span> ${note}</small></td>
        <td>${batchTag(b)}</td><td class="nowrap"><span class="mono small">${when(b.created_at)}</span><small class="faint ms-lsub">${sub}</small></td>
        <td class="n nowrap">${act} ${kebab([{ act: 'open', label: 'Abrir', icon: 'external' }, ...(b.input ? [{ act: 'again', label: 'Repetir lote', icon: 'refresh' }] : []), { act: 'csv', label: 'Planilha', icon: 'file' }], { id: b.id })}</td></tr>`; }).join('')}</tbody></table>
      <div class="ms-lfoot faint small"><span>${rows.length} de ${batches.length} lote${batches.length === 1 ? '' : 's'}</span><span>Lotes ficam guardados mesmo se o plano vencer</span></div>`
      : `<div class="tpl-none">${ic('search')}<div><b>Nenhum lote aqui</b><small>Troque o filtro ou a busca</small></div><button class="btn" id="lclr">Limpar</button></div>`;
    $('#lclr') && ($('#lclr').onclick = () => { st.f = 'all'; st.q = ''; drawLotes(batches); });
  };
  draw();
  $('#lf').onchange = () => { st.f = segValue($('#lf')); draw(); };
  $('#lq').oninput = (e) => { st.q = e.target.value; draw(); };
  $('#ltab').onclick = (e) => {
    const b = e.target.closest('.kb-menu [data-act]'); if (!b) return;
    const id = b.closest('.kb').dataset.id, lot = batches.find((x) => String(x.id) === id);
    if (b.dataset.act === 'open') location.hash = `#lote/${id}`;
    else if (b.dataset.act === 'csv') location.href = `/api/batches/${id}/plan.csv`;
    else if (b.dataset.act === 'again') { const i = lot.input || {}; ROUTES.massa.w = { ...MASSA_NEW(), ...i, name: i.name ? `${i.name} (de novo)` : '', step: 4 }; delete ROUTES.massa.w.batchNo; route(); }
  };
  // atualiza sozinho enquanto há lote subindo
  if (batches.some((b) => b.status === 'running')) {
    clearTimeout(drawLotes.t);
    drawLotes.t = setTimeout(async () => { if (!/^#massa/.test(location.hash) && location.hash) return; if (!$('#lotes')) return; const nb = await api('GET', '/api/batches').catch(() => null); if (nb && $('#lotes')) drawLotes(nb); }, 4000);
  }
}
