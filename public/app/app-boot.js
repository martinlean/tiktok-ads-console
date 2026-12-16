start().catch((e) => { document.body.innerHTML = `<div class="card" style="margin:40px">Erro: ${esc(e.message)}</div>`; });

// Sem atributos on*= no HTML (a CSP não permite script embutido): erros de imagem e cliques tratados aqui
document.addEventListener('error', (e) => {
  const el = e.target; const k = el?.dataset?.err; if (!k) return;
  if (k === 'remove') el.remove();
  else if (k === 'hide') el.style.visibility = 'hidden';
  else if (k === 'fade') el.style.opacity = '.25';
  else if (k === 'noimg') el.replaceWith(Object.assign(document.createElement('span'), { className: 'pc-noimg', textContent: 'sem imagem' }));
}, true);
