// Globo da página inicial: pontos de terra (Natural Earth, domínio público), luz de lado,
// cidades acesas, arcos de venda chegando no Brasil. Canvas 2D, sem bibliotecas. Arraste para girar.
(function () {
  const N = 60000, LAND = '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BQGpKSgEpaSAkBQSAlJTQAhKBQEhKSwEpIaA0BQCAlJTQAhKAQGhKSQEpKaAUBQCAkJTWAhKCQGhKSQEpKaAUJQCQkJTSAhICQGhKCQEhKagEJQCAkJRSAhITQGhKAQEhKawENQSAkJRSAhITQEhKAUEhKKQEJASAkJRSAgITWEhKCUEhKKQEJCaAkJRSAgIRWEhICUEhKKQEJCaAkJQCggIRWEhICUEhKKQEBCKQkJQSggIRSEhIAUFhKCQEBCKQkJASggIRSEhIAUEhKAUEBCKQkJACggIRSEhIASFhaCUEBCKQkJACgoIQSEhIASFhYAUEBCKQkJACAgIQS0gIBSFhYAUFBCCQkJACAgJASkgIBSFhYAQUBSCQkJASAoJASkoIBSFhIAQEBCCUkBAKAoJASkoIASFhICQEBYCUkBBKEoLASGhIASFhIKQFBICUlBBKAoJASGhIASkgIJQFBICUkJRCCoJBSEhIASkhIJQFBYCQkJBCCgJBSGoLASkpKJQVBIKQkJBCEgJBaGgJASEhIIQUBIKQkJRCEgJQaGoJASEhIIQkBIKQkBJCAgJBaGgJBSEhIJQkBIKQlBJCEgJBSGgJBSEgKJQEJIKQkFJKAgJBaEgJRSEgLJQEJIKQkFJKAgJBSEgJRSEgLJQkBIKQkFJKAgBBSEgJBWEgJJQEBIKQkBLKAgBZaEgJRSEgJJQEAKKQkBJKAgBZaEgJRSEgpJQEAKKQkFIKggBJaEgBBSEgJJQEALKQkFKKAgBJaEgBBSEgJJQMAJKQkFKKAoBJaEgBBSFgpRUEAJKQkEIKAgBJaEgBBSEgpRUEAJKQlEIKAoBJaEgBJSEghBQEAJKQlEIKAoFKakgAJSEghBQEAJKQkEAKAgFIaggAJSEohBQEAJKQkEAKAgFJaggBJSEogBQEApKUkEAKAlFJaAgBJSEogBQEApKUEEAKElFBaAgBBSEggBQkIpKUEEIKAkFAaAgFBSgggBQkIoKQEEIKAgFAaAgFBWgggBQkIoKQEEgKEAFAaAgFBWAggBQEAoCQFEoKkAFAaAgFRWAggBQAAoCQEEoKkAFAaAgFRSAgkBUgAoCQEEoKgAFAaAgFQSAgkBUgAoCQEEqKgAFgaAAFASAglBUgAoCQEEqKAAFgagAFQSAglBUAAoCUQEqCAAFoagAFQSAglRUAAoCUQEoCABFoagAFQSiAlRQAAoCUQEoCEAFoagAFASiAlQQAIpCUQEqCAAFoKAAFASiAlQQAApCUQEqCEQFqKAAFISiAlQQgApAUQEoCEQFqCAAFIWiAlAQiApAUQEoCEQFqCgAFYCiAlQUiApQQQAoCkUFqCgQFYCCAlAQiApQUQAoAkUFoCAUFaCCAlAQiApQQQAqAEUFoCAQFaCCAlAAigpQQSAqAgUFoCAQFaCCAlQAigpQQSAqAEUFoCgUFaCCQFQACgpAQSAqRgUFoAAUFYCCQFQMCgpAQSgqQEWFqAAUFICCQFQEigpAASgqQEWFqAAUFICCQFSEigpAASgqQAWFqAgUFYACUFSACgpRASgoAkWFqAgUFYACUFSACgpRASgoAgWAqAgVFIICUFCECgpRASoqAgWgqAAVFKICUFAECghRESgqAgWgqAgVFKICUFQECghRESoqBEWkoAgVFKIiVFSEikhRASooBAWgoAgUEaIiUFQEikhBESooRAXgqAgUEKIiVFAMCkhBESogBEWgoAgUEIIiVFAMCkhBESggBAWgqBgUkIIiVEAMCkBRESggBEWooBgUkIIiVEAICkBBMSggBEWooBgUkIMiUEAICkBBMSggBUWogBgUkIIiUEAICkBBMSggBUWggBAUkIJiUEAIClABMSggRUWggBAUgKJiUEAOilABMSggBUWggBgUgIJiUEAKikABMSgiBcWggBgUgAJiUEAKikABISgAB8WggBQUoQJiUEAKikABISgABcSggBQUoQJiUEAKikEBKShABcSggBQUoQJCUAAKilEBKShCBcSggBQUoQJCUAAOiFEBKShCBYSgABQUowJSUAAKiEEBKShCBYSgABQUoyJSUAQKiEEBKSgCRYSgABQQogJSUAQKiEEBKChCBaSgCBQQowJSUAQKCFEBKCIEBaSgABwQowJRVAQKCEEBOCIEBaSoCBwQowJQUAgKSEEBKCAGBaSgCBQQogJQRAgKSEEBKCAGBaCgABSQggJQQAgKSEEBOCAGBaCoEBSQogJQQAgKQEEBKCAEBaCAEBSQogJQQAwqQEEBKCAHBaCAEBSAggJQQAwKQEEhKCAFBaCAEBSAggJQQAwKQAEhKCAFBaCAEBSAggJQQAoKQAEhKAAFRaCAEBSAgkJQQAoKQAEhKAAFBaCAEBSAAkJQAAoKQAEhKAAFBaCAFBSAAkJQAAqKQBEhKAAFhaAIFBSAAkJQAAoKQAEpKAAFhKAoFBSBgkJQAAoKQBEoKAAFhKAIFBSBAkJQAAoIQREoKAAFhKAIFBSAIlJQAAoIQVEoKAIFhKAAFBSAIlBQAAoIQREoKAJFpKAAFBCColBQBAoIQQEoKABFoKAAFBCColFQBIpIQQEoKABFoaAAFBCCIlBQAIpAQQEoIARFoaAIFBGCAlBQAIpAQQEoIARFoKAIFJGCAlBEAIpCQQEoIAQFoKAIFIGCAlBECIpCQREoIgUFoKgAFIWCAlBECApAQREoAgUFoIgAFIWCIlBECApAUREoCgUFoIgQFIWCIlBECgpAEQEoCgUFoIgQFIGCIlAUCgpAEQEoCgVFoIgUFIGiIlAUCgpAEQE4AgVFoKgUFIAiAlAUCopAEQEoAkVFoCgUFIAiA1AUCopAUSkoAkVEoCgUFIAiAlAEiopAUSgoAkUEoCgUFIGiElAEiohAUSgoAEUEoAgUEYGiElAEioxAUSgoAkUEoAgUEYGiUFAEighAESgiAkUloAgUGYGiUFAEighAESgiAkUhoAgUEYGiUFAEigpAESgiAkWhoAgUEYAiUEQEikJAESgiAkWhoAgUEYAiUEQEikJAESgiAEWgiAgUFYAiUEQEikJBESgiAEWgiAgUhYAiUEQEikIRESgiAEWgiAgUhYAiUEQEikARESgKAEWgiAgUhSIiUEQEikARESgKQUWgiAgcgSIiUFQAikARETgKRUSgiAgUgSIiUBSAikARESgKRUSgiAgVgSIiUBSCikARESgCRUSgKAAVgSIicBSKiEAREToCRUSgKAAVgSIicASKiEBRECoCRUSgKAQVgSIiVASKiEBRACoCRUSgCBQRgaIiVASKiEBRACoCRUSoCBQRgaIgVASKiEBRKCoCRUSoCBQRgaIgVASKiEARKCICRUGoCBQRgaIAVASKgFARKCICRUGoCBQRgSJQRASKgFARKCICRUGoCBQBoSJQRASKglARKCICRaGoCBQBoSJQRASKglARKAICRaCICBQFoSJQBASKglARKAJCRaCICBQFoSJQBASKQBERKAJCRaAICBQFoSJQBISKQBERKAJCRaAICBQBIyJQBISKQBEQKApCRaAICBSBIyJQBISKQBEQKAJCRKAICBWBIiBQBISKQBEQKAJHRKAICBWBIiBQBISIQBEQKAJFRKAICBWBIiBQBIyIQBEQKgJFQKAICBWBIiBQBI6IQBEQKgJFQKAICBGBIiBUBIqAQBEQKgJFQKAIGBGBIiBUBIqAQBEQIgJFQKAIHBGBIiBUBIqAQBEwIgJFQKgIFAGBIiBUBIqAQBEwIgJFQKgIFAGBIiBEBIqAQBEoAgJFQKgIFAGBImBEBIqAUBEoAgJFQIgIFAGBImAEBIqAUBEoAgJFwIgIFAGBIkAEBIqAEBEoAgJFwIgIFAGhIlAEBIqAEBEoAgJFgAgIFAEhIlAEBIqAEREoAgJFgAgIFAEhIlAEBIqAERAoAkJFoAgIFAEjIlAEBIoAERAoAkJEoAgIFAEjIFAEBIoAERAoAkJEoAgIFAEiIFAEhIhAERAoAkZEoAgIFAEiIFAEhIhAERAoAkZAoAgIEAEiIFAAhIBAERAoAkRAoAAIEYEiIFAAjIBAERAgAkRAoAAIEYEiIFAAiIBAARAiAkVAoAAYAYECIEAAiIBAARAiAkVAoAAQAYECIEAEiIBAARACAgVAgAAQAYECIEQEioBAACACAgVAgAAQAYECIAQACoAAASACAgVAiAgQAQECYAQECoAAASAAAgRACAAUAAEAQAAECIAAASAAAgRACAgQAAEAQAAECIAAACAAAgSAAAgQAAEAQAAECIAAECAAAgSAAAgQAAEAQAAECAABECAAAgCAQAgQAAEAQAAECAABECAAAgCAAAgQAAMAQAAECAABECAAAgCAAAgQAAIAQAAEAAABECAAAgCAAAgQAAIAQAAEAAABECAABACAAAgQAAIgQAAEAAABECAABACAAAgAAAIgQAAMAAABECAABECAAAgAAAIhQAAIAAABEAAABECAAAAAAAIhQAAIAAABEAAABEKAABAAAAIhAAAIAAABAAAABEIAABAAAAIgAAAIAAAAIAAABAIAABAAAAIAAAAIBAAAIAAABAAAABAAAAAAAAAIhAAAIAAABAAAABAIAABAAAAIAAAAIAAAAEAAABAIAABAAAAIAAAAIAAAAIAAABAAAABAAAAIAAAAIBAAAIAAAAAAAQBAAAAAAAAAIAAAAIAAAAAAAQBAAAAAAAEAIAAAAIBAAAAAAQBAAAAAAAEAAAACAIBAAAAAAgBAAAAAAIEAAAACAIAAAAAAAgBAAAQAAIEAAAAAAIAAAAAAAgFAAAQAAAEAAAAAAIAAAAAAAgEAAAAAAAEAAAAEAgAAAAAAAgAAAAAAAAEAAAAEAgAAAAAAAgAAAAgEAAAAAAAEAAAAAAAAAgAAAAgEAAAAAAAEAAAAEAgAAgAAAAgAAAAAAAAEAAAAEAgAAAAAAAgAAAAAEAAAAAAAEAAAAAAAAAgAAAAgEAAAAAAAEAAAAEAgAAAAAAAgAAAAAAAAEAAAAEAgAAAAAAAgAAAAgAAAEAAAAEAAAAAAAAAgAAAAAEAAEAAAAEAAAAAAAAAgAAAAgAAAAAAAAEAAAAAAAAAgAAAAgAAAAAAAAEAAAAAAAQAgAAAAgAAAAAAAAEAAAAAAAQAAAAAAgAAAAAAAAAAAAAAAAQAAAAAAgAAAAAACAAAAAAAAAQAAAAQAgAEAAAACAAAAAAAAAQAAAAQAAAAAAAACAAAAAAAAAQAAAAQAAAAAAAACAAAAAAAAAAAAAAQAAAAAAAAAAAAACAAAAAAAAAQAAAAAAAAAAEAACAAAAAAAAAQAAAAAAAAAAEAACAAAAAAAAAQAgAAQAAAAAAAACAAAAAAAAAAAAAAQAAAAAAAACAAAAAAAAAAAAAAQAAAAAAAAAAAAACAAAAAAAAAQAAAAAAAAAAAAACAAAAAAAAAQAAAAAAAAAAAAACAAAAAAAAAQAAAAAAAAAAAAACAAAAAAAAAQAAAAQAAAAAAAACAAAAAAAAAAAAAAAAAAAAAAACAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIAAAAAAAAAAAAIBAAIAAAAAAAAABAAgBAQAAAKAEhICBEgASAEABQIkJAQAgAKQEhIKAEhJSAEBBSAkJKSAkJKQElJKREhJSQEhJSAkpKSAkIKQElpaRElJSQkhJSAkpKSMkIKSElp6TklJSQklFSQkpKSckoKSGlp6TklJ6S0lFaUktLSekpLS2lo7T0lJ7W0lNaWktPaek9La2l4bS0lp7W0ntaWktDaektPa2l97S0lp7S0ntaSk9v6ek9v6Wn9/S0np/S83t+Sk/v+Sk9P6Xn9/ycnt/z83p+zs/v+Tk/v+fn/fyen9fz+35ez8/7+T0/7+f3/fy+n/f7+37ez+/7fX0/7/f3/bye3/f7fn5+z8/7eT8/r/f3/rze39/ze35+z+/5+T2//+f3/P7e3//7+3//7////f+/////AAAAAAAAAAAAAAAAAAAAAAAA';
  const host = document.querySelector('[data-globe]');
  if (!host || !host.getContext) return;
  const ctx = host.getContext('2d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const D = Math.PI / 180;

  // pontos de terra (espiral de Fibonacci, só os que caem em terra)
  const bits = Uint8Array.from(atob(LAND), (c) => c.charCodeAt(0));
  const ga = Math.PI * (3 - Math.sqrt(5));
  const pts = [];
  for (let i = 0; i < N; i++) {
    if (!(bits[i >> 3] & (1 << (i & 7)))) continue;
    const y = 1 - (2 * (i + 0.5)) / N, r = Math.sqrt(1 - y * y), th = (i * ga) % (Math.PI * 2);
    const lon = th - Math.PI; // mesma convenção do gerador
    pts.push({ x: r * Math.sin(lon), y, z: r * Math.cos(lon), lit: 0, seed: (i * 9301 + 49297) % 233280 / 233280 });
  }
  const vec = (lat, lon) => { const la = lat * D, lo = lon * D; return { x: Math.cos(la) * Math.sin(lo), y: Math.sin(la), z: Math.cos(la) * Math.cos(lo) }; };

  // cidades: o Brasil brilha mais
  const BR = [['São Paulo', -23.55, -46.63, 1], ['Rio de Janeiro', -22.9, -43.2, .85], ['Belo Horizonte', -19.92, -43.94, .6], ['Brasília', -15.8, -47.9, .55], ['Curitiba', -25.43, -49.27, .55], ['Porto Alegre', -30.03, -51.23, .5], ['Salvador', -12.97, -38.5, .55], ['Recife', -8.05, -34.9, .55], ['Fortaleza', -3.73, -38.52, .5], ['Goiânia', -16.68, -49.25, .4], ['Manaus', -3.1, -60.02, .35], ['Belém', -1.45, -48.5, .35], ['Campinas', -22.9, -47.06, .45], ['Florianópolis', -27.6, -48.55, .35]];
  const WORLD = [[40.7, -74, .7], [34, -118.2, .6], [41.9, -87.6, .5], [25.8, -80.2, .5], [43.7, -79.4, .45], [19.4, -99.1, .65], [4.7, -74.1, .5], [-12.05, -77.04, .45], [-33.45, -70.67, .5], [-34.6, -58.4, .65], [-34.9, -56.2, .3], [51.5, -.12, .6], [38.7, -9.14, .5], [40.4, -3.7, .5], [48.86, 2.35, .55], [52.5, 13.4, .45], [41.9, 12.5, .4], [6.5, 3.4, .45], [-26.2, 28.05, .45], [30.04, 31.24, .45], [25.2, 55.3, .45], [19.08, 72.88, .55], [28.6, 77.2, .55], [1.35, 103.8, .45], [-6.2, 106.8, .5], [35.7, 139.7, .6], [37.57, 126.98, .5], [31.23, 121.47, .6], [-33.87, 151.2, .45], [14.6, 121, .4], [55.75, 37.6, .45]];
  const cities = BR.map(([n, a, b, w]) => ({ n, v: vec(a, b), w, br: true })).concat(WORLD.map(([a, b, w]) => ({ v: vec(a, b), w })));
  for (const c of cities) {
    const rad = (c.br ? 2.6 : 2.1) * D * (0.6 + c.w);
    const cr = Math.cos(rad);
    for (const p of pts) {
      const d = p.x * c.v.x + p.y * c.v.y + p.z * c.v.z;
      if (d > cr) p.lit = Math.max(p.lit, ((d - cr) / (1 - cr)) * c.w * (0.55 + 0.45 * p.seed));
    }
  }
  const lit = pts.filter((p) => p.lit > 0.12);
  const brc = cities.filter((c) => c.br);
  const origins = cities.filter((c) => !c.br);

  // câmera
  const HOME = -50 * D; let lon0 = HOME + (reduce ? 0 : 70 * D), tilt = -6 * D, vlon = 0, idle = 0, drag = null, W = 0, H = 0, R = 0, cx = 0, cy = 0, dpr = 1;
  const L = (() => { const l = { x: -0.62, y: 0.5, z: 0.6 }, m = Math.hypot(l.x, l.y, l.z); return { x: l.x / m, y: l.y / m, z: l.z / m }; })();
  function view(p) {
    const c = Math.cos(lon0), s = Math.sin(lon0);
    const x = p.x * c - p.z * s, z1 = p.x * s + p.z * c;
    const ct = Math.cos(tilt), st = Math.sin(tilt);
    return { x, y: p.y * ct - z1 * st, z: p.y * st + z1 * ct };
  }
  function size() {
    const r = host.getBoundingClientRect();
    dpr = Math.min(2, devicePixelRatio || 1);
    W = host.width = Math.round(r.width * dpr); H = host.height = Math.round(r.height * dpr);
    R = Math.min(W, H) * 0.36; cx = W / 2; cy = H / 2;
  }

  // arcos de venda: saem de uma cidade do mundo (ou do espaço) e caem numa cidade do Brasil
  const css = getComputedStyle(document.documentElement), cv = (k, d) => (css.getPropertyValue(k) || d).trim();
  const COLORS = cv('--g-arcs', '155,135,255|61,220,174|34,211,238|109,77,255').split('|');
  const LANDC = cv('--g-land', '200,206,232').split(',').map(Number), GLOW = cv('--g-glow', '109,77,255'), CITY = cv('--g-city', '255,226,180'), SEA = cv('--g-sea', '#171a2a,#0c0e17,#090a10').split(',');
  const arcs = [], pings = [];
  let nextArc = 0;
  function spawn(t) {
    const to = brc[(Math.random() * brc.length * 0.7) | 0];
    const fromSpace = Math.random() < 0.3;
    const from = fromSpace ? null : (Math.random() < 0.5 ? brc[(Math.random() * brc.length) | 0] : origins[(Math.random() * origins.length) | 0]);
    if (from === to) return;
    let a = from ? from.v : null;
    if (!a) { const ang = Math.random() * Math.PI * 2; a = { x: to.v.x + Math.cos(ang) * 0.9, y: to.v.y + 0.6 + Math.random() * 0.5, z: to.v.z + Math.sin(ang) * 0.9 }; const m = Math.hypot(a.x, a.y, a.z); a = { x: a.x / m, y: a.y / m, z: a.z / m }; }
    const dot = Math.max(-1, Math.min(1, a.x * to.v.x + a.y * to.v.y + a.z * to.v.z));
    const om = Math.acos(dot) || 0.001;
    arcs.push({ a, b: to.v, om, h: fromSpace ? 0.55 : 0.1 + om * 0.22, space: fromSpace, t0: t, dur: 1600 + om * 900, col: COLORS[(Math.random() * COLORS.length) | 0], to });
  }
  function arcPoint(A, u) {
    const s = Math.sin(A.om);
    const k1 = Math.sin((1 - u) * A.om) / s, k2 = Math.sin(u * A.om) / s;
    let x = A.a.x * k1 + A.b.x * k2, y = A.a.y * k1 + A.b.y * k2, z = A.a.z * k1 + A.b.z * k2;
    const alt = A.space ? 1 + A.h * Math.pow(1 - u, 1.6) : 1 + A.h * Math.sin(Math.PI * u);
    return { x: x * alt, y: y * alt, z: z * alt };
  }
  const occluded = (v) => v.z < 0 && v.x * v.x + v.y * v.y < 1;

  const LV = 10; const bucket = Array.from({ length: LV }, () => []);
  function frame(t) {
    ctx.clearRect(0, 0, W, H);
    // atmosfera
    let g = ctx.createRadialGradient(cx, cy, R * 0.9, cx, cy, R * 1.22);
    g.addColorStop(0, `rgba(${GLOW},0.20)`); g.addColorStop(0.35, `rgba(${GLOW},0.07)`); g.addColorStop(1, `rgba(${GLOW},0)`);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R * 1.22, 0, 7); ctx.fill();
    // oceano
    g = ctx.createRadialGradient(cx - R * 0.45, cy - R * 0.4, R * 0.1, cx, cy, R);
    g.addColorStop(0, SEA[0]); g.addColorStop(0.7, SEA[1]); g.addColorStop(1, SEA[2]);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fill();
    // borda iluminada
    ctx.strokeStyle = `rgba(${GLOW},0.32)`; ctx.lineWidth = 1.2 * dpr; ctx.beginPath(); ctx.arc(cx, cy, R, Math.PI * 0.75, Math.PI * 1.75); ctx.stroke();

    // terra
    for (const b of bucket) b.length = 0;
    const base = 1.3 * dpr;
    for (const p of pts) {
      const v = view(p);
      if (v.z <= 0.02) continue;
      const lam = Math.max(0, v.x * L.x + v.y * L.y + v.z * L.z);
      const b = Math.min(LV - 1, Math.floor((0.16 + 0.84 * Math.pow(lam, 0.9)) * Math.min(1, v.z * 2.2) * LV));
      bucket[b].push(cx + v.x * R, cy - v.y * R, base * (0.55 + 0.75 * v.z));
    }
    for (let b = 0; b < LV; b++) {
      const arr = bucket[b]; if (!arr.length) continue;
      const k = (b + 1) / LV;
      ctx.fillStyle = `rgba(${LANDC[0] - 12 + 40 * k | 0},${LANDC[1] - 12 + 40 * k | 0},${LANDC[2] - 12 + 30 * k | 0},${0.18 + 0.8 * k})`;
      ctx.beginPath();
      for (let i = 0; i < arr.length; i += 3) { const s = arr[i + 2]; ctx.rect(arr[i] - s / 2, arr[i + 1] - s / 2, s, s); }
      ctx.fill();
    }
    // luzes das cidades
    ctx.globalCompositeOperation = 'lighter';
    for (const p of lit) {
      const v = view(p); if (v.z <= 0.05) continue;
      const tw = reduce ? 1 : 0.75 + 0.25 * Math.sin(t / 700 + p.seed * 40);
      const a = Math.min(1, p.lit * tw * Math.min(1, v.z * 2));
      const s = (1.2 + p.lit * 1.6) * dpr * (0.6 + 0.6 * v.z);
      ctx.fillStyle = `rgba(${CITY},${a})`;
      ctx.fillRect(cx + v.x * R - s / 2, cy - v.y * R - s / 2, s, s);
    }
    // pinos no Brasil
    for (const c of brc) {
      if (c.w < 0.5) continue;
      const v = view(c.v); if (v.z <= 0.1) continue;
      const x = cx + v.x * R, y = cy - v.y * R;
      g = ctx.createRadialGradient(x, y, 0, x, y, 14 * dpr * c.w);
      g.addColorStop(0, 'rgba(255,255,255,0.95)'); g.addColorStop(0.25, `rgba(${GLOW},0.55)`); g.addColorStop(1, `rgba(${GLOW},0)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 14 * dpr * c.w, 0, 7); ctx.fill();
    }
    // arcos
    if (!reduce && t > nextArc && arcs.length < 9) { spawn(t); nextArc = t + 380 + Math.random() * 520; }
    for (let i = arcs.length - 1; i >= 0; i--) {
      const A = arcs[i]; const u = (t - A.t0) / A.dur;
      if (u > 1.45) { arcs.splice(i, 1); continue; }
      const head = Math.min(1, u), tail = Math.max(0, Math.min(1, u - 0.45));
      const STEPS = 28; let prev = null;
      for (let s = 0; s <= STEPS; s++) {
        const uu = tail + (head - tail) * (s / STEPS);
        const v = view(arcPoint(A, uu));
        const P = { x: cx + v.x * R, y: cy - v.y * R, hid: occluded(v) };
        if (prev && !P.hid && !prev.hid) {
          const edge = Math.max(0, Math.min(1, (1.36 - Math.hypot(v.x, v.y)) / 0.22));
          ctx.strokeStyle = `rgba(${A.col},${(s / STEPS) * 0.95 * edge})`; ctx.lineWidth = (0.6 + 1.3 * (s / STEPS)) * dpr;
          ctx.beginPath(); ctx.moveTo(prev.x, prev.y); ctx.lineTo(P.x, P.y); ctx.stroke();
        }
        prev = P;
      }
      if (u < 1 && prev && !prev.hid) { ctx.fillStyle = `rgba(${A.col},1)`; ctx.beginPath(); ctx.arc(prev.x, prev.y, 2.2 * dpr, 0, 7); ctx.fill(); }
      if (u >= 1 && !A.pinged) { A.pinged = true; pings.push({ c: A.to, t0: t, col: A.col }); }
    }
    for (let i = pings.length - 1; i >= 0; i--) {
      const P = pings[i]; const k = (t - P.t0) / 1100; if (k > 1) { pings.splice(i, 1); continue; }
      const v = view(P.c.v); if (v.z <= 0.1) continue;
      ctx.strokeStyle = `rgba(${P.col},${1 - k})`; ctx.lineWidth = 1.5 * dpr;
      ctx.beginPath(); ctx.ellipse(cx + v.x * R, cy - v.y * R, (4 + 22 * k) * dpr, (4 + 22 * k) * dpr * Math.max(0.35, v.z), 0, 0, 7); ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  let running = false, last = 0, raf = 0;
  function loop(t) {
    const dt = Math.min(48, t - (last || t)); last = t;
    if (!drag) {
      lon0 += vlon * dt; vlon *= Math.pow(0.94, dt / 16);
      idle += dt;
      if (idle > 1200) { // volta devagar para o Brasil e balança de leve, como quem olha a operação
        const target = HOME + 0.5 * Math.sin(t / 9000);
        let d = target - lon0; d = Math.atan2(Math.sin(d), Math.cos(d));
        lon0 += d * Math.min(1, dt * 0.0016);
        tilt += (-6 * D - tilt) * Math.min(1, dt * 0.001);
      }
    }
    frame(t);
    if (running) raf = requestAnimationFrame(loop);
  }
  function start() { if (running || reduce) return; running = true; last = 0; raf = requestAnimationFrame(loop); }
  function stop() { running = false; cancelAnimationFrame(raf); }

  host.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, t: performance.now() }; host.setPointerCapture(e.pointerId); vlon = 0; idle = 0; });
  host.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y, now = performance.now();
    lon0 -= dx * 0.006; tilt = Math.max(-0.5, Math.min(0.7, tilt + dy * 0.004));
    vlon = (-dx * 0.006) / Math.max(8, now - drag.t);
    drag = { x: e.clientX, y: e.clientY, t: now };
    if (reduce) frame(performance.now());
  });
  const end = () => { drag = null; idle = 0; };
  host.addEventListener('pointerup', end); host.addEventListener('pointercancel', end);

  size(); frame(performance.now());
  host.classList.add('on');
  addEventListener('resize', () => { size(); frame(performance.now()); }, { passive: true });
  if ('IntersectionObserver' in window) new IntersectionObserver((es) => es[0].isIntersecting ? start() : stop()).observe(host);
  else start();
  document.addEventListener('visibilitychange', () => document.hidden ? stop() : start());
})();
