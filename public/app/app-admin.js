// Kardume: tela "admin". Carregado depois de app.js (núcleo) e antes de app-boot.js; tudo no mesmo escopo global.
/* ---------------- Administração do SaaS ---------------- */
ROUTES.admin = async (arg) => {
  if (!ME.user.is_admin) { location.hash = 'painel'; return; }
  const tab = ['clientes', 'planos', 'cobranca'].includes(arg) ? arg : 'clientes';
  const [o, bill] = await Promise.all([api('GET', '/api/admin/overview'), api('GET', '/api/admin/billing')]);
  const t = o.totals;
  const stateTag = (w) => ({ internal: '<span class="tag">interno</span>', trial: `<span class="tag warn">teste · ${w.access.days_left}d</span>`, paid: `<span class="tag ok">pago · ${w.access.days_left}d</span>`, expired: '<span class="tag err">vencido</span>', blocked: '<span class="tag err">bloqueado</span>' }[w.access.state] || '');
  const planOpts = (cur) => ['trial', ...o.plans.map((p) => p.id), 'interno'].map((id) => `<option value="${id}" ${cur === id ? 'selected' : ''}>${id === 'trial' ? 'Teste grátis' : id === 'interno' ? 'Interno' : esc(o.plans.find((p) => p.id === id).name)}</option>`).join('');
  const clientes = `<div class="card"><div class="toolbar"><div class="search">${ic('search')}<input id="cq" placeholder="Buscar cliente ou e-mail"></div><span class="muted small" id="cn"></span></div>
    <table class="clients"><thead><tr><th>Cliente</th><th>Plano</th><th>Situação</th><th class="n">Uso</th><th>Criado</th><th></th></tr></thead><tbody>
    ${o.workspaces.map((w) => { const u = (w.users || [])[0] || {}; return `<tr data-w="${w.id}" data-s="${esc(`${w.name} ${(w.users || []).map((x) => x.email).join(' ')}`.toLowerCase())}">
      <td><div class="who-c"><span class="avatar sm">${esc(initials(w.name))}</span><div><b>${esc(w.name)}</b><small>${esc(u.email || '—')}${u.last_login_at ? ` · entrou ${ago(u.last_login_at)}` : ''}</small></div></div></td>
      <td><select data-plan="${w.id}" class="sm">${planOpts(w.plan)}</select></td>
      <td>${stateTag(w)}</td>
      <td class="n small">${num(w.accounts)} contas · ${num(w.catalogs)} cat. · ${num(w.products)} prod.</td>
      <td class="small">${new Date(w.created_at).toLocaleDateString('pt-BR')}</td>
      <td class="n"><div class="row end">
        <button class="btn sm" data-ext="${w.id}" title="Somar 30 dias">+30 dias</button>
        <button class="btn sm ghost" data-enter="${w.id}" title="Abrir o console deste cliente">${ic('eye')}Entrar</button>
        <details class="menu"><summary class="btn sm ghost icon" aria-label="Mais">⋯</summary><div>
          <button data-ext7="${w.id}">Somar 7 dias</button>
          <button data-end="${w.id}">Encerrar acesso agora</button>
          <button data-block="${w.id}" data-on="${w.status === 'blocked' ? 0 : 1}">${w.status === 'blocked' ? 'Desbloquear' : 'Bloquear'}</button>
          ${u.id ? `<button data-rl="${u.id}" data-email="${esc(u.email)}">Link para nova senha</button><button data-pw="${u.id}" data-email="${esc(u.email)}">Gerar nova senha</button>` : ''}
        </div></details></div></td></tr>`; }).join('')}</tbody></table></div>`;
  const field = (p, k, l, type = 'text', hint = '') => `<label class="${k === 'pitch' ? 'full' : ''}">${l}${type === 'checkbox' ? '' : `<input data-pk="${k}" data-pid="${p.id}" type="${type}" value="${esc(p[k] ?? '')}" ${hint ? `placeholder="${esc(hint)}"` : ''}>`}</label>`;
  const planos = `<div class="banner info"><span>Para cobrar pela HubPay: crie na HubPay um produto (pagamento único) para cada plano e período, cole aqui o <b>link do checkout</b> e o <b>ID do produto ou da oferta</b>, e cadastre o webhook da aba Cobrança. Cada pagamento aprovado soma 30 dias (mensal) ou 365 dias (anual) ao cliente com o mesmo e-mail.</span></div>
    <div class="plans admin">${o.plans.map((p) => `<div class="plan card-form"><h3>${esc(p.name)} <small class="muted mono">${p.id}</small></h3>
      <div class="form two">${field(p, 'name', 'Nome')}${field(p, 'pitch', 'Frase')}
      ${field(p, 'price', 'Preço mensal (R$)', 'number')}${field(p, 'price_year', 'Preço anual (R$)', 'number')}
      ${field(p, 'accounts', 'Contas ativas', 'number')}${field(p, 'catalogs', 'Catálogos', 'number')}${field(p, 'products', 'Produtos', 'number')}
      <label class="inline"><input type="checkbox" data-pk="rules" data-pid="${p.id}" ${p.rules ? 'checked' : ''}>Regra automática</label>
      <label class="inline"><input type="checkbox" data-pk="mcp" data-pid="${p.id}" ${p.mcp ? 'checked' : ''}>Conector do Claude</label>
      <label class="inline"><input type="checkbox" data-pk="highlight" data-pid="${p.id}" ${p.highlight ? 'checked' : ''}>Destacar</label></div>
      <div class="form" style="grid-template-columns:1fr">${field(p, 'checkout_url', 'Checkout mensal (link da HubPay)', 'url', 'https://www.hubpay.tech/c/...')}${field(p, 'hubpay_ids', 'IDs do produto/oferta mensal', 'text', 'separe por vírgula')}
      ${field(p, 'checkout_url_year', 'Checkout anual (link da HubPay)', 'url', 'https://www.hubpay.tech/c/...')}${field(p, 'hubpay_ids_year', 'IDs do produto/oferta anual', 'text', 'separe por vírgula')}</div></div>`).join('')}</div>
    <div class="row end"><button class="btn primary" id="savePlans">${ic('check')}Salvar planos</button></div>`;
  const hp = bill.hubpay || {};
  const chTag = (st) => ({ paid: '<span class="tag ok">pago</span>', pending: '<span class="tag warn">aguardando</span>', expired: '<span class="tag">venceu</span>', refunded: '<span class="tag err">reembolsado</span>', failed: '<span class="tag err">falhou</span>', creating: '<span class="tag">criando</span>' }[st] || esc(st));
  const cobranca = `<div class="card"><div class="chart-head"><h2>API da HubPay</h2>${hp.configured ? '<span class="tag ok">ligada</span>' : '<span class="tag warn">falta a chave</span>'}</div>
    <p class="muted small">O cliente paga o plano por Pix na própria tela de Assinatura: o console cria a cobrança pela API da HubPay (sem checkout e sem produto cadastrado lá) e confere o pagamento sozinho. Crie a chave na HubPay em <b>API e chaves › Nova chave</b>, com a permissão <b>Ler e criar cobranças</b>, e cole aqui. A chave é testada antes de salvar e fica guardada criptografada.</p>
    ${hp.configured ? `<div class="copybox"><span class="mono">${esc(hp.key || '')}</span><span class="muted small">${hp.from_env ? 'variável da Vercel' : hp.checked_at ? `conferida ${ago(hp.checked_at)}` : ''}</span><button class="btn sm" id="hptest">${ic('refresh')}Testar</button></div>` : ''}
    <div class="form" style="margin-top:10px"><label class="full">${hp.configured ? 'Trocar a chave' : 'Chave secreta (hp_live_…)'}<input id="hpkey" type="password" autocomplete="off" placeholder="hp_live_..."></label>
      <label>&nbsp;<button class="btn primary" id="hpsave">${ic('check')}Testar e salvar</button></label>${hp.configured && !hp.from_env ? `<label>&nbsp;<button class="btn ghost" id="hpdel">Remover chave</button></label>` : ''}</div></div>
    <div class="card"><h2>Pix gerados pelo console</h2>${(bill.charges || []).length ? `<table><thead><tr><th>Criado</th><th>Cliente</th><th>Plano</th><th>Situação</th><th class="n">Valor</th><th>ID na HubPay</th></tr></thead><tbody>${bill.charges.map((c) => `<tr><td class="small">${when(c.created_at)}</td><td class="small">${esc(c.workspace)}</td><td>${esc(c.plan)} · ${c.period === 'year' ? 'anual' : 'mensal'}</td><td>${chTag(c.status)}${c.error ? `<div class="small err-t">${esc(c.error)}</div>` : ''}</td><td class="n">${money(c.amount)}</td><td class="mono small">${esc(c.hubpay_id || '—')}</td></tr>`).join('')}</tbody></table>` : emptyState('coins', 'Nenhum Pix ainda', 'Quando um cliente escolher um plano, a cobrança aparece aqui.')}</div>
    <div class="card"><h2>Aviso da HubPay (opcional)</h2><p class="muted small">Não é preciso: o console confere o Pix sozinho. Se quiser a confirmação instantânea mesmo com a tela fechada, cadastre este link num webhook da HubPay só com o evento <b>purchase.completed</b>. O aviso só faz o console perguntar à HubPay; nada é liberado pelo conteúdo do aviso. Não altere os webhooks de outros funis.</p>
    <div class="copybox"><span class="mono">${esc(bill.webhook_url)}</span><button class="btn sm" data-copy="${esc(bill.webhook_url)}">${ic('copy')}Copiar</button></div></div>
    <div class="card"><h2>Eventos recebidos</h2>${bill.events.length ? `<table><thead><tr><th>Quando</th><th>E-mail</th><th>Situação</th><th>Plano</th><th>Cliente</th><th>Resultado</th><th></th></tr></thead><tbody>${bill.events.map((e) => `<tr><td class="small">${when(e.received_at)}</td><td class="small">${esc(e.email || '—')}</td><td><span class="tag ${e.status === 'approved' ? 'ok' : e.status === 'refunded' ? 'err' : ''}">${esc(e.status)}</span></td><td>${esc(e.plan || '—')}${e.days ? ` · ${e.days}d` : ''}</td><td class="small">${esc(e.workspace || '—')}</td><td class="small ${e.applied ? 'ok-t' : 'muted'}">${esc(e.note || '')}</td><td><button class="btn sm ghost" data-raw="${e.id}">Ver</button></td></tr>`).join('')}</tbody></table>` : emptyState('wallet', 'Nenhum evento ainda', 'Quando a HubPay mandar a primeira venda, ela aparece aqui com o que o console fez.')}</div>`;
  view().innerHTML = `<div class="head"><div class="eyebrow">${ic('shield')}Administração</div><h1>Clientes e planos</h1><span class="sub">só você vê esta área</span></div>
  <div class="kpis"><div class="kpi hero"><div class="l">${ic('coins')}Receita mensal (MRR)</div><div class="v">${money(t.mrr)}</div><div class="h">assinaturas pagas e ativas</div></div>
    <div class="kpi"><div class="l">${ic('users')}Clientes</div><div class="v">${num(t.clients)}</div></div>
    <div class="kpi"><div class="l">${ic('check')}Pagantes</div><div class="v ok">${num(t.paying)}</div></div>
    <div class="kpi"><div class="l">${ic('clock')}Em teste</div><div class="v">${num(t.trial)}</div></div>
    <div class="kpi"><div class="l">${ic('alert')}Vencidos</div><div class="v ${t.expired ? 'err' : ''}">${num(t.expired)}</div></div></div>
  <div class="tabs">${[['clientes', 'users', 'Clientes', o.workspaces.length], ['planos', 'wallet', 'Planos e preços'], ['cobranca', 'coins', 'Cobrança HubPay', bill.events.length]].map(([k, i, l, n]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${ic(i)}${l}${n !== undefined ? `<span class="count">${n}</span>` : ''}</button>`).join('')}</div>
  <div id="atab">${{ clientes, planos, cobranca }[tab]}</div>`;
  $$('[data-tab]').forEach((b) => (b.onclick = () => { location.hash = `admin/${b.dataset.tab}`; }));
  $$('[data-copy]').forEach((el) => (el.onclick = () => copy(el.dataset.copy)));
  const patch = (id, body, msg) => api('PATCH', `/api/admin/workspaces/${id}`, body).then(() => { toast(msg); route(); });
  $$('[data-plan]').forEach((s) => (s.onchange = () => run(null, () => patch(s.dataset.plan, { plan: s.value }, 'Plano alterado'))));
  $$('[data-ext]').forEach((b) => (b.onclick = () => run(b, () => patch(b.dataset.ext, { extend_days: 30 }, '+30 dias'))));
  $$('[data-ext7]').forEach((b) => (b.onclick = () => run(null, () => patch(b.dataset.ext7, { extend_days: 7 }, '+7 dias'))));
  $$('[data-end]').forEach((b) => (b.onclick = () => confirm('Encerrar o acesso deste cliente agora?') && run(null, () => patch(b.dataset.end, { end_now: true }, 'Acesso encerrado'))));
  $$('[data-block]').forEach((b) => (b.onclick = () => run(null, () => patch(b.dataset.block, { status: b.dataset.on === '1' ? 'blocked' : 'active' }, b.dataset.on === '1' ? 'Bloqueado' : 'Desbloqueado'))));
  $$('[data-enter]').forEach((b) => (b.onclick = () => run(b, async () => { await api('POST', `/api/admin/workspaces/${b.dataset.enter}/enter`); location.hash = 'painel'; location.reload(); })));
  $$('[data-rl]').forEach((b) => (b.onclick = () => run(null, async () => {
    const r = await api('POST', `/api/admin/users/${b.dataset.rl}/reset-link`);
    modal('Link para nova senha', `<p>Envie ao cliente <b>${esc(b.dataset.email)}</b>. Ele cria a senha que quiser; o link vale ${r.minutes} minutos e só uma vez.</p><div class="copybox"><span class="mono" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.link)}</span><button class="btn sm" id="crl">${ic('copy')}Copiar</button></div>`);
    $('#crl').onclick = () => navigator.clipboard.writeText(r.link).then(() => toast('Link copiado'));
  })));
  $$('[data-pw]').forEach((b) => (b.onclick = () => confirm(`Gerar uma senha nova para ${b.dataset.email}? A atual para de funcionar.`) && run(null, async () => {
    const r = await api('POST', `/api/admin/users/${b.dataset.pw}/password`);
    modal('Senha nova', `<p>Envie ao cliente <b>${esc(b.dataset.email)}</b>:</p><div class="copybox"><span class="mono">${esc(r.password)}</span><button class="btn sm" id="cpw">${ic('copy')}Copiar</button></div><p class="small muted">Ele pode trocar em Ajustes → Minha conta.</p>`, '', (d) => { $('#cpw', d).onclick = () => copy(r.password); });
  })));
  $('#hpsave') && ($('#hpsave').onclick = (e) => run(e.target, async () => { const k = $('#hpkey').value.trim(); if (!k) throw new Error('cole a chave'); await api('PUT', '/api/admin/hubpay', { api_key: k }); toast('Chave da HubPay conferida e salva'); route(); }));
  $('#hptest') && ($('#hptest').onclick = (e) => run(e.target, async () => { await api('POST', '/api/admin/hubpay/test'); toast('HubPay respondeu: chave ok'); route(); }));
  $('#hpdel') && ($('#hpdel').onclick = (e) => confirm('Remover a chave? Os clientes não conseguirão pagar até cadastrar outra.') && run(e.target, async () => { await api('PUT', '/api/admin/hubpay', { api_key: '' }); route(); }));
  $$('[data-raw]').forEach((b) => (b.onclick = () => run(null, async () => { const e = await api('GET', `/api/admin/billing/${b.dataset.raw}`); drawer('Evento da HubPay', `<pre class="raw">${esc(JSON.stringify(e.raw, null, 2))}</pre>`); })));
  if ($('#cq')) {
    const rows = $$('tr[data-w]');
    const f = () => { const v = $('#cq').value.trim().toLowerCase(); let n = 0; rows.forEach((r) => { const show = !v || r.dataset.s.includes(v); r.hidden = !show; n += show; }); $('#cn').textContent = `${n} cliente(s)`; };
    $('#cq').oninput = f; f();
  }
  if ($('#savePlans')) $('#savePlans').onclick = (e) => run(e.target, async () => {
    const plans = o.plans.map((p) => { const out = { id: p.id }; $$(`[data-pid="${p.id}"]`).forEach((i) => { out[i.dataset.pk] = i.type === 'checkbox' ? i.checked : i.type === 'number' ? Number(i.value) : i.value; }); return out; });
    await api('PUT', '/api/admin/plans', { plans }); toast('Planos salvos');
  });
};
