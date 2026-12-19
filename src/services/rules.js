// Regra automática (1x por minuto): pausa conjunto com gasto alto e ROI baixo; religa só o que ela mesma pausou.
// Nasce DESLIGADA e em modo "só avisar". Nunca trata erro de fonte como "zero vendas".
import { q, all, one, getSetting, setSetting, logEvent } from '../db.js';
import { updateStatus } from './manage.js';
import { tokenOf } from './connections.js';
import { notify } from './telegram.js';
import { ws } from '../tenant.js';

export const RULE_DEFAULTS = {
  pause_enabled: false, resume_enabled: false, mode: 'notify', // notify = só avisa; act = age no TikTok
  min_spend: 9.6, min_roi: 2, max_actions: 25,
  pause_max_age_min: 120, resume_max_age_min: 5, // idade máxima da leitura de gasto
  wait_after_spend_min: 0, // espera extra para venda atrasada chegar
  fx: {}, // conversão de moeda da venda para a moeda da conta: { "USD:BRL": 5.4 }
  sales_source_ok: true, // desligue se o webhook estiver fora do ar: a regra para de agir
};

function convert(amount, from, to, fx) {
  if (!from || !to || from === to) return amount;
  const rate = fx[`${from}:${to}`] ?? (fx[`${to}:${from}`] ? 1 / fx[`${to}:${from}`] : null);
  return rate ? amount * rate : null;
}

// override: rascunho da tela de Regras (simula antes de salvar)
export async function evaluate(override = {}) {
  const s = { ...(await getSetting('rules', RULE_DEFAULTS)), ...override };
  // Conjunto, gasto de hoje (no fuso da conta) e vendas de hoje pelo ID do conjunto
  const rows = await all(`
    WITH today AS (
      SELECT a.advertiser_id, a.name AS account, a.currency, a.timezone, a.connection_id,
             (now() AT TIME ZONE COALESCE(a.timezone, 'America/Sao_Paulo'))::date AS day
      FROM all_accounts a WHERE a.workspace_id = $1 AND a.enabled)
    SELECT g.adgroup_id, g.name, g.status, g.paused_by_rule, t.advertiser_id, t.account, t.currency, t.connection_id,
           sd.spend, sd.read_at, sd.day,
           extract(epoch FROM now() - sd.read_at) / 60 AS age_min,
           COALESCE((SELECT json_agg(json_build_object('amount', amount, 'currency', currency)) FROM sales
                     WHERE workspace_id = $1 AND adgroup_id = g.adgroup_id AND status = 'approved' AND NOT is_test
                       AND (sold_at AT TIME ZONE COALESCE(t.timezone, 'America/Sao_Paulo'))::date = t.day), '[]') AS sales
    FROM adgroups g
    JOIN today t ON t.advertiser_id = g.advertiser_id
    JOIN spend_daily sd ON sd.adgroup_id = g.adgroup_id AND sd.day = t.day
    WHERE g.workspace_id = $1`, [ws()]);
  const decisions = [];
  for (const r of rows) {
    let revenue = 0, unknownFx = false;
    for (const sale of r.sales) {
      const v = convert(Number(sale.amount), sale.currency, r.currency, s.fx || {});
      if (v === null) unknownFx = true; else revenue += v;
    }
    const roi = r.spend > 0 ? revenue / r.spend : null;
    const base = { adgroup_id: r.adgroup_id, advertiser_id: r.advertiser_id, connection_id: r.connection_id, name: r.name, account: r.account, spend: Number(r.spend), sales: r.sales.length, revenue, roi, age: Number(r.age_min) };
    if (unknownFx) { decisions.push({ ...base, action: 'skip', code: 'fx', reason: 'moeda da venda sem taxa de conversão configurada' }); continue; }
    if (r.status === 'ENABLE' && r.spend >= s.min_spend && (roi ?? 0) < s.min_roi) {
      if (base.age > s.pause_max_age_min) decisions.push({ ...base, action: 'skip', code: 'stale', reason: 'gasto lido há mais de 2 h' });
      else decisions.push({ ...base, action: 'pause', code: base.sales ? 'lowroi' : 'nosale', reason: `gasto ${r.spend.toFixed(2)} ≥ ${s.min_spend} e ROI ${(roi ?? 0).toFixed(2)} < ${s.min_roi}` });
    } else if (r.status !== 'ENABLE' && r.paused_by_rule && r.sales.length > 0 && (roi ?? 0) >= s.min_roi) {
      if (base.age > s.resume_max_age_min) decisions.push({ ...base, action: 'skip', code: 'stale', reason: 'gasto lido há mais de 5 min: não religa' });
      else decisions.push({ ...base, action: 'resume', code: 'resume', reason: `venda chegou: ROI ${(roi ?? 0).toFixed(2)} ≥ ${s.min_roi}` });
    }
  }
  const active = rows.filter((r) => r.status === 'ENABLE' || r.paused_by_rule).length;
  return { settings: s, decisions, active };
}

export async function runRules() {
  await setSetting('rules_run', { at: new Date().toISOString() }).catch(() => {}); // "última rodada há X s" na tela de Regras
  const { settings: s, decisions } = await evaluate();
  const todo = decisions.filter((d) => (d.action === 'pause' && s.pause_enabled) || (d.action === 'resume' && s.resume_enabled));
  if (!todo.length) return { acted: 0, decisions };
  if (!s.sales_source_ok) {
    await logEvent('warn', 'regra', 'fonte de vendas marcada como fora do ar: a regra não agiu', 'regra.sem_vendas');
    return { acted: 0, blocked: 'fonte de vendas fora do ar', decisions };
  }
  let acted = 0;
  for (const d of todo.slice(0, s.max_actions)) {
    // Não repetir o mesmo aviso a cada minuto no modo "só avisar"
    if (s.mode !== 'act') {
      const recent = await one(`SELECT 1 FROM rule_actions WHERE workspace_id=$3 AND adgroup_id=$1 AND action=$2 AND mode='notify' AND at > now() - interval '60 minutes'`, [d.adgroup_id, d.action, ws()]);
      if (recent) continue;
    }
    let ok = null, error = null;
    if (s.mode === 'act') {
      try {
        const token = /^act_/.test(d.advertiser_id) ? null : await tokenOf(d.connection_id); // Meta: o updateStatus pega o acesso da conta
        await updateStatus({ advertiserId: d.advertiser_id, level: 'adgroup', ids: [d.adgroup_id], op: d.action === 'pause' ? 'DISABLE' : 'ENABLE', token });
        // Só marca depois do code 0
        await q('UPDATE adgroups SET status=$2, paused_by_rule=$3, updated_at=now() WHERE workspace_id=$4 AND adgroup_id=$1', [d.adgroup_id, d.action === 'pause' ? 'DISABLE' : 'ENABLE', d.action === 'pause', ws()]);
        ok = true;
      } catch (e) { ok = false; error = e.message; }
    }
    await q(`INSERT INTO rule_actions(adgroup_id, advertiser_id, action, mode, spend, sales, revenue, roi, reason, ok, error, workspace_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [d.adgroup_id, d.advertiser_id, d.action, s.mode, d.spend, d.sales, d.revenue, d.roi, d.reason, ok, error, ws()]);
    const verb = d.action === 'pause' ? 'Pausar' : 'Religar';
    await notify(`${s.mode === 'act' ? (ok ? (d.action === 'pause' ? '⏸ Pausado' : '▶️ Religado') : '❌ Falhou') : `👀 ${verb} (só aviso)`}: ${d.name}\nConta: ${d.account}\nGasto ${d.spend.toFixed(2)} · vendas ${d.sales} · ROI ${(d.roi ?? 0).toFixed(2)}\n${d.reason}${error ? `\nErro: ${error}` : ''}`);
    acted++;
  }
  return { acted, decisions };
}
