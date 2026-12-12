// Cliente da Marketing API do TikTok (v1.3).
// - Sucesso é code 0 (nunca confie só no HTTP 200).
// - Limite global de chamadas por segundo, contado no banco (vale para vários processos).
// - Código 40100 (limite de QPS) e 5xxxx são temporários: espera e tenta de novo.
import { config } from '../config.js';
import { q } from '../db.js';
import { sleep } from '../util.js';

export class TikTokError extends Error {
  constructor(code, message, requestId, path) {
    super(`TikTok ${code}: ${message}`);
    this.code = code; this.requestId = requestId; this.path = path;
    this.temporary = code === 40100 || code === 40016 || (code >= 50000 && code < 60000) || code === -1;
  }
}

// Reserva uma vaga na janela de 250 ms. Sem transação aberta durante a chamada ao TikTok.
async function takeSlot() {
  const perWindow = Math.max(1, Math.floor((config.tiktok.qps || 8) / 4));
  for (let i = 0; i < 400; i++) {
    const win = Math.floor(Date.now() / 250);
    const { rows } = await q(
      'INSERT INTO api_rate(win, n) VALUES ($1, 1) ON CONFLICT (win) DO UPDATE SET n = api_rate.n + 1 RETURNING n', [win]);
    if (rows[0].n <= perWindow) {
      if (Math.random() < 0.01) q('DELETE FROM api_rate WHERE win < $1', [win - 240]).catch(() => {});
      return;
    }
    await sleep(250 - (Date.now() % 250) + 5);
  }
  throw new TikTokError(-1, 'fila do limite de chamadas cheia', null, '');
}

function toQuery(params) {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params || {})) {
    if (v === undefined || v === null) continue;
    u.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  }
  return u.toString();
}

/**
 * Chama a API. method GET: parâmetros na query (arrays/objetos em JSON). POST: corpo JSON.
 * opts.token: Access-Token; opts.retries: tentativas para erros temporários.
 */
export async function api(method, path, params = {}, opts = {}) {
  const retries = opts.retries ?? 3;
  const url = `${config.tiktok.apiBase}/${path.replace(/^\//, '')}`;
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    await takeSlot();
    let res, body;
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (opts.token) headers['Access-Token'] = opts.token;
      res = await fetch(method === 'GET' ? `${url}?${toQuery(params)}` : url, {
        method, headers, body: method === 'GET' ? undefined : JSON.stringify(params),
        signal: AbortSignal.timeout(opts.timeout || 60000),
      });
      body = await res.json().catch(() => null);
    } catch (e) {
      lastErr = new TikTokError(-1, `falha de rede: ${e.message}`, null, path);
      // Criação não é repetível às cegas: quem chama decide (procurar pelo nome antes)
      if (opts.noRetryOnNetwork) throw lastErr;
      await sleep(1000 * (attempt + 1));
      continue;
    }
    if (!body || typeof body.code !== 'number') {
      lastErr = new TikTokError(-1, `resposta inválida (HTTP ${res.status})`, null, path);
      if (opts.noRetryOnNetwork) throw lastErr;
      await sleep(1000 * (attempt + 1));
      continue;
    }
    if (body.code === 0) return body.data ?? {};
    lastErr = new TikTokError(body.code, body.message || 'erro', body.request_id, path);
    if (!lastErr.temporary) throw lastErr;
    await sleep(1000 + 1000 * attempt);
  }
  throw lastErr;
}

export const get = (path, params, opts) => api('GET', path, params, opts);
export const post = (path, params, opts) => api('POST', path, params, opts);

// Percorre todas as páginas de uma rota de listagem
export async function getAll(path, params, opts, listKey = 'list') {
  const out = [];
  for (let page = 1; page < 200; page++) {
    const data = await get(path, { ...params, page, page_size: params.page_size || 100 }, opts);
    const list = data[listKey] || [];
    out.push(...list);
    const info = data.page_info || {};
    if (!info.total_page || page >= info.total_page || !list.length) break;
  }
  return out;
}
