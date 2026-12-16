// Kardume: tela "midia". Carregado depois de app.js (núcleo) e antes de app-boot.js; tudo no mesmo escopo global.
/* ---------------- Mídia (fotos e vídeos guardados no console) ---------------- */
const MB = 1048576;
const fmtBytes = (b) => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(2)} GB` : b >= MB ? `${(b / MB).toFixed(1)} MB` : (b > 0 ? `${Math.max(1, Math.round(b / 1024))} KB` : "0 KB"));
const fmtDur = (d) => (d ? `${Math.floor(d / 60)}:${String(Math.round(d % 60)).padStart(2, '0')}` : '');
let blobPut = null;
const putBlob = async (...a) => { blobPut ||= (await import('/app/blob-client.js')).put; return blobPut(...a); };

// Foto: lê no navegador, deixa entre 500 e 2048 px, fundo branco, JPG (o formato que o TikTok sempre aceita)
async function processImage(file) {
  const bmp = await createImageBitmap(file).catch(() => { throw new Error('não consegui abrir esta imagem (use JPG, PNG ou WEBP)'); });
  const min = Math.min(bmp.width, bmp.height), max = Math.max(bmp.width, bmp.height);
  let k = 1, notes = [];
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
  if (!isImg && !isVid) throw new Error(`${file.name}: envie foto (JPG, PNG, WEBP) ou vídeo (MP4, MOV)`);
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
// Escolher um arquivo já enviado
function pickMedia(kind, multiple = false) {
  return new Promise((resolve) => {
    let chosen = new Set(), got = null;
    const d = modal(kind === 'video' ? 'Escolher vídeo da sua mídia' : 'Escolher foto da sua mídia', `<div class="mgrid pick" id="pk"><div class="muted small">Carregando…</div></div>`,
      `<button class="btn primary" id="pkok">${ic('check')}Usar</button>`, async (dlg) => {
        const r = await api('GET', `/api/media?kind=${kind}`);
        $('#pk', dlg).innerHTML = r.items.length ? r.items.map((m) => mediaCard(m, true)).join('') : emptyState(kind === 'video' ? 'video' : 'image', 'Nada enviado ainda', 'Envie pelo botão ao lado do campo ou na página Mídia.');
        $$('[data-mid]', dlg).forEach((c) => (c.onclick = () => {
          const id = c.dataset.mid;
          if (!multiple) { chosen = new Set([id]); $$('[data-mid]', dlg).forEach((x) => x.classList.toggle('on', x === c)); }
          else { chosen.has(id) ? chosen.delete(id) : chosen.add(id); c.classList.toggle('on'); }
        }));
        $('#pkok', dlg).onclick = () => { got = r.items.filter((m) => chosen.has(String(m.id))); dlg.close(); };
        dlg.addEventListener('close', () => resolve(got || []));
      });
    d.addEventListener('close', () => resolve(got || []));
  });
}
function mediaCard(m, pick = false) {
  const thumb = m.kind === 'image' ? m.url : m.poster_url;
  return `<div class="mcard" ${pick ? `data-mid="${m.id}" role="button" tabindex="0"` : `data-card="${m.id}"`}>
    <div class="mthumb ${m.kind}">${thumb ? `<img src="${esc(thumb)}" alt="" loading="lazy">` : `<span>${ic(m.kind === 'video' ? 'video' : 'image', 'lg')}</span>`}
      ${m.kind === 'video' ? `<i class="mbadge">${ic('play')}${fmtDur(Number(m.duration))}</i>` : ''}${pick ? `<i class="mcheck">${ic('check')}</i>` : ''}</div>
    <div class="minfo"><b title="${esc(m.name)}">${esc(m.name)}</b><span>${m.width ? `${m.width}×${m.height} · ` : ''}${fmtBytes(Number(m.size))}</span></div>
    ${pick ? '' : `<div class="mact"><button class="btn sm ghost" data-copy="${esc(m.url)}" title="Copiar link">${ic('copy')}</button><a class="btn sm ghost" href="${esc(m.url)}" target="_blank" rel="noopener" title="Abrir">${ic('external')}</a><button class="btn sm ghost danger" data-mdel="${m.id}" title="Apagar">${ic('trash')}</button></div>`}
  </div>`;
}
// Campo de mídia no editor do produto (image_link, additional_image_link, video_link)
const MEDIA_FIELDS = { image_link: ['image', 'Foto principal', 'JPG ou PNG, mínimo 500×500 (tratamos a foto sozinhos)'], additional_image_link: ['image', 'Outras fotos', 'até 10 fotos'], video_link: ['video', 'Vídeo do produto', 'MP4 ou MOV, vertical 9:16, 5 a 60 s'] };
function mediaField(k, val) {
  const [kind, label, help] = MEDIA_FIELDS[k];
  const multi = k === 'additional_image_link';
  return `<div class="full mf" data-mf="${k}" data-kind="${kind}"><span class="lbl">${label} <span class="muted small">· ${help}</span></span>
    <div class="mf-prev"></div>
    <div class="mf-drop" tabindex="0">${ic('upload')}<span><b>${multi ? 'Arraste as fotos' : kind === 'video' ? 'Arraste o vídeo' : 'Arraste a foto'}</b> ou clique para escolher do computador</span>
      <input type="file" hidden ${multi ? 'multiple' : ''} accept="${kind === 'video' ? 'video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v' : 'image/jpeg,image/png,image/webp'}"></div>
    <div class="row mf-tools"><button type="button" class="btn sm ghost" data-lib>${ic('image')}Da minha mídia</button><button type="button" class="btn sm ghost" data-link>${ic('link')}Colar link</button><button type="button" class="btn sm ghost danger" data-clear hidden>Remover</button></div>
    <input data-k="${k}" value="${esc(val || '')}" hidden placeholder="https://…">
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
        : `<figure><img src="${esc(u)}" alt="" loading="lazy" data-err="fade">${multi ? `<button type="button" class="x" data-rm="${i}" aria-label="Tirar">${ic('x')}</button>` : ''}</figure>`).join('');
      prev.hidden = !urls.length; clear.hidden = !urls.length || multi;
      drop.classList.toggle('has', urls.length > 0 && !multi);
      $$('[data-rm]', prev).forEach((b) => (b.onclick = () => { const u = list(); u.splice(Number(b.dataset.rm), 1); input.value = u.join(','); paint(); }));
    };
    const set = (urls) => { input.value = (multi ? [...list(), ...urls].slice(0, 10) : urls.slice(0, 1)).join(','); paint(); };
    const run1 = async (files) => {
      files = [...files].slice(0, multi ? 10 : 1);
      if (!files.length) return;
      box.dataset.busy = '1'; bar.hidden = false; const notes = [], urls = [];
      try {
        for (const [i, f] of files.entries()) {
          const m = await uploadMedia(f, (t, pc) => { msg.textContent = `${files.length > 1 ? `${i + 1}/${files.length} · ` : ''}${t} ${f.name}`; fill.style.width = `${Math.max(2, pc)}%`; });
          urls.push(m.url); notes.push(...(m.notes || []));
          if (kind === 'video') api('POST', '/api/videos', { url: m.url, name: `Produto · ${titleOf() || f.name}` }).catch(() => {});
        }
        set(urls); fill.style.width = '100%';
        msg.innerHTML = `${ic('check')} Enviado para a sua mídia. Salve o produto para ir ao catálogo.${notes.length ? `<br><span class="warn-t">${notes.map(esc).join(' · ')}</span>` : ''}`;
      } catch (e) { msg.textContent = `Não enviou: ${e.message}`; }
      finally { delete box.dataset.busy; setTimeout(() => (bar.hidden = true), 800); }
    };
    drop.onclick = () => file.click();
    drop.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } };
    file.onchange = () => { run1(file.files); file.value = ''; };
    ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); if (ev === 'drop') run1(e.dataTransfer.files); }));
    $('[data-lib]', box).onclick = async () => { const got = await pickMedia(kind, multi); if (got.length) set(got.map((m) => m.url)); };
    $('[data-link]', box).onclick = () => { const u = prompt('Cole o link público (https://…)'); if (u && /^https:\/\//.test(u.trim())) set([u.trim()]); };
    clear.onclick = () => { input.value = ''; paint(); msg.textContent = ''; };
    paint();
  });
}

/* Página Mídia: a biblioteca do cliente */
ROUTES.midia = async () => {
  const st = ROUTES.midia.st ||= { kind: '', q: '' };
  const r = await api('GET', `/api/media?${st.kind ? `kind=${st.kind}&` : ''}q=${encodeURIComponent(st.q)}`);
  const pct = r.quota_bytes >= 1e15 ? 1 : Math.min(100, (r.used_bytes / Math.max(1, r.quota_bytes)) * 100);
  view().innerHTML = `<div class="head"><div class="eyebrow">${ic('image')}Catálogo</div><h1>Mídia</h1><span class="sub">fotos e vídeos dos seus produtos e criativos, guardados no console</span></div>
  <div class="card mdrop" id="mdz" tabindex="0">${ic('upload', 'lg')}<div><b>Arraste fotos e vídeos aqui</b><span class="muted small">ou clique para escolher. Fotos viram JPG entre 500 e 2048 px; vídeos ganham capa e conferência de formato. Só você vê esta lista; o link de cada arquivo é secreto e vai para o TikTok.</span></div>
    <input type="file" id="mfile" multiple hidden accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm,.mov,.m4v"><div class="vup-bar" hidden><i></i></div><span class="muted small" id="mmsg"></span></div>
  <div class="toolbar"><div class="seg">${[['', 'Tudo'], ['image', 'Fotos'], ['video', 'Vídeos']].map(([k, l]) => `<button class="btn sm ${st.kind === k ? 'primary' : ''}" data-kf="${k}">${l}</button>`).join('')}</div>
    <div class="search">${ic('search')}<input id="mq" placeholder="Buscar pelo nome" value="${esc(st.q)}"></div>
    <div class="use mini push"><div class="use-h"><span>Espaço usado</span><b>${fmtBytes(r.used_bytes)}${r.quota_bytes < 1e15 ? ` <small>de ${fmtBytes(r.quota_bytes)}</small>` : ' <small>· sem limite</small>'}</b></div><div class="meter ${pct >= 90 ? 'hot' : ''}"><i style="width:${pct}%"></i></div></div></div>
  ${r.items.length ? `<div class="mgrid">${r.items.map((m) => mediaCard(m)).join('')}</div>` : emptyState('image', 'Sua mídia está vazia', 'Envie as fotos e os vídeos dos produtos. Depois é só escolher no editor do produto: o link entra sozinho no catálogo.')}`;
  const dz = $('#mdz'), fi = $('#mfile'), bar = $('.vup-bar', dz), fill = $('.vup-bar i', dz), msg = $('#mmsg');
  const send = async (files) => {
    files = [...files]; if (!files.length) return;
    bar.hidden = false; let ok = 0; const notes = [];
    for (const [i, f] of files.entries()) {
      try { const m = await uploadMedia(f, (t, pc) => { msg.textContent = `${i + 1}/${files.length} · ${t} ${f.name}`; fill.style.width = `${Math.max(2, pc)}%`; }); ok++; if (m.notes?.length) notes.push(`${f.name}: ${m.notes.join(', ')}`); }
      catch (e) { notes.push(`${f.name}: ${e.message}`); }
    }
    toast(`${ok} de ${files.length} arquivo(s) enviados`, 4000);
    if (notes.length) setTimeout(() => modal('Observações do envio', `<ul class="small">${notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>`), 300);
    route();
  };
  dz.onclick = (e) => { if (!e.target.closest('input')) fi.click(); };
  dz.onkeydown = (e) => { if (e.key === 'Enter') fi.click(); };
  fi.onchange = () => send(fi.files);
  ['dragenter', 'dragover'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('over'); if (ev === 'drop') send(e.dataTransfer.files); }));
  $$('[data-kf]').forEach((b) => (b.onclick = () => { st.kind = b.dataset.kf; route(); }));
  let qt; $('#mq').oninput = (e) => { clearTimeout(qt); qt = setTimeout(() => { st.q = e.target.value; route(); }, 350); };
  $$('[data-copy]').forEach((el) => (el.onclick = () => copy(el.dataset.copy)));
  $$('[data-mdel]').forEach((b) => (b.onclick = () => confirm('Apagar este arquivo? Se ele estiver num produto, o TikTok deixa de conseguir baixar.') && run(b, async () => {
    const x = await api('DELETE', `/api/media/${b.dataset.mdel}`); toast(x.was_in_products ? `Apagado (estava em ${x.was_in_products} produto(s): troque a mídia deles)` : 'Apagado', 5000); route(); })));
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
