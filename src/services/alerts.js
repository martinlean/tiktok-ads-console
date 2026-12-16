// Alertas periódicos: contas suspensas, muitas vendas sem UTM, erros de leitura.
import { all, one, getSetting, setSetting } from '../db.js';
import { notify } from './telegram.js';
import { ws } from '../tenant.js';

export async function checkAlerts() {
  const state = await getSetting('alerts_state', {});
  const out = [];
  const suspended = await all(`SELECT advertiser_id, name, status FROM accounts WHERE workspace_id=$1 AND enabled AND status = 'STATUS_LIMIT'`, [ws()]);
  for (const a of suspended) {
    if (state[`susp:${a.advertiser_id}`]) continue;
    state[`susp:${a.advertiser_id}`] = Date.now();
    out.push(`🚫 Conta suspensa (STATUS_LIMIT): ${a.name}`);
  }
  const today = await one(`SELECT count(*) FILTER (WHERE adgroup_id IS NULL)::int AS sem, count(*)::int AS total
    FROM sales WHERE workspace_id=$1 AND status='approved' AND NOT is_test AND sold_at > now() - interval '24 hours'`, [ws()]);
  const key = `noutm:${new Date().toISOString().slice(0, 10)}`;
  if (today.total >= 5 && today.sem / today.total > 0.3 && !state[key]) {
    state[key] = Date.now();
    out.push(`⚠️ ${today.sem} de ${today.total} vendas nas últimas 24 h chegaram sem UTM do anúncio. Confira os links e o checkout.`);
  }
  const errs = await one(`SELECT count(*)::int AS n FROM events_log WHERE workspace_id=$1 AND level='error' AND source IN ('gasto','conexoes') AND at > now() - interval '15 minutes'`, [ws()]);
  const ekey = `readerr:${Math.floor(Date.now() / 3600e3)}`;
  if (errs.n >= 3 && !state[ekey]) { state[ekey] = Date.now(); out.push(`❗ ${errs.n} erros de leitura do TikTok nos últimos 15 min. Veja Ajustes → Registro.`); }
  for (const msg of out) await notify(msg);
  // limpa chaves antigas
  for (const k of Object.keys(state)) if (Date.now() - state[k] > 7 * 864e5) delete state[k];
  await setSetting('alerts_state', state);
  return out;
}
