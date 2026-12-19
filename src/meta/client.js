// Cliente da Graph API da Meta (Marketing API). Versão fixa (META_GRAPH_VERSION), com appsecret_proof em toda chamada.
// Erros da Meta vêm como { error: { message, code, error_subcode, error_user_msg } }.
// Temporários: 1, 2, 4, 17, 32, 341, 613, 80000–80014 (limite de uso) → espera e tenta de novo.
import { createHmac } from 'node:crypto';
import { config } from '../config.js';
import { sleep } from '../util.js';

export class MetaError extends Error {
  constructor(err = {}, path = '') {
    const msg = err.error_user_msg || err.message || 'erro desconhecido';
    super(`Meta ${err.code ?? '?'}: ${msg}`);
    this.code = err.code; this.subcode = err.error_subcode; this.path = path; this.fbtrace = err.fbtrace_id;
    this.temporary = [1, 2, 4, 17, 32, 341, 613].includes(err.code) || (err.code >= 80000 && err.code <= 80014) || err.code === -1;
    // 190 = token inválido ou removido pelo cliente (app tirado do portfólio)
    this.tokenGone = err.code === 190 || err.code === 102;
  }
}

export const graphBase = () => `${config.meta.apiBase}/${config.meta.version}`;
const proof = (token) => (config.meta.appSecret && token ? createHmac('sha256', config.meta.appSecret).update(token).digest('hex') : undefined);

function qs(params) {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params || {})) {
    if (v === undefined || v === null) continue;
    u.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  }
  return u;
}

async function call(method, path, params = {}, { token, retries = 3 } = {}) {
  const p = { ...params, ...(token ? { access_token: token, appsecret_proof: proof(token) } : {}) };
  const url = `${graphBase()}/${path.replace(/^\//, '')}`;
  for (let attempt = 0; ; attempt++) {
    let res, body;
    try {
      res = method === 'GET'
        ? await fetch(`${url}?${qs(p)}`, { signal: AbortSignal.timeout(60000) })
        : await fetch(url, { method, body: qs(p), headers: { 'content-type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(60000) });
      body = await res.json().catch(() => ({}));
    } catch (e) { body = { error: { code: -1, message: `sem resposta da Meta (${e.message})` } }; }
    if (!body.error && res?.ok) return body;
    const err = new MetaError(body.error || { code: res?.status, message: `HTTP ${res?.status}` }, path);
    if (err.temporary && attempt < retries) { await sleep(1500 * (attempt + 1) ** 2); continue; }
    throw err;
  }
}

export const mget = (path, params, opts) => call('GET', path, params, opts);
export const mpost = (path, params, opts) => call('POST', path, params, opts);
export const mdelete = (path, params, opts) => call('DELETE', path, params, opts);

// Lê todas as páginas de uma lista (paging.cursors.after), até `max` itens
export async function mgetAll(path, params, opts, max = 2000) {
  const out = [];
  let after;
  for (let i = 0; i < 50 && out.length < max; i++) {
    const r = await mget(path, { limit: 100, ...params, ...(after ? { after } : {}) }, opts);
    out.push(...(r.data || []));
    after = r.paging?.cursors?.after;
    if (!after || !r.paging?.next || !(r.data || []).length) break;
  }
  return out;
}
