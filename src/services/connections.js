// Autorização (OAuth) e contas. Cada autorização vira uma conexão nova; nunca sobrescreve a anterior.
import { config, tiktokReady } from '../config.js';
import { q, one, all, logEvent } from '../db.js';
import { encrypt, decrypt } from '../crypto.js';
import { get, post, getAll } from '../tiktok/client.js';
import { chunk } from '../util.js';
import { ws } from '../tenant.js';
import { room } from './plans.js';

export function authUrl(state) {
  const u = new URL(config.tiktok.authUrl);
  u.searchParams.set('app_id', config.tiktok.appId);
  u.searchParams.set('state', state);
  u.searchParams.set('redirect_uri', `${config.publicUrl}/tiktok/business/callback`);
  return u.toString();
}

// reconnect = id de uma conexão do espaço: troca o token dela (mesmo nome e mesmas contas) em vez de criar outra
export async function exchangeCode(authCode, { reconnect } = {}) {
  if (!tiktokReady()) throw new Error('TIKTOK_APP_ID e TIKTOK_APP_SECRET não configurados');
  const data = await post('oauth2/access_token/', { app_id: config.tiktok.appId, secret: config.tiktok.appSecret, auth_code: authCode }, { retries: 1 });
  if (!data.access_token) throw new Error('o TikTok não devolveu o token');
  const old = reconnect ? await one('SELECT id FROM connections WHERE workspace_id=$2 AND id=$1', [Number(reconnect) || 0, ws()]) : null;
  if (old) {
    await q(`UPDATE connections SET token_enc=$2, scope=$3, revoked=false, last_error=NULL WHERE workspace_id=$4 AND id=$1`,
      [old.id, encrypt(data.access_token), JSON.stringify(data.scope || null), ws()]);
    await logEvent('info', 'conexoes', `conexão #${old.id} reconectada (${(data.advertiser_ids || []).length} contas)`, 'conexao.reconectada', { connection_id: old.id, accounts: (data.advertiser_ids || []).length });
    await syncConnection(old.id, { force: true });
    return old.id;
  }
  const conn = await one('INSERT INTO connections(label, token_enc, scope, workspace_id) VALUES ($1, $2, $3, $4) RETURNING id',
    [`Conexão de ${new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`, encrypt(data.access_token), JSON.stringify(data.scope || null), ws()]);
  await logEvent('info', 'conexoes', `nova conexão #${conn.id} (${(data.advertiser_ids || []).length} contas)`, 'conexao.nova', { connection_id: conn.id, accounts: (data.advertiser_ids || []).length });
  await syncConnection(conn.id, { force: true });
  return conn.id;
}

export async function tokenOf(connectionId) {
  const c = await one('SELECT token_enc, revoked FROM connections WHERE workspace_id=$2 AND id = $1', [connectionId, ws()]);
  if (!c || c.revoked) throw new Error(`conexão ${connectionId} indisponível`);
  return decrypt(c.token_enc);
}

// Token da conta: pela conexão que alcança a conta
export async function tokenForAccount(advertiserId) {
  const a = await one('SELECT connection_id FROM accounts WHERE workspace_id=$2 AND advertiser_id = $1', [advertiserId, ws()]);
  if (!a?.connection_id) throw new Error(`conta ${advertiserId} sem conexão`);
  return tokenOf(a.connection_id);
}

const syncing = new Map(); // chave: espaço:conexão
// Lê BCs, contas de cada BC e dados das contas. Cache de 10 min (não chamar a cada requisição).
export async function syncConnection(connectionId, { force = false } = {}) {
  const c = await one('SELECT id, last_ok_at FROM connections WHERE workspace_id=$2 AND id = $1 AND NOT revoked', [connectionId, ws()]);
  if (!c) return;
  if (!force && c.last_ok_at && Date.now() - new Date(c.last_ok_at) < 10 * 60000) return;
  const sk = `${ws()}:${connectionId}`;
  if (syncing.has(sk)) return syncing.get(sk);
  const p = (async () => {
    const token = await tokenOf(connectionId);
    try {
      const adv = await get('oauth2/advertiser/get/', { app_id: config.tiktok.appId, secret: config.tiktok.appSecret }, { token });
      const reachable = new Map((adv.list || []).map((a) => [String(a.advertiser_id), a.advertiser_name]));
      const bcData = await get('bc/get/', {}, { token }).catch(() => ({ list: [] }));
      const owner = new Map();
      for (const bc of bcData.list || []) {
        const bcId = String(bc.bc_info?.bc_id || bc.bc_id);
        // BC já ligado a outro cliente fica com ele (não troca de dono)
        await q(`INSERT INTO bcs(bc_id, name, connection_id, workspace_id) VALUES ($1,$2,$3,$4)
                 ON CONFLICT (bc_id) DO UPDATE SET name = $2, connection_id = $3, removed = false, updated_at = now() WHERE bcs.workspace_id = $4`,
        [bcId, bc.bc_info?.name || bc.name || bcId, connectionId, ws()]);
        const assets = await getAll('bc/asset/get/', { bc_id: bcId, asset_type: 'ADVERTISER', page_size: 50 }, { token })
          .catch(async (e) => { await logEvent('warn', 'conexoes', `contas do BC ${bcId} não vieram (${e.message}); uso o BC dono de cada conta`, 'conexao.bc_sem_contas', { bc_id: bcId }); return []; });
        for (const a of assets) owner.set(String(a.asset_id), bcId);
      }
      const ids = [...new Set([...reachable.keys(), ...owner.keys()])];
      // contas novas entram ligadas até o limite do plano; as demais entram desligadas
      const known = new Set((await all('SELECT advertiser_id FROM accounts WHERE workspace_id=$1', [ws()])).map((r) => r.advertiser_id));
      let free = await room('accounts'), skipped = 0, taken = 0;
      for (const part of chunk(ids, 100)) {
        const info = await get('advertiser/info/', { advertiser_ids: part }, { token });
        for (const a of info.list || info || []) {
          const id = String(a.advertiser_id);
          const isNew = !known.has(id);
          const enabled = !isNew || free > 0;
          const r = await q(`INSERT INTO accounts(advertiser_id, name, bc_id, connection_id, currency, timezone, status, balance, workspace_id, enabled)
                   VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
                   ON CONFLICT (advertiser_id) DO UPDATE SET name=$2, bc_id=COALESCE($3, accounts.bc_id), connection_id=$4,
                     currency=$5, timezone=$6, status=$7, balance=COALESCE($8, accounts.balance), updated_at=now()
                   WHERE accounts.workspace_id = $9`,
          [id, a.name || reachable.get(id) || id, owner.get(id) || (a.owner_bc_id ? String(a.owner_bc_id) : null), connectionId, a.currency, a.timezone || a.display_timezone, a.status, a.balance ?? null, ws(), enabled]);
          if (!r.rowCount) taken++;
          else if (isNew) { known.add(id); if (enabled) free--; else skipped++; }
        }
      }
      if (skipped) await logEvent('warn', 'conexoes', `${skipped} conta(s) nova(s) entraram desligadas: o plano chegou ao limite de contas ativas`, 'conexao.limite_contas', { accounts: skipped });
      if (taken) await logEvent('warn', 'conexoes', `${taken} conta(s) já estão ligadas a outro cliente do console e não foram importadas`, 'conexao.contas_de_outro', { accounts: taken });
      await q('UPDATE connections SET last_ok_at = now(), last_error = NULL WHERE workspace_id=$2 AND id = $1', [connectionId, ws()]);
    } catch (e) {
      await q('UPDATE connections SET last_error = $2 WHERE workspace_id=$3 AND id = $1', [connectionId, e.message, ws()]);
      await logEvent('error', 'conexoes', `conexão #${connectionId}: ${e.message}`, 'conexao.erro', { connection_id: connectionId, tiktok_code: e.code ?? null });
      throw e;
    }
  })().finally(() => syncing.delete(sk));
  syncing.set(sk, p);
  return p;
}

export async function syncAll(opts) {
  for (const c of await all('SELECT id FROM connections WHERE workspace_id=$1 AND NOT revoked ORDER BY id', [ws()])) {
    await syncConnection(c.id, opts).catch(() => {});
  }
}

// Só STATUS_ENABLE está ativa. Atenção: STATUS_LIMIT = conta SUSPENSA (não é "sem limite").
export const isActive = (status) => status === 'STATUS_ENABLE';
