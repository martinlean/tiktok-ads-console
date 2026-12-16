// Kardume: tela "catalogos". Carregado depois de app.js (núcleo) e antes de app-boot.js; tudo no mesmo escopo global.
ROUTES.catalogos = async (arg) => {
  const st = ROUTES.catalogos.st ||= { open: null, filter: '', review: '', q: '', page: 0, tab: 'produtos', grid: true };
  if (arg && arg !== 'novo') {
    const id = decodeURIComponent(arg);
    if (st.open !== id) Object.assign(st, { open: id, filter: '', review: '', q: '', page: 0, tab: 'produtos' });
    return catalogPage(id);
  }
  st.open = null;
  const [conns, d] = await Promise.all([api('GET', '/api/connections'), api('GET', '/api/catalogs')]);
  const bcName = Object.fromEntries(conns.bcs.map((b) => [b.bc_id, b.name]));
  const total = d.catalogs.reduce((a, c) => a + c.products, 0);
  view().innerHTML = `<div class="head"><div class="eyebrow">${ic('catalogos')}Catálogo</div><h1>Catálogos</h1>
    <span class="sub">${d.catalogs.length} catálogo(s) · ${num(total)} produto(s). Monte aqui e suba no TikTok por link de feed, planilha ou API.</span>
    <div class="push"><a class="btn" href="/api/catalogs/template.csv">${ic('download')}Planilha modelo</a>
    ${conns.bcs.length && STATUS.tiktok ? `<button class="btn" id="sync">${ic('refresh')}Ler catálogos do BC</button>` : ''}
    <button class="btn primary" id="newCat">${ic('plus')}Novo catálogo</button></div></div>
  ${d.catalogs.length ? `<div class="catgrid">${d.catalogs.map((c) => {
    const rs = c.review_summary;
    const pct = c.products ? Math.round((c.valid / c.products) * 100) : 0;
    return `<a class="catcard" href="#catalogos/${encodeURIComponent(c.catalog_id)}">
      ${thumbStack(c.thumbs || [])}
      <div class="cc-body"><div class="cc-top">${c.source === 'local' ? '<span class="tag">só no console</span>' : '<span class="tag info">TikTok</span>'}
        ${rs?.approved ? `<span class="tag ok">${rs.approved} aprovado(s)</span>` : ''}${rs?.processing ? `<span class="tag warn">${rs.processing} em análise</span>` : ''}${rs?.rejected ? `<span class="tag err">${rs.rejected} reprovado(s)</span>` : ''}</div>
        <b class="cc-name">${esc(c.name)}</b>
        <span class="small faint">${c.source === 'local' ? 'planilha e link de feed' : esc(bcName[c.bc_id] || c.bc_id || '')} · ${esc(c.currency || 'BRL')}</span>
        <div class="meter" title="${c.valid} válidos de ${c.products}"><i style="width:${pct}%"></i></div>
        <div class="cc-foot"><span><b>${num(c.products)}</b> produtos</span><span class="ok-t">${num(c.valid)} válidos</span>${c.invalid ? `<span class="err-t">${num(c.invalid)} com erro</span>` : ''}
          <span class="cc-go">${ic('chevron')}</span></div></div></a>`;
  }).join('')}
    <button class="catcard new" id="newCat2"><span class="plus">${ic('plus', 'xl')}</span><b>Novo catálogo</b><span class="small faint">só no console ou direto no BC</span></button></div>`
    : `<div class="card">${emptyState('catalogos', 'Nenhum catálogo ainda', 'Crie o primeiro e importe a planilha ou o link de produtos da loja.', `<button class="btn primary" id="newCat3">${ic('plus')}Novo catálogo</button>`)}</div>`}`;
  const open = () => modal('Novo catálogo', `<div class="form" style="grid-template-columns:1fr 1fr">
      <label class="full">Nome<input id="cname" placeholder="Ex.: Loja X — Brasil" autofocus></label>
      <label>Moeda<input id="ccur" value="BRL"></label><label>País<input id="creg" value="BR"></label>
      <label class="full">Onde fica<select id="cwhere"><option value="">Só no console (planilha e link de feed)</option>${conns.bcs.map((b) => `<option value="${b.bc_id}" ${STATUS.tiktok ? '' : 'disabled'}>No BC ${esc(b.name)} (pela API)</option>`).join('')}</select>
        <span class="small muted">Dá para ligar ao TikTok depois, pela aba "Publicar".</span></label></div>`,
    `<button class="btn primary" id="create">${ic('plus')}Criar catálogo</button>`, (m) => {
      $('#create', m).onclick = (e) => run(e.target, async () => {
        const r = await api('POST', '/api/catalogs', { name: $('#cname', m).value.trim(), currency: $('#ccur', m).value.trim(), region: $('#creg', m).value.trim(), bc_id: $('#cwhere', m).value || undefined });
        m.close(); toast('Catálogo criado'); st.tab = 'importar'; location.hash = `#catalogos/${encodeURIComponent(r.catalog_id)}`;
      });
    });
  ['#newCat', '#newCat2', '#newCat3'].forEach((s) => $(s) && ($(s).onclick = open));
  $('#sync') && ($('#sync').onclick = (e) => run(e.target, async () => { for (const b of conns.bcs) await api('GET', `/api/catalogs?bc_id=${b.bc_id}&sync=1`); toast('Catálogos lidos do TikTok'); route(); }));
  if (location.hash.includes('novo')) open();
};

async function catalogPage(id) {
  const st = ROUTES.catalogos.st;
  const enc = encodeURIComponent(id);
  const PAGE = 100;
  const [conns, cat, fields, list] = await Promise.all([
    api('GET', '/api/connections'), api('GET', `/api/catalogs/${enc}`), FIELDS_CACHE.v ||= api('GET', '/api/catalogs/fields'),
    api('GET', `/api/catalogs/${enc}/products?limit=${PAGE}&offset=${st.page * PAGE}${st.filter ? `&status=${st.filter}` : ''}${st.review ? `&review=${st.review}` : ''}${st.q ? `&q=${encodeURIComponent(st.q)}` : ''}`),
  ]);
  if (view().dataset.route !== 'catalogos' || st.open !== id) return; // saiu da tela antes de carregar
  const bcName = Object.fromEntries(conns.bcs.map((b) => [b.bc_id, b.name]));
  const cur = cat.currency || 'BRL';
  const local = cat.source === 'local';
  const rs = cat.review_summary;
  const pages = Math.ceil(list.total / PAGE);
  const issues = (p) => [...(p.issues?.errors || []).map((x) => `✗ ${x}`), ...(p.issues?.warnings || []).map((x) => `! ${x}`)].join('\n');
  const RV = { approved: ['ok', 'aprovado'], rejected: ['err', 'reprovado'], processing: ['warn', 'em análise'], sent: ['warn', 'enviado, aguardando'], not_found: ['err', 'não está no TikTok'], not_sent: ['', 'não enviado'] };
  const why = (p) => { const i = p.review_info || {}; return [...(i.reasons || []).map((r) => `${r.reason || ''}${r.suggestion ? ` → ${r.suggestion}` : ''}`), ...(i.image_problem ? [i.image_problem] : []),
    ...(i.upload_issues || []).map((u) => `${u.kind} no envio${u.field ? ` (${u.field})` : ''}: ${u.issue || ''}${u.suggestion ? ` → ${u.suggestion}` : ''}`)]; };
  const rvTag = (p) => { const k = p.review_status || (p.sent_at ? 'sent' : 'not_sent'), [cls, label] = RV[k] || ['', k];
    return `<span class="tag ${cls}">${label}</span>${p.review_info?.eligible ? ' <span class="tag ok" title="aprovado, ativo e em estoque">pode anunciar</span>' : ''}`; };
  const okTag = (p) => (p.valid ? (p.issues?.warnings?.length ? `<span class="tag warn" title="${esc(issues(p))}">${p.issues.warnings.length} aviso(s)</span>` : '<span class="tag ok">válido</span>') : `<span class="tag err" title="${esc(issues(p))}">com erro</span>`);
  const price = (d) => (d.sale_price != null ? `<s>${money(d.price, cur)}</s> ${money(d.sale_price, cur)}` : d.price != null ? money(d.price, cur) : '—');
  const ago = (t) => { if (!t) return 'nunca'; const m = Math.round((Date.now() - new Date(t)) / 60000); return m < 1 ? 'agora' : m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.round(m / 60)} h` : new Date(t).toLocaleString('pt-BR'); };
  const TABS = [['produtos', 'Produtos', 'package'], ['importar', 'Importar', 'upload'], ['publicar', 'Publicar no TikTok', 'massa'], ['config', 'Configurações', 'ajustes']];
  const kpi = (icon, l, v, cls = '', h = '') => `<div class="kpi"><div class="l">${ic(icon)}${l}</div><div class="v ${cls}">${v}</div>${h ? `<div class="h">${h}</div>` : ''}</div>`;

  /* ---- abas ---- */
  const productsTab = () => `
    ${!local ? `<div class="review-strip"><div class="rs-l">${ic('shield')}<div><b>Aprovação no TikTok</b><span class="small faint">conferido ${ago(cat.review_checked_at)}${rs?.processing || rs?.not_found ? ' · a análise leva de minutos a algumas horas' : ''}</span></div></div>
      <div class="row">${rs ? [['approved', 'ok', 'aprovados'], ['processing', 'warn', 'em análise'], ['rejected', 'err', 'reprovados'], ['not_found', 'err', 'fora do TikTok'], ['not_sent', '', 'não enviados']]
        .filter(([k]) => rs[k]).map(([k, c, l]) => `<button class="chip ${st.review === k ? 'on' : ''}" data-rv="${st.review === k ? '' : k}"><span class="tag ${c}">${rs[k]}</span>${l}</button>`).join('')
        + `<span class="chip static"><span class="tag ok">${rs.eligible || 0}</span>podem ir para anúncio</span>` : `<span class="small muted">${cat.sent ? 'Ainda não conferido.' : 'Envie pela aba "Publicar" para ver a aprovação.'}</span>`}
      ${STATUS.tiktok && cat.sent ? `<button class="btn sm" id="review2">${ic('refresh')}Atualizar</button>` : ''}</div></div>` : ''}
    <div class="toolbar"><div class="seg">${[['', 'Todos'], ['valid', 'Válidos'], ['invalid', 'Com erro'], ...(!local ? [['unsent', 'Não enviados']] : [])].map(([k, l]) => `<button class="btn sm ${st.filter === k ? 'primary' : ''}" data-f="${k}">${l}</button>`).join('')}</div>
      <div class="search">${ic('search')}<input id="pq" placeholder="Buscar SKU ou nome" value="${esc(st.q)}"></div>
      <div class="push"><div class="seg" title="modo de exibição"><button class="btn sm icon ${st.grid ? 'primary' : ''}" data-v="1" aria-label="grade">${ic('painel')}</button><button class="btn sm icon ${st.grid ? '' : 'primary'}" data-v="0" aria-label="lista">${ic('menu')}</button></div>
      <button class="btn sm primary" id="padd">${ic('plus')}Produto</button></div></div>
    ${list.items.length ? (st.grid ? `<div class="pgrid">${list.items.map((p) => { const d = p.data, w = why(p); return `<div class="pcard ${p.valid ? '' : 'bad'}" data-edit="${esc(p.sku_id)}" tabindex="0">
        <label class="pc-check" data-stop><input type="checkbox" data-sku="${esc(p.sku_id)}"></label>
        <div class="pc-img">${d.image_link ? `<img src="${esc(d.image_link)}" alt="" loading="lazy" data-err="noimg">` : '<span class="pc-noimg">sem imagem</span>'}</div>
        <div class="pc-body"><span class="pc-title">${esc(d.title || '(sem título)')}</span><span class="pc-price">${price(d)}</span>
          <span class="small faint mono">${esc(p.sku_id)}</span>
          <div class="pc-tags">${okTag(p)}${local ? '' : rvTag(p)}</div>
          ${w.length ? `<span class="small ${p.review_status === 'rejected' ? 'err-t' : 'muted'} pc-why" title="${esc(w.join('\n'))}">${esc(w[0])}</span>` : ''}</div></div>`; }).join('')}</div>`
      : `<table><thead><tr><th><input type="checkbox" id="pall"></th><th></th><th>SKU</th><th>Produto</th><th class="n">Preço</th><th>Estoque</th><th>Situação</th>${local ? '' : '<th>Aprovação TikTok</th>'}</tr></thead><tbody>
      ${list.items.map((p) => `<tr><td><input type="checkbox" data-sku="${esc(p.sku_id)}"></td>
        <td>${p.data.image_link ? `<img class="thumb" src="${esc(p.data.image_link)}" alt="" loading="lazy" data-err="hide">` : ''}</td>
        <td class="mono">${esc(p.sku_id)}</td><td><a href="#" data-edit="${esc(p.sku_id)}">${esc(p.data.title || '(sem título)')}</a>${p.data.brand ? `<div class="small muted">${esc(p.data.brand)}</div>` : ''}</td>
        <td class="n">${price(p.data)}</td><td class="small">${esc(p.data.availability || '')}</td><td>${okTag(p)}${p.valid ? '' : `<div class="small err-t">${esc(p.issues?.errors?.[0] || '')}</div>`}</td>
        ${local ? '' : `<td class="small">${rvTag(p)}${why(p).length ? `<div class="small muted" style="max-width:320px">${why(p).slice(0, 2).map(esc).join('<br>')}</div>` : ''}</td>`}</tr>`).join('')}</tbody></table>`)
      : emptyState('package', st.q || st.filter || st.review ? 'Nada com esse filtro' : 'Nenhum produto ainda', st.q || st.filter || st.review ? 'Mude o filtro ou a busca.' : 'Importe a planilha ou o link de produtos da loja.', st.q || st.filter || st.review ? '' : '<button class="btn primary" data-tab="importar">Importar produtos</button>')}
    <div class="row" style="margin-top:14px">${pages > 1 ? `<button class="btn sm" id="pprev" ${st.page ? '' : 'disabled'}>‹</button><span class="small muted">página ${st.page + 1} de ${pages}</span><button class="btn sm" id="pnext" ${st.page + 1 < pages ? '' : 'disabled'}>›</button>` : `<span class="small faint">${list.total} produto(s)</span>`}</div>
    <div class="bulk" id="bulk"><span id="bulkn"></span><button class="btn sm ghost" id="pnone">Desmarcar</button>
      ${!local ? `<input id="psname" placeholder="nome do conjunto"><button class="btn sm" id="pset">${ic('plus')}Criar conjunto</button>` : ''}<button class="btn sm danger" id="pdel">${ic('trash')}Remover</button></div>`;

  const importTab = () => `<div class="split"><div>
      <h2>Importar produtos</h2><p class="muted small">Atualiza pelo SKU: o que já existe é atualizado, o que é novo entra.</p>
      <label class="drop" id="drop">${ic('upload', 'xl')}<b>Solte o arquivo aqui ou clique para escolher</b><span class="small faint">CSV, TSV, XML do Google Shopping ou JSON</span><span class="small" id="fname"></span>
        <input type="file" id="pfile" accept=".csv,.tsv,.txt,.xml,.json,text/csv,text/xml" hidden></label>
      <div class="or"><span>ou</span></div>
      <div class="form" style="grid-template-columns:1fr"><label>Link (Google Planilhas aberto para leitura, CSV ou feed XML da loja)<input id="purl" type="url" placeholder="https://docs.google.com/spreadsheets/d/..."></label>
        <label>Modo<select id="pmode"><option value="upsert">Atualizar e acrescentar (pelo SKU)</option><option value="replace">Substituir o catálogo inteiro</option></select></label></div>
      <div class="row" style="margin-top:14px"><button class="btn primary" id="pimport">${ic('upload')}Importar</button><a class="btn ghost" href="/api/catalogs/template.csv">${ic('download')}Planilha modelo</a></div>
      <div id="report"></div></div>
    <div class="side-note"><h3>Colunas aceitas</h3><p class="small muted">As do TikTok (sku_id, title, description, price, sale_price, link, image_link, brand, availability, google_product_category…) ou em português (código, nome, descrição, preço, preço promocional, url, imagem, marca, disponibilidade, categoria_google…).</p>
      <h3>Preço</h3><p class="small muted">Pode vir como 199,90 · R$ 1.299,90 · 199.90 BRL.</p>
      <h3>Categoria do Google</h3><p class="small muted">Quem vier sem categoria herda a do catálogo (aba Configurações)${cat.google_category ? `: <b>${esc(cat.google_category)}</b>` : ', que ainda não foi definida'}.</p></div></div>`;

  const publishTab = () => `<div class="split"><div>
      <h2>Pela API do TikTok</h2>
      ${STATUS.tiktok ? `<p class="muted small">${local ? 'Liga este catálogo a um BC e envia os produtos válidos. Depois disso, "Enviar o que mudou" manda só o que foi alterado.' : `Ligado ao BC <b>${esc(bcName[cat.bc_id] || cat.bc_id)}</b>. ${cat.sent} de ${cat.valid} válido(s) já enviados.`}</p>
        <div class="form">${local ? `<label>Business Center<select id="pushbc">${conns.bcs.map((b) => `<option value="${b.bc_id}">${esc(b.name)}</option>`).join('')}</select></label>
          <label>Catálogo do TikTok<input id="pushcat" placeholder="vazio = criar um novo no BC"></label>` : ''}</div>
        <div class="row" style="margin-top:12px"><button class="btn primary" id="push" ${local && !conns.bcs.length ? 'disabled' : ''}>${ic('upload')}${local ? 'Ligar ao TikTok e enviar' : `Enviar o que mudou${cat.valid - cat.sent > 0 ? ` (${cat.valid - cat.sent})` : ''}`}</button>
          ${!local ? `<button class="btn" id="feedApi">${ic('link')}Cadastrar o link de feed no TikTok</button>` : ''}</div>`
      : '<p class="muted small">Disponível quando o app do TikTok estiver configurado. Até lá, use o link de feed ou a planilha.</p>'}
      <hr><h2>Pelo link de feed</h2><p class="muted small">O TikTok relê o link sozinho todo dia: o que você mudar aqui chega lá no dia seguinte. Só produtos válidos entram.</p>
      <div class="copybox"><span class="mono">${esc(cat.feed_url || '')}</span><button class="btn sm" data-copy="${esc(cat.feed_url || '')}">${ic('copy')}Copiar</button></div>
      <ol class="steps-v"><li>No TikTok Ads Manager abra <b>Ferramentas → Catálogos</b>.</li><li>Crie um catálogo de e-commerce em <b>${esc(cur)}</b> (ou abra o que já existe).</li>
        <li><b>Adicionar produtos → Feed de dados</b>: cole o link e escolha atualização <b>diária</b>.</li></ol>
      <hr><h2>Pela planilha</h2><p class="muted small">No Catalog Manager, <b>Adicionar produtos → Planilha</b> com este arquivo.</p>
      <a class="btn" href="/api/catalogs/${enc}/export.csv">${ic('download')}Baixar planilha TikTok</a></div>
    <div class="side-note"><h3>Resumo</h3><ul class="facts"><li><span>Válidos</span><b>${num(cat.valid)}</b></li><li><span>Com erro</span><b class="${cat.invalid ? 'err-t' : ''}">${num(cat.invalid)}</b></li>
      ${!local ? `<li><span>Enviados pela API</span><b>${num(cat.sent)}</b></li><li><span>Aprovados</span><b class="ok-t">${num(rs?.approved || 0)}</b></li>` : ''}<li><span>Moeda</span><b>${esc(cur)}</b></li></ul>
      ${(rs?.uploads || []).filter((u) => u.status || u.error).map((u) => `<p class="small muted">Último envio: ${u.error ? `<span class="err-t">${esc(u.error)}</span>` : `${esc(u.status || '')} · ${u.added ?? 0} novo(s), ${u.updated ?? 0} atualizado(s)${u.errors ? `, <span class="err-t">${u.errors} erro(s)</span>` : ''}${u.warnings ? `, ${u.warnings} aviso(s)` : ''}`}</p>`).join('')}</div></div>`;

  const configTab = () => `<div class="split"><div>
      <h2>Catálogo</h2><div class="form" style="grid-template-columns:2fr 1fr 1fr"><label>Nome<input id="ename" value="${esc(cat.name)}"></label><label>Moeda<input id="ecur" value="${esc(cur)}"></label><label>País<input id="ereg" value="${esc(cat.region || 'BR')}"></label></div>
      <h2 style="margin-top:26px">Categoria do Google</h2>
      <p class="muted small">O TikTok usa a categoria para entender o produto e entregar melhor o anúncio. Produtos sem categoria própria herdam esta (no envio pela API, no feed e na planilha).</p>
      <div class="form" style="grid-template-columns:1fr"><label>Categoria padrão<select id="egcat"><option value="">— sem categoria padrão —</option></select>
        <span class="small faint" id="egpath">${cat.google_category ? esc(cat.google_category) : ''}</span></label>
        <label>Ou outra (número ou caminho em inglês da lista do Google)<input id="egfree" placeholder="ex.: 5598 ou Apparel & Accessories > Clothing > Outerwear"></label></div>
      <div class="row" style="margin-top:14px"><button class="btn primary" id="esavecat">${ic('check')}Salvar</button></div></div>
    <div class="side-note danger-zone"><h3>Zona de cuidado</h3>
      <p class="small muted">Trocar o link do feed faz o link antigo parar de funcionar: troque também no TikTok.</p><button class="btn sm" id="rotate">${ic('refresh')}Trocar link do feed</button>
      <p class="small muted" style="margin-top:18px">Remover apaga o catálogo e os ${cat.products} produto(s) só do console. No TikTok nada muda.</p><button class="btn sm danger" id="delCat">${ic('trash')}Remover catálogo</button></div></div>`;

  const body = { produtos: productsTab, importar: importTab, publicar: publishTab, config: configTab }[st.tab] || productsTab;
  view().innerHTML = `<div class="head"><a class="eyebrow link" href="#catalogos">${ic('back')}Catálogos</a><h1>${esc(cat.name)}</h1>
      <span class="sub">${local ? '<span class="tag">só no console</span>' : `<span class="tag info">TikTok</span> ${esc(bcName[cat.bc_id] || cat.bc_id)}`} · <span class="mono">${esc(cat.catalog_id)}</span>${cat.google_category ? ` · <span title="categoria do Google padrão">${esc(cat.google_category.split(' > ').pop())}</span>` : ''}</span>
      <div class="push"><button class="btn" data-copy="${esc(cat.feed_url || '')}">${ic('link')}Copiar link do feed</button><a class="btn" href="/api/catalogs/${enc}/export.csv">${ic('download')}Planilha</a></div></div>
    <div class="kpis">${kpi('package', 'Produtos', num(cat.products))}${kpi('check', 'Válidos', num(cat.valid), cat.valid ? 'ok' : '', cat.products ? `${Math.round((cat.valid / cat.products) * 100)}% do catálogo` : '')}
      ${kpi('alert', 'Com erro', num(cat.invalid), cat.invalid ? 'err' : '', cat.invalid ? 'corrija ou remova' : 'nenhum')}
      ${local ? kpi('link', 'Feed', 'ativo', '', 'o TikTok relê todo dia') : kpi('shield', 'Aprovados no TikTok', num(rs?.approved || 0), rs?.approved ? 'ok' : '', rs ? `${num(rs.processing || 0)} em análise · ${num(rs.rejected || 0)} reprovado(s)` : 'ainda não conferido')}</div>
    <nav class="tabs" role="tablist">${TABS.map(([k, l, i]) => `<button role="tab" class="${st.tab === k ? 'on' : ''}" data-tab="${k}">${ic(i)}${l}${k === 'produtos' ? `<span class="count">${num(cat.products)}</span>` : ''}</button>`).join('')}</nav>
    <div class="card tabbody">${body()}</div>`;

  /* ---- ações ---- */
  const again = () => catalogPage(id);
  $$('[data-tab]').forEach((b) => (b.onclick = () => { st.tab = b.dataset.tab; again().then(() => $('.tabbody')?.classList.add('swap')); }));
  $$('[data-copy]').forEach((el) => (el.onclick = () => copy(el.dataset.copy)));

  if (st.tab === 'produtos') {
    $$('[data-f]').forEach((b) => (b.onclick = () => { st.filter = b.dataset.f; st.page = 0; again(); }));
    $$('[data-rv]').forEach((b) => (b.onclick = () => { st.review = b.dataset.rv; st.page = 0; again(); }));
    $$('[data-v]').forEach((b) => (b.onclick = () => { st.grid = b.dataset.v === '1'; again(); }));
    $('#pq').onchange = (e) => { st.q = e.target.value.trim(); st.page = 0; again(); };
    $('#pprev') && ($('#pprev').onclick = () => { st.page--; again(); });
    $('#pnext') && ($('#pnext').onclick = () => { st.page++; again(); });
    const marked = () => $$('[data-sku]').filter((c) => c.checked).map((c) => c.dataset.sku);
    const bulk = () => { const n = marked().length; $('#bulk').classList.toggle('on', n > 0); $('#bulkn').textContent = `${n} marcado(s)`; $$('.pcard').forEach((c) => c.classList.toggle('sel', !!$('[data-sku]', c)?.checked)); };
    $$('[data-sku]').forEach((c) => (c.onchange = bulk));
    $('#pall') && ($('#pall').onchange = (e) => { $$('[data-sku]').forEach((c) => (c.checked = e.target.checked)); bulk(); });
    $('#pnone').onclick = () => { $$('[data-sku]').forEach((c) => (c.checked = false)); bulk(); };
    $('#pdel').onclick = (e) => { const s = marked(); confirm(`Remover ${s.length} produto(s)?`) && run(e.target, async () => { await api('POST', `/api/catalogs/${enc}/products/delete`, { sku_ids: s }); toast('Produtos removidos'); again(); }); };
    $('#pset') && ($('#pset').onclick = (e) => run(e.target, async () => {
      const s = marked(); if (!$('#psname').value.trim()) throw new Error('dê um nome ao conjunto');
      await api('POST', `/api/catalogs/${enc}/sets`, { name: $('#psname').value.trim(), sku_ids: s }); toast('Conjunto criado'); again();
    }));
    const doReview = async () => { const r = await api('POST', `/api/catalogs/${enc}/review`); AR[id] = Date.now(); toast(`${r.approved} aprovado(s), ${r.processing} em análise, ${r.rejected} reprovado(s)`); again(); };
    $('#review2') && ($('#review2').onclick = (e) => run(e.target, doReview));
    $('#padd').onclick = () => productEditor(null);
    $$('[data-edit]').forEach((a) => {
      const openIt = (ev) => { if (ev.target.closest('[data-stop]')) return; ev.preventDefault(); productEditor(list.items.find((x) => x.sku_id === a.dataset.edit)); };
      a.onclick = openIt; a.onkeydown = (ev) => ev.key === 'Enter' && openIt(ev);
    });
  }
  if (st.tab === 'importar') {
    const drop = $('#drop'), file = $('#pfile');
    const pick = () => { $('#fname').textContent = file.files[0] ? `Escolhido: ${file.files[0].name}` : ''; drop.classList.toggle('has', !!file.files[0]); };
    file.onchange = pick;
    drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); file.files = e.dataTransfer.files; pick(); };
    $('#pimport').onclick = (e) => run(e.target, async () => {
      const mode = $('#pmode').value, url = $('#purl').value.trim(), f = file.files[0];
      if (!f && !url) throw new Error('escolha o arquivo ou cole o link');
      if (mode === 'replace' && !confirm('Substituir: os produtos que não estiverem no arquivo serão removidos. Continuar?')) return;
      let r;
      if (url) r = await api('POST', `/api/catalogs/${enc}/products`, { url, mode });
      else {
        const parts = splitCsv(await f.text(), f.name);
        r = null;
        for (let i = 0; i < parts.length; i++) {
          const x = await api('POST', `/api/catalogs/${enc}/products`, { text: parts[i], filename: f.name, mode: i === 0 ? mode : 'upsert' });
          r = r ? { ...x, received: r.received + x.received, saved: r.saved + x.saved, valid: r.valid + x.valid, invalid: r.invalid + x.invalid, errors: [...r.errors, ...x.errors].slice(0, 100), duplicates: [...r.duplicates, ...x.duplicates], ignored_columns: [...new Set([...r.ignored_columns, ...x.ignored_columns])] } : x;
        }
      }
      ROUTES.catalogos.lastReport = r;
      toast(`${r.valid} válidos, ${r.invalid} com erro`); again();
    });
    const rep = ROUTES.catalogos.lastReport;
    if (rep) {
      ROUTES.catalogos.lastReport = null;
      $('#report').innerHTML = `<div class="banner ${rep.invalid ? '' : 'info'}" style="margin-top:16px"><b>Importação:</b> ${rep.received} linha(s), ${rep.saved} produto(s) salvos: <span class="ok-t">${rep.valid} válidos</span>, <span class="${rep.invalid ? 'err-t' : ''}">${rep.invalid} com erro</span>.
        ${rep.duplicates.length ? `<br>SKU repetido no arquivo (ficou a última linha): ${esc(rep.duplicates.slice(0, 10).join(', '))}${rep.duplicates.length > 10 ? '…' : ''}` : ''}
        ${rep.ignored_columns.length ? `<br>Colunas ignoradas: ${esc(rep.ignored_columns.join(', '))}` : ''}
        ${rep.errors.length ? `<ul class="small" style="margin:6px 0 0;padding-left:18px">${rep.errors.slice(0, 15).map((x) => `<li>linha ${x.line}${x.sku_id ? ` (${esc(x.sku_id)})` : ''}: ${esc(x.errors.join('; '))}</li>`).join('')}</ul>` : ''}
        <div class="row" style="margin-top:8px"><button class="btn sm" data-tab="produtos">Ver produtos</button></div></div>`;
      $$('#report [data-tab]').forEach((b) => (b.onclick = () => { st.tab = 'produtos'; st.filter = rep.invalid ? 'invalid' : ''; again(); }));
    }
  }
  if (st.tab === 'publicar') {
    $('#push') && ($('#push').onclick = (e) => run(e.target, async () => {
      const r = await api('POST', `/api/catalogs/${enc}/push`, local ? { bc_id: $('#pushbc').value, tiktok_catalog_id: $('#pushcat').value.trim() || undefined } : {});
      toast(`${r.sent} produto(s) enviados ao TikTok`); st.tab = 'produtos';
      if (r.catalog_id !== id) { st.open = r.catalog_id; location.hash = `#catalogos/${encodeURIComponent(r.catalog_id)}`; } else again();
    }));
    $('#feedApi') && ($('#feedApi').onclick = (e) => run(e.target, async () => { await api('POST', `/api/catalogs/${enc}/feed`, {}); toast('Feed cadastrado no TikTok (relê todo dia)'); }));
  }
  if (st.tab === 'config') {
    googleCats().then((cats) => {
      const sel = $('#egcat'); if (!sel) return;
      const curPath = cat.google_category || '';
      sel.innerHTML += cats.map((c) => `<option value="${c.id}" ${c.path === curPath ? 'selected' : ''}>${esc(c.label)} · ${c.id}</option>`).join('');
      if (curPath && !cats.some((c) => c.path === curPath)) $('#egfree').value = curPath;
      sel.onchange = () => { $('#egpath').textContent = cats.find((c) => String(c.id) === sel.value)?.path || ''; };
    });
    $('#esavecat').onclick = (e) => run(e.target, async () => {
      const google = $('#egfree').value.trim() || $('#egcat').value;
      const before = cat.google_category || '';
      const r = await api('PATCH', `/api/catalogs/${enc}`, { name: $('#ename').value.trim(), currency: $('#ecur').value.trim(), region: $('#ereg').value.trim(), google_category: google });
      toast(r.google_category !== (before || null) && !local && r.sent < r.valid ? 'Salvo. Envie de novo pela aba "Publicar" para o TikTok receber a categoria.' : 'Salvo', 5000);
      again();
    });
    $('#rotate').onclick = (e) => confirm('Trocar o link? O link antigo para de funcionar e precisa ser trocado no TikTok.') && run(e.target, async () => { await api('POST', `/api/catalogs/${enc}/feed-token`); toast('Link trocado'); again(); });
    $('#delCat').onclick = (e) => confirm(`Remover "${cat.name}" e os ${cat.products} produtos do console? No TikTok nada muda.`) && run(e.target, async () => { await api('DELETE', `/api/catalogs/${enc}`); st.open = null; location.hash = '#catalogos'; });
  }

  // confere a aprovação sozinho ao abrir (no máximo a cada 10 min), sem travar a tela
  const AR = (ROUTES.catalogos.autoReview ||= {});
  const lastAuto = Math.max(AR[id] || 0, cat.review_checked_at ? new Date(cat.review_checked_at).getTime() : 0);
  if (!local && STATUS.tiktok && cat.sent && Date.now() - lastAuto > 10 * 60000) {
    AR[id] = Date.now();
    api('POST', `/api/catalogs/${enc}/review`).then(() => { if (st.open === id && st.tab === 'produtos' && view().dataset.route === 'catalogos') again(); }).catch(() => {});
  }

  // editor do produto: painel lateral
  async function productEditor(p) {
    const data = p?.data || {};
    const shown = fields.filter((f) => !/^custom_label_[1-4]$/.test(f.key));
    const cats = await googleCats().catch(() => []);
    const groups = [['Essencial', ['sku_id', 'title', 'description', 'price', 'sale_price', 'availability', 'condition']], ['Links e mídia', ['link', 'image_link', 'additional_image_link', 'video_link']],
      ['Categoria', ['google_product_category', 'product_type', 'brand', 'item_group_id']]];
    const inGroups = new Set(groups.flatMap((g) => g[1]));
    groups.push(['Detalhes', shown.map((f) => f.key).filter((k) => !inGroups.has(k))]);
    const fld = (k) => { const f = shown.find((x) => x.key === k); if (!f) return '';
      if (MEDIA_FIELDS[k]) return mediaField(k, data[k] ?? '');
      const val = k === 'sku_id' ? p?.sku_id || '' : data[k] ?? '';
      const input = k === 'description' ? `<textarea data-k="${k}" style="font-family:inherit;min-height:84px">${esc(val)}</textarea>`
        : `<input data-k="${k}" value="${esc(val)}" ${k === 'sku_id' && p ? 'readonly' : ''} ${k === 'google_product_category' ? `list="gcats" placeholder="${esc(cat.google_category ? `herda: ${cat.google_category}` : 'ex.: 201 ou Relógios')}"` : ''}>`;
      return `<label class="${['description', 'title', 'link', 'image_link', 'additional_image_link', 'google_product_category'].includes(k) ? 'full' : ''}">${k}${f.req ? ' *' : ''}${input}${f.help ? `<span class="muted small">${esc(f.help)}</span>` : ''}</label>`; };
    drawer(p ? esc(data.title || p.sku_id) : 'Novo produto', `${p?.data?.image_link ? `<img class="dr-img" src="${esc(p.data.image_link)}" alt="" data-err="remove">` : ''}
      ${p && !p.valid ? `<div class="banner">${esc(p.issues.errors.join(' · '))}</div>` : ''}
      ${p && why(p).length ? `<div class="banner info">${why(p).map(esc).join('<br>')}</div>` : ''}
      <datalist id="gcats">${cats.map((c) => `<option value="${c.id}">${esc(c.label)} — ${esc(c.path)}</option>`).join('')}</datalist>
      ${groups.map(([g, keys]) => `<h3>${g}</h3><div class="form" style="grid-template-columns:1fr 1fr">${keys.map(fld).join('')}</div>`).join('')}`,
    `${cat.source === 'tiktok' ? '<label class="inline small" style="margin-right:auto"><input type="checkbox" id="epush" checked>Enviar ao TikTok ao salvar</label>' : ''}<button class="btn primary" id="esave">${ic('check')}Salvar</button>`, (dr) => {
      bindMediaFields(dr, () => $('[data-k=title]', dr)?.value || p?.sku_id || '');
      $('#esave', dr).onclick = (e) => run(e.target, async () => {
        const body = {};
        $$('[data-k]', dr).forEach((el) => { if (el.dataset.k !== 'sku_id') body[el.dataset.k] = el.value.trim(); });
        const sku = p?.sku_id || $('[data-k=sku_id]', dr).value.trim();
        if (!sku) throw new Error('informe o SKU');
        for (const k of Object.keys(body)) if (body[k] === '' && (data[k] === undefined || data[k] === '')) delete body[k];
        if ($('[data-mf][data-busy]', dr)) throw new Error('espere o envio da mídia terminar');
        const r = await api('PUT', `/api/catalogs/${enc}/products/${encodeURIComponent(sku)}`, body);
        let msg = r.valid ? 'Produto salvo e válido' : `Salvo com erro: ${r.errors[0]}`;
        if (r.valid && $('#epush', dr)?.checked) {
          try { const pr = await api('POST', `/api/catalogs/${enc}/push`, {}); msg = `Produto salvo e enviado ao TikTok (${pr.sent} na fila de aprovação)`; }
          catch (err) { msg = `Produto salvo, mas o envio ao TikTok falhou: ${err.message}`; }
        }
        toast(msg, 6000); dr.close(); again();
      });
    });
  }
}
const FIELDS_CACHE = {};
