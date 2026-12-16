// Senhas (scrypt) e sessão (cookie assinado: usuário, espaço de trabalho e validade).
import crypto from 'node:crypto';
import { sign, unsign } from './crypto.js';
import { parseCookies } from './http.js';

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const h = crypto.scryptSync(String(pw), salt, 64);
  return `scrypt$${salt.toString('base64')}$${h.toString('base64')}`;
}
export function checkPassword(pw, stored) {
  const [kind, salt, hash] = String(stored || '').split('$');
  if (kind !== 'scrypt' || !salt || !hash) return false;
  const want = Buffer.from(hash, 'base64');
  const got = crypto.scryptSync(String(pw), Buffer.from(salt, 'base64'), want.length);
  return crypto.timingSafeEqual(want, got);
}
export const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e || '').trim());
export const normEmail = (e) => String(e || '').trim().toLowerCase();

export const SESSION_DAYS = 14;
// gen = users.session_gen: trocar a senha ou "sair de todos os aparelhos" aumenta o número e derruba os cookies antigos
// sid = user_sessions.token: cada aparelho tem a sua sessão, que pode ser encerrada sozinha (Ajustes › Segurança)
export const sessionValue = (uid, ws, gen = 0, sid = '') => sign(`u:${uid}:${ws}:${Date.now() + SESSION_DAYS * 864e5}:${gen}${sid ? `:${sid}` : ''}`);
// { uid, ws, gen, sid } ou null (cookie antigo vem sem sid)
export function readSession(req) {
  const v = unsign(parseCookies(req).sess);
  if (!v) return null;
  const [k, uid, ws, exp, gen, sid] = v.split(':');
  if (k !== 'u' || !(Number(exp) > Date.now())) return null;
  return { uid: Number(uid), ws: Number(ws), gen: Number(gen) || 0, sid: sid || null };
}
