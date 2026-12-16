// Vídeos: biblioteca (CDN ou link público) e envio a cada conta por URL.
// O vídeo pertence à conta onde subiu: para usar em outra conta, sobe de novo nela. O mapa evita subir duas vezes.
import { config } from '../config.js';
import { q, one, all } from '../db.js';
import { get, post } from '../tiktok/client.js';
import { tokenForAccount } from './connections.js';
import { sleep } from '../util.js';
import { ws } from '../tenant.js';

// Sem offset: importa tudo de uma vez (MCP). Com { offset, limit }: importa só essa fatia da lista do CDN e devolve
// { total, done, added, next } para o painel mostrar o progresso ao vivo (uma chamada curta por fatia).
export async function importFromCdn({ offset, limit } = {}) {
  if (!config.cdn.password) throw new Error('CDN_PASSWORD não configurado');
  const res = await fetch(`${config.cdn.url}/api/list`, { headers: { 'x-upload-password': config.cdn.password } });
  if (!res.ok) throw new Error(`CDN respondeu ${res.status}`);
  const data = await res.json();
  const blobs = data.blobs || data || [];
  if (offset !== undefined) {
    const from = Math.max(0, Number(offset) || 0), n = Math.min(200, Math.max(1, Number(limit) || 40));
    let added = 0;
    for (const b of blobs.slice(from, from + n)) {
      const r = await q('INSERT INTO videos(url, name, size, workspace_id) VALUES ($1,$2,$3,$4) ON CONFLICT (workspace_id, url) DO NOTHING',
        [b.url, (b.pathname || b.url).split('/').pop(), b.size || null, ws()]);
      added += r.rowCount;
    }
    const done = Math.min(blobs.length, from + n);
    return { total: blobs.length, done, added, next: done < blobs.length ? done : null };
  }
  let added = 0;
  for (const b of blobs) {
    const r = await q('INSERT INTO videos(url, name, size, workspace_id) VALUES ($1,$2,$3,$4) ON CONFLICT (workspace_id, url) DO NOTHING',
      [b.url, (b.pathname || b.url).split('/').pop(), b.size || null, ws()]);
    added += r.rowCount;
  }
  return { added, total: (data.blobs || data || []).length };
}

// meta (opcional, quando já se sabe no envio): poster_url (capa), duration (s), width, height
const pos = (x) => (Number.isFinite(Number(x)) && Number(x) > 0 ? Number(x) : null);
export async function addVideoUrl(url, name, meta = {}) {
  if (!/^https:\/\//.test(url)) throw new Error('o link precisa ser https e público');
  const poster = /^https:\/\//.test(String(meta.poster_url || '')) ? String(meta.poster_url) : null;
  const dur = pos(meta.duration), w = pos(meta.width), h = pos(meta.height);
  return one(`INSERT INTO videos(url, name, workspace_id, poster_url, duration, width, height) VALUES ($1,$2,$3,$4,$5,$6,$7)
    ON CONFLICT (workspace_id, url) DO UPDATE SET name = EXCLUDED.name, poster_url = COALESCE(EXCLUDED.poster_url, videos.poster_url),
      duration = COALESCE(EXCLUDED.duration, videos.duration), width = COALESCE(EXCLUDED.width, videos.width), height = COALESCE(EXCLUDED.height, videos.height) RETURNING *`,
  [url, name || decodeURIComponent(url.split('/').pop().split('?')[0]), ws(), poster, dur && Math.round(dur * 100) / 100, w && Math.round(w), h && Math.round(h)]);
}

// Duração e tamanho medidos no navegador (vídeos antigos, sem esses dados): só preenche o que está vazio
export async function fillVideoMeta(items) {
  let n = 0;
  for (const it of (Array.isArray(items) ? items : []).slice(0, 500)) {
    const dur = pos(it?.duration), w = pos(it?.width), h = pos(it?.height);
    if (!dur && !w) continue;
    const r = await q(`UPDATE videos SET duration = COALESCE(duration, $3), width = COALESCE(width, $4), height = COALESCE(height, $5)
      WHERE workspace_id=$1 AND id=$2 AND (duration IS NULL OR width IS NULL)`, [ws(), Number(it.id) || 0, dur && Math.min(99999, Math.round(dur * 100) / 100), w && Math.round(w), h && Math.round(h)]);
    n += r.rowCount;
  }
  return { updated: n };
}

const inflight = new Map();
// Garante o vídeo (e a capa) na conta. Devolve { tiktok_video_id, cover_image_id }.
export function ensureVideo(videoId, advertiserId) {
  const k = `${videoId}:${advertiserId}`;
  if (!inflight.has(k)) inflight.set(k, uploadOnce(videoId, advertiserId).finally(() => inflight.delete(k)));
  return inflight.get(k);
}

async function uploadOnce(videoId, advertiserId) {
  const done = await one(`SELECT * FROM video_uploads WHERE video_id=$1 AND advertiser_id=$2 AND status='done'`, [videoId, advertiserId]);
  if (done) return done;
  const v = await one('SELECT * FROM videos WHERE workspace_id=$1 AND id = $2', [ws(), videoId]);
  if (!v) throw new Error(`vídeo ${videoId} não existe`);
  const token = await tokenForAccount(advertiserId);
  await q(`INSERT INTO video_uploads(video_id, advertiser_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [videoId, advertiserId]);
  try {
    const up = await post('file/video/ad/upload/', {
      advertiser_id: advertiserId, upload_type: 'UPLOAD_BY_URL', video_url: v.url,
      file_name: `${v.name.replace(/\.[a-z0-9]+$/i, '')}_${Date.now().toString(36)}`,
    }, { token });
    const item = Array.isArray(up) ? up[0] : (up.list?.[0] || up);
    const tiktokVideoId = item.video_id;
    if (!tiktokVideoId) throw new Error('o TikTok não devolveu o video_id');
    // Capa: a sugerida pelo TikTok, enviada como imagem
    let cover = item.video_cover_url;
    for (let i = 0; !cover && i < 6; i++) {
      const info = await get('file/video/ad/info/', { advertiser_id: advertiserId, video_ids: [tiktokVideoId] }, { token });
      cover = (info.list || [])[0]?.video_cover_url;
      if (!cover) await sleep(2500);
    }
    let coverId = null;
    if (cover) {
      const img = await post('file/image/ad/upload/', { advertiser_id: advertiserId, upload_type: 'UPLOAD_BY_URL', image_url: cover }, { token });
      coverId = img.image_id || img.id || null;
    }
    return one(`UPDATE video_uploads SET tiktok_video_id=$3, cover_image_id=$4, status='done', error=NULL, updated_at=now()
                WHERE video_id=$1 AND advertiser_id=$2 RETURNING *`, [videoId, advertiserId, tiktokVideoId, coverId]);
  } catch (e) {
    await q(`UPDATE video_uploads SET status='error', error=$3, updated_at=now() WHERE video_id=$1 AND advertiser_id=$2`, [videoId, advertiserId, e.message]);
    throw e;
  }
}

export async function listVideos() {
  return all(`SELECT v.*, COALESCE(json_agg(json_build_object('advertiser_id', u.advertiser_id, 'status', u.status, 'error', u.error, 'updated_at', u.updated_at))
                FILTER (WHERE u.advertiser_id IS NOT NULL), '[]') AS uploads
              FROM videos v LEFT JOIN video_uploads u ON u.video_id = v.id WHERE v.workspace_id=$1 GROUP BY v.id ORDER BY v.id DESC`, [ws()]);
}
