// Kardume: tela "ajustes". Carregado depois de app.js (núcleo) e antes de app-boot.js; tudo no mesmo escopo global.
ROUTES.ajustes = async () => {
  const [s, logs] = await Promise.all([api('GET', '/api/settings'), api('GET', '/api/events')]);
  const chk = (ok, label, hint) => `<div class="switch"><div><b>${label}</b><div class="small muted">${hint}</div></div>${ok ? '<span class="tag ok">ok</span>' : '<span class="tag warn">pendente</span>'}</div>`;
  const mcp = await api('GET', '/api/mcp').catch(() => ({ enabled: false }));
  view().innerHTML = `<div class="head"><div class="eyebrow">${ic('ajustes')}Conta</div><h1>Ajustes</h1></div>
  <div class="grid2 even"><div class="card"><h2>Minha conta</h2><div class="form" style="grid-template-columns:1fr 1fr">
    <label>Seu nome<input id="acName" value="${esc(ME.user.name)}"></label><label>Empresa<input id="acCo" value="${esc(ME.workspace.name)}"></label>
    <label>E-mail<input value="${esc(ME.user.email)}" disabled></label><label>&nbsp;<button class="btn primary" id="acSave">Salvar</button></label></div>
    <h3 class="sub-h">Trocar senha</h3><div class="form" style="grid-template-columns:1fr 1fr">
    <label>Senha atual<input type="password" id="pw0" autocomplete="current-password"></label><label>Nova senha (8+)<input type="password" id="pw1" autocomplete="new-password"></label>
    <label>&nbsp;<button class="btn" id="pwSave">${ic('lock')}Trocar senha</button></label></div>
    <h3 class="sub-h">Sessões</h3><p class="muted small">Trocar a senha já desconecta os outros aparelhos. Se esqueceu o painel aberto em outro computador, use o botão.</p>
    <button class="btn ghost" id="outAll">Sair de todos os aparelhos</button></div>
  <div class="card"><h2>Conector do Claude (MCP)</h2><p class="muted small">Cole este link em Claude → Configurações → Conectores → Adicionar conector personalizado. O Claude passa a operar este console (catálogos, lotes, planilhas). Quem tem o link tem acesso: não compartilhe.</p>
    ${!mcp.enabled ? `<div class="banner">Disponível nos planos Pro e Escala. <a href="#assinatura">Ver planos</a></div>` : mcp.url ? `<div class="copybox"><span class="mono">${esc(mcp.url)}</span><button class="btn sm" data-copy="${esc(mcp.url)}">${ic('copy')}Copiar</button></div><div class="row" style="margin-top:10px"><button class="btn sm ghost" id="mcpNew">${ic('refresh')}Gerar link novo</button></div>` : `<button class="btn primary" id="mcpNew">${ic('link')}Gerar link do conector</button>`}</div></div>
  ${ME.user.is_admin ? `<div class="card"><h2>Situação do servidor</h2>
    ${chk(STATUS.tiktok, 'App do TikTok', 'TIKTOK_APP_ID e TIKTOK_APP_SECRET nas variáveis do servidor')}
    ${chk(STATUS.cdn, 'CDN de vídeos', 'CDN_PASSWORD para importar a lista de vídeos')}
    ${chk(STATUS.telegram, 'Bot do Telegram', 'TELEGRAM_BOT_TOKEN nas variáveis do servidor')}
    <div class="switch"><div><b>API em uso</b><div class="small muted mono">${esc(STATUS.apiBase)}</div></div>${STATUS.simulator ? '<span class="tag warn">simulador</span>' : '<span class="tag ok">TikTok</span>'}</div>
    <div class="switch"><div><b>Limite de chamadas</b><div class="small muted">TIKTOK_QPS: fique abaixo do aprovado (começa em 10)</div></div><span>${STATUS.qps}/s</span></div>
    <div class="switch"><div><b>Rota de retorno do app</b><div class="small muted mono">${esc(STATUS.callback)}</div></div><button class="btn sm" data-copy="${esc(STATUS.callback)}">Copiar</button></div></div>` : ''}
  <div class="card"><h2>E-mails de aviso</h2><p class="muted small">Vão para o e-mail de quem entra nesta conta. Avisos de teste, plano e pagamento sempre chegam.</p>
    ${s.emails?.on ? `<div class="form">${Object.entries(s.emails.labels).map(([k, l]) => `<div class="switch"><div><b>${esc(l)}</b></div><input type="checkbox" data-mail="${k}" ${s.emails.prefs[k] ? 'checked' : ''} aria-label="${esc(l)}"></div>`).join('')}</div>` : '<div class="banner">O envio de e-mail ainda não está ligado no servidor.</div>'}</div>
  <div class="card"><h2>Telegram</h2><p class="muted small">Adicione o bot do console ao seu grupo e cole o ID do grupo para receber alertas de contas suspensas, regra e vendas sem UTM.</p><div class="form"><label>ID do grupo (chat_id)<input id="tgchat" value="${esc(s.telegram.chat_id || '')}" placeholder="-100…"></label>
    <label class="inline"><input type="checkbox" id="tgon" ${s.telegram.enabled !== false ? 'checked' : ''}>Mandar alertas</label>
    <label>&nbsp;<span class="row"><button class="btn primary" id="tgsave">Salvar</button><button class="btn" id="tgtest">Mandar teste</button></span></label></div></div>
  <div class="card"><h2>Enviar vendas ao TikTok (Events API)</h2><p class="muted small">Usa o token do pixel (Events Manager → Pixel → Settings → Generate Access Token). Não depende do app. E-mail e telefone vão em SHA-256.</p>
    <div class="form"><label class="inline"><input type="checkbox" id="evon" ${s.events.enabled ? 'checked' : ''}>Ligado</label>
    <label>Código do pixel<input id="evpx" value="${esc(s.events.pixel_code)}"></label>
    <label>Token do pixel<input id="evtk" type="password" placeholder="${s.events.has_token ? 'salvo (deixe vazio para manter)' : 'cole o token'}"></label>
    <label>Código de teste (opcional)<input id="evtest" value="${esc(s.events.test_event_code)}"></label>
    <label>&nbsp;<button class="btn primary" id="evsave">Salvar</button></label></div></div>
  <div class="card"><h2>Registro</h2>${logs.length ? `<table><tbody>${logs.map((l) => `<tr><td class="small" style="white-space:nowrap">${when(l.at)}</td><td><span class="tag ${l.level === 'error' ? 'err' : l.level === 'warn' ? 'warn' : ''}">${esc(l.source)}</span></td><td class="small">${esc(l.message)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">Vazio.</div>'}</div>`;
  $$('[data-copy]').forEach((el) => (el.onclick = () => copy(el.dataset.copy)));
  $('#acSave').onclick = (e) => run(e.target, async () => { await api('PUT', '/api/account', { name: $('#acName').value, company: $('#acCo').value }); ME = await api('GET', '/api/me'); toast('Salvo'); });
  $('#outAll').onclick = (e) => confirm('Desconectar este e todos os outros aparelhos?') && run(e.target, async () => { await api('POST', '/api/logout-all'); location.reload(); });
  $('#pwSave').onclick = (e) => run(e.target, async () => { await api('PUT', '/api/account', { password: $('#pw0').value, new_password: $('#pw1').value }); $('#pw0').value = $('#pw1').value = ''; toast('Senha trocada'); });
  if ($('#mcpNew')) $('#mcpNew').onclick = (e) => (!mcp.url || confirm('O link atual para de funcionar. Gerar outro?')) && run(e.target, async () => { await api('POST', '/api/mcp/rotate'); route(); });
  $$('[data-mail]').forEach((el) => (el.onchange = async () => { try { await api('PUT', '/api/settings', { emails: Object.fromEntries($$('[data-mail]').map((x) => [x.dataset.mail, x.checked])) }); toast('Salvo'); } catch (e) { toast(e.message); } }));
  $('#tgsave').onclick = (e) => run(e.target, async () => { await api('PUT', '/api/settings', { telegram: { chat_id: $('#tgchat').value.trim(), enabled: $('#tgon').checked } }); toast('Salvo'); });
  $('#tgtest').onclick = (e) => run(e.target, async () => { const r = await api('POST', '/api/telegram/test'); toast(r.ok ? 'Mensagem enviada' : 'Não enviou: confira o token do bot e o chat_id'); });
  $('#evsave').onclick = (e) => run(e.target, async () => { await api('PUT', '/api/settings', { events: { enabled: $('#evon').checked, pixel_code: $('#evpx').value.trim(), token: $('#evtk').value.trim(), test_event_code: $('#evtest').value.trim() } }); toast('Salvo'); route(); });
};
