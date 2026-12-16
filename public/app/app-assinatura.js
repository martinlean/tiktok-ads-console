// Kardume: tela "assinatura". Carregado depois de app.js (núcleo) e antes de app-boot.js; tudo no mesmo escopo global.
/* ---------------- Assinatura (cliente) ---------------- */
const FEATURES = (p) => [
  `${p.accounts >= 1e6 ? 'Contas ilimitadas' : `Até ${num(p.accounts)} contas de anúncio`}`,
  `${p.catalogs >= 1e6 ? 'Catálogos ilimitados' : `${num(p.catalogs)} catálogos`} · ${num(p.products)} produtos`,
  'Subida em massa e planilhas',
  'Vendas por webhook e painel de ROI',
  [p.rules, 'Regra automática de pausar/religar'],
  [p.mcp, 'Conector do Claude (MCP)'],
];
ROUTES.assinatura = async () => {
  const b = await api('GET', '/api/billing');
  const a = b.access, cur = b.current;
  let period = ROUTES.assinatura.period || 'month';
  const until = a.until ? new Date(a.until).toLocaleDateString('pt-BR') : '';
  const dias = (n) => `${n} dia${n === 1 ? '' : 's'}`;
  const goPlans = (label, primary = true) => `<button type="button" class="btn ${primary ? 'primary' : ''}" data-goplans>${label}${ic('chevron')}</button>`;
  // cartão de situação: teste (dias e barra dos 7 dias), pago (plano e validade), vencido (mensagem e escolher plano)
  let hero;
  if (a.state === 'internal') hero = `<div class="sub-hero ok"><span class="sub-ico">${ic('shield')}</span><div class="sub-txt"><span class="sub-k">Plano interno</span><b>Sem cobrança</b><span>Este espaço usa o console sem assinatura.</span></div></div>`;
  else if (a.state === 'trial') {
    const total = 7, used = Math.min(total, Math.max(0, total - a.days_left));
    hero = `<div class="sub-hero trial"><div class="sub-txt"><span class="sub-k">Teste grátis · plano Pro</span><b class="sub-big"><span class="mono">${a.days_left}</span> ${a.days_left === 1 ? 'dia restante' : 'dias restantes'}</b><span>Termina em ${until}. Suas contas, catálogos e lotes continuam guardados quando você assinar.</span>
      <div class="sub-prog" role="progressbar" aria-label="Dias de teste usados" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${used}"><i style="width:${Math.max(4, (used / total) * 100)}%"></i></div><span class="sub-scale mono"><span>dia ${Math.min(total, used + 1)} de ${total}</span><span>${until}</span></span></div>
      <div class="sub-act">${goPlans('Escolher plano')}</div></div>`;
  } else if (a.state === 'paid') hero = `<div class="sub-hero ok"><span class="sub-ico">${ic('check')}</span><div class="sub-txt"><span class="sub-k">Assinatura ativa</span><b>Plano ${esc(cur.name)}</b><span>Pago até ${until} · faltam ${dias(a.days_left)}. Cada pagamento soma dias, sem renovação automática.</span></div><div class="sub-act">${goPlans('Renovar', a.days_left <= 5)}</div></div>`;
  else if (a.state === 'blocked') hero = `<div class="sub-hero err"><span class="sub-ico">${ic('lock')}</span><div class="sub-txt"><span class="sub-k">Acesso</span><b>Acesso bloqueado</b><span>Fale com o suporte${b.contact ? ` em <a href="mailto:${esc(b.contact)}">${esc(b.contact)}</a>` : ''} para liberar este espaço.</span></div></div>`;
  else hero = `<div class="sub-hero err"><span class="sub-ico">${ic('clock')}</span><div class="sub-txt"><span class="sub-k">${a.reason === 'teste grátis terminou' ? 'Teste grátis' : 'Assinatura'}</span><b>${a.reason === 'teste grátis terminou' ? 'Seu teste grátis terminou' : 'Assinatura vencida'}</b><span>Escolha um plano para voltar a usar o console. Seus dados continuam guardados: contas, catálogos, modelos e lotes.</span></div><div class="sub-act">${goPlans('Escolher plano')}</div></div>`;
  const meter = (k, l) => { const lim = cur[k], used = b.usage[k] || 0; const inf = lim >= 1e6; const pct = inf ? 2 : Math.min(100, (used / Math.max(1, lim)) * 100);
    return `<div class="use"><div class="use-h"><span>${l}</span><b class="mono">${num(used)}${inf ? ' <small>sem limite</small>' : ` <small>/ ${num(lim)}</small>`}</b></div><div class="meter ${pct >= 90 ? 'hot' : ''}" role="progressbar" aria-label="${l}" aria-valuemin="0" aria-valuemax="${inf ? used : lim}" aria-valuenow="${used}"><i style="width:${pct}%"></i></div></div>`; };
  const card = (p) => {
    const price = period === 'year' ? p.price_year : p.price;
    const url = period === 'year' ? p.checkout_url_year : p.checkout_url;
    const isCur = a.state === 'paid' && b.workspace.plan === p.id;
    return `<div class="plan ${p.highlight ? 'hl' : ''} ${isCur ? 'cur' : ''}">
      <div class="plan-h"><h3>${esc(p.name)}</h3>${isCur ? '<span class="tag ok">Seu plano</span>' : p.highlight ? '<span class="ribbon">Mais escolhido</span>' : ''}</div><p class="muted small">${esc(p.pitch || '')}</p>
      <div class="price"><small>R$</small><b>${num(period === 'year' ? price / 12 : price, period === 'year' ? 2 : 0)}</b><span>/mês</span></div>
      <div class="small muted price-note">${period === 'year' ? `R$ ${num(price, 2)} por ano (2 meses grátis)` : 'cobrança mensal'}</div>
      <ul>${FEATURES(p).map((f) => (Array.isArray(f) ? `<li class="${f[0] ? '' : 'off'}">${ic(f[0] ? 'check' : 'x')}${f[1]}</li>` : `<li>${ic('check')}${f}</li>`)).join('')}</ul>
      ${b.pix ? `<button class="btn ${p.highlight || isCur ? 'primary' : ''}" data-buy="${esc(p.id)}">${isCur ? 'Renovar' : `Assinar ${esc(p.name)}`} · Pix</button>`
        : isCur ? `<a class="btn" ${url ? `href="${esc(url)}" target="_blank" rel="noopener"` : 'aria-disabled="true"'}>${ic('refresh')}Renovar</a>`
        : url ? `<a class="btn ${p.highlight ? 'primary' : ''}" href="${esc(url)}" target="_blank" rel="noopener">Assinar ${esc(p.name)}${ic('external')}</a>`
        : `<button class="btn" disabled>Em breve</button>`}</div>`;
  };
  const pending = (b.charges || []).filter((c) => c.status === 'pending');
  const ST = { approved: ['ok', 'aprovado'], refunded: ['err', 'reembolsado'], pending: ['warn', 'pendente'], canceled: ['', 'cancelado'] };
  view().innerHTML = `<div class="head"><div class="eyebrow">${ic('wallet')}Conta</div><h1>Assinatura</h1><span class="sub">${esc(b.workspace.name)}</span></div>
  ${hero}
  ${a.state === 'internal' ? '' : `
  ${pending.map((c) => `<div class="pix-pending"><span class="pp-dot" aria-hidden="true"></span><div><b>Pix em aberto · ${money(c.amount)}</b><span>Plano ${esc(b.plans.find((p) => p.id === c.plan)?.name || c.plan)} (${c.period === 'year' ? 'anual' : 'mensal'}). Pague para liberar o acesso.</span></div><button class="btn sm primary" data-open="${c.id}">Ver Pix</button></div>`).join('')}
  <div class="card use-card"><div class="chart-head"><h2>Uso do plano ${esc(cur.name)}</h2></div><div class="uses">${meter('accounts', 'Contas de anúncio ativas')}${meter('catalogs', 'Catálogos')}${meter('products', 'Produtos')}</div></div>
  <div class="plans-head" id="planos"><div><h2>Planos</h2><span class="small muted">${b.pix ? 'Pague com Pix aqui mesmo. O acesso libera em segundos.' : 'Escolha o plano que cabe na sua operação.'}</span></div><div class="seg" role="group" aria-label="Período de cobrança"><button class="btn sm ${period === 'month' ? 'primary' : ''}" data-p="month" aria-pressed="${period === 'month'}">Mensal</button><button class="btn sm ${period === 'year' ? 'primary' : ''}" data-p="year" aria-pressed="${period === 'year'}">Anual <span class="seg-off">2 meses grátis</span></button></div></div>
  <div class="plans">${b.plans.map(card).join('')}</div>
  ${!b.pix && !b.plans.some((p) => p.checkout_url || p.checkout_url_year) ? `<div class="banner info"><span><b>A assinatura pelo console abre em breve.</b> ${a.ok ? 'Seu acesso continua normal até lá.' : 'Para liberar seu acesso agora,'} ${b.contact ? `fale com a gente em <a href="mailto:${esc(b.contact)}?subject=${encodeURIComponent('Assinatura Kardume: ' + b.workspace.name)}">${esc(b.contact)}</a>.` : 'fale com o suporte que te passou o acesso.'}</span></div>` : ''}
  ${b.pix || b.plans.some((p) => p.checkout_url || p.checkout_url_year) ? `<p class="pay-note">${ic('shield')}<span>${b.pix ? `Pagamento por <b>Pix</b> aqui mesmo, processado pela <b>HubPay</b>. O acesso é liberado sozinho em segundos depois do pagamento. Cada pagamento soma ${period === 'year' ? '365' : '30'} dias, sem renovação automática.`
    : `O pagamento é feito pela <b>HubPay</b>. Use no checkout o mesmo e-mail da sua conta: <b>${esc(b.email || '')}</b>. O acesso é liberado sozinho assim que o pagamento é aprovado. Cada pagamento soma ${period === 'year' ? '365' : '30'} dias.`}</span></p>` : ''}
  <div class="card"><h2>Pagamentos</h2>${b.history.length ? `<table class="pay-hist"><thead><tr><th>Data</th><th>Plano</th><th>Situação</th><th class="n">Valor</th></tr></thead><tbody>${b.history.map((h) => `<tr><td class="mono">${when(h.received_at)}</td><td>${esc(h.plan || '—')}${h.days ? ` <span class="muted">· ${h.days} dias</span>` : ''}</td><td><span class="tag ${(ST[h.status] || [''])[0]}">${esc((ST[h.status] || [0, h.status])[1])}</span></td><td class="n mono">${h.amount ? money(h.amount) : '—'}</td></tr>`).join('')}</tbody></table>` : `<div class="empty pay-empty">${ic('coins', 'lg')}<span>Nenhum pagamento ainda. Quando você assinar, o recibo aparece aqui.</span></div>`}</div>`}`;
  $$('[data-goplans]').forEach((x) => (x.onclick = () => { const t = $('#planos'); if (t) t.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' }); }));
  $$('[data-p]').forEach((x) => (x.onclick = () => { ROUTES.assinatura.period = x.dataset.p; route(); }));
  $$('[data-buy]').forEach((x) => (x.onclick = () => run(x, async () => pixDrawer(await api('POST', '/api/billing/charge', { plan: x.dataset.buy, period }), b.plans))));
  $$('[data-open]').forEach((x) => (x.onclick = () => run(x, async () => pixDrawer(await api('GET', `/api/billing/charge/${x.dataset.open}`), b.plans))));
};
// Pix do plano: QR, copia e cola e a confirmação sozinha
function pixDrawer(c, plans) {
  const plan = plans.find((p) => p.id === c.plan);
  let timer = null, done = false;
  const img = c.qr_base64 ? (c.qr_base64.startsWith('data:') ? c.qr_base64 : `data:image/png;base64,${c.qr_base64}`) : '';
  const stHtml = (cls, title, sub) => `<span class="ps-ico" aria-hidden="true">${cls === 'ok' ? '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>' : cls === 'err' ? ic('x') : '<i></i>'}</span><div><b>${title}</b><span>${sub}</span></div>`;
  drawer(`Pagar com Pix · ${esc(plan?.name || c.plan)}`, `<div class="pix">
      <div class="pix-amount"><span class="small muted">${c.period === 'year' ? 'Plano anual · 365 dias' : 'Plano mensal · 30 dias'}</span><b class="mono">${money(c.amount)}</b></div>
      ${img ? `<div class="pix-qr-tile"><img class="pix-qr" src="${img}" alt="QR Code do Pix" width="200" height="200"></div>` : ''}
      <ol class="pix-steps"><li>Abra o app do seu banco e escolha <b>Pix › Ler QR Code</b> ou <b>Pix copia e cola</b>.</li><li>Confira o valor e pague.</li><li>Esta tela confirma sozinha e libera o acesso.</li></ol>
      <div class="pix-cc"><span class="small muted">Pix copia e cola</span><div class="pix-code mono">${esc(c.qr_code || '')}</div></div>
      <button class="btn primary pix-copy" id="pixcopy">${ic('copy')}Copiar código Pix</button>
      <div class="pix-status wait" id="pixst" role="status" aria-live="polite">${stHtml('wait', 'Aguardando pagamento', c.expires_at ? `vale até ${new Date(c.expires_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} · confirmação automática` : 'confirmação automática')}</div>
    </div>`, '', (dr) => {
    $('#pixcopy', dr).onclick = () => copy(c.qr_code || '');
    const st = $('#pixst', dr);
    const tick = async () => {
      if (done || !dr.isConnected) return clearInterval(timer);
      try {
        const r = await api('GET', `/api/billing/charge/${c.id}`);
        if (r.status === 'paid') {
          done = true; clearInterval(timer);
          st.className = 'pix-status ok'; st.innerHTML = stHtml('ok', 'Pagamento confirmado', `plano ${esc(plan?.name || c.plan)} liberado${r.access?.until ? ` até ${new Date(r.access.until).toLocaleDateString('pt-BR')}` : ''}`);
          toast('Pagamento confirmado. Obrigado!', 6000);
          ME = await api('GET', '/api/me'); if (typeof paintPlan === 'function') paintPlan();
          setTimeout(() => { if (dr.close) dr.close(); route(); }, 2500);
        } else if (r.status === 'expired') {
          done = true; clearInterval(timer);
          st.className = 'pix-status err'; st.innerHTML = stHtml('err', 'Este Pix venceu', 'feche e gere outro');
        }
      } catch { /* tenta de novo */ }
    };
    timer = setInterval(tick, 4000);
  });
}
