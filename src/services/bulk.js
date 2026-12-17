// Subida em massa: modelo × contas × vídeos → fila no banco → campanha → conjunto → anúncio, tudo pausado.
// Regras do guia: nomes únicos; antes de repetir uma criação, procura pelo nome; erro parcial retoma de onde parou;
// só marca criado depois do code 0.
import { q, one, all, logEvent } from '../db.js';
import { get, post, TikTokError } from '../tiktok/client.js';
import { campaignBody, adgroupBody, adBody, paths, KINDS, ID_FIELD, adIdOf, isGenerated } from '../tiktok/payloads.js';
import { tokenForAccount, isActive } from './connections.js';
import { ensureVideo } from './creatives.js';
import { fillName, dayIn, chunk } from '../util.js';
import { ws } from '../tenant.js';
import { resolveAudiences, audienceWarnings } from './targeting.js';

const ownBatch = async (id) => {
  const b = await one('SELECT * FROM batches WHERE workspace_id=$1 AND id=$2', [ws(), id]);
  if (!b) throw Object.assign(new Error('lote não encontrado'), { status: 404 });
  return b;
};

const slug = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '').slice(0, 24);
const pad = (n) => String(n).padStart(2, '0');
// Vídeos de um anúncio do plano (lotes antigos guardavam um só em video_id)
export const adVideos = (a) => (a.video_ids?.length ? a.video_ids : a.video_id != null ? [a.video_id] : []);

// Causa do erro de um item do lote, em código estável, a partir da mensagem gravada (inclusive de lotes antigos).
export function errorKind(msg) {
  const m = String(msg || '');
  if (/sem pixel|pixel/i.test(m)) return 'pixel';
  if (/40100|40016|rate|too many|limit of request|qps/i.test(m)) return 'rate';
  if (/v[ií]deo|video|upload|download|baix/i.test(m)) return 'video';
  if (/identit|identidade/i.test(m)) return 'identity';
  if (/token|access_token|autoriz|40001|40002|40105|permission|permiss/i.test(m)) return 'token';
  if (/saldo|balance|insufficient/i.test(m)) return 'balance';
  if (/conta n[aã]o (est[aá] ativa|encontrada)|STATUS_LIMIT|advertiser/i.test(m)) return 'account';
  if (/text|texto|ad_text/i.test(m)) return 'text';
  if (/landing|url|link/i.test(m)) return 'link';
  return 'other';
}

/**
 * Monta o lote. input: { name, template_id, advertiser_ids[], video_ids[], campaigns_per_account,
 *   adgroups_per_campaign, ads_per_adgroup, distribution: 'rotate'|'all', product, preview }
 */
export async function planBatch(input) {
  const tpl = await one('SELECT * FROM templates WHERE workspace_id=$2 AND id = $1', [input.template_id, ws()]);
  if (!tpl) throw new Error('modelo não encontrado');
  const accounts = await all('SELECT * FROM accounts WHERE workspace_id=$2 AND advertiser_id = ANY($1)', [input.advertiser_ids || [], ws()]);
  if (!accounts.length) throw new Error('escolha ao menos uma conta');
  const videos = input.video_ids?.length ? await all('SELECT id, name FROM videos WHERE workspace_id=$2 AND id = ANY($1) ORDER BY id', [input.video_ids, ws()]) : [];
  // a ordem em que o usuário marcou os vídeos é a ordem do rodízio
  const vOrder = (input.video_ids || []).map(Number);
  videos.sort((a, b) => vOrder.indexOf(Number(a.id)) - vOrder.indexOf(Number(b.id)));
  const generated = isGenerated(tpl.kind);
  if (!videos.length && !generated) throw new Error('escolha ao menos um vídeo');
  if (generated && videos.length) videos.length = 0; // anúncio de catálogo não usa vídeo: o TikTok monta com os produtos
  const cfg = tpl.config;
  const perAccount = Math.max(1, Math.min(500, Number(input.campaigns_per_account) || 1));
  const groups = Math.max(1, Math.min(50, Number(input.adgroups_per_campaign) || 1));
  const adsPer = Math.max(1, Math.min(20, Number(input.ads_per_adgroup) || 1));
  const distribution = input.distribution === 'all' ? 'all' : 'rotate';
  const manual = KINDS[tpl.kind]?.manual !== false;
  const order = accounts.sort((a, b) => input.advertiser_ids.indexOf(a.advertiser_id) - input.advertiser_ids.indexOf(b.advertiser_id));
  const warnings = [];
  const items = [];
  let n = 0, rot = 0;
  const batchNo = input.batchNo ?? 'X';
  for (const acc of order) {
    if (!acc.connection_id) warnings.push(`${acc.name}: conta manual (sem conexão com o TikTok): serve só para a planilha`);
    else if (!isActive(acc.status)) warnings.push(`${acc.name}: conta não está ativa (${acc.status || 'status desconhecido'})`);
    const day = dayIn(acc.timezone);
    const dateLabel = day.slice(8, 10) + day.slice(5, 7);
    for (let c = 1; c <= perAccount; c++) {
      n++;
      const vars = { produto: slug(input.product || cfg.product || 'produto'), data: dateLabel, conta: slug(acc.name), conta_id: acc.advertiser_id, n: pad(n), c: pad(c), lote: batchNo };
      const campaignName = fillName(cfg.naming?.campaign || '{produto}_{data}_L{lote}_{conta}_{n}', vars);
      const adgroups = [];
      for (let g = 1; g <= groups; g++) {
        const gName = fillName(cfg.naming?.adgroup || '{campanha}_cj{g}', { ...vars, campanha: campaignName, g: pad(g) });
        const vids = generated ? [] : distribution === 'all' ? videos : Array.from({ length: adsPer }, () => videos[rot++ % videos.length]);
        const adName = (a, v) => fillName(cfg.naming?.ad || '{conjunto}_ad{a}', { ...vars, campanha: campaignName, conjunto: gName, a: pad(a + 1), video: slug(v?.name || 'mix') });
        // Manual: 1 vídeo por anúncio. Automático: 1 anúncio Smart+ com todos os vídeos do conjunto (até 50).
        // Anúncio de catálogo: 1 anúncio por conjunto, sem vídeo (o criativo vem do catálogo)
        const ads = generated ? [{ name: adName(0, { name: 'catalogo' }), video_ids: [] }]
          : manual
          ? vids.map((v, a) => ({ name: adName(a, v), video_ids: [v.id] }))
          : [{ name: adName(0, vids.length === 1 ? vids[0] : null), video_ids: [...new Set(vids.map((v) => v.id))].slice(0, 50) }];
        adgroups.push({ name: gName, ads });
      }
      items.push({ advertiser_id: acc.advertiser_id, account: acc.name, currency: acc.currency, seq: n, campaign_name: campaignName, plan: { adgroups } });
    }
  }
  const budget = Number(cfg.budget?.amount) || 0;
  const cbo = manual ? cfg.budget?.level === 'campaign' : cfg.budget?.level !== 'adgroup';
  const perCampaign = cbo ? budget : budget * groups;
  const byCurrency = {};
  for (const it of items) byCurrency[it.currency || '?'] = (byCurrency[it.currency || '?'] || 0) + perCampaign;
  const names = items.map((i) => [i.advertiser_id, i.campaign_name]);
  const clash = names.length ? await all(`SELECT campaign_name FROM batch_items WHERE batch_id IN (SELECT id FROM batches WHERE workspace_id=$3) AND (advertiser_id, campaign_name) IN (SELECT * FROM unnest($1::text[], $2::text[]))`,
    [names.map((x) => x[0]), names.map((x) => x[1]), ws()]) : [];
  if (!manual && videos.length > 50 && distribution === 'all') warnings.push('Smart+ automático aceita até 50 vídeos por anúncio: só os 50 primeiros entram em cada conjunto.');
  warnings.push(...await audienceWarnings(cfg, order));
  if (generated && cfg.catalog?.catalog_id) {
    const el = await one(`SELECT count(*)::int AS total, count(*) FILTER (WHERE review_info->>'eligible' = 'true')::int AS ok
      FROM catalog_products WHERE catalog_id=$1`, [String(cfg.catalog.catalog_id)]).catch(() => null);
    if (el && el.total && !el.ok) warnings.push('Nenhum produto do catálogo está liberado pelo TikTok para montar anúncio de catálogo ainda. O lote cria campanha e conjunto e espera: o anúncio sai sozinho quando o TikTok liberar.');
  }
  if (clash.length) warnings.push(`${clash.length} nome(s) já usados em outro lote (ex.: ${clash[0].campaign_name}). Mude o padrão de nome ou o produto.`);
  const totalAds = items.reduce((s, i) => s + i.plan.adgroups.reduce((t, g) => t + g.ads.length, 0), 0);
  const uploads = order.length * videos.length;
  return {
    template: { id: tpl.id, name: tpl.name, kind: tpl.kind }, items, warnings, blocked: clash.length > 0,
    totals: { campaigns: items.length, adgroups: items.length * groups, ads: totalAds, accounts: order.length, videos: videos.length,
      dailyBudget: byCurrency, apiCalls: uploads * 3 + items.length * (1 + groups * 2) + totalAds },
  };
}

export async function createBatch(input) {
  const tpl = await one('SELECT * FROM templates WHERE workspace_id=$2 AND id = $1', [input.template_id, ws()]);
  if (!tpl) throw new Error('modelo não encontrado');
  const manual = await all('SELECT name FROM accounts WHERE workspace_id=$2 AND advertiser_id = ANY($1) AND connection_id IS NULL', [input.advertiser_ids || [], ws()]);
  if (manual.length) throw Object.assign(new Error(`conta(s) sem conexão com o TikTok: ${manual.map((a) => a.name).join(', ')}. Conecte pelo TikTok ou use a planilha de campanhas.`), { status: 400 });
  const batch = await one(`INSERT INTO batches(name, template_id, kind, config, workspace_id) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [input.name || `Lote ${new Date().toLocaleString('pt-BR')}`, tpl.id, tpl.kind, JSON.stringify({ ...tpl.config, input }), ws()]);
  const plan = await planBatch({ ...input, batchNo: batch.id });
  if (plan.blocked) { await q('DELETE FROM batches WHERE id = $1', [batch.id]); throw new Error(plan.warnings.at(-1)); }
  for (const it of plan.items) {
    await q(`INSERT INTO batch_items(batch_id, advertiser_id, seq, campaign_name, plan) VALUES ($1,$2,$3,$4,$5)`,
      [batch.id, it.advertiser_id, it.seq, it.campaign_name, JSON.stringify(it.plan)]);
  }
  await logEvent('info', 'lotes', `lote #${batch.id} criado: ${plan.items.length} campanhas em ${plan.totals.accounts} contas`, 'lote.criado', { batch_id: batch.id, campaigns: plan.items.length, accounts: plan.totals.accounts });
  return { batch, totals: plan.totals, warnings: plan.warnings };
}

// Pega um item da fila com "aluguel" de 3 min (sem segurar trava durante as chamadas ao TikTok)
export async function claimItem() {
  return one(`UPDATE batch_items SET state='working', lease_until = now() + interval '3 minutes', attempts = attempts + 1, updated_at = now()
    WHERE id = (
      SELECT i.id FROM batch_items i JOIN batches b ON b.id = i.batch_id
      WHERE b.status = 'running' AND (i.state = 'pending' OR (i.state = 'working' AND i.lease_until < now()))
        AND (i.next_try_at IS NULL OR i.next_try_at <= now())
        AND EXISTS (SELECT 1 FROM workspaces w WHERE w.id = b.workspace_id AND w.status <> 'blocked'
          AND (w.plan = 'interno' OR w.paid_until > now() OR (w.plan = 'trial' AND w.trial_ends_at > now())))
      ORDER BY i.batch_id, i.seq LIMIT 1 FOR UPDATE OF i SKIP LOCKED)
    RETURNING *, (SELECT workspace_id FROM batches WHERE id = batch_items.batch_id) AS workspace_id`);
}

const accountCache = new Map(); // pixel e identidade por conta (no processo)

async function accountSetup(advertiserId, cfg, token) {
  const key = `${advertiserId}:${cfg.pixel?.mode}:${cfg.pixel?.name}:${cfg.identity?.mode}:${cfg.identity?.display_name}`;
  if (accountCache.has(key)) return accountCache.get(key);
  // Pixel
  let pixelId = cfg.pixel?.by_account?.[advertiserId] || null;
  let pixelCode = null;
  const px = await get('pixel/list/', { advertiser_id: advertiserId, page_size: 20 }, { token });
  const pxList = px.pixels || px.list || [];
  if (!pixelId) {
    const found = cfg.pixel?.mode === 'name' ? pxList.find((p) => (p.pixel_name || '').toLowerCase() === String(cfg.pixel.name || '').toLowerCase()) : pxList[0];
    if (!found) throw new TikTokError(0.1, `conta ${advertiserId} sem pixel${cfg.pixel?.mode === 'name' ? ` com o nome "${cfg.pixel.name}"` : ''}`);
    pixelId = String(found.pixel_id);
  }
  pixelCode = pxList.find((p) => String(p.pixel_id) === String(pixelId))?.pixel_code || null;
  // Identidade (nome e foto do anúncio)
  let identity = null;
  const ids = await get('identity/get/', { advertiser_id: advertiserId, identity_type: 'CUSTOMIZED_USER' }, { token });
  const list = ids.identity_list || ids.list || [];
  const wanted = cfg.identity?.display_name;
  identity = (wanted && list.find((i) => i.display_name === wanted)) || (cfg.identity?.mode !== 'create' && list[0]) || null;
  if (!identity) {
    const created = await post('identity/create/', { advertiser_id: advertiserId, display_name: wanted || 'Loja', ...(cfg.identity?.image_uri ? { image_uri: cfg.identity.image_uri } : {}) }, { token });
    identity = { identity_id: created.identity_id, identity_type: 'CUSTOMIZED_USER' };
  }
  const out = { pixelId, pixelCode, identityId: String(identity.identity_id), identityType: identity.identity_type || 'CUSTOMIZED_USER' };
  accountCache.set(key, out);
  return out;
}

// Anúncio de catálogo: o TikTok só monta os criativos com o pixel ligado ao catálogo (fonte de eventos).
// Confere a ligação e, se faltar, liga o pixel da conta ao catálogo na BC.
async function bindCatalogPixel(advertiserId, cfg, setup, token) {
  const catalog_id = cfg.catalog?.catalog_id, bc_id = cfg.catalog?.bc_id;
  if (!catalog_id || !bc_id || !setup.pixelCode) return null;
  try {
    const cur = await get('catalog/eventsource_bind/get/', { catalog_id, bc_id }, { token });
    if ((cur.event_sources || []).some((e) => String(e.pixel_code) === String(setup.pixelCode))) return 'já ligado';
    await post('catalog/eventsource/bind/', { advertiser_id: advertiserId, bc_id, catalog_id, pixel_code: setup.pixelCode }, { token });
    await logEvent('info', 'catalogo', `pixel ${setup.pixelCode} ligado ao catálogo ${catalog_id}`, 'catalogo.pixel_ligado', { catalog_id, pixel_code: setup.pixelCode, advertiser_id: advertiserId });
    return 'ligado';
  } catch (e) {
    console.log('[catalogo-pixel]', catalog_id, e.message);
    return `erro: ${e.message}`;
  }
}

// Anúncio de catálogo: se o TikTok disser que não achou produtos com "todos os produtos" (ALL),
// tenta com o conjunto de produtos do catálogo e depois com os produtos um a um (CUSTOMIZED_PRODUCTS).
const NO_PRODUCTS = /couldn't find any products to generate creatives/i;
async function postCatalogAd(path, body, cfg, token) {
  const variants = [null];
  const catalog_id = cfg.catalog?.catalog_id, bc_id = cfg.catalog?.bc_id;
  if (!cfg.catalog?.product_set_id && catalog_id && bc_id) {
    variants.push(async () => {
      const sets = await get('catalog/set/get/', { bc_id, catalog_id }, { token });
      const list = sets.list || sets.product_sets || [];
      const set = list.find((x) => /all|todos/i.test(x.product_set_name || '')) || list[0];
      return set?.product_set_id ? { product_specific_type: 'PRODUCT_SET', product_set_id: String(set.product_set_id) } : null;
    });
  }
  if (catalog_id) {
    variants.push(async () => {
      const rows = await all(`SELECT review_info->>'product_id' AS id FROM catalog_products WHERE catalog_id=$1 AND review_info->>'product_id' IS NOT NULL LIMIT 20`, [String(catalog_id)]);
      return rows.length ? { product_specific_type: 'CUSTOMIZED_PRODUCTS', product_ids: rows.map((x) => String(x.id)) } : null;
    });
  }
  let lastErr = null;
  for (const v of variants) {
    let b = body;
    if (v) {
      let over = null;
      try { over = await v(); } catch (e) { console.log('[catalogo-anuncio] variante:', e.message); }
      if (!over) continue;
      const cfgAd = { ...body.ad_configuration };
      delete cfgAd.product_set_id; delete cfgAd.product_ids;
      b = { ...body, ad_configuration: { ...cfgAd, ...over } };
    }
    try {
      const r = await post(path, b, { token, noRetryOnNetwork: true, retries: 2 });
      console.log('[catalogo-anuncio] criado com', b.ad_configuration?.product_specific_type);
      return r;
    } catch (e) {
      console.log('[catalogo-anuncio]', b.ad_configuration?.product_specific_type, 'erro:', e.message);
      lastErr = e;
      if (!NO_PRODUCTS.test(e.message || '')) throw e;
    }
  }
  throw lastErr;
}

// Carrossel de catálogo exige uma música (music_id). Usa a do modelo se houver;
// senão pega uma da biblioteca de músicas liberadas para carrossel da conta.
const musicCache = new Map();
async function carouselMusic(advertiserId, cfg, token) {
  const fixed = cfg.extra?.creative?.music_info?.music_id || cfg.music_id;
  if (fixed) return String(fixed);
  if (musicCache.has(advertiserId)) return musicCache.get(advertiserId);
  // Só músicas da cena de carrossel servem. A recomendação do TikTok pede fotos dos produtos;
  // sem elas, busca por palavra-chave.
  const imgs = cfg.catalog?.catalog_id ? (await all(
    `SELECT DISTINCT data->>'image_link' AS u FROM catalog_products WHERE catalog_id=$1 AND coalesce(data->>'image_link','') LIKE 'https://%' LIMIT 3`,
    [String(cfg.catalog.catalog_id)]).catch(() => [])).map((r) => r.u) : [];
  const scene = { music_scene: 'CAROUSEL_ADS', page_size: 20 };
  const tries = [
    ...(imgs.length ? [{ ...scene, search_type: 'SEARCH_BY_RECOMMEND', filtering: { image_urls: imgs } }] : []),
    ...['shopping', 'happy', 'pop'].map((keyword) => ({ ...scene, search_type: 'SEARCH_BY_KEYWORD', filtering: { keyword } })),
  ];
  let lastErr = null;
  for (const extra of tries) {
    try {
      const data = await get('file/music/get/', { advertiser_id: advertiserId, ...extra }, { token });
      const list = data.musics || data.music_list || data.list || [];
      console.log('[musica]', JSON.stringify(extra), 'itens:', list.length, JSON.stringify(list.slice(0, 3)).slice(0, 900), 'chaves:', Object.keys(data || {}).join(','));
      const m = list.find((x) => x.music_id && !/CUSTOM/i.test(String(x.sources || x.source || '')));
      if (m) { const idv = String(m.music_id); musicCache.set(advertiserId, idv); return idv; }
    } catch (e) { lastErr = e; console.log('[musica]', JSON.stringify(extra), 'erro:', e.message); }
  }
  throw new TikTokError(0.4, `não achei música liberada para carrossel na conta ${advertiserId}${lastErr ? ` (${lastErr.message})` : ''}`);
}

async function findByName(path, params, nameField, name, token) {
  const data = await get(path, { ...params, page_size: 100 }, { token });
  return (data.list || []).find((x) => x[nameField] === name) || null;
}

async function save(item, patch) {
  Object.assign(item, patch);
  await q(`UPDATE batch_items SET plan=$2, campaign_id=$3, step=$4, updated_at=now(), lease_until = now() + interval '3 minutes' WHERE id=$1`,
    [item.id, JSON.stringify(item.plan), item.campaign_id, item.step]);
}

export async function processItem(item) {
  const batch = await ownBatch(item.batch_id);
  const cfg = batch.config;
  const kind = batch.kind;
  const P = paths();
  const adv = item.advertiser_id;
  try {
    const acc = await one('SELECT * FROM accounts WHERE workspace_id=$2 AND advertiser_id = $1', [adv, ws()]);
    if (!acc) throw new TikTokError(0.2, 'conta não encontrada nas conexões');
    if (!isActive(acc.status)) throw new TikTokError(0.3, `conta não está ativa (${acc.status})`);
    const token = await tokenForAccount(adv);
    await save(item, { step: 'preparando conta' });
    const setup = await accountSetup(adv, cfg, token);

    // Vídeos na conta
    await save(item, { step: 'enviando vídeos' });
    const vids = new Map();
    for (const g of item.plan.adgroups) for (const a of g.ads) for (const vId of adVideos(a)) if (!vids.has(vId)) vids.set(vId, await ensureVideo(vId, adv));

    // Campanha
    if (!item.campaign_id) {
      await save(item, { step: 'campanha' });
      const found = await findByName(P.campaignGet, { advertiser_id: adv, filtering: { campaign_name: item.campaign_name } }, 'campaign_name', item.campaign_name, token);
      if (found) item.campaign_id = String(found.campaign_id);
      else {
        // request_id fixo por lote+campanha: se a resposta se perder, repetir não cria outra
        const r = await post(P.campaign, campaignBody(kind, cfg, adv, item.campaign_name, `${item.batch_id}:${item.campaign_name}`), { token, retries: 2 });
        item.campaign_id = String(r.campaign_id);
      }
      await save(item, {});
    }

    // Públicos personalizados do modelo: o modelo guarda o nome; cada conta tem o seu ID
    let gcfg = cfg;
    const t = cfg.targeting || {};
    if (item.plan.adgroups.some((g) => !g.adgroup_id) && (t.audience_names?.length || t.excluded_audience_names?.length)) {
      const aud = await resolveAudiences(adv, t, token);
      if (aud.missing.length) throw new TikTokError(0.4, `público ${aud.missing.map((n) => `"${n}"`).join(', ')} não existe nesta conta`);
      if (aud.skipped.length) await logEvent('warn', 'lotes', `${item.campaign_name}: público ${aud.skipped.join(', ')} não existe na conta; segue sem essa exclusão`);
      gcfg = { ...cfg, targeting: { ...t, audience_ids: [...new Set([...(t.audience_ids || []), ...aud.audience_ids])], excluded_audience_ids: [...new Set([...(t.excluded_audience_ids || []), ...aud.excluded_audience_ids])] } };
    }

    // Conjuntos e anúncios
    for (const g of item.plan.adgroups) {
      if (!g.adgroup_id) {
        await save(item, { step: `conjunto ${g.name}` });
        const found = await findByName(P.adgroupGet, { advertiser_id: adv, filtering: { campaign_ids: [item.campaign_id], adgroup_name: g.name } }, 'adgroup_name', g.name, token);
        if (found) g.adgroup_id = String(found.adgroup_id);
        else {
          const r = await post(P.adgroup, adgroupBody(kind, gcfg, { advertiserId: adv, campaignId: item.campaign_id, name: g.name, pixelId: setup.pixelId }), { token, retries: 2 });
          g.adgroup_id = String(r.adgroup_id);
        }
        await save(item, {});
      }
      const missing = g.ads.filter((a) => !a.ad_id);
      if (missing.length) {
        await save(item, { step: `anúncios de ${g.name}` });
        // Antes de criar, procura pelo nome (pode ter sido criado numa tentativa anterior)
        const existing = await get(P.adGet, { advertiser_id: adv, filtering: { adgroup_ids: [g.adgroup_id] }, page_size: 100 }, { token });
        for (const a of missing) {
          const f = (existing.list || []).find((x) => x.ad_name === a.name);
          if (f) a.ad_id = adIdOf(f);
        }
        if (KINDS[kind]?.catalog) await bindCatalogPixel(adv, cfg, setup, token);
        const musicId = isGenerated(kind) ? await carouselMusic(adv, cfg, token) : null;
        for (const [i, a] of g.ads.entries()) {
          if (a.ad_id) continue;
          const body = adBody(kind, cfg, {
            advertiserId: adv, adgroupId: g.adgroup_id, identityId: setup.identityId, identityType: setup.identityType, musicId,
            seq: item.seq + i, name: a.name,
            videos: adVideos(a).map((vId) => ({ tiktokVideoId: vids.get(vId).tiktok_video_id, coverImageId: vids.get(vId).cover_image_id })),
          });
          const r = isGenerated(kind) ? await postCatalogAd(P.ad, body, cfg, token) : await post(P.ad, body, { token, noRetryOnNetwork: true, retries: 2 });
          const id = adIdOf(r) || adIdOf(r.ad || {});
          if (!id) throw new TikTokError(-1, 'o TikTok não devolveu o ID do anúncio; vou conferir pelo nome');
          a.ad_id = id;
          await save(item, {});
        }
      }
    }
    await q(`UPDATE batch_items SET state='done', step='criado (pausado)', error=NULL, lease_until=NULL, updated_at=now() WHERE id=$1`, [item.id]);
    await finishBatchIfDone(item.batch_id);
  } catch (e) {
    // Anúncio de catálogo antes de o TikTok liberar os produtos: espera e tenta de novo a cada 30 min (até 2 dias)
    const waitCatalog = /couldn't find any products to generate creatives/i.test(e.message || '');
    if (waitCatalog) e.message = 'o TikTok ainda não liberou produtos deste catálogo para montar o anúncio de catálogo. Tento de novo sozinho a cada 30 min.';
    const temporary = waitCatalog || (e instanceof TikTokError ? e.temporary : true);
    const giveUp = !temporary || item.attempts >= (waitCatalog ? 96 : 6);
    await q(`UPDATE batch_items SET state=$2, error=$3, lease_until=NULL, next_try_at = now() + ($4 || ' seconds')::interval, plan=$5, campaign_id=$6, updated_at=now() WHERE id=$1`,
      [item.id, giveUp ? 'error' : 'pending', e.message, String(waitCatalog ? 1800 : Math.min(600, 15 * 2 ** item.attempts)), JSON.stringify(item.plan), item.campaign_id]);
    if (giveUp) { await logEvent('error', 'lotes', `lote #${item.batch_id} ${item.campaign_name}: ${e.message}`, 'lote.item_erro', { batch_id: item.batch_id, campaign: item.campaign_name, tiktok_code: e.code ?? null }); await finishBatchIfDone(item.batch_id); }
  }
}

async function finishBatchIfDone(batchId) {
  const r = await one(`SELECT count(*) FILTER (WHERE state IN ('pending','working'))::int AS open, count(*) FILTER (WHERE state='error')::int AS err FROM batch_items WHERE batch_id=$1`, [batchId]);
  if (r.open === 0) await q(`UPDATE batches SET status=$2 WHERE id=$1 AND status='running'`, [batchId, r.err ? 'error' : 'done']);
}

export async function retryErrors(batchId) {
  await ownBatch(batchId);
  await q(`UPDATE batch_items SET state='pending', attempts=0, next_try_at=NULL, error=NULL WHERE batch_id=$1 AND state='error'`, [batchId]);
  await q(`UPDATE batches SET status='running' WHERE id=$1`, [batchId]);
}
export async function cancelBatch(batchId) {
  await ownBatch(batchId);
  await q(`UPDATE batch_items SET state='canceled' WHERE batch_id=$1 AND state IN ('pending','error')`, [batchId]);
  await q(`UPDATE batches SET status='canceled' WHERE id=$1`, [batchId]);
}

// Ativa o lote: campanhas, depois conjuntos, depois anúncios. onlyApproved: só anúncios aprovados na revisão.
export async function activateBatch(batchId, { onlyApproved = false } = {}) {
  await ownBatch(batchId);
  const items = await all(`SELECT * FROM batch_items WHERE batch_id=$1 AND state='done'`, [batchId]);
  const byAcc = new Map();
  for (const it of items) {
    const acc = byAcc.get(it.advertiser_id) || { campaigns: [], adgroups: [], ads: [] };
    const approved = new Set((it.review?.ads || []).filter((r) => /APPROV|DELIVERY_OK|ENABLE|NOT_DELIVER/i.test(r.status || '') && !/REJECT|REVIEW/i.test(r.status || '')).map((r) => r.ad_id));
    let anyAd = false;
    for (const g of it.plan.adgroups) {
      let groupHas = false;
      for (const a of g.ads) if (a.ad_id && (!onlyApproved || approved.has(a.ad_id))) { acc.ads.push(a.ad_id); groupHas = true; }
      if (groupHas && g.adgroup_id) { acc.adgroups.push(g.adgroup_id); anyAd = true; }
    }
    if (anyAd && it.campaign_id) acc.campaigns.push(it.campaign_id);
    byAcc.set(it.advertiser_id, acc);
  }
  const result = { campaigns: 0, adgroups: 0, ads: 0, errors: [] };
  for (const [adv, ids] of byAcc) {
    const token = await tokenForAccount(adv);
    for (const [level, list] of [['campaign', ids.campaigns], ['adgroup', ids.adgroups], ['ad', ids.ads]]) {
      for (const part of chunk(list, 20)) {
        try {
          await post(`smart_plus/${level}/status/update/`, { advertiser_id: adv, [ID_FIELD[level]]: part, operation_status: 'ENABLE' }, { token });
          result[`${level}s`] += part.length;
        } catch (e) { result.errors.push(`${adv} ${level}: ${e.message}`); }
      }
    }
  }
  if (!result.errors.length) await q('UPDATE batches SET activated_at = now() WHERE id=$1', [batchId]);
  await logEvent(result.errors.length ? 'warn' : 'info', 'lotes', `lote #${batchId} ativado: ${result.campaigns} campanhas, ${result.ads} anúncios${result.errors.length ? `, ${result.errors.length} erro(s)` : ''}`, 'lote.ativado',
    { batch_id: batchId, campaigns: result.campaigns, ads: result.ads, errors: result.errors.length });
  return result;
}

// Status de revisão dos anúncios (aprovado, em análise, reprovado + motivo)
export async function syncReview(limit = 30) {
  const items = await all(`SELECT i.*, b.kind FROM batch_items i JOIN batches b ON b.id=i.batch_id
    WHERE b.workspace_id = $2 AND i.state='done' AND b.created_at > now() - interval '7 days'
      AND (i.review IS NULL OR (i.review->>'pending')::int > 0) ORDER BY i.updated_at LIMIT $1`, [limit, ws()]);
  for (const it of items) {
    try {
      const token = await tokenForAccount(it.advertiser_id);
      const adIds = it.plan.adgroups.flatMap((g) => g.ads.map((a) => a.ad_id)).filter(Boolean);
      const P = paths();
      const data = await get(P.adGet, { advertiser_id: it.advertiser_id, filtering: { smart_plus_ad_ids: adIds }, page_size: 100 }, { token });
      const ads = (data.list || []).map((a) => ({ ad_id: adIdOf(a), status: a.secondary_status || a.operation_status, reason: a.reject_reason || null }));
      const rejected = ads.filter((a) => /REJECT/i.test(a.status || ''));
      if (rejected.length) {
        const info = await get(P.reviewInfo, { advertiser_id: it.advertiser_id, smart_plus_ad_ids: rejected.map((a) => a.ad_id) }, { token }).catch(() => null); // CONFERIR formato da resposta
        const map = info?.ad_review_map || info?.smart_plus_ad_review_map || Object.fromEntries((info?.list || []).map((x) => [adIdOf(x), x]));
        for (const r of Object.entries(map || {})) {
          const a = ads.find((x) => x.ad_id === r[0]);
          if (a) a.reason = (r[1].reject_info || []).map((x) => x.reason || x.suggestion).filter(Boolean).join('; ') || a.reason;
        }
      }
      const pending = ads.filter((a) => /REVIEW|AUDIT/i.test(a.status || '')).length;
      await q('UPDATE batch_items SET review=$2 WHERE id=$1', [it.id, JSON.stringify({ ads, pending, at: new Date() })]);
    } catch (e) { await logEvent('warn', 'revisao', `${it.campaign_name}: ${e.message}`, 'lote.revisao_erro', { batch_id: it.batch_id, campaign: it.campaign_name }); }
  }
}

// Refaz um item só (botão na linha do lote): volta para a fila sem mexer nos outros erros.
export async function retryItem(batchId, itemId) {
  await ownBatch(batchId);
  const it = await one(`UPDATE batch_items SET state='pending', attempts=0, next_try_at=NULL, error=NULL, updated_at=now()
    WHERE batch_id=$1 AND id=$2 AND state='error' RETURNING id, campaign_name`, [batchId, itemId]);
  if (!it) throw Object.assign(new Error('só uma campanha com erro pode ser refeita'), { status: 400 });
  await q(`UPDATE batches SET status='running' WHERE id=$1 AND status <> 'canceled'`, [batchId]);
  await logEvent('info', 'lotes', `lote #${batchId}: ${it.campaign_name} de volta na fila`);
  return { ok: true, id: it.id };
}

/**
 * Refaz o envio de um vídeo numa conta: apaga o registro da tentativa anterior, envia de novo agora e,
 * se der certo, devolve para a fila as campanhas com erro dessa conta que usam esse vídeo.
 */
export async function retryVideo(videoId, advertiserId) {
  const v = await one('SELECT id, name FROM videos WHERE workspace_id=$1 AND id=$2', [ws(), videoId]);
  if (!v) throw Object.assign(new Error('vídeo não encontrado'), { status: 404 });
  const acc = await one('SELECT advertiser_id, name, status, connection_id FROM accounts WHERE workspace_id=$1 AND advertiser_id=$2', [ws(), String(advertiserId || '')]);
  if (!acc) throw Object.assign(new Error('conta não encontrada'), { status: 404 });
  if (!acc.connection_id) throw Object.assign(new Error('conta sem conexão com o TikTok'), { status: 400 });
  await q(`DELETE FROM video_uploads WHERE video_id=$1 AND advertiser_id=$2 AND status <> 'done'`, [v.id, acc.advertiser_id]);
  let error = null;
  try { await ensureVideo(v.id, acc.advertiser_id); } catch (e) { error = String(e.message || e); }
  let requeued = 0;
  if (!error) {
    const items = await all(`SELECT i.id, i.batch_id, i.plan FROM batch_items i JOIN batches b ON b.id = i.batch_id
      WHERE b.workspace_id=$1 AND i.advertiser_id=$2 AND i.state='error'`, [ws(), acc.advertiser_id]);
    const hit = items.filter((i) => (i.plan?.adgroups || []).some((g) => g.ads.some((a) => adVideos(a).map(Number).includes(Number(v.id)))));
    if (hit.length) {
      await q(`UPDATE batch_items SET state='pending', attempts=0, next_try_at=NULL, error=NULL, updated_at=now() WHERE id = ANY($1)`, [hit.map((i) => i.id)]);
      await q(`UPDATE batches SET status='running' WHERE id = ANY($1) AND status <> 'canceled'`, [[...new Set(hit.map((i) => i.batch_id))]]);
      requeued = hit.length;
    }
  }
  await logEvent(error ? 'warn' : 'info', 'criativos', `vídeo ${v.name} na conta ${acc.name}: ${error ? `falhou de novo (${error})` : `enviado${requeued ? `, ${requeued} campanha(s) de volta na fila` : ''}`}`);
  return { ok: !error, error, requeued };
}

// Previsão de término pelo ritmo real: itens terminados (criados ou com erro) nos últimos 30 minutos.
export function etaOf(items, now = Date.now()) {
  const open = items.filter((i) => i.state === 'pending' || i.state === 'working').length;
  if (!open) return null;
  const fin = items.filter((i) => i.state === 'done' || i.state === 'error').map((i) => new Date(i.updated_at).getTime())
    .filter((t) => Number.isFinite(t) && t > now - 30 * 60e3).sort((a, b) => a - b).slice(-40);
  if (fin.length < 2) return { open, seconds: null, per_min: null, basis: fin.length };
  const span = Math.max(1, (fin.at(-1) - fin[0]) / 1000), gap = span / (fin.length - 1);
  const idle = Math.max(0, (now - fin.at(-1)) / 1000);
  // fila parada há mais que 3 intervalos: o ritmo conta esse tempo parado
  const rate = (fin.length - 1) / (idle > 3 * gap ? span + idle : span);
  return { open, seconds: Math.round(open / rate), per_min: Math.round(rate * 600) / 10, basis: fin.length };
}

/**
 * Antes de criar o lote: confere, conta por conta, se há pixel (como o modelo pede) e identidade utilizável.
 * Só lê (não cria nada). Devolve as contas que vão falhar e o motivo.
 */
export async function checkAccounts(input) {
  const tpl = await one('SELECT * FROM templates WHERE workspace_id=$2 AND id = $1', [input.template_id, ws()]);
  if (!tpl) throw Object.assign(new Error('modelo não encontrado'), { status: 404 });
  const cfg = tpl.config || {};
  const ids = (input.advertiser_ids || []).map(String).slice(0, 500);
  const accounts = await all('SELECT * FROM accounts WHERE workspace_id=$2 AND advertiser_id = ANY($1)', [ids, ws()]);
  accounts.sort((a, b) => ids.indexOf(a.advertiser_id) - ids.indexOf(b.advertiser_id));
  const check = async (acc) => {
    const r = { advertiser_id: acc.advertiser_id, name: acc.name, ok: true, pixel: null, identity: null, problems: [] };
    const fail = (kind, text) => { r.ok = false; r.problems.push({ kind, text }); };
    if (!acc.connection_id) { fail('account', 'conta sem conexão com o TikTok'); return r; }
    if (!isActive(acc.status)) { fail('account', `conta não está ativa (${acc.status || 'status desconhecido'})`); return r; }
    let token;
    try { token = await tokenForAccount(acc.advertiser_id); } catch (e) { fail('token', String(e.message || e)); return r; }
    const fixed = cfg.pixel?.by_account?.[acc.advertiser_id];
    if (fixed) r.pixel = { ok: true, id: String(fixed), name: null };
    else {
      try {
        const px = await get('pixel/list/', { advertiser_id: acc.advertiser_id, page_size: 20 }, { token, retries: 2 });
        const list = px.pixels || px.list || [];
        const found = cfg.pixel?.mode === 'name' ? list.find((p) => (p.pixel_name || '').toLowerCase() === String(cfg.pixel.name || '').toLowerCase()) : list[0];
        if (found) r.pixel = { ok: true, id: String(found.pixel_id), name: found.pixel_name || null };
        else { r.pixel = { ok: false }; fail('pixel', cfg.pixel?.mode === 'name' ? `sem pixel com o nome "${cfg.pixel.name}"` : 'sem pixel'); }
      } catch (e) { r.pixel = { ok: false }; fail(errorKind(e.message) === 'token' ? 'token' : 'pixel', `não deu para ler os pixels: ${String(e.message).replace(/^TikTok -?[\d.]+:\s*/, '')}`); }
    }
    try {
      const idr = await get('identity/get/', { advertiser_id: acc.advertiser_id, identity_type: 'CUSTOMIZED_USER' }, { token, retries: 2 });
      const list = idr.identity_list || idr.list || [];
      const wanted = cfg.identity?.display_name;
      const found = (wanted && list.find((i) => i.display_name === wanted)) || (cfg.identity?.mode !== 'create' && list[0]) || null;
      r.identity = found ? { ok: true, name: found.display_name || null, create: false } : { ok: true, name: wanted || 'Loja', create: true };
    } catch (e) { r.identity = { ok: false }; fail(errorKind(e.message) === 'token' ? 'token' : 'identity', `não deu para ler as identidades: ${String(e.message).replace(/^TikTok -?[\d.]+:\s*/, '')}`); }
    return r;
  };
  const out = [];
  for (const part of chunk(accounts, 4)) out.push(...(await Promise.all(part.map(check))));
  return { accounts: out, failing: out.filter((r) => !r.ok).length };
}
