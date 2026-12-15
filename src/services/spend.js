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
      await logEvent('error', 'gasto', `${acc.name}: ${e.message}`);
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
    } catch (e) { await logEvent('warn', 'conjuntos', `${acc.name}: ${e.message}`); }
  }
}

export { chunk };
