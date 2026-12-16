// Kardume: componentes compartilhados (direção 21). Carregado logo depois de app.js.
// Contrato usado por todas as telas; não mude a assinatura sem atualizar as telas.

// Ícones extras (Lucide, ISC) usados pelos componentes e telas novas
Object.assign(ICONS, {
  dots: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  grip: '<circle cx="9" cy="12" r="1"/><circle cx="9" cy="5" r="1"/><circle cx="9" cy="19" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="15" cy="19" r="1"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
  arrow: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  minus: '<path d="M5 12h14"/>',
  grid: '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>',
  list: '<path d="M3 12h.01"/><path d="M3 18h.01"/><path d="M3 6h.01"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M8 6h13"/>',
  sort: '<path d="m21 16-4 4-4-4"/><path d="M17 20V4"/><path d="m3 8 4-4 4 4"/><path d="M7 4v16"/>',
  sliders: '<path d="M10 5H3"/><path d="M12 19H3"/><path d="M14 3v4"/><path d="M16 17v4"/><path d="M21 12h-9"/><path d="M21 19h-5"/><path d="M21 5h-7"/><path d="M8 10v4"/><path d="M8 12H3"/>',
  target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  phone: '<rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/>',
  code: '<path d="m16 18 6-6-6-6"/><path d="m8 6-6 6 6 6"/>',
  userplus: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" x2="19" y1="8" y2="14"/><line x1="22" x2="16" y1="11" y2="11"/>',
  card: '<rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" x2="22" y1="10" y2="10"/>',
  tick: '<path d="M20 6 9 17l-5-5"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  more: '<path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h10"/>',
  enter: '<path d="M9 10 4 15l5 5"/><path d="M20 4v7a4 4 0 0 1-4 4H4"/>',
});

// Dica (i): ícone de informação; o texto aparece ao passar o mouse ou ao focar com o teclado.
// Uso: `<label>Orçamento ${tip('Valor diário por campanha.')}</label>`
const tip = (text) => `<span class="tip" tabindex="0" role="note" aria-label="${esc(text)}">${ic('info')}<span class="tip-box" role="tooltip">${esc(text)}</span></span>`;
// A caixa da dica vira para baixo/para o lado quando não cabe na tela
const placeTip = (t) => {
  const r = t.getBoundingClientRect();
  t.classList.toggle('down', r.top < 150);
  t.classList.toggle('al-l', r.left < 160);
  t.classList.toggle('al-r', !t.classList.contains('al-l') && innerWidth - r.right < 160);
  // largura que cabe na tela a partir do ponto de apoio (evita rolagem lateral no celular)
  const W = document.documentElement.clientWidth, cx = (r.left + r.right) / 2;
  const room = t.classList.contains('al-l') ? W - (r.left - 14) - 12 : t.classList.contains('al-r') ? r.right + 14 - 12 : 2 * Math.min(cx, W - cx) - 24;
  const box = t.querySelector('.tip-box'); if (box) box.style.maxWidth = `${Math.max(160, Math.min(280, room))}px`;
};
document.addEventListener('mouseover', (e) => { const t = e.target.closest?.('.tip'); if (t) placeTip(t); });
document.addEventListener('focusin', (e) => { const t = e.target.closest?.('.tip'); if (t) placeTip(t); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.activeElement?.classList.contains('tip')) document.activeElement.blur(); });

// Rótulo de campo com dica opcional e campo; o placeholder fica vazio por padrão.
// Uso: field('Nome', '<input id="n">', 'O nome aparece só no Kardume.')
const field = (label, control, help = '', extra = '') => `<div class="fld${extra ? ` ${extra}` : ''}"><label>${label}${help ? tip(help) : ''}</label>${control}</div>`;

// Controle segmentado. opts = [[valor, rótulo], ...]. Retorna HTML; ouça 'change' no .seg.
// Uso: seg('per', [['dia','Dia'],['campanha','Campanha']], 'dia')  ->  segValue($('#per'))
const seg = (id, opts, value) => `<div class="seg" id="${id}" role="radiogroup">${opts.map(([v, l]) => `<button type="button" role="radio" data-v="${esc(v)}" aria-checked="${String(v) === String(value)}"${String(v) === String(value) ? ' class="on"' : ''}>${l}</button>`).join('')}</div>`;
const segValue = (el) => el?.querySelector('.on')?.dataset.v ?? null;
document.addEventListener('click', (e) => {
  const b = e.target.closest('.seg > button'); if (!b || b.disabled) return;
  const s = b.parentElement; if (b.classList.contains('on')) return;
  s.querySelectorAll('button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); });
  s.dispatchEvent(new Event('change', { bubbles: true }));
});

// Interruptor (liga/desliga). Retorna um <label class="switch"> com checkbox.
const toggle = (id, on, label = '') => `<label class="inline toggle"><input type="checkbox" id="${id}"${on ? ' checked' : ''}>${label ? `<span>${label}</span>` : ''}</label>`;

// Fichas (token chips) para listas curtas: países, horários, tags.
const chips = (items, { remove = false } = {}) => items.map((x) => `<span class="chip" data-v="${esc(x)}">${esc(x)}${remove ? `<button type="button" class="chip-x" aria-label="Remover ${esc(x)}">${ic('x')}</button>` : ''}</span>`).join('');

// Confirmação com promessa. danger=true pinta o botão de vermelho.
// Uso: if (!(await confirmBox('Apagar modelo?', 'Isso não pode ser desfeito.', 'Apagar', true))) return;
function confirmBox(title, text, okLabel = 'Confirmar', danger = false) {
  return new Promise((resolve) => {
    let done = false;
    const d = modal(title, `<p class="muted">${text}</p>`, `<button class="btn ${danger ? 'danger solid' : 'primary'}" data-ok>${danger ? ic('trash') : ''}${okLabel}</button>`, (dlg) => {
      dlg.querySelector('[data-ok]').onclick = () => { done = true; resolve(true); dlg.close(); };
      dlg.addEventListener('close', () => { if (!done) resolve(false); });
    });
    const oc = d.close; d.close = () => { if (!done) { done = true; resolve(false); } oc(); };
  });
}

// Aviso com "Desfazer": chama undo() se o usuário clicar dentro do prazo.
function toastUndo(text, undo, ms = 6000) {
  const t = document.createElement('div'); t.className = 'toast';
  t.innerHTML = `${ic('check')}<span></span><button type="button" class="toast-undo">Desfazer</button><i class="toast-time" style="animation-duration:${ms}ms"></i>`;
  t.querySelector('span').textContent = text;
  let gone = false; const kill = () => { if (gone) return; gone = true; t.classList.add('out'); setTimeout(() => t.remove(), 300); };
  t.querySelector('.toast-undo').onclick = async () => { kill(); try { await undo(); } catch (e) { toast(`Erro: ${e.message}`, 6000); } };
  document.body.append(t); setTimeout(kill, ms);
}

// Aviso com uma ação (ex.: "Modelo duplicado · Editar"). fn é chamada ao clicar.
function toastAction(text, label, fn, ms = 6000) {
  const t = document.createElement('div'); t.className = 'toast';
  t.innerHTML = `${ic('check')}<span></span><button type="button" class="toast-undo">${esc(label)}</button>`;
  t.querySelector('span').textContent = text;
  let gone = false; const kill = () => { if (gone) return; gone = true; t.classList.add('out'); setTimeout(() => t.remove(), 300); };
  t.querySelector('.toast-undo').onclick = () => { kill(); fn(); };
  document.body.append(t); setTimeout(kill, ms);
}

// Etiqueta de status: kind = ok | warn | err | info | off
const pill = (kind, text) => `<span class="pill ${kind}"><i></i>${text}</span>`;

// Esqueleto de carregamento com n linhas.
const skel = (n = 4) => `<div class="skeleton" aria-busy="true">${Array.from({ length: n }, () => '<div class="sk"></div>').join('')}</div>`;

// Número com − e +. o = { min, max, step, prefix, suffix, dec }. Ouça 'change' (ou 'input') no input #id.
// Uso: stepper('cpa', 10, { min: 1, max: 500 })  ->  stepValue($('#cpa'))
const stepper = (id, value, o = {}) => `<div class="stepper" data-min="${o.min ?? ''}" data-max="${o.max ?? ''}" data-step="${o.step ?? 1}" data-dec="${o.dec ?? 0}">
  <button type="button" data-d="-1" aria-label="Diminuir">${ic('minus')}</button>
  <span class="st-in">${o.prefix ? `<em>${o.prefix}</em>` : ''}<input id="${id}" inputmode="decimal" value="${esc(value)}" autocomplete="off"${o.label ? ` aria-label="${esc(o.label)}"` : ''}>${o.suffix ? `<em class="suf">${o.suffix}</em>` : ''}</span>
  <button type="button" data-d="1" aria-label="Aumentar">${ic('plus')}</button></div>`;
const stepValue = (el) => { const n = Number(String(el?.value ?? '').replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
const stepSet = (inp, v) => {
  const s = inp.closest('.stepper'), d = s ? Number(s.dataset.dec) : 0;
  const min = s?.dataset.min !== '' ? Number(s?.dataset.min) : -Infinity, max = s?.dataset.max !== '' ? Number(s?.dataset.max) : Infinity;
  const n = Math.min(max, Math.max(min, Number(v) || 0));
  inp.value = d ? n.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }) : String(Math.round(n));
  inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true }));
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('.stepper > button'); if (!b || b.disabled) return;
  const s = b.parentElement, inp = s.querySelector('input'); if (inp.disabled) return;
  stepSet(inp, stepValue(inp) + Number(b.dataset.d) * Number(s.dataset.step || 1));
});
document.addEventListener('change', (e) => { const inp = e.target; if (inp.matches?.('.stepper input') && !inp.dataset.fix) { inp.dataset.fix = 1; stepSet(inp, stepValue(inp)); delete inp.dataset.fix; } }, true);

// Menu "…" com ações. items = [{ act, label, icon, kbd, danger } | 'sep']. Trate o clique pelo data-act.
// Uso: kebab([{ act: 'dup', label: 'Duplicar', icon: 'copy' }, 'sep', { act: 'del', label: 'Excluir', icon: 'trash', danger: true }], { id: 5 })
const kebab = (items, data = {}, label = 'Mais ações') => `<div class="kb"${Object.entries(data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('')}><button type="button" class="btn icon ghost sm kb-btn" aria-haspopup="menu" aria-expanded="false" aria-label="${esc(label)}">${ic('dots')}</button>
  <div class="kb-menu" role="menu">${items.map((x) => (x === 'sep' ? '<hr>' : `<button type="button" role="menuitem" data-act="${esc(x.act)}"${x.danger ? ' class="danger"' : ''}>${x.icon ? ic(x.icon) : ''}<span>${esc(x.label)}</span>${x.kbd ? `<kbd>${esc(x.kbd)}</kbd>` : ''}</button>`)).join('')}</div></div>`;
const closeMenus = (except) => $$('.kb.on').forEach((k) => { if (k !== except) { k.classList.remove('on'); k.querySelector('.kb-btn')?.setAttribute('aria-expanded', 'false'); } });
document.addEventListener('click', (e) => {
  const b = e.target.closest('.kb-btn');
  if (b) { const k = b.parentElement; closeMenus(k); const on = k.classList.toggle('on'); b.setAttribute('aria-expanded', on); if (on) { const m = k.querySelector('.kb-menu'); k.classList.toggle('up', b.getBoundingClientRect().bottom + m.offsetHeight + 16 > innerHeight); m.querySelector('button')?.focus({ preventScroll: true }); } return; }
  if (e.target.closest('.kb-menu [data-act]')) { setTimeout(() => closeMenus(), 0); return; }
  if (!e.target.closest('.kb')) closeMenus();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('.kb.on')) { const k = $('.kb.on'); closeMenus(); k.querySelector('.kb-btn')?.focus(); } });

// Barra dividida: partes = [[valor, classe], ...] sobre o total. Classes: ok | run | wait | err
const splitBar = (parts, total) => `<div class="sbar">${parts.filter(([v]) => v > 0).map(([v, c]) => `<i class="${c}" style="width:${total ? (100 * v) / total : 0}%"></i>`).join('')}</div>`;

// Cabeçalho de seção numerado dentro de um cartão (01 Tipo …), com selo de completo
const secHead = (n, title, help = '', done = null) => `<div class="sec-h"><span class="sec-n mono">${String(n).padStart(2, '0')}</span><h2>${title}${help ? tip(help) : ''}</h2>${done === null ? '' : `<span class="sec-ok${done ? ' on' : ''}">${done ? `${ic('tick')}Completo` : 'Falta preencher'}</span>`}</div>`;

// Normaliza para busca: minúsculas e sem acento
const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
// Destaca o trecho buscado (texto já sem HTML)
const hilite = (text, q) => { const t = String(text || ''); if (!q) return esc(t); const i = fold(t).indexOf(fold(q)); return i < 0 ? esc(t) : `${esc(t.slice(0, i))}<mark>${esc(t.slice(i, i + q.length))}</mark>${esc(t.slice(i + q.length))}`; };
