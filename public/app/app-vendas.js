// Kardume: tela "vendas". Carregado depois de app.js (núcleo) e antes de app-boot.js; tudo no mesmo escopo global.
ROUTES.vendas = async () => {
  const st = ROUTES.vendas.st ||= { filter: '' };
  const [gws, sales] = await Promise.all([api('GET', '/api/gateways'), api('GET', `/api/sales?filter=${st.filter}`)]);
  view().innerHTML = `<div class="head"><div class="eyebrow">${ic('vendas')}Visão geral</div><h1>Vendas</h1><span class="sub">cada venda ligada ao anúncio pelas UTMs</span></div>
  <div class="card"><h2>Webhooks dos gateways</h2><p class="muted small">Cadastre o link no gateway (venda aprovada, reembolso e chargeback). O segredo no link impede vendas falsas.</p>
    ${gws.length ? `<table><tbody>${gws.map((g) => `<tr><td><b>${esc(g.name)}</b><div class="small muted">${g.cents ? 'valor em centavos' : 'valor em reais'} · ${esc(g.currency)}</div></td><td class="mono small copy" data-copy="${esc(g.url)}" title="clique para copiar">${esc(g.url)}</td><td class="n"><button class="btn sm" data-copy="${esc(g.url)}">Copiar</button> <button class="btn sm danger" data-del="${esc(g.key)}">Remover</button></td></tr>`).join('')}</tbody></table>` : ''}
    <div class="form" style="margin-top:10px"><label>Gateway<input id="gname" placeholder="hubpay, perfectpay…"></label><label>Moeda<input id="gcur" value="BRL"></label><label class="inline"><input type="checkbox" id="gcents">Valor chega em centavos</label><label>&nbsp;<button class="btn primary" id="gadd">Gerar link</button></label></div></div>
  <div class="card"><div class="row" style="margin-bottom:8px"><h2 style="margin:0">Vendas recebidas</h2><div class="push">${[['', 'Todas'], ['unattributed', 'Sem atribuição'], ['refunded', 'Estornos']].map(([k, l]) => `<button class="btn sm ${st.filter === k ? 'primary' : ''}" data-f="${k}">${l}</button>`).join('')}</div></div>
  ${sales.length ? `<table><thead><tr><th>Quando</th><th>Venda</th><th class="n">Valor</th><th>Situação</th><th>Campanha / conjunto / anúncio</th><th>TikTok</th></tr></thead><tbody>
  ${sales.map((s) => `<tr><td>${when(s.sold_at)}</td><td class="mono small">${esc(s.id)}</td><td class="n">${money(s.amount, s.currency)}</td>
    <td>${{ approved: '<span class="tag ok">aprovada</span>', refunded: '<span class="tag err">estornada</span>', canceled: '<span class="tag">cancelada</span>', pending: '<span class="tag warn">pendente</span>' }[s.status]}</td>
    <td class="mono small">${s.adgroup_id ? `${esc(s.campaign_id || '—')}<br>${esc(s.adgroup_id)}<br>${esc(s.ad_id || '—')}` : '<span class="warn-t">sem atribuição</span>'}</td><td>${s.event_sent ? '<span class="tag ok">enviada</span>' : ''}</td></tr>`).join('')}
  </tbody></table>` : emptyState('vendas', 'Nenhuma venda ainda', 'As vendas chegam pelo webhook do gateway de pagamento e são ligadas ao anúncio pelas UTMs.')}</div>`;
  $$('[data-copy]').forEach((el) => (el.onclick = () => copy(el.dataset.copy)));
  $$('[data-f]').forEach((b) => (b.onclick = () => { st.filter = b.dataset.f; route(); }));
  $$('[data-del]').forEach((b) => (b.onclick = () => confirm('Remover o webhook? O link para de funcionar.') && run(b, async () => { await api('DELETE', `/api/gateways/${b.dataset.del}`); route(); })));
  $('#gadd').onclick = (e) => run(e.target, async () => { await api('POST', '/api/gateways', { name: $('#gname').value.trim(), currency: $('#gcur').value.trim(), cents: $('#gcents').checked }); route(); });
};

/* ======================= Regras ======================= */
