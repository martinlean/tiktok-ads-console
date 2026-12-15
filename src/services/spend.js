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

// Status atual dos conjuntos (ativo/pausado) das contas ativas
export async function syncAdgroups() {
  const accounts = await all(`SELECT a.* FROM accounts a JOIN connections c ON c.id = a.connection_id AND NOT c.revoked WHERE a.workspace_id=$1 AND a.enabled AND a.status = 'STATUS_ENABLE'`, [ws()]);
  for (const acc of accounts) {
    try {
      const token = await tokenOf(acc.connection_id);
      const list = await getAll('adgroup/get/', { advertiser_id: acc.advertiser_id, fields: ['adgroup_id', 'adgroup_name', 'campaign_id', 'operation_status'] }, { token });
      for (const g of list) {
        await q(`INSERT INTO adgroups(adgroup_id, advertiser_id, campaign_id, name, status, workspace_id) VALUES ($1,$2,$3,$4,$5,$6)
                 ON CONFLICT (adgroup_id) DO UPDATE SET status=$5, name=$4, campaign_id=$3, updated_at=now(),
                   paused_by_rule = CASE WHEN $5 = 'ENABLE' THEN false ELSE adgroups.paused_by_rule END
                 WHERE adgroups.workspace_id = $6`,
        [String(g.adgroup_id), acc.advertiser_id, String(g.campaign_id), g.adgroup_name, g.operation_status, ws()]);
      }
    } catch (e) { await logEvent('warn', 'conjuntos', `${acc.name}: ${e.message}`); }
  }
}

export { chunk };
