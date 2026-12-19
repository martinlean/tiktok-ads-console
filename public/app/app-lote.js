// Kardume: tela "Lote" (detalhe de um lote de Subir em massa).
// Carregado depois de app.js, app-ui.js, app-modelos.js e app-massa.js; tudo no mesmo escopo global.

// Etapas de um item na fila (o servidor grava o texto em batch_items.step)
const LOT_STEPS = ['Preparar conta', 'Vídeos', 'Campanha', 'Conjunto', 'Anúncios'];
const lotStepIdx = (s) => { s = String(s || ''); return /criado/.test(s) ? 5 : /anúncio/.test(s) ? 4 : /conjunto/.test(s) ? 3 : /campanha/.test(s) ? 2 : /vídeo/.test(s) ? 1 : 0; };
const lotStepTxt = (s) => { s = String(s || ''); return /^conjunto /.test(s) ? 'criando conjunto' : /^anúncios de /.test(s) ? 'criando anúncios' : s; };
const adApproved = (a) => /DELIVERY_OK|APPROV|ENABLE|NOT_DELIVER/i.test(a.status || '') && !/REJECT|REVIEW/i.test(a.status || '');
// Causa do erro em português: título, o que fazer e para onde ir (error_kind vem do servidor)
// lido na hora (função): o texto fala da plataforma do lote aberto
const LOT_ERR_OF = () => ({
  pixel_event: { t: 'O pixel não tem o evento do modelo', d: `O pixel escolhido não tem o evento que o modelo usa para otimizar (ex.: Compra, Visita à página). Crie esse evento no Gerenciador de eventos ${PW('do')}, troque o evento no modelo ou crie o lote de novo com outro pixel.`, a: [['tpl', 'modelos', 'Trocar o evento no modelo']] },
  pixel: { t: 'Pixel não encontrado na conta', d: 'O pixel escolhido para esta conta não foi encontrado ou não foi escolhido. Crie o lote de novo e escolha o pixel da conta na revisão.', a: [['tpl', 'modelos', 'Editar pixel no modelo'], ['#conexoes', 'conexoes', 'Ver conta em Conexões']] },
  video: { t: `${PW('O')} não conseguiu baixar o vídeo`, d: 'O link do vídeo precisa abrir em qualquer navegador, sem login. Confira o link em Criativos e depois refaça.', a: [['#criativos', 'criativos', 'Abrir em Criativos']] },
  identity: { t: 'Não deu para usar o nome do anúncio', d: 'A identidade (nome que aparece no anúncio) não pôde ser usada ou criada nesta conta.', a: [['tpl', 'modelos', 'Editar o modelo']] },
  token: { t: `A conexão com ${PW('o')} perdeu a permissão`, d: `Reconecte ${PW('o')} em Conexões e refaça os erros.`, a: [['#conexoes', 'conexoes', 'Abrir Conexões']] },
  balance: { t: 'Conta sem saldo', d: `Recarregue a conta ${PW('no')} e refaça.`, a: [['#conexoes', 'conexoes', 'Ver conta em Conexões']] },
  account: { t: 'Conta não está ativa', d: `A conta está suspensa ou fora de uso ${PW('no')}. Resolva no Gerenciador ${PW('do')} e sincronize em Conexões.`, a: [['#conexoes', 'conexoes', 'Abrir Conexões']] },
  text: { t: `${PW('O')} recusou o texto do anúncio`, d: 'Ajuste os textos no modelo e refaça.', a: [['tpl', 'modelos', 'Editar textos no modelo']] },
  link: { t: `${PW('O')} recusou o link de destino`, d: 'Confira o link no modelo (precisa abrir sem erro) e refaça.', a: [['tpl', 'modelos', 'Editar link no modelo']] },
  rate: { t: `Limite de pedidos ${PW('do')}`, d: `${PW('O')} pediu para esperar. Essas campanhas tentam de novo sozinhas.`, a: [] },
  other: { t: `Outro erro ${PW('do')}`, d: 'Veja o detalhe técnico abaixo. Se não for algo do modelo, refazer costuma resolver.', a: [] },
});
const LOT_ERR = new Proxy({}, { get: (_, k) => LOT_ERR_OF()[k], has: (_, k) => k in LOT_ERR_OF(), ownKeys: () => Reflect.ownKeys(LOT_ERR_OF()), getOwnPropertyDescriptor: (_, k) => ({ enumerable: true, configurable: true, value: LOT_ERR_OF()[k] }) });

// Erro de item sem causa conhecida (kind "other") que veio em inglês: tradução pelo mesmo tradutor da tela de Campanhas
const lotErrPt = (e) => { const raw = String(e || ''), t = raw && typeof cpErrPt === 'function' ? cpErrPt(raw) : raw; return t && t !== raw ? t : ''; };

// Tempo que falta, pelo ritmo real dos itens já terminados (o servidor calcula em d.eta)
function lotEta(eta) {
  if (!eta) return '';
  if (!eta.seconds) return `<span class="lt-eta">${ic('clock')}<span>Calculando o tempo que falta…</span></span>`;
  const m = Math.round(eta.seconds / 60), at = new Date(Date.now() + eta.seconds * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const left = eta.seconds < 60 ? 'menos de 1 min' : m < 60 ? `~${m} min` : `~${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
  return `<span class="lt-eta">${ic('clock')}<span>Termina em <b>${left}</b>${eta.seconds >= 60 ? ` · por volta das ${at}` : ''}</span>${tip(`Pelo ritmo real das últimas ${eta.basis} campanhas terminadas: ${num(eta.per_min, 1)} por minuto.`)}</span>`;
}

ROUTES.lote = async (id) => {
  const d = await api('GET', `/api/batches/${id}`);
  const b = d.batch, items = d.items, cfg = b.config || {};
  PCTX = b.platform || 'tiktok'; // textos do lote falam da plataforma dele
  const st = (ROUTES.lote.st ||= {})[id] ||= { f: 'all', q: '', page: 0, acc: 'all' };
  const by = (s) => items.filter((i) => i.state === s);
  const done = by('done'), err = by('error'), working = by('working'), pending = by('pending');
  const open = working.length + pending.length;
  const retrying = pending.filter((i) => i.error);
  const allAds = done.flatMap((i) => i.review?.ads || []);
  const approved = allAds.filter(adApproved).length, rejectedL = done.flatMap((i) => (i.review?.ads || []).filter((a) => /REJECT/i.test(a.status || '')).map((a) => ({ ...a, campaign: i.campaign_name, account: i.account })));
  const inReview = done.reduce((s, i) => s + (Number(i.review?.pending) || 0), 0);
  const plannedAds = items.reduce((s, i) => s + (i.plan?.adgroups || []).reduce((a, g) => a + g.ads.length, 0), 0);
  const createdAds = done.reduce((s, i) => s + (i.plan?.adgroups || []).reduce((a, g) => a + g.ads.filter((x) => x.ad_id).length, 0), 0);
  const groupsPer = Math.max(1, Number(cfg.input?.adgroups_per_campaign) || items[0]?.plan?.adgroups?.length || 1);
  const perCamp = tplCbo(b.kind, cfg) ? Number(cfg.budget?.amount) || 0 : (Number(cfg.budget?.amount) || 0) * groupsPer;
  const cur = items.find((i) => i.currency)?.currency || 'BRL';
  const running = open > 0;
  const now = working.sort((x, y) => new Date(y.updated_at) - new Date(x.updated_at))[0];
  const tplLink = b.template_id ? `#modelos/${b.template_id}` : '#modelos';

  // erros agrupados por causa
  const groups = new Map();
  for (const i of err) { const k = i.error_kind || 'other'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(i); }
  const errCard = (k, list) => { const m = LOT_ERR[k] || LOT_ERR.other, accs = [...new Set(list.map((i) => i.account || i.advertiser_id))], raw = [...new Set(list.map((i) => i.error))].slice(0, 3);
    return `<div class="lt-err"><span class="lt-err-ico">${ic('alert')}</span><div class="lt-err-b"><div class="lt-err-h"><b>${m.t}${accs.length === 1 ? ` · ${esc(accs[0])}` : ''}</b><small class="faint">${list.length} campanha${list.length === 1 ? '' : 's'} · ${accs.length === 1 ? esc(accs[0]) : `${accs.length} contas`}</small></div>
      <p class="muted">${k === 'other' && list.some((i) => lotErrPt(i.error)) ? [...new Set(list.map((i) => lotErrPt(i.error)).filter(Boolean))].slice(0, 3).map(esc).join(' ') : m.d}</p><div class="row">${m.a.map(([h, i, l]) => `<a class="btn sm" href="${h === 'tpl' ? tplLink : h}">${ic(i)}${l}</a>`).join('')}<details class="lt-raw"><summary>Detalhe</summary>${raw.map((r) => `<code class="mono">${esc(r)}</code>`).join('')}</details></div></div></div>`; };

  // por conta
  const accs = new Map();
  for (const i of items) {
    const k = i.advertiser_id;
    if (!accs.has(k)) accs.set(k, { name: i.account || k, bc: i.bc_name || (i.bc_id || (b.platform === 'meta' ? 'Contas da Meta' : 'Contas sem BC')), total: 0, done: 0, err: 0, run: 0, wait: 0, ok: 0, ads: 0, rej: 0, rev: 0 });
    const a = accs.get(k); a.total++;
    if (i.state === 'done') a.done++; else if (i.state === 'error') a.err++; else if (i.state === 'working') a.run++; else if (i.state === 'pending') a.wait++;
    const ads = i.review?.ads || []; a.ads += ads.length; a.ok += ads.filter(adApproved).length; a.rej += ads.filter((x) => /REJECT/i.test(x.status || '')).length; a.rev += Number(i.review?.pending) || 0;
  }
  const accList = [...accs.values()];
  const accChip = (a) => (a.err ? pill('err', `${a.err} erro${a.err === 1 ? '' : 's'}`) : a.run || a.wait ? `<span class="pill info${a.run ? ' live' : ''}"><i></i>${a.run ? 'subindo' : 'na fila'}</span>` : pill('ok', 'pronta'));
  const accRows = (f) => { const bcs = new Map(); for (const a of accList.filter((x) => f === 'all' || (f === 'err' ? x.err : x.run || x.wait))) { if (!bcs.has(a.bc)) bcs.set(a.bc, []); bcs.get(a.bc).push(a); }
    return [...bcs.entries()].map(([bc, list]) => { const t = list.reduce((s, a) => ({ total: s.total + a.total, done: s.done + a.done, err: s.err + a.err }), { total: 0, done: 0, err: 0 });
      return `<div class="lt-bch"><b>${esc(bc)}</b><span class="mono faint">${t.done}/${t.total} criadas</span>${t.err ? `<span class="err-t small">${t.err} erro${t.err === 1 ? '' : 's'}</span>` : ''}</div>${list.map((a) => `<div class="lt-acc"><span class="lt-an" title="${esc(a.name)}">${esc(a.name)}</span><span class="lt-ab">${splitBar([[a.done, 'ok'], [a.run, 'run'], [a.wait, 'wait'], [a.err, 'err']], a.total)}<small class="faint">${[a.run ? `${a.run} subindo` : '', a.wait ? `${a.wait} na fila` : ''].filter(Boolean).join(' · ')}</small></span>
        <span class="mono lt-ad${a.done === a.total ? ' ok-t' : ''}">${a.done}/${a.total}</span><span class="small lt-rev${a.rej ? ' err-t' : ' muted'}">${a.ads ? `${a.ok}/${a.ads} aprovados${a.rej ? ` · ${a.rej} reprovado${a.rej === 1 ? '' : 's'}` : a.rev ? ` · ${a.rev} em análise` : ''}` : '—'}</span><span class="lt-st">${accChip(a)}</span></div>`).join('')}`; }).join('') || '<p class="faint small" style="padding:12px 0">Nenhuma conta neste filtro.</p>'; };

  const header = `<div class="head lt-head"><nav class="crumbs"><a href="#massa">${ic('back')}Subir em massa</a><span class="faint">/</span><span class="mono">Lote #${b.id}</span></nav>
    <h1>${esc(b.name)}</h1>${running ? '<span class="pill info live"><i></i>Subindo</span>' : batchTag({ ...b, errors: err.length })}
    <span class="sub lt-meta"><span>${ic('modelos')}${esc(b.platform === 'meta' ? `Meta · catálogo ${cfg.mode === 'manual' ? 'manual' : 'Advantage+'}` : tplKindShort(b.kind))}</span><span>${ic('clock')}criado ${when(b.created_at)}</span>${running ? `<span class="lt-live">${pill('ok', 'atualiza sozinho a cada 3 s')}</span>` : ''}</span>
    <div class="push">${b.platform === 'meta' ? '' : `<a class="btn" href="/api/batches/${b.id}/plan.csv">${ic('file')}Planilha</a>`}${open ? `<button class="btn danger" id="cancel">${ic('x')}Cancelar o que falta</button>` : ''}
      ${b.activated_at && !b.paused_at ? `<button class="btn danger" id="pauseAll">${ic('pause')}Pausar o lote</button>` : ''}
      <button class="btn" id="actApproved"${done.length ? '' : ' disabled'}>${ic('tick')}Ativar aprovados</button><button class="btn${b.activated_at ? '' : ' primary'}" id="act"${done.length ? '' : ' disabled'}>${ic('play')}${b.activated_at ? 'Ativar de novo' : 'Ativar tudo'}</button></div></div>`;

  view().innerHTML = `${header}
  <div class="card lt-prog"><div class="lt-prog-l"><div class="lt-big"><b class="mono">${done.length}</b><span>de ${items.length} campanha${items.length === 1 ? '' : 's'} criada${items.length === 1 ? '' : 's'}</span></div>
      ${splitBar([[done.length, 'ok'], [working.length, 'run'], [pending.length, 'wait'], [err.length, 'err']], items.length)}
      <div class="legend"><span><i class="ok"></i>Criadas <b>${done.length}</b></span><span><i class="run"></i>Subindo agora <b>${working.length}</b></span><span><i></i>Na fila <b>${pending.length}</b></span><span><i class="err"></i>Com erro <b>${err.length}</b></span></div>
      ${running ? `<div class="lt-now">${lotEta(d.eta)}${now ? `<span>${pill('ok', 'Agora')}<span class="mono">${esc(now.account || now.advertiser_id)} · campanha ${now.seq} · ${esc(lotStepTxt(now.step) || 'começando')}</span></span>` : '<span class="mono faint">Aguardando a vez na fila…</span>'}<small class="faint">Pode fechar a página: a fila continua no servidor. Ativar agora liga só o que já foi criado.</small></div>` : ''}</div>
    <div class="lt-kpis"><div><small>Anúncios</small><b class="mono">${num(createdAds)}</b><span class="faint">de ${num(plannedAds)} planejados</span></div>
      <div><small>Aprovados${tip(`Anúncios que ${PW('o')} já aprovou na revisão. A revisão é lida de tempos em tempos.`)}</small><b class="mono ok-t">${num(approved)}</b><span class="faint">${inReview} em análise</span></div>
      <div><small>Reprovados</small><b class="mono${rejectedL.length ? ' err-t' : ''}">${rejectedL.length}</b><span class="faint">${rejectedL.length ? 'veja o motivo abaixo' : 'nenhum'}</span></div>
      ${b.paused_at ? `<div><small>Pausado</small><b class="lt-txt">${when(b.paused_at)}</b><span class="faint">todas as campanhas desligadas · ative de novo quando quiser</span></div></div></div>`
        : lotPartial(b) ? `<div><small>Ligadas agora${tip(`Lido ${PW('do')} a cada 5 min. Se você ligar ou pausar campanhas direto ${PW('no')}, aparece aqui.`)}</small><b class="mono warn-t">${b.camps_on} de ${b.camps_known}</b><span class="faint">${b.camps_known - b.camps_on} pausada${b.camps_known - b.camps_on === 1 ? '' : 's'} · "Ativar de novo" liga todas</span></div></div></div>`
        : `<div><small>Ativado</small><b class="lt-txt${b.activated_at ? ' ok-t' : ''}">${b.activated_at ? when(b.activated_at) : 'Ainda não'}</b><span class="faint">${b.activated_at ? 'rodando' : 'tudo pausado'}</span></div></div></div>`}
  ${err.length || retrying.length ? `<div class="card lt-errs"><div class="ms-ch"><div><h2>${err.length} campanha${err.length === 1 ? '' : 's'} com erro${tip('Erros agrupados pela causa. Corrija a causa e clique em Refazer: só os erros voltam para a fila, e o que já foi criado não é duplicado.')}</h2><p class="muted small">Corrija a causa e clique em Refazer: só os erros voltam para a fila. O que já foi criado não é duplicado.</p></div>${err.length ? `<div class="push"><button class="btn primary" id="retry">${ic('refresh')}Refazer ${err.length} erro${err.length === 1 ? '' : 's'}</button></div>` : ''}</div>
    ${[...groups.entries()].map(([k, l]) => errCard(k, l)).join('')}
    ${retrying.length ? `<div class="lt-retry">${ic('refresh')}<span>${retrying.length} campanha${retrying.length === 1 ? '' : 's'} esbarr${retrying.length === 1 ? 'ou' : 'aram'} num erro temporário ${PW('do')} e tenta${retrying.length === 1 ? '' : 'm'} de novo sozinha${retrying.length === 1 ? '' : 's'}. Não precisa fazer nada.</span></div>` : ''}</div>` : ''}
  <div class="lt-2col"><div class="card lt-accs"><div class="ms-ch"><h2>Por conta${tip(`Situação de cada conta: campanhas criadas e revisão dos anúncios ${PW('pelo')}.`)}</h2><div class="push">${seg('accf', [['all', `Todas <span class="n">${accList.length}</span>`], ['err', `Com erro <span class="n">${accList.filter((a) => a.err).length}</span>`], ['run', `Subindo <span class="n">${accList.filter((a) => a.run || a.wait).length}</span>`]], st.acc)}</div></div><div id="accRows">${accRows(st.acc)}</div></div>
    <div class="lt-colr">
      <div class="card"><h2>Reprovados ${PW('pelo')}${tip(`Anúncios que ${PW('o')} recusou na revisão. "Ativar aprovados" deixa estes de fora; o resto do lote roda normal.`)}</h2>
        ${rejectedL.length ? `<ul class="lt-rej">${rejectedL.slice(0, 12).map((a) => `<li><b class="err-t">${ic('x')}${esc(a.reason || a.status)}</b><code class="mono">${esc(a.campaign)}</code><code class="mono faint">anúncio ${esc(a.ad_id)}</code></li>`).join('')}</ul><p class="muted small">Para corrigir: ajuste o texto no modelo ou troque o vídeo e suba um lote novo só com ele.</p>` : `<p class="muted small lt-none">${ic('tick')}Nenhum anúncio reprovado${inReview ? ` · ${inReview} ainda em análise` : ''}.</p>`}</div>
      <div class="card"><h2>Custo quando ativar${tip(`O máximo por dia se ${PW('o')} gastar o orçamento inteiro de cada campanha.`)}</h2><div class="ms-cost"><b class="mono">${money(perCamp * done.length, cur)}</b><em>/dia</em></div>
        <p class="muted small">${done.length} campanha${done.length === 1 ? '' : 's'} criada${done.length === 1 ? '' : 's'} × ${money(perCamp, cur)}.${open + err.length ? ` As ${open + err.length} que faltam somam ${money(perCamp * (open + err.length), cur)}/dia quando subirem.` : ''}</p></div></div></div>
  <div class="card lt-tab"><div class="ms-tools"><span id="tf"></span><div class="push"><label class="tpl-search ms-q">${ic('search')}<input id="iq" type="search" placeholder="Buscar campanha ou ID" value="${esc(st.q)}" aria-label="Buscar campanha"></label>${b.platform === 'meta' ? '' : `<a class="btn" href="/api/batches/${b.id}/plan.csv">${ic('download')}Planilha</a>`}</div></div><div id="rows"></div></div>
  <div class="lt-mbar"${b.activated_at && !open ? ' hidden' : ''}><span><small class="faint">Gasto máximo ao ativar</small><b class="mono">${money(perCamp * done.length, cur)}/dia</b></span><button class="btn" data-act-m="1"${done.length ? '' : ' disabled'}>Só aprovados</button><button class="btn primary" data-act-m="0"${done.length ? '' : ' disabled'}>${ic('play')}Ativar tudo</button></div>`;

  const FILT = { all: () => true, done: (i) => i.state === 'done', run: (i) => ['pending', 'working'].includes(i.state), err: (i) => i.state === 'error', rej: (i) => (i.review?.ads || []).some((a) => /REJECT/i.test(a.status || '')) };
  const drawRows = () => {
    const counts = Object.fromEntries(Object.entries(FILT).map(([k, f]) => [k, items.filter(f).length]));
    $('#tf').innerHTML = seg('tf2', [['all', `Todas <span class="n">${counts.all}</span>`], ['done', `Criadas <span class="n">${counts.done}</span>`], ['run', `Subindo e na fila <span class="n">${counts.run}</span>`], ['err', `Com erro <span class="n">${counts.err}</span>`], ['rej', `Com reprovado <span class="n">${counts.rej}</span>`]], st.f);
    const q = fold(st.q);
    const rows = items.filter(FILT[st.f]).filter((i) => !q || fold(`${i.campaign_name} ${i.campaign_id} ${i.account}`).includes(q));
    const pages = Math.max(1, Math.ceil(rows.length / 10)); st.page = Math.min(st.page, pages - 1);
    const page = rows.slice(st.page * 10, st.page * 10 + 10);
    $('#rows').innerHTML = rows.length ? `<table class="lt-table"><thead><tr><th>Nº</th><th>Conta</th><th>Campanha</th><th>Etapa${tip('Preparar conta, enviar vídeos, campanha, conjunto e anúncios. No erro, mostra onde parou.')}</th><th>Revisão</th><th>Situação</th></tr></thead><tbody>${page.map((i) => {
      const ads = i.review?.ads || [], ok = ads.filter(adApproved).length, rej = ads.filter((a) => /REJECT/i.test(a.status || '')).length, sx = lotStepIdx(i.step);
      const bar = `<span class="lt-steps${i.state === 'error' ? ' err' : ''}" title="${esc(i.step || '')}">${LOT_STEPS.map((_, n) => `<i class="${n < sx || i.state === 'done' ? 'on' : n === sx && i.state !== 'pending' ? (i.state === 'error' ? 'bad' : 'cur') : ''}"></i>`).join('')}</span>`;
      const stepTxt = i.state === 'done' ? (i.campaign_status === 'ENABLE' ? 'ligada' : i.campaign_status ? 'pausada' : b.activated_at && !b.paused_at ? 'criado e ativado' : 'criado (pausado)') : i.state === 'error' ? `parou em: ${esc(LOT_STEPS[Math.min(sx, 4)].toLowerCase())}` : i.state === 'pending' ? 'esperando a vez' : i.state === 'canceled' ? 'cancelada' : esc(lotStepTxt(i.step));
      const sit = { pending: pill('off', 'na fila'), working: '<span class="pill info live"><i></i>subindo</span>', done: pill('ok', 'criada'), error: pill('err', 'erro'), canceled: pill('off', 'cancelada') }[i.state] || esc(i.state);
      const why = i.state === 'error' ? `<small class="err-t lt-why" title="${esc(i.error || '')}">${esc((!LOT_ERR[i.error_kind] || i.error_kind === 'other') && lotErrPt(i.error) ? lotErrPt(i.error) : (LOT_ERR[i.error_kind] || LOT_ERR.other).t)}</small>` : i.state === 'pending' && i.error ? '<small class="faint lt-why">tenta de novo em 1 min</small>' : '';
      const fix = i.state === 'error' ? `<span class="lt-fix">${(i.video_errors || []).slice(0, 3).map((v) => `<button type="button" class="btn sm" data-rv="${v.video_id}" data-adv="${esc(i.advertiser_id)}" title="${esc(`${v.name}: ${v.error || ''}`)}">${ic('video')}Refazer vídeo${(i.video_errors || []).length > 1 ? ` ${esc(String(v.name).slice(0, 14))}` : ''}</button>`).join('')}<button type="button" class="btn sm" data-ri="${i.id}" aria-label="Refazer a campanha ${i.seq}">${ic('refresh')}Refazer</button></span>` : '';
      return `<tr><td class="mono faint">${i.seq}</td><td class="nowrap">${esc(i.account || i.advertiser_id)}</td><td><code class="mono lt-cn">${esc(i.campaign_name)}</code><small class="mono faint">${i.campaign_id ? esc(i.campaign_id) : 'ainda sem ID'}</small></td>
        <td>${bar}<small class="faint">${stepTxt}</small></td><td class="small nowrap${rej ? ' err-t' : ''}">${ads.length ? `${ok}/${ads.length} ${rej ? `· ${rej} reprovado${rej === 1 ? '' : 's'}` : i.review?.pending ? `· ${i.review.pending} em análise` : 'aprovados'}` : '—'}</td><td>${sit}${why}${fix}</td></tr>`; }).join('')}</tbody></table>
      <div class="lt-pg"><span class="faint small">${page.length} de ${rows.length} campanha${rows.length === 1 ? '' : 's'} nesta página</span>${pages > 1 ? `<div class="row"><span class="mono faint small">${st.page + 1}/${pages}</span><button class="btn icon sm" data-pg="-1" aria-label="Página anterior"${st.page ? '' : ' disabled'}>${ic('back')}</button><button class="btn icon sm" data-pg="1" aria-label="Próxima página"${st.page < pages - 1 ? '' : ' disabled'}>${ic('arrow')}</button></div>` : ''}</div>`
      : `<div class="tpl-none">${ic('search')}<div><b>Nenhuma campanha neste filtro</b></div></div>`;
  };
  drawRows();
  $('#rows').onclick = (e) => {
    const p = e.target.closest('[data-pg]'); if (p) { st.page += Number(p.dataset.pg); drawRows(); return; }
    const ri = e.target.closest('[data-ri]');
    if (ri) return run(ri, async () => { await api('POST', `/api/batches/${id}/items/${ri.dataset.ri}/retry`); toast('Campanha de volta na fila'); route(); });
    const rv = e.target.closest('[data-rv]');
    if (rv) return run(rv, async () => {
      const r = await api('POST', `/api/videos/${rv.dataset.rv}/retry`, { advertiser_id: rv.dataset.adv });
      if (!r.ok) throw new Error(`o vídeo falhou de novo: ${lotErrPt(r.error) || r.error}`);
      toast(`Vídeo enviado à conta${r.requeued ? ` · ${r.requeued} campanha${r.requeued === 1 ? '' : 's'} de volta na fila` : ''}`); route();
    });
  };
  $('#tf').onchange = (e) => { if (e.target.id === 'tf2') { st.f = segValue(e.target); st.page = 0; drawRows(); } };
  $('#accf').onchange = (e) => { st.acc = segValue(e.currentTarget); $('#accRows').innerHTML = accRows(st.acc); };
  $('#iq').oninput = (e) => { st.q = e.target.value; st.page = 0; drawRows(); };

  // Ativar: janela própria com escolha, contagem, gasto máximo e ciência
  const adsAll = createdAds;
  const groupsDone = done.reduce((s, i) => s + (i.plan?.adgroups || []).filter((g) => g.adgroup_id).length, 0);
  const activate = (onlyApproved) => {
    let only = onlyApproved;
    modal(`Ativar o lote #${b.id}?`, `<div class="lt-act"><p class="muted">Ao ativar, as campanhas começam a rodar e a <b>gastar dinheiro</b> hoje.</p>
      <button type="button" class="opt-card lt-opt" data-only="1"><span class="radio"></span><span><b>Só anúncios aprovados <span class="pill ok">Recomendado</span></b><small>Reprovados e em análise ficam pausados</small></span><b class="mono">${num(approved)}</b></button>
      <button type="button" class="opt-card lt-opt" data-only="0"><span class="radio"></span><span><b>Tudo que já foi criado</b><small>Inclui ${inReview} anúncio${inReview === 1 ? '' : 's'} em análise</small></span><b class="mono">${num(adsAll)}</b></button>
      <div class="lt-act-k"><div><small>Campanhas</small><b class="mono">${done.length}</b></div><div><small>Conjuntos</small><b class="mono">${groupsDone}</b></div><div><small>Anúncios</small><b class="mono" id="actN"></b></div></div>
      <div class="lt-max"><span>Gasto máximo por dia</span><b class="mono">${money(perCamp * done.length, cur)}</b></div>
      ${open + err.length ? `<p class="faint small">As ${open + err.length} campanhas que ainda não subiram continuam pausadas. Você ativa de novo quando terminarem.</p>` : ''}
      <label class="inline lt-ack"><input type="checkbox" id="ack"><span>Entendi que isso começa a gastar agora</span></label></div>`,
    `<button class="btn primary" id="actGo" disabled>${ic('play')}<span></span></button>`, (dlg) => {
      const sync = () => { $$('[data-only]', dlg).forEach((x) => x.classList.toggle('on', (x.dataset.only === '1') === only)); const n = only ? approved : adsAll; $('#actN', dlg).textContent = num(n); $('#actGo span', dlg).textContent = `Ativar ${num(n)} anúncio${n === 1 ? '' : 's'}`; $('#actGo', dlg).disabled = !$('#ack', dlg).checked || !n; };
      dlg.addEventListener('click', (e) => { const o = e.target.closest('[data-only]'); if (o) { only = o.dataset.only === '1'; sync(); } });
      $('#ack', dlg).onchange = sync; sync();
      $('#actGo', dlg).onclick = (e) => run(e.currentTarget, async () => {
        const r = await api('POST', `/api/batches/${id}/activate`, { onlyApproved: only });
        dlg.close();
        toast(`Lote ativado: ${r.campaigns} campanhas, ${r.adgroups} conjuntos e ${r.ads} anúncios${r.errors.length ? ` · ${r.errors.length} erro(s)` : ''}`, 7000);
        route();
      });
    });
  };
  $('#act').onclick = () => activate(false); $('#actApproved').onclick = () => activate(true);
  // Pausar o lote: desliga todas as campanhas dele no TikTok (param de gastar na hora)
  $('#pauseAll') && ($('#pauseAll').onclick = async (e) => {
    const btn = e.target.closest('button');
    if (!(await confirmBox(`Pausar o lote #${b.id}?`, `As ${done.length} campanha${done.length === 1 ? '' : 's'} do lote param de entregar e de gastar ${PW('no')} agora. Para voltar, use "Ativar de novo".`, 'Pausar o lote', true))) return;
    run(btn, async () => {
      const r = await api('POST', `/api/batches/${id}/pause`);
      toast(`Lote pausado: ${r.campaigns} campanha${r.campaigns === 1 ? '' : 's'}${r.errors.length ? ` · ${r.errors.length} erro(s): ${r.errors[0]}` : ''}`, 7000);
      route();
    });
  });
  $$('[data-act-m]').forEach((x) => (x.onclick = () => activate(x.dataset.actM === '1')));
  $('#retry') && ($('#retry').onclick = (e) => run(e.currentTarget, async () => { await api('POST', `/api/batches/${id}/retry`); toast('Erros de volta na fila'); route(); }));
  $('#cancel') && ($('#cancel').onclick = async (e) => { if (await confirmBox('Cancelar o que falta?', `As ${open} campanhas que ainda não subiram saem da fila. O que já foi criado continua.`, 'Cancelar o que falta', true)) run(e.target.closest('button'), async () => { await api('POST', `/api/batches/${id}/cancel`); route(); }); });
  // atualiza sozinho enquanto há fila (sem tirar o foco da busca nem fechar a janela de ativação)
  clearTimeout(ROUTES.lote.t);
  if (open) ROUTES.lote.t = setTimeout(() => { if (location.hash !== `#lote/${id}` || $('dialog[open]')) { if (location.hash === `#lote/${id}`) ROUTES.lote.t = setTimeout(() => route(), 3000); return; } const f = document.activeElement?.id === 'iq'; route().then(() => { if (f) { const i = $('#iq'); i?.focus(); i?.setSelectionRange(99, 99); } }); }, 3000);
};
