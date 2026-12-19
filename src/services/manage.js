// Gestão do que já está no ar: ligar/pausar campanha, conjunto ou anúncio (o painel e o MCP usam isto).
import { q, all, one, logEvent } from '../db.js';
import { post } from '../tiktok/client.js';
import { tokenForAccount } from './connections.js';
import { metaTokenForAccount } from './meta.js';
import { mpost } from '../meta/client.js';
// conta da Meta começa com act_: liga, pausa e muda orçamento pela Graph API
export const isMetaAcc = (adv) => /^act_/.test(String(adv || ''));
import { chunk } from '../util.js';
import { ws } from '../tenant.js';

// Nome legível para o registro de atividade (o painel mostra a frase, não o ID)
async function namesOf(level, ids, adv) {
  const col = { campaign: 'campaign', adgroup: 'adgroup', ad: 'ad' }[level];
  let names = [];
  if (col !== 'ad') {
    names = (await all(`SELECT DISTINCT ON (id) id, name FROM (SELECT ${col}_id AS id, name FROM ${col === 'campaign' ? 'campaigns' : 'adgroups'} WHERE workspace_id=$1 AND ${col}_id = ANY($2)
      UNION ALL SELECT ${col}_id, ${col}_name FROM spend_daily WHERE workspace_id=$1 AND ${col}_id = ANY($2)) x WHERE name IS NOT NULL ORDER BY id`, [ws(), ids]).catch(() => [])).map((x) => x.name);
  }
  const acc = (await one('SELECT name FROM all_accounts WHERE workspace_id=$1 AND advertiser_id=$2', [ws(), String(adv)]).catch(() => null))?.name || `conta ${adv}`;
  const word = { campaign: ['a campanha', 'campanhas'], adgroup: ['o conjunto', 'conjuntos'], ad: ['o anúncio', 'anúncios'] }[level];
  const what = ids.length === 1 ? `${word[0]} ${names[0] || ids[0]}` : `${ids.length} ${word[1]}${names.length ? ` (${names.slice(0, 3).join(', ')}${names.length > 3 ? '…' : ''})` : ''}`;
  return { what, acc };
}

const LEVELS = { campaign: 'campaign_ids', adgroup: 'adgroup_ids', ad: 'ad_ids' };
const SMART_LEVELS = { campaign: 'campaign_ids', adgroup: 'adgroup_ids', ad: 'smart_plus_ad_ids' };

/**
 * Liga/pausa pela rota do Smart+ (tudo o que o console cria desde a mudança de 2027). Se o TikTok recusar
 * (objeto criado no fluxo manual antigo ou à mão), tenta a rota antiga. smart=false força a rota antiga primeiro.
 */
export async function updateStatus({ advertiserId, level, ids, op, token, smart = true }) {
  if (isMetaAcc(advertiserId)) {
    const t = await metaTokenForAccount(advertiserId);
    for (const id of ids) await mpost(String(id), { status: op === 'ENABLE' ? 'ACTIVE' : 'PAUSED' }, { token: t, retries: 2 });
    return { ok: true };
  }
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
  if (isMetaAcc(adv)) {
    try { await mpost(oid, { daily_budget: Math.round(value * 100) }, { token: await metaTokenForAccount(adv), retries: 1 }); }
    catch (e) { if (e.temporary) throw e; throw Object.assign(new Error(`a Meta recusou: ${String(e.message || e).replace(/^Meta -?[\d?]+:\s*/, '')}`), { status: 400 }); }
  } else {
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
  }
  if (level === 'campaign') await q('UPDATE campaigns SET budget=$3, updated_at=now() WHERE workspace_id=$1 AND campaign_id=$2', [ws(), oid, value]);
  if (level === 'campaign' && isMetaAcc(adv)) await q('UPDATE campaigns SET status=status WHERE campaign_id=$1', [oid]);
  else await q('UPDATE adgroups SET budget=$3, updated_at=now() WHERE workspace_id=$1 AND adgroup_id=$2', [ws(), oid, value]);
  const nm = await namesOf(level, [oid], adv);
  await logEvent('info', 'gestao', `orçamento de ${nm.what.replace(/^(a|o) /, '')} mudou para ${value.toFixed(2).replace('.', ',')} · ${nm.acc}`, 'gestao.orcamento', { what: nm.what, account: nm.acc, value });
  return { ok: true, level, id: oid, budget: value };
}

export async function setStatus({ advertiser_id, level, ids, status, smart = true }) {
  if (!LEVELS[level]) throw Object.assign(new Error('level precisa ser campaign, adgroup ou ad'), { status: 400 });
  const op = String(status || '').toUpperCase();
  if (!['ENABLE', 'DISABLE'].includes(op)) throw Object.assign(new Error('status precisa ser ENABLE (ligar) ou DISABLE (pausar)'), { status: 400 });
  const list = [...new Set((Array.isArray(ids) ? ids : String(ids || '').split(/[\s,]+/)).map(String).filter(Boolean))];
  if (!advertiser_id || !list.length) throw Object.assign(new Error('informe advertiser_id e ao menos um ID'), { status: 400 });
  const token = isMetaAcc(advertiser_id) ? null : await tokenForAccount(String(advertiser_id));
  for (const part of chunk(list, 20)) {
    try { await updateStatus({ advertiserId: String(advertiser_id), level, ids: part, op, token, smart: smart !== false }); }
    catch (e) { throw e.temporary ? e : refused(e); }
  }
  if (level === 'adgroup') await q(`UPDATE adgroups SET status=$2, paused_by_rule = CASE WHEN $2='ENABLE' THEN false ELSE paused_by_rule END, updated_at=now() WHERE workspace_id=$3 AND adgroup_id = ANY($1)`, [list, op, ws()]);
  if (level === 'ad') await q('UPDATE ads SET status=$2, updated_at=now() WHERE workspace_id=$3 AND ad_id = ANY($1)', [list, op, ws()]);
  if (level === 'campaign' && isMetaAcc(advertiser_id)) await q('UPDATE campaigns SET status=$2, updated_at=now() WHERE workspace_id=$3 AND campaign_id = ANY($1)', [list, op, ws()]);
  const nm = await namesOf(level, list, advertiser_id);
  await logEvent('info', 'gestao', `${op === 'ENABLE' ? 'ligou' : 'pausou'} ${nm.what} · ${nm.acc}`, 'gestao.status', { what: nm.what, account: nm.acc, op });
  return { ok: true, level, status: op, count: list.length };
}

/**
 * Orçamento em massa: várias campanhas e conjuntos num pedido só. Cada item tem o próprio resultado
 * (um recusado pelo TikTok não para os outros). items: [{ advertiser_id, level, id, budget }], até 200.
 */
export async function setBudgets(items) {
  if (!Array.isArray(items) || !items.length) throw Object.assign(new Error('informe ao menos um item'), { status: 400 });
  if (items.length > 200) throw Object.assign(new Error('no máximo 200 por vez'), { status: 400 });
  const results = [];
  for (const it of items) {
    const base = { advertiser_id: String(it?.advertiser_id ?? ''), level: it?.level, id: String(it?.id ?? '') };
    try { const r = await setBudget(it || {}); results.push({ ...base, ok: true, budget: r.budget }); }
    catch (e) {
      if (e.temporary) results.push({ ...base, ok: false, error: 'o TikTok pediu para esperar: tente de novo em instantes' });
      else results.push({ ...base, ok: false, error: String(e.message || e) });
    }
  }
  const done = results.filter((r) => r.ok).length;
  return { ok: done, failed: results.length - done, results };
}
