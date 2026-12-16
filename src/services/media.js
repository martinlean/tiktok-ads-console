// Mídia do cliente (fotos e vídeos dos produtos e criativos) guardada no armazenamento do console.
// Só entra arquivo pela plataforma: o envio exige login e um token curto, preso à pasta do cliente.
// O link final é público e impossível de adivinhar (sufixo aleatório) porque o TikTok precisa baixá-lo;
// ninguém lista a pasta nem envia arquivo sem estar logado.
import { generateClientTokenFromReadWriteToken } from '@vercel/blob/client';
import { head, del } from '@vercel/blob';
import { q, one, all, logEvent } from '../db.js';
import { ws } from '../tenant.js';
import { HttpError } from '../http.js';
import { checkLimit, usage, planOf, currentWorkspace } from './plans.js';

export const LIMITS = {
  image: { mb: 20, types: ['image/jpeg', 'image/png', 'image/webp'] },
  video: { mb: 500, types: ['video/mp4', 'video/quicktime', 'video/webm', 'video/x-m4v'] },
};
const token = () => process.env.BLOB_READ_WRITE_TOKEN;
const folder = (wsId = ws()) => `console/ws-${wsId}/`;

const slug = (s, def) => String(s || def).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '').slice(-80) || def;
function fileName(kind, name, type) {
  const base = slug(name, kind === 'image' ? 'foto.jpg' : 'video.mp4');
  if (kind === 'image') return /\.(jpe?g|png|webp)$/i.test(base) ? base : `${base.replace(/\.[^.]*$/, '')}.jpg`;
  return /\.(mp4|mov|webm|m4v)$/i.test(base) ? base : `${base}.mp4`;
}

// Token curto para o navegador enviar direto ao armazenamento (sem o limite de 4,5 MB da função)
export async function uploadToken({ kind, name, size, type, poster }) {
  if (!token()) throw new HttpError(503, 'envio de arquivos indisponível: armazenamento não configurado');
  const L = LIMITS[kind];
  if (!L) throw new HttpError(400, 'tipo de mídia inválido');
  size = Number(size) || 0;
  if (size <= 0) throw new HttpError(400, 'arquivo vazio');
  if (size > L.mb * 1024 * 1024) throw new HttpError(400, `${kind === 'image' ? 'foto' : 'vídeo'} grande demais (máximo ${L.mb} MB)`);
  if (type && !L.types.includes(String(type))) throw new HttpError(400, kind === 'image' ? 'envie a foto em JPG, PNG ou WEBP' : 'envie o vídeo em MP4 ou MOV');
  await checkLimit('storage', size);
  const pathname = `${folder()}${kind === 'image' ? (poster ? 'capas' : 'fotos') : 'videos'}/${fileName(kind, name, type)}`;
  const t = await generateClientTokenFromReadWriteToken({
    token: token(), pathname, addRandomSuffix: true,
    allowedContentTypes: L.types, maximumSizeInBytes: L.mb * 1024 * 1024, validUntil: Date.now() + 60 * 60 * 1000,
  });
  return { token: t, pathname, max_mb: L.mb };
}

// Confere no armazenamento e registra na biblioteca do cliente
async function verify(url) {
  if (!/^https:\/\/[a-z0-9-]+\.public\.blob\.vercel-storage\.com\//i.test(String(url || ''))) throw new HttpError(400, 'link de mídia inválido');
  const path = decodeURIComponent(new URL(url).pathname.slice(1));
  if (!path.startsWith(folder())) throw new HttpError(403, 'esse arquivo não é deste espaço');
  if (process.env.MEDIA_SKIP_HEAD === '1') return { pathname: path, size: null, contentType: null };
  try { const h = await head(url, { token: token() }); return { pathname: h.pathname, size: h.size, contentType: h.contentType }; }
  catch { throw new HttpError(400, 'arquivo não encontrado no armazenamento: envie de novo'); }
}

export async function registerMedia(b) {
  const kind = b.kind === 'video' ? 'video' : b.kind === 'image' ? 'image' : null;
  if (!kind) throw new HttpError(400, 'tipo de mídia inválido');
  const v = await verify(b.url);
  let poster = null;
  if (b.poster_url) poster = await verify(b.poster_url);
  const size = Math.round((v.size ?? Number(b.size) ?? 0) + (poster?.size ?? 0)) || 0;
  const n = (x) => (Number.isFinite(Number(x)) && Number(x) > 0 ? Number(x) : null);
  const row = await one(`INSERT INTO media(workspace_id, kind, url, pathname, name, content_type, size, width, height, duration, poster_url, poster_pathname)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
    ON CONFLICT (workspace_id, url) DO UPDATE SET name=EXCLUDED.name RETURNING *`,
  [ws(), kind, b.url, v.pathname, String(b.name || v.pathname.split('/').pop()).slice(0, 160), v.contentType || b.content_type || null, size || 0,
    n(b.width) && Math.round(n(b.width)), n(b.height) && Math.round(n(b.height)), n(b.duration), b.poster_url || null, poster?.pathname || null]);
  return row;
}

// Ordem e formato no servidor (biblioteca grande): sort = new | old | big | small | name; shape = vertical | square | horizontal
// (mesma regra do painel: até 6% de diferença entre largura e altura é quadrada). total = quantos passam no filtro.
const MEDIA_SORT = { new: 'm.id DESC', old: 'm.id ASC', big: 'm.size DESC, m.id DESC', small: 'm.size ASC, m.id DESC', name: 'lower(m.name) ASC, m.id DESC' };
const MEDIA_SHAPE = {
  square: 'm.width > 0 AND m.height > 0 AND abs(m.width - m.height)::numeric / GREATEST(m.width, m.height) < 0.06',
  vertical: 'm.width > 0 AND m.height > 0 AND abs(m.width - m.height)::numeric / GREATEST(m.width, m.height) >= 0.06 AND m.height > m.width',
  horizontal: 'm.width > 0 AND m.height > 0 AND abs(m.width - m.height)::numeric / GREATEST(m.width, m.height) >= 0.06 AND m.width > m.height',
};
export async function listMedia({ kind, q: term, sort = 'new', shape = '', limit = 200, offset = 0 } = {}) {
  const w = await currentWorkspace();
  const plan = await planOf(w);
  const used = Number((await usage()).storage_bytes) || 0;
  const where = ['m.workspace_id=$1'], args = [ws()];
  if (kind) { args.push(kind); where.push(`m.kind=$${args.length}`); }
  if (term) { args.push(`%${String(term).replace(/[%_\\]/g, (c) => `\\${c}`)}%`); where.push(`m.name ILIKE $${args.length}`); }
  if (MEDIA_SHAPE[shape]) where.push(MEDIA_SHAPE[shape]);
  const total = (await one(`SELECT count(*)::int AS n FROM media m WHERE ${where.join(' AND ')}`, args)).n;
  // used_in: em quantos produtos o link aparece (foto principal, outras fotos ou vídeo)
  const items = await all(`SELECT m.*, (SELECT count(*)::int FROM catalog_products p JOIN catalogs c ON c.catalog_id=p.catalog_id WHERE c.workspace_id=m.workspace_id
      AND (p.data->>'image_link'=m.url OR p.data->>'video_link'=m.url OR p.data->>'additional_image_link' LIKE '%'||m.url||'%')) AS used_in
    FROM media m WHERE ${where.join(' AND ')} ORDER BY ${MEDIA_SORT[sort] || MEDIA_SORT.new}
    LIMIT ${Math.min(500, Math.max(1, Number(limit) || 200))} OFFSET ${Math.max(0, Number(offset) || 0)}`, args);
  // por tipo, sem depender do filtro (contagem dos botões Tudo / Fotos / Vídeos e medidor dividido)
  const byKind = { image: { n: 0, bytes: 0 }, video: { n: 0, bytes: 0 } };
  for (const r of await all('SELECT kind, count(*)::int AS n, COALESCE(sum(size),0)::bigint AS bytes FROM media WHERE workspace_id=$1 GROUP BY kind', [ws()])) byKind[r.kind] = { n: r.n, bytes: Number(r.bytes) };
  return { items, total, used_bytes: used, quota_bytes: (plan.storage_gb || 0) * 1024 ** 3, by_kind: byKind };
}

export async function deleteMedia(id) {
  const m = await one('SELECT * FROM media WHERE id=$1 AND workspace_id=$2', [id, ws()]);
  if (!m) throw new HttpError(404, 'arquivo não encontrado');
  const inUse = await one(`SELECT count(*)::int AS n FROM catalog_products p JOIN catalogs c ON c.catalog_id=p.catalog_id
    WHERE c.workspace_id=$1 AND (p.data->>'image_link'=$2 OR p.data->>'video_link'=$2 OR p.data->>'additional_image_link' LIKE '%'||$2||'%')`, [ws(), m.url]);
  if (token() && process.env.MEDIA_SKIP_HEAD !== '1') await del([m.url, m.poster_url].filter(Boolean), { token: token() }).catch(() => {});
  await q('DELETE FROM media WHERE id=$1', [m.id]);
  await q('DELETE FROM videos WHERE workspace_id=$1 AND url=$2', [ws(), m.url]);
  await logEvent('info', 'midia', `arquivo apagado: ${m.name}${inUse.n ? ` (estava em ${inUse.n} produto(s))` : ''}`, 'midia.apagado', { name: m.name, products: inUse.n });
  return { ok: true, was_in_products: inUse.n };
}

