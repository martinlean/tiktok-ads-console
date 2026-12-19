// Números da Meta no painel: gasto por conjunto e por anúncio (Insights) e situação de campanhas, conjuntos e anúncios.
// Grava nas mesmas tabelas do TikTok (spend_daily, ad_spend_daily, campaigns, adgroups, ads); a conta da Meta começa
// com "act_", o que separa as plataformas. Situação: ACTIVE → ENABLE, o resto → DISABLE (o mesmo vocabulário do TikTok).
// Mesma regra do TikTok: uma leitura nova nunca diminui um gasto já confirmado. Campos marcados CONFERIR.
import { q, all, logEvent } from '../db.js';
import { mgetAll } from '../meta/client.js';
import { metaToken, metaActive } from './meta.js';
import { dayIn } from '../util.js';
import { ws } from '../tenant.js';

const st = (s) => (String(s || '').toUpperCase() === 'ACTIVE' ? 'ENABLE' : 'DISABLE');
const money = (cents) => (cents === undefined || cents === null || cents === '' || Number(cents) <= 0 ? null : Number(cents) / 100);
// compras do pixel nas ações da Meta (CONFERIR nomes no 1º teste real)
const PURCHASE = new Set(['offsite_conversion.fb_pixel_purchase', 'purchase', 'omni_purchase']);
const purchases = (actions) => Math.max(0, ...((actions || []).filter((a) => PURCHASE.has(a.action_type)).map((a) => Number(a.value) || 0)), 0);

async function metaAccounts({ onlySpending = false, days = 1 } = {}) {
  const rows = await all(`SELECT a.* FROM meta_accounts a JOIN meta_connections c ON c.id = a.connection_id AND NOT c.revoked WHERE a.workspace_id=$1 AND a.enabled
    ${onlySpending ? `AND EXISTS (SELECT 1 FROM spend_daily s WHERE s.workspace_id = a.workspace_id AND s.advertiser_id = a.account_id AND s.day >= CURRENT_DATE - ($2::int + 1) AND s.spend > 0)` : ''}`, onlySpending ? [ws(), days] : [ws()]);
  return rows.filter((a) => metaActive(a) || Number(a.status) === 1);
}
const range = (acc, days) => ({ since: dayIn(acc.timezone, new Date(Date.now() - (days - 1) * 864e5)), until: dayIn(acc.timezone) });

// Gasto por conjunto e dia (fuso da conta)
export async function syncMetaSpend({ days = 1 } = {}) {
  let rows = 0, errors = 0;
  const accs = await metaAccounts();
  for (const acc of accs) {
    try {
      const token = await metaToken(acc.connection_id);
      const list = await mgetAll(`${acc.account_id}/insights`, { level: 'adset', time_range: range(acc, days), time_increment: 1,
        fields: 'adset_id,adset_name,campaign_id,campaign_name,spend,impressions,clicks,actions,date_start' }, { token }, 5000);
      for (const r of list) {
        await q(`INSERT INTO spend_daily(adgroup_id, day, advertiser_id, campaign_id, campaign_name, adgroup_name, spend, impressions, clicks, conversions, read_at, workspace_id)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, now(), $11)
                 ON CONFLICT (adgroup_id, day) DO UPDATE SET
                   spend = GREATEST(spend_daily.spend, EXCLUDED.spend), impressions = GREATEST(spend_daily.impressions, EXCLUDED.impressions),
                   clicks = GREATEST(spend_daily.clicks, EXCLUDED.clicks), conversions = GREATEST(spend_daily.conversions, EXCLUDED.conversions),
                   campaign_id = EXCLUDED.campaign_id, campaign_name = EXCLUDED.campaign_name, adgroup_name = EXCLUDED.adgroup_name, read_at = now()
                 WHERE spend_daily.workspace_id = EXCLUDED.workspace_id`,
        [String(r.adset_id), String(r.date_start).slice(0, 10), acc.account_id, r.campaign_id ? String(r.campaign_id) : null, r.campaign_name || null, r.adset_name || null,
          Number(r.spend) || 0, Number(r.impressions) || 0, Number(r.clicks) || 0, purchases(r.actions), ws()]);
        rows++;
      }
    } catch (e) {
      errors++;
      await logEvent('error', 'gasto', `${acc.name} (Meta): ${e.message}`, 'gasto.erro', { account: acc.name, advertiser_id: acc.account_id, platform: 'meta', meta_code: e.code ?? null });
    }
  }
  return { rows, errors, accounts: accs.length };
}

// Situação e orçamento de campanhas e conjuntos
export async function syncMetaAdgroups() {
  for (const acc of await metaAccounts()) {
    try {
      const token = await metaToken(acc.connection_id);
      const camps = await mgetAll(`${acc.account_id}/campaigns`, { fields: 'id,name,status,effective_status,daily_budget' }, { token }, 5000);
      for (const c of camps) {
        await q(`INSERT INTO campaigns(campaign_id, advertiser_id, name, status, budget, budget_mode, cbo, workspace_id) VALUES ($1,$2,$3,$4,$5,'BUDGET_MODE_DAY',$6,$7)
                 ON CONFLICT (campaign_id) DO UPDATE SET name=$3, status=$4, budget=$5, cbo=$6, updated_at=now() WHERE campaigns.workspace_id = $7`,
        [String(c.id), acc.account_id, c.name, st(c.status), money(c.daily_budget), money(c.daily_budget) != null, ws()]);
      }
      const sets = await mgetAll(`${acc.account_id}/adsets`, { fields: 'id,name,campaign_id,status,daily_budget' }, { token }, 5000);
      for (const g of sets) {
        await q(`INSERT INTO adgroups(adgroup_id, advertiser_id, campaign_id, name, status, budget, budget_mode, workspace_id) VALUES ($1,$2,$3,$4,$5,$6,'BUDGET_MODE_DAY',$7)
                 ON CONFLICT (adgroup_id) DO UPDATE SET status=$5, name=$4, campaign_id=$3, budget=$6, updated_at=now(),
                   paused_by_rule = CASE WHEN $5 = 'ENABLE' THEN false ELSE adgroups.paused_by_rule END
                 WHERE adgroups.workspace_id = $7`,
        [String(g.id), acc.account_id, String(g.campaign_id), g.name, st(g.status), money(g.daily_budget), ws()]);
      }
    } catch (e) { await logEvent('warn', 'conjuntos', `${acc.name} (Meta): ${e.message}`, 'conjuntos.erro', { account: acc.name, advertiser_id: acc.account_id, platform: 'meta' }); }
  }
}

// Gasto e situação por anúncio (só contas que gastaram nos últimos dias, como no TikTok)
export async function syncMetaAds({ days = 1 } = {}) {
  let rows = 0, ads = 0, errors = 0;
  const accs = await metaAccounts({ onlySpending: true, days });
  for (const acc of accs) {
    try {
      const token = await metaToken(acc.connection_id);
      const list = await mgetAll(`${acc.account_id}/insights`, { level: 'ad', time_range: range(acc, days), time_increment: 1,
        fields: 'ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,spend,impressions,clicks,actions,date_start' }, { token }, 20000);
      for (const r of list) {
        await q(`INSERT INTO ad_spend_daily(ad_id, day, workspace_id, advertiser_id, adgroup_id, campaign_id, ad_name, adgroup_name, campaign_name, spend, impressions, clicks, conversions, read_at)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13, now())
                 ON CONFLICT (workspace_id, ad_id, day) DO UPDATE SET spend = GREATEST(ad_spend_daily.spend, EXCLUDED.spend), impressions = GREATEST(ad_spend_daily.impressions, EXCLUDED.impressions),
                   clicks = GREATEST(ad_spend_daily.clicks, EXCLUDED.clicks), conversions = GREATEST(ad_spend_daily.conversions, EXCLUDED.conversions),
                   ad_name = EXCLUDED.ad_name, adgroup_name = EXCLUDED.adgroup_name, campaign_name = EXCLUDED.campaign_name, read_at = now()`,
        [String(r.ad_id), String(r.date_start).slice(0, 10), ws(), acc.account_id, String(r.adset_id), String(r.campaign_id), r.ad_name || null, r.adset_name || null, r.campaign_name || null,
          Number(r.spend) || 0, Number(r.impressions) || 0, Number(r.clicks) || 0, purchases(r.actions)]);
        rows++;
      }
      const status = await mgetAll(`${acc.account_id}/ads`, { fields: 'id,name,adset_id,campaign_id,status,effective_status' }, { token }, 20000);
      for (const a of status) {
        await q(`INSERT INTO ads(ad_id, workspace_id, advertiser_id, adgroup_id, campaign_id, name, status, secondary_status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
                 ON CONFLICT (workspace_id, ad_id) DO UPDATE SET name=$6, status=$7, secondary_status=$8, adgroup_id=$4, campaign_id=$5, updated_at=now()`,
        [String(a.id), ws(), acc.account_id, String(a.adset_id), String(a.campaign_id), a.name, st(a.status), a.effective_status || null]);
        ads++;
      }
    } catch (e) { errors++; await logEvent('warn', 'anuncios', `${acc.name} (Meta): ${e.message}`, 'anuncios.erro', { account: acc.name, advertiser_id: acc.account_id, platform: 'meta' }); }
  }
  return { rows, ads, errors, accounts: accs.length };
}
