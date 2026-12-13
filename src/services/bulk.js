// Subida em massa: modelo × contas × vídeos → fila no banco → campanha → conjunto → anúncio, tudo pausado.
// Regras do guia: nomes únicos; antes de repetir uma criação, procura pelo nome; erro parcial retoma de onde parou;
// só marca criado depois do code 0.
import { q, one, all, logEvent } from '../db.js';
import { get, post, TikTokError } from '../tiktok/client.js';
import { campaignBody, adgroupBody, adBody, paths, KINDS } from '../tiktok/payloads.js';
import { tokenForAccount, isActive } from './connections.js';
import { ensureVideo } from './creatives.js';
import { fillName, dayIn, chunk } from '../util.js';

const slug = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '').slice(0, 24);
const pad = (n) => String(n).padStart(2, '0');

/**
 * Monta o lote. input: { name, template_id, advertiser_ids[], video_ids[], campaigns_per_account,
 *   adgroups_per_campaign, ads_per_adgroup, distribution: 'rotate'|'all', product, preview }
 */
export async function planBatch(input) {
  const tpl = await one('SELECT * FROM templates WHERE id = $1', [input.template_id]);
  if (!tpl) throw new Error('modelo não encontrado');
  const accounts = await all('SELECT * FROM accounts WHERE advertiser_id = ANY($1)', [input.advertiser_ids || []]);
  if (!accounts.length) throw new Error('escolha ao menos uma conta');
  const videos = input.video_ids?.length ? await all('SELECT id, name FROM videos WHERE id = ANY($1) ORDER BY id', [input.video_ids]) : [];
  if (!videos.length) throw new Error('escolha ao menos um vídeo');
  const cfg = tpl.config;
  const perAccount = Math.max(1, Math.min(500, Number(input.campaigns_per_account) || 1));
  const groups = Math.max(1, Math.min(50, Number(input.adgroups_per_campaign) || 1));
  const adsPer = Math.max(1, Math.min(20, Number(input.ads_per_adgroup) || 1));
  const distribution = input.distribution === 'all' ? 'all' : 'rotate';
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
        const vids = distribution === 'all' ? videos : Array.from({ length: adsPer }, () => videos[rot++ % videos.length]);
        adgroups.push({
          name: gName,
          ads: vids.map((v, a) => ({ name: fillName(cfg.naming?.ad || '{conjunto}_ad{a}', { ...vars, campanha: campaignName, conjunto: gName, a: pad(a + 1), video: slug(v.name) }), video_id: v.id })),
        });
      }
      items.push({ advertiser_id: acc.advertiser_id, account: acc.name, currency: acc.currency, seq: n, campaign_name: campaignName, plan: { adgroups } });
    }
  }
  const budget = Number(cfg.budget?.amount) || 0;
  const perCampaign = cfg.budget?.level === 'campaign' ? budget : budget * groups;
  const byCurrency = {};
  for (const it of items) byCurrency[it.currency || '?'] = (byCurrency[it.currency || '?'] || 0) + perCampaign;
  const names = items.map((i) => [i.advertiser_id, i.campaign_name]);
  const clash = names.length ? await all(`SELECT campaign_name FROM batch_items WHERE (advertiser_id, campaign_name) IN (SELECT * FROM unnest($1::text[], $2::text[]))`,
    [names.map((x) => x[0]), names.map((x) => x[1])]) : [];
  if (clash.length) warnings.push(`${clash.length} nome(s) já usados em outro lote (ex.: ${clash[0].campaign_name}). Mude o padrão de nome ou o produto.`);
  const totalAds = items.reduce((s, i) => s + i.plan.adgroups.reduce((t, g) => t + g.ads.length, 0), 0);
  const uploads = order.length * videos.length;
  return {
    template: { id: tpl.id, name: tpl.name, kind: tpl.kind }, items, warnings, blocked: clash.length > 0,
    totals: { campaigns: items.length, adgroups: items.length * groups, ads: totalAds, accounts: order.length, videos: videos.length,
      dailyBudget: byCurrency, apiCalls: uploads * 3 + items.length * (1 + groups * 2) },
  };
}

export async function createBatch(input) {
  const tpl = await one('SELECT * FROM templates WHERE id = $1', [input.template_id]);
  if (!tpl) throw new Error('modelo não encontrado');
  const manual = await all('SELECT name FROM accounts WHERE advertiser_id = ANY($1) AND connection_id IS NULL', [input.advertiser_ids || []]);
  if (manual.length) throw Object.assign(new Error(`conta(s) sem conexão com o TikTok: ${manual.map((a) => a.name).join(', ')}. Conecte pelo TikTok ou use a planilha de campanhas.`), { status: 400 });
  const batch = await one(`INSERT INTO batches(name, template_id, kind, config) VALUES ($1,$2,$3,$4) RETURNING *`,
    [input.name || `Lote ${new Date().toLocaleString('pt-BR')}`, tpl.id, tpl.kind, JSON.stringify({ ...tpl.config, input })]);
  const plan = await planBatch({ ...input, batchNo: batch.id });
  if (plan.blocked) { await q('DELETE FROM batches WHERE id = $1', [batch.id]); throw new Error(plan.warnings.at(-1)); }
  for (const it of plan.items) {
    await q(`INSERT INTO batch_items(batch_id, advertiser_id, seq, campaign_name, plan) VALUES ($1,$2,$3,$4,$5)`,
      [batch.id, it.advertiser_id, it.seq, it.campaign_name, JSON.stringify(it.plan)]);
  }
  await logEvent('info', 'lotes', `lote #${batch.id} criado: ${plan.items.length} campanhas em ${plan.totals.accounts} contas`);
  return { batch, totals: plan.totals, warnings: plan.warnings };
}

// Pega um item da fila com "aluguel" de 3 min (sem segurar trava durante as chamadas ao TikTok)
export async function claimItem() {
  return one(`UPDATE batch_items SET state='working', lease_until = now() + interval '3 minutes', attempts = attempts + 1, updated_at = now()
    WHERE id = (
      SELECT i.id FROM batch_items i JOIN batches b ON b.id = i.batch_id
      WHERE b.status = 'running' AND (i.state = 'pending' OR (i.state = 'working' AND i.lease_until < now()))
        AND (i.next_try_at IS NULL OR i.next_try_at <= now())
      ORDER BY i.batch_id, i.seq LIMIT 1 FOR UPDATE OF i SKIP LOCKED)
    RETURNING *`);
}

const accountCache = new Map(); // pixel e identidade por conta (no processo)

async function accountSetup(advertiserId, cfg, token) {
  const key = `${advertiserId}:${cfg.pixel?.mode}:${cfg.pixel?.name}:${cfg.identity?.mode}:${cfg.identity?.display_name}`;
  if (accountCache.has(key)) return accountCache.get(key);
  // Pixel
  let pixelId = cfg.pixel?.by_account?.[advertiserId] || null;
  if (!pixelId) {
    const px = await get('pixel/list/', { advertiser_id: advertiserId, page_size: 20 }, { token });
    const list = px.pixels || px.list || [];
    const found = cfg.pixel?.mode === 'name' ? list.find((p) => (p.pixel_name || '').toLowerCase() === String(cfg.pixel.name || '').toLowerCase()) : list[0];
    if (!found) throw new TikTokError(0.1, `conta ${advertiserId} sem pixel${cfg.pixel?.mode === 'name' ? ` com o nome "${cfg.pixel.name}"` : ''}`);
    pixelId = String(found.pixel_id);
  }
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
  const out = { pixelId, identityId: String(identity.identity_id), identityType: identity.identity_type || 'CUSTOMIZED_USER' };
  accountCache.set(key, out);
  return out;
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
  const batch = await one('SELECT * FROM batches WHERE id = $1', [item.batch_id]);
  const cfg = batch.config;
  const kind = batch.kind;
  const P = paths(kind);
  const adv = item.advertiser_id;
  try {
    const acc = await one('SELECT * FROM accounts WHERE advertiser_id = $1', [adv]);
    if (!acc) throw new TikTokError(0.2, 'conta não encontrada nas conexões');
    if (!isActive(acc.status)) throw new TikTokError(0.3, `conta não está ativa (${acc.status})`);
    const token = await tokenForAccount(adv);
    await save(item, { step: 'preparando conta' });
    const setup = await accountSetup(adv, cfg, token);

    // Vídeos na conta
    await save(item, { step: 'enviando vídeos' });
    const vids = new Map();
    for (const g of item.plan.adgroups) for (const a of g.ads) if (!vids.has(a.video_id)) vids.set(a.video_id, await ensureVideo(a.video_id, adv));

    // Campanha
    if (!item.campaign_id) {
      await save(item, { step: 'campanha' });
      const found = await findByName(P.campaignGet, { advertiser_id: adv, filtering: { campaign_name: item.campaign_name } }, 'campaign_name', item.campaign_name, token);
      if (found) item.campaign_id = String(found.campaign_id);
      else {
        const r = await post(P.campaign, campaignBody(kind, cfg, adv, item.campaign_name), { token, noRetryOnNetwork: true, retries: 2 });
        item.campaign_id = String(r.campaign_id);
      }
      await save(item, {});
    }

    // Conjuntos e anúncios
    for (const g of item.plan.adgroups) {
      if (!g.adgroup_id) {
        await save(item, { step: `conjunto ${g.name}` });
        const found = await findByName(P.adgroupGet, { advertiser_id: adv, filtering: { campaign_ids: [item.campaign_id], adgroup_name: g.name } }, 'adgroup_name', g.name, token);
        if (found) g.adgroup_id = String(found.adgroup_id);
        else {
          const r = await post(P.adgroup, adgroupBody(kind, cfg, { advertiserId: adv, campaignId: item.campaign_id, name: g.name, pixelId: setup.pixelId }), { token, noRetryOnNetwork: true, retries: 2 });
          g.adgroup_id = String(r.adgroup_id);
        }
        await save(item, {});
      }
      const missing = g.ads.filter((a) => !a.ad_id);
      if (missing.length) {
        await save(item, { step: `anúncios de ${g.name}` });
        const existing = await get(P.adGet, { advertiser_id: adv, filtering: { adgroup_ids: [g.adgroup_id] }, page_size: 100 }, { token });
        for (const a of missing) {
          const f = (existing.list || []).find((x) => x.ad_name === a.name);
          if (f) a.ad_id = String(f.ad_id);
        }
        const toCreate = g.ads.filter((a) => !a.ad_id);
        if (toCreate.length) {
          const body = adBody(kind, cfg, {
            advertiserId: adv, adgroupId: g.adgroup_id, identityId: setup.identityId, identityType: setup.identityType, seq: item.seq,
            ads: toCreate.map((a) => ({ name: a.name, tiktokVideoId: vids.get(a.video_id).tiktok_video_id, coverImageId: vids.get(a.video_id).cover_image_id })),
          });
          const r = await post(P.ad, body, { token, noRetryOnNetwork: true, retries: 2 });
          const adIds = r.ad_ids || (r.creatives || []).map((c) => c.ad_id) || [];
          toCreate.forEach((a, i) => { if (adIds[i]) a.ad_id = String(adIds[i]); });
          if (toCreate.some((a) => !a.ad_id)) throw new TikTokError(-1, 'o TikTok não devolveu todos os IDs de anúncio; vou conferir pelo nome');
        }
        await save(item, {});
      }
    }
    await q(`UPDATE batch_items SET state='done', step='criado (pausado)', error=NULL, lease_until=NULL, updated_at=now() WHERE id=$1`, [item.id]);
    await finishBatchIfDone(item.batch_id);
  } catch (e) {
    const temporary = e instanceof TikTokError ? e.temporary : true;
    const giveUp = !temporary || item.attempts >= 6;
    await q(`UPDATE batch_items SET state=$2, error=$3, lease_until=NULL, next_try_at = now() + ($4 || ' seconds')::interval, plan=$5, campaign_id=$6, updated_at=now() WHERE id=$1`,
      [item.id, giveUp ? 'error' : 'pending', e.message, String(Math.min(600, 15 * 2 ** item.attempts)), JSON.stringify(item.plan), item.campaign_id]);
    if (giveUp) { await logEvent('error', 'lotes', `lote #${item.batch_id} ${item.campaign_name}: ${e.message}`); await finishBatchIfDone(item.batch_id); }
  }
}

async function finishBatchIfDone(batchId) {
  const r = await one(`SELECT count(*) FILTER (WHERE state IN ('pending','working'))::int AS open, count(*) FILTER (WHERE state='error')::int AS err FROM batch_items WHERE batch_id=$1`, [batchId]);
  if (r.open === 0) await q(`UPDATE batches SET status=$2 WHERE id=$1 AND status='running'`, [batchId, r.err ? 'error' : 'done']);
}

export async function retryErrors(batchId) {
  await q(`UPDATE batch_items SET state='pending', attempts=0, next_try_at=NULL, error=NULL WHERE batch_id=$1 AND state='error'`, [batchId]);
  await q(`UPDATE batches SET status='running' WHERE id=$1`, [batchId]);
}
export async function cancelBatch(batchId) {
  await q(`UPDATE batch_items SET state='canceled' WHERE batch_id=$1 AND state IN ('pending','error')`, [batchId]);
  await q(`UPDATE batches SET status='canceled' WHERE id=$1`, [batchId]);
}

// Ativa o lote: campanhas, depois conjuntos, depois anúncios. onlyApproved: só anúncios aprovados na revisão.
export async function activateBatch(batchId, { onlyApproved = false } = {}) {
  const batch = await one('SELECT * FROM batches WHERE id=$1', [batchId]);
  const smart = KINDS[batch.kind]?.smart;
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
  const prefix = smart ? 'smart_plus/' : '';
  const result = { campaigns: 0, adgroups: 0, ads: 0, errors: [] };
  for (const [adv, ids] of byAcc) {
    const token = await tokenForAccount(adv);
    for (const [level, key, list] of [['campaign', 'campaign_ids', ids.campaigns], ['adgroup', 'adgroup_ids', ids.adgroups], ['ad', 'ad_ids', ids.ads]]) {
      for (const part of chunk(list, 20)) {
        try {
          await post(`${prefix}${level}/status/update/`, { advertiser_id: adv, [key]: part, operation_status: 'ENABLE' }, { token });
          result[`${level}s`] += part.length;
        } catch (e) { result.errors.push(`${adv} ${level}: ${e.message}`); }
      }
    }
  }
  if (!result.errors.length) await q('UPDATE batches SET activated_at = now() WHERE id=$1', [batchId]);
  await logEvent(result.errors.length ? 'warn' : 'info', 'lotes', `lote #${batchId} ativado: ${result.campaigns} campanhas, ${result.ads} anúncios${result.errors.length ? `, ${result.errors.length} erro(s)` : ''}`);
  return result;
}

// Status de revisão dos anúncios (aprovado, em análise, reprovado + motivo)
export async function syncReview(limit = 30) {
  const items = await all(`SELECT i.*, b.kind FROM batch_items i JOIN batches b ON b.id=i.batch_id
    WHERE i.state='done' AND b.created_at > now() - interval '7 days'
      AND (i.review IS NULL OR (i.review->>'pending')::int > 0) ORDER BY i.updated_at LIMIT $1`, [limit]);
  for (const it of items) {
    try {
      const token = await tokenForAccount(it.advertiser_id);
      const adIds = it.plan.adgroups.flatMap((g) => g.ads.map((a) => a.ad_id)).filter(Boolean);
      const data = await get(paths(it.kind).adGet, { advertiser_id: it.advertiser_id, filtering: { ad_ids: adIds }, page_size: 100 }, { token });
      const ads = (data.list || []).map((a) => ({ ad_id: String(a.ad_id), status: a.secondary_status || a.operation_status, reason: a.reject_reason || null }));
      const rejected = ads.filter((a) => /REJECT/i.test(a.status || ''));
      if (rejected.length) {
        const info = await get('ad/review_info/', { advertiser_id: it.advertiser_id, ad_ids: rejected.map((a) => a.ad_id) }, { token }).catch(() => null);
        for (const r of info?.ad_review_map ? Object.entries(info.ad_review_map) : []) {
          const a = ads.find((x) => x.ad_id === r[0]);
          if (a) a.reason = (r[1].reject_info || []).map((x) => x.reason || x.suggestion).filter(Boolean).join('; ') || a.reason;
        }
      }
      const pending = ads.filter((a) => /REVIEW|AUDIT/i.test(a.status || '')).length;
      await q('UPDATE batch_items SET review=$2 WHERE id=$1', [it.id, JSON.stringify({ ads, pending, at: new Date() })]);
    } catch (e) { await logEvent('warn', 'revisao', `${it.campaign_name}: ${e.message}`); }
  }
}
