// Lotes da Meta (Facebook e Instagram): campanha de vendas com catálogo, tudo nasce pausado, um anúncio por produto
// com o vídeo do próprio produto (vem do catálogo, video[0].url). Usa as mesmas tabelas e telas dos lotes do TikTok
// (batches.platform = 'meta'). Campos marcados CONFERIR: validar no primeiro teste real com o app da Meta.
import { q, one, all, logEvent } from '../db.js';
import { mget, mpost, MetaError } from '../meta/client.js';
import { metaTokenForAccount, metaActive, META_STATUS } from './meta.js';
import { metaCatalogPixels } from './meta-catalog.js';
import { config } from '../config.js';
import { fillName, dayIn, chunk } from '../util.js';
import { ws } from '../tenant.js';

const slug = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '').slice(0, 24);
const pad = (n) => String(n).padStart(2, '0');
const fail = (msg, status = 400) => Object.assign(new Error(msg), { status });
export const META_KIND = 'meta_catalog';
export const META_CTA = ['SHOP_NOW', 'BUY_NOW', 'LEARN_MORE', 'ORDER_NOW', 'GET_OFFER', 'SIGN_UP'];
// atribuição: o ID no fim de cada UTM (como no TikTok): campanha, conjunto e anúncio
export const META_DEFAULT_UTM = 'utm_source={{site_source_name}}&utm_campaign={{campaign.name}}|{{campaign.id}}&utm_medium={{adset.name}}|{{adset.id}}&utm_content={{ad.name}}|{{ad.id}}';

async function catOf(cfg) {
  const cat = await one('SELECT * FROM catalogs WHERE workspace_id=$1 AND catalog_id=$2', [ws(), String(cfg?.catalog?.catalog_id || '')]);
  if (!cat) throw fail('o modelo não tem catálogo');
  if (!cat.meta_catalog_id) throw fail(`o catálogo "${cat.name}" ainda não foi publicado na Meta (Catálogos → Publicar → Feed na Meta)`);
  return cat;
}

// Espera de 1 h: conta da 1ª vez que a Meta leu cada produto (produto novo reinicia; atualização não)
export async function metaCatalogWait(cat, minutes = config.catalogWaitMin) {
  if (!minutes) return null;
  const r = await one('SELECT max(meta_first_seen_at) AS at FROM catalog_products WHERE catalog_id=$1', [cat.catalog_id]);
  if (!r?.at) return null;
  const until = new Date(new Date(r.at).getTime() + minutes * 60000);
  const left = Math.ceil((until - Date.now()) / 60000);
  if (left <= 0) return null;
  const clock = until.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  return { since: new Date(r.at).toISOString(), until: until.toISOString(), minutes_left: left, wait_min: minutes,
    message: `Catálogo com produtos novos na Meta há pouco: para evitar bloqueio, campanhas para ele liberam às ${clock} (faltam ${left} min).` };
}

export async function planMetaBatch(tpl, input) {
  const cfg = tpl.config || {};
  const ids = (input.advertiser_ids || []).map(String);
  const accounts = await all('SELECT * FROM meta_accounts WHERE workspace_id=$2 AND account_id = ANY($1)', [ids, ws()]);
  if (!accounts.length) throw fail('escolha ao menos uma conta da Meta');
  accounts.sort((a, b) => ids.indexOf(a.account_id) - ids.indexOf(b.account_id));
  const cat = await catOf(cfg);
  const rows = await all(`SELECT sku_id, data->>'title' AS title, data->>'video_link' AS url, meta_review_status AS rv, meta_first_seen_at AS seen
    FROM catalog_products WHERE catalog_id=$1 AND valid ORDER BY sku_id`, [cat.catalog_id]);
  const notRead = rows.filter((r) => !r.seen).length;
  const off = rows.filter((r) => r.seen && ['rejected', 'unavailable'].includes(r.rv)).length;
  const ok = rows.filter((r) => r.seen && !['rejected', 'unavailable'].includes(r.rv));
  const noVideo = ok.filter((r) => !/^https:\/\//.test(r.url || '')).length;
  const products = ok.filter((r) => /^https:\/\//.test(r.url || ''));
  if (!rows.length) throw fail('o catálogo não tem produtos válidos');
  if (notRead === rows.length) throw fail('a Meta ainda não leu o feed deste catálogo: os produtos entram depois da próxima leitura');
  if (!products.length) throw fail(off && !noVideo ? 'nenhum produto do catálogo está aprovado e em estoque na Meta' : 'nenhum produto do catálogo tem vídeo (coluna video_link): sem vídeo não há criativo');
  const perAccount = Math.max(1, Math.min(200, Number(input.campaigns_per_account) || 1));
  const groups = Math.max(1, Math.min(20, Number(input.adgroups_per_campaign) || 1, products.length));
  const batchNo = input.batchNo ?? 'X';
  const items = [], warnings = [];
  let n = 0;
  for (const acc of accounts) {
    if (!metaActive(acc)) warnings.push(`${acc.name}: ${acc.has_payment === false ? 'sem forma de pagamento' : META_STATUS[acc.status] || 'conta não está ativa'}`);
    const day = dayIn(acc.timezone);
    for (let c = 1; c <= perAccount; c++) {
      n++;
      const vars = { produto: slug(input.product || cfg.product || 'produto'), data: day.slice(8, 10) + day.slice(5, 7), conta: slug(acc.name), conta_id: acc.account_id, n: pad(n), c: pad(c), lote: batchNo };
      const campaignName = fillName(cfg.naming?.campaign || '{produto}_{data}_L{lote}_{conta}_{n}', vars);
      const per = Math.ceil(products.length / groups);
      const adgroups = Array.from({ length: groups }, (_, g) => {
        const gName = fillName(cfg.naming?.adgroup || '{campanha}_cj{g}', { ...vars, campanha: campaignName, g: pad(g + 1) });
        return { name: gName, ads: products.slice(g * per, (g + 1) * per).map((p, a) => ({ name: fillName(cfg.naming?.ad || '{conjunto}_ad{a}', { ...vars, campanha: campaignName, conjunto: gName, a: pad(a + 1), video: slug(p.sku_id) }), sku: p.sku_id })) };
      }).filter((g) => g.ads.length);
      items.push({ advertiser_id: acc.account_id, account: acc.name, currency: acc.currency, seq: n, campaign_name: campaignName, plan: { adgroups } });
    }
  }
  const budget = Number(cfg.budget?.amount) || 0;
  const byCurrency = {};
  for (const it of items) byCurrency[it.currency || '?'] = (byCurrency[it.currency || '?'] || 0) + budget * it.plan.adgroups.length;
  const names = items.map((i) => [i.advertiser_id, i.campaign_name]);
  const clash = names.length ? await all(`SELECT campaign_name FROM batch_items WHERE batch_id IN (SELECT id FROM batches WHERE workspace_id=$3) AND (advertiser_id, campaign_name) IN (SELECT * FROM unnest($1::text[], $2::text[]))`,
    [names.map((x) => x[0]), names.map((x) => x[1]), ws()]) : [];
  if (notRead) warnings.push(`${notRead} produto(s) que a Meta ainda não leu no feed ficam de fora (entram depois da próxima leitura).`);
  if (off) warnings.push(`${off} produto(s) reprovado(s) ou fora de estoque na Meta ficam de fora.`);
  if (noVideo) warnings.push(`${noVideo} produto(s) do catálogo sem vídeo (coluna video_link) ficam de fora.`);
  if (clash.length) warnings.push(`${clash.length} nome(s) já usados em outro lote (ex.: ${clash[0].campaign_name}). Mude o padrão de nome ou o produto.`);
  const wait = await metaCatalogWait(cat);
  if (wait) warnings.push(wait.message);
  const totalAds = items.reduce((s, i) => s + i.plan.adgroups.reduce((t, g) => t + g.ads.length, 0), 0);
  return {
    template: { id: tpl.id, name: tpl.name, kind: tpl.kind, platform: 'meta' }, items, warnings, blocked: clash.length > 0 || !!wait, catalog_wait: wait, platform: 'meta',
    totals: { campaigns: items.length, adgroups: items.reduce((s, i) => s + i.plan.adgroups.length, 0), ads: totalAds, accounts: accounts.length, videos: products.length, dailyBudget: byCurrency, apiCalls: items.length * 2 + totalAds * 2 },
  };
}

/**
 * Conferência antes de criar: conta ativa e com pagamento, Página do modelo, pixel do catálogo liberado na conta.
 * Mesmo formato da conferência do TikTok (a tela é a mesma): pixels de cada conta = os do catálogo que a conta enxerga.
 */
export async function checkMetaAccounts(tpl, input) {
  const cfg = tpl.config || {};
  const ids = (input.advertiser_ids || []).map(String).slice(0, 300);
  const accounts = await all('SELECT * FROM meta_accounts WHERE workspace_id=$2 AND account_id = ANY($1)', [ids, ws()]);
  accounts.sort((a, b) => ids.indexOf(a.account_id) - ids.indexOf(b.account_id));
  const cat = await one('SELECT catalog_id, name, meta_catalog_id FROM catalogs WHERE workspace_id=$1 AND catalog_id=$2', [ws(), String(cfg.catalog?.catalog_id || '')]);
  const catPx = { catalog_id: cat?.catalog_id || null, catalog: cat?.name || null, bound: [], platform: 'meta' };
  let codes = [];
  if (cat?.meta_catalog_id) {
    try { const px = await metaCatalogPixels(cat.catalog_id); codes = px.bound.map((b) => b.id); catPx.bound = px.bound.map((b) => ({ code: b.id, name: b.name })); catPx.options = px.options.map((o) => ({ code: o.id, name: o.name, accounts: null })); }
    catch (e) { catPx.error = String(e.message).replace(/^Meta -?[\d?]+:\s*/, ''); }
  } else catPx.error = 'o catálogo ainda não foi publicado na Meta';
  const page = cfg.page_id ? await one('SELECT name, instagram_username FROM meta_pages WHERE workspace_id=$1 AND page_id=$2', [ws(), String(cfg.page_id)]) : null;
  const out = [];
  for (const acc of accounts) {
    const r = { advertiser_id: acc.account_id, name: acc.name, ok: true, pixel: null, pixels: [], identity: null, problems: [] };
    const bad = (kind, text) => { r.ok = false; r.problems.push({ kind, text }); };
    if (!acc.connection_id) bad('account', 'conta sem conexão com a Meta');
    else if (!metaActive(acc)) bad('account', acc.has_payment === false && Number(acc.status) === 1 ? 'conta sem forma de pagamento: cadastre no Gerenciador de Anúncios' : `conta ${META_STATUS[acc.status] || 'não está ativa'}`);
    else {
      try {
        const token = await metaTokenForAccount(acc.account_id);
        const px = await mget(`${acc.account_id}/adspixels`, { fields: 'id,name', limit: 100 }, { token, retries: 1 });
        const list = (px.data || []).map((p) => ({ id: String(p.id), name: p.name || null, code: String(p.id), has_event: null }));
        r.pixels = codes.length ? list.filter((p) => codes.includes(p.id)) : list;
        const prev = String(input.pixels?.[acc.account_id] || '');
        const sug = r.pixels.find((p) => p.id === prev) || r.pixels[0];
        if (sug) r.pixel = { ok: true, id: sug.id, name: sug.name, code: sug.code, by: sug.id === prev ? 'escolhido' : 'catalogo' };
        else { r.pixel = { ok: false }; bad('pixel', codes.length ? 'o pixel do catálogo não está compartilhado com esta conta: compartilhe no portfólio (Configurações do negócio → Fontes de dados → Pixels)' : 'conta sem pixel'); }
      } catch (e) { r.pixel = { ok: false }; bad('pixel', `não deu para ler os pixels: ${String(e.message).replace(/^Meta -?[\d?]+:\s*/, '')}`); }
    }
    if (!cfg.page_id) bad('identity', 'o modelo não tem Página do Facebook');
    else if (!page) bad('identity', 'a Página do modelo não está entre as liberadas na conexão com a Meta');
    r.identity = page ? { ok: true, name: page.name, instagram: page.instagram_username || null, create: false } : { ok: false };
    out.push(r);
  }
  return { accounts: out, failing: out.filter((x) => !x.ok).length, catalog_pixels: catPx };
}

export async function createMetaBatch(tpl, input) {
  const cat = await catOf(tpl.config);
  const wait = await metaCatalogWait(cat);
  if (wait) throw fail(wait.message);
  const accs = await all('SELECT * FROM meta_accounts WHERE workspace_id=$2 AND account_id = ANY($1)', [(input.advertiser_ids || []).map(String), ws()]);
  const bad = accs.filter((a) => !metaActive(a) || !a.connection_id);
  if (bad.length) throw fail(`conta(s) que não podem receber lote: ${bad.map((a) => a.name).join(', ')} (sem pagamento, desativada ou sem conexão)`);
  const pixels = Object.fromEntries(Object.entries(input.pixels || {}).map(([k, v]) => [String(k), String(v || '').trim()]).filter(([, v]) => /^\w+$/.test(v)));
  const noPixel = accs.filter((a) => !pixels[a.account_id]);
  if (noPixel.length) throw fail(`escolha o pixel antes de criar o lote (falta em: ${noPixel.map((a) => a.name).join(', ')})`);
  if (!tpl.config?.page_id) throw fail('o modelo não tem Página do Facebook');
  const chosen = Object.fromEntries(accs.map((a) => [a.account_id, pixels[a.account_id]]));
  const batch = await one(`INSERT INTO batches(name, template_id, kind, config, workspace_id, platform) VALUES ($1,$2,$3,$4,$5,'meta') RETURNING *`,
    [input.name || `Lote ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`, tpl.id, tpl.kind, JSON.stringify({ ...tpl.config, pixel: { by_account: chosen }, input: { ...input, pixels: chosen } }), ws()]);
  const plan = await planMetaBatch(tpl, { ...input, batchNo: batch.id });
  if (plan.blocked) { await q('DELETE FROM batches WHERE id=$1', [batch.id]); throw fail(plan.warnings.at(-1)); }
  for (const it of plan.items) await q('INSERT INTO batch_items(batch_id, advertiser_id, seq, campaign_name, plan) VALUES ($1,$2,$3,$4,$5)', [batch.id, it.advertiser_id, it.seq, it.campaign_name, JSON.stringify(it.plan)]);
  await logEvent('info', 'lotes', `lote #${batch.id} (Meta) criado: ${plan.items.length} campanhas em ${plan.totals.accounts} contas`, 'lote.criado', { batch_id: batch.id, platform: 'meta', campaigns: plan.items.length, accounts: plan.totals.accounts });
  return { batch, totals: plan.totals, warnings: plan.warnings };
}

/* ---------------- Criação na Meta (worker) ---------------- */
// Conjunto de produtos por filtro (um produto, ou os produtos de um conjunto de anúncios); guardado para reaproveitar
async function productSet(metaCatalogId, skus, token) {
  const key = skus.length === 1 ? `sku:${skus[0]}` : `skus:${[...skus].sort().join(',')}`;
  const got = await one('SELECT product_set_id FROM meta_product_sets WHERE workspace_id=$1 AND meta_catalog_id=$2 AND set_key=$3', [ws(), metaCatalogId, key]);
  if (got) return got.product_set_id;
  const filter = skus.length === 1 ? { retailer_id: { eq: skus[0] } } : { retailer_id: { is_any: skus } }; // CONFERIR
  const r = await mpost(`${metaCatalogId}/product_sets`, { name: (skus.length === 1 ? `Kardume · ${skus[0]}` : `Kardume · ${skus.length} produtos · ${Date.now().toString(36)}`).slice(0, 100), filter }, { token, retries: 1 });
  await q('INSERT INTO meta_product_sets(workspace_id, meta_catalog_id, set_key, product_set_id) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', [ws(), metaCatalogId, key, String(r.id)]);
  return String(r.id);
}
const byName = async (path, name, token) => (await mget(path, { fields: 'id,name', limit: 200 }, { token })).data?.find((x) => x.name === name) || null;
const save = (item) => q(`UPDATE batch_items SET plan=$2, campaign_id=$3, step=$4, updated_at=now(), lease_until = now() + interval '3 minutes' WHERE id=$1`, [item.id, JSON.stringify(item.plan), item.campaign_id, item.step]);

export async function processMetaItem(item, batch) {
  const cfg = batch.config;
  const acc = item.advertiser_id;
  try {
    const a = await one('SELECT * FROM meta_accounts WHERE workspace_id=$1 AND account_id=$2', [ws(), acc]);
    if (!a) throw new MetaError({ code: 0, message: 'conta não encontrada nas conexões da Meta' });
    if (!metaActive(a)) throw new MetaError({ code: 0, message: `conta ${a.has_payment === false ? 'sem forma de pagamento' : META_STATUS[a.status] || 'não está ativa'}` });
    const token = await metaTokenForAccount(acc);
    const cat = await catOf(cfg);
    const pixelId = cfg.pixel?.by_account?.[acc];
    if (!pixelId) throw new MetaError({ code: 0, message: 'pixel não escolhido para esta conta' });
    const page = await one('SELECT page_id, instagram_id FROM meta_pages WHERE workspace_id=$1 AND page_id=$2', [ws(), String(cfg.page_id || '')]);
    if (!page) throw new MetaError({ code: 0, message: 'a Página do modelo não está liberada na conexão com a Meta' });
    const products = new Map((await all(`SELECT sku_id, data FROM catalog_products WHERE catalog_id=$1`, [cat.catalog_id])).map((p) => [p.sku_id, p.data]));
    if (!item.campaign_id) {
      item.step = 'campanha'; await save(item);
      const found = await byName(`${acc}/campaigns`, item.campaign_name, token);
      item.campaign_id = String(found?.id || (await mpost(`${acc}/campaigns`, { name: item.campaign_name, objective: 'OUTCOME_SALES', status: 'PAUSED', special_ad_categories: [], promoted_object: { product_catalog_id: cat.meta_catalog_id } }, { token, retries: 1 })).id);
      await save(item);
    }
    const advantage = cfg.mode !== 'manual';
    const t = cfg.targeting || {};
    for (const g of item.plan.adgroups) {
      if (!g.adgroup_id) {
        item.step = `conjunto ${g.name}`; await save(item);
        const found = await byName(`${item.campaign_id}/adsets`, g.name, token);
        if (found) g.adgroup_id = String(found.id);
        else {
          const setId = await productSet(cat.meta_catalog_id, g.ads.map((x) => x.sku), token);
          const r = await mpost(`${acc}/adsets`, {
            name: g.name, campaign_id: item.campaign_id, status: 'PAUSED',
            daily_budget: Math.round((Number(cfg.budget?.amount) || 0) * 100), // a Meta guarda em centavos
            billing_event: 'IMPRESSIONS', optimization_goal: 'OFFSITE_CONVERSIONS', bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
            promoted_object: { product_set_id: setId, pixel_id: pixelId, custom_event_type: cfg.optimization_event || 'PURCHASE' },
            targeting: { geo_locations: { countries: t.countries?.length ? t.countries : ['BR'] }, age_min: Number(t.age_min) || 18, age_max: Number(t.age_max) || 65,
              ...(t.placements === 'feeds_reels' ? { publisher_platforms: ['facebook', 'instagram'], facebook_positions: ['feed', 'facebook_reels'], instagram_positions: ['stream', 'reels'] } : {}),
              targeting_automation: { advantage_audience: advantage ? 1 : 0 } },
            start_time: new Date().toISOString(),
          }, { token, retries: 1 });
          g.adgroup_id = String(r.id);
        }
        await save(item);
      }
      const missing = g.ads.filter((x) => !x.ad_id);
      if (!missing.length) continue;
      item.step = `anúncios de ${g.name}`; await save(item);
      const existing = (await mget(`${g.adgroup_id}/ads`, { fields: 'id,name', limit: 200 }, { token })).data || [];
      for (const ad of missing) {
        const f = existing.find((x) => x.name === ad.name);
        if (f) { ad.ad_id = String(f.id); continue; }
        const p = products.get(ad.sku);
        if (!p) throw new MetaError({ code: 0, message: `produto ${ad.sku} não está mais no catálogo` });
        const setId = await productSet(cat.meta_catalog_id, [ad.sku], token);
        const utm = String(cfg.ad?.utm ?? META_DEFAULT_UTM);
        // criativo de catálogo: a Meta usa os dados e o vídeo do produto; melhorias automáticas desligadas (CONFERIR)
        const cr = await mpost(`${acc}/adcreatives`, {
          name: `${ad.name} · criativo`.slice(0, 100), product_set_id: setId,
          object_story_spec: { page_id: page.page_id, ...(page.instagram_id ? { instagram_user_id: page.instagram_id } : {}),
            template_data: { message: String(cfg.ad?.text || '').slice(0, 2000) || '{{product.name}}', link: p.link, name: '{{product.name}}', description: '{{product.price}}', call_to_action: { type: META_CTA.includes(cfg.ad?.call_to_action) ? cfg.ad.call_to_action : 'SHOP_NOW' } } },
          ...(utm ? { url_tags: utm } : {}),
          degrees_of_freedom_spec: { creative_features_spec: { standard_enhancements: { enroll_status: 'OPT_OUT' } } },
        }, { token, retries: 1 });
        const r = await mpost(`${acc}/ads`, { name: ad.name, adset_id: g.adgroup_id, creative: { creative_id: String(cr.id) }, status: 'PAUSED' }, { token, retries: 0 });
        ad.ad_id = String(r.id);
        await save(item);
      }
    }
    await q(`UPDATE batch_items SET state='done', step='criado (pausado)', error=NULL, lease_until=NULL, updated_at=now() WHERE id=$1`, [item.id]);
  } catch (e) {
    const temporary = e instanceof MetaError ? e.temporary : true;
    const giveUp = !temporary || item.attempts >= 6;
    const msg = e instanceof MetaError ? e.message : e.message;
    await q(`UPDATE batch_items SET state=$2, error=$3, lease_until=NULL, next_try_at = now() + ($4 || ' seconds')::interval, plan=$5, campaign_id=$6, updated_at=now() WHERE id=$1`,
      [item.id, giveUp ? 'error' : 'pending', msg, String(Math.min(600, 15 * 2 ** item.attempts)), JSON.stringify(item.plan), item.campaign_id]);
    if (giveUp) await logEvent('error', 'lotes', `lote #${item.batch_id} ${item.campaign_name}: ${msg}`, 'lote.item_erro', { batch_id: item.batch_id, campaign: item.campaign_name, platform: 'meta', meta_code: e.code ?? null });
  }
}

/* ---------------- Ativar, pausar e revisão ---------------- */
const setStatus = (id, status, token) => mpost(id, { status }, { token, retries: 2 });

export async function activateMetaBatch(batchId, { onlyApproved = false } = {}) {
  const items = await all(`SELECT * FROM batch_items WHERE batch_id=$1 AND state='done'`, [batchId]);
  const result = { campaigns: 0, adgroups: 0, ads: 0, errors: [] };
  for (const it of items) {
    const approved = new Set((it.review?.ads || []).filter((r) => r.status === 'APPROVED').map((r) => r.ad_id));
    try {
      const token = await metaTokenForAccount(it.advertiser_id);
      let any = false;
      for (const g of it.plan.adgroups) {
        const ads = g.ads.filter((a) => a.ad_id && (!onlyApproved || approved.has(a.ad_id)));
        if (!ads.length || !g.adgroup_id) continue;
        any = true;
        for (const a of ads) { await setStatus(a.ad_id, 'ACTIVE', token); result.ads++; }
        await setStatus(g.adgroup_id, 'ACTIVE', token); result.adgroups++;
      }
      if (any && it.campaign_id) { await setStatus(it.campaign_id, 'ACTIVE', token); result.campaigns++; }
    } catch (e) { result.errors.push(`${it.advertiser_id}: ${e.message}`); }
  }
  if (!result.errors.length) await q('UPDATE batches SET activated_at=now(), paused_at=NULL WHERE id=$1', [batchId]);
  await logEvent(result.errors.length ? 'warn' : 'info', 'lotes', `lote #${batchId} (Meta) ativado: ${result.campaigns} campanhas, ${result.ads} anúncios${result.errors.length ? `, ${result.errors.length} erro(s)` : ''}`, 'lote.ativado', { batch_id: batchId, platform: 'meta', campaigns: result.campaigns, ads: result.ads, errors: result.errors.length });
  return result;
}

export async function pauseMetaBatch(batchId) {
  const items = await all('SELECT advertiser_id, campaign_id FROM batch_items WHERE batch_id=$1 AND campaign_id IS NOT NULL', [batchId]);
  const result = { campaigns: 0, errors: [] };
  for (const it of items) {
    try { await setStatus(it.campaign_id, 'PAUSED', await metaTokenForAccount(it.advertiser_id)); result.campaigns++; }
    catch (e) { result.errors.push(`${it.advertiser_id}: ${e.message}`); }
  }
  if (result.campaigns) await q('UPDATE batches SET paused_at=now() WHERE id=$1', [batchId]);
  await logEvent(result.errors.length ? 'warn' : 'info', 'lotes', `lote #${batchId} (Meta) pausado: ${result.campaigns} campanhas${result.errors.length ? `, ${result.errors.length} erro(s)` : ''}`, 'lote.pausado', { batch_id: batchId, platform: 'meta', campaigns: result.campaigns, errors: result.errors.length });
  return result;
}

// effective_status da Meta → o vocabulário da tela do lote (APPROVED, IN_REVIEW, REJECTED, WITH_ISSUES)
const REVIEW_OF = (s) => (s === 'PENDING_REVIEW' || s === 'IN_PROCESS' ? 'IN_REVIEW' : s === 'DISAPPROVED' ? 'REJECTED' : s === 'WITH_ISSUES' ? 'WITH_ISSUES' : 'APPROVED');
export async function syncMetaBatchReview(items) {
  for (const it of items) {
    try {
      const token = await metaTokenForAccount(it.advertiser_id);
      const ids = it.plan.adgroups.flatMap((g) => g.ads.map((a) => a.ad_id)).filter(Boolean);
      const ads = [];
      for (const part of chunk(ids, 50)) {
        const r = await mget('', { ids: part.join(','), fields: 'id,effective_status,ad_review_feedback' }, { token });
        for (const id of part) {
          const x = r[id] || {};
          const fb = x.ad_review_feedback?.global || {};
          ads.push({ ad_id: id, status: REVIEW_OF(x.effective_status), raw: x.effective_status || null, reason: Object.values(fb).join('; ') || null });
        }
      }
      const pending = ads.filter((a) => a.status === 'IN_REVIEW').length;
      await q('UPDATE batch_items SET review=$2 WHERE id=$1', [it.id, JSON.stringify({ ads, pending, at: new Date() })]);
    } catch (e) { await logEvent('warn', 'revisao', `${it.campaign_name}: ${e.message}`, 'lote.revisao_erro', { batch_id: it.batch_id, campaign: it.campaign_name, platform: 'meta' }); }
  }
}
