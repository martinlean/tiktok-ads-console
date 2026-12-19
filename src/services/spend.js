// Leitura de gasto por conjunto e dia (fuso da conta) + status dos conjuntos.
// Regras do guia: nunca deixar uma leitura nova diminuir um gasto já confirmado; pular contas suspensas na leitura rápida.
import { q, all, logEvent } from '../db.js';
import { get, getAll } from '../tiktok/client.js';
import { tokenOf, isActive } from './connections.js';
import { dayIn, chunk } from '../util.js';
import { ws } from '../tenant.js';

export async function syncSpend({ days = 1, includeInactive = false } = {}) {
  const accounts = await all(`SELECT a.* FROM accounts a JOIN connections c ON c.id = a.connection_id AND NOT c.revoked WHERE a.workspace_id=$1 AND a.enabled`, [ws()]);
  let rows = 0, errors = 0;
  for (const acc of accounts) {
    if (!includeInactive && !isActive(acc.status)) continue;
    const end = dayIn(acc.timezone);
    const start = dayIn(acc.timezone, new Date(Date.now() - (days - 1) * 864e5));
    try {
      const token = await tokenOf(acc.connection_id);
      const base = {
        advertiser_id: acc.advertiser_id, report_type: 'BASIC', data_level: 'AUCTION_ADGROUP',
        dimensions: ['adgroup_id', 'stat_time_day'], start_date: start, end_date: end, page_size: 1000,
      };
      let list;
      try {
        list = await getAll('report/integrated/get/', { ...base, metrics: ['spend', 'impressions', 'clicks', 'complete_payment', 'campaign_id', 'campaign_name', 'adgroup_name'] }, { token });
      } catch {
        // Algumas contas recusam métricas de compra: repete só com o básico
        list = await getAll('report/integrated/get/', { ...base, metrics: ['spend', 'impressions', 'clicks', 'campaign_id', 'campaign_name', 'adgroup_name'] }, { token });
      }
      for (const r of list) {
        const m = r.metrics || {}, d = r.dimensions || {};
        await q(`INSERT INTO spend_daily(adgroup_id, day, advertiser_id, campaign_id, campaign_name, adgroup_name, spend, impressions, clicks, conversions, read_at, workspace_id)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, now(), $11)
                 ON CONFLICT (adgroup_id, day) DO UPDATE SET
                   spend = GREATEST(spend_daily.spend, EXCLUDED.spend), impressions = GREATEST(spend_daily.impressions, EXCLUDED.impressions),
                   clicks = GREATEST(spend_daily.clicks, EXCLUDED.clicks), conversions = GREATEST(spend_daily.conversions, EXCLUDED.conversions),
                   campaign_id = EXCLUDED.campaign_id, campaign_name = EXCLUDED.campaign_name, adgroup_name = EXCLUDED.adgroup_name, read_at = now()
                 WHERE spend_daily.workspace_id = EXCLUDED.workspace_id`,
        [String(d.adgroup_id), String(d.stat_time_day).slice(0, 10), acc.advertiser_id, m.campaign_id ? String(m.campaign_id) : null, m.campaign_name || null, m.adgroup_name || null,
          Number(m.spend) || 0, Number(m.impressions) || 0, Number(m.clicks) || 0, Number(m.complete_payment) || 0, ws()]);
        rows++;
      }
    } catch (e) {
      errors++;
      await logEvent('error', 'gasto', `${acc.name}: ${e.message}`, 'gasto.erro', { account: acc.name, advertiser_id: acc.advertiser_id, tiktok_code: e.code ?? null });
    }
  }
  return { rows, errors, accounts: accounts.length };
}

const num = (v) => (v === undefined || v === null || v === '' || Number(v) <= 0 ? null : Number(v));
// Lê pela rota Smart+ e pela antiga e junta pelo ID (o que o console cria é Smart+; o que foi feito à mão pode ser antigo)
async function fetchBoth(level, params, token) {
  const byId = new Map(); let ok = 0, lastErr = null;
  for (const path of [`smart_plus/${level}/get/`, `${level}/get/`]) {
    try { for (const x of await getAll(path, params, { token })) { const k = String(x[`${level}_id`]); byId.set(k, { ...x, ...(byId.get(k) || {}) }); } ok++; }
    catch (e) { lastErr = e; }
  }
  if (!ok && lastErr) throw lastErr;
  return [...byId.values()];
}

// Status e orçamento atuais de campanhas e conjuntos das contas ativas
export async function syncAdgroups() {
  const accounts = await all(`SELECT a.* FROM accounts a JOIN connections c ON c.id = a.connection_id AND NOT c.revoked WHERE a.workspace_id=$1 AND a.enabled AND a.status = 'STATUS_ENABLE'`, [ws()]);
  for (const acc of accounts) {
    try {
      const token = await tokenOf(acc.connection_id);
      const params = { advertiser_id: acc.advertiser_id };
      const groups = await fetchBoth('adgroup', { ...params, fields: ['adgroup_id', 'adgroup_name', 'campaign_id', 'operation_status', 'budget', 'budget_mode'] }, token);
      for (const g of groups) {
        await q(`INSERT INTO adgroups(adgroup_id, advertiser_id, campaign_id, name, status, budget, budget_mode, workspace_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
                 ON CONFLICT (adgroup_id) DO UPDATE SET status=$5, name=$4, campaign_id=$3, budget=$6, budget_mode=$7, updated_at=now(),
                   paused_by_rule = CASE WHEN $5 = 'ENABLE' THEN false ELSE adgroups.paused_by_rule END
                 WHERE adgroups.workspace_id = $8`,
        [String(g.adgroup_id), acc.advertiser_id, String(g.campaign_id), g.adgroup_name, g.operation_status, num(g.budget), g.budget_mode || null, ws()]);
      }
      const camps = await fetchBoth('campaign', { ...params, fields: ['campaign_id', 'campaign_name', 'operation_status', 'budget', 'budget_mode', 'budget_optimize_on'] }, token);
      for (const c of camps) {
        await q(`INSERT INTO campaigns(campaign_id, advertiser_id, name, status, budget, budget_mode, cbo, workspace_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
                 ON CONFLICT (campaign_id) DO UPDATE SET name=$3, status=$4, budget=$5, budget_mode=$6, cbo=$7, updated_at=now() WHERE campaigns.workspace_id = $8`,
        [String(c.campaign_id), acc.advertiser_id, c.campaign_name, c.operation_status, num(c.budget), c.budget_mode || null, c.budget_optimize_on ?? (num(c.budget) > 0), ws()]);
      }
    } catch (e) { await logEvent('warn', 'conjuntos', `${acc.name}: ${e.message}`, 'conjuntos.erro', { account: acc.name, advertiser_id: acc.advertiser_id }); }
  }
  await syncBatchOnOff();
}

// Ligou ou desligou direto no TikTok: o lote acompanha. Todas as campanhas do lote desligadas = lote pausado;
// alguma ligada = lote ligado.
export async function syncBatchOnOff() {
  // só vale leitura feita mais de 1 min depois da última ação no console (uma leitura de antes diria o estado velho)
  const rows = await all(`WITH st AS (
      SELECT b.id AS batch_id, bool_or(c.status = 'ENABLE') AS any_on FROM batches b
        JOIN batch_items i ON i.batch_id = b.id AND i.state = 'done'
        JOIN campaigns c ON c.campaign_id = i.campaign_id AND c.workspace_id = b.workspace_id
       WHERE b.workspace_id = $1 AND b.status IN ('done', 'error')
         AND c.updated_at > coalesce(greatest(b.activated_at, b.paused_at), b.created_at) + interval '1 minute'
       GROUP BY b.id)
    UPDATE batches b SET
      paused_at = CASE WHEN st.any_on THEN NULL ELSE now() END,
      activated_at = CASE WHEN st.any_on THEN coalesce(b.activated_at, now()) ELSE b.activated_at END
    FROM st WHERE b.id = st.batch_id
      AND ((st.any_on AND (b.paused_at IS NOT NULL OR b.activated_at IS NULL))
        OR (NOT st.any_on AND b.activated_at IS NOT NULL AND b.paused_at IS NULL))
    RETURNING b.id, b.platform, st.any_on`, [ws()]);
  for (const r of rows) {
    await logEvent('info', 'lotes', `lote #${r.id} ${r.any_on ? 'ligado' : 'pausado'} ${r.platform === 'meta' ? 'na Meta' : 'no TikTok'}`, r.any_on ? 'lote.ligado_tiktok' : 'lote.pausado_tiktok', { batch_id: r.id });
  }
}

// Gasto por anúncio (relatório AUCTION_AD) e status atual dos anúncios. Roda a cada 5 min (não a cada minuto como o
// gasto por conjunto) e só nas contas que gastaram nos últimos dias, para não pesar no limite de chamadas por segundo.
const adIdOf = (a) => String(a?.smart_plus_ad_id ?? a?.ad_id ?? '');
export async function syncAds({ days = 1 } = {}) {
  const accounts = await all(`SELECT a.* FROM accounts a JOIN connections c ON c.id = a.connection_id AND NOT c.revoked
    WHERE a.workspace_id=$1 AND a.enabled AND EXISTS (SELECT 1 FROM spend_daily s WHERE s.workspace_id = a.workspace_id AND s.advertiser_id = a.advertiser_id
      AND s.day >= CURRENT_DATE - ($2::int + 1) AND s.spend > 0)`, [ws(), days]);
  let rows = 0, ads = 0, errors = 0;
  for (const acc of accounts) {
    if (!isActive(acc.status)) continue;
    const end = dayIn(acc.timezone);
    const start = dayIn(acc.timezone, new Date(Date.now() - (days - 1) * 864e5));
    try {
      const token = await tokenOf(acc.connection_id);
      const groups = new Set();
      rows += await readAdReport(acc, token, start, end, groups);
      ads += await readAdStatus(acc, token, groups);
    } catch (e) {
      errors++;
      await logEvent('warn', 'anuncios', `${acc.name}: ${e.message}`, 'anuncios.erro', { account: acc.name, advertiser_id: acc.advertiser_id });
    }
  }
  return { rows, ads, errors, accounts: accounts.length };
}

// Relatório AUCTION_AD de um intervalo de datas → ad_spend_daily (nunca diminui um gasto já lido). Junta os conjuntos em `groups`.
async function readAdReport(acc, token, start, end, groups) {
  const base = {
    advertiser_id: acc.advertiser_id, report_type: 'BASIC', data_level: 'AUCTION_AD',
    dimensions: ['ad_id', 'stat_time_day'], start_date: start, end_date: end, page_size: 1000,
  };
  const attrs = ['ad_name', 'adgroup_id', 'adgroup_name', 'campaign_id', 'campaign_name'];
  let list, rows = 0;
  try { list = await getAll('report/integrated/get/', { ...base, metrics: ['spend', 'impressions', 'clicks', 'complete_payment', ...attrs] }, { token }); }
  catch { list = await getAll('report/integrated/get/', { ...base, metrics: ['spend', 'impressions', 'clicks', ...attrs] }, { token }); }
  for (const r of list) {
    const m = r.metrics || {}, d = r.dimensions || {};
    if (!d.ad_id) continue;
    if (m.adgroup_id) groups.add(String(m.adgroup_id));
    await q(`INSERT INTO ad_spend_daily(ad_id, day, workspace_id, advertiser_id, adgroup_id, campaign_id, ad_name, adgroup_name, campaign_name, spend, impressions, clicks, conversions, read_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13, now())
             ON CONFLICT (workspace_id, ad_id, day) DO UPDATE SET
               spend = GREATEST(ad_spend_daily.spend, EXCLUDED.spend), impressions = GREATEST(ad_spend_daily.impressions, EXCLUDED.impressions),
               clicks = GREATEST(ad_spend_daily.clicks, EXCLUDED.clicks), conversions = GREATEST(ad_spend_daily.conversions, EXCLUDED.conversions),
               adgroup_id = COALESCE(EXCLUDED.adgroup_id, ad_spend_daily.adgroup_id), campaign_id = COALESCE(EXCLUDED.campaign_id, ad_spend_daily.campaign_id),
               ad_name = COALESCE(EXCLUDED.ad_name, ad_spend_daily.ad_name), adgroup_name = COALESCE(EXCLUDED.adgroup_name, ad_spend_daily.adgroup_name),
               campaign_name = COALESCE(EXCLUDED.campaign_name, ad_spend_daily.campaign_name), read_at = now()`,
    [String(d.ad_id), String(d.stat_time_day).slice(0, 10), ws(), acc.advertiser_id, m.adgroup_id ? String(m.adgroup_id) : null, m.campaign_id ? String(m.campaign_id) : null,
      m.ad_name || null, m.adgroup_name || null, m.campaign_name || null, Number(m.spend) || 0, Number(m.impressions) || 0, Number(m.clicks) || 0, Number(m.complete_payment) || 0]);
    rows++;
  }
  return rows;
}

// Status dos anúncios dos conjuntos lidos: rota Smart+ e antiga, juntas pelo ID (até 100 conjuntos por chamada)
async function readAdStatus(acc, token, groups) {
  let ads = 0;
  for (const part of chunk([...groups], 100)) {
    const byId = new Map(); let ok = 0, lastErr = null;
    for (const path of ['smart_plus/ad/get/', 'ad/get/']) {
      try { for (const a of await getAll(path, { advertiser_id: acc.advertiser_id, filtering: { adgroup_ids: part } }, { token })) { const k = adIdOf(a); if (k) byId.set(k, { ...a, ...(byId.get(k) || {}) }); } ok++; }
      catch (e) { lastErr = e; }
    }
    if (!ok && lastErr) throw lastErr;
    for (const [k, a] of byId) {
      await q(`INSERT INTO ads(ad_id, workspace_id, advertiser_id, adgroup_id, campaign_id, name, status, secondary_status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
               ON CONFLICT (workspace_id, ad_id) DO UPDATE SET adgroup_id = COALESCE(EXCLUDED.adgroup_id, ads.adgroup_id), campaign_id = COALESCE(EXCLUDED.campaign_id, ads.campaign_id),
                 name = COALESCE(EXCLUDED.name, ads.name), status = COALESCE(EXCLUDED.status, ads.status), secondary_status = EXCLUDED.secondary_status, updated_at = now()`,
      [k, ws(), acc.advertiser_id, a.adgroup_id ? String(a.adgroup_id) : null, a.campaign_id ? String(a.campaign_id) : null, a.ad_name || null, a.operation_status || null, a.secondary_status || null]);
      ads++;
    }
  }
  return ads;
}

// Recuperação única: o gasto por anúncio dos últimos 30 dias de cada conta (antes só se lia dali para frente). Roda no worker,
// poucas contas por vez, em pedaços de 10 dias, um pedido de cada vez (o cliente da API segura o limite de QPS entre processos).
// Marca a conta quando termina; erro tenta de novo na próxima rodada, até 5 vezes.
export const AD_BACKFILL_DAYS = 30, AD_BACKFILL_CHUNK = 10, AD_BACKFILL_TRIES = 5;
export async function backfillAds({ limit = 3 } = {}) {
  const accounts = await all(`SELECT a.* FROM accounts a JOIN connections c ON c.id = a.connection_id AND NOT c.revoked
    WHERE a.workspace_id=$1 AND a.enabled AND a.ad_backfill_at IS NULL AND a.ad_backfill_tries < $2 ORDER BY a.advertiser_id LIMIT $3`, [ws(), AD_BACKFILL_TRIES, limit]);
  let rows = 0, ads = 0, done = 0, errors = 0;
  for (const acc of accounts) {
    try {
      const token = await tokenOf(acc.connection_id);
      const groups = new Set();
      for (let back = AD_BACKFILL_DAYS - 1; back >= 0; back -= AD_BACKFILL_CHUNK) {
        const start = dayIn(acc.timezone, new Date(Date.now() - back * 864e5));
        const end = dayIn(acc.timezone, new Date(Date.now() - Math.max(0, back - AD_BACKFILL_CHUNK + 1) * 864e5));
        rows += await readAdReport(acc, token, start, end, groups);
      }
      ads += await readAdStatus(acc, token, groups);
      await q('UPDATE accounts SET ad_backfill_at = now() WHERE workspace_id=$1 AND advertiser_id=$2', [ws(), acc.advertiser_id]);
      done++;
    } catch (e) {
      errors++;
      await q('UPDATE accounts SET ad_backfill_tries = ad_backfill_tries + 1 WHERE workspace_id=$1 AND advertiser_id=$2', [ws(), acc.advertiser_id]);
      await logEvent('warn', 'anuncios', `${acc.name}: recuperação dos últimos ${AD_BACKFILL_DAYS} dias por anúncio falhou: ${e.message}`, 'anuncios.erro', { account: acc.name, advertiser_id: acc.advertiser_id });
    }
  }
  return { rows, ads, done, errors, accounts: accounts.length };
}

export { chunk };
