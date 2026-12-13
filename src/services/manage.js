// Gestão do que já está no ar: ligar/pausar campanha, conjunto ou anúncio (o painel e o MCP usam isto).
import { q, logEvent } from '../db.js';
import { post } from '../tiktok/client.js';
import { tokenForAccount } from './connections.js';
import { chunk } from '../util.js';

const LEVELS = { campaign: 'campaign_ids', adgroup: 'adgroup_ids', ad: 'ad_ids' };

export async function setStatus({ advertiser_id, level, ids, status, smart = false }) {
  if (!LEVELS[level]) throw Object.assign(new Error('level precisa ser campaign, adgroup ou ad'), { status: 400 });
  const op = String(status || '').toUpperCase();
  if (!['ENABLE', 'DISABLE'].includes(op)) throw Object.assign(new Error('status precisa ser ENABLE (ligar) ou DISABLE (pausar)'), { status: 400 });
  const list = [...new Set((Array.isArray(ids) ? ids : String(ids || '').split(/[\s,]+/)).map(String).filter(Boolean))];
  if (!advertiser_id || !list.length) throw Object.assign(new Error('informe advertiser_id e ao menos um ID'), { status: 400 });
  const token = await tokenForAccount(String(advertiser_id));
  for (const part of chunk(list, 20)) {
    await post(`${smart ? 'smart_plus/' : ''}${level}/status/update/`, { advertiser_id: String(advertiser_id), [LEVELS[level]]: part, operation_status: op }, { token });
  }
  if (level === 'adgroup') await q(`UPDATE adgroups SET status=$2, paused_by_rule = CASE WHEN $2='ENABLE' THEN false ELSE paused_by_rule END, updated_at=now() WHERE adgroup_id = ANY($1)`, [list, op]);
  await logEvent('info', 'gestao', `${op === 'ENABLE' ? 'ligado' : 'pausado'} manualmente: ${list.length} ${level}(s) na conta ${advertiser_id}`);
  return { ok: true, level, status: op, count: list.length };
}
