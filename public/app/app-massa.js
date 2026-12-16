// Kardume: tela "massa". Carregado depois de app.js (núcleo) e antes de app-boot.js; tudo no mesmo escopo global.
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
