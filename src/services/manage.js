// Gestão do que já está no ar: ligar/pausar campanha, conjunto ou anúncio (o painel e o MCP usam isto).
import { q, logEvent } from '../db.js';
import { post } from '../tiktok/client.js';
import { tokenForAccount } from './connections.js';
import { chunk } from '../util.js';
import { ws } from '../tenant.js';

const LEVELS = { campaign: 'campaign_ids', adgroup: 'adgroup_ids', ad: 'ad_ids' };
const SMART_LEVELS = { campaign: 'campaign_ids', adgroup: 'adgroup_ids', ad: 'smart_plus_ad_ids' };

/**
 * Liga/pausa pela rota do Smart+ (tudo o que o console cria desde a mudança de 2027). Se o TikTok recusar
 * (objeto criado no fluxo manual antigo ou à mão), tenta a rota antiga. smart=false força a rota antiga primeiro.
 */
export async function updateStatus({ advertiserId, level, ids, op, token, smart = true }) {
  const smartCall = () => post(`smart_plus/${level}/status/update/`, { advertiser_id: advertiserId, [SMART_LEVELS[level]]: ids, operation_status: op }, { token });
  const legacyCall = () => post(`${level}/status/update/`, { advertiser_id: advertiserId, [LEVELS[level]]: ids, operation_status: op }, { token });
  const [first, second] = smart ? [smartCall, legacyCall] : [legacyCall, smartCall];
  try { return await first(); } catch (e) {
    if (e.temporary) throw e;
    try { return await second(); } catch { throw e; }
  }
}

// Recusa do TikTok (valor mínimo, objeto de outro tipo...) chega ao usuário com o motivo, não como erro interno
const refused = (e) => Object.assign(new Error(`o TikTok recusou: ${String(e.message || e).replace(/^TikTok \d+:\s*/, '')}`), { status: 400 });

/**
 * Orçamento de uma campanha (quando o orçamento é dela) ou de um conjunto. Rota Smart+ primeiro
 * (smart_plus/campaign|adgroup/update/), a antiga se o TikTok recusar.
 */
export async function setBudget({ advertiser_id, level, id, budget }) {
  if (!['campaign', 'adgroup'].includes(level)) throw Object.assign(new Error('level precisa ser campaign ou adgroup'), { status: 400 });
  const value = Math.round(Number(String(budget ?? '').replace(',', '.')) * 100) / 100;
  if (!(value > 0)) throw Object.assign(new Error('informe um orçamento maior que zero'), { status: 400 });
  if (value > 1e7) throw Object.assign(new Error('orçamento alto demais: confira o valor'), { status: 400 });
  if (!advertiser_id || !id) throw Object.assign(new Error('informe advertiser_id e o ID'), { status: 400 });
  const adv = String(advertiser_id), oid = String(id);
  const own = level === 'campaign'
    ? await q('SELECT 1 FROM spend_daily WHERE workspace_id=$1 AND advertiser_id=$2 AND campaign_id=$3 UNION SELECT 1 FROM campaigns WHERE workspace_id=$1 AND advertiser_id=$2 AND campaign_id=$3 LIMIT 1', [ws(), adv, oid])
    : await q('SELECT 1 FROM adgroups WHERE workspace_id=$1 AND advertiser_id=$2 AND adgroup_id=$3 UNION SELECT 1 FROM spend_daily WHERE workspace_id=$1 AND advertiser_id=$2 AND adgroup_id=$3 LIMIT 1', [ws(), adv, oid]);
  if (!own.rowCount) throw Object.assign(new Error(`${level === 'campaign' ? 'campanha' : 'conjunto'} não encontrado nas suas contas`), { status: 404 });
  const token = await tokenForAccount(adv);
  const calls = level === 'campaign'
    ? [() => post('smart_plus/campaign/update/', { advertiser_id: adv, campaign_id: oid, budget: value }, { token }),
       () => post('campaign/update/', { advertiser_id: adv, campaign_id: oid, budget: value }, { token })]
    : [() => post('smart_plus/adgroup/update/', { advertiser_id: adv, adgroup_id: oid, budget: value }, { token }),
       () => post('adgroup/budget/update/', { advertiser_id: adv, budget: [{ adgroup_id: oid, budget: value }] }, { token })];
  try { await calls[0](); } catch (e) {
    if (e.temporary) throw e;
    try { await calls[1](); } catch { throw refused(e); }
  }
  if (level === 'campaign') await q('UPDATE campaigns SET budget=$3, updated_at=now() WHERE workspace_id=$1 AND campaign_id=$2', [ws(), oid, value]);
  else await q('UPDATE adgroups SET budget=$3, updated_at=now() WHERE workspace_id=$1 AND adgroup_id=$2', [ws(), oid, value]);
  await logEvent('info', 'gestao', `orçamento ${level === 'campaign' ? 'da campanha' : 'do conjunto'} ${oid} mudou para ${value.toFixed(2)} na conta ${adv}`);
  return { ok: true, level, id: oid, budget: value };
}

export async function setStatus({ advertiser_id, level, ids, status, smart = true }) {
  if (!LEVELS[level]) throw Object.assign(new Error('level precisa ser campaign, adgroup ou ad'), { status: 400 });
  const op = String(status || '').toUpperCase();
  if (!['ENABLE', 'DISABLE'].includes(op)) throw Object.assign(new Error('status precisa ser ENABLE (ligar) ou DISABLE (pausar)'), { status: 400 });
  const list = [...new Set((Array.isArray(ids) ? ids : String(ids || '').split(/[\s,]+/)).map(String).filter(Boolean))];
  if (!advertiser_id || !list.length) throw Object.assign(new Error('informe advertiser_id e ao menos um ID'), { status: 400 });
  const token = await tokenForAccount(String(advertiser_id));
  for (const part of chunk(list, 20)) {
    try { await updateStatus({ advertiserId: String(advertiser_id), level, ids: part, op, token, smart: smart !== false }); }
    catch (e) { throw e.temporary ? e : refused(e); }
  }
  if (level === 'adgroup') await q(`UPDATE adgroups SET status=$2, paused_by_rule = CASE WHEN $2='ENABLE' THEN false ELSE paused_by_rule END, updated_at=now() WHERE workspace_id=$3 AND adgroup_id = ANY($1)`, [list, op, ws()]);
  await logEvent('info', 'gestao', `${op === 'ENABLE' ? 'ligado' : 'pausado'} manualmente: ${list.length} ${level}(s) na conta ${advertiser_id}`);
  return { ok: true, level, status: op, count: list.length };
}
