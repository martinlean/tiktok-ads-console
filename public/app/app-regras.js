// Kardume: tela "regras" (regra automática em frases, modo, simulação antes de salvar, travas, agora e histórico).
// Carregado antes de app-boot.js; escopo global único. Usa pnIc/pnCsv de app-painel.js.
const RG_KEYS = ['pause_enabled', 'resume_enabled', 'mode', 'min_spend', 'min_roi', 'max_actions', 'pause_max_age_min', 'resume_max_age_min', 'wait_after_spend_min', 'fx', 'sales_source_ok'];
const RG_PRESETS = [['Cauteloso', 20, 1.5], ['Equilibrado', 9.6, 2], ['Rigoroso', 5, 2.5]];
const RG_CUR = ['BRL', 'USD', 'EUR', 'MXN', 'GBP'];
const RG_WHY = { nosale: 'Gastou e não vendeu', lowroi: 'Vendeu, mas o ROI ficou abaixo da meta', resume: 'Venda chegou: o ROI voltou à meta', stale: 'Gasto lido há muito tempo: espera a próxima leitura', fx: 'Venda em outra moeda sem câmbio configurado' };
const rgRoi = (v) => num(v, 1);
const rgSame = (a, b) => JSON.stringify(a) === JSON.stringify(b);

ROUTES.regras = async () => {
  const d = await api('GET', '/api/rules');
  const st = ROUTES.regras.st = { d, saved: rgPick(d.settings), draft: rgPick(d.settings), prev: { decisions: d.decisions, active: d.active }, agora: 'all', hist: 'all', q: '', more: [], open: new Set(), lastOn: null };
  rgPaint(st);
};
function rgPick(s) { const o = {}; for (const k of RG_KEYS) o[k] = k === 'fx' ? { ...(s.fx || {}) } : s[k]; return o; }
const rgChanges = (st) => RG_KEYS.filter((k) => !rgSame(st.draft[k], st.saved[k]));

// Simulação com o rascunho (o servidor roda a mesma conta da regra, sem salvar)
let rgT = null;
function rgSimulate(st) {
  clearTimeout(rgT);
  rgT = setTimeout(async () => {
    try { st.prev = await api('POST', '/api/rules/preview', st.draft); if (ROUTES.regras.st === st) rgPaint(st, true); } catch (e) { toast(`Erro: ${e.message}`, 5000); }
  }, 250);
}
const rgCount = (dec, s) => ({ pause: dec.filter((x) => x.action === 'pause').length, resume: dec.filter((x) => x.action === 'resume').length, skip: dec.filter((x) => x.action === 'skip').length,
  pauseOn: s.pause_enabled ? dec.filter((x) => x.action === 'pause').length : 0, resumeOn: s.resume_enabled ? dec.filter((x) => x.action === 'resume').length : 0 });

function rgPaint(st, soft = false) {
  const { d, draft: s } = st;
  const scrollY = window.scrollY;
  const ch = rgChanges(st), c = rgCount(st.prev.decisions, s);
  const td = d.days.filter((x) => x.day === d.today), sumIf = (f) => td.filter(f).reduce((a, x) => a + x.n, 0);
  const today = { paused: sumIf((x) => x.action === 'pause' && x.mode === 'act' && x.ok), resumed: sumIf((x) => x.action === 'resume' && x.mode === 'act' && x.ok), notify: sumIf((x) => x.mode === 'notify'), failed: sumIf((x) => x.ok === false) };
  const runAge = d.last_run ? (Date.now() - new Date(d.last_run)) / 1000 : null;
  const running = d.feature && (s.pause_enabled || s.resume_enabled) && runAge !== null && runAge < 300;
  const on = s.pause_enabled || s.resume_enabled;
  const preset = RG_PRESETS.find(([, sp, r]) => Number(s.min_spend) === sp && Number(s.min_roi) === r)?.[0];
  const fxRows = Object.entries(s.fx || {});
  const pauseSpend = st.prev.decisions.filter((x) => x.action === 'pause').reduce((a, x) => a + x.spend, 0);
  const changes = c.pauseOn + c.resumeOn;

  view().innerHTML = `<div class="head rg-head"><div class="eyebrow">${ic('regras')}Anúncios</div><h1>Regras</h1>
    <span class="sub rg-run"><span class="pn-live${running ? '' : ' off'}"><i></i>${running ? 'Rodando' : on ? 'Aguardando o worker' : 'Desligada'}</span><span class="pn-sep"></span>confere os conjuntos a cada minuto${d.last_run ? `<span class="pn-sep"></span><span class="mono">última rodada ${rgAgo(d.last_run)}</span>` : ''}</span>
    <div class="push"><label class="pn-pill rg-master${on ? ' on' : ''}"><span>Regra ligada</span>${tip('Liga ou desliga pausar e religar juntos. Desligada, a regra não calcula nem avisa.')}<input type="checkbox" id="rgOn" role="switch" ${on ? 'checked' : ''} ${d.feature ? '' : 'disabled'}></label></div></div>
  ${d.feature ? '' : `<div class="card rg-lock">${ic('lock')}<div><b>Regra automática</b><span class="pill ok rg-lock-p"><i></i>Planos Pro e Escala</span><p class="small muted">Pausa sozinha o conjunto que gasta sem vender e religa quando a venda chega. Você pode montar a regra e ver a simulação; para ligar, mude de plano.</p></div><a class="btn primary" href="#assinatura">Ver planos</a></div>`}
  <div class="card rg-top"><div class="rg-mode"><div class="fld"><label>Modo${tip('Só avisar: calcula e avisa no Telegram, sem mexer no TikTok. Agir: pausa e religa de verdade. Comece avisando por 2 ou 3 dias.')}</label>${seg('rgMode', [['notify', `${pnIc('send')}Só avisar`], ['act', `${pnIc('zap')}Agir no TikTok`]], s.mode)}</div></div>
    <div class="rg-stat"><small>Pausou hoje</small><b class="err-t">${num(today.paused)}</b></div><div class="rg-stat"><small>Religou hoje</small><b class="ok-t">${num(today.resumed)}</b></div>
    <div class="rg-stat"><small>Só avisos</small><b>${num(today.notify)}</b></div><div class="rg-stat"><small>Falhas${tip('Vezes em que o TikTok recusou pausar ou religar. O motivo aparece no histórico.')}</small><b class="${today.failed ? 'err-t' : ''}">${num(today.failed)}</b></div>
    <div class="rg-banner ${s.mode === 'act' ? 'act' : ''}">${s.mode === 'act' ? `${pnIc('zap')}<span><b>Agindo no TikTok.</b> A regra pausa e religa conjuntos de verdade, até ${num(s.max_actions)} por rodada.</span>` : `${pnIc('send')}<span><b>Só avisando.</b> A regra calcula e avisa, mas não pausa nada. Compare com o que você faria antes de mudar para agir.</span>`}</div></div>

  <div class="rg-grid"><div class="card rg-build"><div class="chart-head"><h2>Como a regra decide</h2>${d.feature ? '' : '<span class="pill push">Plano Pro</span>'}</div>
      <div class="rg-rule${s.pause_enabled ? '' : ' off'}"><div class="rg-rule-h"><span class="rg-ico p">${ic('pause')}</span><b>Pausar</b>${tip('Olha cada conjunto ativo pelo gasto e pelas vendas do dia, no fuso da conta.')}<label class="tgl push"><input type="checkbox" id="rgPause" ${s.pause_enabled ? 'checked' : ''} aria-label="Pausar ligado"><i></i></label></div>
        <p class="rg-sent">Quando um conjunto ativo gastar ${rgPillBtn('min_spend', money(s.min_spend))} ou mais no dia e o ROI ficar abaixo de ${rgPillBtn('min_roi', rgRoi(s.min_roi))}, <b>pausar</b>.</p>
        <div class="rg-tags"><span class="rg-tag">Sem venda conta como ROI 0</span><span class="rg-tag err">${num(c.pause)} conjunto${c.pause === 1 ? ' se encaixa' : 's se encaixam'} agora</span></div></div>
      <div class="rg-rule${s.resume_enabled ? '' : ' off'}"><div class="rg-rule-h"><span class="rg-ico r">${ic('play')}</span><b>Religar</b>${tip('Só religa o que a própria regra pausou. O que você pausou à mão fica pausado.')}<label class="tgl push"><input type="checkbox" id="rgResume" ${s.resume_enabled ? 'checked' : ''} aria-label="Religar ligado"><i></i></label></div>
        <p class="rg-sent">Religar o conjunto que a regra pausou quando a venda atrasada chegar e o ROI voltar a ${rgPillBtn('min_roi', rgRoi(s.min_roi))} ou mais.</p>
        <div class="rg-tags"><span class="rg-tag">Mesmo ROI da pausa</span><span class="rg-tag ok">${num(c.resume)} conjunto${c.resume === 1 ? ' voltaria' : 's voltariam'} agora</span></div></div>
      <div class="fld rg-presets"><label>Pontos de partida${tip('Preenchem o gasto mínimo e o ROI de uma vez. Dá para ajustar depois.')}</label><div class="rg-pre">${RG_PRESETS.map(([n, sp, r]) => `<button type="button" class="rg-pre-b${preset === n ? ' on' : ''}" data-pre="${n}"><b>${n}${preset === n ? ic('check') : ''}</b><small class="mono">${money(sp)} · ROI ${rgRoi(r)}</small></button>`).join('')}</div></div>
      <div class="rg-save${ch.length ? ' dirty' : ''}"><span>${ch.length ? `<i></i>${ch.length} alteraç${ch.length === 1 ? 'ão' : 'ões'} não salva${ch.length === 1 ? '' : 's'}` : `${ic('check')}Tudo salvo`}</span>
        <button type="button" class="btn ghost" id="rgUndo" ${ch.length ? '' : 'disabled'}>Descartar</button><button type="button" class="btn primary" id="rgSave" ${ch.length ? '' : 'disabled'}>${ic('check')}Salvar regra</button></div></div>
    <div class="rg-side">
      <div class="card rg-sim"><div class="chart-head"><h2>Se salvar agora${tip('Simulação com os valores da tela, antes de salvar. Conta só o que está ligado.')}</h2></div>
        <div class="rg-sim-n"><b>${num(changes)}</b><span>de ${num(st.prev.active || 0)} conjuntos ativos ${changes === 1 ? 'muda' : 'mudam'}</span></div>
        <div class="rg-stack" aria-hidden="true">${[['p', c.pauseOn], ['r', c.resumeOn], ['s', c.skip]].map(([k, n]) => (n ? `<i class="${k}" style="flex:${n}"></i>` : '')).join('')}${!c.pauseOn && !c.resumeOn && !c.skip ? '<i class="z"></i>' : ''}</div>
        <ul class="rg-leg"><li><i class="p"></i>Pausariam<b class="mono">${num(c.pauseOn)}</b></li><li><i class="r"></i>Religaria${c.resumeOn === 1 ? '' : 'm'}<b class="mono">${num(c.resumeOn)}</b></li><li><i class="s"></i>Fora do julgamento${tip('Conjuntos que a regra não julga agora: gasto lido há muito tempo ou venda em moeda sem câmbio.')}<b class="mono">${num(c.skip)}</b></li></ul>
        <div class="rg-sim-f"><span>Gasto de hoje desses ${num(c.pause)}</span><b class="mono">${money(pauseSpend)}</b></div></div>
      <div class="card rg-safe"><h2>Travas de segurança</h2>
        <div class="rg-safe-row"><span>Máximo por rodada${tip('Quantos conjuntos a regra pausa ou religa, no máximo, a cada minuto. Protege contra um erro de leitura pausar tudo.')}</span><div class="rg-step"><button type="button" class="btn icon sm ghost" data-step="-1" aria-label="Diminuir">${pnIc('minus')}</button><input id="rgMax" class="mono" inputmode="numeric" value="${num(s.max_actions)}" aria-label="Máximo por rodada"><button type="button" class="btn icon sm ghost" data-step="1" aria-label="Aumentar">${ic('plus')}</button></div></div>
        <div class="rg-safe-row"><span>Fonte de vendas no ar${tip('Desligue se o webhook do gateway estiver com problema: a regra para de agir. Uma falha de leitura nunca vira "zero vendas".')}<small class="${d.last_sale_at ? '' : 'faint'}"><i class="rg-dot${s.sales_source_ok ? '' : ' off'}"></i>${d.last_sale_at ? `Webhook recebendo · última venda ${ago(d.last_sale_at)}` : 'nenhuma venda recebida ainda'}</small></span><label class="tgl"><input type="checkbox" id="rgSrc" ${s.sales_source_ok ? 'checked' : ''} aria-label="Fonte de vendas no ar"><i></i></label></div>
        <div class="rg-safe-row col"><span>Câmbio das vendas${tip('Para vendas numa moeda diferente da conta do TikTok. Sem câmbio, o conjunto fica fora do julgamento.')}</span>
          ${fxRows.map(([k, v], i) => { const [a, b] = k.split(':'); return `<div class="rg-fx"><span class="mono">1</span><select data-fxa="${i}" aria-label="Moeda da venda">${RG_CUR.map((x) => `<option ${x === a ? 'selected' : ''}>${x}</option>`).join('')}</select>${ic('chevron')}<select data-fxb="${i}" aria-label="Moeda da conta">${RG_CUR.map((x) => `<option ${x === b ? 'selected' : ''}>${x}</option>`).join('')}</select><input data-fxv="${i}" class="mono" inputmode="decimal" value="${num(v, 2)}" aria-label="Taxa"><button type="button" class="btn icon sm ghost" data-fxx="${i}" aria-label="Remover câmbio">${ic('x')}</button></div>`; }).join('')}
          <button type="button" class="btn sm rg-fx-add" id="rgFxAdd">${ic('plus')}Adicionar moeda</button></div>
        <details class="rg-adv"${st.advOpen ? ' open' : ''}><summary>${pnIc('sliders')}Avançado<small>3 ajustes de tempo</small>${pnIc('caret')}</summary>
          <div class="rg-adv-in">${field('Pausar só com gasto lido há até (min)', `<input id="rgA1" inputmode="numeric" value="${num(s.pause_max_age_min)}">`, 'Se a última leitura do gasto for mais velha que isso, a regra não pausa.')}
          ${field('Religar só com gasto lido há até (min)', `<input id="rgA2" inputmode="numeric" value="${num(s.resume_max_age_min)}">`, 'Para religar, a leitura precisa ser recente: evita religar com dado velho.')}
          ${field('Esperar venda atrasada (min)', `<input id="rgA3" inputmode="numeric" value="${num(s.wait_after_spend_min)}">`, 'Tempo extra depois do gasto para a venda chegar pelo webhook antes de julgar.')}</div></details></div>
    </div></div>
  ${rgAgora(st)}
  ${rgHist(st)}`;
  if (soft) window.scrollTo(0, scrollY);
  rgBind(st);
}
const rgPillBtn = (k, label) => `<button type="button" class="rg-pill" data-edit="${k}" aria-haspopup="dialog">${label}${pnIc('caret')}</button>`;
const rgAgo = (d) => { const s = Math.max(0, Math.round((Date.now() - new Date(d)) / 1000)); return s < 60 ? `há ${s} s` : ago(d); };

function rgAgora(st) {
  const dec = st.d.decisions, s = st.saved, f = st.agora;
  const n = { all: dec.length, pause: dec.filter((x) => x.action === 'pause').length, resume: dec.filter((x) => x.action === 'resume').length, skip: dec.filter((x) => x.action === 'skip').length };
  const list = dec.filter((x) => f === 'all' || x.action === f);
  const mx = Math.max(Number(s.min_spend) * 1.5, ...dec.map((x) => x.spend), 0.01);
  return `<div class="card rg-now"><div class="chart-head"><h2>Agora${tip('O que a regra salva faria se rodasse neste minuto. Atualiza a cada leitura do gasto.')}</h2><span class="small faint">com a regra salva</span>
    <span class="push">${seg('rgAgora', [['all', `Todos <span class="mono">${n.all}</span>`], ['pause', `Pausar <span class="mono">${n.pause}</span>`], ['resume', `Religar <span class="mono">${n.resume}</span>`], ['skip', `Fora <span class="mono">${n.skip}</span>`]], f)}</span></div>
    ${list.length ? `<table class="rg-table"><thead><tr><th>Conjunto</th><th>Gasto hoje</th><th class="n">Vendas</th><th class="n">ROI</th><th>Decisão</th></tr></thead><tbody>${list.map((x) => `<tr><td class="rg-nm"><b>${esc(x.name || 'Conjunto')}</b><small>${esc(x.account || '')}</small></td>
      <td class="rg-sp"><span class="mono">${money(x.spend)}</span><span class="rg-bar"><i style="width:${Math.min(100, (x.spend / mx) * 100).toFixed(1)}%"></i><em style="left:${Math.min(100, (Number(s.min_spend) / mx) * 100).toFixed(1)}%"></em></span></td>
      <td class="n">${num(x.sales)}</td><td class="n"><span class="roi ${x.roi == null ? '' : x.roi >= s.min_roi ? 'ok' : 'err'}">${x.roi == null ? '—' : `${num(x.roi, 2)}×`}</span></td>
      <td>${x.action === 'pause' ? pill('err', 'Pausar') : x.action === 'resume' ? pill('ok', 'Religar') : pill('off', 'Fora do julgamento')}<small class="rg-why">${RG_WHY[x.code] || esc(x.reason)}</small></td></tr>`).join('')}</tbody></table>
      <p class="small faint rg-mark"><span class="rg-mk"></span>marca do gasto mínimo (${money(s.min_spend)}) na barra de gasto</p>`
    : `<div class="empty rg-ok"><div class="ico">${ic('check', 'lg')}</div><b>${f === 'all' ? 'Tudo dentro do alvo' : 'Nada nesse filtro'}</b><p>${f === 'all' ? `${num(st.d.active || 0)} conjuntos ativos. Nenhum gastou ${money(s.min_spend)} sem chegar ao ROI ${rgRoi(s.min_roi)}.` : 'Troque o filtro para ver os outros.'}</p></div>`}</div>`;
}

function rgHist(st) {
  const d = st.d, acts = [...d.actions, ...st.more];
  const f = st.hist, q = st.q.trim().toLowerCase();
  const pick = acts.filter((a) => (f === 'all' || (f === 'pause' && a.action === 'pause' && a.mode === 'act') || (f === 'resume' && a.action === 'resume' && a.mode === 'act') || (f === 'notify' && a.mode === 'notify') || (f === 'fail' && a.ok === false))
    && (!q || `${a.adgroup_name || ''} ${a.account || ''}`.toLowerCase().includes(q)));
  // 7 dias
  const days = Array.from({ length: 7 }, (_, i) => daysBefore(d.today, 6 - i));
  const per = days.map((day) => ({ day, p: d.days.filter((x) => x.day === day && x.action === 'pause' && x.mode === 'act' && x.ok).reduce((a, x) => a + x.n, 0), r: d.days.filter((x) => x.day === day && x.action === 'resume' && x.mode === 'act' && x.ok).reduce((a, x) => a + x.n, 0), w: d.days.filter((x) => x.day === day && x.mode === 'notify').reduce((a, x) => a + x.n, 0) }));
  const mx = Math.max(1, ...per.map((x) => Math.max(x.p, x.r, x.w)));
  const wd = (day) => (day === d.today ? 'hoje' : new Date(`${day}T12:00:00Z`).toLocaleDateString('pt-BR', { weekday: 'short', timeZone: 'UTC' }).replace('.', ''));
  // agrupa por dia; avisos repetidos no mesmo minuto viram uma linha
  const lim = st.histShow || 40, page = pick.slice(0, lim);
  const groups = []; let cur = null;
  for (const a of page) {
    const t = new Date(a.at), day = localDay(t.getTime()), hm = t.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    if (!cur || cur.day !== day) groups.push(cur = { day, rows: [] });
    const last = cur.rows[cur.rows.length - 1];
    if (a.mode === 'notify' && last && last.notify && last.hm === hm && last.action === a.action) last.items.push(a);
    else cur.rows.push(a.mode === 'notify' ? { notify: true, hm, action: a.action, items: [a] } : { hm, a });
  }
  const why = (a) => (a.action === 'resume' ? RG_WHY.resume : Number(a.sales) ? RG_WHY.lowroi : RG_WHY.nosale);
  const line = (a, hm) => `<tr><td class="mono rg-hm">${hm}</td><td class="rg-nm"><b>${esc(a.adgroup_name || 'Conjunto')}</b><small>${esc(a.account || '')}${a.account ? ' · ' : ''}${why(a)}</small></td>
    <td>${a.mode === 'notify' ? `<span class="rg-act w">${pnIc('send')}${a.action === 'pause' ? 'pausaria' : 'religaria'}</span>` : `<span class="rg-act ${a.action === 'pause' ? 'p' : 'r'}">${a.action === 'pause' ? ic('pause') : ic('play')}${a.action === 'pause' ? 'pausou' : 'religou'}</span>`}</td>
    <td class="n mono">${money(a.spend)}</td><td class="n mono">${num(a.sales)}</td><td class="n mono">${a.roi == null ? '—' : `${num(a.roi, 2)}×`}</td>
    <td>${a.ok === true ? pill('ok', 'feito') : a.ok === false ? `<span class="pill err" title="${esc(a.error || '')}"><i></i>falhou · ${esc(String(a.error || 'TikTok recusou').replace(/^o TikTok recusou:\s*/i, 'TikTok recusou: ').slice(0, 48))}</span>` : '<span class="faint small">aviso</span>'}</td></tr>`;
  const accs = (items) => { const u = [...new Set(items.map((x) => x.account).filter(Boolean))]; return u.length > 3 ? `${u.slice(0, 3).join(', ')} e mais ${u.length - 3}` : u.join(', ').replace(/, ([^,]*)$/, ' e $1'); };
  return `<div class="card rg-hist"><div class="chart-head"><h2>Histórico${tip('Tudo o que a regra pausou, religou ou só avisou, com o motivo. Avisos repetidos do mesmo minuto entram agrupados.')}</h2><button type="button" class="btn sm push" id="rgCsv">${ic('download')}Exportar CSV</button></div>
    <div class="rg-hist-top"><div class="rg-7"><div class="legend"><span><i class="pn-sw-p"></i>pausou</span><span><i class="pn-sw-r"></i>religou</span><span class="faint">7 dias</span></div>
      <div class="rg-7-bars">${per.map((x) => `<div title="${wd(x.day)}: ${x.p} pausados, ${x.r} religados, ${x.w} avisos"><span><i class="p" style="height:${(x.p / mx) * 56}px"></i><i class="r" style="height:${(x.r / mx) * 56}px"></i></span><small class="${x.day === d.today ? 'on' : ''}">${wd(x.day)}</small></div>`).join('')}</div></div>
      <div class="rg-hist-f">${seg('rgHistF', [['all', 'Tudo'], ['pause', 'Pausou'], ['resume', 'Religou'], ['notify', 'Avisos'], ['fail', 'Falhas']], f)}<label class="cp-search">${ic('search')}<input id="rgQ" value="${esc(st.q)}" placeholder="Buscar conjunto ou conta" aria-label="Buscar no histórico"></label></div></div>
    ${groups.length ? `<table class="rg-table"><thead><tr><th>Hora</th><th>Conjunto</th><th>Ação</th><th class="n">Gasto</th><th class="n">Vendas</th><th class="n">ROI</th><th>Resultado</th></tr></thead>
      ${groups.map((g) => `<tbody><tr class="rg-day"><td colspan="7">${g.day === d.today ? 'Hoje' : g.day === daysBefore(d.today, 1) ? 'Ontem' : new Date(`${g.day}T12:00:00Z`).toLocaleDateString('pt-BR', { weekday: 'long', timeZone: 'UTC' })} · ${g.day.slice(8, 10)}/${g.day.slice(5, 7)}</td></tr>
        ${g.rows.map((r) => { if (!r.notify) return line(r.a, r.hm); if (r.items.length === 1) return line(r.items[0], r.hm); const k = `${g.day}${r.hm}${r.action}`, open = st.open.has(k);
          return `<tr class="rg-grp"><td class="mono rg-hm">${r.hm}</td><td colspan="5"><span class="rg-act w">${pnIc('send')}</span><b>${r.items.length} avisos de "${r.action === 'pause' ? 'pausaria' : 'religaria'}"</b>${accs(r.items) ? ` em ${esc(accs(r.items))}` : ''} <small class="faint">modo só avisar · agrupados</small></td><td><button type="button" class="btn sm" data-grp="${k}" aria-expanded="${open}">${open ? 'Fechar' : `Abrir ${r.items.length}`}${pnIc('caret')}</button></td></tr>${open ? r.items.map((a) => line(a, r.hm)).join('') : ''}`; }).join('')}</tbody>`).join('')}</table>`
    : emptyState('clock', f === 'all' && !q ? 'Nenhuma ação ainda' : 'Nada com esse filtro', f === 'all' && !q ? 'O que a regra pausar, religar ou avisar aparece aqui.' : 'Troque o filtro ou a busca.')}
    ${pick.length > lim ? `<div class="rg-more"><button type="button" class="btn" id="rgShow">Mostrar mais ${Math.min(40, pick.length - lim)}</button><span class="small faint">mostrando ${lim} de ${pick.length}</span></div>` : acts.length >= 200 && !st.end ? `<div class="rg-more"><button type="button" class="btn" id="rgMore">${pnIc('history')}Carregar dias anteriores</button></div>` : ''}</div>`;
}

// Editor da pílula: número grande, régua, atalhos e o efeito ao vivo
function rgEdit(st, key, anchor) {
  $('#rgPop')?.remove();
  const roi = key === 'min_roi';
  const [min, max, step, quick] = roi ? [0.5, 5, 0.1, [1, 1.5, 2, 3]] : [0.5, 100, 0.1, [5, 9.6, 20, 50]];
  let v = Number(st.draft[key]);
  const pop = document.createElement('div'); pop.id = 'rgPop'; pop.className = 'cp-pop rg-pop'; pop.setAttribute('role', 'dialog');
  pop.innerHTML = `<div class="cp-pop-h"><div><b>${roi ? 'ROI mínimo' : 'Gasto mínimo do dia'}</b><small>${roi ? 'receita ÷ gasto' : 'antes disso a regra não julga'}</small></div><button type="button" class="btn icon ghost sm" data-x aria-label="Fechar">${ic('x')}</button></div>
    <div class="rg-pop-v mono" id="rgPv"></div><input type="range" id="rgPr" min="${min}" max="${max}" step="${step}" value="${v}" aria-label="${roi ? 'ROI mínimo' : 'Gasto mínimo'}">
    <div class="cp-pop-sc rg-pop-sc">${quick.map((x) => `<button type="button" data-q="${x}">${roi ? rgRoi(x) : num(x, x % 1 ? 2 : 0)}</button>`).join('')}</div>
    <div class="rg-pop-fx" id="rgPe">calculando…</div><button type="button" class="btn primary rg-pop-ok" id="rgPok">Aplicar</button>`;
  document.body.append(pop);
  const b = anchor.getBoundingClientRect();
  if (innerWidth > 720) { pop.style.left = `${Math.max(8, Math.min(innerWidth - 340, b.left))}px`; pop.style.top = `${b.bottom + 8 + 330 < innerHeight ? b.bottom + 8 : Math.max(8, b.top - 338)}px`; }
  let tm;
  const paint = () => {
    $('#rgPv').textContent = roi ? rgRoi(v) : money(v);
    $('#rgPr').value = v;
    pop.querySelectorAll('[data-q]').forEach((x) => x.classList.toggle('on', Number(x.dataset.q) === v));
    clearTimeout(tm); tm = setTimeout(async () => {
      try { const r = await api('POST', '/api/rules/preview', { ...st.draft, [key]: v }); const c = rgCount(r.decisions, st.draft);
        if ($('#rgPe')) $('#rgPe').innerHTML = `Com ${roi ? rgRoi(v) : money(v)}: <span class="err-t">${c.pause} pausa${c.pause === 1 ? '' : 'm'}</span> · <span class="ok-t">${c.resume} religa${c.resume === 1 ? '' : 'm'}</span> agora`; } catch {}
    }, 200);
  };
  const close = () => { pop.remove(); document.removeEventListener('pointerdown', out, true); anchor.focus(); };
  const out = (e) => { if (!pop.contains(e.target) && e.target !== anchor) close(); };
  $('#rgPr').oninput = (e) => { v = Math.round(Number(e.target.value) * 100) / 100; paint(); };
  pop.querySelectorAll('[data-q]').forEach((x) => (x.onclick = () => { v = Number(x.dataset.q); paint(); }));
  pop.querySelector('[data-x]').onclick = close;
  pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  $('#rgPok').onclick = () => { st.draft[key] = v; close(); rgPaint(st, true); rgSimulate(st); };
  paint(); $('#rgPr').focus();
  setTimeout(() => document.addEventListener('pointerdown', out, true));
}

// Confirmação do modo agir, com números
function rgConfirmAct(st) {
  return new Promise((resolve) => {
    const c = rgCount(st.prev.decisions, st.draft), since = st.saved.mode === 'notify' && st.d.settings.mode_since ? Math.max(0, Math.floor((Date.now() - new Date(st.d.settings.mode_since)) / 864e5)) : null;
    let ok = false;
    modal('Ligar o modo Agir?', `<p class="muted" style="margin:0 0 14px">A partir de agora a regra pausa e religa conjuntos de verdade no TikTok.</p>
      <dl class="rg-cf"><dt>Pausaria agora</dt><dd class="mono err-t">${num(c.pauseOn)} conjunto${c.pauseOn === 1 ? '' : 's'}</dd><dt>Religaria agora</dt><dd class="mono ok-t">${num(c.resumeOn)}</dd><dt>Máximo por rodada</dt><dd class="mono">${num(st.draft.max_actions)}</dd>${since !== null ? `<dt>Em modo aviso há</dt><dd class="mono">${since ? `${since} dia${since === 1 ? '' : 's'}` : 'menos de 1 dia'}</dd>` : ''}</dl>`,
    `<button class="btn primary" data-go>${pnIc('zap')}Ligar e agir</button>`, (dlg) => {
      dlg.querySelector('.dlg-foot [data-x]').textContent = 'Continuar avisando';
      dlg.querySelector('[data-go]').onclick = () => { ok = true; dlg.close(); };
      dlg.addEventListener('close', () => resolve(ok));
    });
  });
}

function rgBind(st) {
  const s = st.draft, repaint = () => { rgPaint(st, true); rgSimulate(st); };
  $('#rgOn').onchange = (e) => { if (e.target.checked) { const l = st.lastOn || { pause_enabled: true, resume_enabled: true }; s.pause_enabled = l.pause_enabled; s.resume_enabled = l.resume_enabled; } else { st.lastOn = { pause_enabled: s.pause_enabled, resume_enabled: s.resume_enabled }; s.pause_enabled = false; s.resume_enabled = false; } repaint(); };
  $('#rgPause').onchange = (e) => { s.pause_enabled = e.target.checked; repaint(); };
  $('#rgResume').onchange = (e) => { s.resume_enabled = e.target.checked; repaint(); };
  $('#rgSrc').onchange = (e) => { s.sales_source_ok = e.target.checked; repaint(); };
  $('#rgMode').addEventListener('change', async (e) => {
    const v = segValue(e.currentTarget);
    if (v === 'act' && st.saved.mode !== 'act' && !(await rgConfirmAct(st))) { rgPaint(st, true); return; }
    s.mode = v; repaint();
  });
  $$('[data-edit]').forEach((b) => (b.onclick = () => rgEdit(st, b.dataset.edit, b)));
  $$('[data-pre]').forEach((b) => (b.onclick = () => { const p = RG_PRESETS.find((x) => x[0] === b.dataset.pre); s.min_spend = p[1]; s.min_roi = p[2]; repaint(); }));
  const int = (v, d) => { const n = Math.round(Number(String(v).replace(/\D/g, ''))); return Number.isFinite(n) && String(v).trim() !== '' ? n : d; };
  $$('[data-step]').forEach((b) => (b.onclick = () => { s.max_actions = Math.max(1, Math.min(500, Number(s.max_actions) + Number(b.dataset.step))); repaint(); }));
  $('#rgMax').onchange = (e) => { s.max_actions = Math.max(1, Math.min(500, int(e.target.value, s.max_actions))); repaint(); };
  const fxList = () => Object.entries(s.fx || {});
  const setFx = (rows) => { s.fx = Object.fromEntries(rows.filter(([k, v]) => k.split(':')[0] !== k.split(':')[1] && v > 0)); };
  $$('[data-fxa],[data-fxb],[data-fxv]').forEach((el) => (el.onchange = () => {
    const rows = fxList(), i = Number(el.dataset.fxa ?? el.dataset.fxb ?? el.dataset.fxv);
    const a = $(`[data-fxa="${i}"]`).value, b = $(`[data-fxb="${i}"]`).value, v = Number(String($(`[data-fxv="${i}"]`).value).replace(/\./g, '').replace(',', '.'));
    rows[i] = [`${a}:${b}`, v]; setFx(rows); repaint();
  }));
  $$('[data-fxx]').forEach((b) => (b.onclick = () => { const rows = fxList(); rows.splice(Number(b.dataset.fxx), 1); setFx(rows); repaint(); }));
  $('#rgFxAdd').onclick = () => { const used = new Set(fxList().map(([k]) => k)); const k = ['USD:BRL', 'EUR:BRL', 'BRL:USD', 'MXN:BRL'].find((x) => !used.has(x)); if (!k) return; s.fx = { ...s.fx, [k]: k.startsWith('USD') ? 5 : k.startsWith('EUR') ? 6 : k.startsWith('MXN') ? 0.3 : 0.2 }; repaint(); toast('Confira a taxa antes de salvar'); };
  $('.rg-adv').ontoggle = (e) => { st.advOpen = e.target.open; };
  [['#rgA1', 'pause_max_age_min'], ['#rgA2', 'resume_max_age_min'], ['#rgA3', 'wait_after_spend_min']].forEach(([id, k]) => ($(id).onchange = (e) => { s[k] = Math.max(0, int(e.target.value, s[k])); repaint(); }));
  $('#rgUndo').onclick = () => { st.draft = rgPick(st.saved); st.prev = { decisions: st.d.decisions, active: st.d.active }; rgPaint(st, true); };
  $('#rgSave').onclick = (e) => run(e.currentTarget, async () => {
    if (!st.d.feature && (s.pause_enabled || s.resume_enabled)) throw new Error('a regra automática faz parte dos planos Pro e Escala');
    await api('PUT', '/api/rules', s);
    toast('Regra salva'); await route();
  });
  $('#rgAgora').addEventListener('change', (e) => { st.agora = segValue(e.currentTarget); rgPaint(st, true); });
  $('#rgHistF').addEventListener('change', (e) => { st.hist = segValue(e.currentTarget); rgPaint(st, true); });
  let tq; $('#rgQ').oninput = (e) => { clearTimeout(tq); tq = setTimeout(() => { st.q = e.target.value; rgPaint(st, true); const i = $('#rgQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); };
  $$('[data-grp]').forEach((b) => (b.onclick = () => { const k = b.dataset.grp; st.open.has(k) ? st.open.delete(k) : st.open.add(k); rgPaint(st, true); }));
  $('#rgShow') && ($('#rgShow').onclick = () => { st.histShow = (st.histShow || 40) + 40; rgPaint(st, true); });
  $('#rgMore') && ($('#rgMore').onclick = (e) => run(e.currentTarget, async () => {
    const all = [...st.d.actions, ...st.more], last = all[all.length - 1];
    const r = await api('GET', `/api/rules?before=${encodeURIComponent(last.at)}`);
    if (r.actions.length < 200) st.end = true;
    st.more.push(...r.actions); rgPaint(st, true);
  }));
  $('#rgCsv').onclick = () => pnCsv('regra-historico.csv', ['quando', 'conjunto', 'conta', 'ação', 'modo', 'gasto', 'vendas', 'ROI', 'resultado', 'erro'],
    [...st.d.actions, ...st.more].map((a) => [new Date(a.at).toLocaleString('pt-BR'), a.adgroup_name || '', a.account || '', a.action === 'pause' ? 'pausar' : 'religar', a.mode === 'act' ? 'agir' : 'só avisar', Number(a.spend), Number(a.sales), a.roi == null ? '' : Number(a.roi), a.ok === true ? 'feito' : a.ok === false ? 'falhou' : 'aviso', a.error || '']));
}
