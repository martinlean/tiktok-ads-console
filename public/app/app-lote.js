// Kardume: tela "lote". Carregado depois de app.js (núcleo) e antes de app-boot.js; tudo no mesmo escopo global.
ROUTES.lote = async (id) => {
  const d = await api('GET', `/api/batches/${id}`);
  const b = d.batch;
  const done = d.items.filter((i) => i.state === 'done').length, err = d.items.filter((i) => i.state === 'error').length, open = d.items.filter((i) => ['pending', 'working'].includes(i.state)).length;
  const rejected = d.items.flatMap((i) => (i.review?.ads || []).filter((a) => /REJECT/i.test(a.status || '')).map((a) => ({ ...a, campaign: i.campaign_name })));
  view().innerHTML = `<div class="head"><h1>Lote #${b.id}</h1><span class="sub">${esc(b.name)} · ${esc(STATUS.kinds[b.kind]?.label || b.kind)}</span>
    <div class="push"><a class="btn" href="#massa">${ic('back')}Voltar</a><a class="btn" href="/api/batches/${b.id}/plan.csv">${ic('file')}Planilha</a>${err ? '<button class="btn" id="retry">Tentar de novo os erros</button>' : ''}${open ? '<button class="btn danger" id="cancel">Cancelar o que falta</button>' : ''}
    <button class="btn" id="actApproved" ${done ? '' : 'disabled'}>Ativar só aprovados</button><button class="btn primary" id="act" ${done ? '' : 'disabled'}>${ic('play')}Ativar tudo</button></div></div>
  <div class="kpis"><div class="kpi"><div class="l">Criadas</div><div class="v ok">${done}/${d.items.length}</div></div><div class="kpi"><div class="l">Na fila</div><div class="v">${open}</div></div>
    <div class="kpi"><div class="l">Erros</div><div class="v ${err ? 'err' : ''}">${err}</div></div><div class="kpi"><div class="l">Anúncios reprovados</div><div class="v ${rejected.length ? 'err' : ''}">${rejected.length}</div></div>
    <div class="kpi"><div class="l">Ativado</div><div class="v" style="font-size:16px">${b.activated_at ? when(b.activated_at) : 'ainda não'}</div></div></div>
  ${lotByAccount(d.items, b)}
  ${rejected.length ? `<div class="card"><h2>Reprovados pelo TikTok</h2><ul class="rej">${rejected.map((a) => `<li><span class="err-t">${esc(a.reason || a.status)}</span><span class="small mono faint">${esc(a.campaign)} · anúncio ${esc(a.ad_id)}</span></li>`).join('')}</ul></div>` : ''}
  <div class="card"><table><thead><tr><th>#</th><th>Conta</th><th>Campanha</th><th>Etapa</th><th>Revisão</th><th>Situação</th></tr></thead><tbody>
  ${d.items.map((i) => { const ads = i.review?.ads || []; const ok = ads.filter((a) => /DELIVERY_OK|APPROV|DISABLE|NOT_DELIVER/i.test(a.status) && !/REJECT|REVIEW/i.test(a.status)).length; return `<tr><td>${i.seq}</td><td>${esc(i.account || i.advertiser_id)}</td>
    <td class="mono small">${esc(i.campaign_name)}${i.campaign_id ? `<div class="muted">${i.campaign_id}</div>` : ''}</td><td class="small">${esc(i.state === 'done' && b.activated_at ? 'criado e ativado' : i.step || '')}</td>
    <td class="small">${ads.length ? `${ok}/${ads.length} ok${i.review.pending ? ` · ${i.review.pending} em análise` : ''}` : '—'}</td>
    <td>${{ pending: '<span class="tag">na fila</span>', working: '<span class="tag info">subindo</span>', done: '<span class="tag ok">criada</span>', error: `<span class="tag err">erro</span><div class="small err-t">${esc(i.error || '')}</div>`, canceled: '<span class="tag">cancelada</span>' }[i.state]}
    ${i.state === 'pending' && i.error ? `<div class="small warn-t">vai tentar de novo: ${esc(i.error)}</div>` : ''}</td></tr>`; }).join('')}
  </tbody></table></div>`;
  const act = (onlyApproved) => async (e) => {
    if (!confirm(onlyApproved ? 'Ativar campanhas, conjuntos e anúncios aprovados deste lote?' : `Ativar TUDO deste lote (${done} campanhas)? Começa a gastar.`)) return;
    await run(e.target, async () => { const r = await api('POST', `/api/batches/${id}/activate`, { onlyApproved }); toast(`Ativados: ${r.campaigns} campanhas, ${r.adgroups} conjuntos, ${r.ads} anúncios${r.errors.length ? ` · ${r.errors.length} erro(s)` : ''}`, 6000); route(); });
  };
  $('#act').onclick = act(false); $('#actApproved').onclick = act(true);
  $('#retry') && ($('#retry').onclick = (e) => run(e.target, async () => { await api('POST', `/api/batches/${id}/retry`); route(); }));
  $('#cancel') && ($('#cancel').onclick = (e) => confirm('Cancelar os itens que ainda não subiram?') && run(e.target, async () => { await api('POST', `/api/batches/${id}/cancel`); route(); }));
  if (open) setTimeout(() => location.hash === `#lote/${id}` && route(), 3000);
};

/* ======================= Catálogos ======================= */
// Um catálogo vive aqui no console. Sobe no TikTok de 3 jeitos: link de feed (o TikTok relê todo dia),
// planilha no modelo do TikTok, ou pela API (depois do app aprovado).
// Lista em cartões (#catalogos) e página própria de cada catálogo com abas (#catalogos/<id>).
const GCAT = {};
const googleCats = () => (GCAT.v ||= api('GET', '/api/catalogs/google-categories'));
const thumbStack = (imgs = []) => `<div class="stack">${[0, 1, 2].map((i) => imgs[i]
  ? `<span class="th" style="--i:${i}"><img src="${esc(imgs[i])}" alt="" loading="lazy" data-err="remove"></span>`
  : `<span class="th ph" style="--i:${i}">${ic('package')}</span>`).join('')}</div>`;
