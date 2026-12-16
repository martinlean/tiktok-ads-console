// Kardume: tela "conexoes". Carregado depois de app.js (núcleo) e antes de app-boot.js; tudo no mesmo escopo global.
ROUTES.conexoes = async () => {
  const d = await api('GET', '/api/connections');
  const bcName = Object.fromEntries(d.bcs.map((b) => [b.bc_id, b.name]));
  view().innerHTML = `<div class="head"><div class="eyebrow">${ic('conexoes')}Conta</div><h1>Conexões</h1><span class="sub">Business Centers e contas autorizadas</span>
    <div class="push"><a class="btn primary" href="/tiktok/connect" id="connect">${ic('plus')}Conectar TikTok</a></div></div>
  ${!STATUS.tiktok ? `<div class="banner">O botão "Conectar TikTok" funciona quando o app estiver aprovado e o App ID e o Secret estiverem nas variáveis do servidor. Rota de retorno para cadastrar no app: <b class="mono copy" data-copy="${esc(STATUS.callback)}">${esc(STATUS.callback)}</b></div>` : ''}
  <div class="banner info">Na tela do TikTok, marque <b>todos os BCs</b> que quiser conectar: só entram os marcados. Cada autorização vira uma conexão nova e não apaga as anteriores.</div>
  <div class="card"><h2>Conexões (${d.connections.filter((c) => !c.revoked).length})</h2>
  ${d.connections.length ? `<table><thead><tr><th>#</th><th>Nome</th><th>Criada</th><th>Última leitura</th><th>Situação</th><th></th></tr></thead><tbody>
    ${d.connections.map((c) => `<tr><td>${c.id}</td><td>${esc(c.label)}</td><td>${when(c.created_at)}</td><td>${ago(c.last_ok_at)}</td>
    <td>${c.revoked ? '<span class="tag">removida</span>' : c.last_error ? `<span class="tag err" title="${esc(c.last_error)}">erro</span> <span class="small muted">${esc(c.last_error)}</span>` : '<span class="tag ok">ok</span>'}</td>
    <td class="n">${c.revoked ? '' : `<button class="btn sm" data-sync="${c.id}">${ic('refresh')}Atualizar</button> <button class="btn sm danger" data-revoke="${c.id}">${ic('unlink')}Remover</button>`}</td></tr>`).join('')}</tbody></table>` : emptyState('conexoes', 'Nenhuma conexão', 'Clique em "Conectar TikTok" e autorize os Business Centers.')}</div>
  <div class="card"><div class="row" style="margin-bottom:14px"><h2 style="margin:0">Contas de anúncio</h2><span class="small faint" id="accN">${d.accounts.filter((a) => a.enabled).length} em uso de ${d.accounts.length}</span>
    ${d.accounts.length > 6 ? `<div class="push search">${ic('search')}<input id="accQ" placeholder="Buscar conta ou ID"></div>` : ''}</div>
  ${d.accounts.length ? byBc(d.accounts, d.bcs).map((g) => { const on = g.accounts.filter((a) => a.enabled).length; return `<section class="bcgroup" data-bcg="${esc(g.bc_id)}">
    <div class="bc-head"><span class="bc-ico">${ic(g.bc_id ? 'conexoes' : 'file')}</span><div><b>${esc(g.name)}</b><span class="small faint">${g.bc_id ? `BC <span class="mono">${esc(g.bc_id)}</span> · ` : ''}<span data-bcn>${on} em uso de ${g.accounts.length}</span></span></div>
      <div class="push row"><button class="btn sm" data-bcset="1">Usar todas</button><button class="btn sm" data-bcset="0">Nenhuma</button></div></div>
    <div class="accgrid">${g.accounts.map((a) => { const ini = (a.name || '?').replace(/^\d+\s*-\s*/, '').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
    const hue = [...String(a.advertiser_id)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
    return `<div class="acc ${a.enabled ? '' : 'off'}" data-name="${esc(`${a.name} ${a.advertiser_id}`.toLowerCase())}">
      <span class="avatar" style="--h:${hue}">${esc(ini)}</span>
      <div class="acc-main"><b title="${esc(a.name)}">${esc(a.name)}</b><span class="mono small faint">${a.advertiser_id}</span>
        <div class="acc-meta">${accStatus(a.status)}<span class="small faint">${esc(a.currency || '')} · ${esc((a.timezone || '').replace('Etc/', ''))}</span><span class="small">${a.balance != null ? money(a.balance, a.currency) : ''}</span></div></div>
      <label class="inline toggle" title="usar esta conta nos lotes"><input type="checkbox" data-acc="${a.advertiser_id}" ${a.enabled ? 'checked' : ''}></label>
      ${a.connection_id ? '' : `<button class="btn sm icon danger" data-delacc="${a.advertiser_id}" aria-label="Remover">${ic('trash')}</button>`}</div>`; }).join('')}</div></section>`; }).join('')
  : emptyState('users', 'Nenhuma conta ainda', 'As contas de anúncio aparecem aqui depois da primeira conexão com o TikTok.')}
  <details style="margin-top:12px"><summary>Cadastrar conta à mão (antes da API: serve para gerar a planilha de campanhas)</summary>
    <div class="form" style="margin-top:10px"><label>ID da conta de anúncio<input id="macc" class="mono" placeholder="7xxxxxxxxxxxxxxxxx"></label><label>Nome<input id="mname" placeholder="Conta 01"></label>
    <label>Moeda<input id="mcur" value="BRL"></label><label>&nbsp;<button class="btn" id="madd">${ic('plus')}Cadastrar</button></label></div></details></div>`;
  $$('[data-copy]').forEach((el) => (el.onclick = () => copy(el.dataset.copy)));
  $$('[data-sync]').forEach((b) => (b.onclick = () => run(b, async () => { await api('POST', `/api/connections/${b.dataset.sync}/sync`); toast('Contas atualizadas'); route(); })));
  $$('[data-revoke]').forEach((b) => (b.onclick = () => confirm('Remover esta conexão? O token é apagado. Para voltar, autorize de novo.') && run(b, async () => { await api('POST', `/api/connections/${b.dataset.revoke}/revoke`); route(); })));
  $('#madd').onclick = (e) => run(e.target, async () => { await api('POST', '/api/accounts', { advertiser_id: $('#macc').value.trim(), name: $('#mname').value.trim(), currency: $('#mcur').value.trim() }); toast('Conta cadastrada'); route(); });
  $$('[data-delacc]').forEach((b) => (b.onclick = () => confirm('Remover esta conta manual?') && run(b, async () => { await api('DELETE', `/api/accounts/${b.dataset.delacc}`); route(); })));
  const counts = () => {
    $('#accN').textContent = `${$$('[data-acc]').filter((x) => x.checked).length} em uso de ${$$('[data-acc]').length}`;
    $$('[data-bcg]').forEach((g) => { const cs = $$('[data-acc]', g); $('[data-bcn]', g).textContent = `${cs.filter((x) => x.checked).length} em uso de ${cs.length}`; });
  };
  const setAcc = async (c, on) => { await api('PATCH', `/api/accounts/${c.dataset.acc}`, { enabled: on }); c.checked = on; c.closest('.acc').classList.toggle('off', !on); };
  $$('[data-acc]').forEach((c) => (c.onchange = () => setAcc(c, c.checked).then(() => { toast(c.checked ? 'Conta em uso' : 'Conta ignorada'); counts(); })
    .catch((err) => { c.checked = !c.checked; toast(err.message); })));
  $$('[data-bcset]').forEach((b) => (b.onclick = () => run(b, async () => {
    const on = b.dataset.bcset === '1', g = b.closest('[data-bcg]');
    let n = 0;
    try { for (const c of $$('[data-acc]', g).filter((x) => x.checked !== on)) { await setAcc(c, on); n++; } }
    finally { counts(); }
    toast(on ? `${n} conta(s) em uso` : `${n} conta(s) ignorada(s)`);
  })));
  $('#accQ') && ($('#accQ').oninput = (e) => { const q = e.target.value.trim().toLowerCase(); $$('.acc').forEach((el) => (el.hidden = !!q && !el.dataset.name.includes(q))); });
  if (!STATUS.tiktok && !STATUS.simulator) $('#connect').onclick = (e) => { e.preventDefault(); toast('O app do TikTok ainda não está configurado.'); };
};

/* ======================= Criativos ======================= */
