// Kardume: tela "catalogos". Carregado depois de app.js (núcleo) e antes de app-boot.js; tudo no mesmo escopo global.
/* ---------- peças locais da tela ---------- */
const CT_COUNTRIES = [['BR', 'Brasil', 'BRL'], ['US', 'Estados Unidos', 'USD'], ['PT', 'Portugal', 'EUR'], ['MX', 'México', 'MXN'], ['AR', 'Argentina', 'ARS'], ['CO', 'Colômbia', 'COP']];
const CT_CUR = ['BRL', 'USD', 'EUR', 'MXN'];
const ctCountry = (code) => CT_COUNTRIES.find((c) => c[0] === code)?.[1] || code || '';
const ctFlag = (code) => `<i class="ct-flag f-${esc(String(code || '').toLowerCase())}" aria-hidden="true"></i>`;
const ctPlural = (n, one, many) => `${num(n)} ${n === 1 ? one : many}`;
// Leituras do link do feed (GET /api/catalogs/:id/feed-reads): a última e a lista recente
const ctWho = (r) => (r.platform === 'meta' ? 'Meta' : r.tiktok ? 'TikTok' : 'Outro acesso');
const ctReadOk = (r) => r.status === 200 || r.status === 304; // 304: o feed não mudou desde a última busca
const ctReadSt = (r) => (ctReadOk(r) ? pill('ok', `${num(r.products || 0)} ${r.products === 1 ? 'produto' : 'produtos'}${r.status === 304 ? ' · sem mudança' : ''}`) : r.status === 402 ? pill('err', 'pausado: assinatura') : pill('err', `erro ${r.status}`));
function ctFeedLine(fr) {
  if (!fr) return '';
  const last = fr.reads?.[0];
  if (!last) return `<span class="ct-fread">${ic('clock')}Ninguém buscou o link ainda${tip('Quando o TikTok (ou qualquer um com o link) baixar o feed, a hora aparece aqui.')}</span>`;
  const lastTk = fr.reads.find((r) => r.tiktok);
  return `<span class="ct-fread${ctReadOk(last) ? '' : ' bad'}">${ic('clock')}${lastTk ? `TikTok buscou ${ctAgo(lastTk.at)}` : `Buscado ${ctAgo(last.at)}`}${ctReadOk(last) ? '' : ` · ${last.status === 402 ? 'pausado' : `erro ${last.status}`}`}${tip(`${num(fr.n_7d)} leitura${fr.n_7d === 1 ? '' : 's'} nos últimos 7 dias. A lista completa fica na aba Publicar.`)}</span>`;
}
function ctFeedReads(fr) {
  const reads = (fr?.reads || []).slice(0, 6);
  return `<div class="ct-reads"><span class="ct-lbl">Leituras do link${tip('Cada vez que o link é baixado: quando, por quem (pelo navegador que pediu) e o que respondemos. Feed pausado quer dizer assinatura vencida.')}</span>
    ${reads.length ? `<ul>${reads.map((r) => `<li><span class="mono small">${new Date(r.at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span><span class="small${r.tiktok ? '' : ' faint'}">${ctWho(r)}</span>${ctReadSt(r)}</li>`).join('')}</ul>`
      : `<p class="small faint">${ic('clock')}O TikTok ainda não buscou este link. Depois de cadastrar, a primeira leitura aparece aqui.</p>`}</div>`;
}
const ctAgo = (t) => { if (!t) return 'nunca'; const m = Math.round((Date.now() - new Date(t)) / 60000); return m < 1 ? 'agora' : m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.round(m / 60)} h` : `em ${new Date(t).toLocaleDateString('pt-BR')}`; };
// anel: partes [[valor, classe]], total e texto do centro
function ctRing(parts, total, label, size = 64) {
  const r = 26, c = 2 * Math.PI * r; let off = 0;
  const arcs = total ? parts.filter(([v]) => v > 0).map(([v, cls]) => { const len = (v / total) * c; const s = `<circle class="${cls}" r="${r}" cx="32" cy="32" stroke-dasharray="${Math.max(0, len - 1.5)} ${c}" stroke-dashoffset="${-off}"></circle>`; off += len; return s; }).join('') : '';
  return `<span class="ct-ring" style="--s:${size}px"><svg viewBox="0 0 64 64" aria-hidden="true"><circle class="bg" r="${r}" cx="32" cy="32"></circle>${arcs}</svg><b>${label}</b></span>`;
}
// barra empilhada: [[valor, classe]]
const ctStack = (parts, total) => `<div class="ct-stack">${total ? parts.filter(([v]) => v > 0).map(([v, cls]) => `<i class="${cls}" style="width:${(v / total) * 100}%"></i>`).join('') : ''}</div>`;
// mosaico: 1 grande + 4 pequenas, com "+N"
function ctMosaic(thumbs = [], total = 0) {
  const t = thumbs.slice(0, 5), cell = (src, big) => `<span class="${big ? 'big' : ''}">${src ? `<img src="${esc(src)}" alt="" loading="lazy" data-err="remove">` : ''}${ic('package')}</span>`;
  const more = total - t.length;
  return `<div class="ct-mosaic">${cell(t[0], true)}${[1, 2, 3, 4].map((i) => (i === 4 && more > 0 ? `<span class="more">${t[4] ? `<img src="${esc(t[4])}" alt="" loading="lazy" data-err="remove">` : ''}<em>+${num(more)}</em></span>` : cell(t[i]))).join('')}</div>`;
}
const ctMenu = (btn, items) => {
  document.querySelector('.ct-pop')?.remove();
  const m = document.createElement('div'); m.className = 'ct-pop'; m.setAttribute('role', 'menu');
  m.innerHTML = items.map(([k, icn, l, danger]) => `<button role="menuitem" data-k="${k}" class="${danger ? 'danger' : ''}">${ic(icn)}${l}</button>`).join('');
  document.body.append(m);
  const r = btn.getBoundingClientRect();
  m.style.top = `${r.bottom + window.scrollY + 6}px`; m.style.left = `${Math.max(8, r.right + window.scrollX - m.offsetWidth)}px`;
  return new Promise((resolve) => {
    const close = (v) => { m.remove(); document.removeEventListener('click', out, true); resolve(v); };
    const out = (e) => { if (!m.contains(e.target)) close(null); };
    setTimeout(() => document.addEventListener('click', out, true));
    $$('button', m).forEach((b) => (b.onclick = () => close(b.dataset.k)));
    m.querySelector('button')?.focus();
  });
};

ROUTES.catalogos = async (arg) => {
  const st = ROUTES.catalogos.st ||= { open: null, filter: '', review: '', q: '', page: 0, tab: 'produtos', grid: false, issue: '', skus: null, sel: [], lf: 'all', lq: '', sort: 'products' };
  if (arg && arg !== 'novo') {
    const id = decodeURIComponent(arg);
    if (st.open !== id) Object.assign(st, { open: id, filter: '', review: '', q: '', page: 0, tab: 'produtos', issue: '', skus: null, sel: [] });
    const iq = (location.hash.split('?')[1] || '').match(/issue=([^&]+)/);
    if (iq) { Object.assign(st, { issue: decodeURIComponent(iq[1]), tab: 'produtos', page: 0 }); history.replaceState(null, '', `#catalogos/${encodeURIComponent(id)}`); }
    return catalogPage(id);
  }
  st.open = null;
  const [conns, d] = await Promise.all([api('GET', '/api/connections'), api('GET', '/api/catalogs?issues=1')]);
  const bcName = Object.fromEntries(conns.bcs.map((b) => [b.bc_id, b.name]));
  const cats = d.catalogs;
  const tt = cats.filter((c) => c.source !== 'local'), loc = cats.filter((c) => c.source === 'local');
  const sum = (k) => cats.reduce((a, c) => a + Number(c[k] || 0), 0);
  const rsum = (k) => tt.reduce((a, c) => a + Number(c.review_summary?.[k] || 0), 0);
  const total = sum('products'), valid = sum('valid'), invalid = sum('invalid'), sent = tt.reduce((a, c) => a + Number(c.sent || 0), 0);
  const ap = rsum('approved'), pr = rsum('processing'), rj = rsum('rejected');
  const canBc = conns.bcs.length && STATUS.tiktok;
  const firstBad = cats.find((c) => c.invalid || c.review_summary?.rejected);

  const card = (c) => {
    const local = c.source === 'local', rs = c.review_summary;
    if (!c.products) return `<article class="ct-card empty" data-cat="${esc(c.catalog_id)}"><div class="ct-mosaic ghost">${'<span></span>'.repeat(5)}</div>
      <span class="ct-origin">${ic(local ? 'link' : 'check')}${local ? 'Só no console · feed' : `TikTok · ${esc(bcName[c.bc_id] || 'BC')}`}</span>
      <div class="ct-body"><b class="ct-name">${esc(c.name)}</b><span class="ct-meta">${esc(c.currency || 'BRL')} · ${esc(ctCountry(c.region))} · criado ${ctAgo(c.created_at)}</span>
        <p class="ct-emptyp">Ainda sem produtos.</p>
        <div class="row"><a class="btn sm primary" href="#catalogos/${encodeURIComponent(c.catalog_id)}" data-imp="${esc(c.catalog_id)}">${ic('upload')}Importar produtos</a><a class="btn sm icon" href="/api/catalogs/template.csv?currency=${esc(c.currency || 'BRL')}" aria-label="Baixar planilha modelo">${ic('download')}</a></div></div></article>`;
    const pct = local ? (c.products ? Math.round((c.valid / c.products) * 100) : 0) : rs ? Math.round(((rs.approved || 0) / Math.max(1, (rs.approved || 0) + (rs.processing || 0) + (rs.rejected || 0))) * 100) : 0;
    const ring = local ? ctRing([[c.valid, 'ok'], [c.invalid, 'err']], c.products, `${pct}%`)
      : rs ? ctRing([[rs.approved || 0, 'ok'], [rs.processing || 0, 'mid'], [rs.rejected || 0, 'err']], (rs.approved || 0) + (rs.processing || 0) + (rs.rejected || 0), `${pct}%`) : ctRing([], 0, '—');
    const legend = local ? [['ok', 'válidos', c.valid], ['err', 'com erro', c.invalid], ['mid', 'no feed hoje', c.valid]]
      : rs ? [['ok', 'disponíveis', rs.approved || 0], ['mid', 'em análise', rs.processing || 0], ['err', 'reprovados', rs.rejected || 0]] : [['ok', 'válidos', c.valid], ['err', 'com erro', c.invalid], ['mid', 'enviados', c.sent]];
    const ti = c.top_issue;
    return `<article class="ct-card" data-cat="${esc(c.catalog_id)}" tabindex="0">
      <div class="ct-mwrap">${ctMosaic(c.thumbs || [], c.products)}<span class="ct-origin">${ic(local ? 'link' : 'check')}${local ? 'Só no console · feed' : `TikTok · ${esc(bcName[c.bc_id] || 'BC')}`}</span></div>
      <div class="ct-body"><b class="ct-name">${esc(c.name)}</b><span class="ct-meta">${esc(c.currency || 'BRL')} · ${esc(ctCountry(c.region))} · ${local ? 'link de feed e planilha' : `conferido ${ctAgo(c.review_checked_at)}`}</span>
        <div class="ct-rl">${ring}<ul class="ct-leg">${legend.map(([k, l, v]) => `<li><i class="${k}"></i>${l}<b>${num(v)}</b></li>`).join('')}</ul></div>
        ${ti ? `<a class="ct-issue ${ti.kind === 'warning' ? 'warn' : ''}" href="#catalogos/${encodeURIComponent(c.catalog_id)}?issue=${encodeURIComponent(ti.key)}" data-stop>${ic('alert')}<span>${num(ti.count)} ${ti.rejected ? (ti.count === 1 ? 'reprovado' : 'reprovados') : ti.kind === 'error' ? 'com erro' : 'com aviso'}: ${esc(ti.label.charAt(0).toLowerCase() + ti.label.slice(1))}</span><b>Corrigir</b></a>` : '<span class="ct-issue ok">' + ic('check') + '<span>Nada para corrigir</span></span>'}
        <div class="ct-foot"><span><b class="mono">${num(c.products)}</b> produtos</span>${c.feed_url ? `<button class="btn sm ghost ct-feed" data-copy="${esc(c.feed_url)}" data-stop>${ic('link')}Link do feed</button>` : ''}<span class="ct-go">${ic('chevron')}</span></div></div></article>`;
  };
  const filtered = () => {
    const q = st.lq.toLowerCase();
    const list = cats.filter((c) => (st.lf === 'all' || (st.lf === 'tt' ? c.source !== 'local' : c.source === 'local'))
      && (!q || `${c.name} ${bcName[c.bc_id] || ''}`.toLowerCase().includes(q)));
    const bad = (c) => Number(c.invalid || 0) + Number(c.review_summary?.rejected || 0);
    return list.sort({ products: (a, b) => b.products - a.products, name: (a, b) => a.name.localeCompare(b.name), issues: (a, b) => bad(b) - bad(a) }[st.sort]);
  };

  view().innerHTML = `<div class="head"><div class="eyebrow">${ic('catalogos')}Catálogo</div><h1 class="ct-h1">Catálogos${tip('Três jeitos de levar ao TikTok: pela API (ligado a um Business Center), pelo link de feed que o TikTok relê todo dia, ou pela planilha no modelo do TikTok.')}</h1>
    <div class="push row"><a class="btn" href="/api/catalogs/template.csv">${ic('download')}Planilha modelo</a>
    ${canBc ? `<button class="btn" id="sync">${ic('refresh')}Ler catálogos do BC</button>` : ''}
    <button class="btn primary" id="newCat">${ic('plus')}Novo catálogo</button></div></div>
  ${cats.length ? `<div class="ct-kpis">
    <div class="ct-kpi"><span class="l">Catálogos</span><div class="v"><b>${cats.length}</b><small>${tt.length} no TikTok · ${loc.length} só no console</small></div></div>
    <div class="ct-kpi"><span class="l">Produtos</span><div class="v"><b>${num(total)}</b><small class="mono">${total ? num((valid / total) * 100, 1) : 0}% válidos</small></div>${ctStack([[valid, 'ok'], [invalid, 'err']], total)}</div>
    <div class="ct-kpi"><span class="l">Disponíveis no TikTok${tip('Produtos enviados pela API que estão ligados e disponíveis no TikTok (podem rodar anúncio). Barra: disponíveis, em análise e reprovados.')}</span><div class="v"><b>${num(ap)}</b><small class="mono ok-t">de ${num(sent)} enviados</small></div>${ctStack([[ap, 'ok'], [pr, 'mid'], [rj, 'err']], ap + pr + rj)}</div>
    <div class="ct-kpi"><span class="l">Precisam de atenção</span><div class="v"><b class="${invalid + rj ? 'err-t' : ''}">${num(invalid + rj)}</b>${firstBad ? `<a href="#catalogos/${encodeURIComponent(firstBad.catalog_id)}" class="small">ver e corrigir</a>` : '<small>tudo certo</small>'}</div><small class="ct-kd"><span class="err-t">${num(invalid)}</span> com erro <span class="err-t">${num(rj)}</span> reprovados</small></div></div>
  <div class="toolbar">${seg('ctF', [['all', `Todos <small>${cats.length}</small>`], ['tt', `No TikTok <small>${tt.length}</small>`], ['local', `Só no console <small>${loc.length}</small>`]], st.lf)}
    <div class="search">${ic('search')}<input id="ctQ" placeholder="Buscar catálogo ou BC" value="${esc(st.lq)}"></div>
    <label class="push ct-sort">${ic('menu')}Ordenar:<select id="ctSort">${[['products', 'mais produtos'], ['issues', 'mais problemas'], ['name', 'nome']].map(([k, l]) => `<option value="${k}" ${st.sort === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
  <div class="ct-grid" id="ctGrid"></div>`
  : `<section class="card ct-first"><div class="ct-fill" aria-hidden="true"><span>${ic('package', 'lg')}</span><span class="mid">${ic('catalogos', 'lg')}</span><span>${ic('image', 'lg')}</span><em>${ic('check')}pronto para o TikTok</em></div>
      <div><h2>Seu primeiro catálogo em 3 passos</h2><ol class="ct-steps"><li><i>1</i>Crie o catálogo e escolha o país${tip('Moeda e país definem como o preço aparece no anúncio.')}</li><li><i>2</i>Importe a planilha ou o link da loja${tip('CSV, TSV, XML do Google Shopping, JSON ou link do Google Planilhas.')}</li><li><i>3</i>Ligue ao TikTok e acompanhe a aprovação${tip('O TikTok lê o link de feed do Kardume e relê de hora em hora.')}</li></ol>
      <div class="row"><button class="btn primary" id="newCat3">${ic('plus')}Criar primeiro catálogo</button><a class="btn" href="/api/catalogs/template.csv">${ic('download')}Baixar planilha modelo</a></div></div></section>`}`;

  const paint = () => {
    const g = $('#ctGrid'); if (!g) return;
    const list = filtered();
    g.innerHTML = list.map(card).join('') + (st.lf === 'all' && !st.lq ? `<button class="ct-card new" id="newCat2"><span class="plus">${ic('plus')}</span><b>Novo catálogo</b><span class="small faint">só no console ou direto num BC</span></button>` : '')
      + (list.length ? '' : `<div class="card ct-nores">${emptyState('search', 'Nenhum catálogo com esse filtro')}</div>`);
    $$('[data-cat]', g).forEach((el) => {
      const go = (e) => { if (e.target.closest('[data-stop], a, button')) return; location.hash = `#catalogos/${encodeURIComponent(el.dataset.cat)}`; };
      el.onclick = go; el.onkeydown = (e) => e.key === 'Enter' && go(e);
    });
    $$('[data-imp]', g).forEach((a) => (a.onclick = () => { st.tab = 'importar'; st.open = a.dataset.imp; }));
    $$('[data-copy]', g).forEach((b) => (b.onclick = (e) => { e.preventDefault(); copy(b.dataset.copy); }));
    $('#newCat2') && ($('#newCat2').onclick = open);
  };
  const open = () => newCatalog(conns, st);
  paint();
  $('#ctF')?.addEventListener('change', () => { st.lf = segValue($('#ctF')); paint(); });
  $('#ctQ') && ($('#ctQ').oninput = (e) => { st.lq = e.target.value.trim(); paint(); });
  $('#ctSort') && ($('#ctSort').onchange = (e) => { st.sort = e.target.value; paint(); });
  ['#newCat', '#newCat3'].forEach((s) => $(s) && ($(s).onclick = open));
  $('#sync') && ($('#sync').onclick = () => readBcs(conns));
  if (location.hash.includes('novo')) open();
};

// Novo catálogo: onde fica (cartões), país com bandeira, moeda que segue o país e resumo ao vivo
function newCatalog(conns, st) {
  const canBc = STATUS.tiktok && conns.bcs.length;
  modal('Novo catálogo', `<div class="ct-new">
    ${field('Nome do catálogo', '<input id="cname" autocomplete="off">')}
    <div class="fld"><label>Onde o catálogo fica${tip('Só no console: você leva ao TikTok pelo link de feed ou pela planilha. No Business Center: envio pela API e aprovação acompanhada aqui. Dá para ligar ao TikTok depois.')}</label>
      <div class="ct-where" role="radiogroup"><button type="button" role="radio" class="on" aria-checked="true" data-w="local"><span class="ct-wi">${ic('link')}</span><b>Só no console</b><small>Link de feed e planilha</small><i></i></button>
        <button type="button" role="radio" aria-checked="false" data-w="bc" ${canBc ? '' : 'disabled'}><span class="ct-wi">${ic('catalogos')}</span><b>No Business Center</b><small>${canBc ? 'Envio pela API e aprovação' : 'Conecte o TikTok primeiro'}</small><i></i></button></div>
      <select id="cbc" hidden aria-label="Business Center">${conns.bcs.map((b) => `<option value="${b.bc_id}">${esc(b.name)} · ${conns.accounts.filter((a) => a.bc_id === b.bc_id).length} contas</option>`).join('')}</select></div>
    <div class="fld"><label>País de venda${tip('O país define onde o catálogo vai ser anunciado.')}</label>
      <div class="ct-countries" id="creg">${CT_COUNTRIES.map(([c, n], i) => `<button type="button" class="${i === 0 ? 'on' : ''}" data-c="${c}">${ctFlag(c)}<span class="mono">${c}</span>${n}</button>`).join('')}<button type="button" data-c="" id="cother">${ic('search')}Outro país</button></div>
      <input id="cregO" class="mono" maxlength="2" hidden aria-label="Código do país (2 letras)"></div>
    <div class="fld"><label>Moeda${tip('Escolhida pelo país. Troque só se a loja cobra em outra moeda.')}</label><div class="row">${seg('ccur', [...CT_CUR, 'Outra'].map((c) => [c === 'Outra' ? '' : c, c]), 'BRL')}<input id="ccurO" class="mono" maxlength="3" hidden aria-label="Moeda (3 letras)"></div></div>
    <div class="ct-summary">${ic('sparkles')}<span id="csum"></span></div></div>`,
  `<button class="btn primary" id="create">${ic('check')}Criar e importar produtos</button>`, (m) => {
    m.classList.add('ct-newdlg');
    let where = 'local', reg = 'BR';
    const cur = () => segValue($('#ccur', m)) || $('#ccurO', m).value.trim().toUpperCase();
    const regV = () => reg || $('#cregO', m).value.trim().toUpperCase();
    const setCur = (c) => { const has = CT_CUR.includes(c); $$('#ccur button', m).forEach((b) => { const on = has ? b.dataset.v === c : b.dataset.v === ''; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }); $('#ccurO', m).hidden = has; if (!has) $('#ccurO', m).value = c; };
    const sumUp = () => {
      const bc = $('#cbc', m).selectedOptions[0]?.textContent.split(' · ')[0];
      $('#csum', m).textContent = `Vai criar um catálogo em ${cur() || '…'} para ${ctCountry(regV()) || '…'}, ${where === 'bc' ? `direto no ${bc}` : 'só no console'}. Depois você importa os produtos.`;
    };
    $('#cname', m).focus();
    $$('[data-w]', m).forEach((b) => (b.onclick = () => { where = b.dataset.w; $$('[data-w]', m).forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); }); $('#cbc', m).hidden = where !== 'bc'; sumUp(); }));
    $$('[data-c]', m).forEach((b) => (b.onclick = () => {
      $$('[data-c]', m).forEach((x) => x.classList.toggle('on', x === b)); reg = b.dataset.c;
      $('#cregO', m).hidden = !!reg; if (!reg) $('#cregO', m).focus();
      const c = CT_COUNTRIES.find((x) => x[0] === reg); if (c) setCur(c[2]); sumUp();
    }));
    $('#cregO', m).oninput = sumUp; $('#ccurO', m).oninput = sumUp; $('#cbc', m).onchange = sumUp;
    $('#ccur', m).addEventListener('change', () => { $('#ccurO', m).hidden = segValue($('#ccur', m)) !== ''; if (!$('#ccurO', m).hidden) $('#ccurO', m).focus(); sumUp(); });
    sumUp();
    $('#create', m).onclick = (e) => run(e.target, async () => {
      const name = $('#cname', m).value.trim();
      if (!name) throw new Error('dê um nome ao catálogo');
      if (!/^[A-Z]{2}$/.test(regV())) throw new Error('escolha o país');
      if (!/^[A-Z]{3}$/.test(cur())) throw new Error('escolha a moeda');
      const r = await api('POST', '/api/catalogs', { name, currency: cur(), region: regV(), bc_id: where === 'bc' ? $('#cbc', m).value : undefined });
      m.close(); toast('Catálogo criado'); st.tab = 'importar'; st.open = null; location.hash = `#catalogos/${encodeURIComponent(r.catalog_id)}`;
    });
  });
}

// Ler os catálogos de cada BC, com progresso por BC
function readBcs(conns) {
  const t0 = Date.now();
  modal('Lendo catálogos dos seus BCs', `<div class="ct-read"><div class="ct-rh"><span id="rdN">0 de ${conns.bcs.length} Business Centers lidos</span><span class="mono" id="rdT">00:00</span></div>
    ${conns.bcs.map((b) => `<div class="ct-rrow" data-bc="${esc(b.bc_id)}"><span class="ct-rst">${ic('clock')}</span><b>${esc(b.name)}</b><span class="ct-rinfo small faint">na fila</span><div class="ct-rbar"><i></i></div></div>`).join('')}
    <div id="rdErr"></div></div>`, '', async (m) => {
    const tick = setInterval(() => { const s = Math.round((Date.now() - t0) / 1000); $('#rdT', m).textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }, 1000);
    m.addEventListener('close', () => clearInterval(tick));
    let done = 0; const errs = [];
    for (const b of conns.bcs) {
      const row = $(`[data-bc="${CSS.escape(b.bc_id)}"]`, m); row.classList.add('run'); $('.ct-rst', row).innerHTML = '<span class="spin"></span>'; $('.ct-rinfo', row).textContent = 'lendo…';
      try {
        const r = await api('GET', `/api/catalogs?bc_id=${encodeURIComponent(b.bc_id)}&sync=1`);
        row.className = 'ct-rrow ok'; $('.ct-rst', row).innerHTML = ic('check'); $('.ct-rinfo', row).textContent = ctPlural(r.catalogs.length, 'catálogo', 'catálogos');
      } catch (e) {
        const perm = /permiss|permission|40001|scope/i.test(e.message);
        row.className = 'ct-rrow err'; $('.ct-rst', row).innerHTML = ic('x'); $('.ct-rinfo', row).textContent = perm ? 'sem permissão de catálogo' : 'não respondeu';
        errs.push([b.name, perm, e.message]);
      }
      done++; $('#rdN', m).textContent = `${done} de ${conns.bcs.length} Business Centers lidos`;
    }
    clearInterval(tick);
    if (errs.length) $('#rdErr', m).innerHTML = `<div class="ct-rerr">${ic('alert')}<span>${errs.map(([n, perm]) => `O <b>${esc(n)}</b> ${perm ? 'não deu acesso a catálogos para o Kardume. Reconecte esse BC em Conexões marcando a permissão de catálogo.' : 'não respondeu agora. Tente de novo em alguns minutos.'}`).join('<br>')}</span></div>
      <div class="row" style="margin-top:12px"><a class="btn" href="#conexoes">${ic('conexoes')}Abrir Conexões</a></div>`;
    else toast('Catálogos lidos do TikTok');
    m.addEventListener('close', () => route());
  });
}

/* ================= Detalhe do catálogo ================= */
const CT_FIELD = {
  sku_id: ['SKU', 'Código único do produto. Não repete no catálogo.'], title: ['Título', ''], description: ['Descrição', 'Se faltar, usamos o título.'], price: ['Preço cheio', ''], sale_price: ['Preço promocional', 'Menor que o preço cheio.'],
  availability: ['Disponibilidade', ''], condition: ['Condição', ''], link: ['Página do produto', 'Endereço com https da página do produto na loja.'], brand: ['Marca', 'O TikTok costuma exigir a marca.'],
  item_group_id: ['Grupo de variações', 'Mesmo valor em todas as cores e tamanhos do mesmo produto.'], google_product_category: ['Categoria do Google', ''], product_type: ['Sua categoria', 'Como a loja organiza, por exemplo: Kits > Kit Verão.'],
  gtin: ['Código de barras (EAN)', ''], mpn: ['Código do fabricante', ''], color: ['Cor', ''], size: ['Tamanho', ''], gender: ['Gênero', ''], age_group: ['Faixa etária', ''], material: ['Material', ''], pattern: ['Estampa', ''], shipping_weight: ['Peso', 'Por exemplo: 0.5 kg'], custom_label_0: ['Rótulo', 'Livre, para separar produtos em conjuntos.'],
};
const CT_AVAIL = [['in stock', 'Em estoque'], ['out of stock', 'Esgotado'], ['preorder', 'Pré-venda'], ['available for order', 'Sob encomenda']];
const CT_COND = [['new', 'Novo'], ['refurbished', 'Recondicionado'], ['used', 'Usado']];
const CT_RV = { approved: ['ok', 'disponível'], unavailable: ['off', 'indisponível'], rejected: ['err', 'reprovado'], processing: ['mid', 'em análise'], sent: ['mid', 'enviado'], not_found: ['err', 'fora do TikTok'], not_sent: ['', 'não enviado'] };
// o que fazer com cada produto, em português, com o botão da linha
function ctTodo(p) {
  const e = p.issues?.errors || [], w = p.issues?.warnings || [], i = p.review_info || {};
  if (i.image_problem) return [i.image_problem.replace(/^./, (c) => c.toUpperCase()), 'Trocar foto', 'photo'];
  if (p.review_status === 'rejected') return [(i.reasons?.[0]?.reason) || 'Reprovado pelo TikTok', i.reasons?.[0]?.reason && /imag|foto/i.test(i.reasons[0].reason) ? 'Trocar foto' : 'Corrigir', 'edit'];
  if (e.length) { const t = e[0]; return [/promocional/.test(t) ? 'Promoção maior que o preço' : /^falta image_link/.test(t) ? 'Falta a foto principal' : /^falta (\w+)/.test(t) ? `Falta ${(CT_FIELD[t.match(/^falta (\w+)/)[1]]?.[0] || 'campo').toLowerCase()}` : t, 'Corrigir', 'edit']; }
  if (w.some((x) => /^sem marca/.test(x))) return ['Falta a marca', 'Preencher', 'brand'];
  if (p.data.availability === 'out of stock') return ['Esgotado: não aparece no anúncio', '', ''];
  if (p.review_status === 'processing' || p.review_status === 'sent') return ['Em análise no TikTok', '', ''];
  if (w.length) return [w[0].replace(/^./, (c) => c.toUpperCase()), 'Corrigir', 'edit'];
  return ['Tudo certo', '', ''];
}

async function catalogPage(id) {
  const st = ROUTES.catalogos.st;
  const enc = encodeURIComponent(id);
  const PAGE = 100;
  let conns, cat, fields, list, iss, fr;
  try {
    [conns, cat, fields, list, iss, fr] = await Promise.all([
      api('GET', '/api/connections'), api('GET', `/api/catalogs/${enc}`), FIELDS_CACHE.v ||= api('GET', '/api/catalogs/fields'),
      api('GET', `/api/catalogs/${enc}/products?limit=${PAGE}&offset=${st.page * PAGE}${st.filter ? `&status=${st.filter}` : ''}${st.review ? `&review=${st.review}` : ''}${st.q ? `&q=${encodeURIComponent(st.q)}` : ''}${st.issue ? `&issue=${encodeURIComponent(st.issue)}` : ''}${st.skus ? `&skus=${encodeURIComponent(st.skus.join(','))}` : ''}`),
      api('GET', `/api/catalogs/${enc}/issues`),
      api('GET', `/api/catalogs/${enc}/feed-reads`).catch(() => null),
    ]);
  } catch (e) {
    if (!/não encontrado|404/.test(e.message)) throw e;
    st.open = null;
    view().innerHTML = `<div class="head"><a class="eyebrow link" href="#catalogos">${ic('back')}Catálogos</a></div><div class="card">${emptyState('catalogos', 'Este catálogo não existe mais', 'Ele pode ter sido removido. Os outros catálogos continuam na lista.', `<a class="btn primary" href="#catalogos">${ic('back')}Voltar aos catálogos</a>`)}</div>`;
    return;
  }
  if (view().dataset.route !== 'catalogos' || st.open !== id) return; // saiu da tela antes de carregar
  const bcName = Object.fromEntries(conns.bcs.map((b) => [b.bc_id, b.name]));
  const cur = cat.currency || 'BRL';
  const local = cat.source === 'local';
  const rs = cat.review_summary;
  const pages = Math.max(1, Math.ceil(list.total / PAGE));
  const changes = Math.max(0, cat.valid - cat.sent);
  // Catálogo no TikTok por feed: o TikTok relê o link do Kardume de hora em hora (nada é enviado pela API)
  const fm = !local && cat.feed_mode, fid = !local && cat.tiktok_feed_id, fst = cat.tiktok_feed_status || {};
  const fEvery = cat.tiktok_feed_every || 'HOURLY', fOff = fm && fEvery === 'OFF';
  const fLabel = fEvery === 'DAILY' ? `uma vez por dia às ${String(cat.tiktok_feed_hour ?? 3).padStart(2, '0')}h` : 'de hora em hora';
  const feedHint = fid ? `O TikTok relê este link ${fLabel}: o que mudar aqui chega lá sozinho.` : 'Cole no TikTok em Catálogos → Adicionar produtos → Feed de dados e escolha de hora em hora.';
  const sets = cat.sets || [];
  const cnt = iss.counts || { total: cat.products, with_image: 0, with_brand: 0 };
  const P = (n) => (cat.products ? Math.round((n / cat.products) * 100) : 0);
  const reviewed = rs ? (rs.approved || 0) + (rs.processing || 0) + (rs.rejected || 0) : 0;
  const health = [['Válidos', P(cat.valid)], ...(!local && rs ? [['Aprovados', reviewed ? Math.round(((rs.approved || 0) / reviewed) * 100) : 0]] : []), ['Fotos', P(cnt.with_image)], ['Marca', P(cnt.with_brand)]];
  const score = cat.products ? Math.round(health.reduce((a, [, v]) => a + v, 0) / health.length) : 0;
  const phrase = !cat.products ? 'Sem produtos ainda' : score >= 90 ? 'Pronto para anunciar' : score >= 70 ? 'Quase pronto' : 'Precisa de atenção';
  const img0 = list.items.find((p) => p.data.image_link)?.data.image_link;
  const gcat = cat.google_category ? cat.google_category.split(' > ').pop() : '';
  const cats = await ctCats().catch(() => []);
  const gLabel = (path) => cats.find((c) => c.path === path)?.label || (path || '').split(' > ').pop();
  const TABS = [['produtos', 'Produtos', 'package', cat.products], ['conjuntos', 'Conjuntos', 'catalogos', sets.length], ['importar', 'Importar', 'upload'], ['publicar', 'Publicar', 'massa'], ['config', 'Configurações', 'ajustes']];

  /* ---- topo ---- */
  const top = `<div class="ct-dh"><a class="ct-back" href="#catalogos">${ic('back')}Catálogos</a>
    <div class="ct-dtitle"><span class="ct-dimg">${img0 ? `<img src="${esc(img0)}" alt="" data-err="remove">` : ''}${ic('package')}</span><div><h1>${esc(cat.name)}</h1>
      <div class="ct-chips">${local ? `<span class="ct-chip">${ic('link')}Só no console · feed</span>` : `<span class="ct-chip"><i class="dot ok"></i>TikTok · ${esc(bcName[cat.bc_id] || cat.bc_id)}</span>`}
        <button class="ct-chip mono" data-copy="${esc(cat.catalog_id)}" aria-label="Copiar ID">ID ${esc(cat.catalog_id.length > 12 ? `${cat.catalog_id.slice(0, 4)}…${cat.catalog_id.slice(-4)}` : cat.catalog_id)}${ic('copy')}</button>
        ${gcat ? `<span class="ct-chip">${ic('catalogos')}${esc(gLabel(cat.google_category))}</span>` : ''}<span class="ct-chip">${esc(cur)} · ${esc(ctCountry(cat.region))}</span></div></div>
      <button class="btn icon ct-more" id="ctMore" aria-label="Mais ações">${ic('menu')}</button></div></div>
  <div class="ct-top">
    <section class="ct-box ct-health">${ctRing([[score, score >= 90 ? 'ok' : score >= 70 ? 'mid' : 'err']], 100, `${score}<small>de 100</small>`, 92)}
      <div><span class="ct-lbl">Saúde${tip('Média de produtos válidos, disponíveis no TikTok, com foto boa (500 × 500 ou mais) e com marca.')}</span><b class="ct-phrase">${phrase}</b>
        <ul class="ct-bars">${health.map(([l, v]) => `<li><span>${l}</span><i><em class="${v >= 90 ? 'ok' : v >= 70 ? 'mid' : 'err'}" style="width:${v}%"></em></i><b class="mono">${v}%</b></li>`).join('')}</ul></div></section>
    ${local ? `<section class="ct-box ct-appr"><div class="ct-bh"><span class="ct-lbl">No feed hoje${tip('O TikTok relê o link de feed sozinho todo dia. Só produtos válidos entram.')}</span></div>
        <div class="ct-big"><b>${num(cat.valid)}</b><span>produtos válidos vão no link de feed</span></div>${ctStack([[cat.valid, 'ok'], [cat.invalid, 'err']], cat.products)}
        <div class="ct-filters"><button data-f2="valid"><i class="ok"></i><b>${num(cat.valid)}</b>válidos</button><button data-f2="invalid"><i class="err"></i><b>${num(cat.invalid)}</b>com erro</button></div></section>`
    : `<section class="ct-box ct-appr"><div class="ct-bh"><span class="ct-lbl">Situação no TikTok${tip('Como aparece no Gerente de Catálogo do TikTok: disponível (ligado e em estoque, pode rodar anúncio), em análise, reprovado (com o motivo) ou indisponível.')}</span>
          <span class="small faint">${ic('clock')}conferido ${ctAgo(cat.review_checked_at)}</span>${STATUS.tiktok && cat.sent ? `<button class="btn sm icon" id="review2" aria-label="Conferir agora">${ic('refresh')}</button>` : ''}</div>
        <div class="ct-big"><b>${num(rs?.approved || 0)}</b><span>disponíveis para anúncio</span></div>
        ${ctStack([[rs?.approved || 0, 'ok'], [rs?.processing || 0, 'mid'], [rs?.rejected || 0, 'err'], [(rs?.not_sent || 0) + (rs?.not_found || 0), 'off']], cat.products)}
        <div class="ct-filters">${[['approved', 'ok', 'disponíveis'], ['processing', 'mid', 'em análise'], ['rejected', 'err', 'reprovados'], ['not_sent', 'off', fm ? 'esperando leitura' : 'não enviados']].map(([k, c, l]) => `<button data-rv="${k}" class="${st.review === k ? 'on' : ''}"><i class="${c}"></i><b>${num(rs?.[k] || (k === 'not_sent' && !rs ? cat.products - cat.sent : 0))}</b>${l}</button>`).join('')}</div></section>`}
    <section class="ct-box ct-acts">${local ? `<button class="btn primary ct-send" data-tab="publicar">${ic('upload')}Ligar ao TikTok</button>` : fOff ? `<div class="ct-feedok off">${ic('pause')}<div><b>Feed no TikTok · parado</b><small>o TikTok não relê o link; ligue na aba Publicar</small></div></div>`
      : fid ? `<div class="ct-feedok">${ic('refresh')}<div><b>Feed no TikTok · ${fLabel}</b><small>${changes ? `${ctPlural(changes, 'mudança entra', 'mudanças entram')} na próxima leitura` : 'tudo em dia no TikTok'}</small></div></div>`
      : `<button class="btn primary ct-send" id="feedTop" ${STATUS.tiktok ? '' : 'disabled'}>${ic('link')}${fm ? 'Cadastrar o feed no TikTok' : 'Passar para feed'}</button>`}
      <span class="ct-lbl">Link do feed${tip(feedHint)}</span>
      <div class="ct-copy"><span class="mono">${esc((cat.feed_url || '').replace(/^https?:\/\//, ''))}</span><button class="btn sm" data-copy="${esc(cat.feed_url || '')}">${ic('copy')}Copiar</button></div>
      ${ctFeedLine(fr)}
      <div class="ct-two"><a class="btn sm" href="/api/catalogs/${enc}/export.csv">${ic('file')}Planilha TikTok</a><button class="btn sm" data-tab="importar">${ic('upload')}Importar</button></div></section>
  </div>
  <nav class="ct-tabs" role="tablist">${TABS.map(([k, l, i, n]) => `<button role="tab" aria-selected="${st.tab === k}" class="${st.tab === k ? 'on' : ''}" data-tab="${k}">${ic(i)}${l}${n != null ? `<span class="mono">${num(n)}</span>` : ''}</button>`).join('')}</nav>`;

  /* ---- Produtos ---- */
  const groups = iss.groups || [];
  const actLabel = { photo: ['Trocar fotos', 'image'], brand: ['Preencher marca', 'pencil'], price: ['Corrigir preços', 'pencil'], edit: ['Ver e corrigir', 'pencil'] };
  const issuePanel = () => (groups.length && !st.issue ? `<section class="ct-need"><div class="ct-nh"><b>${ctPlural(iss.products_with_issues, 'produto precisa', 'produtos precisam')} de você</b><span class="small faint">agrupados pelo problema, do maior para o menor</span>
      <button class="btn sm ghost" data-f2="invalid">${ic('search')}Ver só os com erro</button></div>
    <div class="ct-ngrid">${groups.slice(0, 3).map((g) => `<div class="ct-ng ${g.kind}"><div class="ct-ngt">${ic(g.kind === 'warning' ? 'alert' : 'error')}<b>${esc(g.label)}</b>${tip(g.rejected ? 'O TikTok reprovou estes produtos. Corrija e envie de novo.' : g.kind === 'error' ? 'Produtos com erro não vão ao TikTok nem ao link de feed.' : 'Avisos não impedem o envio, mas o TikTok pode reprovar.')}</div>
      <span class="small muted">${ctPlural(g.count, 'produto', 'produtos')} ${g.rejected ? 'reprovados pelo TikTok' : g.kind === 'error' ? 'com erro · não vão ao TikTok' : 'com aviso'}</span>
      <button class="btn sm" data-fix="${esc(g.key)}" data-act="${g.action}">${ic(actLabel[g.action][1])}${actLabel[g.action][0]}</button></div>`).join('')}</div></section>` : '');
  const priceCell = (d) => (d.sale_price != null ? `<s>${money(d.price, cur)}</s><b>${money(d.sale_price, cur)}</b>` : d.price != null ? `<b>${money(d.price, cur)}</b>` : '—');
  const okChip = (p) => (p.valid ? (p.issues?.warnings?.length ? pill('warn', ctPlural(p.issues.warnings.length, 'aviso', 'avisos')) : pill('ok', 'válido')) : pill('err', 'com erro'));
  const rvCell = (p) => { const k = p.review_status || (p.sent_at ? 'sent' : 'not_sent'), [c, l] = k === 'not_sent' && cat.feed_mode ? ['', 'esperando leitura'] : CT_RV[k] || ['', k]; return `<span class="ct-rv"><i class="${c}"></i>${l}</span>`; };
  const stockCell = (d) => (d.availability === 'out of stock' ? '<span class="err-t">Esgotado</span>' : CT_AVAIL.find((a) => a[0] === d.availability)?.[1] || 'Em estoque');
  const counts = { '': cat.products, valid: cat.valid, invalid: cat.invalid, unsent: changes };
  const activeIssue = st.issue ? groups.find((g) => g.key === st.issue) : null;
  const productsTab = () => `${issuePanel()}
    ${st.issue || st.skus ? `<div class="ct-active">${ic('search')}<span>Mostrando: <b>${st.issue ? esc(activeIssue?.label || 'produtos com esse problema') : `${ctPlural(st.skus.length, 'produto', 'produtos')} do conjunto`}</b></span>${activeIssue?.action === 'brand' ? `<button class="btn sm primary" data-act="brand" data-fix="${esc(st.issue)}">${ic('pencil')}Preencher marca de todos</button>` : ''}<button class="btn sm ghost" id="clrIssue">${ic('x')}Mostrar todos</button></div>` : ''}
    <div class="toolbar ct-ptb">${seg('ctPf', [['', 'Todos'], ['valid', 'Válidos'], ['invalid', 'Com erro'], ...(!local ? [['unsent', cat.feed_mode ? 'Esperando leitura' : 'Não enviados']] : [])].map(([k, l]) => [k, `${l} <small>${num(counts[k])}</small>`]), st.filter)}
      <div class="search">${ic('search')}<input id="pq" placeholder="Buscar nome ou SKU" value="${esc(st.q)}"></div>
      ${!local ? `<label class="ct-sel">${ic('shield')}TikTok:<select id="ctRv"><option value="">todos</option>${Object.entries(CT_RV).map(([k, [, l]]) => `<option value="${k}" ${st.review === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}
      <div class="push row">${seg('ctV', [['1', ic('painel')], ['0', ic('menu')]], st.grid ? '1' : '0')}<button class="btn primary" id="padd">${ic('plus')}Produto</button></div></div>
    ${list.items.length ? (st.grid ? `<div class="ct-pgrid">${list.items.map((p) => { const d = p.data, [todo, btn] = ctTodo(p); return `<article class="ct-pc ${st.sel.includes(p.sku_id) ? 'sel' : ''}" data-edit="${esc(p.sku_id)}" tabindex="0">
        <label class="ct-pck" data-stop><input type="checkbox" data-sku="${esc(p.sku_id)}" ${st.sel.includes(p.sku_id) ? 'checked' : ''} aria-label="Marcar"></label>
        <div class="ct-pimg">${d.image_link ? `<img src="${esc(d.image_link)}" alt="" loading="lazy" data-err="remove">` : ''}${ic('image', 'lg')}</div>
        <div class="ct-pb"><b>${esc(d.title || '(sem título)')}</b><span class="ct-price">${priceCell(d)}</span><span class="mono small faint">${esc(p.sku_id)}</span><div class="row">${okChip(p)}${local ? '' : rvCell(p)}</div>
        ${btn || todo !== 'Tudo certo' ? `<span class="small ${btn ? 'err-t' : 'muted'}">${esc(todo)}</span>` : ''}</div></article>`; }).join('')}</div>`
      : `<div class="ct-tblw"><table class="ct-t"><thead><tr><th><input type="checkbox" id="pall" aria-label="Marcar todos"></th><th>Produto</th><th>Preço</th><th>Estoque</th><th>Situação</th>${local ? '' : '<th>TikTok</th>'}<th>O que fazer</th></tr></thead><tbody>
      ${list.items.map((p) => { const d = p.data, [todo, btn, act] = ctTodo(p); return `<tr class="${st.sel.includes(p.sku_id) ? 'sel' : ''}" data-row="${esc(p.sku_id)}"><td><input type="checkbox" data-sku="${esc(p.sku_id)}" ${st.sel.includes(p.sku_id) ? 'checked' : ''} aria-label="Marcar"></td>
        <td><button class="ct-pn" data-edit="${esc(p.sku_id)}"><span class="ct-th">${d.image_link ? `<img src="${esc(d.image_link)}" alt="" loading="lazy" data-err="remove">` : ''}${ic('image')}</span><span><b>${esc(d.title || '(sem título)')}</b><small class="mono">${esc(p.sku_id)}<span>${d.brand ? esc(d.brand) : 'sem marca'}</span></small></span></button></td>
        <td class="ct-price mono">${priceCell(d)}</td><td>${stockCell(d)}</td><td>${okChip(p)}</td>${local ? '' : `<td>${rvCell(p)}</td>`}
        <td><div class="ct-todo"><span class="${btn ? '' : 'faint'}" title="${esc(todo)}">${esc(todo)}</span>${btn ? `<button class="btn sm" data-todo="${esc(p.sku_id)}" data-act="${act}">${btn}</button>` : ''}</div></td></tr>`; }).join('')}</tbody></table></div>`)
      : `<div class="ct-tblw">${emptyState('package', st.q || st.filter || st.review || st.issue ? 'Nada com esse filtro' : 'Nenhum produto ainda', st.q || st.filter || st.review || st.issue ? 'Mude o filtro ou a busca.' : 'Importe a planilha ou o link de produtos da loja.', st.q || st.filter || st.review || st.issue ? '' : `<button class="btn primary" data-tab="importar">${ic('upload')}Importar produtos</button>`)}</div>`}
    <div class="ct-pag"><span class="mono small faint">${list.total ? `${num(st.page * PAGE + 1)}–${num(Math.min(list.total, (st.page + 1) * PAGE))} de ${num(list.total)}` : '0 produtos'}</span>
      ${pages > 1 ? `<div class="row"><button class="btn sm icon" id="pprev" ${st.page ? '' : 'disabled'} aria-label="Página anterior">${ic('back')}</button><span class="mono small">${st.page + 1} / ${pages}</span><button class="btn sm icon" id="pnext" ${st.page + 1 < pages ? '' : 'disabled'} aria-label="Próxima página">${ic('chevron')}</button></div>` : ''}</div>
    <div class="ct-bulk" id="bulk" role="toolbar"><span class="ct-bn" id="bulkn"></span><span class="small muted">marcados</span>
      ${!local ? `<button class="btn sm" id="pset">${ic('catalogos')}Criar conjunto</button>` : ''}<button class="btn sm" id="pfield">${ic('pencil')}Editar campo</button><button class="btn sm danger" id="pdel">${ic('trash')}Remover</button><button class="btn sm ghost icon" id="pnone" aria-label="Desmarcar">${ic('x')}</button></div>`;

  /* ---- Conjuntos ---- */
  const setsTab = () => `<div class="ct-sets">${sets.map((s) => { const skus = s.conditions?.conditions?.[0]?.values || []; return `<article class="ct-set" data-set="${esc(s.product_set_id)}">
      <div class="ct-seth"><div class="ct-sthumbs" data-sthumbs="${esc(skus.slice(0, 4).join(','))}">${'<span></span>'.repeat(Math.min(4, Math.max(1, skus.length)))}</div><button class="btn sm ghost icon" data-setmenu="${esc(s.product_set_id)}" aria-label="Mais">${ic('menu')}</button></div>
      <b>${esc(s.name)}</b><span class="small muted">${ctPlural(skus.length, 'produto', 'produtos')}</span><span class="ct-rule">${ic('search')}SKU é um de ${num(skus.length)}</span>
      <div class="ct-setf"><button class="btn sm" data-copy="${esc(s.product_set_id)}">${ic('copy')}Copiar ID</button><button class="btn sm ghost" data-setview="${esc(s.product_set_id)}">${ic('eye')}Ver produtos</button></div></article>`; }).join('')}
    <article class="ct-set new"><b class="ct-snh">${ic('plus')}Novo conjunto${tip('Conjunto de produtos é o grupo que o anúncio de catálogo mostra. Só existe em catálogo ligado a um Business Center.')}</b>
      ${local ? `<p class="small muted">Ligue o catálogo ao TikTok na aba Publicar para criar conjuntos.</p><button class="btn" data-tab="publicar">${ic('upload')}Ir para Publicar</button>`
      : `${field('Nome', '<input id="setName" autocomplete="off">')}<div class="ct-snsel">${st.sel.length ? `${ctPlural(st.sel.length, 'produto marcado', 'produtos marcados')}` : '<span class="faint">Marque os produtos na aba Produtos</span>'}</div>
        <button class="btn primary" id="setCreate" ${st.sel.length ? '' : 'disabled'}>${ic('catalogos')}Criar no TikTok</button>`}</article></div>
    ${sets.length ? '' : `<p class="small faint ct-hint">Nenhum conjunto ainda.</p>`}`;

  /* ---- Importar ---- */
  const lastRep = ROUTES.catalogos.lastReport?.id === id ? ROUTES.catalogos.lastReport : null;
  /* ---- Feed da loja: o Kardume relê sozinho ---- */
  const sf = cat.store_feed_status, sfOn = !!cat.store_feed_url;
  const sfEvery = [[15, '15 min'], [60, '1 hora'], [360, '6 horas'], [1440, '1 dia']];
  const sfState = () => !sfOn ? '' : !sf ? `<span class="small faint">${ic('clock')}Primeira leitura em instantes.</span>`
    : sf.ok ? `<span class="small"><span class="ok-t">${ic('check')}Lido ${ctAgo(sf.at)}</span> · ${num(sf.received)} no feed · ${sf.changed ? `${ctPlural(sf.changed, 'mudou', 'mudaram')}` : 'nada mudou'}${sf.out_of_stock ? ` · ${num(sf.out_of_stock)} fora de estoque` : ''}${sf.invalid ? ` · <span class="warn-t">${num(sf.invalid)} com erro</span>` : ''}</span>`
    : `<span class="small err-t">${ic('alert')}Não conseguimos ler ${ctAgo(sf.at)}: ${esc(sf.error)}. Os produtos ficam como estavam.</span>`;
  const storeFeedBox = () => `<section class="ct-box ct-sfeed"><div class="ct-sfh"><span class="ct-pi">${ic('refresh')}</span><div><b>Feed da loja · automático</b><small>O Kardume relê o link sozinho${local ? '' : ' e o TikTok recebe pelo feed do catálogo'}. Quem sair do feed fica fora de estoque.</small></div>${sfOn ? pill('ok', 'ligado') : pill('', 'desligado')}</div>
      <div class="ct-sfrow">${field('Link do feed da loja', `<input id="sfUrl" type="url" autocomplete="off" placeholder="https://sualoja.com/feed.xml" value="${esc(cat.store_feed_url || '')}">`, 'Feed XML do Google Shopping (Shopify, Nuvemshop, Yampi, WooCommerce), CSV ou Google Planilhas aberto para leitura.')}
        ${field('Reler a cada', seg('sfEvery', sfEvery, cat.store_feed_every_min || 60))}</div>
      <div class="ct-sfst">${sfState()}</div>
      <div class="row"><button class="btn primary" id="sfSave">${ic('check')}${sfOn ? 'Salvar' : 'Ligar'}</button>${sfOn ? `<button class="btn" id="sfRead">${ic('refresh')}Ler agora</button><button class="btn ghost" id="sfOff">Desligar</button>` : ''}</div></section>`;
  const importTab = () => `${storeFeedBox()}<div class="ct-imp"><section class="ct-box"><h2>Importar produtos${tip('Colunas do TikTok (sku_id, title, price, image_link…) ou em português (código, nome, preço, imagem…). Preço pode vir como 199,90 · R$ 1.299,90 · 199.90 BRL.')}</h2>
      <label class="ct-drop" id="drop" tabindex="0">${ic('upload', 'xl')}<b>Solte o arquivo aqui ou clique para escolher</b><span class="small faint">CSV, TSV, XML do Google Shopping ou JSON</span>
        <input type="file" id="pfile" accept=".csv,.tsv,.txt,.xml,.json,text/csv,text/xml" hidden></label>
      <div class="ct-file" id="fcard" hidden></div>
      <div class="ct-or"><span>ou cole um link</span></div>
      ${field('Link da planilha ou do feed da loja', '<div class="ct-linkw"><input id="purl" type="url" autocomplete="off"><span class="ct-ltype" id="ltype" hidden></span></div>', 'Google Planilhas aberto para leitura, CSV ou feed XML da loja.')}
      <div class="fld"><label>O que fazer com o que já existe</label><div class="ct-where ct-mode" role="radiogroup">
        <button type="button" role="radio" class="on" aria-checked="true" data-mode="upsert"><b>Atualizar e acrescentar</b><small>Pelo SKU. Nada é apagado.</small><i></i></button>
        <button type="button" role="radio" aria-checked="false" data-mode="replace"><b>Substituir tudo</b><small>Quem não está no arquivo sai.</small><i></i></button></div>
        <div class="ct-warn" id="repWarn" hidden>${ic('alert')}<span id="repTxt">Os produtos que não estiverem no arquivo saem do catálogo (hoje são <b>${num(cat.products)}</b>).</span></div></div>
      <div class="ct-impf"><button class="btn primary" id="pimport">${ic('upload')}Importar</button><a class="btn" href="/api/catalogs/template.csv?currency=${esc(cur)}">${ic('download')}Planilha modelo</a></div></section>
    <section class="ct-box ct-rep" id="report">${lastRep ? repHtml(lastRep.r) : `<div class="ct-repe">${ic('file', 'lg')}<b>O relatório aparece aqui</b><span class="small muted">Linhas lidas, produtos salvos e o que precisa de correção.</span></div>`}</section></div>
    <section class="ct-box ct-map" id="colmap" hidden></section>`;
  function repHtml(rep) {
    const pct = rep.saved ? Math.round((rep.valid / rep.saved) * 100) : 0;
    return `<div class="ct-reph">${ic('check')}<b>Importação concluída</b><span class="small faint">${ctAgo(ROUTES.catalogos.lastReport?.at)}</span></div>
      <div class="ct-repn">${ctRing([[rep.valid, 'ok'], [rep.invalid, 'err']], rep.saved, `${pct}%`, 84)}<dl><div><dt>Linhas</dt><dd>${num(rep.received)}</dd></div><div><dt>Salvos</dt><dd>${num(rep.saved)}</dd></div><div><dt>Válidos</dt><dd class="ok-t">${num(rep.valid)}</dd></div><div><dt>Com erro</dt><dd class="${rep.invalid ? 'err-t' : ''}">${num(rep.invalid)}</dd></div></dl></div>
      <div class="ct-repc">${rep.duplicates.length ? `<span class="pill warn" title="${esc(rep.duplicates.slice(0, 30).join(', '))}"><i></i>${ctPlural(rep.duplicates.length, 'SKU repetido', 'SKUs repetidos')} · ficou a última linha</span>` : ''}${rep.ignored_columns.length ? `<span class="pill"><i></i>ignoradas: ${esc(rep.ignored_columns.slice(0, 6).join(', '))}</span>` : ''}</div>
      ${rep.errors.length ? `<span class="ct-lbl">Erros por linha</span><ul class="ct-errs">${rep.errors.slice(0, 8).map((x) => `<li><span class="mono">linha ${x.line}</span><b class="mono">${esc(x.sku_id || '—')}</b><span>${esc(x.errors.join('; '))}</span></li>`).join('')}</ul>` : ''}
      <div class="row">${rep.invalid ? `<button class="btn sm" data-goerr>${ic('search')}Ver os ${num(rep.invalid)} com erro</button>` : ''}<button class="btn sm ghost" data-goall>${ic('chevron')}Ver produtos</button></div>`;
  }

  /* ---- Meta (Facebook e Instagram): o mesmo catálogo, por feed no formato da Meta ---- */
  const mEvery = cat.meta_feed_every || 'HOURLY', mOn = !!cat.meta_catalog_id, mOff = mOn && mEvery === 'OFF', mfs = cat.meta_feed_status || {}, mrs = cat.meta_review_summary;
  const mLabel = mEvery === 'DAILY' ? `uma vez por dia às ${String(cat.meta_feed_hour ?? 3).padStart(2, '0')}h` : 'de hora em hora';
  const metaBox = () => `<section class="ct-box ct-tkfeed ct-mfeed" id="ctMeta"><div class="ct-pbh"><span class="ct-pi m">M</span><b>Feed na Meta</b>${tip('O mesmo catálogo, no formato da Meta (Facebook e Instagram): a Meta relê o link do Kardume e o catálogo lá fica igual ao feed. Nada é enviado produto a produto.')}</div>
    ${!mOn ? `<p class="small faint"><span class="spin"></span>Lendo os portfólios da Meta…</p>`
    : `${mOff ? pill('', 'parado') : cat.meta_feed_id ? pill('ok', `cadastrado · ${mLabel}`) : mfs.error ? pill('err', 'não cadastrado') : pill('', 'aguardando')}
      ${mfs.error && !cat.meta_feed_id ? `<p class="small err-t">${ic('alert')}A Meta recusou o feed: ${esc(mfs.error)}</p>` : ''}
      ${mOff ? '<p class="small muted">A Meta não relê o link agora. Os produtos lá ficam como estavam na última leitura.</p>' : ''}
      ${!cat.meta_feed_id && !mOff && !mfs.error ? `<p class="small muted">${cat.valid ? 'O feed está sendo cadastrado na Meta.' : 'O feed é cadastrado na Meta no primeiro produto válido.'}</p>` : ''}
      ${mrs ? `<div class="ct-mrev">${[['approved', 'ok', 'aprovados'], ['processing', 'mid', 'em análise'], ['outdated', 'mid', 'desatualizados'], ['rejected', 'err', 'reprovados'], ['not_read', 'off', 'esperando leitura']].filter(([k]) => mrs[k] || k === 'approved').map(([k, c, l]) => `<span><i class="${c}"></i><b>${num(mrs[k] || 0)}</b>${l}</span>`).join('')}</div>
        <span class="small faint">${ic('clock')}conferido ${ctAgo(cat.meta_review_checked_at)}</span>` : ''}
      ${mrs?.problems?.length ? `<ul class="ct-mprob">${mrs.problems.slice(0, 4).map((p) => `<li><b class="mono">${esc(p.sku_id)}</b><span>${esc(p.title || '')}</span><small class="err-t">${esc((p.reasons || []).join('; ') || 'reprovado, sem motivo informado')}</small></li>`).join('')}</ul>${mrs.problems.length > 4 ? `<span class="small faint">e mais ${mrs.problems.length - 4} reprovado(s)</span>` : ''}` : ''}
      <div class="ct-copy"><span class="mono">${esc((cat.meta_feed_url || '').replace(/^https?:\/\//, ''))}</span><button class="btn sm" data-copy="${esc(cat.meta_feed_url || '')}">${ic('copy')}Copiar</button></div>
      <div class="ct-fsched"><span class="ct-lbl">A Meta relê</span>${seg('mfEvery', [['HOURLY', 'Hora em hora'], ['DAILY', 'Diário'], ['OFF', 'Parado']], mEvery)}
        <label class="ct-fsh" ${mEvery === 'DAILY' ? '' : 'hidden'}><span class="small">às</span><select id="mfHour" aria-label="Hora da leitura da Meta">${Array.from({ length: 24 }, (_, h) => `<option value="${h}"${h === Number(cat.meta_feed_hour ?? 3) ? ' selected' : ''}>${String(h).padStart(2, '0')}h</option>`).join('')}</select><span class="small faint">horário de Brasília</span></label>
        <button class="btn sm" id="mfSave" disabled>${ic('check')}Salvar</button></div>
      <div class="ct-mpx" id="mPx"><span class="ct-lbl">Pixel do catálogo na Meta</span><p class="small faint"><span class="spin"></span>Lendo…</p></div>
      <div class="ct-pbf">${!cat.meta_feed_id && !mOff ? `<button class="btn primary" id="mfEnsure">${ic('link')}Cadastrar o feed na Meta</button>` : ''}<button class="btn" id="mReview">${ic('refresh')}Conferir aprovação</button></div>`}
  </section>`;

  /* ---- Publicar ---- */
  const up = (rs?.uploads || []).filter((u) => u.status || u.error).slice(-1)[0];
  const publishTab = () => `<div class="ct-pnums"><div><span>Válidos</span><b>${num(cat.valid)}</b></div><div><span>Com erro</span><b class="${cat.invalid ? 'err-t' : ''}">${num(cat.invalid)}</b></div>${!local ? `<div><span>${fm ? 'Já lidos pelo TikTok' : 'Enviados pela API'}</span><b>${num(cat.sent)}</b></div><div><span>Disponíveis</span><b class="ok-t">${num(rs?.approved || 0)}</b></div>` : ''}<div><span>Moeda</span><b>${esc(cur)}</b></div></div>
    ${local ? `<section class="ct-box ct-link"><div><span class="ct-lbl">Catálogo só no console</span><b>Ligar ao TikTok e enviar</b></div>
      ${STATUS.tiktok && conns.bcs.length ? `${field('Business Center', `<select id="pushbc">${conns.bcs.map((b) => `<option value="${b.bc_id}">${esc(b.name)}</option>`).join('')}</select>`)}
        ${field('Catálogo no TikTok', `${seg('pushmode', [['new', 'Criar um novo'], ['old', 'Usar um existente']], 'new')}<input id="pushcat" class="mono" hidden aria-label="ID do catálogo no TikTok">`, 'Use um existente se o catálogo já foi criado no TikTok Ads Manager.')}
        <p class="small muted">O Kardume cria o catálogo no Business Center e cadastra lá o link de feed: o TikTok lê os ${num(cat.valid)} produtos válidos e relê de hora em hora. Usando um existente, os produtos dele passam a ser os do feed.</p>
        <button class="btn primary" id="push" ${cat.valid ? '' : 'disabled'}>${ic('link')}Ligar ao TikTok</button>`
      : `<p class="small muted">${STATUS.tiktok ? 'Conecte um login do TikTok com Business Center em Conexões.' : 'Disponível quando o app do TikTok estiver configurado. Até lá, use o link de feed ou a planilha.'}</p>`}</section>` : ''}
    ${!local && STATUS.tiktok ? `<section class="ct-box ct-pxbox" id="ctPx"><p class="small faint"><span class="spin"></span>Lendo os pixels do catálogo no TikTok…</p></section>` : ''}
    <div class="ct-pub">${!local ? `<section class="ct-box ct-tkfeed"><div class="ct-pbh"><span class="ct-pi">${ic('refresh')}</span><b>Feed no TikTok</b>${tip('O catálogo no TikTok é configurado pelo link de feed do Kardume: o TikTok relê de hora em hora e o catálogo lá fica igual ao feed (quem sai do feed sai de lá). Nada é enviado produto a produto.')}</div>
        ${fOff ? `${pill('', 'parado')}<p class="small muted">O TikTok não relê o link agora. Os produtos lá ficam como estavam na última leitura; o que mudar aqui só chega quando você ligar de novo.</p>`
        : fid ? `${pill('ok', `cadastrado · ${fLabel}`)}
          <div class="ct-pring">${ctRing([[cat.sent, 'ok']], Math.max(1, cat.valid), `${cat.valid ? Math.round((cat.sent / cat.valid) * 100) : 0}%`, 72)}<span><b class="mono">${num(cat.sent)}</b> de <b class="mono">${num(cat.valid)}</b> válidos já lidos pelo TikTok<small>${changes ? `${ctPlural(changes, 'mudança entra', 'mudanças entram')} na próxima leitura` : 'tudo em dia'}${fst.next_update_time ? ` · próxima leitura ${esc(String(fst.next_update_time))}` : ''}</small></span></div>`
        : fst.error ? `${pill('err', 'não cadastrado')}<p class="small err-t">${ic('alert')}O TikTok recusou o cadastro do feed: ${esc(fst.error)}</p>`
        : fm ? `${pill('', 'aguardando')}<p class="small muted">${cat.valid ? 'O feed está sendo cadastrado no TikTok.' : 'O feed é cadastrado no TikTok assim que o catálogo tiver o primeiro produto válido.'}</p>`
        : `${pill('warn', 'recebia pela API')}<p class="small muted">Este catálogo recebeu os produtos pela API. Passe para feed: o TikTok passa a reler o link do Kardume de hora em hora e o catálogo lá fica igual ao feed.</p>`}
        <div class="ct-copy"><span class="mono">${esc((cat.feed_url || '').replace(/^https?:\/\//, ''))}</span><button class="btn sm" data-copy="${esc(cat.feed_url || '')}">${ic('copy')}Copiar</button></div>
        ${fm && STATUS.tiktok && (fid || fOff) ? `<div class="ct-fsched"><span class="ct-lbl">O TikTok relê</span>${seg('fsEvery', [['HOURLY', 'Hora em hora'], ['DAILY', 'Diário'], ['OFF', 'Parado']], fEvery)}
          <label class="ct-fsh" ${fEvery === 'DAILY' ? '' : 'hidden'}><span class="small">às</span><select id="fsHour" aria-label="Hora da leitura">${Array.from({ length: 24 }, (_, h) => `<option value="${h}"${h === Number(cat.tiktok_feed_hour ?? 3) ? ' selected' : ''}>${String(h).padStart(2, '0')}h</option>`).join('')}</select><span class="small faint">horário de Brasília</span></label>
          <button class="btn sm" id="fsSave" disabled>${ic('check')}Salvar</button></div>` : ''}
        ${!fid && !fOff && STATUS.tiktok && (fst.error || !fm || cat.valid) ? `<div class="ct-pbf"><button class="btn primary" id="feedApi">${ic('link')}${fm ? 'Cadastrar o feed no TikTok' : 'Passar para feed'}</button></div>` : ''}
        ${ctFeedReads(fr)}</section>` : ''}
      ${local ? `<section class="ct-box"><div class="ct-pbh"><span class="ct-pi">${ic('link')}</span><b>Pelo link de feed</b>${tip('O TikTok relê o link sozinho todo dia: o que você mudar aqui chega lá no dia seguinte. Só produtos válidos entram.')}</div>
        <span class="pill"><i></i>cadastro à mão</span>
        <div class="ct-copy"><span class="mono">${esc((cat.feed_url || '').replace(/^https?:\/\//, ''))}</span><button class="btn sm primary" data-copy="${esc(cat.feed_url || '')}">${ic('copy')}Copiar</button></div>
        <ol class="ct-psteps"><li><i>1</i>Abra Ferramentas → Catálogos no TikTok Ads Manager</li><li><i>2</i>Crie ou abra um catálogo de e-commerce em ${esc(cur)}</li><li><i>3</i>Adicionar produtos → Feed de dados: cole o link e escolha de hora em hora</li></ol>
        ${ctFeedReads(fr)}</section>` : ''}
      ${metaBox()}
      <section class="ct-box"><div class="ct-pbh"><span class="ct-pi">${ic('file')}</span><b>Pela planilha</b>${tip('Bom para mandar uma vez, sem conectar o BC.')}</div>
        <span class="pill"><i></i>envio manual</span>
        <div class="ct-fileb"><span class="ct-csv">CSV</span><div><b>${esc(cat.name.toLowerCase().replace(/[^\w]+/g, '-'))}-tiktok.csv</b><small class="mono">${ctPlural(cat.valid, 'produto', 'produtos')} · modelo do TikTok</small></div></div>
        <p class="small muted">No Catalog Manager, use <b>Adicionar produtos → Planilha</b> com este arquivo.</p>
        <a class="btn ct-pbtn" href="/api/catalogs/${enc}/export.csv">${ic('download')}Baixar planilha TikTok</a></section></div>`;

  /* ---- Configurações ---- */
  const configTab = () => `<div class="ct-cfg"><section class="ct-box"><h2>Catálogo</h2>
      ${field('Nome', `<input id="ename" value="${esc(cat.name)}">`)}
      <div class="ct-two2">${field('Moeda', `${seg('ecur', [...CT_CUR, ...(CT_CUR.includes(cur) ? [] : [cur])].map((c) => [c, c]), cur)}`)}
        ${field('País', `<select id="ereg">${CT_COUNTRIES.map(([c, n]) => `<option value="${c}" ${cat.region === c ? 'selected' : ''}>${c} · ${n}</option>`).join('')}${CT_COUNTRIES.some((c) => c[0] === cat.region) ? '' : `<option value="${esc(cat.region || '')}" selected>${esc(cat.region || '')}</option>`}</select>`)}</div>
      <div class="fld"><label>Categoria padrão do Google${tip('Produtos sem categoria própria herdam esta, no envio pela API, no feed e na planilha. Ajuda o TikTok a entregar melhor.')}</label>
        <div class="ct-gcard" id="gcard"></div><input id="egcat" type="hidden" value="${esc(cat.google_category || '')}">
        <span class="small faint ct-gcnt">${ic('package')}<b class="mono">${num(cnt.inherit_category ?? 0)}</b> produtos usam esta categoria · ${num(cat.products - (cnt.inherit_category ?? 0))} têm a própria</span></div>
      <div class="ct-cfgf"><button class="btn primary" id="esave">${ic('check')}Salvar</button>${!local ? `<span class="small warn-t" id="gwarn" hidden>${ic('alert')}Mudou a categoria? Envie de novo para o TikTok receber.</span>` : ''}</div></section>
    <section class="ct-box ct-danger"><h2>${ic('alert')}Zona de cuidado</h2>
      <div class="ct-dz"><div><b>Trocar link do feed${tip('O link antigo para de funcionar na hora. Troque também no TikTok.')}</b><small>use se o link vazou</small></div><button class="btn sm" id="rotate">${ic('refresh')}Trocar</button></div>
      <div class="ct-dz"><div><b>Remover catálogo${tip('Apaga o catálogo e os produtos só do Kardume. No TikTok nada muda.')}</b><small>${ctPlural(cat.products, 'produto', 'produtos')}, só daqui</small></div><button class="btn sm danger" id="delCat">${ic('trash')}Remover</button></div>
      <div class="ct-delbox" id="delBox" hidden>${field(`Para confirmar, digite <b class="mono">${esc(cat.name)}</b>`, '<input id="delName" autocomplete="off">')}<div class="row"><button class="btn sm ghost" id="delNo">Cancelar</button><button class="btn sm danger" id="delYes" disabled>Remover de vez</button></div></div></section></div>`;

  const body = { produtos: productsTab, conjuntos: setsTab, importar: importTab, publicar: publishTab, config: configTab }[st.tab] || productsTab;
  view().innerHTML = `${top}<div class="ct-tabbody">${body()}</div>`;

  /* ---- ações comuns ---- */
  const again = () => catalogPage(id);
  $$('[data-tab]').forEach((b) => (b.onclick = () => { st.tab = b.dataset.tab; again(); }));
  $$('[data-copy]').forEach((el) => (el.onclick = (e) => { e.stopPropagation(); copy(el.dataset.copy); }));
  $$('[data-rv]').forEach((b) => (b.onclick = () => { st.review = st.review === b.dataset.rv ? '' : b.dataset.rv; st.tab = 'produtos'; st.page = 0; again(); }));
  $$('[data-f2]').forEach((b) => (b.onclick = () => { st.filter = st.filter === b.dataset.f2 ? '' : b.dataset.f2; st.issue = ''; st.skus = null; st.tab = 'produtos'; st.page = 0; again(); }));
  const doPush = async (body2 = {}) => { const r = await api('POST', `/api/catalogs/${enc}/push`, body2); toast(r.feed?.feed_id ? 'Catálogo ligado ao TikTok: o feed é relido de hora em hora' : 'Catálogo ligado ao TikTok: o feed é cadastrado no primeiro produto válido', 6000); return r; };
  // cadastra o feed no TikTok (catálogo novo) ou passa o catálogo antigo, que recebia pela API, para feed
  const doFeed = async (btn) => {
    if (!cat.feed_mode && !(await confirmBox('Passar este catálogo para feed?', 'O TikTok passa a reler o link do Kardume de hora em hora e o catálogo lá fica igual ao feed: produto que não estiver no Kardume sai do catálogo no TikTok.', 'Passar para feed'))) return;
    run(btn, async () => { const r = await api('POST', `/api/catalogs/${enc}/feed`, {}); toast(r.waiting ? 'O feed é cadastrado no primeiro produto válido' : 'Feed cadastrado no TikTok: relê de hora em hora', 6000); again(); });
  };
  $('#feedTop') && ($('#feedTop').onclick = (e) => doFeed(e.currentTarget));
  const doReview = async () => { const r = await api('POST', `/api/catalogs/${enc}/review`); AR[id] = Date.now(); toast(`${r.approved} disponíveis, ${r.processing} em análise, ${r.rejected} reprovados`); again(); };
  $('#review2') && ($('#review2').onclick = (e) => run(e.currentTarget, doReview));
  $('#ctMore').onclick = async (e) => {
    const k = await ctMenu(e.currentTarget, [['feed', 'link', 'Copiar link do feed'], ['csv', 'download', 'Baixar planilha TikTok'], ['rotate', 'refresh', 'Trocar link do feed'], ['del', 'trash', 'Remover catálogo', true]]);
    if (k === 'feed') copy(cat.feed_url || '');
    if (k === 'csv') location.href = `/api/catalogs/${enc}/export.csv`;
    if (k === 'rotate' || k === 'del') { st.tab = 'config'; await again(); if (k === 'del') $('#delCat')?.click(); else $('#rotate')?.click(); }
  };

  /* ---- Produtos ---- */
  if (st.tab === 'produtos') {
    $('#ctPf').addEventListener('change', () => { st.filter = segValue($('#ctPf')); st.page = 0; again(); });
    $('#ctV').addEventListener('change', () => { st.grid = segValue($('#ctV')) === '1'; again(); });
    $('#ctRv') && ($('#ctRv').onchange = (e) => { st.review = e.target.value; st.page = 0; again(); });
    $('#pq').onchange = (e) => { st.q = e.target.value.trim(); st.page = 0; again(); };
    $('#clrIssue') && ($('#clrIssue').onclick = () => { st.issue = ''; st.skus = null; st.page = 0; again(); });
    $('#pprev') && ($('#pprev').onclick = () => { st.page--; again(); });
    $('#pnext') && ($('#pnext').onclick = () => { st.page++; again(); });
    const bulk = () => {
      const n = st.sel.length; $('#bulk').classList.toggle('on', n > 0); $('#bulkn').textContent = num(n);
      $$('[data-sku]').forEach((c) => { c.checked = st.sel.includes(c.dataset.sku); c.closest('tr, .ct-pc')?.classList.toggle('sel', c.checked); });
      if ($('#pall')) { const all = $$('[data-sku]'); $('#pall').checked = all.length && all.every((c) => c.checked); }
    };
    $$('[data-sku]').forEach((c) => (c.onchange = () => { st.sel = c.checked ? [...new Set([...st.sel, c.dataset.sku])] : st.sel.filter((x) => x !== c.dataset.sku); bulk(); }));
    $('#pall') && ($('#pall').onchange = (e) => { const page = $$('[data-sku]').map((c) => c.dataset.sku); st.sel = e.target.checked ? [...new Set([...st.sel, ...page])] : st.sel.filter((x) => !page.includes(x)); bulk(); });
    $('#pnone').onclick = () => { st.sel = []; bulk(); };
    bulk();
    $('#pdel').onclick = async (e) => {
      const b = e.currentTarget, s = [...st.sel];
      if (!(await confirmBox(`Remover ${ctPlural(s.length, 'produto', 'produtos')}?`, 'Eles saem do catálogo no Kardume e do link de feed. Para tirar do TikTok, envie de novo depois.', 'Remover', true))) return;
      run(b, async () => { await api('POST', `/api/catalogs/${enc}/products/delete`, { sku_ids: s }); st.sel = []; toast('Produtos removidos'); again(); });
    };
    $('#pset') && ($('#pset').onclick = () => { st.tab = 'conjuntos'; again().then(() => $('#setName')?.focus()); });
    $('#pfield').onclick = () => bulkEdit([...st.sel]);
    $$('[data-fix]').forEach((b) => (b.onclick = () => {
      if (b.dataset.act === 'brand') return bulkBrand(b.dataset.fix);
      st.issue = b.dataset.fix; st.skus = null; st.filter = ''; st.review = ''; st.page = 0; again();
    }));
    $$('[data-todo]').forEach((b) => (b.onclick = () => {
      const p = list.items.find((x) => x.sku_id === b.dataset.todo);
      if (b.dataset.act === 'brand') return bulkBrand(null, [p.sku_id]);
      productEditor(p, b.dataset.act === 'photo' || /foto/i.test(b.textContent) ? 'photo' : '');
    }));
    $('#padd').onclick = () => productEditor(null);
    $$('[data-edit]').forEach((a) => {
      const openIt = (ev) => { if (ev.target.closest('[data-stop]')) return; ev.preventDefault(); productEditor(list.items.find((x) => x.sku_id === a.dataset.edit)); };
      a.onclick = openIt; a.onkeydown = (ev) => ev.key === 'Enter' && openIt(ev);
    });
  }

  /* ---- Conjuntos ---- */
  if (st.tab === 'conjuntos') {
    $$('[data-sthumbs]').forEach(async (box) => {
      if (!box.dataset.sthumbs) return;
      const r = await api('GET', `/api/catalogs/${enc}/products?limit=4&skus=${encodeURIComponent(box.dataset.sthumbs)}`).catch(() => null);
      if (r) box.innerHTML = r.items.map((p) => `<span>${p.data.image_link ? `<img src="${esc(p.data.image_link)}" alt="" data-err="remove">` : ''}</span>`).join('') || '<span></span>';
    });
    $$('[data-setview]').forEach((b) => (b.onclick = () => { const s = sets.find((x) => x.product_set_id === b.dataset.setview); st.skus = s.conditions?.conditions?.[0]?.values || []; st.issue = ''; st.tab = 'produtos'; st.page = 0; again(); }));
    $$('[data-setmenu]').forEach((b) => (b.onclick = async () => {
      const s = sets.find((x) => x.product_set_id === b.dataset.setmenu);
      const k = await ctMenu(b, [['ren', 'pencil', 'Renomear'], ['del', 'trash', 'Apagar conjunto', true]]);
      if (k === 'ren') modal('Renomear conjunto', field('Nome', `<input id="setRen" value="${esc(s.name)}">`), `<button class="btn primary" id="setRenOk">${ic('check')}Salvar</button>`, (m) => {
        $('#setRen', m).focus();
        $('#setRenOk', m).onclick = (e) => run(e.target, async () => { await api('PATCH', `/api/catalogs/${enc}/sets/${encodeURIComponent(s.product_set_id)}`, { name: $('#setRen', m).value.trim() }); m.close(); toast('Conjunto renomeado'); again(); });
      });
      if (k === 'del' && await confirmBox(`Apagar o conjunto "${esc(s.name)}"?`, 'Ele sai do TikTok também. Anúncios que usam este conjunto deixam de mostrar os produtos dele. Os produtos continuam no catálogo.', 'Apagar', true)) {
        run(b, async () => { await api('DELETE', `/api/catalogs/${enc}/sets/${encodeURIComponent(s.product_set_id)}`); toast('Conjunto apagado'); again(); });
      }
    }));
    $('#setCreate') && ($('#setCreate').onclick = (e) => run(e.currentTarget, async () => {
      const name = $('#setName').value.trim(); if (!name) throw new Error('dê um nome ao conjunto');
      await api('POST', `/api/catalogs/${enc}/sets`, { name, sku_ids: st.sel }); st.sel = []; toast('Conjunto criado no TikTok'); again();
    }));
  }

  /* ---- Importar ---- */
  if (st.tab === 'importar') {
    $('#sfSave').onclick = async (e) => {
      const btn = e.currentTarget, url = $('#sfUrl').value.trim();
      if (url && url !== cat.store_feed_url && cat.products && !(await confirmBox('Ligar o feed da loja neste catálogo?', `O feed passa a mandar no catálogo: os produtos de hoje (${num(cat.products)}) que não estiverem no feed ficam <b>fora de estoque</b> e o anúncio deles para de entregar.`, 'Ligar o feed'))) return;
      run(btn, async () => {
      if (!url) throw new Error('cole o link do feed da loja');
      const r = await api('PATCH', `/api/catalogs/${enc}`, { store_feed_url: url, store_feed_every_min: Number(segValue($('#sfEvery'))) });
      const s = r.store_feed_status;
      toast(s && !s.ok ? `Salvo, mas a leitura falhou: ${s.error}` : s ? `Feed lido: ${num(s.received)} produtos` : 'Salvo', 6000);
      again();
      });
    };
    $('#sfRead') && ($('#sfRead').onclick = (e) => run(e.currentTarget, async () => {
      const s = await api('POST', `/api/catalogs/${enc}/store-feed/read`);
      toast(!s.ok ? `A leitura falhou: ${s.error}` : s.changed ? ctPlural(s.changed, 'produto mudou', 'produtos mudaram') : 'Nada mudou no feed', 6000);
      again();
    }));
    $('#sfOff') && ($('#sfOff').onclick = async (e) => {
      const b = e.currentTarget;
      if (!(await confirmBox('Desligar o feed da loja?', 'O Kardume para de reler o link. Os produtos ficam como estão.', 'Desligar'))) return;
      run(b, async () => { await api('PATCH', `/api/catalogs/${enc}`, { store_feed_url: '' }); toast('Feed da loja desligado'); again(); });
    });
    const drop = $('#drop'), file = $('#pfile');
    let mode = 'upsert', lines = 0;
    const mapCols = async (headers) => {
      const box = $('#colmap'); if (!headers.length) { box.hidden = true; return []; }
      const cols = await api('POST', '/api/catalogs/columns', { headers });
      box.hidden = false;
      box.innerHTML = `<div class="ct-maph"><h2>Como lemos o seu arquivo${tip('Cada coluna do arquivo e o campo do TikTok que ela preenche. Colunas ignoradas não entram.')}</h2><span class="small faint">coluna do arquivo → campo do TikTok</span></div>
        <div class="ct-mapg">${cols.map((c) => `<div class="${c.field ? 'ok' : 'off'}"><span class="mono">${esc(c.header)}</span>${ic('chevron')}<b>${c.field ? esc(CT_FIELD[c.field]?.[0] || MEDIA_FIELDS[c.field]?.[1] || c.field) : 'ignorada'}</b>${ic(c.field ? 'check' : 'x')}</div>`).join('')}</div>`;
      return cols;
    };
    const pick = async () => {
      const f = file.files[0]; drop.hidden = !!f; $('#fcard').hidden = !f; if (!f) return;
      let headers = [];
      if (!/\.(xml|json)$/i.test(f.name) && f.size < 60 * MB) {
        const txt = await f.text(); const rows = txt.split(/\r?\n/).filter((l) => l.trim()); lines = Math.max(0, rows.length - 1);
        const h = rows[0] || ''; const sep = [';', '\t', ','].sort((a, b) => h.split(b).length - h.split(a).length)[0];
        headers = h.split(sep).map((x) => x.replace(/^"|"$/g, '').trim()).filter(Boolean);
      }
      const cols = await mapCols(headers);
      const okN = cols.filter((c) => c.field).length, offN = cols.length - okN;
      $('#fcard').innerHTML = `<span class="ct-csv">${esc((f.name.split('.').pop() || '').toUpperCase().slice(0, 4))}</span><div><b>${esc(f.name)}</b><small class="mono">${fmtBytes(f.size)}${lines ? ` · ${ctPlural(lines, 'linha', 'linhas')}` : ''}${cols.length ? ` · ${cols.length} colunas` : ''}</small>
        ${cols.length ? `<div class="row">${pill('ok', `${okN} ${okN === 1 ? 'coluna reconhecida' : 'colunas reconhecidas'}`)}${offN ? pill('warn', `${offN} ${offN === 1 ? 'ignorada' : 'ignoradas'}`) : ''}</div>` : ''}</div><button class="btn sm ghost" id="fswap">${ic('refresh')}Trocar</button>`;
      $('#fswap').onclick = () => file.click();
      $('#pimport').innerHTML = `${ic('upload')}Importar${lines ? ` ${ctPlural(lines, 'linha', 'linhas')}` : ''}`;
    };
    file.onchange = pick;
    drop.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } };
    drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); file.files = e.dataTransfer.files; pick(); };
    $('#purl').oninput = (e) => { const u = e.target.value.trim(); const t = /docs\.google\.com\/spreadsheets/.test(u) ? 'Google Planilhas' : /\.xml(\?|$)|feed/i.test(u) ? 'Feed XML' : /\.csv(\?|$)/i.test(u) ? 'CSV' : ''; $('#ltype').hidden = !t; $('#ltype').textContent = t; };
    // "Substituir tudo": prévia no servidor (lê o arquivo ou o link sem gravar) e diz exatamente quantos saem
    let prevKey = '', prev = null;
    const preview = async () => {
      const url = $('#purl').value.trim(), f = file.files[0];
      if (!f && !url) return null;
      const key = url || `${f.name}|${f.size}|${f.lastModified}`;
      if (key === prevKey && prev) return prev;
      let r;
      if (url) r = await api('POST', `/api/catalogs/${enc}/products`, { url, mode: 'replace', dry_run: true });
      else {
        // arquivo grande vai em partes: junta os SKUs de todas e compara de uma vez
        const parts = splitCsv(await f.text(), f.name), skus = new Set();
        for (const t of parts) { r = await api('POST', `/api/catalogs/${enc}/products`, { text: t, filename: f.name, mode: 'replace', dry_run: true }); r.skus.forEach((s) => skus.add(s)); }
        if (parts.length > 1) r = await api('POST', `/api/catalogs/${enc}/products/compare`, { skus: [...skus] });
      }
      prevKey = key; prev = r; return r;
    };
    const repPaint = (r) => {
      const t = $('#repTxt'); if (!t) return;
      t.innerHTML = r ? (r.remove ? `<b>${ctPlural(r.remove, 'produto sai', 'produtos saem')}</b> do catálogo (de ${num(r.current)} hoje): não estão no arquivo. ${num(r.update)} ${r.update === 1 ? 'é atualizado' : 'são atualizados'} e ${num(r.add)} ${r.add === 1 ? 'entra' : 'entram'}.` : `Nenhum produto sai: os ${num(r.current)} de hoje estão no arquivo. ${num(r.add)} ${r.add === 1 ? 'entra' : 'entram'}.`)
        : `Os produtos que não estiverem no arquivo saem do catálogo (hoje são <b>${num(cat.products)}</b>). Escolha o arquivo para ver quantos.`;
    };
    const repCheck = async () => {
      if (mode !== 'replace' || !cat.products) return;
      const t = $('#repTxt'); if (file.files[0] || $('#purl').value.trim()) t.innerHTML = '<span class="spin"></span>Conferindo o arquivo…';
      try { repPaint(await preview()); } catch (er) { t.textContent = `Não deu para conferir o arquivo: ${er.message}`; }
    };
    $$('[data-mode]').forEach((b) => (b.onclick = () => { mode = b.dataset.mode; $$('[data-mode]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); }); $('#repWarn').hidden = mode !== 'replace' || !cat.products; repCheck(); }));
    file.addEventListener('change', () => repCheck());
    $('#purl').addEventListener('change', () => repCheck());
    $('#pimport').onclick = (e) => run(e.currentTarget, async () => {
      const url = $('#purl').value.trim(), f = file.files[0];
      if (!f && !url) throw new Error('escolha o arquivo ou cole o link');
      if (mode === 'replace' && cat.products) {
        const pv = await preview();
        const msg = pv.remove ? `<b>${ctPlural(pv.remove, 'produto sai', 'produtos saem')}</b> do catálogo (de ${num(pv.current)} hoje), porque não ${pv.remove === 1 ? 'está' : 'estão'} no arquivo. ${num(pv.update)} ${pv.update === 1 ? 'é atualizado' : 'são atualizados'} e ${num(pv.add)} ${pv.add === 1 ? 'entra' : 'entram'}.` : `Nenhum produto sai: os ${num(pv.current)} de hoje estão no arquivo.`;
        if (!(await confirmBox(pv.remove ? `Tirar ${ctPlural(pv.remove, 'produto', 'produtos')} do catálogo?` : 'Substituir o catálogo inteiro?', msg, pv.remove ? `Substituir e tirar ${num(pv.remove)}` : 'Substituir', !!pv.remove))) return;
      }
      let r;
      if (url) r = await api('POST', `/api/catalogs/${enc}/products`, { url, mode });
      else {
        const parts = splitCsv(await f.text(), f.name);
        for (let i = 0; i < parts.length; i++) {
          const x = await api('POST', `/api/catalogs/${enc}/products`, { text: parts[i], filename: f.name, mode: i === 0 ? mode : 'upsert' });
          r = r ? { ...x, received: r.received + x.received, saved: r.saved + x.saved, valid: r.valid + x.valid, invalid: r.invalid + x.invalid, errors: [...r.errors, ...x.errors].slice(0, 100), duplicates: [...r.duplicates, ...x.duplicates], ignored_columns: [...new Set([...r.ignored_columns, ...x.ignored_columns])] } : x;
        }
      }
      ROUTES.catalogos.lastReport = { id, r, at: new Date().toISOString() };
      toast(`${num(r.valid)} válidos, ${num(r.invalid)} com erro`); again();
    });
    const goRep = () => {
      $('[data-goerr]')?.addEventListener('click', () => { st.tab = 'produtos'; st.filter = 'invalid'; st.issue = ''; st.page = 0; again(); });
      $('[data-goall]')?.addEventListener('click', () => { st.tab = 'produtos'; st.filter = ''; st.page = 0; again(); });
    };
    goRep();
  }

  /* ---- Publicar ---- */
  if (st.tab === 'publicar') {
    $('#pushmode')?.addEventListener('change', () => { $('#pushcat').hidden = segValue($('#pushmode')) !== 'old'; if (!$('#pushcat').hidden) $('#pushcat').focus(); });
    $('#push') && ($('#push').onclick = (e) => run(e.currentTarget, async () => {
      const old = local && segValue($('#pushmode')) === 'old';
      if (old && !$('#pushcat').value.trim()) throw new Error('informe o ID do catálogo no TikTok');
      const r = await doPush(local ? { bc_id: $('#pushbc').value, tiktok_catalog_id: old ? $('#pushcat').value.trim() : undefined } : {});
      st.tab = 'produtos';
      if (r.catalog_id && r.catalog_id !== id) { st.open = r.catalog_id; location.hash = `#catalogos/${encodeURIComponent(r.catalog_id)}`; } else again();
    }));
    if ($('#ctPx')) {
      const paintPx = (d) => {
        const box = $('#ctPx'); if (!box) return;
        box.innerHTML = `<div class="ct-pbh"><span class="ct-pi">${ic('activity')}</span><b>Pixel do catálogo</b>${tip('O TikTok mede as compras dos anúncios deste catálogo pelos pixels vinculados aqui. Todo lote deste catálogo usa um destes pixels: você não escolhe conta por conta.')}${d.bound.length ? pill('ok', d.bound.length === 1 ? 'vinculado' : `${d.bound.length} vinculados`) : pill('warn', 'sem pixel')}</div>
          ${d.bound.length ? `<ul class="ct-pxl">${d.bound.map((p) => `<li>${ic('check')}<div><b>${esc(p.name || 'Pixel sem nome')}</b><small class="mono faint">${esc(p.code)}</small></div><span class="small ${p.accounts < d.accounts_total ? 'warn-t' : 'faint'}">em ${p.accounts} de ${d.accounts_total} conta${d.accounts_total === 1 ? '' : 's'}</span></li>`).join('')}</ul>`
            : '<p class="small muted">Sem pixel vinculado, o lote deste catálogo não sai. Vincule o pixel da loja.</p>'}
          ${d.options.length ? `<div class="ct-pxadd"><select id="pxPick" aria-label="Pixel para vincular">${d.options.map((p) => `<option value="${esc(p.code)}">${esc(p.name || 'Pixel sem nome')} · em ${p.accounts} de ${d.accounts_total} conta${d.accounts_total === 1 ? '' : 's'}</option>`).join('')}</select><button class="btn${d.bound.length ? '' : ' primary'}" id="pxBind">${ic('link')}Vincular${d.bound.length ? ' outro' : ''}</button></div>` : ''}
          ${d.bound.some((p) => p.accounts < d.accounts_total) ? '<p class="small faint">Conta sem o pixel fica de fora do lote. Para liberar, no Business Center: Ativos → Pixels → atribuir à conta.</p>' : ''}`;
        $('#pxBind') && ($('#pxBind').onclick = (e) => run(e.currentTarget, async () => { paintPx(await api('POST', `/api/catalogs/${enc}/pixels`, { pixel_code: $('#pxPick').value })); toast('Pixel vinculado ao catálogo'); }));
      };
      api('GET', `/api/catalogs/${enc}/pixels`).then(paintPx).catch((e) => { const box = $('#ctPx'); if (box) box.innerHTML = `<p class="small err-t">Não deu para ler os pixels do catálogo: ${esc(e.message)}</p>`; });
    }
    $('#feedApi') && ($('#feedApi').onclick = (e) => doFeed(e.currentTarget));
    // Meta: publicar, frequência, pixel e aprovação
    if ($('#ctMeta')) {
      const mbox = $('#ctMeta');
      if (!mOn) {
        api('GET', '/api/meta').then((md) => {
          $('.spin', mbox)?.parentElement.remove();
          if (!md.connections.length) {
            mbox.insertAdjacentHTML('beforeend', `<p class="small muted">Conecte o portfólio da Meta para publicar este catálogo no Facebook e no Instagram.</p><div class="ct-pbf"><a class="btn" href="#conexoes" data-mgo>${ic('link')}Conectar a Meta</a></div>`);
            $('[data-mgo]', mbox).onclick = () => { try { localStorage.setItem('kd-cx-plat', 'meta'); } catch { /* sem armazenamento */ } };
            return;
          }
          mbox.insertAdjacentHTML('beforeend', `<p class="small muted">O Kardume cadastra na Meta o link de feed deste catálogo; a Meta lê os ${num(cat.valid)} produtos válidos e relê de hora em hora.</p>
            ${field('Portfólio', `<select id="mConn">${md.connections.map((c) => `<option value="${c.id}">${esc(c.business_name || `Portfólio ${c.id}`)}</option>`).join('')}</select>`)}
            ${field('Catálogo na Meta', `${seg('mMode', [['new', 'Criar um novo'], ['old', 'Usar um existente']], 'new')}<select id="mCat" hidden aria-label="Catálogo que já existe na Meta">${md.catalogs.map((c) => `<option value="${esc(c.catalog_id)}">${esc(c.name)}${c.product_count != null ? ` · ${num(c.product_count)} produtos` : ''}</option>`).join('')}</select>`)}
            <p class="small warn-t" id="mWarn" hidden>${ic('alert')}Os produtos que estão hoje nesse catálogo da Meta passam a ser os do feed.</p>
            <div class="ct-pbf"><button class="btn primary" id="mPublish" ${cat.valid ? '' : 'disabled'}>${ic('link')}Publicar na Meta</button></div>`);
          $('#mMode').addEventListener('change', () => { const old = segValue($('#mMode')) === 'old'; $('#mCat').hidden = !old; $('#mWarn').hidden = !old; });
          $('#mPublish').onclick = (e) => run(e.currentTarget, async () => {
            const old = segValue($('#mMode')) === 'old';
            if (old && !$('#mCat').value) throw new Error('nenhum catálogo da Meta liberado na conexão');
            const r = await api('POST', `/api/catalogs/${enc}/meta`, { connection_id: Number($('#mConn').value), meta_catalog_id: old ? $('#mCat').value : '' });
            toast(r.waiting ? 'Publicado: o feed é cadastrado no primeiro produto válido' : 'Publicado na Meta: o feed é relido de hora em hora', 6000); again();
          });
        }).catch((e) => { $('.spin', mbox)?.parentElement.remove(); mbox.insertAdjacentHTML('beforeend', `<p class="small err-t">Não deu para ler a Meta: ${esc(e.message)}</p>`); });
      } else {
        const paintPx = (d) => {
          const b = $('#mPx'); if (!b) return;
          b.innerHTML = `<span class="ct-lbl">Pixel do catálogo na Meta</span>${d.bound.length ? `<ul class="ct-pxl">${d.bound.map((p) => `<li>${ic('check')}<div><b>${esc(p.name || 'Pixel')}</b><small class="mono faint">${esc(p.id)}</small></div></li>`).join('')}</ul>` : '<p class="small muted">Sem pixel ligado, a Meta não mede as compras deste catálogo. Ligue o pixel da loja.</p>'}
            ${d.options.length ? `<div class="ct-pxadd"><select id="mPxPick" aria-label="Pixel da Meta para ligar">${d.options.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}${p.last_fired_at ? '' : ' · sem evento recebido'}</option>`).join('')}</select><button class="btn${d.bound.length ? '' : ' primary'}" id="mPxBind">${ic('link')}Ligar${d.bound.length ? ' outro' : ''}</button></div>` : ''}`;
          $('#mPxBind') && ($('#mPxBind').onclick = (e) => run(e.currentTarget, async () => { paintPx(await api('POST', `/api/catalogs/${enc}/meta/pixels`, { pixel_id: $('#mPxPick').value })); toast('Pixel ligado ao catálogo na Meta'); }));
        };
        api('GET', `/api/catalogs/${enc}/meta/pixels`).then(paintPx).catch((e) => { const b = $('#mPx'); if (b) b.innerHTML = `<span class="ct-lbl">Pixel do catálogo na Meta</span><p class="small err-t">Não deu para ler: ${esc(e.message)}</p>`; });
        const cur = () => [segValue($('#mfEvery')), Number($('#mfHour').value)];
        const dirty = () => { const [ev, h] = cur(); $('.ct-fsh', mbox).hidden = ev !== 'DAILY'; $('#mfSave').disabled = ev === mEvery && (ev !== 'DAILY' || h === Number(cat.meta_feed_hour ?? 3)); };
        $('#mfEvery').addEventListener('change', dirty); $('#mfHour').onchange = dirty;
        $('#mfSave').onclick = async (e) => {
          const b = e.currentTarget, [ev, h] = cur();
          if (ev === 'OFF' && !(await confirmBox('Parar o feed na Meta?', 'A Meta para de reler o link. Os produtos lá ficam como estão agora; o que mudar aqui só chega quando ligar de novo.', 'Parar o feed', true))) return;
          run(b, async () => { await api('PUT', `/api/catalogs/${enc}/meta/feed`, { every: ev, hour: h }); toast(ev === 'OFF' ? 'Feed parado na Meta' : ev === 'DAILY' ? `A Meta relê uma vez por dia às ${String(h).padStart(2, '0')}h` : 'A Meta relê de hora em hora', 6000); again(); });
        };
        $('#mfEnsure') && ($('#mfEnsure').onclick = (e) => run(e.currentTarget, async () => { const r = await api('POST', `/api/catalogs/${enc}/meta/feed`); toast(r.waiting ? 'O feed é cadastrado no primeiro produto válido' : 'Feed cadastrado na Meta', 6000); again(); }));
        $('#mReview').onclick = (e) => run(e.currentTarget, async () => { const r = await api('POST', `/api/catalogs/${enc}/meta/review`); toast(`Meta: ${num(r.approved)} aprovado(s), ${num(r.rejected)} reprovado(s)`, 6000); again(); });
      }
    }
    // frequência do feed no TikTok
    if ($('#fsEvery')) {
      const cur = () => [segValue($('#fsEvery')), Number($('#fsHour').value)];
      const dirty = () => { const [ev, h] = cur(); $('.ct-fsh').hidden = ev !== 'DAILY'; $('#fsSave').disabled = ev === fEvery && (ev !== 'DAILY' || h === Number(cat.tiktok_feed_hour ?? 3)); };
      $('#fsEvery').addEventListener('change', dirty); $('#fsHour').onchange = dirty;
      $('#fsSave').onclick = async (e) => {
        const b = e.currentTarget, [ev, h] = cur();
        if (ev === 'OFF' && !(await confirmBox('Parar o feed no TikTok?', 'O TikTok para de reler o link. Os produtos lá ficam como estão agora; o que você mudar aqui só chega quando ligar de novo.', 'Parar o feed', true))) return;
        run(b, async () => { await api('PUT', `/api/catalogs/${enc}/feed`, { every: ev, hour: h }); toast(ev === 'OFF' ? 'Feed parado no TikTok' : ev === 'DAILY' ? `O TikTok relê uma vez por dia às ${String(h).padStart(2, '0')}h` : 'O TikTok relê de hora em hora', 6000); again(); });
      };
    }
  }

  /* ---- Configurações ---- */
  if (st.tab === 'config') {
    const before = cat.google_category || '';
    const paintG = () => {
      const v = $('#egcat').value, c = cats.find((x) => x.path === v);
      $('#gcard').innerHTML = v ? `<span class="ct-gi">${ic('catalogos')}</span><div><b>${esc(c?.label || v.split(' > ').pop())}</b><small>${esc(v.split(' > ').join(' › '))}</small></div>${c ? `<span class="mono small faint">${c.id}</span>` : ''}<button class="btn sm" id="gswap">${ic('search')}Trocar</button>`
        : `<span class="ct-gi">${ic('catalogos')}</span><div><b>Sem categoria padrão</b><small>Escolha a categoria que mais combina com a loja</small></div><button class="btn sm" id="gswap">${ic('search')}Escolher</button>`;
      $('#gwarn') && ($('#gwarn').hidden = v === before);
      $('#gswap').onclick = () => gcatPicker(cats, v, { inherit: false }).then((p) => { if (p != null) { $('#egcat').value = p; paintG(); } });
    };
    paintG();
    $('#esave').onclick = (e) => run(e.currentTarget, async () => {
      const r = await api('PATCH', `/api/catalogs/${enc}`, { name: $('#ename').value.trim(), currency: segValue($('#ecur')), region: $('#ereg').value, google_category: $('#egcat').value });
      toast(r.google_category !== (before || null) && !local && r.sent < r.valid ? 'Salvo. Envie de novo para o TikTok receber a categoria.' : 'Salvo', 5000);
      again();
    });
    $('#rotate').onclick = async (e) => {
      const b = e.currentTarget;
      if (!(await confirmBox('Trocar o link do feed?', 'O link antigo para de funcionar na hora. Depois de trocar, cole o novo no TikTok.', 'Trocar link', true))) return;
      run(b, async () => { await api('POST', `/api/catalogs/${enc}/feed-token`); toast('Link trocado'); again(); });
    };
    $('#delCat').onclick = () => { $('#delBox').hidden = false; $('#delName').focus(); };
    $('#delNo').onclick = () => { $('#delBox').hidden = true; $('#delName').value = ''; $('#delYes').disabled = true; };
    $('#delName').oninput = (e) => { $('#delYes').disabled = e.target.value.trim() !== cat.name.trim(); };
    $('#delYes').onclick = (e) => run(e.currentTarget, async () => { await api('DELETE', `/api/catalogs/${enc}`); st.open = null; toast('Catálogo removido'); location.hash = '#catalogos'; });
  }

  // confere a aprovação sozinho ao abrir (no máximo a cada 10 min), sem travar a tela
  const AR = (ROUTES.catalogos.autoReview ||= {});
  const lastAuto = Math.max(AR[id] || 0, cat.review_checked_at ? new Date(cat.review_checked_at).getTime() : 0);
  if (!local && STATUS.tiktok && cat.sent && Date.now() - lastAuto > 10 * 60000) {
    AR[id] = Date.now();
    api('POST', `/api/catalogs/${enc}/review`).then(() => { if (st.open === id && st.tab === 'produtos' && view().dataset.route === 'catalogos') again(); }).catch(() => {});
  }

  /* ---- edição em massa ---- */
  async function bulkBrand(issueKey, skusIn) {
    const r = skusIn ? { items: list.items.filter((p) => skusIn.includes(p.sku_id)), total: skusIn.length } : await api('GET', `/api/catalogs/${enc}/products?limit=500&issue=${encodeURIComponent(issueKey)}`);
    const skus = r.items.map((p) => p.sku_id);
    const brands = iss.brands || [];
    modal(`Preencher a marca de ${ctPlural(skus.length, 'produto', 'produtos')}`, `<div class="ct-bb">${field('Marca', `<div class="ct-bbw"><input id="bbIn" list="bbList" autocomplete="off" value="${esc(brands[0]?.brand || '')}"><span class="mono small faint" id="bbUse"></span></div><datalist id="bbList">${brands.map((b) => `<option value="${esc(b.brand)}">`).join('')}</datalist>`, 'Sugestões das marcas que você já usa neste catálogo.')}
      ${brands.length ? `<div class="ct-bbs">${brands.slice(0, 6).map((b) => `<button type="button" class="chip" data-bb="${esc(b.brand)}">${esc(b.brand)}</button>`).join('')}</div>` : ''}
      <span class="ct-lbl">Prévia</span><ul class="ct-bbp">${r.items.slice(0, 5).map((p) => `<li><span>${esc(p.data.title || p.sku_id)}</span><s>${p.data.brand ? esc(p.data.brand) : 'sem marca'}</s>${ic('chevron')}<b data-bbv></b></li>`).join('')}${skus.length > 5 ? `<li class="faint">e mais ${skus.length - 5}</li>` : ''}</ul></div>`,
    `<button class="btn primary" id="bbOk">${ic('check')}Aplicar nos ${num(skus.length)}</button>`, (m) => {
      const inp = $('#bbIn', m);
      const sync = () => { const v = inp.value.trim(); $$('[data-bbv]', m).forEach((b) => (b.textContent = v || '—')); const n = brands.find((b) => b.brand === v)?.n; $('#bbUse', m).textContent = n ? `usada em ${num(n)}` : ''; };
      inp.oninput = sync; sync(); inp.focus();
      $$('[data-bb]', m).forEach((b) => (b.onclick = () => { inp.value = b.dataset.bb; sync(); }));
      $('#bbOk', m).onclick = (e) => run(e.currentTarget, async () => {
        const v = inp.value.trim(); if (!v) throw new Error('escreva a marca');
        const x = await api('PATCH', `/api/catalogs/${enc}/products`, { sku_ids: skus, fields: { brand: v } });
        let msg = `Marca preenchida em ${ctPlural(x.updated, 'produto', 'produtos')}`;
        m.close(); toast(msg, 5000); st.issue = ''; again();
      });
    });
  }
  function bulkEdit(skus) {
    const keys = ['brand', 'availability', 'condition', 'product_type', 'google_product_category', 'item_group_id', 'custom_label_0'];
    modal(`Editar campo de ${ctPlural(skus.length, 'produto', 'produtos')}`, `<div class="ct-bb">${field('Campo', `<select id="beK">${keys.map((k) => `<option value="${k}">${CT_FIELD[k][0]}</option>`).join('')}</select>`)}<div id="beV"></div></div>`,
      `<button class="btn primary" id="beOk">${ic('check')}Aplicar nos ${num(skus.length)}</button>`, (m) => {
        const paint = () => { const k = $('#beK', m).value; $('#beV', m).innerHTML = k === 'availability' ? field('Valor', seg('beS', CT_AVAIL, 'in stock')) : k === 'condition' ? field('Valor', seg('beS', CT_COND, 'new')) : k === 'google_product_category' ? field('Valor', `<select id="beI">${cats.map((c) => `<option value="${esc(c.path)}">${esc(c.label)} · ${c.id}</option>`).join('')}</select>`) : field('Valor', '<input id="beI" autocomplete="off">'); };
        $('#beK', m).onchange = paint; paint();
        $('#beOk', m).onclick = (e) => run(e.currentTarget, async () => {
          const k = $('#beK', m).value, v = $('#beS', m) ? segValue($('#beS', m)) : $('#beI', m).value.trim();
          if (!v) throw new Error('preencha o valor');
          const x = await api('PATCH', `/api/catalogs/${enc}/products`, { sku_ids: skus, fields: { [k]: v } });
          m.close(); toast(`${ctPlural(x.updated, 'produto atualizado', 'produtos atualizados')}${x.invalid ? ` · ${num(x.invalid)} com erro` : ''}`); st.sel = []; again();
        });
      });
  }

  /* ---- editor do produto: painel lateral ---- */
  async function productEditor(p, focus = '') {
    const data = p?.data || {};
    const has = new Set(fields.map((f) => f.key));
    const req = new Set(fields.filter((f) => f.req).map((f) => f.key));
    const lbl = (k) => `${CT_FIELD[k]?.[0] || k}${req.has(k) ? ' <span class="ct-req">*</span>' : ''}`;
    const inp = (k, extra = '') => `<input data-k="${k}" value="${esc(data[k] ?? '')}" ${extra}>`;
    const fld = (k, control, cls = '') => (has.has(k) ? field(lbl(k), control, CT_FIELD[k]?.[1] || '', cls) : '');
    const segF = (k, opts) => { const v = data[k] || opts[0][0]; return fld(k, `${seg(`sg-${k}`, opts, opts.some((o) => o[0] === v) ? v : opts[0][0])}<input data-k="${k}" type="hidden" value="${esc(opts.some((o) => o[0] === v) ? v : opts[0][0])}">`); };
    const sym = money(0, cur).replace(/[\d.,\s]/g, '') || cur;
    const disc = (a, b) => (a > 0 && b > 0 && b < a ? `−${Math.round((1 - b / a) * 100)}%` : '');
    const w = p ? ctTodo(p) : null;
    const reasons = p ? [...(p.issues?.errors || []), ...((p.review_info?.reasons || []).map((r) => r.reason)), ...(p.review_info?.image_problem ? [p.review_info.image_problem] : [])] : [];
    const more = ['item_group_id', 'gtin', 'mpn', 'color', 'size', 'gender', 'age_group', 'material', 'pattern', 'shipping_weight', 'custom_label_0'].filter((k) => has.has(k));
    const filled = more.filter((k) => data[k]).length;
    drawer(`<span class="ct-edk">${p ? 'Editar produto' : 'Novo produto'}</span>${p ? esc(data.title || p.sku_id) : 'Novo produto'}`, `
      ${p ? `<div class="ct-edtags"><span class="ct-chip mono">${esc(p.sku_id)}</span>${p.review_status ? `<span class="ct-rv"><i class="${(CT_RV[p.review_status] || [''])[0]}"></i>${(CT_RV[p.review_status] || ['', p.review_status])[1]}</span>` : ''}${okChip(p)}</div>` : ''}
      ${reasons.length ? `<div class="ct-edwarn">${ic('alert')}<div><b>${p.review_status === 'rejected' ? 'O TikTok reprovou este produto' : 'Precisa de correção'}:</b> ${reasons.slice(0, 3).map(esc).join(' · ')}</div>${w?.[2] === 'photo' || p.review_info?.image_problem ? `<button class="btn sm" data-gophoto>${ic('image')}Trocar foto</button>` : ''}</div>` : ''}
      <h3 class="ct-edh">Fotos e vídeo</h3><div class="form ct-edm">${['image_link', 'additional_image_link', 'video_link'].filter((k) => has.has(k)).map((k) => mediaField(k, data[k] ?? '')).join('')}</div>
      <h3 class="ct-edh">Essencial</h3><div class="ct-edg">
        ${!p ? fld('sku_id', '<input data-k="sku_id" class="mono" autocomplete="off">', 'full') : ''}
        ${fld('title', `<div class="ct-cnt">${inp('title', 'maxlength="255"')}<span class="mono" data-cnt="title"></span></div>`, 'full')}
        ${fld('description', `<div class="ct-cnt"><textarea data-k="description" maxlength="10000">${esc(data.description ?? '')}</textarea><span class="mono" data-cnt="description"></span></div>`, 'full')}
        ${fld('price', `<div class="ct-money"><span>${esc(sym)}</span>${inp('price', 'inputmode="decimal"')}</div>`)}
        ${fld('sale_price', `<div class="ct-money"><span>${esc(sym)}</span>${inp('sale_price', 'inputmode="decimal"')}<em id="disc">${disc(data.price, data.sale_price)}</em></div>`)}
        <div class="full">${segF('availability', CT_AVAIL)}</div><div class="full">${segF('condition', CT_COND)}</div>
        ${fld('link', `<div class="ct-linkin">${inp('link', 'type="url"')}<a class="btn sm ghost icon" id="openLink" target="_blank" rel="noopener" aria-label="Abrir a página">${ic('external')}</a></div>`, 'full')}</div>
      <h3 class="ct-edh">Categoria e marca</h3><div class="ct-edg">
        ${has.has('google_product_category') ? field(lbl('google_product_category'), `<button type="button" class="ct-gpick" id="gpick"></button><input data-k="google_product_category" type="hidden" value="${esc(data.google_product_category ?? '')}">`, `O TikTok usa a categoria para entender o produto e entregar melhor o anúncio. Sem categoria própria, o produto herda a do catálogo${cat.google_category ? ` (${gLabel(cat.google_category)})` : ''}.`, 'full') : ''}
        ${fld('brand', `${inp('brand', 'list="ctBrands" autocomplete="off"')}<datalist id="ctBrands">${(iss.brands || []).map((b) => `<option value="${esc(b.brand)}">`).join('')}</datalist>`)}
        ${fld('product_type', inp('product_type'))}</div>
      ${more.length ? `<details class="ct-moredet"><summary>Mais detalhes<span class="small faint">variações, código de barras, cor, tamanho e mais${filled ? ` · ${filled} preenchidos` : ''}</span></summary><div class="ct-edg">${more.map((k) => fld(k, inp(k))).join('')}</div></details>` : ''}`,
    `${cat.tiktok_feed_id ? `<span class="small faint">${ic('refresh')}O TikTok recebe na próxima leitura do feed (de hora em hora)</span>` : ''}<button class="btn primary" id="esave">${ic('check')}Salvar</button>`, (dr) => {
      dr.classList.add('ct-editor');
      bindMediaFields(dr, () => $('[data-k=title]', dr)?.value || p?.sku_id || '');
      $$('.seg[id^="sg-"]', dr).forEach((s) => s.addEventListener('change', () => { $(`[data-k="${s.id.slice(3)}"]`, dr).value = segValue(s); }));
      const cnt = (k, max) => { const el = $(`[data-k=${k}]`, dr), out = $(`[data-cnt=${k}]`, dr); if (!el || !out) return; const f = () => (out.textContent = `${el.value.length}/${max}`); el.addEventListener('input', f); f(); };
      cnt('title', 255); cnt('description', 10000);
      const pr = $('[data-k=price]', dr), sp = $('[data-k=sale_price]', dr);
      const nm = (v) => Number(String(v || '').replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
      const d2 = () => { if ($('#disc', dr)) $('#disc', dr).textContent = disc(nm(pr.value), nm(sp.value)); };
      pr?.addEventListener('input', d2); sp?.addEventListener('input', d2);
      const lk = $('[data-k=link]', dr), ol = $('#openLink', dr);
      const syncLink = () => { if (ol) { ol.href = /^https?:\/\//.test(lk.value) ? lk.value : '#'; ol.hidden = !/^https?:\/\//.test(lk.value); } };
      lk?.addEventListener('input', syncLink); lk && syncLink();
      const gi = $('[data-k=google_product_category]', dr), gp = $('#gpick', dr);
      const paintGp = () => { if (!gp) return; const v = gi.value, c = cats.find((x) => x.path === v || String(x.id) === v); gp.innerHTML = v ? `${ic('catalogos')}<span><b>${esc(c?.label || v.split(' > ').pop())}</b><small>${esc((c?.path || v).split(' > ').join(' › '))}</small></span>${ic('search')}` : `${ic('catalogos')}<span><b>Herdar do catálogo</b><small>${cat.google_category ? esc(gLabel(cat.google_category)) : 'o catálogo ainda não tem categoria padrão'}</small></span>${ic('search')}`; };
      paintGp();
      gp && (gp.onclick = () => gcatPicker(cats, gi.value, { inherit: true, inheritLabel: cat.google_category ? gLabel(cat.google_category) : '' }).then((v) => { if (v != null) { gi.value = v; paintGp(); } }));
      const goPhoto = () => { const f = $('[data-mf="image_link"]', dr); f?.scrollIntoView({ behavior: 'smooth', block: 'center' }); f?.classList.add('ct-flash'); setTimeout(() => f?.classList.remove('ct-flash'), 1600); };
      $('[data-gophoto]', dr) && ($('[data-gophoto]', dr).onclick = goPhoto);
      if (focus === 'photo') setTimeout(goPhoto, 250);
      $('#esave', dr).onclick = (e) => run(e.currentTarget, async () => {
        const body = {};
        $$('[data-k]', dr).forEach((el) => { if (el.dataset.k !== 'sku_id') body[el.dataset.k] = el.value.trim(); });
        const sku = p?.sku_id || $('[data-k=sku_id]', dr)?.value.trim();
        if (!sku) throw new Error('informe o SKU');
        for (const k of Object.keys(body)) if (body[k] === '' && (data[k] === undefined || data[k] === '')) delete body[k];
        if ($('[data-mf][data-busy]', dr)) throw new Error('espere o envio da mídia terminar');
        const r = await api('PUT', `/api/catalogs/${enc}/products/${encodeURIComponent(sku)}`, body);
        const msg = r.valid ? (cat.tiktok_feed_id ? 'Produto salvo: o TikTok recebe na próxima leitura do feed' : 'Produto salvo e válido') : `Salvo com erro: ${r.errors[0]}`;
        toast(msg, 6000); dr.close(); again();
      });
    });
  }
}
// Busca da categoria do Google: nome em português, caminho em inglês e número; "Herdar do catálogo" no topo
function gcatPicker(cats, current, { inherit = false, inheritLabel = '' } = {}) {
  return new Promise((resolve) => {
    let got = null;
    modal('Categoria do Google', `<div class="ct-gp"><div class="search">${ic('search')}<input id="gq" autocomplete="off" aria-label="Buscar categoria"><span class="mono small faint" id="gn"></span></div><div class="ct-gl" id="gl" role="listbox"></div></div>`, '', (m) => {
      m.classList.add('ct-gpdlg');
      const q = $('#gq', m), box = $('#gl', m);
      const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
      const paint = () => {
        const t = norm(q.value.trim());
        const hits = cats.filter((c) => !t || norm(`${c.label} ${c.path} ${c.id}`).includes(t));
        $('#gn', m).textContent = `${hits.length} de ${cats.length}`;
        box.innerHTML = (inherit && !t ? `<button type="button" role="option" data-g="" class="inh ${!current ? 'on' : ''}">${ic('refresh')}<span><b>Herdar do catálogo</b><small>${esc(inheritLabel || 'sem categoria padrão')}</small></span></button>` : '')
          + hits.map((c) => `<button type="button" role="option" data-g="${esc(c.path)}" class="${c.path === current ? 'on' : ''}"><span><b>${esc(c.label)}</b><small class="mono">${esc(c.path)}</small></span><em class="mono">${c.id}</em>${c.path === current ? ic('check') : ''}</button>`).join('')
          + (t && /^\d+$/.test(t) && !hits.length ? `<button type="button" data-g="${esc(t)}"><span><b>Usar o número ${esc(t)}</b><small>categoria da lista completa do Google</small></span></button>` : '')
          + (!hits.length && !/^\d+$/.test(t) ? '<p class="small muted ct-gpn">Nada com esse nome. Busque em português ou digite o número da categoria.</p>' : '');
        $$('[data-g]', box).forEach((b) => (b.onclick = () => { got = b.dataset.g; m.close(); }));
      };
      q.oninput = paint; paint(); q.focus();
      m.addEventListener('close', () => resolve(got));
    });
  });
}
const FIELDS_CACHE = {};
const ctCats = () => (ctCats.v ||= api('GET', '/api/catalogs/google-categories').catch((e) => { ctCats.v = null; throw e; }));
