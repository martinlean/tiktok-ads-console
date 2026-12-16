// Kardume: tela "criativos". Carregado depois de app.js (núcleo) e antes de app-boot.js; tudo no mesmo escopo global.
// Erro do envio à conta em linguagem simples (o texto do TikTok vai na dica)
function crError(e) {
  const m = String(e || '');
  if (/download|fetch|url|baix|reach|timeout|404|403/i.test(m)) return ['link não abriu', 'O TikTok não conseguiu baixar o vídeo. Confira se o link abre sem login e tente de novo.'];
  if (/size|large|grande|resolution|resolu|duration|dura|ratio|format/i.test(m)) return ['formato recusado', 'O TikTok recusou o arquivo (tamanho, duração ou formato). Use MP4 vertical 9:16.'];
  if (/token|permission|auth|40105|40001/i.test(m)) return ['sem acesso à conta', 'A conexão com esta conta perdeu o acesso. Reconecte em Conexões.'];
  return ['falhou', m || 'O TikTok recusou o envio.'];
}
const crDur = (s) => (s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '');
const crMB = (b) => (b ? `${num(b / 1048576, 1)} MB` : '—');
const crDay = (d) => { if (!d) return ''; const t = new Date(d), n = new Date(); const diff = Math.floor((new Date(n.toDateString()) - new Date(t.toDateString())) / 86400000); return diff === 0 ? 'hoje' : diff === 1 ? 'ontem' : t.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }); };

ROUTES.criativos = async () => {
  const [videos, conns] = await Promise.all([api('GET', '/api/videos'), api('GET', '/api/connections')]);
  const st = ROUTES.criativos.st ||= { q: '', f: 'all', acc: '', sort: 'new', grid: true, sel: [], add: false, tab: 'links' };
  st.sel = st.sel.filter((id) => videos.some((v) => v.id === id));
  const accs = conns.accounts.filter((a) => a.enabled && a.connection_id);
  const accName = Object.fromEntries(conns.accounts.map((a) => [a.advertiser_id, a.name]));
  const bcName = Object.fromEntries(conns.bcs.map((b) => [b.bc_id, b.name]));
  const upOf = (v, id) => v.uploads.find((u) => u.advertiser_id === id);
  const doneIn = (v) => accs.filter((a) => upOf(v, a.advertiser_id)?.status === 'done').length;
  const failed = (v) => v.uploads.filter((u) => u.status === 'error').length;
  const pending = (v) => v.uploads.filter((u) => u.status !== 'done' && u.status !== 'error').length;
  const inNone = (v) => !v.uploads.some((u) => u.status === 'done');
  const inAll = (v) => accs.length && doneIn(v) === accs.length;
  const total = videos.reduce((s, v) => s + Number(v.size || 0), 0);
  const counts = { all: videos.length, none: videos.filter(inNone).length, fail: videos.filter(failed).length, every: videos.filter(inAll).length };
  const META = (ROUTES.criativos.meta ||= {}); // duração lida no navegador

  const visible = () => {
    const q = st.q.toLowerCase();
    let list = videos.filter((v) => (!q || String(v.name).toLowerCase().includes(q))
      && (st.f === 'all' || (st.f === 'none' && inNone(v)) || (st.f === 'fail' && failed(v)) || (st.f === 'every' && inAll(v)))
      && (!st.acc || upOf(v, st.acc)?.status === 'done'));
    const by = { new: (a, b) => b.id - a.id, old: (a, b) => a.id - b.id, name: (a, b) => String(a.name).localeCompare(String(b.name)), big: (a, b) => Number(b.size || 0) - Number(a.size || 0) }[st.sort];
    return list.sort(by);
  };
  const note = (v) => { const f = failed(v), p = pending(v); return f ? `<span class="err-t">${f} ${f === 1 ? 'conta falhou' : 'contas falharam'}</span>` : p ? `enviando para ${p} ${p === 1 ? 'conta' : 'contas'}` : inNone(v) ? 'ainda em nenhuma conta' : ''; };
  const traces = (v) => accs.length ? `<div class="cr-tr" aria-label="${doneIn(v)} de ${accs.length} contas">${accs.map((a) => { const u = upOf(v, a.advertiser_id); return `<i class="${u ? (u.status === 'done' ? 'ok' : u.status === 'error' ? 'err' : 'run') : ''}" title="${esc(a.name)}"></i>`; }).join('')}</div>` : '';
  const tile = (v) => `<article class="cr-tile${st.sel.includes(v.id) ? ' sel' : ''}" data-id="${v.id}" tabindex="0">
      <div class="cr-vid"><video src="${esc(v.url)}#t=0.5" preload="metadata" muted playsinline loop data-meta="${v.id}"></video><span class="cr-play">${ic('play')}</span>
        <label class="cr-ck" data-stop><input type="checkbox" data-sel="${v.id}" ${st.sel.includes(v.id) ? 'checked' : ''} aria-label="Selecionar ${esc(v.name)}"></label>
        <span class="cr-dur" data-dur="${v.id}">${crDur(META[v.id])}</span>${accs.length ? `<span class="cr-n ${inAll(v) ? 'ok' : ''}">${doneIn(v)}/${accs.length}</span>` : ''}</div>
      <div class="cr-info"><b title="${esc(v.name)}">${esc(v.name)}</b><span><span>${crMB(v.size)}</span><span>${crDay(v.created_at)}</span></span>${traces(v)}<small>${note(v)}</small></div></article>`;
  const rowL = (v) => `<tr class="${st.sel.includes(v.id) ? 'sel' : ''}" data-id="${v.id}"><td data-stop><input type="checkbox" data-sel="${v.id}" ${st.sel.includes(v.id) ? 'checked' : ''} aria-label="Selecionar"></td>
      <td><div class="cr-lname"><span class="cr-lth"><video src="${esc(v.url)}#t=0.5" preload="metadata" muted playsinline data-meta="${v.id}"></video></span><div><b>${esc(v.name)}</b><small>${note(v) || '&nbsp;'}</small></div></div></td>
      <td class="mono" data-dur="${v.id}">${crDur(META[v.id])}</td><td class="mono">${crMB(v.size)}</td><td>${traces(v)}</td><td class="mono">${accs.length ? `${doneIn(v)}/${accs.length}` : '—'}</td><td class="small muted">${crDay(v.created_at)}</td></tr>`;

  const list = visible();
  view().innerHTML = `<div class="head"><div class="eyebrow">${ic('criativos')}Anúncios</div><h1>Criativos</h1>
    <span class="sub mono cr-sub">${num(videos.length)} ${videos.length === 1 ? 'vídeo' : 'vídeos'}${total ? ` <i>/</i> ${crMB(total)}` : ''}${accs.length ? ` <i>/</i> ${counts.every} já ${counts.every === 1 ? 'está' : 'estão'} em todas as contas` : ''}</span>
    <div class="push row">${STATUS.cdn ? `<button class="btn" id="imp">${ic('download')}Importar do CDN</button>` : ''}<button class="btn primary" id="addOpen">${ic('plus')}Adicionar vídeos</button></div></div>
  <section class="card cr-add" id="addBox" ${st.add || !videos.length ? '' : 'hidden'}>
    <div class="cr-addh"><h2>Adicionar vídeos${tip('Links públicos (https) de vídeo MP4. Cada vídeo sobe sozinho para as contas no primeiro lote que usar.')}</h2>
      ${STATUS.cdn ? seg('crTab', [['links', `${ic('link')}Colar links`], ['cdn', `${ic('download')}Do CDN`]], st.tab) : ''}</div>
    <div class="cr-addb" data-pane="links" ${st.tab === 'links' ? '' : 'hidden'}><div class="cr-ta"><textarea id="urls" spellcheck="false" aria-label="Links dos vídeos, um por linha"></textarea><span class="small faint">um link por linha</span></div>
      <div class="cr-chk"><div class="cr-chkh"><span>Conferência</span><span id="chkN" class="mono"></span></div><div id="chk" class="cr-chkl"><span class="faint small">Cole os links ao lado.</span></div>
        <div class="cr-addf"><button class="btn ghost" id="addCancel">Cancelar</button><button class="btn primary" id="add" disabled>${ic('plus')}Adicionar</button></div></div></div>
    ${STATUS.cdn ? `<div class="cr-addb cr-cdn" data-pane="cdn" ${st.tab === 'cdn' ? '' : 'hidden'}><div><b>CDN de vídeos</b><span class="small muted">Traz para a biblioteca os vídeos que ainda não estão aqui.</span></div><button class="btn primary" id="imp2">${ic('download')}Importar do CDN</button></div>` : ''}
  </section>
  ${videos.length ? `<div class="toolbar cr-tb"><div class="search">${ic('search')}<input id="crQ" placeholder="Buscar pelo nome" value="${esc(st.q)}"></div>
    ${seg('crF', [['all', `Todos <small>${counts.all}</small>`], ['none', `Em nenhuma conta <small>${counts.none}</small>`], ['fail', `Com falha <small>${counts.fail}</small>`], ['every', `Em todas <small>${counts.every}</small>`]], st.f)}
    <div class="push row">${accs.length ? `<select id="crAcc" aria-label="Conta"><option value="">Todas as contas</option>${accs.map((a) => `<option value="${a.advertiser_id}" ${st.acc === a.advertiser_id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select>` : ''}
      <select id="crSort" aria-label="Ordenar">${[['new', 'Mais novos'], ['old', 'Mais antigos'], ['name', 'Nome'], ['big', 'Maior']].map(([k, l]) => `<option value="${k}" ${st.sort === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      ${seg('crView', [['1', ic('painel')], ['0', ic('menu')]], st.grid ? '1' : '0')}</div></div>
  <div class="cr-selbar" id="selBar" ${st.sel.length ? '' : 'hidden'}><button class="btn sm ghost icon" id="selX" aria-label="Desmarcar">${ic('x')}</button><b id="selN"></b><span class="small faint cr-selh">o lote usa os vídeos na ordem da seleção</span>
    <div class="push row"><button class="btn sm" id="selCopy">${ic('copy')}Copiar links</button><button class="btn sm danger" id="selDel">${ic('trash')}Excluir</button><button class="btn sm primary" id="selUse">${ic('massa')}Usar em lote</button></div></div>
  ${list.length ? (st.grid ? `<div class="cr-grid">${list.map(tile).join('')}</div>` : `<div class="card cr-lcard"><div class="tbl"><table class="cr-list"><thead><tr><th></th><th>Vídeo</th><th>Duração</th><th>Tamanho</th><th>Contas</th><th></th><th>Adicionado</th></tr></thead><tbody>${list.map(rowL).join('')}</tbody></table></div></div>`)
    : `<div class="card">${emptyState('search', 'Nenhum vídeo com esse filtro', '', '<button class="btn sm" id="crClear">Limpar filtros</button>')}</div>`}
  ${accs.length && st.grid && list.length ? `<div class="cr-legend"><span><i class="ok"></i>enviado à conta</span><span><i class="run"></i>enviando</span><span><i class="err"></i>falhou</span><span><i></i>ainda não subiu</span><span>${tip('Um traço por conta em uso. O vídeo sobe sozinho para a conta no primeiro lote que usar.')}</span></div>` : ''}`
  : `<div class="card cr-empty"><div class="cr-eill" aria-hidden="true">${[0, 1, 2].map((i) => `<span style="--i:${i}">${ic('play')}</span>`).join('')}</div><b>Sua biblioteca de vídeos está vazia</b><p class="muted">Cole os links públicos dos vídeos${STATUS.cdn ? ' ou importe do CDN' : ''}. Cada vídeo sobe sozinho para as contas no primeiro lote.</p>
      <div class="row"><button class="btn primary" id="emptyAdd">${ic('link')}Colar links</button>${STATUS.cdn ? `<button class="btn" id="emptyCdn">${ic('download')}Importar do CDN</button>` : ''}</div></div>`}`;

  /* ---- duração e capa lidas do próprio vídeo ---- */
  $$('video[data-meta]').forEach((v) => v.addEventListener('loadedmetadata', () => { META[v.dataset.meta] = v.duration; $$(`[data-dur="${v.dataset.meta}"]`).forEach((el) => (el.textContent = crDur(v.duration))); v.closest('.cr-vid')?.classList.toggle('wide', v.videoWidth > v.videoHeight); }, { once: true }));
  $$('.cr-tile').forEach((t) => { const v = $('video', t); t.onmouseenter = () => v.play().catch(() => {}); t.onmouseleave = () => { v.pause(); }; });

  /* ---- adicionar ---- */
  const have = new Set(videos.map((v) => v.url));
  let ready = [];
  const check = () => {
    const lines = $('#urls').value.split(/\s+/).map((x) => x.trim()).filter(Boolean);
    const seen = new Set(); ready = [];
    $('#chk').innerHTML = lines.length ? lines.map((u) => {
      const name = decodeURIComponent(u.split('/').pop().split('?')[0] || u);
      let k = 'ok', l = 'pronto para adicionar';
      if (!/^https:\/\//i.test(u)) { k = 'err'; l = 'precisa começar com https'; }
      else if (have.has(u)) { k = 'dup'; l = 'já está na biblioteca'; }
      else if (seen.has(u)) { k = 'dup'; l = 'repetido na lista'; }
      else ready.push(u);
      seen.add(u);
      return `<div class="cr-ck-l ${k}">${ic(k === 'ok' ? 'check' : k === 'err' ? 'x' : 'copy')}<span title="${esc(u)}">${esc(name)}</span><em>${l}</em></div>`;
    }).join('') : '<span class="faint small">Cole os links ao lado.</span>';
    $('#chkN').textContent = lines.length ? `${ready.length} de ${lines.length} ${ready.length === 1 ? 'pronto' : 'prontos'}` : '';
    $('#add').disabled = !ready.length;
    $('#add').innerHTML = `${ic('plus')}Adicionar${ready.length ? ` ${ready.length} ${ready.length === 1 ? 'vídeo' : 'vídeos'}` : ''}`;
  };
  if ($('#urls')) { $('#urls').oninput = check; }
  const openAdd = (tab = 'links') => { st.add = true; st.tab = tab; $('#addBox').hidden = false; if ($('#crTab')) $$('#crTab button').forEach((b) => { const on = b.dataset.v === tab; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }); $$('[data-pane]').forEach((p) => (p.hidden = p.dataset.pane !== tab)); if (tab === 'links') $('#urls').focus(); $('#addBox').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };
  $('#addOpen').onclick = () => (videos.length && !$('#addBox').hidden && st.add ? (st.add = false, $('#addBox').hidden = true) : openAdd());
  $('#emptyAdd') && ($('#emptyAdd').onclick = () => openAdd('links'));
  $('#emptyCdn') && ($('#emptyCdn').onclick = () => openAdd('cdn'));
  $('#addCancel').onclick = () => { $('#urls').value = ''; check(); if (videos.length) { st.add = false; $('#addBox').hidden = true; } };
  $('#crTab') && $('#crTab').addEventListener('change', () => openAdd(segValue($('#crTab'))));
  $('#add').onclick = (e) => run(e.target, async () => { const r = await api('POST', '/api/videos', { urls: ready.join('\n') }); toast(`${r.length} ${r.length === 1 ? 'vídeo adicionado' : 'vídeos adicionados'}`); st.add = false; route(); });
  // CDN em fatias de 40: cada chamada é curta e devolve quantos já foram lidos, então a barra anda ao vivo
  const importCdn = (b) => run(b, async () => {
    const t = document.createElement('div'); t.className = 'cr-busy cr-prog'; t.setAttribute('role', 'status');
    const paint = (done, total, added) => { t.innerHTML = `<span class="spin"></span><div class="cr-pt"><b>${total ? `Importando do CDN · ${num(done)} de ${num(total)}` : 'Lendo a lista do CDN…'}</b><span class="small muted">${total ? `${num(added)} ${added === 1 ? 'vídeo novo' : 'vídeos novos'} até agora` : 'pode levar alguns segundos'}</span></div><div class="cr-pbar"><i style="width:${total ? Math.max(3, Math.round((done / total) * 100)) : 3}%"></i></div><span class="mono small">${total ? Math.round((done / total) * 100) : 0}%</span>`; };
    paint(0, 0, 0); b.closest('.card, .head')?.after(t);
    try {
      let off = 0, added = 0, r;
      do { r = await api('POST', '/api/videos/import-cdn', { offset: off, limit: 40 }); added += r.added; off = r.next ?? r.done; paint(r.done, r.total, added); } while (r.next !== null && r.next !== undefined);
      toast(added ? `${added} ${added === 1 ? 'vídeo novo' : 'vídeos novos'} do CDN` : `Nada novo no CDN (${num(r.total)} ${r.total === 1 ? 'vídeo conferido' : 'vídeos conferidos'})`); st.add = false; route();
    } finally { t.remove(); }
  });
  $('#imp') && ($('#imp').onclick = (e) => importCdn(e.currentTarget));
  $('#imp2') && ($('#imp2').onclick = (e) => importCdn(e.currentTarget));
  if (!videos.length) return;

  /* ---- filtros ---- */
  $('#crQ').oninput = (e) => { clearTimeout(ROUTES.criativos.t); ROUTES.criativos.t = setTimeout(() => { st.q = e.target.value; route().then(() => { const i = $('#crQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }); }, 250); };
  $('#crF').addEventListener('change', () => { st.f = segValue($('#crF')); route(); });
  $('#crView').addEventListener('change', () => { st.grid = segValue($('#crView')) === '1'; route(); });
  $('#crSort').onchange = (e) => { st.sort = e.target.value; route(); };
  $('#crAcc') && ($('#crAcc').onchange = (e) => { st.acc = e.target.value; route(); });
  $('#crClear') && ($('#crClear').onclick = () => { Object.assign(st, { q: '', f: 'all', acc: '' }); route(); });

  /* ---- seleção ---- */
  const paintSel = () => {
    $('#selBar').hidden = !st.sel.length;
    $('#selN').textContent = `${st.sel.length} ${st.sel.length === 1 ? 'vídeo selecionado' : 'vídeos selecionados'}`;
    $$('[data-id]').forEach((el) => el.classList.toggle('sel', st.sel.includes(Number(el.dataset.id))));
  };
  $$('[data-sel]').forEach((c) => (c.onchange = () => { const id = Number(c.dataset.sel); st.sel = c.checked ? [...st.sel.filter((x) => x !== id), id] : st.sel.filter((x) => x !== id); paintSel(); }));
  paintSel();
  $('#selX').onclick = () => { st.sel = []; $$('[data-sel]').forEach((c) => (c.checked = false)); paintSel(); };
  $('#selCopy').onclick = () => copy(st.sel.map((id) => videos.find((v) => v.id === id)?.url).filter(Boolean).join('\n'));
  const useInBatch = (ids) => { if (ROUTES.massa?.w) ROUTES.massa.w.video_ids = [...ids]; location.hash = `#massa?videos=${ids.join(',')}`; };
  $('#selUse').onclick = () => useInBatch(st.sel);
  const del = async (ids, b) => {
    if (!(await confirmBox(ids.length === 1 ? 'Excluir este vídeo da biblioteca?' : `Excluir ${ids.length} vídeos da biblioteca?`, 'Sai só da biblioteca do Kardume: não apaga do TikTok nem do CDN, e os anúncios já criados continuam.', 'Excluir', true))) return false;
    await run(b, async () => { await api('POST', '/api/videos/delete', { ids }); st.sel = st.sel.filter((x) => !ids.includes(x)); toast(ids.length === 1 ? 'Vídeo excluído' : `${ids.length} vídeos excluídos`); route(); });
    return true;
  };
  $('#selDel').onclick = (e) => del([...st.sel], e.currentTarget);

  /* ---- detalhe ---- */
  const detail = (v) => {
    const vAccs = [...accs, ...conns.accounts.filter((a) => !accs.includes(a) && upOf(v, a.advertiser_id))];
    const firstErr = vAccs.find((a) => upOf(v, a.advertiser_id)?.status === 'error');
    drawer(esc(v.name), `<div class="cr-det"><div class="cr-dplay"><video src="${esc(v.url)}" controls playsinline preload="metadata"></video></div>
      <div class="cr-dmain"><div class="cr-url"><span class="mono">${esc(v.url)}</span><button class="btn sm ghost icon" data-copy="${esc(v.url)}" aria-label="Copiar link">${ic('copy')}</button><a class="btn sm ghost icon" href="${esc(v.url)}" target="_blank" rel="noopener" aria-label="Abrir">${ic('external')}</a></div>
        <div class="cr-facts"><div><span>Duração</span><b class="mono" id="dDur">${crDur(META[v.id]) || '—'}</b></div><div><span>Tamanho</span><b class="mono">${crMB(v.size)}</b></div><div><span>Formato</span><b class="mono" id="dFmt">—</b></div><div><span>Adicionado</span><b class="mono">${when(v.created_at)}</b></div></div>
        <h3>Envio por conta${accs.length ? ` <span class="pill">${doneIn(v)} de ${accs.length} contas</span>` : ''}</h3>
        ${vAccs.length ? `<div class="cr-accs">${vAccs.map((a) => { const u = upOf(v, a.advertiser_id); const [short, long] = u?.status === 'error' ? crError(u.error) : [];
          return `<div class="cr-arow"><span class="cr-av">${esc(cxNum(a))}</span><b>${esc(a.name)}</b><span class="small faint">${esc(bcName[a.bc_id] || '')}</span>
            <span class="push">${u ? (u.status === 'done' ? pill('ok', 'Enviado') : u.status === 'error' ? pill('err', 'Falhou') : pill('', 'Enviando')) : '<span class="pill off"><i></i>Ainda não subiu</span>'}</span>
            <span class="small ${u?.status === 'error' ? 'err-t' : 'faint'} cr-adate">${u?.status === 'error' ? `${short}${tip(long)}` : u?.updated_at ? when(u.updated_at) : ''}</span></div>`; }).join('')}</div>`
          : '<p class="muted small">Nenhuma conta em uso. Ligue as contas em Conexões.</p>'}
        ${firstErr ? `<p class="small muted cr-retry">${ic('refresh')}Para tentar de novo na ${esc(firstErr.name)}, use este vídeo num lote com essa conta.</p>` : ''}</div></div>`,
    `<button class="btn danger" id="dDel">${ic('trash')}Excluir</button>${tip('Não apaga do TikTok nem do CDN.')}<button class="btn primary" id="dUse">${ic('massa')}Usar em lote</button>`, (dr) => {
      const pv = $('video', dr);
      pv.addEventListener('loadedmetadata', () => { $('#dDur', dr).textContent = crDur(pv.duration); $('#dFmt', dr).textContent = `${pv.videoWidth} × ${pv.videoHeight}`; dr.querySelector('.cr-dplay').classList.toggle('wide', pv.videoWidth > pv.videoHeight); }, { once: true });
      $$('[data-copy]', dr).forEach((b) => (b.onclick = () => copy(b.dataset.copy)));
      $('#dUse', dr).onclick = () => { dr.close(); useInBatch([v.id]); };
      $('#dDel', dr).onclick = async (e) => { const b = e.currentTarget; if (await del([v.id], b)) dr.close(); };
      dr.classList.add('cr-drawer');
    });
  };
  $$('[data-id]').forEach((el) => {
    const open = (ev) => { if (ev.target.closest('[data-stop], input')) return; const v = videos.find((x) => x.id === Number(el.dataset.id)); if (v) detail(v); };
    el.onclick = open; el.onkeydown = (ev) => { if (ev.key === 'Enter') open(ev); };
  });
};

/* ======================= Modelos ======================= */
const AGES = [['AGE_13_17', '13-17'], ['AGE_18_24', '18-24'], ['AGE_25_34', '25-34'], ['AGE_35_44', '35-44'], ['AGE_45_54', '45-54'], ['AGE_55_100', '55+']];
const CTAS = ['SHOP_NOW', 'LEARN_MORE', 'ORDER_NOW', 'BUY_NOW', 'SIGN_UP', 'CONTACT_US', 'DOWNLOAD_NOW', 'GET_QUOTE', 'APPLY_NOW'];
const EVENTS = [['SHOPPING', 'Compra (CompletePayment)'], ['ON_WEB_ORDER', 'Pedido (PlaceAnOrder)'], ['INITIATE_ORDER', 'Início de checkout'], ['ON_WEB_CART', 'Adicionar ao carrinho'], ['FORM', 'Cadastro'], ['LANDING_PAGE_VIEW', 'Visualização da página']];
