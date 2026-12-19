// Kardume: tela "modelos" (lista em cartões e formulário Novo/Editar modelo).
// Carregado depois de app.js e app-ui.js; tudo no mesmo escopo global. Os ajudantes TPL_* também são usados em Subir em massa.

/* ---------- Ajudantes compartilhados ---------- */
// Países em que o TikTok entrega anúncios, servidos pelo backend (GET /api/targeting/regions) como [código, nome, ID GeoNames].
// O modelo salva targeting.location_ids. Fica guardado no navegador para Subir em massa mostrar os nomes sem esperar.
const TPL_REG_KEY = 'kardume-paises';
let TPL_COUNTRIES = (() => { try { return JSON.parse(localStorage.getItem(TPL_REG_KEY)) || []; } catch { return []; } })();
let tplRegionsP = null;
const tplRegions = () => (tplRegionsP ||= fetch('/api/targeting/regions').then((r) => (r.ok ? r.json() : Promise.reject(new Error(`erro ${r.status}`))))
  .then((d) => { TPL_COUNTRIES = d.list.map((c) => [c.code, c.name, String(c.id)]); try { localStorage.setItem(TPL_REG_KEY, JSON.stringify(TPL_COUNTRIES)); } catch {} return TPL_COUNTRIES; })
  .catch((e) => { tplRegionsP = null; if (TPL_COUNTRIES.length) return TPL_COUNTRIES; throw e; }));
if (!TPL_COUNTRIES.length) tplRegions().catch(() => {});
const tplCountry = (id) => TPL_COUNTRIES.find((c) => c[2] === String(id));
const TPL_AGES = [['AGE_13_17', '13–17'], ['AGE_18_24', '18–24'], ['AGE_25_34', '25–34'], ['AGE_35_44', '35–44'], ['AGE_45_54', '45–54'], ['AGE_55_100', '55+']];
const TPL_EVENTS = [['SHOPPING', 'Compra', 'cart'], ['ON_WEB_ORDER', 'Pedido feito', 'package'], ['INITIATE_ORDER', 'Início de checkout', 'card'], ['ON_WEB_CART', 'Adicionar ao carrinho', 'plus'], ['FORM', 'Cadastro', 'userplus'], ['LANDING_PAGE_VIEW', 'Visita à página', 'file']];
const TPL_CTAS = [['SHOP_NOW', 'Comprar agora'], ['ORDER_NOW', 'Pedir agora'], ['BUY_NOW', 'Compre já'], ['LEARN_MORE', 'Saiba mais'], ['SIGN_UP', 'Cadastre-se'], ['CONTACT_US', 'Fale conosco'], ['DOWNLOAD_NOW', 'Baixe agora'], ['GET_QUOTE', 'Pedir orçamento'], ['APPLY_NOW', 'Inscreva-se']];
const TPL_GENDER = { GENDER_UNLIMITED: 'Todos', GENDER_FEMALE: 'Feminino', GENDER_MALE: 'Masculino' };
const tplKind = (k) => ({ catalog: !!STATUS?.kinds?.[k]?.catalog, manual: STATUS?.kinds?.[k]?.manual !== false, generated: !!STATUS?.kinds?.[k]?.generated });
// Mesma regra do servidor (payloads.js campaignBudget): automático fica na campanha, manual onde o modelo mandar.
const tplCbo = (kind, cfg) => (tplKind(kind).manual ? cfg?.budget?.level === 'campaign' : cfg?.budget?.level !== 'adgroup');
const tplBudgetLabel = (kind, cfg) => (tplCbo(kind, cfg) ? 'por campanha' : 'por conjunto');
const tplKindShort = (k) => `${tplKind(k).generated ? 'Anúncio de catálogo' : tplKind(k).catalog ? 'Catálogo' : 'Site'} · ${tplKind(k).manual ? 'controle manual' : 'Smart+ automático'}`;
const tplAgeText = (ages = []) => {
  if (!ages.length || ages.length === TPL_AGES.length) return 'todas as idades';
  const idx = ages.map((a) => TPL_AGES.findIndex(([k]) => k === a)).filter((i) => i >= 0).sort((a, b) => a - b);
  const contiguous = idx.every((v, i) => !i || v === idx[i - 1] + 1);
  const lo = TPL_AGES[idx[0]][1].split('–')[0], hi = TPL_AGES[idx.at(-1)][1].split('–').pop();
  return contiguous ? (hi === '55+' ? `${lo}+ anos` : `${lo}–${hi} anos`) : idx.map((i) => TPL_AGES[i][1]).join(', ');
};
const tplCountriesText = (ids = []) => (ids.length ? ids : ['3469034']).map((id) => tplCountry(id)?.[0] || `ID ${id}`).join(', ');
// Quantos critérios de público avançado o modelo usa (idiomas, interesses, comportamentos, sistema, públicos)
const tplAdvCount = (t = {}) => (t.languages?.length || 0) + (t.interest_category_ids?.length || 0) + (t.actions || []).reduce((n, a) => n + (a.action_category_ids?.length || 0), 0)
  + (t.operating_systems?.length === 1 ? 1 : 0) + (t.audience_names?.length || 0) + (t.excluded_audience_names?.length || 0) + (t.audience_ids?.length || 0) + (t.excluded_audience_ids?.length || 0);
const tplAudience = (cfg) => { const n = tplAdvCount(cfg?.targeting); return `${tplCountriesText(cfg?.targeting?.location_ids)} · ${tplAgeText(cfg?.targeting?.age_groups)} · ${TPL_GENDER[cfg?.targeting?.gender || 'GENDER_UNLIMITED']}${n ? ` · +${n} critério${n === 1 ? '' : 's'}` : ''}`; };
const tplEvent = (k) => TPL_EVENTS.find(([x]) => x === (k || 'SHOPPING'))?.[1] || k;
const tplHost = (u) => { try { const x = new URL(u); return (x.host + x.pathname).replace(/\/$/, ''); } catch { return u || ''; } };
// Regras de nome iguais às do servidor (bulk.js: slug, pad; util.js: fillName)
const tplSlug = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '').slice(0, 24);
const tplPad = (n) => String(n).padStart(2, '0');
const tplFill = (p, vars) => String(p || '').replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m)).replace(/\s+/g, ' ').trim().slice(0, 500);
const TPL_NAMING = { campaign: '{produto}_{data}_L{lote}_{conta}_{n}', adgroup: '{campanha}_cj{g}', ad: '{conjunto}_ad{a}' };
// Exemplo de nomes de um modelo (lote e conta de exemplo)
function tplNames(cfg, { product, lote = 7, conta = 'Conta01', contaId = '7000000000000001', n = 1, c = 1, video = 'gancho01' } = {}) {
  const d = new Date(), vars = { produto: tplSlug(product ?? cfg?.product ?? 'produto') || 'produto', data: tplPad(d.getDate()) + tplPad(d.getMonth() + 1), lote, conta: tplSlug(conta), conta_id: contaId, n: tplPad(n), c: tplPad(c) };
  const campaign = tplFill(cfg?.naming?.campaign || TPL_NAMING.campaign, vars);
  const adgroup = tplFill(cfg?.naming?.adgroup || TPL_NAMING.adgroup, { ...vars, campanha: campaign, g: tplPad(1) });
  const ad = tplFill(cfg?.naming?.ad || TPL_NAMING.ad, { ...vars, campanha: campaign, conjunto: adgroup, a: tplPad(1), video: tplSlug(video) });
  return { campaign, adgroup, ad };
}

/* ---------- Lista ---------- */
const TPL_VIEW = 'kardume-modelos-vista';
ROUTES.modelos = async (arg) => {
  if (arg) {
    const [list, cats, batches] = await Promise.all([api('GET', '/api/templates'), api('GET', '/api/catalogs'), api('GET', '/api/batches').catch(() => []), tplRegions().catch(() => [])]);
    const t = arg === 'novo' ? null : list.find((x) => String(x.id) === arg);
    if (arg !== 'novo' && !t) { view().innerHTML = `<div class="card">${emptyState('modelos', 'Modelo não encontrado', 'Ele pode ter sido excluído.', `<a class="btn" href="#modelos">${ic('back')}Voltar para Modelos</a>`)}</div>`; return; }
    if (t ? t.platform === 'meta' : PLAT() === 'meta') return editMetaTemplate(t, { cats, nextLote: (batches[0]?.id || 0) + 1 });
    return editTemplate(t, { cats, nextLote: (batches[0]?.id || 0) + 1 });
  }
  const [all0, cats] = await Promise.all([api('GET', '/api/templates'), api('GET', '/api/catalogs').catch(() => ({ catalogs: [] })), tplRegions().catch(() => [])]);
  // só os modelos da plataforma escolhida no menu
  const list = all0.filter((t) => (t.platform || 'tiktok') === PLAT());
  const st = ROUTES.modelos.st ||= { q: '', f: 'all', sort: 'used', vw: localStorage.getItem(TPL_VIEW) || 'cards' };
  const catName = (id) => cats.catalogs.find((k) => k.catalog_id === id);
  const head = `<div class="head"><div class="eyebrow">${ic('modelos')}Anúncios</div><h1>Modelos</h1>${list.length ? `<span class="tpl-count mono">${list.length} modelo${list.length === 1 ? '' : 's'}</span>` : ''}${tip('Um modelo guarda tipo de campanha, orçamento, público, textos e link. Em Subir em massa você só escolhe as contas e os vídeos.')}
    <div class="push"><a class="btn" href="#massa">${ic('massa')}Subir em massa</a><a class="btn primary" href="#modelos/novo">${ic('plus')}Novo modelo</a></div></div>`;
  if (!list.length) {
    view().innerHTML = `${head}<div class="card tpl-empty">
      <div class="tpl-ill" aria-hidden="true"><i></i><i></i><i><b></b><s></s><u></u></i><em>${ic('plus')}</em></div>
      <h2>Crie seu primeiro modelo${PLAT() === 'meta' ? ' para a Meta' : ''}</h2><p class="muted">Configure uma vez. Use em quantas contas quiser.</p>
      <a class="btn primary" href="#modelos/novo">${ic('plus')}Criar modelo</a></div>`;
    return;
  }
  const n = { all: list.length, site: list.filter((t) => !tplKind(t.kind).catalog).length, cat: list.filter((t) => tplKind(t.kind).catalog).length };
  view().innerHTML = `${head}
  <div class="tpl-bar"><label class="tpl-search">${ic('search')}<input id="tq" type="search" placeholder="Buscar modelo, produto ou link" value="${esc(st.q)}" aria-label="Buscar modelo"></label>
    ${PLAT() === 'meta' ? '' : seg('tf', [['all', `Todos <span class="n">${n.all}</span>`], ['site', `Site <span class="n">${n.site}</span>`], ['cat', `Catálogo <span class="n">${n.cat}</span>`]], st.f)}
    <div class="push"><label class="tpl-sort">${ic('sort')}<select id="ts" aria-label="Ordenar"><option value="used">Usados por último</option><option value="edited">Editados por último</option><option value="name">Nome (A–Z)</option></select></label>
    ${seg('tv', [['cards', ic('grid')], ['table', ic('list')]], st.vw)}</div></div>
  <div id="tlist"></div>`;
  $('#ts').value = st.sort;
  $('#tv').querySelectorAll('button').forEach((b) => b.setAttribute('aria-label', b.dataset.v === 'cards' ? 'Ver em cartões' : 'Ver em tabela'));
  const menu = (t) => kebab([{ act: 'use', label: 'Usar em Subir em massa', icon: 'massa' }, { act: 'edit', label: 'Editar', icon: 'pencil' }, { act: 'dup', label: 'Duplicar', icon: 'copy' }, 'sep', { act: 'del', label: 'Excluir', icon: 'trash', danger: true }], { id: t.id });
  const usage = (t) => (t.uses ? `<span class="tpl-use"><i class="dot ok"></i><span>Usado em ${t.uses} lote${t.uses === 1 ? '' : 's'}<small>último ${ago(t.last_used)}</small></span></span>` : '<span class="tpl-use"><i class="dot"></i><span>Nunca usado<small>sem lotes ainda</small></span></span>');
  const dest = (t) => { const c = t.config || {}; if (tplKind(t.kind).catalog) { const k = catName(c.catalog?.catalog_id); return ['Catálogo', k ? `${k.name} · ${num(k.products)} produtos` : 'não escolhido']; } return ['Destino', tplHost(c.ad?.landing_page_url) || '—']; };
  const card = (t) => { if (t.platform === 'meta') return metaCard(t); const c = t.config || {}, k = tplKind(t.kind), [dl, dv] = dest(t);
    return `<article class="tpl-card" data-id="${t.id}"><div class="tpl-top"><span class="tpl-ico">${ic(k.catalog ? 'catalogos' : 'globe')}</span><span class="tpl-badge">${k.catalog ? 'Catálogo' : 'Site'}</span><span class="tpl-badge${k.manual ? '' : ' smart'}">${k.manual ? 'Manual' : 'Smart+'}</span>${menu(t)}</div>
      <a class="tpl-name" href="#modelos/${t.id}"><b>${esc(t.name)}</b><span class="mono">${esc(tplSlug(c.product) || 'sem produto')}</span></a>
      <dl class="tpl-dl"><div><dt>Orçamento ${tplBudgetLabel(t.kind, c)}</dt><dd><span class="mono">${money(c.budget?.amount)}</span><small>/dia</small></dd></div><div><dt>Busca</dt><dd>${esc(tplEvent(c.optimization_event))}</dd></div>
        <div><dt>Público</dt><dd>${esc(tplAudience(c))}</dd></div><div><dt>${dl}</dt><dd title="${esc(dv)}">${esc(dv)}</dd></div></dl>
      <div class="tpl-foot">${usage(t)}<a class="btn sm" href="#modelos/${t.id}">${ic('pencil')}Editar</a><a class="btn sm primary" href="#massa?modelo=${t.id}">${ic('massa')}Usar</a></div></article>`; };
  const draw = () => {
    const q = fold(st.q);
    let rows = list.filter((t) => (st.f === 'all' || PLAT() === 'meta' || (st.f === 'cat') === tplKind(t.kind).catalog) && (!q || fold(`${t.name} ${t.config?.product} ${t.config?.ad?.landing_page_url}`).includes(q)));
    rows = rows.sort(st.sort === 'name' ? (a, b) => a.name.localeCompare(b.name, 'pt-BR') : st.sort === 'edited' ? (a, b) => new Date(b.updated_at) - new Date(a.updated_at) : (a, b) => new Date(b.last_used || 0) - new Date(a.last_used || 0) || new Date(b.updated_at) - new Date(a.updated_at));
    const box = $('#tlist');
    if (!rows.length) { box.innerHTML = `<div class="tpl-none">${ic('search')}<div><b>Nenhum modelo com “${esc(st.q)}”</b><small>Tente o nome do produto ou o link</small></div><button class="btn" id="tclr">Limpar busca</button></div>`; $('#tclr').onclick = () => { st.q = ''; st.f = 'all'; route(); }; return; }
    box.innerHTML = st.vw === 'table'
      ? `<div class="card tpl-table"><table><thead><tr><th>Modelo</th><th>Tipo</th><th class="n">Orçamento</th><th>Público</th><th>Uso</th><th>Editado</th><th></th></tr></thead><tbody>${rows.map((t) => `<tr data-id="${t.id}"><td><a href="#modelos/${t.id}"><b>${esc(t.name)}</b></a><div class="mono faint">${esc(tplSlug(t.config?.product))}</div></td><td>${esc(tplKindShort(t.kind))}</td>
          <td class="n nowrap"><span class="mono">${money(t.config?.budget?.amount)}</span><div class="faint small">/dia ${tplBudgetLabel(t.kind, t.config)}</div></td><td class="small">${esc(tplAudience(t.config))}</td><td class="small nowrap">${t.uses ? `${t.uses} lote${t.uses === 1 ? '' : 's'}` : 'nunca'}</td><td class="small nowrap">${ago(t.updated_at)}</td>
          <td class="n nowrap"><a class="btn sm primary" href="#massa?modelo=${t.id}">${ic('massa')}Usar</a> ${menu(t)}</td></tr>`).join('')}</tbody></table></div>`
      : `<div class="tpl-grid">${rows.map(card).join('')}<a class="tpl-new" href="#modelos/novo"><span>${ic('plus')}</span><b>Novo modelo</b><small>do zero ou de um pronto</small></a></div>`;
  };
  draw();
  $('#tq').oninput = (e) => { st.q = e.target.value; draw(); };
  $('#tf') && ($('#tf').onchange = () => { st.f = segValue($('#tf')); draw(); });
  $('#ts').onchange = (e) => { st.sort = e.target.value; draw(); };
  $('#tv').onchange = () => { st.vw = segValue($('#tv')); localStorage.setItem(TPL_VIEW, st.vw); draw(); };
  const dup = async (t) => {
    const r = await api('POST', '/api/templates', { name: `${t.name} (cópia)`, kind: t.kind, platform: t.platform, config: t.config });
    await route(); toastAction(`Modelo duplicado · ${r.name}`, 'Editar', () => { location.hash = `#modelos/${r.id}`; });
  };
  $('#tlist').addEventListener('click', async (e) => {
    const b = e.target.closest('.kb-menu [data-act]'); if (!b) return;
    const t = list.find((x) => String(x.id) === b.closest('.kb').dataset.id);
    const a = b.dataset.act;
    if (a === 'use') location.hash = `#massa?modelo=${t.id}`;
    else if (a === 'edit') location.hash = `#modelos/${t.id}`;
    else if (a === 'dup') run(null, () => dup(t));
    else if (a === 'del') {
      const d = modal(`Excluir “${esc(t.name)}”?`, `<div class="tpl-del"><span class="tpl-del-ico">${ic('trash')}</span><p class="muted">Os lotes já criados com ele continuam iguais.</p></div>
        <div class="tpl-del-use">${ic('massa')}<span>${t.uses ? `Usado em ${t.uses} lote${t.uses === 1 ? '' : 's'}` : 'Nunca usado'}</span><button type="button" class="btn sm ghost" data-dupfirst>${ic('copy')}Duplicar antes</button></div>`,
        `<button class="btn danger solid" data-ok>${ic('trash')}Excluir modelo</button>`, (dlg) => {
          dlg.querySelector('[data-dupfirst]').onclick = (ev) => run(ev.currentTarget, async () => { await api('POST', '/api/templates', { name: `${t.name} (cópia)`, kind: t.kind, config: t.config }); toast('Cópia criada'); ev.target.closest('button').disabled = true; });
          dlg.querySelector('[data-ok]').onclick = (ev) => run(ev.currentTarget, async () => { await api('DELETE', `/api/templates/${t.id}`); dlg.close(); toast('Modelo excluído'); route(); });
        });
      void d;
    }
  });
};

/* ---------- Meta: cartão e formulário do modelo ---------- */
const MT_EVENTS = [['PURCHASE', 'Compra'], ['INITIATED_CHECKOUT', 'Início de finalização da compra'], ['ADD_TO_CART', 'Adicionar ao carrinho']];
const MT_CTA = { SHOP_NOW: 'Comprar agora', BUY_NOW: 'Comprar', LEARN_MORE: 'Saiba mais', ORDER_NOW: 'Peça agora', GET_OFFER: 'Obter oferta', SIGN_UP: 'Cadastre-se' };
const mtAudience = (c) => (c.mode === 'manual' ? `${(c.targeting?.countries || ['BR']).join(', ')} · ${c.targeting?.age_min || 18}–${c.targeting?.age_max || 65} anos${c.targeting?.placements === 'feeds_reels' ? ' · Feed e Reels' : ''}` : 'Advantage+ (a Meta escolhe)');
function metaCard(t) {
  const c = t.config || {};
  return `<article class="tpl-card" data-id="${t.id}"><div class="tpl-top"><span class="tpl-ico">${ic('catalogos')}</span><span class="tpl-badge">Meta · Catálogo</span><span class="tpl-badge${c.mode === 'manual' ? '' : ' smart'}">${c.mode === 'manual' ? 'Manual' : 'Advantage+'}</span>${kebab([{ act: 'use', label: 'Usar em Subir em massa', icon: 'massa' }, { act: 'edit', label: 'Editar', icon: 'pencil' }, { act: 'dup', label: 'Duplicar', icon: 'copy' }, 'sep', { act: 'del', label: 'Excluir', icon: 'trash', danger: true }], { id: t.id })}</div>
    <a class="tpl-name" href="#modelos/${t.id}"><b>${esc(t.name)}</b><span class="mono">${esc(tplSlug(c.product) || 'sem produto')}</span></a>
    <dl class="tpl-dl"><div><dt>Orçamento por conjunto</dt><dd><span class="mono">${money(c.budget?.amount)}</span><small>/dia</small></dd></div><div><dt>Otimiza para</dt><dd>${esc((MT_EVENTS.find((e) => e[0] === (c.optimization_event || 'PURCHASE')) || [, 'Compra'])[1])}</dd></div>
      <div><dt>Público</dt><dd>${esc(mtAudience(c))}</dd></div><div><dt>Página</dt><dd>${esc(c.page_name || '—')}</dd></div></dl>
    <div class="tpl-foot">${t.uses ? `<span class="tpl-use"><i class="dot ok"></i><span>Usado em ${t.uses} lote${t.uses === 1 ? '' : 's'}<small>último ${ago(t.last_used)}</small></span></span>` : '<span class="tpl-use"><i class="dot"></i><span>Nunca usado<small>sem lotes ainda</small></span></span>'}<a class="btn sm" href="#modelos/${t.id}">${ic('pencil')}Editar</a><a class="btn sm primary" href="#massa?modelo=${t.id}">${ic('massa')}Usar</a></div></article>`;
}

async function editMetaTemplate(t, { cats, nextLote }) {
  const md = await api('GET', '/api/meta').catch(() => ({ pages: [], connections: [] }));
  const c = JSON.parse(JSON.stringify(t?.config || { mode: 'advantage', budget: { amount: 20 }, optimization_event: 'PURCHASE', ad: { text: '', call_to_action: 'SHOP_NOW', utm: STATUS.metaDefaultUtm }, targeting: { countries: ['BR'], age_min: 18, age_max: 65, placements: 'automatic' } }));
  c.targeting ||= {}; c.ad ||= {}; c.budget ||= {};
  const metaCats = (cats.catalogs || []).filter((k) => k.meta_catalog_id);
  const noConn = !md.connections?.length;
  view().innerHTML = `<div class="head"><div class="eyebrow">${ic('modelos')}Modelos · Meta</div><h1>${t ? 'Editar modelo' : 'Novo modelo'}</h1>
    <div class="push"><a class="btn ghost" href="#modelos">Cancelar</a><button class="btn primary" id="mtSave">${ic('check')}Salvar modelo</button></div></div>
  ${noConn ? `<div class="card mt-note">${ic('alert')}<span>Conecte o portfólio da Meta em <a href="#conexoes">Conexões</a> para escolher a Página e as contas.</span></div>` : ''}
  <div class="mt-grid">
    <section class="card mt-box"><h2>Campanha</h2>
      ${field('Nome do modelo', `<input id="mtName" maxlength="80" value="${esc(t?.name || '')}" placeholder="Ex.: Loja · catálogo">`)}
      ${field('Tipo', seg('mtMode', [['advantage', 'Catálogo · Advantage+'], ['manual', 'Catálogo · manual']], c.mode || 'advantage'), 'Advantage+: a Meta acha o público. Manual: você define país, idade e posicionamentos.')}
      ${field('Catálogo', metaCats.length ? `<select id="mtCat">${metaCats.map((k) => `<option value="${esc(k.catalog_id)}"${k.catalog_id === c.catalog?.catalog_id ? ' selected' : ''}>${esc(k.name)} · ${num(k.valid ?? k.products ?? 0)} produtos</option>`).join('')}</select>` : '<p class="small warn-t mt-inl">Nenhum catálogo publicado na Meta ainda. Publique em Catálogos → Publicar → Feed na Meta.</p>', 'Um anúncio por produto do catálogo, com o vídeo do próprio produto.')}
      <div class="mt-two">${field('Orçamento por conjunto', `<div class="mt-money"><span>R$</span><input id="mtBudget" inputmode="decimal" value="${esc(String(c.budget.amount ?? 20).replace('.', ','))}"><span class="faint">/dia</span></div>`)}
        ${field('Otimizar para', `<select id="mtEvent">${MT_EVENTS.map(([k, l]) => `<option value="${k}"${k === (c.optimization_event || 'PURCHASE') ? ' selected' : ''}>${l}</option>`).join('')}</select>`, 'Evento do pixel ligado ao catálogo.')}</div>
      ${field('Produto (para os nomes)', `<input id="mtProd" maxlength="24" value="${esc(c.product || '')}" placeholder="ex.: kitverao">`)}
      <div class="mt-name"><span class="faint small">Nome das campanhas</span><code class="mono" id="mtNamePrev"></code></div>
    </section>
    <section class="card mt-box"><h2>Quem aparece no anúncio</h2>
      ${field('Página do Facebook', md.pages?.length ? `<select id="mtPage">${md.pages.map((p) => `<option value="${esc(p.page_id)}"${p.page_id === c.page_id ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select>` : '<p class="small faint mt-inl">Nenhuma Página liberada na conexão.</p>', 'A Meta não deixa criar identidade: o anúncio sai em nome de uma Página do portfólio.')}
      <div class="mt-ig" id="mtIg"></div>
      ${field('Texto do anúncio', `<textarea id="mtText" rows="3" maxlength="2000" placeholder="Ex.: Confira o kit com frete grátis">${esc(c.ad.text || '')}</textarea>`)}
      ${field('Botão', `<select id="mtCta">${(STATUS.metaCta || Object.keys(MT_CTA)).map((k) => `<option value="${k}"${k === (c.ad.call_to_action || 'SHOP_NOW') ? ' selected' : ''}>${MT_CTA[k] || k}</option>`).join('')}</select>`)}
      <label class="mt-check"><input type="checkbox" checked disabled><span>Só o vídeo do produto, sem melhorias automáticas da Meta</span></label>
      ${field('UTMs do link', `<input id="mtUtm" class="mono" value="${esc(c.ad.utm ?? STATUS.metaDefaultUtm)}">`, 'Vão no fim do link de cada produto, para as vendas voltarem para a campanha certa.')}
    </section>
  </div>
  <section class="card mt-box" id="mtAud"><h2>Público</h2><div id="mtAudBody"></div></section>`;
  const audBody = () => {
    const manual = segValue($('#mtMode')) === 'manual';
    $('#mtAudBody').innerHTML = manual ? `<div class="mt-three">
        ${field('Países', `<input id="mtCountries" class="mono" value="${esc((c.targeting.countries || ['BR']).join(', '))}" placeholder="BR, PT">`, 'Siglas de 2 letras, separadas por vírgula.')}
        ${field('Idade', `<div class="mt-age"><input id="mtAgeMin" inputmode="numeric" value="${esc(c.targeting.age_min ?? 18)}" aria-label="Idade mínima"><span>a</span><input id="mtAgeMax" inputmode="numeric" value="${esc(c.targeting.age_max ?? 65)}" aria-label="Idade máxima"></div>`)}
        ${field('Posicionamentos', seg('mtPlace', [['automatic', 'Automático'], ['feeds_reels', 'Feed e Reels']], c.targeting.placements || 'automatic'))}</div>`
      : `<p class="muted mt-adv">${ic('sparkles')}No Advantage+ a Meta escolhe o público e os posicionamentos sozinha, dentro do Brasil. Troque para "manual" para definir país, idade e posicionamentos.</p>`;
  };
  const ig = () => { const p = (md.pages || []).find((x) => x.page_id === $('#mtPage')?.value); $('#mtIg').innerHTML = p ? (p.instagram_username ? `<span class="pill ok"><i></i>Instagram @${esc(p.instagram_username)}</span>` : '<span class="pill"><i></i>sem Instagram ligado: sai só no Facebook</span>') : ''; };
  const namePrev = () => { $('#mtNamePrev').textContent = tplFill('{produto}_{data}_L{lote}_{conta}_{n}', { produto: tplSlug($('#mtProd').value) || 'produto', data: new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }).replace('/', ''), lote: nextLote, conta: 'ContaMeta01', n: '01' }); };
  audBody(); ig(); namePrev();
  $('#mtMode').addEventListener('change', audBody);
  $('#mtPage') && ($('#mtPage').onchange = ig);
  $('#mtProd').oninput = namePrev;
  $('#mtSave').onclick = (e) => run(e.currentTarget, async () => {
    const name = $('#mtName').value.trim();
    if (!name) throw new Error('dê um nome ao modelo');
    if (!$('#mtCat')) throw new Error('publique um catálogo na Meta antes');
    if (!$('#mtPage')) throw new Error('libere uma Página na conexão com a Meta');
    const amount = Number(String($('#mtBudget').value).replace(/\./g, '').replace(',', '.'));
    if (!(amount > 0)) throw new Error('informe o orçamento por dia');
    const manual = segValue($('#mtMode')) === 'manual';
    const page = (md.pages || []).find((x) => x.page_id === $('#mtPage').value);
    const cfg = { ...c, mode: manual ? 'manual' : 'advantage', catalog: { catalog_id: $('#mtCat').value }, page_id: page.page_id, page_name: page.name, budget: { amount },
      optimization_event: $('#mtEvent').value, product: $('#mtProd').value.trim(), ad: { text: $('#mtText').value.trim(), call_to_action: $('#mtCta').value, utm: $('#mtUtm').value.trim() } };
    if (manual) {
      const countries = $('#mtCountries').value.toUpperCase().split(/[\s,;]+/).filter((x) => /^[A-Z]{2}$/.test(x));
      const amin = Number($('#mtAgeMin').value), amax = Number($('#mtAgeMax').value);
      if (!countries.length) throw new Error('informe ao menos um país (ex.: BR)');
      if (!(amin >= 13 && amax <= 65 && amin <= amax)) throw new Error('idade de 13 a 65 anos');
      cfg.targeting = { countries, age_min: amin, age_max: amax, placements: segValue($('#mtPlace')) };
    } else cfg.targeting = { countries: ['BR'], age_min: 18, age_max: 65, placements: 'automatic' };
    const r = t ? await api('PUT', `/api/templates/${t.id}`, { name, config: cfg }) : await api('POST', '/api/templates', { name, platform: 'meta', config: cfg });
    toastAction(t ? 'Modelo salvo' : 'Modelo criado', 'Usar em Subir em massa', () => { location.hash = `#massa?modelo=${r.id}`; });
    location.hash = '#modelos';
  });
}

/* ---------- Novo / editar ---------- */
const NAME_VARS = {
  campaign: [['produto', 'Produto'], ['data', 'Data'], ['lote', 'Nº do lote'], ['conta', 'Conta'], ['conta_id', 'ID da conta'], ['n', 'Nº no lote'], ['c', 'Nº na conta']],
  adgroup: [['campanha', 'Nome da campanha'], ['g', 'Nº do conjunto'], ['produto', 'Produto'], ['data', 'Data'], ['lote', 'Nº do lote'], ['conta', 'Conta'], ['n', 'Nº no lote']],
  ad: [['conjunto', 'Nome do conjunto'], ['a', 'Nº do anúncio'], ['video', 'Nome do vídeo'], ['campanha', 'Nome da campanha'], ['produto', 'Produto'], ['data', 'Data'], ['conta', 'Conta']],
};
const NAME_PRESETS = {
  campaign: [['Padrão', '{produto}_{data}_L{lote}_{conta}_{n}'], ['Curto', '{produto}_L{lote}_{n}'], ['Com ID da conta', '{produto}_{data}_L{lote}_{conta_id}_{n}']],
  adgroup: [['Padrão', '{campanha}_cj{g}'], ['Curto', '{produto}_L{lote}_{n}_cj{g}']],
  ad: [['Padrão', '{conjunto}_ad{a}'], ['Com nome do vídeo', '{conjunto}_{video}'], ['Curto', '{produto}_L{lote}_{n}_ad{a}']],
};
const varLabel = (lvl, k) => [...NAME_VARS[lvl], ...NAME_VARS.campaign, ...NAME_VARS.adgroup, ...NAME_VARS.ad].find(([x]) => x === k)?.[1] || k;
const parseName = (p) => { const out = []; String(p || '').replace(/\{(\w+)\}|([^{}]+|[{}])/g, (m, v, t) => { out.push(v ? { v } : { t }); return m; }); return out; };
const joinName = (parts) => parts.map((x) => (x.v ? `{${x.v}}` : x.t)).join('');

// Lista de escolha com busca e fichas (idiomas, interesses, comportamentos); o conteúdo é desenhado em drawPick
const tplPicker = (k, ph) => `<div class="tpl-ctry tpl-pick" data-pick="${k}"><div class="tpl-ctry-top"><span id="pkC-${k}"></span><label class="tpl-ctry-q">${ic('search')}<input data-pq="${k}" placeholder="${ph}" aria-label="${ph}"></label></div><div class="tpl-ctry-list tpl-pick-list" id="pkL-${k}"></div></div>`;
// Verificação de UTM do link (mesma regra de GET /api/utm-check): a atribuição lê o ID no fim de utm_campaign, utm_medium e utm_content.
const TPL_UTM_NEED = [['utm_campaign', '__CAMPAIGN_ID__', 'campanha'], ['utm_medium', '__AID__', 'conjunto'], ['utm_content', '__CID__', 'anúncio']];
function tplUtmIssues(cfg, kind) {
  const base = String(cfg?.ad?.landing_page_url || '').trim();
  if (!base) return { status: tplKind(kind).catalog ? 'skip' : 'no_url', missing: [] };
  if (cfg.ad?.utm !== false && !/__CID__/.test(base)) return { status: 'ok', missing: [] };
  let params; try { params = new URL(base).searchParams; } catch { return { status: 'bad_url', missing: TPL_UTM_NEED.map((x) => x[0]) }; }
  const missing = TPL_UTM_NEED.filter(([k, m]) => !String(params.get(k) || '').includes(m)).map((x) => x[0]);
  return { status: missing.length ? (cfg.ad?.utm === false && missing.length === TPL_UTM_NEED.length ? 'off' : 'partial') : 'ok', missing };
}
const TPL_VERBS = [['WATCHED_TO_END', 'assistiram até o fim'], ['LIKED', 'curtiram'], ['COMMENTED', 'comentaram'], ['SHARED', 'compartilharam']];
const TPL_SCENE = { VIDEO_RELATED: 'Vídeos', CREATOR_RELATED: 'Criadores', HASHTAG_RELATED: 'Hashtags' };
const TPL_AUD_TYPE = (a) => (a.lookalike ? 'Semelhante' : /file|arquivo/i.test(a.type) ? 'Lista de clientes' : /web|site|pixel/i.test(a.type) ? 'Visitantes do site' : /engag|envolv/i.test(a.type) ? 'Envolvimento' : 'Personalizado');

async function editTemplate(t, { cats, nextLote }) {
  const qsKind = new URLSearchParams(location.hash.split('?')[1] || '').get('tipo');
  const c0 = structuredClone(t?.config || {});
  const S = { name: t?.name || '', kind: t?.kind || ((STATUS.kindsOffered || []).includes(qsKind) ? qsKind : (STATUS.kindsOffered || [])[0] || 'catalog_ads'), c: c0 };
  const C = S.c;
  C.naming = { ...TPL_NAMING, ...(C.naming || {}) };
  C.budget = { mode: 'BUDGET_MODE_DAY', amount: 50, ...(C.budget || {}) };
  if (!C.budget.level) C.budget.level = tplKind(S.kind).manual ? 'adgroup' : 'campaign';
  C.optimization_event ||= 'SHOPPING';
  C.bid = { type: 'BID_TYPE_NO_BID', ...(C.bid || {}) };
  C.schedule = { start: '', ...(C.schedule || {}) };
  C.pixel = { mode: 'first', name: '', ...(C.pixel || {}) };
  C.targeting = { location_ids: ['3469034'], gender: 'GENDER_UNLIMITED', age_groups: [], ...(C.targeting || {}) };
  if (!C.targeting.location_ids?.length) C.targeting.location_ids = ['3469034'];
  C.targeting.languages ||= []; C.targeting.interest_category_ids ||= []; C.targeting.actions ||= [];
  C.targeting.audience_names ||= []; C.targeting.excluded_audience_names ||= [];
  C.placements ??= 'auto';
  C.identity = { display_name: '', ...(C.identity || {}) };
  C.ad = { call_to_action: 'SHOP_NOW', landing_page_url: '', utm: true, texts: [], ...(C.ad || {}) };
  if (!C.ad.texts.length) C.ad.texts = [''];
  C.catalog = { catalog_id: '', bc_id: '', product_set_id: '', ...(C.catalog || {}) };
  C.extra ||= {};
  const linked = cats.catalogs.filter((k) => k.bc_id);
  const ui = { lvl: 'campaign', sep: '_', extraTxt: Object.fromEntries(['campaign', 'adgroup', 'ad', 'creative'].map((l) => [l, C.extra[l] ? JSON.stringify(C.extra[l], null, 2) : ''])), xl: 'campaign', calc: 10, showUrl: false, cq: '', pq: {}, aq: '' };
  // Público avançado: listas do TikTok carregadas depois da primeira pintura
  const OPT = { source: 'loading', languages: [], interests: [], actions: [], os_versions: { ANDROID: [], IOS: [] } };
  let AUD = null; // { accounts, list } ou { error }
  let utmSaved = null; // resultado do servidor para o modelo salvo (vale enquanto o link e a chave não mudarem)
  const act0 = C.targeting.actions.find((a) => a.action_scene === 'VIDEO_RELATED') || C.targeting.actions[0];
  ui.actPer = Number(act0?.action_period) || 15;
  ui.actVerbs = act0?.action_scene === 'VIDEO_RELATED' && act0.video_user_actions?.length ? [...act0.video_user_actions] : TPL_VERBS.map(([k]) => k);
  const sceneOf = new Map(C.targeting.actions.flatMap((a) => (a.action_category_ids || []).map((i) => [String(i), a.action_scene])));
  const snapshot = () => JSON.stringify({ n: S.name, k: S.kind, c: collect() });
  const kindCard = (k) => { const m = tplKind(k), off = m.catalog && !linked.length;
    return `<button type="button" class="opt-card tpl-kind${S.kind === k ? ' on' : ''}" data-kind="${k}"${off ? ' disabled title="Ligue um catálogo ao TikTok em Catálogos"' : ''}>
      <span class="tk-ill ${m.catalog ? 'cat' : 'web'} ${m.manual ? 'man' : 'auto'}${m.generated ? ' gen' : ''}" aria-hidden="true"><i></i><i></i><i></i><em>${m.manual ? '' : ic('sparkles')}</em></span>
      <span class="tk-txt"><small class="mono">${m.generated ? 'ANÚNCIO DE CATÁLOGO' : m.catalog ? 'SEU VÍDEO + CATÁLOGO' : 'SITE'}</small><b>${m.manual ? 'Controle manual' : 'Smart+ automático'}</b><span>${m.generated ? (m.manual ? 'Vídeo de cada produto; você define o público' : 'Vídeo de cada produto; o TikTok otimiza') : m.catalog ? (m.manual ? 'Seus vídeos + seus produtos' : 'Vídeos, produtos e otimização') : (m.manual ? 'Você define cada detalhe' : 'O TikTok otimiza para você')}</span>
      <span class="tk-tag">${m.generated ? 'O vídeo de cada produto' : m.catalog ? 'Seu vídeo com os produtos' : m.manual ? '1 vídeo por anúncio' : 'Vídeos combinados'}</span></span><span class="radio"></span></button>`; };
  // Simples: o essencial à vista; o resto em "Mais opções" (fechado). Um tipo só: o seletor de tipo some.
  const kindList = [...new Set([...(STATUS.kindsOffered || Object.keys(STATUS.kinds)), ...(t ? [t.kind] : [])])];
  const SECS = [['tipo', 'Modelo'], ['cat', 'Catálogo'], ['orc', 'Orçamento'], ['pub', 'Público'], ['anuncio', 'Anúncio'], ['mais', 'Mais opções']];
  view().innerHTML = `<div class="tpl-form">
  <div class="head tpl-head"><nav class="crumbs"><a href="#modelos">${ic('modelos')}Modelos</a>${ic('chevron')}<span>${t ? esc(t.name) : 'Novo modelo'}</span></nav>
    <h1>${t ? 'Editar modelo' : 'Novo modelo'}</h1><span class="pill" id="draftPill">${t ? 'Salvo' : 'Rascunho'}</span>
    <div class="push"><nav class="tpl-secnav" id="secnav">${SECS.map(([id, l], i) => `<a href="#" data-sec="${id}"><span class="mono">${tplPad(i + 1)}</span>${l}<i></i></a>`).join('')}</nav><a class="btn" href="#modelos">${ic('back')}Voltar</a></div></div>
  <div class="tpl-cols"><div class="tpl-main">

  <section class="card" id="s-tipo">${secHead(1, 'Modelo', '', false)}
    <div class="tpl-2">${field('Nome do modelo', `<input id="name" value="${esc(S.name)}" maxlength="120">`, 'Só você vê este nome, aqui no Kardume. Ex.: o produto e o país.')}
      ${field('Produto', `<div class="tpl-prod"><input id="product" value="${esc(C.product || '')}" maxlength="80"><span class="mono" id="prodSlug"></span></div>`, 'Entra no nome das campanhas sem espaço nem acento (até 24 letras). Dá para trocar em cada lote.')}</div>
    ${kindList.length > 1 ? `    <div class="fld tpl-kinds-f"><label>Tipo de campanha${tip('Tudo sai pelo Smart+ do TikTok. Anúncio de catálogo: 1 anúncio por produto da planilha, com o vídeo do produto (coluna video_link) e ligado a ele. Controle manual: você define orçamento, público, posicionamento e lance. Automático: o TikTok amplia o público e otimiza.')}</label>
      <div class="tpl-kinds">${kindList.map(kindCard).join('')}</div></div>` : ''}
  </section>

  <section class="card" id="s-cat">${secHead(2, 'Catálogo', '', false)}<div id="catBody"></div></section>

  <section class="card" id="s-orc">${secHead(3, 'Orçamento', '', false)}
      <div class="fld"><label>Valor diário${tip('Na moeda de cada conta. No Smart+ o diário é dinâmico: o TikTok pode gastar um pouco mais num dia e menos em outro, mantendo a média da semana.')}</label>${stepper('bamount', num(C.budget.amount, 2), { min: 1, max: 1000000, step: 5, dec: 2, prefix: 'R$', suffix: '<span id="bsuf"></span>' })}
        <div class="pchips" id="bquick">${[30, 50, 100, 200].map((v) => `<button type="button" class="pchip mono" data-amt="${v}">R$ ${v}</button>`).join('')}</div></div>
  </section>

  <section class="card" id="s-pub">${secHead(4, 'Público', '', false)}
    <div class="fld"><label>Países${tip('Os anúncios só aparecem para quem está nesses países.')}</label>
      <div class="tpl-ctry" id="ctry"><div class="tpl-ctry-top"><span id="ctryChips"></span><label class="tpl-ctry-q">${ic('search')}<input id="ctryQ" placeholder="Buscar país" aria-label="Buscar país"></label></div><div class="tpl-ctry-list" id="ctryList"></div></div></div>
  </section>

  <section class="card" id="s-anuncio">${secHead(5, 'Anúncio', '', false)}
      <div class="fld tpl-one"><label>Nome e foto que aparecem no anúncio${tip('Sem foto: usa a identidade com esse nome em cada conta (ou cria). Com foto: o Kardume envia a foto para cada conta e cria a identidade com nome e foto; nos lotes seguintes, reaproveita.')}</label><div class="tpl-ident"><span class="avatar sm" id="idAv"></span><input id="idname" value="${esc(C.identity.display_name || '')}" maxlength="40" aria-label="Nome que aparece no anúncio"></div>
        <div class="row tpl-idph"><button type="button" class="btn sm" id="idUp">${ic('upload')}Enviar foto</button><button type="button" class="btn sm ghost" id="idLib">${ic('image')}Da minha mídia</button><button type="button" class="btn sm ghost danger" id="idRm"${C.identity.image_url ? '' : ' hidden'}>Tirar a foto</button><input type="file" id="idFile" hidden accept="image/jpeg,image/png,image/webp"></div>
        <small class="faint tpl-idmsg" id="idMsg">Foto quadrada, de preferência o logo. Se não for quadrada, cortamos no centro.</small></div>
    <div class="fld"><label>Textos do anúncio${tip('No controle manual cada anúncio usa um texto, em rodízio. No Smart+ automático o TikTok combina todos com os vídeos.')}<span class="opt tpl-lim">até 100 caracteres cada</span></label><div id="texts" class="tpl-texts"></div>
      <button type="button" class="tpl-addtxt" id="addTxt">${ic('plus')}Adicionar texto</button></div>
  </section>

  <section class="card tpl-more" id="s-mais"><details id="moreD"><summary><span class="sec-n mono">06</span><b>Mais opções</b><span class="faint small">nomes, lance, pixel, idade, posicionamento, link, botão</span><span class="sec-ok"></span>${ic('down')}</summary>
    <div class="tpl-more-b">
    <h3 class="tpl-more-h">Nomes das campanhas</h3>
    <div class="tpl-nm-top">${seg('nlvl', [['campaign', 'Campanha'], ['adgroup', 'Conjunto'], ['ad', 'Anúncio']], 'campaign')}
      <div class="tpl-sep"><span class="muted small">Separador</span>${seg('nsep', [['_', '_'], ['-', '-'], ['.', '.']], '_')}</div></div>
    <div class="tpl-nm-row"><span class="tpl-nm-l" id="nmLabel"></span><span class="muted small tpl-pre-l">Modelos prontos</span><div class="row" id="nmPresets"></div></div>
    <div class="tpl-tokens" id="tokens"></div>
    <div class="tpl-ins"><span class="muted small">Inserir</span><div class="row" id="nmIns"></div></div>
    <div class="tpl-prev"><div class="tpl-prev-h"><b>Prévia</b><span class="muted small" id="prevCtx"></span><span id="uniq"></span></div><div id="prevRows"></div></div>
    <h3 class="tpl-more-h">Orçamento e entrega</h3>
    <div class="tpl-2">
      <div class="fld"><label>Onde fica o orçamento${tip('Por conjunto (ABO): cada conjunto tem o seu valor diário, bom para testar criativos. Por campanha (CBO): um valor para a campanha toda e o TikTok divide entre os conjuntos.')}<span id="recBudget"></span></label>${seg('blevel', [['adgroup', 'Por conjunto <small>ABO</small>'], ['campaign', 'Por campanha <small>CBO</small>']], C.budget.level)}</div>
    </div>
    <div class="fld"><label>O que o TikTok deve buscar${tip('O evento do pixel que o TikTok vai otimizar. Para venda, use Compra.')}</label>
      <div class="tpl-events">${TPL_EVENTS.map(([k, l, i]) => `<button type="button" class="opt-card sm${C.optimization_event === k ? ' on' : ''}" data-ev="${k}">${ic(i)}<b>${l}</b></button>`).join('')}</div></div>
    <div class="tpl-2">
      <div class="fld"><label>Lance${tip('Menor custo: o TikTok gasta o orçamento buscando o máximo de resultados. Custo-alvo: tenta manter o custo médio por resultado perto do valor que você der.')}</label>${seg('bid', [['BID_TYPE_NO_BID', 'Menor custo'], ['BID_TYPE_CUSTOM', 'Custo-alvo']], C.bid.type)}
        <div id="bidBox" class="tpl-cond">${stepper('bidamt', C.bid.amount ? num(C.bid.amount, 2) : '', { min: 0, max: 100000, step: 1, dec: 2, prefix: 'R$', suffix: 'por resultado' })}</div></div>
      <div class="fld"><label>Pixel sugerido${tip('O pixel de cada conta é escolhido por você na revisão do lote, conta por conta. Aqui você só diz qual vem marcado: o primeiro da conta ou o que tiver este nome.')}</label>${seg('pxmode', [['first', 'Primeiro da conta'], ['name', 'Pelo nome']], C.pixel.mode)}
        <div id="pxBox" class="tpl-cond"><label class="tpl-ico-in">${ic('target')}<input id="pxname" value="${esc(C.pixel.name || '')}" aria-label="Nome do pixel"></label></div></div>
    </div>
    <div class="tpl-2">
      <div class="fld"><label>Início${tip('Tudo nasce pausado. O horário de início só vale depois que você ativar o lote.')}</label><div class="tpl-when" id="startBox"></div></div>
      <div class="fld"><label>Término${tip('Sem término, os conjuntos rodam até você pausar.')}</label><div class="tpl-when" id="endBox"></div></div>
    </div>
    <h3 class="tpl-more-h">Público e posicionamento</h3>
    <div class="fld"><label>Idade${tip('Sem nenhuma faixa marcada, vale para todas as idades.')}</label>
      <div class="tpl-ages"><button type="button" class="pchip" data-age="all">Todas</button><span class="tpl-vsep"></span>${TPL_AGES.map(([k, l]) => `<button type="button" class="pchip mono" data-age="${k}">${l}</button>`).join('')}</div>
      <div class="tpl-agebar" id="agebar">${TPL_AGES.map(() => '<i></i>').join('')}</div></div>
    <div class="tpl-2">
      <div class="fld"><label>Gênero</label>${seg('gender', Object.entries(TPL_GENDER), C.targeting.gender)}</div>
      <div class="fld"><label>Sistema do celular${tip('Mostra os anúncios só para quem usa Android ou iPhone. Dá para pedir uma versão mínima do sistema.')}</label><div class="tpl-os">${seg('os', [['all', 'Todos'], ['ANDROID', 'Android'], ['IOS', 'iOS']], C.targeting.operating_systems?.length === 1 ? C.targeting.operating_systems[0] : 'all')}<select id="osmin" aria-label="Versão mínima do sistema"></select></div></div>
    </div>
    <details class="tpl-advp" id="advP"${tplAdvCount(C.targeting) ? ' open' : ''}><summary><span class="tpl-advp-i">${ic('sliders')}</span><b>Público avançado</b><span class="pill" id="advN"></span>${tip('Idiomas, interesses, comportamentos e públicos da conta. Sem nada marcado, o TikTok não filtra por esses critérios.')}<span class="faint small push" id="advSrc"></span>${ic('down')}</summary>
      <div class="tpl-advp-b">
        <div class="fld"><label>Idiomas${tip('Idioma do aplicativo TikTok da pessoa.')}</label>${tplPicker('lang', 'Buscar idioma')}</div>
        <div class="fld"><label>Interesses${tip('Categorias de interesse do TikTok, calculadas pelo que a pessoa assiste e com que interage a longo prazo.')}</label>${tplPicker('int', 'Buscar interesse')}</div>
        <div class="fld"><label>Comportamentos${tip('Quem interagiu recentemente com vídeos ou criadores desses assuntos. Vale para os últimos 7 ou 15 dias.')}</label>${tplPicker('act', 'Buscar comportamento')}
          <div class="tpl-act-o" id="actOpts"><span class="muted small">Nos últimos</span>${seg('actper', [['7', '7 dias'], ['15', '15 dias']], String(ui.actPer))}<span class="tpl-vsep"></span><span class="muted small">Com vídeos, quem</span><div class="pchips" id="actVerbs"></div></div></div>
        <div class="fld"><label>Públicos personalizados e semelhantes${tip('Os públicos são de cada conta. O modelo guarda o nome e, em cada conta, usa o público com esse nome. Conta sem o público incluído dá erro no lote; exclusão que falta é ignorada.')}</label><div id="audBox" class="tpl-aud"></div></div>
      </div></details>
    <div class="fld"><label>Onde aparece</label><div class="tpl-2">
      <button type="button" class="opt-card" data-place="auto">${ic('sparkles')}<span><b>Automático</b><small>TikTok e apps parceiros</small></span><span class="radio"></span></button>
      <button type="button" class="opt-card" data-place="tiktok">${ic('phone')}<span><b>Só TikTok</b><small>Feed Para Você</small></span><span class="radio"></span></button></div></div>
    <h3 class="tpl-more-h">Anúncio</h3>
    <div class="tpl-2">
      <div class="fld"><label>Link de destino${tip('A página que abre ao tocar no anúncio.')}</label><label class="tpl-ico-in">${ic('globe')}<input id="url" type="url" inputmode="url" value="${esc(C.ad.landing_page_url || '')}" aria-label="Link de destino"><span id="urlOk"></span></label></div>
    </div>
    <div class="tpl-utm"><div class="tpl-utm-h">${toggle('utm', C.ad.utm !== false, '<b>Rastrear vendas por anúncio</b>')}${tip('Acrescenta ao link os parâmetros com nome e ID da campanha, do conjunto e do anúncio. É assim que o Kardume liga cada venda ao anúncio certo.')}<button type="button" class="btn sm ghost" id="showUrl">${ic('eye')}Ver link final</button></div>
      <div class="tpl-utm-chips" id="utmChips"><span><em>Origem</em>tiktok</span><span><em>Campanha</em>nome + ID</span><span><em>Conjunto</em>nome + ID</span><span><em>Anúncio</em>nome + ID</span></div><div class="tpl-final mono" id="finalUrl" hidden></div><div id="utmWarn" class="tpl-utmw" hidden></div></div>
    <div class="fld"><label>Botão do anúncio</label><div class="pchips" id="cta">${TPL_CTAS.map(([k, l]) => `<button type="button" class="pchip" data-cta="${k}">${l}</button>`).join('')}</div></div>
    <section class="tpl-advc" id="s-avanc"><details id="advD"${Object.keys(C.extra).length ? ' open' : ''}><summary><span class="sec-n">${ic('code')}</span><b>Ajustes avançados</b><span class="pill">Para especialistas</span>${tip('Campos extras enviados ao TikTok, mesclados por cima do que o Kardume monta, em JSON. Use só se souber o nome exato do campo na API.')}<span class="mono faint" id="xcount"></span>${ic('down')}</summary>
    <div class="tpl-adv">${seg('xl', [['campaign', 'Campanha'], ['adgroup', 'Conjunto'], ['ad', 'Anúncio'], ['creative', 'Criativo']], 'campaign')}<textarea id="xtxt" spellcheck="false" aria-label="Campos extras em JSON"></textarea><span class="small err-t" id="xerr"></span></div></details></section>
    </div></details></section>
  </div>

  <aside class="tpl-side" id="side">
    <div class="card tpl-sum"><div class="tpl-sum-h"><h2>O que este modelo cria</h2><span class="tpl-paused">${ic('pause')}Nasce pausado</span></div><div id="tree"></div><div id="sumKv"></div></div>
    <div class="card tpl-cost"><h2>Gasto diário estimado${tip('Se tudo for ativado e o orçamento for gasto inteiro. Cada lote mostra o valor exato antes de criar.')}</h2><div class="tpl-cost-v"><b class="mono" id="costV"></b><span class="muted">por conta/dia</span></div>
      <div class="tpl-cost-r"><span class="muted small">Campanhas por conta</span>${stepper('calc', ui.calc, { min: 1, max: 500, label: 'Campanhas por conta' })}</div><div id="costBars"></div><div class="kv" id="costAll"></div></div>
    <div class="card tpl-check"><div class="tpl-ring-h"><span class="tpl-ring" id="ring"></span><div><b>Conferência</b><span id="ringTxt"></span></div></div><ul id="checks"></ul></div>
    <div class="card tpl-phone-c"><div class="tpl-sum-h"><h2>Prévia do anúncio</h2><span class="faint small">exemplo</span></div><div class="tpl-phone"><i class="tpl-notch"></i><span class="tpl-play">${ic('play')}</span><div class="tpl-ph-side"><i></i><i></i><i></i></div><div class="tpl-ph-txt"><b id="phName"></b><p id="phText"></p><small>Patrocinado</small><span class="tpl-ph-cta" id="phCta"></span></div></div></div>
  </aside></div>

  <div class="tpl-save" id="saveBar"><span class="dot" id="sbDot"></span><b id="sbTxt"></b><span class="muted small" id="sbDirty"></span>
    <button type="button" class="btn ghost tpl-sum-btn" id="toSum">Resumo</button>
    <div class="push"><button type="button" class="btn ghost" id="discard">Descartar</button><button type="button" class="btn" id="saveUse">${ic('massa')}Salvar e subir em massa</button><button type="button" class="btn primary" id="save">${ic('check')}Salvar modelo</button></div></div>
  </div>`;

  /* ---- coleta ---- */
  const x = (id) => $(`#${id}`);
  const extraParsed = () => { const out = {}; let bad = ''; for (const [l, v] of Object.entries(ui.extraTxt)) { if (!v.trim()) continue; try { const o = JSON.parse(v); if (!o || typeof o !== 'object' || Array.isArray(o)) throw 0; if (Object.keys(o).length) out[l] = o; } catch { bad = l; } } return { out, bad }; };
  function collect() {
    const cfg = structuredClone(C);
    cfg.product = (x('product')?.value ?? C.product ?? '').trim();
    cfg.budget.amount = stepValue(x('bamount'));
    cfg.bid = { type: C.bid.type, amount: C.bid.type === 'BID_TYPE_CUSTOM' && stepValue(x('bidamt')) ? stepValue(x('bidamt')) : undefined };
    cfg.pixel.name = (x('pxname')?.value || '').trim();
    cfg.identity.display_name = (x('idname')?.value || '').trim();
    cfg.ad.landing_page_url = (x('url')?.value || '').trim();
    cfg.ad.utm = !!x('utm')?.checked;
    cfg.ad.texts = C.ad.texts.map((s) => s.trim()).filter(Boolean);
    cfg.extra = extraParsed().out;
    if (!tplKind(S.kind).catalog) cfg.catalog = { catalog_id: '', bc_id: '', product_set_id: '' };
    for (const k of ['start', 'end']) if (!cfg.schedule[k]) delete cfg.schedule[k];
    if (!cfg.schedule.start) cfg.schedule.start = '';
    return cfg;
  }
  const validUrl = (u) => { try { const p = new URL(u); return /^https?:$/.test(p.protocol) && p.host.includes('.'); } catch { return false; } };
  const uniqueNames = () => { const p = C.naming.campaign; return /\{(n|c)\}/.test(p) && /\{(lote|data)\}/.test(p) ? 'ok' : /\{(n|c)\}/.test(p) ? 'old' : 'dup'; };
  const checks = () => {
    const cfg = collect(), k = tplKind(S.kind), list = [];
    list.push(['Nome do modelo', S.name.trim() ? esc(S.name.trim()) : 'dê um nome ao modelo', !!S.name.trim(), 'tipo']);
    const u = uniqueNames();
    list.push(['Nomes únicos por campanha', u === 'ok' ? 'Nº no lote incluído' : u === 'old' ? 'inclua o Nº do lote ou a data' : 'inclua o Nº no lote', u === 'ok', 'mais']);
    if (k.generated && !cfg.ad.landing_page_url) list.push(['Link de destino', 'cada produto leva ao link dele no catálogo', true, 'anuncio']);
    else list.push(['Link de destino', validUrl(cfg.ad.landing_page_url) ? esc(tplHost(cfg.ad.landing_page_url)) : cfg.ad.landing_page_url ? 'link inválido (comece com https://)' : 'informe o link', validUrl(cfg.ad.landing_page_url), 'mais']);
    const long = cfg.ad.texts.filter((s) => s.length > 100).length;
    list.push(['Textos do anúncio', cfg.ad.texts.length ? (long ? `${long} texto(s) passam de 100 caracteres` : `${cfg.ad.texts.length} texto${cfg.ad.texts.length === 1 ? '' : 's'}`) : 'escreva ao menos um', cfg.ad.texts.length > 0 && !long, 'anuncio']);
    if (C.pixel.mode === 'name') list.push(['Nome do pixel', cfg.pixel.name ? esc(cfg.pixel.name) : 'escreva o nome do pixel', !!cfg.pixel.name, 'mais']);
    if (C.bid.type === 'BID_TYPE_CUSTOM') list.push(['Custo-alvo', cfg.bid.amount ? `${money(cfg.bid.amount)} por resultado` : 'informe o valor', !!cfg.bid.amount, 'mais']);
    list.push(['Valor diário', cfg.budget.amount > 0 ? `${money(cfg.budget.amount)}/dia` : 'informe o valor', cfg.budget.amount > 0, 'orc']);
    if (k.catalog) list.push(['Catálogo', cfg.catalog.catalog_id ? esc(linked.find((q) => q.catalog_id === cfg.catalog.catalog_id)?.name || cfg.catalog.catalog_id) : 'escolha o catálogo', !!cfg.catalog.catalog_id, 'cat']);
    const xb = extraParsed().bad; if (xb) list.push(['Ajustes avançados', `JSON inválido em ${{ campaign: 'Campanha', adgroup: 'Conjunto', ad: 'Anúncio', creative: 'Criativo' }[xb]}`, false, 'mais']);
    return list;
  };

  /* ---- partes que se redesenham ---- */
  const drawKinds = () => $$('[data-kind]').forEach((b) => b.classList.toggle('on', b.dataset.kind === S.kind));
  const drawNames = () => {
    const lvl = ui.lvl, parts = parseName(C.naming[lvl]);
    x('nmLabel').innerHTML = `${{ campaign: 'Nome da campanha', adgroup: 'Nome do conjunto', ad: 'Nome do anúncio' }[lvl]}${tip('Clique num bloco abaixo para inserir. O texto entre os blocos você edita à vontade.')}`;
    x('nmPresets').innerHTML = NAME_PRESETS[lvl].map(([l, p]) => `<button type="button" class="btn sm${C.naming[lvl] === p ? ' on' : ''}" data-preset="${esc(p)}">${l}</button>`).join('');
    x('tokens').innerHTML = parts.map((p, i) => (p.v ? `<span class="tok" data-i="${i}"><i></i>${esc(varLabel(lvl, p.v))}<button type="button" data-rm="${i}" aria-label="Remover ${esc(varLabel(lvl, p.v))}">${ic('x')}</button></span>`
      : `<input class="tok-t mono" data-t="${i}" value="${esc(p.t)}" size="${Math.max(1, p.t.length)}" aria-label="Texto entre os blocos">`)).join('') + '<input class="tok-t tok-end mono" data-t="end" value="" size="2" aria-label="Texto no fim">';
    const used = new Set(parts.filter((p) => p.v).map((p) => p.v));
    x('nmIns').innerHTML = NAME_VARS[lvl].map(([k, l]) => `<button type="button" class="pchip${used.has(k) ? ' used' : ''}" data-ins="${k}">${ic(used.has(k) ? 'tick' : 'plus')}${l}</button>`).join('');
    drawPreview();
  };
  const drawPreview = () => {
    const n = tplNames(collect(), { lote: nextLote });
    x('prevCtx').textContent = `Conta01 · lote ${nextLote} · hoje`;
    const u = uniqueNames();
    x('uniq').innerHTML = u === 'ok' ? pill('ok', 'Nomes únicos') : pill('err', 'Nomes podem repetir');
    x('prevRows').innerHTML = [['Campanha', 'modelos', n.campaign], ['Conjunto', 'users', n.adgroup], ['Anúncio', 'video', n.ad]].map(([l, i, v]) => `<div class="tpl-prev-r"><span class="tpl-prev-i">${ic(i)}</span><span class="muted">${l}</span><code class="mono">${esc(v)}</code><button type="button" class="btn icon ghost sm" data-copy="${esc(v)}" aria-label="Copiar ${l}">${ic('copy')}</button></div>`).join('')
      + `<p class="faint small tpl-prev-next">Próxima campanha do lote: <span class="mono">${esc(tplNames(collect(), { lote: nextLote, n: 2, c: 2 }).campaign)}</span></p>`;
  };
  const whenBox = (k) => {
    const v = C.schedule[k] || '', [d, h] = v ? v.split('T') : ['', ''];
    const box = x(`${k}Box`);
    const label = k === 'start' ? `${ic('clock')}Começa 10 min depois de criar` : 'Sem término';
    box.innerHTML = v || box.dataset.open ? `<div class="tpl-dt"><input type="date" data-w="${k}" data-p="d" value="${esc(d || '')}" aria-label="Data"><input type="time" data-w="${k}" data-p="h" value="${esc((h || '').slice(0, 5) || (k === 'start' ? '08:00' : '23:59'))}" aria-label="Hora"><button type="button" class="btn icon ghost" data-wclear="${k}" aria-label="Voltar ao padrão">${ic('x')}</button></div>`
      : `<button type="button" class="pchip on" data-wdef="${k}">${label}</button><button type="button" class="btn icon tpl-cal" data-wopen="${k}" aria-label="Escolher data">${ic('calendar')}</button>`;
  };
  const drawCountries = () => {
    const ids = C.targeting.location_ids;
    x('ctryChips').innerHTML = ids.map((id) => { const c = tplCountry(id); return `<span class="tpl-cc"><b class="mono">${c ? c[0] : 'ID'}</b>${esc(c ? c[1] : id)}<button type="button" data-cdel="${esc(id)}" aria-label="Remover ${esc(c ? c[1] : id)}">${ic('x')}</button></span>`; }).join('');
    const q = fold(ui.cq);
    const TOP = ['BR', 'PT', 'US', 'MX', 'AR', 'CO', 'CL', 'ES'];
    const list = q ? TPL_COUNTRIES.filter((c) => fold(`${c[1]} ${c[0]}`).includes(q)) : TOP.map((k) => TPL_COUNTRIES.find((c) => c[0] === k)).filter(Boolean);
    if (!TPL_COUNTRIES.length) { x('ctryList').innerHTML = '<span class="faint small tpl-pk-msg"><span class="spin"></span>Carregando países</span>'; return; }
    x('ctryList').innerHTML = list.slice(0, q ? 60 : 8).map(([iso, n, id]) => `<button type="button" class="tpl-ci${ids.includes(id) ? ' on' : ''}" data-cid="${id}"><span class="tpl-ck"></span><span class="mono faint">${iso}</span>${esc(n)}</button>`).join('') || '<span class="faint small" style="padding:8px">Nenhum país com esse nome</span>';
  };
  /* ---- público avançado ---- */
  const actIds = () => C.targeting.actions.flatMap((a) => (a.action_category_ids || []).map(String));
  const setActs = (ids) => {
    const by = {};
    for (const i of ids) { const sc = OPT.actions.find((a) => a.id === i)?.scene || sceneOf.get(i) || 'VIDEO_RELATED'; sceneOf.set(i, sc); (by[sc] ||= []).push(i); }
    C.targeting.actions = Object.entries(by).map(([sc, list]) => ({ action_scene: sc, action_period: ui.actPer, video_user_actions: sc === 'CREATOR_RELATED' ? ['FOLLOWING', 'VIEW_HOMEPAGE'] : [...ui.actVerbs], action_category_ids: list }));
  };
  // Árvore em ordem: cada categoria seguida das filhas, com o caminho como subtítulo
  const treeItems = (list, sub = () => '') => {
    const kids = new Map(), byId = new Map(list.map((c) => [c.id, c])), out = [];
    for (const c of list) if (c.parent && byId.has(c.parent)) { if (!kids.has(c.parent)) kids.set(c.parent, []); kids.get(c.parent).push(c); }
    const walk = (c, path) => { out.push({ id: c.id, name: c.name, sub: [sub(c), ...path].filter(Boolean).join(' · ') }); for (const k of kids.get(c.id) || []) walk(k, [...path, c.name]); };
    for (const c of list) if (!c.parent || !byId.has(c.parent)) walk(c, []);
    return out;
  };
  const PK = {
    lang: { items: () => OPT.languages.map((l) => ({ id: l.code, name: l.name, tag: l.code })), sel: () => C.targeting.languages, set: (v) => { C.targeting.languages = v; } },
    int: { items: () => treeItems(OPT.interests), sel: () => C.targeting.interest_category_ids.map(String), set: (v) => { C.targeting.interest_category_ids = v; } },
    act: { items: () => treeItems(OPT.actions.filter((a) => a.scene !== 'HASHTAG_RELATED'), (c) => (c.parent ? '' : TPL_SCENE[c.scene] || '')), sel: actIds, set: setActs },
  };
  const pkCache = {};
  const drawPick = (k) => {
    const P = PK[k], sel = P.sel(), items = (pkCache[k] ||= P.items()), byId = new Map(items.map((i) => [i.id, i]));
    x(`pkC-${k}`).innerHTML = sel.map((id) => { const it = byId.get(id), nm = it ? it.name : OPT.source === 'loading' ? '…' : `ID ${id}`;
      return `<span class="tpl-cc">${it?.tag ? `<b class="mono">${esc(it.tag)}</b>` : ''}${esc(nm)}<button type="button" data-pk="${k}" data-pkdel="${esc(id)}" aria-label="Remover ${esc(nm)}">${ic('x')}</button></span>`; }).join('');
    const box = x(`pkL-${k}`);
    if (OPT.source === 'loading') { box.innerHTML = '<span class="faint small tpl-pk-msg"><span class="spin"></span>Carregando opções do TikTok</span>'; return; }
    if (!items.length) {
      box.innerHTML = OPT.source === 'none' ? `<span class="faint small tpl-pk-msg">Conecte uma conta do TikTok para ver as opções. <a href="#conexoes">Ir para Conexões</a></span>`
        : `<span class="faint small tpl-pk-msg">O TikTok não devolveu esta lista agora.<button type="button" class="btn sm ghost" data-optretry="1">${ic('refresh')}Tentar de novo</button></span>`;
      return;
    }
    const q = fold(ui.pq[k] || '');
    const list = q ? items.filter((i) => fold(`${i.name} ${i.sub || ''} ${i.tag || ''}`).includes(q)) : items;
    box.innerHTML = list.slice(0, 400).map((i) => `<button type="button" class="tpl-ci${sel.includes(i.id) ? ' on' : ''}" data-pk="${k}" data-pid="${esc(i.id)}"><span class="tpl-ck"></span>${i.tag ? `<span class="mono faint">${esc(i.tag)}</span>` : ''}<span class="tpl-ci-t">${hilite(i.name, ui.pq[k])}${i.sub ? `<small>${esc(i.sub)}</small>` : ''}</span></button>`).join('')
      || '<span class="faint small tpl-pk-msg">Nada com esse nome</span>';
  };
  const drawActOpts = () => {
    x('actOpts').hidden = !C.targeting.actions.length;
    x('actVerbs').innerHTML = TPL_VERBS.map(([k, l]) => `<button type="button" class="pchip${ui.actVerbs.includes(k) ? ' on' : ''}" data-verb="${k}">${l}</button>`).join('');
  };
  const drawOs = () => {
    const os = C.targeting.operating_systems?.length === 1 ? C.targeting.operating_systems[0] : '';
    const sel = x('osmin'), key = os === 'IOS' ? 'min_ios_version' : 'min_android_version', vs = OPT.os_versions?.[os] || [];
    sel.hidden = !os || !vs.length;
    sel.innerHTML = `<option value="">Qualquer versão</option>${vs.map((v) => `<option value="${esc(v.version)}"${C.targeting[key] === v.version ? ' selected' : ''}>${esc(os === 'IOS' ? 'iOS' : 'Android')} ${esc(v.version)} ou mais novo</option>`).join('')}`;
  };
  const audMode = (nm) => { const f = (l) => l.some((v) => v.toLowerCase() === nm.toLowerCase()); return f(C.targeting.audience_names) ? 'inc' : f(C.targeting.excluded_audience_names) ? 'exc' : 'off'; };
  const drawAud = () => {
    const box = x('audBox');
    if (!AUD) { box.innerHTML = '<span class="faint small tpl-pk-msg"><span class="spin"></span>Lendo os públicos das contas</span>'; return; }
    if (AUD.error) { box.innerHTML = `<span class="faint small tpl-pk-msg">Não deu para ler os públicos agora.<button type="button" class="btn sm ghost" data-audretry="1">${ic('refresh')}Tentar de novo</button></span>`; return; }
    const n = AUD.accounts.length, rows = [...AUD.list];
    for (const nm of [...C.targeting.audience_names, ...C.targeting.excluded_audience_names]) if (!rows.some((r) => r.name.toLowerCase() === nm.toLowerCase())) rows.push({ name: nm, accounts: [], gone: true });
    if (!n && !rows.length) { box.innerHTML = '<span class="faint small tpl-pk-msg">Conecte uma conta do TikTok para usar os públicos dela. <a href="#conexoes">Ir para Conexões</a></span>'; return; }
    if (!rows.length) { box.innerHTML = '<span class="faint small tpl-pk-msg">Nenhum público nas contas conectadas. Crie no Gerenciador de Anúncios do TikTok e volte aqui.</span>'; return; }
    const q = fold(ui.aq), vis = rows.filter((r) => !q || fold(r.name).includes(q));
    const head = rows.length > 6 ? `<label class="tpl-ctry-q tpl-aud-q">${ic('search')}<input id="audQ" value="${esc(ui.aq)}" placeholder="Buscar público" aria-label="Buscar público"></label>` : '';
    box.innerHTML = head + `<div class="tpl-aud-l">${vis.map((r) => {
      const m = audMode(r.name), miss = AUD.accounts.filter((a) => !r.accounts.includes(a.advertiser_id));
      const cov = r.gone ? pill('err', 'em nenhuma conta') : !miss.length ? pill('ok', n === 1 ? 'na conta' : `nas ${n} contas`)
        : `<span class="tpl-aud-cov">${pill('warn', `em ${r.accounts.length} de ${n} contas`)}${tip(`Falta em: ${miss.map((a) => a.name).join(', ')}`)}</span>`;
      return `<div class="tpl-aud-r${m !== 'off' ? ` on ${m}` : ''}"><span class="tpl-aud-i">${ic(r.lookalike ? 'users' : 'userplus')}</span>
        <div class="tpl-aud-n"><b>${hilite(r.name, ui.aq)}</b><small>${r.gone ? 'Não existe mais nas contas' : `${TPL_AUD_TYPE(r)}${r.size ? ` · ~${num(r.size)} pessoas` : ''}`}</small></div>${cov}
        <div class="seg tpl-aud-m" role="radiogroup" aria-label="${esc(r.name)}">${[['off', 'Não usar'], ['inc', 'Incluir'], ['exc', 'Excluir']].map(([v, l]) => `<button type="button" role="radio" data-aud="${esc(r.name)}" data-v="${v}" aria-checked="${m === v}"${m === v ? ' class="on"' : ''}>${l}</button>`).join('')}</div></div>`;
    }).join('') || '<span class="faint small tpl-pk-msg">Nenhum público com esse nome</span>'}</div>`;
  };
  const drawAdv = () => {
    const n = tplAdvCount(C.targeting);
    x('advN').textContent = n ? `${n} critério${n === 1 ? '' : 's'}` : 'Nenhum critério';
    x('advN').className = `pill${n ? ' info' : ''}`;
    x('advSrc').textContent = OPT.source === 'tiktok' ? 'Opções do TikTok' : '';
  };
  const loadOptions = () => {
    OPT.source = 'loading'; for (const k of Object.keys(pkCache)) delete pkCache[k];
    ['lang', 'int', 'act'].forEach(drawPick);
    return api('GET', '/api/targeting/options').then((o) => { Object.assign(OPT, o); }).catch(() => { OPT.source = 'erro'; })
      .then(() => { if (!x('advP')) return; for (const k of Object.keys(pkCache)) delete pkCache[k]; setActs(actIds()); ['lang', 'int', 'act'].forEach(drawPick); drawOs(); drawAdv(); });
  };
  const loadAud = () => { AUD = null; drawAud(); return api('GET', '/api/targeting/audiences').then((a) => { AUD = a; }).catch((e) => { AUD = { error: e.message }; }).then(() => { if (x('audBox')) drawAud(); }); };
  const drawUtm = () => {
    const cfg = collect(), box = x('utmWarn');
    const same = t && utmSaved && cfg.ad.landing_page_url === (t.config?.ad?.landing_page_url || '') && cfg.ad.utm === (t.config?.ad?.utm !== false);
    const r = same ? utmSaved : tplUtmIssues(cfg, S.kind);
    const lbl = (k) => TPL_UTM_NEED.find((q) => q[0] === k)?.[2] || k;
    let html = '';
    if (r.status === 'partial') html = `${pill('warn', 'UTM incompleta')}<span>O link não leva o ID ${r.missing.map((k) => `do ${lbl(k)}`).join(', ').replace(/, ([^,]*)$/, ' e $1')}${tip(`Faltam: ${r.missing.join(', ')}. Sem esses IDs as vendas não ficam ligadas ao anúncio certo. Ligue "Rastrear vendas por anúncio" e tire os parâmetros manuais do link.`)}</span>`;
    else if (r.status === 'off') html = `${pill('warn', 'Sem rastreamento')}<span>As vendas destes anúncios não vão aparecer por campanha.</span><button type="button" class="btn sm" data-utmon="1">Ligar rastreamento</button>`;
    box.innerHTML = html; box.hidden = !html;
  };
  const drawAges = () => {
    const a = C.targeting.age_groups;
    $$('[data-age]').forEach((b) => b.classList.toggle('on', b.dataset.age === 'all' ? !a.length : a.includes(b.dataset.age)));
    $$('#agebar i').forEach((i, n) => i.classList.toggle('on', !a.length || a.includes(TPL_AGES[n][0])));
  };
  const drawPlace = () => $$('[data-place]').forEach((b) => b.classList.toggle('on', (b.dataset.place === 'tiktok') === (Array.isArray(C.placements) && C.placements.length > 0)));
  const drawTexts = () => {
    x('texts').innerHTML = C.ad.texts.map((s, i) => `<div class="tpl-tx" draggable="true" data-ti="${i}"><span class="tpl-grip" aria-hidden="true">${ic('grip')}</span><span class="tpl-tn mono">${i + 1}</span><input data-tx="${i}" value="${esc(s)}" maxlength="200" aria-label="Texto ${i + 1}"><span class="mono tpl-tc${s.length > 100 ? ' err-t' : ''}">${s.length}/100</span><button type="button" class="btn icon ghost sm" data-txdel="${i}" aria-label="Remover texto ${i + 1}"${C.ad.texts.length === 1 ? ' disabled' : ''}>${ic('trash')}</button></div>`).join('');
  };
  const drawCatalog = () => {
    const box = x('catBody');
    if (!linked.length) { box.innerHTML = `<div class="tpl-nocat">${ic('catalogos')}<div><b>Nenhum catálogo ligado ao TikTok</b><span class="muted">Ligue um catálogo para usar este tipo.</span></div><a class="btn" href="#catalogos">Ir para Catálogos${ic('arrow')}</a></div>`; return; }
    const sets = cats.sets.filter((s) => s.catalog_id === C.catalog.catalog_id);
    box.innerHTML = `<div class="fld"><label>Catálogo${tip('Aparecem aqui os catálogos já ligados ao TikTok. Para ligar outro, vá em Catálogos.')}</label><div class="tpl-cats">${linked.map((k) => `<button type="button" class="opt-card${C.catalog.catalog_id === k.catalog_id ? ' on' : ''}" data-cat="${esc(k.catalog_id)}">${ic('catalogos')}<span><b>${esc(k.name)}</b><small>${num(k.products)} produtos${k.bc_name ? ` · ${esc(k.bc_name)}` : ''}</small></span><span class="radio"></span></button>`).join('')}</div></div>
      ${C.catalog.catalog_id ? `<div class="fld"><label>Produtos anunciados</label><div class="tpl-2">${seg('psmode', [['all', 'Todos os produtos'], ['set', 'Um conjunto de produtos']], C.catalog.product_set_id || ui.psSet ? 'set' : 'all')}
        ${C.catalog.product_set_id || ui.psSet ? (sets.length ? `<select id="pset" aria-label="Conjunto de produtos"><option value="">Escolha o conjunto</option>${sets.map((s) => `<option value="${esc(s.product_set_id)}"${s.product_set_id === C.catalog.product_set_id ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select>` : `<span class="muted small">Este catálogo não tem conjuntos. <a href="#catalogos/${encodeURIComponent(C.catalog.catalog_id)}">Criar em Catálogos</a></span>`) : ''}</div></div>` : ''}`;
  };
  const drawSide = () => {
    const cfg = collect(), k = tplKind(S.kind), cbo = tplCbo(S.kind, cfg), amt = cfg.budget.amount || 0;
    x('bsuf').textContent = `/dia ${cbo ? 'por campanha' : 'por conjunto'}`;
    x('recBudget').innerHTML = k.manual ? '' : `<span class="pill ok tpl-rec-b">Recomendado: por campanha</span>`;
    x('tree').innerHTML = `<div class="tpl-tree"><div><span class="tpl-ti">${ic('modelos')}</span><b>1 campanha</b><span class="muted small">por vez que usar</span></div>
      <div class="sub"><span class="tpl-ti">${ic('users')}</span>Conjuntos<span class="muted small">· ${k.manual ? 'público fixo' : 'público ampliado'}</span></div>
      <div class="sub"><span class="tpl-ti">${ic('video')}</span>${k.manual ? '1 anúncio por vídeo' : '1 anúncio com todos os vídeos'}</div></div>`;
    const start = cfg.schedule.start ? when(cfg.schedule.start) : '10 min após criar';
    x('sumKv').innerHTML = [['Tipo', esc(tplKindShort(S.kind))], ['Orçamento', `<span class="mono">${money(amt)}/dia</span><small>${cbo ? 'na campanha (CBO)' : 'em cada conjunto (ABO)'}</small>`], ['Busca', `${esc(tplEvent(cfg.optimization_event))} · ${cfg.bid.type === 'BID_TYPE_CUSTOM' ? 'custo-alvo' : 'menor custo'}`],
      ['Público', esc(tplAudience(cfg))], ['Onde', Array.isArray(cfg.placements) && cfg.placements.length ? 'Só TikTok' : 'Automático'], ['Início', esc(start)], ...(cfg.schedule.end ? [['Término', esc(when(cfg.schedule.end))]] : [])].map(([a, b]) => `<div class="kv"><span>${a}</span><span>${b}</span></div>`).join('');
    const calc = stepValue(x('calc')) || 1, per = amt * calc;
    x('costV').textContent = money(per);
    const marks = [...new Set([1, 5, 10, 20, 50, calc])].sort((a, b) => a - b);
    x('costBars').innerHTML = marks.map((m) => `<div class="tpl-cb${m === calc ? ' on' : ''}"><span class="mono">${m}</span><i><b style="width:${(100 * m) / Math.max(...marks)}%"></b></i><span class="mono">${money(amt * m)}</span></div>`).join('');
    x('costAll').innerHTML = STATUS.accounts ? `<span>Nas ${STATUS.accounts} contas conectadas</span><span class="mono">${money(per * STATUS.accounts)}</span>` : '<span>Nenhuma conta conectada ainda</span><span></span>';
    const L = checks(), ok = L.filter((c) => c[2]).length;
    x('ring').style.setProperty('--p', `${(100 * ok) / L.length}%`); x('ring').textContent = `${ok}/${L.length}`; x('ring').classList.toggle('done', ok === L.length);
    x('ringTxt').textContent = ok === L.length ? 'Pronto para salvar' : `Falta${L.length - ok === 1 ? '' : 'm'} ${L.length - ok}`;
    x('ringTxt').className = ok === L.length ? 'ok-t small' : 'err-t small';
    x('checks').innerHTML = L.map(([a, b, good, sec]) => `<li class="${good ? 'ok' : 'bad'}" data-go="${sec}"><span class="tpl-ck">${ic(good ? 'tick' : 'x')}</span><div><b>${a}</b><small>${b}</small></div></li>`).join('');
    // seções completas
    const bad = new Set(L.filter((c) => !c[2]).map((c) => c[3]));
    for (const [id] of SECS) { const done = !bad.has(id); $(`#s-${id} .sec-ok`)?.classList.toggle('on', done); const so = $(`#s-${id} .sec-ok`); if (so) so.innerHTML = done ? `${ic('tick')}Completo` : 'Falta preencher'; $(`[data-sec="${id}"]`)?.classList.toggle('done', done); }
    $('[data-sec="cat"]').hidden = !k.catalog; x('s-cat').hidden = !k.catalog;
    // prévia do anúncio
    const nm = cfg.identity.display_name || S.name || 'Sua marca';
    x('phName').textContent = nm;
    const av = x('idAv');
    if (C.identity.image_url) av.innerHTML = `<img src="${esc(C.identity.image_url)}" alt="">`; else av.textContent = (cfg.identity.display_name || S.name || 'K').trim().charAt(0).toUpperCase();
    x('idRm').hidden = !C.identity.image_url;
    x('phText').textContent = cfg.ad.texts[0] || 'O texto do anúncio aparece aqui.';
    x('phCta').textContent = TPL_CTAS.find(([q]) => q === C.ad.call_to_action)?.[1] || 'Comprar agora';
    x('urlOk').innerHTML = validUrl(cfg.ad.landing_page_url) ? `<span class="tpl-urlok">${ic('tick')}</span>` : '';
    x('finalUrl').textContent = cfg.ad.landing_page_url ? (cfg.ad.utm && !/__CID__/.test(cfg.ad.landing_page_url) ? cfg.ad.landing_page_url + (cfg.ad.landing_page_url.includes('?') ? '&' : '?') + STATUS.defaultUtm : cfg.ad.landing_page_url) : 'Informe o link de destino.';
    x('utmChips').classList.toggle('off', !cfg.ad.utm);
    drawUtm();
    x('prodSlug').textContent = tplSlug(cfg.product) || '';
    x('prodSlug').hidden = !tplSlug(cfg.product);
    x('xcount').textContent = `${Object.values(cfg.extra).reduce((s, o) => s + Object.keys(o).length, 0)} campos extras`;
    x('xerr').textContent = extraParsed().bad === ui.xl ? 'JSON inválido: confira vírgulas e aspas.' : '';
    // barra de salvar
    const dirty = snapshot() !== base;
    x('sbDot').className = `dot ${ok === L.length ? 'ok' : 'err'}`;
    x('sbTxt').textContent = ok === L.length ? `Tudo certo · ${ok} de ${L.length}` : `Falta ${L.length - ok} de ${L.length}`;
    x('sbDirty').textContent = dirty ? '· alterações não salvas' : '';
    x('draftPill').textContent = t ? (dirty ? 'Alterado' : 'Salvo') : 'Rascunho';
    x('discard').hidden = !dirty;
    drawPreview();
  };
  const refresh = () => drawSide();

  /* ---- primeira pintura ---- */
  ui.psSet = !!C.catalog.product_set_id;
  drawNames(); whenBox('start'); whenBox('end'); drawCountries(); drawAges(); drawPlace(); drawTexts(); drawCatalog();
  ['lang', 'int', 'act'].forEach(drawPick); drawActOpts(); drawOs(); drawAud(); drawAdv();
  $$('[data-cta]').forEach((b) => b.classList.toggle('on', b.dataset.cta === C.ad.call_to_action));
  x('bidBox').hidden = C.bid.type !== 'BID_TYPE_CUSTOM'; x('pxBox').hidden = C.pixel.mode !== 'name';
  x('xtxt').value = ui.extraTxt.campaign;
  const base = JSON.stringify({ n: S.name, k: S.kind, c: collect() });
  refresh();
  // listas do TikTok depois da primeira pintura (a tela não espera por elas)
  loadOptions(); loadAud();
  if (t) api('GET', '/api/utm-check').then((r) => { utmSaved = (r.templates || []).find((q) => String(q.id) === String(t.id)) || null; if (x('utmWarn')) drawUtm(); }).catch(() => {});
  if (!TPL_COUNTRIES.length || !tplRegionsP) tplRegions().then(() => { if (x('ctry')) drawCountries(); }).catch(() => {});

  /* ---- eventos ---- */
  const root = $('.tpl-form');
  root.addEventListener('input', (e) => {
    const el = e.target;
    if (el.id === 'name') S.name = el.value;
    else if (el.dataset.tx != null) { C.ad.texts[Number(el.dataset.tx)] = el.value; const c = el.parentElement.querySelector('.tpl-tc'); c.textContent = `${el.value.length}/100`; c.classList.toggle('err-t', el.value.length > 100); }
    else if (el.dataset.t != null) {
      el.size = Math.max(1, el.value.length);
      const parts = parseName(C.naming[ui.lvl]);
      if (el.dataset.t === 'end') { if (!el.value) return; parts.push({ t: el.value }); C.naming[ui.lvl] = joinName(parts); drawNames(); const last = $$('.tok-t:not(.tok-end)').at(-1); last?.focus(); last?.setSelectionRange(99, 99); return; }
      parts[Number(el.dataset.t)].t = el.value; C.naming[ui.lvl] = joinName(parts); drawPreview();
    } else if (el.id === 'ctryQ') { ui.cq = el.value; drawCountries(); return; }
    else if (el.dataset.pq) { ui.pq[el.dataset.pq] = el.value; drawPick(el.dataset.pq); return; }
    else if (el.id === 'audQ') { ui.aq = el.value; const pos = el.selectionStart; drawAud(); const n = x('audQ'); n?.focus(); n?.setSelectionRange(pos, pos); return; }
    else if (el.id === 'xtxt') ui.extraTxt[ui.xl] = el.value;
    refresh();
  });
  root.addEventListener('change', (e) => {
    const el = e.target;
    if (el.id === 'nlvl') { ui.lvl = segValue(el); drawNames(); return; }
    if (el.id === 'nsep') { ui.sep = segValue(el); const parts = parseName(C.naming[ui.lvl]).map((p) => (p.v ? p : { t: p.t.replace(/[_.-]/g, ui.sep) })); C.naming[ui.lvl] = joinName(parts); drawNames(); return; }
    if (el.id === 'blevel') C.budget.level = segValue(el);
    else if (el.id === 'bid') { C.bid.type = segValue(el); x('bidBox').hidden = C.bid.type !== 'BID_TYPE_CUSTOM'; }
    else if (el.id === 'pxmode') { C.pixel.mode = segValue(el); x('pxBox').hidden = C.pixel.mode !== 'name'; if (C.pixel.mode === 'name') x('pxname').focus(); }
    else if (el.id === 'gender') C.targeting.gender = segValue(el);
    else if (el.id === 'os') { const v = segValue(el); C.targeting.operating_systems = v === 'all' ? [] : [v]; delete C.targeting.min_android_version; delete C.targeting.min_ios_version; drawOs(); }
    else if (el.id === 'osmin') { const k = C.targeting.operating_systems[0] === 'IOS' ? 'min_ios_version' : 'min_android_version'; if (el.value) C.targeting[k] = el.value; else delete C.targeting[k]; }
    else if (el.id === 'actper') { ui.actPer = Number(segValue(el)); setActs(actIds()); }
    else if (el.classList.contains('tpl-aud-m')) {
      const b = el.querySelector('.on'), nm = b.dataset.aud, v = b.dataset.v, low = nm.toLowerCase(), drop = (l) => l.filter((q) => q.toLowerCase() !== low);
      C.targeting.audience_names = drop(C.targeting.audience_names); C.targeting.excluded_audience_names = drop(C.targeting.excluded_audience_names);
      if (v === 'inc') C.targeting.audience_names.push(nm); else if (v === 'exc') C.targeting.excluded_audience_names.push(nm);
      drawAud(); drawAdv();
    }
    else if (el.id === 'xl') { ui.xl = segValue(el); x('xtxt').value = ui.extraTxt[ui.xl]; }
    else if (el.id === 'psmode') { ui.psSet = segValue(el) === 'set'; if (!ui.psSet) C.catalog.product_set_id = ''; drawCatalog(); }
    else if (el.id === 'pset') C.catalog.product_set_id = el.value;
    else if (el.dataset.w) {
      const k = el.dataset.w, box = x(`${k}Box`), d = $('[data-p=d]', box).value, h = $('[data-p=h]', box).value || '00:00';
      C.schedule[k] = d ? `${d}T${h}` : '';
    }
    refresh();
  });
  // Foto da identidade: enviar do computador (cortada em quadrado) ou escolher da Mídia
  const idMsg = (t, bad) => { x('idMsg').textContent = t; x('idMsg').classList.toggle('err-t', !!bad); };
  x('idFile').onchange = async () => {
    const f = x('idFile').files[0]; x('idFile').value = ''; if (!f) return;
    try {
      const sq = await squareAvatar(f);
      const m = await uploadMedia(sq, (t, pc) => idMsg(`${t} ${Math.round(pc)}%`));
      C.identity.image_url = m.url; idMsg('Foto pronta. Ela vai para cada conta quando o lote subir.'); refresh();
    } catch (err) { idMsg(err.message || String(err), true); }
  };
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button, a[data-sec], li[data-go]'); if (!b) return;
    if (b.id === 'idUp') { x('idFile').click(); return; }
    if (b.id === 'idRm') { delete C.identity.image_url; idMsg('Sem foto: usa a identidade com esse nome em cada conta.'); refresh(); return; }
    if (b.id === 'idLib') {
      const [m] = await pickMedia('image');
      if (m) { C.identity.image_url = m.url; idMsg(m.width && m.width !== m.height ? 'Essa foto não é quadrada: o TikTok pode cortar. Para cortar no centro, use "Enviar foto".' : 'Foto pronta. Ela vai para cada conta quando o lote subir.'); refresh(); }
      return;
    }
    const d = b.dataset;
    if (d.kind) { S.kind = d.kind; if (!tplKind(S.kind).manual && !t) { C.budget.level = 'campaign'; $('#blevel [data-v=campaign]').click(); } drawKinds(); }
    else if (d.preset) { C.naming[ui.lvl] = d.preset; drawNames(); }
    else if (d.rm != null) { const parts = parseName(C.naming[ui.lvl]); const i = Number(d.rm); parts.splice(i, 1); if (parts[i - 1]?.t && parts[i]?.t) { parts[i - 1].t += ''; parts.splice(i, 1); } else if (!parts[i - 1] && parts[i]?.t) parts.splice(i, 1); C.naming[ui.lvl] = joinName(parts); drawNames(); }
    else if (d.ins) { const parts = parseName(C.naming[ui.lvl]); if (parts.length && !parts.at(-1).t) parts.push({ t: ui.sep }); else if (parts.length && parts.at(-1).t && !/[_.-]$/.test(parts.at(-1).t)) parts.at(-1).t += ui.sep; parts.push({ v: d.ins }); C.naming[ui.lvl] = joinName(parts); drawNames(); }
    else if (d.copy) { copy(d.copy); return; }
    else if (d.amt) { stepSet(x('bamount'), Number(d.amt)); }
    else if (d.ev) { C.optimization_event = d.ev; $$('[data-ev]').forEach((q) => q.classList.toggle('on', q === b)); }
    else if (d.wdef || d.wopen) { const k = d.wdef || d.wopen; if (d.wdef) return; x(`${k}Box`).dataset.open = 1; whenBox(k); $(`#${k}Box input[type=date]`).focus(); try { $(`#${k}Box input[type=date]`).showPicker(); } catch {} return; }
    else if (d.wclear) { C.schedule[d.wclear] = ''; delete x(`${d.wclear}Box`).dataset.open; whenBox(d.wclear); }
    else if (d.cid) { const ids = C.targeting.location_ids; const i = ids.indexOf(d.cid); if (i >= 0) { if (ids.length > 1) ids.splice(i, 1); else return toast('Deixe ao menos um país'); } else ids.push(d.cid); drawCountries(); }
    else if (d.pk && (d.pid || d.pkdel)) {
      const P = PK[d.pk], cur = [...P.sel()], id = d.pid || d.pkdel, i = cur.indexOf(id);
      if (i >= 0) cur.splice(i, 1); else if (d.pid) cur.push(id);
      P.set(cur); drawPick(d.pk); if (d.pk === 'act') drawActOpts(); drawAdv();
    }
    else if (d.verb) { const v = ui.actVerbs, i = v.indexOf(d.verb); if (i >= 0) { if (v.length === 1) return toast('Deixe ao menos uma ação'); v.splice(i, 1); } else v.push(d.verb); setActs(actIds()); drawActOpts(); }
    else if (d.optretry) { loadOptions(); return; }
    else if (d.utmon) { x('utm').checked = true; }
    else if (d.audretry) { loadAud(); return; }
    else if (d.cdel) { const ids = C.targeting.location_ids; if (ids.length === 1) return toast('Deixe ao menos um país'); ids.splice(ids.indexOf(d.cdel), 1); drawCountries(); }
    else if (d.age) { const a = C.targeting.age_groups; if (d.age === 'all') a.length = 0; else { const i = a.indexOf(d.age); i >= 0 ? a.splice(i, 1) : a.push(d.age); a.sort((p, q) => TPL_AGES.findIndex(([k]) => k === p) - TPL_AGES.findIndex(([k]) => k === q)); if (a.length === TPL_AGES.length) a.length = 0; } drawAges(); }
    else if (d.place) { C.placements = d.place === 'tiktok' ? ['PLACEMENT_TIKTOK'] : 'auto'; drawPlace(); }
    else if (d.cta) { C.ad.call_to_action = d.cta; $$('[data-cta]').forEach((q) => q.classList.toggle('on', q === b)); }
    else if (d.txdel != null) { C.ad.texts.splice(Number(d.txdel), 1); drawTexts(); }
    else if (b.id === 'addTxt') { C.ad.texts.push(''); drawTexts(); $$('[data-tx]').at(-1).focus(); }
    else if (b.id === 'showUrl') { ui.showUrl = !ui.showUrl; x('finalUrl').hidden = !ui.showUrl; b.innerHTML = `${ic('eye')}${ui.showUrl ? 'Esconder link final' : 'Ver link final'}`; return; }
    else if (d.cat) { const k = linked.find((q) => q.catalog_id === d.cat); C.catalog = { catalog_id: k.catalog_id, bc_id: k.bc_id, product_set_id: '' }; ui.psSet = false; drawCatalog(); }
    else if (d.sec || d.go) { e.preventDefault(); const s = x(`s-${d.sec || d.go}`); if (d.go === 'mais' || d.sec === 'mais') x('moreD').open = true; s?.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' }); s?.querySelector('input, button')?.focus({ preventScroll: true }); return; }
    else if (b.id === 'toSum') { x('side').scrollIntoView({ behavior: 'smooth' }); return; }
    else return;
    refresh();
  });
  // reordenar textos arrastando
  let dragI = null;
  x('texts').addEventListener('dragstart', (e) => { const r = e.target.closest('.tpl-tx'); if (!r || e.target.matches('input')) { e.preventDefault(); return; } dragI = Number(r.dataset.ti); r.classList.add('drag'); });
  x('texts').addEventListener('dragover', (e) => { e.preventDefault(); });
  x('texts').addEventListener('drop', (e) => { e.preventDefault(); const r = e.target.closest('.tpl-tx'); if (!r || dragI == null) return; const to = Number(r.dataset.ti); const [m] = C.ad.texts.splice(dragI, 1); C.ad.texts.splice(to, 0, m); dragI = null; drawTexts(); refresh(); });
  x('texts').addEventListener('dragend', () => { dragI = null; $$('.tpl-tx.drag').forEach((q) => q.classList.remove('drag')); });
  // seção ativa no índice do topo
  const io = new IntersectionObserver((es) => es.forEach((en) => { if (en.isIntersecting) $$('[data-sec]').forEach((a) => a.classList.toggle('on', a.dataset.sec === en.target.id.slice(2))); }), { rootMargin: '-30% 0px -60% 0px' });
  $$('.tpl-main > section').forEach((s) => io.observe(s));
  window.onbeforeunload = () => (snapshot() !== base ? true : undefined);
  addEventListener('hashchange', () => { window.onbeforeunload = null; io.disconnect(); }, { once: true });

  x('discard').onclick = async () => { if (await confirmBox('Descartar alterações?', 'O modelo volta ao que estava salvo.', 'Descartar', true)) { window.onbeforeunload = null; route(); } };
  const save = (thenUse) => async (e) => run(e.currentTarget, async () => {
    const L = checks(), bad = L.find((c) => !c[2]);
    if (bad) { const s = x(`s-${bad[3]}`); if (bad[3] === 'mais') { x('moreD').open = true; if (/JSON/.test(bad[1])) x('advD').open = true; } s?.scrollIntoView({ behavior: 'smooth', block: 'start' }); s?.classList.add('shake'); setTimeout(() => s?.classList.remove('shake'), 600); throw new Error(`${bad[0].toLowerCase()}: ${bad[1].replace(/<[^>]+>/g, '')}`); }
    const body = { name: S.name.trim(), kind: S.kind, config: collect() };
    const r = t ? await api('PUT', `/api/templates/${t.id}`, body) : await api('POST', '/api/templates', body);
    window.onbeforeunload = null;
    toast('Modelo salvo');
    location.hash = thenUse ? `#massa?modelo=${r.id}` : '#modelos';
  });
  x('save').onclick = save(false); x('saveUse').onclick = save(true);
}

// Foto da identidade: corta no centro em quadrado de 400 px (JPG leve, como o TikTok pede para avatar)
async function squareAvatar(file) {
  const bmp = await createImageBitmap(file).catch(() => { throw new Error('não consegui abrir esta imagem (use JPG, PNG ou WEBP)'); });
  const side = Math.min(bmp.width, bmp.height), out = Math.min(400, Math.max(200, side));
  if (side < 98) throw new Error(`foto pequena demais (${bmp.width}×${bmp.height}): use uma de pelo menos 200 × 200`);
  const cv = Object.assign(document.createElement('canvas'), { width: out, height: out });
  const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, out, out); cx.imageSmoothingQuality = 'high';
  cx.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, out, out);
  const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.85));
  return new File([blob], `${file.name.replace(/\.[^.]*$/, '') || 'avatar'}-avatar.jpg`, { type: 'image/jpeg' });
}
