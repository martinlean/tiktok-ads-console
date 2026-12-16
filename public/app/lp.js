// LP (sem script embutido: CSP script-src 'self').
// 1) Animações de entrada abaixo da dobra esperam o bloco aparecer na tela.
// 2) A versão compacta da subida em massa encolhe se a tela for mais estreita que ela.
// 3) Liga/pausa de exemplo na tabela do painel.
(function () {
  const waiting = [...document.querySelectorAll('[data-wait]')];
  if ('IntersectionObserver' in window && waiting.length) {
    const io = new IntersectionObserver((es) => {
      for (const e of es) if (e.isIntersecting) { e.target.classList.remove('wait'); io.unobserve(e.target); }
    }, { rootMargin: '0px 0px -8% 0px' });
    for (const el of waiting) {
      const r = el.getBoundingClientRect();
      if (r.top < innerHeight * 0.92 && r.bottom > 0) continue;
      el.classList.add('wait');
      io.observe(el);
    }
  }

  const sm = document.querySelector('.fan-sm');
  const box = sm && sm.parentElement;
  if (sm) {
    const fit = () => {
      sm.style.transform = '';
      const w = box.clientWidth;
      const s = w && w < 340 ? w / 340 : 1;
      if (s < 1) sm.style.transform = `scale(${s})`;
      box.style.height = `${300 * s}px`;
    };
    fit();
    addEventListener('resize', fit, { passive: true });
  }

  for (const b of document.querySelectorAll('.tbl .tg')) {
    b.addEventListener('click', () => {
      const tr = b.closest('.tr');
      tr.classList.toggle('off');
      const name = tr.querySelector('.nm b').textContent;
      const on = !tr.classList.contains('off');
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-label', `${on ? 'Pausar' : 'Ligar'} ${name}`);
      const st = tr.querySelector('.st');
      const base = tr.dataset.st;
      st.className = `st${on ? (base === 'Escalando' ? ' up' : '') : ' bad'}`;
      st.textContent = on ? base : 'Pausada pela regra';
    });
  }
})();
