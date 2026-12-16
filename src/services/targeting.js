// Opções de público do TikTok para o formulário do modelo (países, idiomas, interesses, comportamentos,
// sistema e públicos personalizados) e a troca de público por nome → ID em cada conta na hora de criar.
// As listas vêm da Marketing API v1.3 por uma conta conectada do espaço; ficam em memória por 12 h.
// Campos lidos de forma tolerante: se o TikTok mudar o nome de um campo, a opção some, não quebra a tela.
import { all, one } from '../db.js';
import { get, getAll, TikTokError } from '../tiktok/client.js';
import { tokenForAccount, isActive } from './connections.js';
import { ws } from '../tenant.js';

const TTL = 12 * 3600e3;
const cache = new Map(); // `${ws}:${chave}` → { at, data }
async function cached(key, fn, ttl = TTL) {
  const k = `${ws()}:${key}`, hit = cache.get(k);
  if (hit && Date.now() - hit.at < ttl) return hit.data;
  const data = await fn();
  if (!data?.partial) cache.set(k, { at: Date.now(), data });
  return data;
}

const dn = (type) => { try { return new Intl.DisplayNames(['pt-BR'], { type }); } catch { return null; } };
const REGION_PT = dn('region'), LANG_PT = dn('language');
const ptRegion = (code, fallback) => { try { return (code && REGION_PT?.of(code)) || fallback || code; } catch { return fallback || code; } };
const ptLang = (code, fallback) => { try { const n = code && LANG_PT?.of(code); return n && n !== code ? n.charAt(0).toUpperCase() + n.slice(1) : fallback || code; } catch { return fallback || code; } };

// Países mais usados (ID GeoNames), só para quando o espaço ainda não tem conta conectada ao TikTok.
const FALLBACK = [['BR', '3469034'], ['PT', '2264397'], ['US', '6252001'], ['MX', '3996063'], ['AR', '3865483'], ['CO', '3686110'], ['CL', '3895114'],
  ['PE', '3932488'], ['ES', '2510769'], ['UY', '3439705'], ['PY', '3437598'], ['EC', '3658394'], ['BO', '3923057'], ['CR', '3624060'], ['PA', '3703430'],
  ['GT', '3595528'], ['DO', '3508796'], ['CA', '6251999'], ['GB', '2635167'], ['FR', '3017382'], ['DE', '2921044'], ['IT', '3175395'], ['AO', '3351879'],
  ['MZ', '1036973'], ['JP', '1861060'], ['AU', '2077456']];

// Uma conta conectada (ativa de preferência) para ler as listas
async function anyAccount(preferred) {
  if (preferred) {
    const a = await one('SELECT advertiser_id FROM accounts WHERE workspace_id=$1 AND advertiser_id=$2 AND connection_id IS NOT NULL', [ws(), String(preferred)]);
    if (a) return a.advertiser_id;
  }
  const a = await one(`SELECT advertiser_id FROM accounts WHERE workspace_id=$1 AND connection_id IS NOT NULL AND enabled
    ORDER BY (status='STATUS_ENABLE') DESC, name LIMIT 1`, [ws()]);
  return a?.advertiser_id || null;
}

const sortPt = (list) => list.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

/** Países e regiões em que o TikTok entrega anúncios. { source: 'tiktok'|'fixo', list: [{ id, code, name }] } */
export async function regions(advertiserId) {
  const adv = await anyAccount(advertiserId);
  const fixed = () => ({ source: 'fixo', list: FALLBACK.map(([code, id]) => ({ id, code, name: ptRegion(code) })) });
  if (!adv) return fixed();
  try {
    return await cached('regions', async () => {
      const token = await tokenForAccount(adv);
      let list = [];
      try {
        const d = await get('search/region/', { advertiser_id: adv }, { token });
        list = (d.region_list || []).filter((r) => !r.region_level || /COUNTRY/i.test(r.region_level))
          .map((r) => ({ id: String(r.region_id ?? r.location_id ?? ''), code: r.country_code || r.region_code || '', name: r.region_name || r.name || '' }));
      } catch (e) { if (!(e instanceof TikTokError)) throw e; }
      if (!list.length) { // rota antiga: por objetivo e posicionamento
        const d = await get('tool/region/', { advertiser_id: adv, placements: ['PLACEMENT_TIKTOK'], objective_type: 'WEB_CONVERSIONS', promotion_target_type: 'EXTERNAL_WEBSITE', level_range: 'TO_COUNTRY' }, { token });
        list = (d.region_info || d.list || []).filter((r) => !r.level || /COUNTRY/i.test(r.level))
          .map((r) => ({ id: String(r.location_id ?? r.region_id ?? ''), code: r.region_code || r.country_code || '', name: r.name || r.region_name || '' }));
      }
      list = list.filter((r) => r.id).map((r) => ({ ...r, name: ptRegion(r.code, r.name) }));
      if (!list.length) throw new Error('lista vazia');
      return { source: 'tiktok', list: sortPt(list) };
    });
  } catch { return fixed(); }
}

// Árvore plana de categorias: { id, name, parent, level }
function flatTree(list, idKey, nameKey) {
  const out = list.map((c) => ({ id: String(c[idKey] ?? c.id ?? ''), name: String(c[nameKey] ?? c.name ?? '').trim(), level: Number(c.level) || 1, subs: (c.sub_category_ids || []).map(String), scene: c.action_scene || c.scene || undefined }))
    .filter((c) => c.id && c.name);
  const parent = new Map();
  for (const c of out) for (const s of c.subs) parent.set(s, c.id);
  return out.map(({ subs, ...c }) => ({ ...c, parent: parent.get(c.id) || null }));
}

/** Idiomas, interesses, comportamentos e versões de sistema. Sem conta conectada: listas vazias e source 'none'. */
export async function options(advertiserId) {
  const adv = await anyAccount(advertiserId);
  const empty = (source, error) => ({ source, ...(error ? { error } : {}), languages: [], interests: [], actions: [], os_versions: { ANDROID: [], IOS: [] } });
  if (!adv) return empty('none');
  return cached('options', async () => {
    const token = await tokenForAccount(adv);
    const safe = (p) => p.catch((e) => { if (e instanceof TikTokError) return {}; throw e; });
    const [lg, it, ac, an, io] = await Promise.all([
      safe(get('tool/language/', { advertiser_id: adv }, { token })),
      safe(get('tool/interest_category/', { advertiser_id: adv, version: 2, language: 'pt' }, { token })),
      safe(get('tool/action_category/', { advertiser_id: adv, language: 'pt' }, { token })),
      safe(get('tool/os_version/', { advertiser_id: adv, os_type: 'ANDROID' }, { token })),
      safe(get('tool/os_version/', { advertiser_id: adv, os_type: 'IOS' }, { token })),
    ]);
    const languages = sortPt((lg.languages || lg.list || []).map((l) => ({ code: String(l.code || l.language_code || ''), name: ptLang(l.code || l.language_code, l.name) })).filter((l) => l.code));
    const interests = flatTree(it.interest_categories || it.list || [], 'id', 'name');
    const actions = flatTree(ac.action_categories || ac.list || [], 'action_category_id', 'action_category_name');
    const ver = (d) => (d.os_versions || []).map((v) => ({ version: String(v.version ?? v.name ?? ''), name: String(v.name || v.version || '') })).filter((v) => v.version);
    const out = { source: 'tiktok', languages, interests, actions, os_versions: { ANDROID: ver(an), IOS: ver(io) } };
    // alguma lista falhou: devolve o que veio, sem guardar (tenta de novo na próxima abertura)
    if (!languages.length || !interests.length || !actions.length) out.partial = true;
    return out;
  }).catch((e) => empty('erro', e.message));
}

/* ---------------- Públicos personalizados e semelhantes (por conta) ---------------- */
const AUD_TTL = 10 * 60e3;
async function accountAudiences(adv, token) {
  return cached(`aud:${adv}`, async () => {
    const list = await getAll('dmp/custom_audience/list/', { advertiser_id: adv, page_size: 100 }, { token });
    return list.map((a) => ({
      audience_id: String(a.audience_id ?? a.custom_audience_id ?? ''), name: String(a.name || a.audience_name || '').trim(),
      type: a.audience_type || a.type || '', size: Number(a.cover_num ?? a.audience_size ?? 0) || null,
      lookalike: /lookalike|semelhante/i.test(`${a.audience_type || ''} ${a.audience_sub_type || ''}`),
      valid: a.is_valid !== false && a.is_expired !== true,
    })).filter((a) => a.audience_id && a.name);
  }, AUD_TTL);
}

/**
 * Públicos de todas as contas conectadas, agrupados pelo nome (o modelo guarda o nome; cada conta tem o seu ID).
 * { accounts: [{advertiser_id, name}], list: [{ name, type, lookalike, accounts: [advertiser_id], size }], errors }
 */
export async function audiences(advertiserIds) {
  const accs = await all(`SELECT advertiser_id, name, status FROM accounts WHERE workspace_id=$1 AND connection_id IS NOT NULL AND enabled
    ${advertiserIds?.length ? 'AND advertiser_id = ANY($2)' : ''} ORDER BY name`, advertiserIds?.length ? [ws(), advertiserIds.map(String)] : [ws()]);
  const byName = new Map(), errors = [];
  for (const a of accs) {
    if (!isActive(a.status)) continue;
    try {
      const token = await tokenForAccount(a.advertiser_id);
      for (const x of await accountAudiences(a.advertiser_id, token)) {
        const k = x.name.toLowerCase();
        const g = byName.get(k) || { name: x.name, type: x.type, lookalike: x.lookalike, accounts: [], size: 0 };
        if (!g.accounts.includes(a.advertiser_id)) g.accounts.push(a.advertiser_id);
        g.size += x.size || 0;
        byName.set(k, g);
      }
    } catch (e) { errors.push(`${a.name}: ${e.message}`); }
  }
  const active = accs.filter((a) => isActive(a.status));
  return { accounts: active.map((a) => ({ advertiser_id: a.advertiser_id, name: a.name })), list: sortPt([...byName.values()]), errors };
}

/**
 * Troca os nomes de público do modelo pelos IDs da conta. Público incluído que não existe na conta é erro
 * (o conjunto sairia com público maior que o pedido); exclusão que não existe é só ignorada.
 * Devolve { audience_ids, excluded_audience_ids, missing: [nome], skipped: [nome] }.
 */
export async function resolveAudiences(adv, t, token) {
  const inc = (t?.audience_names || []).filter(Boolean), exc = (t?.excluded_audience_names || []).filter(Boolean);
  if (!inc.length && !exc.length) return { audience_ids: [], excluded_audience_ids: [], missing: [], skipped: [] };
  const list = await accountAudiences(adv, token || await tokenForAccount(adv));
  const find = (n) => list.find((a) => a.name.toLowerCase() === String(n).trim().toLowerCase());
  const missing = inc.filter((n) => !find(n)), skipped = exc.filter((n) => !find(n));
  return {
    audience_ids: inc.map(find).filter(Boolean).map((a) => a.audience_id),
    excluded_audience_ids: exc.map(find).filter(Boolean).map((a) => a.audience_id),
    missing, skipped,
  };
}

/** Avisos da prévia do lote: contas sem algum público do modelo (por nome). Nunca falha a prévia. */
export async function audienceWarnings(cfg, accounts) {
  const t = cfg?.targeting || {};
  if (!(t.audience_names?.length || t.excluded_audience_names?.length)) return [];
  const out = [];
  for (const acc of accounts) {
    if (!acc.connection_id || !isActive(acc.status)) continue;
    try {
      const r = await resolveAudiences(acc.advertiser_id, t);
      if (r.missing.length) out.push(`${acc.name}: não tem o público ${r.missing.map((n) => `"${n}"`).join(', ')}: as campanhas desta conta vão dar erro. Crie o público com o mesmo nome no TikTok ou tire a conta do lote.`);
      if (r.skipped.length) out.push(`${acc.name}: não tem o público ${r.skipped.map((n) => `"${n}"`).join(', ')} para excluir: segue sem essa exclusão.`);
    } catch (e) { out.push(`${acc.name}: não deu para conferir os públicos (${e.message})`); }
  }
  return out;
}
