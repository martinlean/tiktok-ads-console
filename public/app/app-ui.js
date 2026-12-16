// Kardume: componentes compartilhados (direção 21). Carregado logo depois de app.js.
// Contrato usado por todas as telas; não mude a assinatura sem atualizar as telas.

// Dica (i): ícone de informação; o texto aparece ao passar o mouse ou ao focar com o teclado.
// Uso: `<label>Orçamento ${tip('Valor diário por campanha.')}</label>`
const tip = (text) => `<span class="tip" tabindex="0" role="note" aria-label="${esc(text)}">${ic('info')}<span class="tip-box" role="tooltip">${esc(text)}</span></span>`;

// Rótulo de campo com dica opcional e campo; o placeholder fica vazio por padrão.
// Uso: field('Nome', '<input id="n">', 'O nome aparece só no Kardume.')
const field = (label, control, help = '', extra = '') => `<div class="fld${extra ? ` ${extra}` : ''}"><label>${label}${help ? tip(help) : ''}</label>${control}</div>`;

// Controle segmentado. opts = [[valor, rótulo], ...]. Retorna HTML; ouça 'change' no .seg.
// Uso: seg('per', [['dia','Dia'],['campanha','Campanha']], 'dia')  ->  segValue($('#per'))
const seg = (id, opts, value) => `<div class="seg" id="${id}" role="radiogroup">${opts.map(([v, l]) => `<button type="button" role="radio" data-v="${esc(v)}" aria-checked="${String(v) === String(value)}"${String(v) === String(value) ? ' class="on"' : ''}>${l}</button>`).join('')}</div>`;
const segValue = (el) => el?.querySelector('.on')?.dataset.v ?? null;
document.addEventListener('click', (e) => {
  const b = e.target.closest('.seg > button'); if (!b) return;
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
    const d = modal(title, `<p class="muted">${text}</p>`, `<button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${okLabel}</button>`, (dlg) => {
      dlg.querySelector('[data-ok]').onclick = () => { done = true; resolve(true); dlg.close(); };
      dlg.addEventListener('close', () => { if (!done) resolve(false); });
    });
    const oc = d.close; d.close = () => { if (!done) { done = true; resolve(false); } oc(); };
  });
}

// Aviso com "Desfazer": chama undo() se o usuário clicar dentro do prazo.
function toastUndo(text, undo, ms = 6000) {
  const t = document.createElement('div'); t.className = 'toast';
  t.innerHTML = `${ic('check')}<span></span><button type="button" class="toast-undo">Desfazer</button>`;
  t.querySelector('span').textContent = text;
  let gone = false; const kill = () => { if (gone) return; gone = true; t.classList.add('out'); setTimeout(() => t.remove(), 300); };
  t.querySelector('.toast-undo').onclick = async () => { kill(); try { await undo(); } catch (e) { toast(`Erro: ${e.message}`, 6000); } };
  document.body.append(t); setTimeout(kill, ms);
}

// Etiqueta de status: kind = ok | warn | err | info | off
const pill = (kind, text) => `<span class="pill ${kind}"><i></i>${text}</span>`;

// Esqueleto de carregamento com n linhas.
const skel = (n = 4) => `<div class="skeleton" aria-busy="true">${Array.from({ length: n }, () => '<div class="sk"></div>').join('')}</div>`;
