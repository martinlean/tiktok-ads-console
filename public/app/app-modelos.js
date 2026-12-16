// Kardume: tela "modelos". Carregado depois de app.js (núcleo) e antes de app-boot.js; tudo no mesmo escopo global.
ROUTES.modelos = async (arg) => {
  const list = await api('GET', '/api/templates');
  if (arg) return editTemplate(arg === 'novo' ? null : list.find((t) => String(t.id) === arg));
  view().innerHTML = `<div class="head"><div class="eyebrow">${ic('modelos')}Anúncios</div><h1>Modelos</h1><span class="sub">configuração salva de campanha + conjunto + anúncio</span>
    <div class="push"><a class="btn primary" href="#modelos/novo">${ic('plus')}Novo modelo</a></div></div>
  <div class="card">${list.length ? `<table><thead><tr><th>Nome</th><th>Tipo</th><th class="n">Orçamento</th><th>Link</th><th>Atualizado</th><th></th></tr></thead><tbody>
  ${list.map((t) => `<tr><td><b>${esc(t.name)}</b></td><td><span class="tag info">${esc(STATUS.kinds[t.kind]?.label || t.kind)}</span></td>
    <td class="n">${money(t.config.budget?.amount)} <span class="muted small">/dia por ${t.config.budget?.level === 'campaign' ? 'campanha' : 'conjunto'}</span></td>
    <td class="small">${esc((t.config.ad?.landing_page_url || '').slice(0, 50))}</td><td>${when(t.updated_at)}</td>
    <td class="n"><a class="btn sm" href="#modelos/${t.id}">Editar</a> <a class="btn sm" href="#massa?modelo=${t.id}">${ic('massa')}Usar</a> <button class="btn sm danger" data-del="${t.id}">Excluir</button></td></tr>`).join('')}
  </tbody></table>` : emptyState('modelos', 'Nenhum modelo ainda', 'Um modelo guarda tipo de campanha, orçamento, público, textos e link. Depois é só escolher em "Subir em massa".', '<a class="btn primary" href="#modelos/novo">' + ic('plus') + 'Criar o primeiro modelo</a>')}</div>`;
  $$('[data-del]').forEach((b) => (b.onclick = () => confirm('Excluir o modelo?') && run(b, async () => { await api('DELETE', `/api/templates/${b.dataset.del}`); route(); })));
};

async function editTemplate(t) {
  const cats = await api('GET', '/api/catalogs');
  const c = t?.config || {};
  const kind = t?.kind || 'web';
  const sel = (v, x) => (v === x ? 'selected' : '');
  view().innerHTML = `<div class="head"><h1>${t ? 'Editar modelo' : 'Novo modelo'}</h1><div class="push"><a class="btn" href="#modelos">${ic('back')}Voltar</a><button class="btn primary" id="save">${ic('check')}Salvar modelo</button></div></div>
  <div class="card"><h2>Geral</h2><div class="form">
    <label>Nome do modelo<input id="name" value="${esc(t?.name || '')}" placeholder="Ex.: Produto X — conversão BR"></label>
    <label>Tipo<select id="kind">${Object.entries(STATUS.kinds).map(([k, v]) => `<option value="${k}" ${sel(kind, k)}>${esc(v.label)}</option>`).join('')}</select><span class="muted small">Tudo sai pelo Smart+ do TikTok. Controle manual: orçamento, público, posicionamento e lance exatamente como abaixo, 1 vídeo por anúncio e sem criativos automáticos. Automático: o TikTok amplia público e combina vídeos e textos.</span></label>
    <label>Produto (entra no nome como {produto})<input id="product" value="${esc(c.product || '')}" placeholder="produtoX"></label>
  </div>
  <h3>Nomes</h3><div class="form">
    <label>Campanha<input id="nc" class="mono" value="${esc(c.naming?.campaign || '{produto}_{data}_L{lote}_{conta}_{n}')}"></label>
    <label>Conjunto<input id="ng" class="mono" value="${esc(c.naming?.adgroup || '{campanha}_cj{g}')}"></label>
    <label>Anúncio<input id="na" class="mono" value="${esc(c.naming?.ad || '{conjunto}_ad{a}')}"></label>
    <p class="muted small full">Variáveis: {produto} {data} (ddmm) {lote} {conta} {conta_id} {n} (número no lote) {c} (número na conta) {campanha} {g} {conjunto} {a} {video}. Os nomes precisam ser únicos: é por eles que o sistema evita criar em dobro.</p>
  </div></div>
  <div class="card"><h2>Orçamento e entrega</h2><div class="form">
    <label>Orçamento em<select id="blevel"><option value="adgroup" ${sel(c.budget?.level, 'adgroup')}>Conjunto (ABO)</option><option value="campaign" ${sel(c.budget?.level, 'campaign')}>Campanha (CBO)</option></select></label>
    <label>Valor diário (moeda da conta)<input id="bamount" type="number" step="0.01" value="${esc(c.budget?.amount ?? 50)}"></label>
    <label>Evento de otimização<select id="event">${EVENTS.map(([k, l]) => `<option value="${k}" ${sel(c.optimization_event || 'SHOPPING', k)}>${l}</option>`).join('')}</select></label>
    <label>Lance<select id="bid"><option value="BID_TYPE_NO_BID" ${sel(c.bid?.type, 'BID_TYPE_NO_BID')}>Menor custo (sem lance)</option><option value="BID_TYPE_CUSTOM" ${sel(c.bid?.type, 'BID_TYPE_CUSTOM')}>Custo-alvo</option></select></label>
    <label>Custo-alvo (se escolhido)<input id="bidamt" type="number" step="0.01" value="${esc(c.bid?.amount ?? '')}"></label>
    <label>Início<input id="start" type="datetime-local" value="${esc(c.schedule?.start || '')}"><span class="muted small">vazio = 10 min depois de criar (tudo nasce pausado)</span></label>
    <label>Pixel<select id="pxmode"><option value="first" ${sel(c.pixel?.mode, 'first')}>Primeiro pixel da conta</option><option value="name" ${sel(c.pixel?.mode, 'name')}>Pelo nome</option></select></label>
    <label>Nome do pixel (se "pelo nome")<input id="pxname" value="${esc(c.pixel?.name || '')}"></label>
  </div></div>
  <div class="card"><h2>Público e posicionamento</h2><div class="form">
    <label>Localização (IDs do TikTok)<input id="loc" class="mono" value="${esc((c.targeting?.location_ids || ['3469034']).join(', '))}"><span class="muted small">3469034 = Brasil</span></label>
    <label>Gênero<select id="gender"><option value="GENDER_UNLIMITED">Todos</option><option value="GENDER_FEMALE" ${sel(c.targeting?.gender, 'GENDER_FEMALE')}>Feminino</option><option value="GENDER_MALE" ${sel(c.targeting?.gender, 'GENDER_MALE')}>Masculino</option></select></label>
    <label>Posicionamento<select id="place"><option value="auto">Automático</option><option value="tiktok" ${Array.isArray(c.placements) && c.placements.length ? 'selected' : ''}>Só TikTok</option></select></label>
    <div class="full"><span class="muted small">Idade (nenhuma marcada = todas)</span><div class="pick" style="margin-top:6px">${AGES.map(([k, l]) => `<label><input type="checkbox" data-age="${k}" ${(c.targeting?.age_groups || []).includes(k) ? 'checked' : ''}>${l}</label>`).join('')}</div></div>
  </div></div>
  <div class="card"><h2>Anúncio</h2><div class="form">
    <label>Nome que aparece no anúncio (identidade)<input id="idname" value="${esc(c.identity?.display_name || '')}" placeholder="Ex.: Loja X"><span class="muted small">usa a identidade com esse nome; se não existir, cria</span></label>
    <label>Chamada (CTA)<select id="cta">${CTAS.map((k) => `<option ${sel(c.ad?.call_to_action || 'SHOP_NOW', k)}>${k}</option>`).join('')}</select></label>
    <label class="full">Link de destino<input id="url" type="url" value="${esc(c.ad?.landing_page_url || '')}" placeholder="https://seusite.com/oferta"></label>
    <label class="inline full"><input type="checkbox" id="utm" ${c.ad?.utm === false ? '' : 'checked'}>Adicionar as UTMs com os IDs do TikTok (necessário para ligar cada venda ao anúncio)</label>
    <p class="muted small mono full">${esc(STATUS.defaultUtm)}</p>
    <label class="full">Textos do anúncio (um por linha; o sistema alterna entre eles)<textarea id="texts" style="font-family:inherit;font-size:13px">${esc((c.ad?.texts || []).join('\n'))}</textarea></label>
  </div></div>
  <div class="card" id="catCard"><h2>Catálogo</h2><div class="form">
    <label>Catálogo<select id="catalog"><option value="">—</option>${cats.catalogs.filter((k) => k.bc_id).map((k) => `<option value="${k.catalog_id}" data-bc="${k.bc_id}" ${sel(c.catalog?.catalog_id, k.catalog_id)}>${esc(k.name)} (${k.products} produtos)</option>`).join('')}</select></label>
    <label>Conjunto de produtos<select id="pset"><option value="">Todos os produtos</option>${cats.sets.map((s) => `<option value="${s.product_set_id}" data-cat="${s.catalog_id}" ${sel(c.catalog?.product_set_id, s.product_set_id)}>${esc(s.name)}</option>`).join('')}</select></label>
    <p class="muted small full">Aparecem aqui os catálogos ligados ao TikTok (com ID do TikTok). Crie e ligue em <a href="#catalogos">Catálogos</a>.</p></div></div>
  <div class="card"><details><summary>Avançado: campos extras enviados ao TikTok (JSON)</summary>
    <p class="muted small">Mesclados por cima do que o sistema monta, por nível: campaign, adgroup, ad, creative. Use para ajustar um campo sem mudar o código.</p>
    <textarea id="extra">${esc(JSON.stringify(c.extra || {}, null, 2))}</textarea></details></div>`;
  const syncKind = () => { $('#catCard').hidden = !STATUS.kinds[$('#kind').value]?.catalog; };
  $('#kind').onchange = syncKind; syncKind();
  $('#save').onclick = (e) => run(e.target, async () => {
    let extra = {};
    try { extra = JSON.parse($('#extra').value || '{}'); } catch { throw new Error('JSON do avançado inválido'); }
    const catOpt = $('#catalog').selectedOptions[0];
    const config = {
      product: $('#product').value.trim(),
      naming: { campaign: $('#nc').value.trim(), adgroup: $('#ng').value.trim(), ad: $('#na').value.trim() },
      budget: { level: $('#blevel').value, mode: 'BUDGET_MODE_DAY', amount: Number($('#bamount').value) },
      optimization_event: $('#event').value,
      bid: { type: $('#bid').value, amount: $('#bidamt').value ? Number($('#bidamt').value) : undefined },
      schedule: { start: $('#start').value || '' },
      pixel: { mode: $('#pxmode').value, name: $('#pxname').value.trim() },
      targeting: { location_ids: $('#loc').value.split(/[,\s]+/).filter(Boolean), gender: $('#gender').value, age_groups: $$('[data-age]').filter((x) => x.checked).map((x) => x.dataset.age) },
      placements: $('#place').value === 'tiktok' ? ['PLACEMENT_TIKTOK'] : 'auto',
      identity: { display_name: $('#idname').value.trim() },
      ad: { call_to_action: $('#cta').value, landing_page_url: $('#url').value.trim(), utm: $('#utm').checked, texts: $('#texts').value.split('\n').map((s) => s.trim()).filter(Boolean) },
      catalog: { catalog_id: $('#catalog').value, bc_id: catOpt?.dataset.bc || '', product_set_id: $('#pset').value },
      extra,
    };
    if (!config.ad.landing_page_url) throw new Error('informe o link de destino');
    if (!config.ad.texts.length) throw new Error('escreva ao menos um texto de anúncio');
    if (STATUS.kinds[$('#kind').value]?.catalog && !config.catalog.catalog_id) throw new Error('escolha o catálogo');
    const body = { name: $('#name').value.trim(), kind: $('#kind').value, config };
    if (t) await api('PUT', `/api/templates/${t.id}`, body); else await api('POST', '/api/templates', body);
    toast('Modelo salvo'); location.hash = '#modelos';
  });
}

/* ======================= Subir em massa ======================= */
