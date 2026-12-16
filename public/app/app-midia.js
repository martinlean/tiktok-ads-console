// Kardume: tela "midia". Carregado depois de app.js (núcleo) e antes de app-boot.js; tudo no mesmo escopo global.
/* ---------------- Mídia (fotos e vídeos guardados no console) ---------------- */
const MB = 1048576;
const fmtBytes = (b) => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(2).replace('.', ',')} GB` : b >= MB ? `${(b / MB).toFixed(1).replace('.', ',')} MB` : (b > 0 ? `${Math.max(1, Math.round(b / 1024))} KB` : '0 KB'));
const mdDur = (d) => (d ? `${Math.floor(d / 60)}:${String(Math.round(d % 60)).padStart(2, '0')}` : '');
let blobPut = null;
const putBlob = async (...a) => { blobPut ||= (await import('/app/blob-client.js')).put; return blobPut(...a); };
// formato pela largura e altura: vertical, quadrada ou horizontal
const mdShape = (m) => (!m.width || !m.height ? '' : Math.abs(m.width - m.height) / Math.max(m.width, m.height) < 0.06 ? 'square' : m.height > m.width ? 'vertical' : 'horizontal');

// Foto: lê no navegador, deixa entre 500 e 2048 px, fundo branco, JPG (o formato que o TikTok sempre aceita)
async function processImage(file) {
  const bmp = await createImageBitmap(file).catch(() => { throw new Error('não consegui abrir esta imagem (use JPG, PNG ou WEBP)'); });
  const min = Math.min(bmp.width, bmp.height), max = Math.max(bmp.width, bmp.height);
  let k = 1; const notes = [];
  if (min < 500) { k = 500 / min; notes.push(`foto pequena (${bmp.width}×${bmp.height}): ampliada para o mínimo de 500 px`); }
  if (max * k > 2048) k = 2048 / max;
  const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  const cv = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, w, h); cx.imageSmoothingQuality = 'high'; cx.drawImage(bmp, 0, 0, w, h);
  const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.88));
  return { blob, width: w, height: h, notes, name: file.name.replace(/\.[^.]*$/, '') + '.jpg' };
}
// Vídeo: lê duração e tamanho e tira a capa (quadro de ~1 s)
function probeVideo(file) {
  return new Promise((resolve) => {
    const v = document.createElement('video'); const url = URL.createObjectURL(file);
    let done = false; const end = (r) => { if (done) return; done = true; URL.revokeObjectURL(url); resolve(r); };
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
    v.onloadedmetadata = () => { v.currentTime = Math.min(1, (v.duration || 2) / 3); };
    v.onseeked = () => {
      const w = v.videoWidth, h = v.videoHeight, k = Math.min(1, 720 / Math.max(w, h));
      const cv = Object.assign(document.createElement('canvas'), { width: Math.round(w * k), height: Math.round(h * k) });
      try { cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height); cv.toBlob((b) => end({ width: w, height: h, duration: v.duration, poster: b }), 'image/jpeg', 0.82); }
      catch { end({ width: w, height: h, duration: v.duration, poster: null }); }
    };
    v.onerror = () => end({ width: null, height: null, duration: null, poster: null });
    setTimeout(() => end({ width: v.videoWidth || null, height: v.videoHeight || null, duration: v.duration || null, poster: null }), 12000);
  });
}
function videoNotes(m) {
  const n = [];
  if (m.width && m.height && m.width >= m.height) n.push('o TikTok entrega melhor vídeo vertical (9:16)');
  if (m.duration && m.duration < 5) n.push('vídeo curto demais (menos de 5 s)');
  if (m.duration && m.duration > 60) n.push('vídeo com mais de 60 s: o TikTok recomenda até 60 s no catálogo');
  if (m.width && Math.min(m.width, m.height) < 540) n.push('resolução baixa (menos de 540 px no lado menor)');
  if (!m.width) n.push('o navegador não conseguiu ler este vídeo (ex.: HEVC); ele foi guardado assim mesmo');
  return n;
}
// Envia um arquivo à mídia do cliente. onStep(texto, porcentagem)
async function uploadMedia(file, onStep = () => {}) {
  const isImg = /^image\//.test(file.type) || /\.(jpe?g|png|webp|heic)$/i.test(file.name);
  const isVid = /^video\//.test(file.type) || /\.(mp4|mov|m4v|webm)$/i.test(file.name);
  if (!isImg && !isVid) throw new Error('envie foto (JPG, PNG, WEBP) ou vídeo (MP4, MOV)');
  if (isImg) {
    onStep('Tratando a foto…', 3);
    const im = await processImage(file);
    const t = await api('POST', '/api/media/upload', { kind: 'image', name: im.name, size: im.blob.size, type: 'image/jpeg' });
    const b = await putBlob(t.pathname, im.blob, { access: 'public', token: t.token, contentType: 'image/jpeg', onUploadProgress: (e) => onStep('Enviando…', e.percentage) });
    const m = await api('POST', '/api/media', { kind: 'image', url: b.url, name: im.name, size: im.blob.size, width: im.width, height: im.height });
    return { ...m, notes: im.notes };
  }
  onStep('Lendo o vídeo…', 2);
  const info = await probeVideo(file);
  const type = file.type || (/\.mov$/i.test(file.name) ? 'video/quicktime' : 'video/mp4');
  const t = await api('POST', '/api/media/upload', { kind: 'video', name: file.name, size: file.size, type });
  const b = await putBlob(t.pathname, file, { access: 'public', token: t.token, contentType: type, multipart: file.size > 20 * MB, onUploadProgress: (e) => onStep('Enviando…', Math.min(97, e.percentage)) });
  let poster_url = null;
  if (info.poster) {
    try { const pt = await api('POST', '/api/media/upload', { kind: 'image', poster: true, name: file.name.replace(/\.[^.]*$/, '') + '-capa.jpg', size: info.poster.size, type: 'image/jpeg' });
      poster_url = (await putBlob(pt.pathname, info.poster, { access: 'public', token: pt.token, contentType: 'image/jpeg' })).url; } catch { /* sem capa */ }
  }
  const m = await api('POST', '/api/media', { kind: 'video', url: b.url, name: file.name, size: file.size, width: info.width, height: info.height, duration: info.duration, poster_url });
  return { ...m, notes: videoNotes(info) };
}

// Miniatura: foto quadrada; vídeo no próprio quadro (9:16 ou 16:9)
const mdThumb = (m) => {
  const src = m.kind === 'image' ? m.url : m.poster_url, shape = mdShape(m);
  const img = src ? `<img src="${esc(src)}" alt="" loading="lazy" data-err="remove">` : '';
  return `<div class="md-th ${m.kind} ${shape}"><span class="md-ph">${ic(m.kind === 'video' ? 'video' : 'image', 'lg')}</span>${m.kind === 'video' ? `<span class="md-frame">${img}</span>` : img}
    ${m.kind === 'video' && m.duration ? `<i class="md-dur">${ic('play')}${mdDur(Number(m.duration))}</i>` : ''}${m.kind === 'video' && shape === 'horizontal' ? '<i class="md-warn">horizontal</i>' : ''}</div>`;
};
const mdUse = (m) => (m.used_in ? `<span class="md-use on">em ${m.used_in} ${m.used_in === 1 ? 'produto' : 'produtos'}</span>` : m.used_in === 0 ? '<span class="md-use">sem uso</span>' : '');
function mediaCard(m, pick = false) {
  return `<div class="md-card" ${pick ? `data-mid="${m.id}" role="button" tabindex="0" data-shape="${mdShape(m)}" data-name="${esc(String(m.name || '').toLowerCase())}"` : `data-card="${m.id}"`}>
    ${mdThumb(m)}${pick ? `<i class="md-check">${ic('check')}</i>` : ''}
    <div class="md-info"><b title="${esc(m.name)}">${esc(m.name)}</b><span class="mono">${m.width ? `${m.width}×${m.height} · ` : ''}${fmtBytes(Number(m.size))}</span>${pick ? '' : mdUse(m)}</div>
    ${pick ? '' : `<div class="md-act"><button class="btn sm icon" data-copy="${esc(m.url)}" aria-label="Copiar link">${ic('copy')}</button><a class="btn sm icon" href="${esc(m.url)}" target="_blank" rel="noopener" aria-label="Abrir">${ic('external')}</a><button class="btn sm icon danger" data-mdel="${m.id}" aria-label="Apagar">${ic('trash')}</button></div>`}
  </div>`;
}
// Escolher um arquivo já enviado (busca e formato)
function pickMedia(kind, multiple = false) {
  return new Promise((resolve) => {
    let chosen = new Set(), got = null;
    const d = modal(kind === 'video' ? 'Escolher vídeo da sua mídia' : 'Escolher foto da sua mídia', `<div class="md-pkbar"><div class="search">${ic('search')}<input id="pkq" placeholder="Buscar pelo nome"></div>
        ${seg('pkf', [['', 'Todas'], ['square', 'Quadradas'], ['vertical', 'Verticais'], ['horizontal', 'Horizontais']], '')}</div>
      <div class="md-grid md-pick" id="pk">${skel(3)}</div><div class="md-pkinfo small" id="pkinfo"></div>`,
    `<button class="btn primary" id="pkok" disabled>${ic('check')}${multiple ? 'Usar as marcadas' : kind === 'video' ? 'Usar este vídeo' : 'Usar esta foto'}</button>`, async (dlg) => {
      dlg.classList.add('md-pkdlg');
      const r = await api('GET', `/api/media?kind=${kind}`);
      $('#pk', dlg).innerHTML = r.items.length ? r.items.map((m) => mediaCard(m, true)).join('') : emptyState(kind === 'video' ? 'video' : 'image', 'Nada enviado ainda', 'Envie do computador pelo campo do produto ou pela página Mídia.');
      const info = () => {
        const sel = r.items.filter((m) => chosen.has(String(m.id)));
        $('#pkok', dlg).disabled = !sel.length;
        const m = sel[sel.length - 1];
        $('#pkinfo', dlg).innerHTML = m ? `${ic('check')}<b>${esc(m.name)}</b><span class="mono">${m.width ? `${m.width}×${m.height}` : ''}</span>${m.kind === 'image' ? (Math.min(m.width || 0, m.height || 0) >= 500 ? '<span class="ok-t">serve para o TikTok</span>' : '<span class="warn-t">menor que 500 px</span>') : ''}${sel.length > 1 ? `<span>+${sel.length - 1}</span>` : ''}` : '';
      };
      const filt = () => { const q = $('#pkq', dlg).value.trim().toLowerCase(), f = segValue($('#pkf', dlg)); $$('[data-mid]', dlg).forEach((c) => (c.hidden = (q && !c.dataset.name.includes(q)) || (f && c.dataset.shape !== f))); };
      $('#pkq', dlg).oninput = filt; $('#pkf', dlg).addEventListener('change', filt);
      $$('[data-mid]', dlg).forEach((c) => {
        const toggleIt = () => {
          const id = c.dataset.mid;
          if (!multiple) { chosen = new Set([id]); $$('[data-mid]', dlg).forEach((x) => x.classList.toggle('on', x === c)); }
          else { chosen.has(id) ? chosen.delete(id) : chosen.add(id); c.classList.toggle('on'); }
          info();
        };
        c.onclick = toggleIt; c.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleIt(); } };
        c.ondblclick = () => { if (!multiple) { toggleIt(); $('#pkok', dlg).click(); } };
      });
      $('#pkok', dlg).onclick = () => { got = r.items.filter((m) => chosen.has(String(m.id))); dlg.close(); };
      dlg.addEventListener('close', () => resolve(got || []));
    });
    d.addEventListener('close', () => resolve(got || []));
  });
}
// Campo de mídia no editor do produto (image_link, additional_image_link, video_link)
const MEDIA_FIELDS = { image_link: ['image', 'Foto principal', 'JPG ou PNG, com pelo menos 500 × 500. Tratamos a foto sozinhos.'], additional_image_link: ['image', 'Outras fotos', 'Até 10 fotos.'], video_link: ['video', 'Vídeo do produto', 'MP4 ou MOV, vertical 9:16, de 5 a 60 s. O vídeo também vai para Criativos.'] };
function mediaField(k, val) {
  const [kind, label, help] = MEDIA_FIELDS[k];
  const multi = k === 'additional_image_link';
  return `<div class="full mf md-mf" data-mf="${k}" data-kind="${kind}"><span class="lbl">${label}${tip(help)}</span>
    <div class="mf-prev"></div>
    <div class="mf-drop" tabindex="0">${ic('upload')}<span><b>${multi ? 'Arraste as fotos' : kind === 'video' ? 'Arraste o vídeo' : 'Arraste a foto'}</b> ou clique para escolher do computador</span>
      <input type="file" hidden ${multi ? 'multiple' : ''} accept="${kind === 'video' ? 'video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v' : 'image/jpeg,image/png,image/webp'}"></div>
    <div class="row mf-tools"><button type="button" class="btn sm" data-lib>${ic('image')}Da minha mídia</button><button type="button" class="btn sm ghost" data-link>${ic('link')}Colar link</button><button type="button" class="btn sm ghost danger" data-clear hidden>Remover</button></div>
    <div class="md-linkrow" hidden><input type="url" data-linkin aria-label="Link público da mídia"><button type="button" class="btn sm" data-linkok>Usar</button></div>
    <input data-k="${k}" value="${esc(val || '')}" hidden>
    <div class="vup-bar" hidden><i></i></div><span class="mf-msg muted small"></span></div>`;
}
function bindMediaFields(root, titleOf) {
  $$('[data-mf]', root).forEach((box) => {
    const k = box.dataset.mf, kind = box.dataset.kind, multi = k === 'additional_image_link';
    const input = $('[data-k]', box), prev = $('.mf-prev', box), file = $('input[type=file]', box), drop = $('.mf-drop', box);
    const bar = $('.vup-bar', box), fill = $('.vup-bar i', box), msg = $('.mf-msg', box), clear = $('[data-clear]', box);
    const list = () => input.value.split(',').map((x) => x.trim()).filter(Boolean);
    const paint = () => {
      const urls = list();
      prev.innerHTML = urls.map((u, i) => kind === 'video' ? `<video src="${esc(u)}" muted playsinline controls preload="metadata"></video>`
        : `<figure><img src="${esc(u)}" alt="" loading="lazy" data-err="hide" data-dim="${i}"><span class="md-size" hidden></span>${multi ? `<button type="button" class="x" data-rm="${i}" aria-label="Tirar">${ic('x')}</button>` : ''}</figure>`).join('');
      prev.hidden = !urls.length; clear.hidden = !urls.length || multi;
      drop.classList.toggle('has', urls.length > 0 && !multi);
      // tamanho da foto: vermelho quando o lado menor tem menos de 500 px
      $$('img[data-dim]', prev).forEach((im) => im.addEventListener('load', () => { const s = im.nextElementSibling; const small = Math.min(im.naturalWidth, im.naturalHeight) < 500; s.textContent = `${im.naturalWidth} × ${im.naturalHeight}`; s.classList.toggle('bad', small); s.hidden = false; }, { once: true }));
      $$('[data-rm]', prev).forEach((b) => (b.onclick = () => { const u = list(); u.splice(Number(b.dataset.rm), 1); input.value = u.join(','); paint(); }));
    };
    const set = (urls) => { input.value = (multi ? [...list(), ...urls].slice(0, 10) : urls.slice(0, 1)).join(','); paint(); };
    const run1 = async (files) => {
      files = [...files].slice(0, multi ? 10 : 1);
      if (!files.length) return;
      box.dataset.busy = '1'; bar.hidden = false; const notes = [], urls = [];
      try {
        for (const [i, f] of files.entries()) {
          const m = await uploadMedia(f, (t, pc) => { msg.textContent = `${files.length > 1 ? `${i + 1} de ${files.length} · ` : ''}${t} ${Math.round(pc)}%`; fill.style.width = `${Math.max(2, pc)}%`; });
          urls.push(m.url); notes.push(...(m.notes || []));
          if (kind === 'video') api('POST', '/api/videos', { url: m.url, name: `Produto · ${titleOf() || f.name}` }).catch(() => {});
        }
        set(urls); fill.style.width = '100%';
        msg.innerHTML = `<span class="ok-t">${ic('check')} Na sua mídia. Salve o produto para ir ao catálogo.</span>${notes.length ? `<br><span class="warn-t">${notes.map(esc).join(' · ')}</span>` : ''}`;
      } catch (e) { msg.innerHTML = `<span class="err-t">Não enviou: ${esc(e.message)}</span>`; }
      finally { delete box.dataset.busy; setTimeout(() => (bar.hidden = true), 800); }
    };
    drop.onclick = () => file.click();
    drop.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } };
    file.onchange = () => { run1(file.files); file.value = ''; };
    ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); if (ev === 'drop') run1(e.dataTransfer.files); }));
    $('[data-lib]', box).onclick = async () => { const got = await pickMedia(kind, multi); if (got.length) set(got.map((m) => m.url)); };
    const lr = $('.md-linkrow', box), li = $('[data-linkin]', box);
    $('[data-link]', box).onclick = () => { lr.hidden = !lr.hidden; if (!lr.hidden) li.focus(); };
    const useLink = () => { const u = li.value.trim(); if (!/^https:\/\//.test(u)) { msg.innerHTML = '<span class="err-t">O link precisa começar com https://</span>'; return; } set([u]); li.value = ''; lr.hidden = true; msg.textContent = ''; };
    $('[data-linkok]', box).onclick = useLink; li.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); useLink(); } };
    clear.onclick = () => { input.value = ''; paint(); msg.textContent = ''; };
    paint();
  });
}

/* Página Mídia: a biblioteca do cliente */
const MD_STEPS = ['Ler', 'Tratar', 'Enviar', 'Pronto'];
ROUTES.midia = async () => {
  const st = ROUTES.midia.st ||= { kind: '', q: '', shape: '', sort: 'new', grid: true, min: false };
  const queue = ROUTES.midia.queue ||= [];
  // ordem e formato saem do servidor (biblioteca grande): 200 por página, "Carregar mais" busca o resto
  const mdQs = (off = 0) => `/api/media?${st.kind ? `kind=${st.kind}&` : ''}q=${encodeURIComponent(st.q)}&sort=${st.sort}${st.shape ? `&shape=${st.shape}` : ''}&limit=200&offset=${off}`;
  const r = await api('GET', mdQs());
  const bk = r.by_kind || { image: { n: 0, bytes: 0 }, video: { n: 0, bytes: 0 } };
  const unlimited = r.quota_bytes >= 1e15 || !r.quota_bytes;
  const scale = unlimited ? Math.max(1, r.used_bytes) : r.quota_bytes;
  const pi = Math.min(100, (bk.image.bytes / scale) * 100), pv = Math.min(100 - pi, (bk.video.bytes / scale) * 100);
  const totalN = bk.image.n + bk.video.n;

  view().innerHTML = `<div class="head md-head"><div class="eyebrow">${ic('image')}Catálogo</div><h1>Mídia <span class="md-priv">${ic('lock')}Privada${tip('Só você vê esta lista. O link de cada arquivo é secreto e é ele que vai para o TikTok.')}</span></h1>
    <div class="push md-use-card"><div class="md-uh"><span>Espaço usado</span><b>${fmtBytes(r.used_bytes)}${unlimited ? '' : ` <small>de ${fmtBytes(r.quota_bytes)}</small>`}</b></div>
      <div class="md-ubar ${!unlimited && pi + pv >= 90 ? 'hot' : ''}">${unlimited ? '' : ''}<i class="img" style="width:${pi}%"></i><i class="vid" style="width:${pv}%"></i></div>
      <div class="md-ul"><span><i class="img"></i>${num(bk.image.n)} ${bk.image.n === 1 ? 'foto' : 'fotos'} · ${fmtBytes(bk.image.bytes)}</span><span><i class="vid"></i>${num(bk.video.n)} ${bk.video.n === 1 ? 'vídeo' : 'vídeos'} · ${fmtBytes(bk.video.bytes)}</span></div></div></div>
  <div class="md-drop" id="mdz" tabindex="0" role="button" aria-label="Enviar fotos e vídeos">
    <span class="md-dico">${ic('upload', 'lg')}</span>
    <div class="md-dt"><b>Arraste fotos e vídeos aqui</b><div class="md-chips"><span class="md-chip">${ic('image')}JPG · PNG · WEBP${tip('Cada foto vira JPG entre 500 e 2048 px, com fundo branco: o formato que o TikTok sempre aceita.')}</span>
      <span class="md-chip">${ic('video')}MP4 · MOV${tip('Cada vídeo ganha capa automática e é conferido: vertical 9:16, de 5 a 60 s e pelo menos 540 px. Se algo não estiver ideal, avisamos.')}</span></div></div>
    <button class="btn primary" id="mpick">${ic('plus')}Escolher arquivos</button><span class="md-paste small faint">ou cole com <kbd>Ctrl V</kbd></span>
    <input type="file" id="mfile" multiple hidden accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm,.mov,.m4v"></div>
  <section class="card md-queue" id="mq" hidden></section>
  ${totalN ? `<div class="toolbar md-tb">${seg('mdK', [['', `Tudo <small>${totalN}</small>`], ['image', `Fotos <small>${bk.image.n}</small>`], ['video', `Vídeos <small>${bk.video.n}</small>`]], st.kind)}
    <div class="md-shapes" role="group" aria-label="Formato">${[['vertical', 'Vertical'], ['square', 'Quadrada'], ['horizontal', 'Horizontal']].map(([k, l]) => `<button class="${st.shape === k ? 'on' : ''}" data-shape="${k}" aria-pressed="${st.shape === k}"><i class="sh-${k}"></i>${l}</button>`).join('')}</div>
    <div class="search">${ic('search')}<input id="mdQ" placeholder="Buscar pelo nome" value="${esc(st.q)}"></div>
    <div class="push row"><select id="mdSort" aria-label="Ordenar">${[['new', 'Mais novos'], ['old', 'Mais antigos'], ['big', 'Maiores'], ['small', 'Menores'], ['name', 'Nome']].map(([k, l]) => `<option value="${k}" ${st.sort === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      ${seg('mdV', [['1', ic('painel')], ['0', ic('menu')]], st.grid ? '1' : '0')}</div></div>
    <div id="mdList"></div>`
  : `<div class="card md-empty"><div class="md-eill" aria-hidden="true"><span class="a">${ic('image', 'lg')}</span><span class="b">${ic('play', 'lg')}</span><span class="c">${ic('image', 'lg')}</span><em>${ic('upload')}solte aqui</em></div>
      <div><h2>Sua mídia está vazia</h2><p class="muted">Envie as fotos e os vídeos dos produtos uma vez. Depois é só escolher no editor do produto: o link entra sozinho no catálogo.</p>
      <button class="btn primary" id="mpick2">${ic('plus')}Escolher arquivos</button></div></div>`}
  <button class="btn primary md-fab" id="mfab">${ic('upload')}Enviar</button>`;

  /* ---- lista ---- */
  const paintList = () => {
    const box = $('#mdList'); if (!box) return;
    const items = r.items;
    const more = (r.total ?? items.length) > items.length;
    const moreHtml = more ? `<div class="md-more"><span class="small muted">Mostrando ${num(items.length)} de ${num(r.total)}</span><button class="btn" id="mdMore">${ic('k-down')}Carregar mais</button></div>` : '';
    box.innerHTML = !items.length ? `<div class="card">${emptyState('search', 'Nada com esse filtro', '', '<button class="btn sm" id="mdClr">Limpar filtros</button>')}</div>`
      : st.grid ? `<div class="md-grid">${items.map((m) => mediaCard(m)).join('')}</div>${moreHtml}`
      : `<div class="card md-lcard"><div class="tbl"><table class="md-list"><thead><tr><th>Arquivo</th><th>Tipo</th><th>Tamanho</th><th>Formato</th><th class="n">Peso</th><th>Em uso</th><th></th></tr></thead><tbody>
        ${items.map((m) => `<tr data-card="${m.id}"><td><div class="md-lname">${mdThumb(m)}<b title="${esc(m.name)}">${esc(m.name)}</b></div></td><td>${m.kind === 'video' ? `Vídeo${m.duration ? ` · ${mdDur(Number(m.duration))}` : ''}` : 'Foto'}</td>
          <td class="mono">${m.width ? `${m.width}×${m.height}` : '—'}</td><td>${{ vertical: 'Vertical', square: 'Quadrada', horizontal: m.kind === 'video' ? '<span class="warn-t">Horizontal</span>' : 'Horizontal' }[mdShape(m)] || '—'}</td>
          <td class="n mono">${fmtBytes(Number(m.size))}</td><td>${mdUse(m)}</td><td class="n"><div class="md-act static"><button class="btn sm icon ghost" data-copy="${esc(m.url)}" aria-label="Copiar link">${ic('copy')}</button><a class="btn sm icon ghost" href="${esc(m.url)}" target="_blank" rel="noopener" aria-label="Abrir">${ic('external')}</a><button class="btn sm icon ghost danger" data-mdel="${m.id}" aria-label="Apagar">${ic('trash')}</button></div></td></tr>`).join('')}</tbody></table></div></div>${moreHtml}`;
    $('#mdMore', box) && ($('#mdMore', box).onclick = (e) => run(e.currentTarget, async () => { const nx = await api('GET', mdQs(r.items.length)); r.items.push(...nx.items); r.total = nx.total; paintList(); }));
    $$('[data-copy]', box).forEach((el) => (el.onclick = () => copy(el.dataset.copy)));
    $('#mdClr', box) && ($('#mdClr', box).onclick = () => { Object.assign(st, { kind: '', q: '', shape: '' }); route(); });
    $$('[data-mdel]', box).forEach((b) => (b.onclick = async () => {
      const m = r.items.find((x) => String(x.id) === b.dataset.mdel);
      const used = m?.used_in || 0;
      const ok = await confirmBox('Apagar este arquivo?', used ? `Ele está em <b>${used} ${used === 1 ? 'produto' : 'produtos'}</b>. Se apagar, o TikTok deixa de conseguir baixar ${m.kind === 'video' ? 'o vídeo' : 'a foto'} ${used === 1 ? 'dele' : 'deles'}.` : 'Ele sai da sua mídia e o link para de funcionar.', 'Apagar', true);
      if (!ok) return;
      run(b, async () => { const x = await api('DELETE', `/api/media/${b.dataset.mdel}`); toast(x.was_in_products ? `Apagado. Troque a mídia de ${x.was_in_products} ${x.was_in_products === 1 ? 'produto' : 'produtos'}.` : 'Arquivo apagado', 5000); route(); });
    }));
  };
  paintList();

  /* ---- fila de envio ---- */
  const qBox = $('#mq');
  const paintQueue = () => {
    if (!queue.length) { qBox.hidden = true; return; }
    qBox.hidden = false;
    const done = queue.filter((x) => x.state === 'done').length, bad = queue.filter((x) => x.state === 'err').length, act = queue.length - done - bad;
    const pct = Math.round(queue.reduce((s, x) => s + (x.state === 'done' || x.state === 'err' ? 100 : x.pc || 0), 0) / queue.length);
    qBox.classList.toggle('min', st.min);
    qBox.innerHTML = `<div class="md-qh">${act ? '<span class="spin"></span>' : ic(bad ? 'alert' : 'check')}<b>${act ? `Enviando ${queue.length} ${queue.length === 1 ? 'arquivo' : 'arquivos'}` : 'Envio concluído'}</b>
      <span class="small muted">${[done ? `${done} ${done === 1 ? 'pronto' : 'prontos'}` : '', act ? `${act} em andamento` : '', bad ? `${bad} ${bad === 1 ? 'recusado' : 'recusados'}` : ''].filter(Boolean).join(' · ')}</span>
      <div class="md-qbar"><i style="width:${pct}%"></i></div><span class="mono small">${pct}%</span>
      <button class="btn sm ghost" id="mqMin">${st.min ? 'Mostrar' : 'Minimizar'}</button>${act ? '' : `<button class="btn sm ghost icon" id="mqX" aria-label="Fechar">${ic('x')}</button>`}</div>
      <div class="md-qrows">${queue.map((x, i) => `<div class="md-qr ${x.state}" data-q="${i}">
        <span class="md-qth">${x.thumb ? `<img src="${x.thumb}" alt="">` : ic(x.video ? 'play' : 'file')}</span>
        <div class="md-qn"><b title="${esc(x.name)}">${esc(x.name)}</b><span class="mono small faint">${fmtBytes(x.size)}${x.dim ? ` · ${x.dim}` : ''}</span>
          ${x.state === 'run' ? `<div class="md-qp"><i style="width:${Math.max(2, x.pc || 0)}%"></i></div>` : ''}
          ${x.notes?.length ? `<span class="small warn-t">${ic('alert')}${esc(x.notes.join(' · '))}</span>` : ''}${x.state === 'err' ? `<span class="small err-t">${ic('alert')}${esc(x.err)}</span>` : ''}</div>
        <div class="md-steps">${MD_STEPS.map((s, k) => `<span class="${x.state === 'err' ? '' : k < x.step || x.state === 'done' ? 'done' : k === x.step ? 'on' : ''}">${s}</span>`).join('<i></i>')}</div>
        <span class="md-qs">${x.state === 'done' ? `Pronto ${ic('check')}` : x.state === 'err' ? '<span class="err-t">Não enviado</span>' : esc(x.text || 'Na fila')}</span>
        ${x.state === 'err' ? `<button class="btn sm ghost" data-qrm="${i}">${ic('x')}Tirar</button>` : '<span class="md-qsp"></span>'}</div>`).join('')}</div>`;
    $('#mqMin').onclick = () => { st.min = !st.min; paintQueue(); };
    $('#mqX') && ($('#mqX').onclick = () => { queue.length = 0; paintQueue(); });
    $$('[data-qrm]', qBox).forEach((b) => (b.onclick = () => { queue.splice(Number(b.dataset.qrm), 1); paintQueue(); }));
  };
  paintQueue();
  const send = async (files) => {
    files = [...files]; if (!files.length) return;
    if (queue.length && queue.every((x) => x.state === 'done' || x.state === 'err')) queue.length = 0;
    const items = files.map((f) => {
      const img = /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic)$/i.test(f.name);
      return { f, name: f.name, size: f.size, video: !img, step: 0, pc: 0, state: 'wait', thumb: img && f.size < 15 * MB ? URL.createObjectURL(f) : '' };
    });
    queue.push(...items); st.min = false; paintQueue();
    let ok = 0;
    for (const x of items) {
      x.state = 'run'; paintQueue();
      try {
        const m = await uploadMedia(x.f, (t, pc) => {
          x.text = /Enviando/.test(t) ? `Enviando… ${Math.round(pc)}%` : t; x.pc = pc;
          x.step = /Lendo/.test(t) ? 0 : /Tratando/.test(t) ? 1 : /Enviando/.test(t) ? 2 : x.step;
          if (view().dataset.route === 'midia') paintQueue();
        });
        x.state = 'done'; x.step = 3; x.notes = m.notes || []; x.dim = m.width ? `${m.width}×${m.height}` : ''; ok++;
      } catch (e) { x.state = 'err'; x.err = e.message; }
      if (view().dataset.route === 'midia') paintQueue();
    }
    toast(`${ok} de ${items.length} ${items.length === 1 ? 'arquivo enviado' : 'arquivos enviados'}`, 4000);
    if (view().dataset.route === 'midia') route();
  };
  const dz = $('#mdz'), fi = $('#mfile');
  const pick = (e) => { e?.stopPropagation(); fi.click(); };
  dz.onclick = (e) => { if (!e.target.closest('input, .tip, button')) pick(); };
  dz.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } };
  $('#mpick').onclick = pick; $('#mfab').onclick = pick; $('#mpick2') && ($('#mpick2').onclick = pick);
  fi.onchange = () => { send(fi.files); fi.value = ''; };
  ['dragenter', 'dragover'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('over'); if (ev === 'drop') send(e.dataTransfer.files); }));
  // colar com Ctrl V (só nesta tela, fora de campos de texto)
  if (!ROUTES.midia.paste) {
    ROUTES.midia.paste = true;
    document.addEventListener('paste', (e) => {
      if (view()?.dataset.route !== 'midia' || e.target.closest?.('input, textarea, dialog')) return;
      const files = [...(e.clipboardData?.files || [])]; if (files.length) { e.preventDefault(); ROUTES.midia.send?.(files); }
    });
  }
  ROUTES.midia.send = send;

  /* ---- filtros ---- */
  if (!totalN) return;
  $('#mdK').addEventListener('change', () => { st.kind = segValue($('#mdK')); route(); });
  $('#mdV').addEventListener('change', () => { st.grid = segValue($('#mdV')) === '1'; paintList(); });
  $('#mdSort').onchange = (e) => { st.sort = e.target.value; route(); };
  $$('[data-shape]').forEach((b) => (b.onclick = () => { st.shape = st.shape === b.dataset.shape ? '' : b.dataset.shape; route(); }));
  let qt; $('#mdQ').oninput = (e) => { clearTimeout(qt); qt = setTimeout(() => { st.q = e.target.value; route().then(() => { const i = $('#mdQ'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }); }, 350); };
};
// Arquivo grande: manda em partes (o servidor aceita ~4 MB por envio). Repete o cabeçalho em cada parte.
function splitCsv(text, name) {
  if (text.length < 3_000_000 || /\.xml$/i.test(name) || text.trimStart().startsWith('<')) return [text];
  const lines = text.split(/\r?\n/);
  const head = lines.shift();
  const parts = []; let cur = [], size = 0;
  for (const l of lines) {
    cur.push(l); size += l.length;
    // só corta fora de aspas abertas (conta aspas da parte)
    if (size > 2_500_000 && (cur.join('\n').split('"').length - 1) % 2 === 0) { parts.push([head, ...cur].join('\n')); cur = []; size = 0; }
  }
  if (cur.some((l) => l.trim())) parts.push([head, ...cur].join('\n'));
  return parts;
}

/* ======================= Vendas ======================= */
