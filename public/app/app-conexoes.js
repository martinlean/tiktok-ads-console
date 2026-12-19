// Kardume: tela "conexoes". Carregado depois de app.js (núcleo) e antes de app-boot.js; tudo no mesmo escopo global.
// Situação da conta no TikTok em português (STATUS_LIMIT = conta SUSPENSA, não "sem limite")
const CX_STATUS = {
  STATUS_ENABLE: ['ok', 'ativa'], STATUS_LIMIT: ['err', 'suspensa'], STATUS_DISABLE: ['err', 'desativada'], STATUS_DELETE: ['err', 'apagada'],
  STATUS_CONFIRM_FAIL: ['err', 'reprovada'], STATUS_CONFIRM_FAIL_END: ['err', 'reprovada'], STATUS_PENDING_CONFIRM: ['warn', 'em análise'], STATUS_PENDING_VERIFIED: ['warn', 'em análise'],
  STATUS_PENDING_CONFIRM_MODIFY: ['warn', 'em análise'], STATUS_WAIT_FOR_BPM_AUDIT: ['warn', 'em análise'], STATUS_WAIT_FOR_PUBLIC_AUTH: ['warn', 'em análise'], STATUS_SELF_SERVICE_UNAUDITED: ['warn', 'em análise'],
  STATUS_CONTRACT_PENDING: ['warn', 'contrato pendente'], MANUAL: ['off', 'manual · só planilha'],
};
const cxState = (a) => {
  if (a.status === 'STATUS_ENABLE' && a.balance != null && Number(a.balance) <= 0) return ['warn', 'sem saldo'];
  return CX_STATUS[a.status] || ['warn', esc(String(a.status || '?').replace('STATUS_', '').replace(/_/g, ' ').toLowerCase())];
};
const cxProblem = (a) => ['err', 'warn'].includes(cxState(a)[0]);
const CX_CITY = { Sao_Paulo: 'São Paulo', New_York: 'Nova York', Mexico_City: 'Cidade do México', Bogota: 'Bogotá', Lisbon: 'Lisboa', Los_Angeles: 'Los Angeles', Buenos_Aires: 'Buenos Aires' };
function cxTz(tz) {
  if (!tz) return '—';
  const city = tz.split('/').pop();
  let off = '';
  try { off = new Intl.DateTimeFormat('pt-BR', { timeZone: tz, timeZoneName: 'shortOffset' }).formatToParts(new Date()).find((p) => p.type === 'timeZoneName')?.value || ''; } catch { /* fuso desconhecido */ }
  return `${CX_CITY[city] || city.replace(/_/g, ' ')}${off ? ` · ${off.replace('-', '−')}` : ''}`;
}
// Erro da conexão em linguagem simples; o texto técnico fica em "Detalhes"
function cxError(msg) {
  const m = String(msg || '');
  if (/app_id|TIKTOK_APP_ID|app id/i.test(m)) return { title: 'Faltou configurar o app do TikTok', text: 'Quem administra o Kardume precisa terminar a configuração.', fix: 'app' };
  if (/token|40105|40100|40102|access.?token|expired|revog|unauthori/i.test(m)) return { title: 'O TikTok não aceita mais este acesso', text: 'As contas deste login pararam de atualizar.', fix: 'reconnect' };
  if (/indispon/i.test(m)) return { title: 'Esta conexão foi removida', text: 'Conecte de novo para voltar a ler as contas.', fix: 'reconnect' };
  if (/rate|limit|40100|too many|frequen/i.test(m)) return { title: 'O TikTok pediu uma pausa', text: 'Tentamos de novo em alguns minutos.', fix: 'wait' };
  return { title: 'Não conseguimos falar com o TikTok agora', text: 'Tentamos de novo na próxima leitura.', fix: 'retry' };
}
const cxNum = (a) => { const m = String(a.name || '').match(/(\d{1,3})\s*$/) || String(a.name || '').match(/^(\d{1,3})\b/); return m ? m[1].padStart(2, '0') : (a.name || '?').trim().slice(0, 2).toUpperCase(); };

// Plataforma escolhida na tela de Conexões (lembrada neste navegador)
const cxPlat = () => { try { return localStorage.getItem('kd-cx-plat') === 'meta' ? 'meta' : 'tiktok'; } catch { return 'tiktok'; } };
const cxTabs = (p) => `<div class="cx-plat">${seg('cxPlat', [['tiktok', 'TikTok'], ['meta', 'Meta · Facebook e Instagram']], p)}</div>`;
const cxBindTabs = () => $('#cxPlat')?.addEventListener('change', () => { try { localStorage.setItem('kd-cx-plat', segValue($('#cxPlat'))); } catch { /* sem armazenamento */ } route(); });

ROUTES.conexoes = async (arg) => {
  if (/^meta=/.test(arg || '')) { try { localStorage.setItem('kd-cx-plat', 'meta'); } catch { /* sem armazenamento */ } }
  if (cxPlat() === 'meta') return cxMeta(arg);
  const d = await api('GET', '/api/connections');
  const st = ROUTES.conexoes.st ||= { q: '', f: 'all', open: {}, more: {} };
  const live = d.connections.filter((c) => !c.revoked);
  const bcName = Object.fromEntries(d.bcs.map((b) => [b.bc_id, b.name]));
  const inUse = d.accounts.filter((a) => a.enabled).length;
  const manual = d.accounts.filter((a) => !a.connection_id).length;
  const lim = d.plan?.accounts_limit ?? null;
  const used = d.plan?.accounts_in_use ?? inUse;
  const off = d.accounts.length - inUse;
  const badConns = live.filter((c) => c.last_error);
  const badAccs = d.accounts.filter(cxProblem);
  const appMissing = !STATUS.tiktok && !STATUS.simulator;

  // grupos por BC (manuais por último), com a conexão de cada BC
  const groups = [];
  const gmap = new Map();
  for (const a of d.accounts) {
    const k = a.connection_id ? (a.bc_id || '') : '__manual';
    if (!gmap.has(k)) { const g = { key: k, bc_id: a.connection_id ? a.bc_id : null, name: k === '__manual' ? 'Cadastradas à mão' : k ? (bcName[k] || k) : 'Contas sem BC', accounts: [], conn: d.bcs.find((b) => b.bc_id === k)?.connection_id || a.connection_id }; gmap.set(k, g); groups.push(g); }
    gmap.get(k).accounts.push(a);
  }
  groups.sort((x, y) => (x.key === '__manual') - (y.key === '__manual') || (x.key === '') - (y.key === '') || x.name.localeCompare(y.name));
  const connOf = (id) => d.connections.find((c) => c.id === id);

  const meter = () => {
    const pct = lim ? Math.min(100, (used / lim) * 100) : 0;
    const segs = lim && lim <= 40 ? `<div class="cx-segs" style="--n:${lim}">${Array.from({ length: lim }, (_, i) => `<i class="${i < used ? 'on' : ''}"></i>`).join('')}</div>` : lim ? `<div class="cx-bar"><i style="width:${pct}%"></i></div>` : '';
    const tag = !lim ? '<span class="pill off"><i></i>sem limite</span>' : used > lim ? pill('err', 'acima do plano') : used === lim ? pill('warn', 'limite atingido') : pill('ok', `${lim - used} ${lim - used === 1 ? 'livre' : 'livres'}`);
    return `<section class="card cx-plan">
      <div class="cx-meter"><div class="cx-ml">Contas em uso no plano ${esc(d.plan?.name || '')}${tip('Só as contas em uso contam no plano e recebem lotes. As outras ficam guardadas aqui para ligar quando quiser.')}</div>
        <div class="cx-mv"><b>${num(used)}</b>${lim ? `<span>/ ${num(lim)}</span>` : ''}${tag}</div>${segs}
        <div class="cx-mf">${off ? `<span>${num(off)} ${off === 1 ? 'conta ficou' : 'contas ficaram'} fora de uso</span>` : '<span>todas as contas em uso</span>'}${lim ? `<a href="#assinatura">Aumentar limite ${ic('chevron')}</a>` : ''}</div></div>
      <div class="cx-sum">
        <div><span>Logins</span><b>${live.length}</b></div><div><span>BCs</span><b>${d.bcs.filter((b) => !b.removed).length}</b></div>
        <div><span>Contas</span><b>${num(d.accounts.length - manual)}</b>${manual ? `<small>+${manual} à mão</small>` : ''}</div>
        <div><span>Pedem atenção</span><b class="${badConns.length + badAccs.length ? 'err-t' : ''}">${badConns.length + badAccs.length}</b>${badConns.length + badAccs.length ? `<small>${[badConns.length ? `${badConns.length} login${badConns.length > 1 ? 's' : ''}` : '', badAccs.length ? `${badAccs.length} conta${badAccs.length > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ')}</small>` : ''}</div>
      </div></section>`;
  };

  const loginCard = (c) => {
    const bcs = d.bcs.filter((b) => b.connection_id === c.id && !b.removed);
    const cnt = (bc) => d.accounts.filter((a) => a.bc_id === bc).length;
    const e = c.last_error ? cxError(c.last_error) : null;
    const next = c.last_ok_at ? Math.max(0, Math.round((new Date(c.last_ok_at).getTime() + 600000 - Date.now()) / 60000)) : 0;
    return `<article class="cx-login${e ? ' bad' : ''}" data-conn="${c.id}">
      <header><span class="cx-li">${ic(e ? 'alert' : 'users')}</span><div class="cx-lt"><b data-label>${esc(c.label || `Conexão ${c.id}`)}</b><span class="mono">nº ${c.id} · autorizada ${when(c.created_at)}</span></div>
        <button class="btn sm ghost icon" data-ren="${c.id}" aria-label="Trocar o nome">${ic('pencil')}</button></header>
      ${e ? `<div class="cx-err"><b>${esc(e.title)}</b><span>${esc(e.text)}</span></div>`
        : `<div class="cx-sync"><span class="cx-dot"></span>Sincronizada ${ago(c.last_ok_at)}<span class="faint">/ próxima leitura ${next ? `em ${next} min` : 'na próxima abertura'}${tip('As contas são relidas do TikTok a cada 10 minutos. "Atualizar agora" lê na hora.')}</span></div>`}
      <div class="cx-bcs">${bcs.length ? bcs.map((b) => `<span class="cx-bc${e ? ' bad' : ''}">${ic('catalogos')}${esc(b.name)}<small>${cnt(b.bc_id)} ${cnt(b.bc_id) === 1 ? 'conta' : 'contas'}</small></span>`).join('') : '<span class="faint small">nenhum BC marcado neste login</span>'}</div>
      ${e ? `<details class="cx-det"><summary>Detalhes</summary><code>${esc(c.last_error)}</code></details>` : ''}
      <footer>${e && e.fix === 'reconnect' ? `<a class="btn sm primary" href="/tiktok/connect?reconnect=${c.id}" data-reconnect>${ic('refresh')}Reconectar</a>` : `<button class="btn sm" data-sync="${c.id}">${ic('refresh')}Atualizar agora</button>`}
        <button class="btn sm ghost" data-revoke="${c.id}">${ic('unlink')}Remover</button></footer></article>`;
  };

  const row = (a) => {
    const [k, l] = cxState(a);
    const zero = a.balance != null && Number(a.balance) <= 0;
    return `<tr class="cx-row${a.enabled ? '' : ' off'}" data-name="${esc(`${a.name} ${a.advertiser_id}`.toLowerCase())}" data-on="${a.enabled ? 1 : 0}" data-bad="${cxProblem(a) ? 1 : 0}">
      <td class="cx-use">${toggle(`acc-${a.advertiser_id}`, a.enabled).replace('<input', `<input data-acc="${a.advertiser_id}" aria-label="Usar ${esc(a.name)}"`)}</td>
      <td><div class="cx-acc"><span class="cx-av">${esc(cxNum(a))}</span><div><b>${esc(a.name)}</b><span class="mono">${esc(a.advertiser_id)}<button class="cx-copy" data-copy="${esc(a.advertiser_id)}" aria-label="Copiar ID">${ic('copy')}</button></span></div></div></td>
      <td>${k === 'off' ? `<span class="pill">${l}</span>` : pill(k, l)}</td>
      <td class="mono">${esc(a.currency || '—')}</td><td class="small">${esc(cxTz(a.timezone))}</td>
      <td class="n mono ${zero ? 'warn-t' : ''}">${a.balance != null ? money(a.balance, a.currency) : '—'}</td>
      <td class="n">${a.connection_id ? '' : `<button class="btn sm ghost icon" data-delacc="${a.advertiser_id}" aria-label="Remover conta">${ic('trash')}</button>`}</td></tr>`;
  };
  const SHOW = 8;
  const group = (g) => {
    const on = g.accounts.filter((a) => a.enabled).length;
    const conn = g.key === '__manual' ? null : connOf(g.conn);
    const lost = conn && (conn.revoked || conn.last_error);
    const open = st.open[g.key] ?? (groups.length <= 3 || g === groups[0]);
    const more = st.more[g.key];
    return `<tbody class="cx-g${open ? ' open' : ''}" data-g="${esc(g.key)}">
      <tr class="cx-gh"><td colspan="7"><div class="cx-ghi"><button class="cx-tw" data-tw aria-expanded="${open}" aria-label="Abrir ou fechar">${ic('chevron')}</button>
        <span class="cx-gi${lost ? ' bad' : ''}">${ic(g.key === '__manual' ? 'file' : 'catalogos')}</span><b>${esc(g.name)}</b>${g.bc_id ? `<span class="mono faint small">${esc(g.bc_id)}</span>` : ''}
        ${lost ? pill('err', 'sem acesso') : ''}<span class="small muted" data-gn><b>${on}</b> em uso de ${g.accounts.length}</span><span class="small faint">${g.key === '__manual' ? '· só planilha' : conn ? `· ${esc(conn.label || `conexão ${conn.id}`)}` : ''}</span>
        <span class="cx-gact">${lost && conn ? `<a class="btn sm" href="/tiktok/connect?reconnect=${conn.id}">${ic('refresh')}Reconectar</a>` : `<button class="btn sm ghost" data-bcset="1">Usar todas</button><button class="btn sm ghost" data-bcset="0">Nenhuma</button>`}</span></div></td></tr>
      ${g.accounts.map((a, i) => row(a).replace('<tr class="cx-row', `<tr ${i >= SHOW && !more ? 'data-extra hidden ' : ''}class="cx-row`)).join('')}
      ${g.accounts.length > SHOW && !more ? `<tr class="cx-more"><td colspan="7"><button class="btn sm ghost" data-more>Mostrar mais ${g.accounts.length - SHOW} contas ${ic('chevron')}</button></td></tr>` : ''}
    </tbody>`;
  };

  const notices = (d.notices || []).map((n) => {
    const m = n.message.match(/^(\d+) conta/); const k = m ? Number(m[1]) : 0;
    return /desligadas/.test(n.message)
      ? `<div class="cx-note warn">${ic('alert')}<span><b>${k} ${k === 1 ? 'conta nova entrou' : 'contas novas entraram'} fora de uso:</b> o plano chegou ao limite.</span><button class="btn sm ghost" data-f2="off">Ver</button></div>`
      : `<div class="cx-note">${ic('lock')}<span><b>${k} ${k === 1 ? 'conta já está ligada' : 'contas já estão ligadas'}</b> a outro espaço do Kardume e não ${k === 1 ? 'foi trazida' : 'foram trazidas'}.</span>${tip('Cada conta de anúncio fica em um só espaço. Peça para removerem lá antes de conectar aqui.')}</div>`;
  }).join('');

  const counts = { all: d.accounts.length, on: inUse, off, bad: badAccs.length };
  view().innerHTML = `<div class="head"><div class="eyebrow">${ic('conexoes')}Conta</div><h1>Conexões</h1>
    <div class="push row"><button class="btn" id="cxManual">${ic('plus')}Cadastrar conta à mão</button>${tip('Serve para montar a planilha de campanhas antes de conectar pela API.')}
      <a class="btn primary" href="/tiktok/connect" id="connect">${ic('link')}Conectar TikTok</a></div></div>
  ${cxTabs('tiktok')}
  ${appMissing ? `<section class="card cx-setup"><div><h2>${ic('ajustes')}Faltou configurar o app do TikTok</h2>
      <ul class="cx-check"><li class="ok">${ic('check')}<span>App aprovado no TikTok for Business</span></li><li class="no">${ic('x')}<span>App ID e Secret no servidor${tip('Quem administra o Kardume coloca o App ID e o Secret nas variáveis do servidor.')}</span>${pill('err', 'falta')}</li>
        <li><i>3</i><span>Rota de retorno cadastrada no app</span></li></ul></div>
    <div class="cx-setup-r">${field('Rota de retorno', `<div class="cx-url"><span class="mono">${esc(STATUS.callback || '')}</span><button class="btn sm" data-copy="${esc(STATUS.callback || '')}">${ic('copy')}Copiar</button></div>`, 'Cadastre este endereço no app do TikTok, como endereço de retorno.')}
      <button class="btn primary" id="cxRecheck">${ic('refresh')}Conferir de novo</button><a class="btn" href="#massa">${ic('download')}Montar planilha de campanhas</a></div></section>` : ''}
  ${d.accounts.length || live.length ? meter() : ''}
  ${live.length || d.connections.length ? `<h2 class="cx-h2">Logins do TikTok</h2><div class="cx-logins">${live.map(loginCard).join('')}
      <a class="cx-login add" href="/tiktok/connect" data-connect2><span class="cx-plus">${ic('plus')}</span><b>Conectar outro login</b><span class="small faint">Traga BCs de outro login do TikTok. Os atuais continuam.</span></a></div>`
    : `<section class="card cx-first"><div><h2>Conecte seu primeiro login</h2><ol class="cx-steps"><li><i>1</i>Clique em Conectar TikTok e entre no seu login</li><li><i>2</i>Marque <b>todos os BCs</b> que quiser trazer${tip('Só entram os BCs marcados na tela do TikTok. Dá para conectar outro login depois.')}</li><li><i>3</i>Volte aqui: as contas aparecem sozinhas</li></ol>
      <a class="btn primary" href="/tiktok/connect" data-connect2>${ic('link')}Conectar TikTok</a></div><div class="cx-ill" aria-hidden="true">${['BC Principal', 'BC Loja', 'BC Escala'].map((n) => `<span>${ic('check')}${n}</span>`).join('')}</div></section>`}
  <section class="card cx-accs"><div class="cx-ah"><h2>Contas de anúncio</h2>
      <div class="search">${ic('search')}<input id="accQ" placeholder="Buscar conta ou ID" value="${esc(st.q)}"></div>
      ${seg('cxF', [['all', `Todas <small>${counts.all}</small>`], ['on', `Em uso <small>${counts.on}</small>`], ['off', `Fora de uso <small>${counts.off}</small>`], ['bad', `Com problema <small>${counts.bad}</small>`]], st.f)}</div>
    ${notices}
    ${d.accounts.length ? `<div class="tbl"><table class="cx-t"><thead><tr><th>Em uso</th><th>Conta</th><th>Situação</th><th>Moeda</th><th>Fuso</th><th class="n">Saldo</th><th></th></tr></thead>${groups.map(group).join('')}</table></div>
      <div class="cx-none" hidden>${emptyState('search', 'Nenhuma conta com esse filtro')}</div>`
    : emptyState('users', 'Nenhuma conta ainda', 'As contas de anúncio aparecem aqui depois da primeira conexão com o TikTok.')}</section>`;

  /* ---- ações ---- */
  cxBindTabs();
  if (/^nova=/.test(arg || '')) toast('Login conectado: contas lidas do TikTok');
  if (/^reconectada=/.test(arg || '')) toast('Login reconectado');
  if (arg) history.replaceState(null, '', '#conexoes');
  $$('[data-copy]').forEach((el) => (el.onclick = (e) => { e.stopPropagation(); copy(el.dataset.copy); }));
  if (appMissing) $$('#connect, [data-connect2]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); toast('Erro: o app do TikTok ainda não está configurado'); }));
  $('#cxRecheck') && ($('#cxRecheck').onclick = (e) => run(e.target, async () => { STATUS = await api('GET', '/api/status'); if (STATUS.tiktok) toast('App do TikTok configurado'); else toast('Erro: ainda falta o App ID e o Secret no servidor'); route(); }));
  $$('[data-sync]').forEach((b) => (b.onclick = () => run(b, async () => { await api('POST', `/api/connections/${b.dataset.sync}/sync`); toast('Contas atualizadas'); route(); })));
  $$('[data-revoke]').forEach((b) => (b.onclick = async () => {
    const c = connOf(Number(b.dataset.revoke)), n = d.accounts.filter((a) => a.connection_id === c.id).length;
    if (!(await confirmBox(`Remover a conexão "${esc(c.label || c.id)}"?`, `O acesso é apagado do Kardume. As ${n} contas deste login param de atualizar e deixam de receber lotes; nada muda no TikTok. Para voltar, conecte de novo.`, 'Remover conexão', true))) return;
    run(b, async () => { await api('POST', `/api/connections/${c.id}/revoke`); toast('Conexão removida'); route(); });
  }));
  $$('[data-ren]').forEach((b) => (b.onclick = () => {
    const c = connOf(Number(b.dataset.ren));
    modal('Nome da conexão', field('Nome', `<input id="cxLabel" value="${esc(c.label || '')}" maxlength="80">`), `<button class="btn primary" id="cxLabelOk">${ic('check')}Salvar</button>`, (m) => {
      const inp = $('#cxLabel', m); inp.focus(); inp.select();
      const save = (e) => run(e?.target || $('#cxLabelOk', m), async () => { await api('PATCH', `/api/connections/${c.id}`, { label: inp.value.trim() }); m.close(); toast('Nome trocado'); route(); });
      $('#cxLabelOk', m).onclick = save; inp.onkeydown = (e) => e.key === 'Enter' && save();
    });
  }));
  $$('[data-delacc]').forEach((b) => (b.onclick = async () => {
    if (!(await confirmBox('Remover esta conta manual?', 'Ela sai da lista e das planilhas de campanha. Dá para cadastrar de novo depois.', 'Remover', true))) return;
    run(b, async () => { await api('DELETE', `/api/accounts/${b.dataset.delacc}`); toast('Conta removida'); route(); });
  }));

  // filtro e busca
  const apply = () => {
    const q = st.q.toLowerCase(); let shown = 0;
    $$('.cx-g').forEach((g) => {
      let n = 0;
      $$('.cx-row', g).forEach((r) => {
        const okF = st.f === 'all' || (st.f === 'on' && r.dataset.on === '1') || (st.f === 'off' && r.dataset.on === '0') || (st.f === 'bad' && r.dataset.bad === '1');
        const vis = okF && (!q || r.dataset.name.includes(q));
        r.classList.toggle('cx-hide', !vis); if (vis) n++;
      });
      g.classList.toggle('cx-hide', !n); shown += n;
      if ((q || st.f !== 'all') && n) g.classList.add('open', 'forced'); else g.classList.remove('forced');
    });
    $('.cx-none') && ($('.cx-none').hidden = !!shown || !d.accounts.length);
  };
  $('#accQ').oninput = (e) => { st.q = e.target.value.trim(); apply(); };
  $('#cxF').addEventListener('change', () => { st.f = segValue($('#cxF')); apply(); });
  $$('[data-f2]').forEach((b) => (b.onclick = () => { st.f = b.dataset.f2; route(); }));
  apply();
  $$('[data-tw]').forEach((b) => (b.onclick = () => { const g = b.closest('.cx-g'); const o = !g.classList.contains('open'); g.classList.toggle('open', o); b.setAttribute('aria-expanded', o); st.open[g.dataset.g] = o; }));
  $$('[data-more]').forEach((b) => (b.onclick = () => { const g = b.closest('.cx-g'); $$('[data-extra]', g).forEach((r) => (r.hidden = false)); st.more[g.dataset.g] = true; b.closest('tr').remove(); }));

  // ligar e desligar contas
  const recount = () => {
    $$('.cx-g').forEach((g) => { const cs = $$('[data-acc]', g); const gn = $('[data-gn]', g); if (gn) gn.innerHTML = `<b>${cs.filter((x) => x.checked).length}</b> em uso de ${cs.length}`; });
  };
  const setAcc = async (c, on) => {
    await api('PATCH', `/api/accounts/${c.dataset.acc}`, { enabled: on });
    c.checked = on; const r = c.closest('tr'); r.classList.toggle('off', !on); r.dataset.on = on ? '1' : '0';
  };
  $$('[data-acc]').forEach((c) => (c.onchange = () => {
    const on = c.checked;
    setAcc(c, on).then(() => { recount(); toastUndo(on ? 'Conta em uso' : 'Conta fora de uso', async () => { await setAcc(c, !on); recount(); }); })
      .catch((err) => { c.checked = !on; toast(`Erro: ${err.message}`, 6000); });
  }));
  $$('[data-bcset]').forEach((b) => (b.onclick = () => run(b, async () => {
    const on = b.dataset.bcset === '1', g = b.closest('.cx-g');
    let n = 0;
    try { for (const c of $$('[data-acc]', g).filter((x) => x.checked !== on)) { await setAcc(c, on); n++; } } finally { recount(); }
    toast(on ? `${n} ${n === 1 ? 'conta' : 'contas'} em uso` : `${n} ${n === 1 ? 'conta' : 'contas'} fora de uso`);
  })));

  // conta à mão
  $('#cxManual').onclick = () => modal('Cadastrar conta à mão', `<div class="cx-form">
      ${field(`ID da conta de anúncio${tip('Fica no TikTok Ads Manager, ao lado do nome da conta.')}`, '<div class="cx-idw"><input id="macc" class="mono" inputmode="numeric" autocomplete="off"><span class="cx-okid" hidden>' + ic('check') + '</span></div><span class="cx-hint small" id="maccH"></span>')}
      ${field('Nome', '<input id="mname">')}
      ${field('Moeda', `${seg('mcur', [['BRL', 'BRL'], ['USD', 'USD'], ['EUR', 'EUR'], ['', 'Outra']], 'BRL')}<input id="mcurO" class="mono" maxlength="3" hidden>`)}</div>`,
  `<button class="btn primary" id="madd">${ic('plus')}Cadastrar</button>`, (m) => {
    const id = $('#macc', m), h = $('#maccH', m);
    id.focus();
    id.oninput = () => { const v = id.value.replace(/\D/g, ''); if (v !== id.value) id.value = v; const ok = v.length >= 15 && v.length <= 20; $('.cx-okid', m).hidden = !ok; h.textContent = v && !ok ? 'O ID tem de 15 a 20 números' : ''; h.classList.toggle('err-t', !!v && !ok); };
    $('#mcur', m).addEventListener('change', () => { const o = $('#mcurO', m); o.hidden = segValue($('#mcur', m)) !== ''; if (!o.hidden) o.focus(); });
    $('#madd', m).onclick = (e) => run(e.target, async () => {
      const cur = segValue($('#mcur', m)) || $('#mcurO', m).value.trim().toUpperCase();
      if (!/^\d{15,20}$/.test(id.value)) throw new Error('confira o ID da conta (só números)');
      if (!/^[A-Z]{3}$/.test(cur)) throw new Error('informe a moeda com 3 letras');
      await api('POST', '/api/accounts', { advertiser_id: id.value, name: $('#mname', m).value.trim(), currency: cur });
      m.close(); toast('Conta cadastrada'); route();
    });
  });
};


/* ---------------- Meta (Facebook e Instagram) ---------------- */
// Situação em palavras vem do servidor (status_label); usable = ativa e com forma de pagamento
const cxMetaState = (a) => (a.usable ? ['ok', 'ativa'] : /pagamento|carência|acerto|análise/.test(a.status_label) ? ['warn', a.status_label] : ['err', a.status_label]);
function cxMetaError(msg) {
  const m = String(msg || '');
  if (/conecte de novo|removido|expirou/i.test(m)) return { title: 'A Meta não aceita mais este acesso', text: 'O app foi removido do portfólio ou o acesso venceu. Conecte de novo.', fix: 'reconnect' };
  if (/Páginas|Catálogos/.test(m)) return { title: 'Parte dos ativos não veio', text: m, fix: 'retry', soft: true };
  return { title: 'Não conseguimos falar com a Meta agora', text: 'Tentamos de novo na próxima leitura.', fix: 'retry' };
}

async function cxMeta(arg) {
  const d = await api('GET', '/api/meta');
  const st = cxMeta.st ||= { q: '', f: 'all' };
  const setup = !d.ready && !d.simulator;
  const live = d.connections;
  const usable = d.accounts.filter((a) => a.usable && a.enabled).length;
  const bad = d.accounts.filter((a) => !a.usable);
  const ago2 = (t) => (t ? ago(t) : 'nunca');

  const portfolio = (c) => {
    const e = c.last_error ? cxMetaError(c.last_error) : null;
    const n = (list) => list.filter((x) => x.connection_id === c.id).length;
    return `<article class="cx-login${e && !e.soft ? ' bad' : ''}">
      <header><span class="cx-li">${ic(e && !e.soft ? 'alert' : 'users')}</span><div class="cx-lt"><b>${esc(c.business_name || 'Portfólio')}</b><span class="mono">portfólio ${esc(c.business_id || '—')} · conectado ${when(c.created_at)}</span></div></header>
      ${e ? `<div class="cx-err${e.soft ? ' soft' : ''}"><b>${esc(e.title)}</b><span>${esc(e.text)}</span></div>`
        : `<div class="cx-sync"><span class="cx-dot"></span>Sincronizado ${ago2(c.last_ok_at)}<span class="faint">/ relido a cada 10 min${tip('Contas, Páginas, pixels e catálogos são relidos da Meta a cada 10 minutos. "Atualizar agora" lê na hora.')}</span></div>`}
      <div class="cx-mkv"><span><b>${n(d.accounts)}</b>contas</span><span><b>${n(d.pages)}</b>Páginas</span><span><b>${n(d.pixels)}</b>pixels</span><span><b>${n(d.catalogs)}</b>catálogos</span></div>
      <footer class="cx-mfoot">${e && e.fix === 'reconnect' ? `<a class="btn sm primary" href="/meta/connect">${ic('refresh')}Conectar de novo</a>` : `<button class="btn sm" data-msync="${c.id}">${ic('refresh')}Atualizar</button>`}
        <a class="btn sm ghost" href="/meta/connect">${ic('plus')}Adicionar ativos</a>
        <button class="btn sm ghost icon" data-mrevoke="${c.id}" aria-label="Remover portfólio" title="Remover portfólio">${ic('unlink')}</button></footer></article>`;
  };
  const row = (a) => {
    const [k, l] = cxMetaState(a);
    return `<tr class="cx-row${a.enabled ? '' : ' off'}" data-name="${esc(`${a.name} ${a.account_id}`.toLowerCase())}" data-on="${a.enabled ? 1 : 0}" data-bad="${a.usable ? 0 : 1}">
      <td class="cx-use">${toggle(`macc-${a.account_id}`, a.enabled).replace('<input', `<input data-macc="${esc(a.account_id)}" aria-label="Usar ${esc(a.name)}"`)}</td>
      <td><div class="cx-acc"><span class="cx-av m">${esc(cxNum(a))}</span><div><b>${esc(a.name)}</b><span class="mono">${esc(a.account_id)}<button class="cx-copy" data-copy="${esc(a.account_id)}" aria-label="Copiar ID">${ic('copy')}</button></span></div></div></td>
      <td>${pill(k, esc(l))}</td><td class="mono">${esc(a.currency || '—')}</td><td class="small">${esc(cxTz(a.timezone))}</td></tr>`;
  };
  const list = (title, hint, items, render, empty) => `<section class="card cx-mlist"><div class="cx-ah"><h2>${title}${tip(hint)}</h2><span class="small muted">${items.length}</span></div>
    ${items.length ? `<ul>${items.map(render).join('')}</ul>` : `<p class="small faint">${empty}</p>`}</section>`;

  view().innerHTML = `<div class="head"><div class="eyebrow">${ic('conexoes')}Conta</div><h1>Conexões</h1>
    <div class="push row">${live.length ? '' : `<a class="btn primary" href="/meta/connect" id="mconnect">${ic('link')}Conectar Meta</a>`}</div></div>
  ${cxTabs('meta')}
  ${setup ? `<section class="card cx-setup"><div><h2>${ic('ajustes')}O app da Meta ainda não foi configurado</h2>
      <ul class="cx-check"><li><i>1</i><span>App "Kardume" criado no Meta for Developers, com Facebook Login for Business</span></li>
        <li><i>2</i><span>Empresa verificada na Meta (CNPJ)</span></li>
        <li class="no">${ic('x')}<span>App ID, App Secret e o ID da configuração do login no servidor${tip('Quem administra o Kardume coloca META_APP_ID, META_APP_SECRET e META_LOGIN_CONFIG_ID nas variáveis do servidor.')}</span>${pill('err', 'falta')}</li></ul></div>
    <div class="cx-setup-r">${field('Rota de retorno', `<div class="cx-url"><span class="mono">${esc(d.callback)}</span><button class="btn sm" data-copy="${esc(d.callback)}">${ic('copy')}Copiar</button></div>`, 'Cadastre este endereço no app da Meta, em Facebook Login for Business → URIs de redirecionamento válidos.')}
      <button class="btn primary" id="mRecheck">${ic('refresh')}Conferir de novo</button></div></section>`
  : !live.length ? `<section class="card cx-first"><div><h2>Conecte o portfólio da Meta</h2><ol class="cx-steps"><li><i>1</i>Clique em Conectar Meta e entre com o Facebook de quem administra o portfólio</li><li><i>2</i>Escolha o portfólio e marque <b>contas, Páginas, pixels e catálogos</b>${tip('O Kardume só vê o que for marcado. Dá para adicionar mais depois, sem desconectar.')}</li><li><i>3</i>Volte aqui: tudo aparece sozinho</li></ol>
      <a class="btn primary" href="/meta/connect">${ic('link')}Conectar Meta</a></div><div class="cx-ill" aria-hidden="true">${['Contas de anúncios', 'Páginas e Instagram', 'Pixels', 'Catálogos'].map((n) => `<span>${ic('check')}${n}</span>`).join('')}</div></section>` : ''}
  ${live.length ? `<section class="card cx-plan m"><div class="cx-sum">
      <div><span>Portfólios</span><b>${live.length}</b></div><div><span>Contas</span><b>${d.accounts.length}</b></div>
      <div><span>Prontas para lote</span><b class="${usable ? 'ok-t' : ''}">${usable}</b></div>
      <div><span>Pedem atenção</span><b class="${bad.length ? 'err-t' : ''}">${bad.length}</b>${bad.length ? `<small>sem pagamento ou desativadas</small>` : ''}</div></div></section>
    <h2 class="cx-h2">Portfólios da Meta</h2><div class="cx-logins">${live.map(portfolio).join('')}
      <a class="cx-login add" href="/meta/connect"><span class="cx-plus">${ic('plus')}</span><b>Conectar outro portfólio</b><span class="small faint">Os portfólios atuais continuam.</span></a></div>
    <section class="card cx-accs"><div class="cx-ah"><h2>Contas de anúncios da Meta</h2>
      <div class="search">${ic('search')}<input id="maccQ" placeholder="Buscar conta ou ID" value="${esc(st.q)}"></div>
      ${seg('mF', [['all', `Todas <small>${d.accounts.length}</small>`], ['bad', `Com problema <small>${bad.length}</small>`]], st.f)}</div>
      ${d.accounts.length ? `<div class="tbl"><table class="cx-t"><thead><tr><th>Em uso</th><th>Conta</th><th>Situação</th><th>Moeda</th><th>Fuso</th></tr></thead><tbody>${d.accounts.map(row).join('')}</tbody></table></div>
        <p class="small faint cx-mnote">Conta sem forma de pagamento ou desativada fica fora dos lotes até ser resolvida no Gerenciador de Anúncios.</p>`
      : emptyState('users', 'Nenhuma conta de anúncios', 'Nenhuma conta foi marcada na janela da Meta. Use "Adicionar ativos".')}</section>
    <div class="cx-mgrid">
      ${list('Páginas e Instagram', 'O anúncio sai em nome de uma Página do portfólio. Com Instagram ligado à Página, sai também no Instagram com esse perfil.', d.pages,
        (p) => `<li><span class="cx-av m">${ic('users')}</span><div><b>${esc(p.name)}</b><span class="small ${p.instagram_username ? 'muted' : 'faint'}">${p.instagram_username ? `@${esc(p.instagram_username)}` : 'sem Instagram ligado'}</span></div></li>`, 'Nenhuma Página marcada.')}
      ${list('Pixels', 'O pixel mede as compras. Depois ele é ligado ao catálogo, como no TikTok.', d.pixels,
        (p) => `<li><span class="cx-av m">${ic('activity')}</span><div><b>${esc(p.name)}</b><span class="small muted">${p.last_fired_at ? `último evento ${ago(p.last_fired_at)}` : 'sem evento recebido'}</span></div></li>`, 'Nenhum pixel nas contas marcadas.')}
      ${list('Catálogos na Meta', 'Catálogos que já existem no portfólio. Os catálogos do Kardume vão para a Meta pelo feed (próxima etapa).', d.catalogs,
        (c) => `<li><span class="cx-av m">${ic('catalogos')}</span><div><b>${esc(c.name)}</b><span class="small muted">${c.product_count != null ? `${num(c.product_count)} produtos` : ''}</span></div></li>`, 'Nenhum catálogo marcado.')}
    </div>` : ''}`;

  cxBindTabs();
  if (/^meta=\d+/.test(arg || '')) toast('Meta conectada: contas, Páginas, pixels e catálogos lidos');
  if (/^meta=cancelada/.test(arg || '')) toast('Conexão com a Meta não concluída: a janela foi fechada antes do fim', 6000);
  if (arg) history.replaceState(null, '', '#conexoes');
  $$('[data-copy]').forEach((el) => (el.onclick = (e) => { e.stopPropagation(); copy(el.dataset.copy); }));
  if (setup) $$('a[href="/meta/connect"]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); toast('Erro: o app da Meta ainda não está configurado'); }));
  $('#mRecheck') && ($('#mRecheck').onclick = (e) => run(e.target, async () => { const x = await api('GET', '/api/meta'); toast(x.ready ? 'App da Meta configurado' : 'Erro: ainda faltam as chaves do app da Meta no servidor'); route(); }));
  $$('[data-msync]').forEach((b) => (b.onclick = () => run(b, async () => { await api('POST', `/api/meta/connections/${b.dataset.msync}/sync`); toast('Meta atualizada'); route(); })));
  $$('[data-mrevoke]').forEach((b) => (b.onclick = async () => {
    const c = live.find((x) => x.id === Number(b.dataset.mrevoke));
    if (!(await confirmBox(`Remover o portfólio "${esc(c.business_name || c.id)}"?`, 'O acesso é apagado do Kardume e as contas deste portfólio deixam de receber lotes; nada muda na Meta. Para tirar o Kardume do portfólio também, remova o app em Configurações do negócio → Integrações.', 'Remover', true))) return;
    run(b, async () => { await api('POST', `/api/meta/connections/${c.id}/revoke`); toast('Portfólio removido'); route(); });
  }));
  const apply = () => {
    const q = st.q.toLowerCase();
    $$('.cx-accs .cx-row').forEach((r) => r.classList.toggle('cx-hide', !((st.f === 'all' || r.dataset.bad === '1') && (!q || r.dataset.name.includes(q)))));
  };
  $('#maccQ') && ($('#maccQ').oninput = (e) => { st.q = e.target.value.trim(); apply(); });
  $('#mF')?.addEventListener('change', () => { st.f = segValue($('#mF')); apply(); });
  apply();
  $$('[data-macc]').forEach((c) => (c.onchange = () => {
    const on = c.checked;
    api('PATCH', `/api/meta/accounts/${encodeURIComponent(c.dataset.macc)}`, { enabled: on })
      .then(() => { const r = c.closest('tr'); r.classList.toggle('off', !on); r.dataset.on = on ? '1' : '0'; toast(on ? 'Conta em uso' : 'Conta fora de uso'); })
      .catch((err) => { c.checked = !on; toast(`Erro: ${err.message}`, 6000); });
  }));
}
