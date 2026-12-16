// Kardume: tela "criativos". Carregado depois de app.js (núcleo) e antes de app-boot.js; tudo no mesmo escopo global.
ROUTES.criativos = async () => {
  const [videos, conns] = await Promise.all([api('GET', '/api/videos'), api('GET', '/api/connections')]);
  const accName = Object.fromEntries(conns.accounts.map((a) => [a.advertiser_id, a.name]));
  view().innerHTML = `<div class="head"><div class="eyebrow">${ic('criativos')}Anúncios</div><h1>Criativos</h1><span class="sub">${videos.length} vídeos · o TikTok baixa cada vídeo pelo link público</span>
    ${STATUS.cdn ? `<div class="push"><button class="btn" id="imp">${ic('download')}Importar do CDN</button></div>` : ''}</div>
  <div class="card"><h2>Adicionar por link</h2><p class="muted small">Cole um ou mais links públicos (https) de vídeo MP4, um por linha.</p>
    <textarea id="urls" placeholder="https://...public.blob.vercel-storage.com/videos/criativo-01.mp4"></textarea>
    <div class="row" style="margin-top:8px"><button class="btn primary" id="add">${ic('plus')}Adicionar</button></div></div>
  <div class="card">${videos.length ? `<table><thead><tr><th style="width:120px">Prévia</th><th>Vídeo</th><th>Enviado às contas</th><th></th></tr></thead><tbody>
  ${videos.map((v) => `<tr><td><video src="${esc(v.url)}#t=0.5" preload="metadata" muted style="width:110px;height:70px;object-fit:cover;border-radius:6px;background:#000"></video></td>
    <td><b>${esc(v.name)}</b><div class="small muted">${v.size ? num(v.size / 1048576, 1) + ' MB · ' : ''}<a href="${esc(v.url)}" target="_blank">abrir</a></div></td>
    <td>${v.uploads.length ? v.uploads.map((u) => `<span class="tag ${u.status === 'done' ? 'ok' : u.status === 'error' ? 'err' : ''}" title="${esc(u.error || '')}">${esc(accName[u.advertiser_id] || u.advertiser_id)}</span>`).join(' ') : '<span class="muted small">ainda em nenhuma (sobe sozinho no primeiro lote)</span>'}</td>
    <td class="n"><button class="btn sm danger" data-del="${v.id}">${ic('trash')}Excluir</button></td></tr>`).join('')}</tbody></table>` : emptyState('video', 'Nenhum vídeo na biblioteca', 'Importe do CDN de vídeos ou cole os links públicos acima. Cada vídeo sobe sozinho para as contas no primeiro lote.')}</div>`;
  if ($('#imp')) $('#imp').onclick = (e) => run(e.target, async () => { const r = await api('POST', '/api/videos/import-cdn'); toast(`${r.added} vídeo(s) novos do CDN`); route(); });
  $('#add').onclick = (e) => run(e.target, async () => { await api('POST', '/api/videos', { urls: $('#urls').value }); route(); });
  $$('[data-del]').forEach((b) => (b.onclick = () => confirm('Excluir da biblioteca? (não apaga do TikTok nem do CDN)') && run(b, async () => { await api('DELETE', `/api/videos/${b.dataset.del}`); route(); })));
};

/* ======================= Modelos ======================= */
const AGES = [['AGE_13_17', '13-17'], ['AGE_18_24', '18-24'], ['AGE_25_34', '25-34'], ['AGE_35_44', '35-44'], ['AGE_45_54', '45-54'], ['AGE_55_100', '55+']];
const CTAS = ['SHOP_NOW', 'LEARN_MORE', 'ORDER_NOW', 'BUY_NOW', 'SIGN_UP', 'CONTACT_US', 'DOWNLOAD_NOW', 'GET_QUOTE', 'APPLY_NOW'];
const EVENTS = [['SHOPPING', 'Compra (CompletePayment)'], ['ON_WEB_ORDER', 'Pedido (PlaceAnOrder)'], ['INITIATE_ORDER', 'Início de checkout'], ['ON_WEB_CART', 'Adicionar ao carrinho'], ['FORM', 'Cadastro'], ['LANDING_PAGE_VIEW', 'Visualização da página']];
