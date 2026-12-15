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

export async function setStatus({ advertiser_id, level, ids, status, smart = true }) {
  if (!LEVELS[level]) throw Object.assign(new Error('level precisa ser campaign, adgroup ou ad'), { status: 400 });
  const op = String(status || '').toUpperCase();
  if (!['ENABLE', 'DISABLE'].includes(op)) throw Object.assign(new Error('status precisa ser ENABLE (ligar) ou DISABLE (pausar)'), { status: 400 });
  const list = [...new Set((Array.isArray(ids) ? ids : String(ids || '').split(/[\s,]+/)).map(String).filter(Boolean))];
  if (!advertiser_id || !list.length) throw Object.assign(new Error('informe advertiser_id e ao menos um ID'), { status: 400 });
  const token = await tokenForAccount(String(advertiser_id));
  for (const part of chunk(list, 20)) {
    await updateStatus({ advertiserId: String(advertiser_id), level, ids: part, op, token, smart: smart !== false });
  }
  if (level === 'adgroup') await q(`UPDATE adgroups SET status=$2, paused_by_rule = CASE WHEN $2='ENABLE' THEN false ELSE paused_by_rule END, updated_at=now() WHERE workspace_id=$3 AND adgroup_id = ANY($1)`, [list, op, ws()]);
  await logEvent('info', 'gestao', `${op === 'ENABLE' ? 'ligado' : 'pausado'} manualmente: ${list.length} ${level}(s) na conta ${advertiser_id}`);
  return { ok: true, level, status: op, count: list.length };
}
