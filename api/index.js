// Entrada da Vercel: todas as rotas caem aqui (veja vercel.json).
// O rewrite manda o caminho original em ?__p=; aqui ele é restaurado antes do roteador.
import { handler } from '../src/app.js';

export function restoreUrl(req) {
  const u = new URL(req.url, 'http://x');
  const p = u.searchParams.get('__p');
  if (p === null) return;
  u.searchParams.delete('__p');
  const qs = u.searchParams.toString();
  req.url = `/${p.replace(/^\/+/, '')}${qs ? `?${qs}` : ''}`;
}

export default function vercel(req, res) {
  restoreUrl(req);
  return handler(req, res);
}
