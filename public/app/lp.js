// LP: a animação da subida em massa é desenhada em 1280 px e encolhe para caber na tela.
(function () {
  const box = document.querySelector('.bk-scale');
  const bk = box && box.querySelector('.bk');
  if (!bk) return;
  const fit = () => {
    if (innerWidth <= 900) { bk.style.transform = ''; box.style.height = ''; return; }
    const s = Math.min(1, box.clientWidth / 1280);
    bk.style.transform = `scale(${s})`;
    box.style.height = `${520 * s}px`;
  };
  fit();
  addEventListener('resize', fit, { passive: true });
})();
