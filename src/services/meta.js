// Meta (Facebook e Instagram): conexão por portfólio empresarial (Facebook Login for Business) e leitura dos ativos
// que o cliente liberou: contas de anúncios, Páginas (com o Instagram ligado), pixels e catálogos.
// Campos marcados CONFERIR: validar no primeiro teste real com o app da Meta.
import { config, metaReady } from '../config.js';
import { q, one, all, logEvent } from '../db.js';
import { encrypt, decrypt } from '../crypto.js';
import { mget, mgetAll, MetaError } from '../meta/client.js';
import { ws } from '../tenant.js';

export const metaCallbackUrl = () => `${config.publicUrl}/meta/callback`;

export function metaAuthUrl(state) {
  const u = new URL(`${config.meta.dialogBase}/${config.meta.version}/dialog/oauth`);
  u.searchParams.set('client_id', config.meta.appId);
  u.searchParams.set('redirect_uri', metaCallbackUrl());
  u.searchParams.set('config_id', config.meta.loginConfigId); // a configuração define permissões, ativos e o tipo de token
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('override_default_response_type', 'true');
  u.searchParams.set('state', state);
  return u.toString();
}

// Situação da conta de anúncios, em palavras (account_status da Meta)
export const META_STATUS = { 1: 'ativa', 2: 'desativada pela Meta', 3: 'pagamento pendente', 7: 'em análise de risco', 8: 'acerto pendente', 9: 'em período de carência', 100: 'fechamento pendente', 101: 'fechada', 201: 'ativa', 202: 'fechada' };
export const metaActive = (a) => Number(a?.status) === 1 && a?.has_payment !== false;

// Troca o código do login pelo token. O mesmo portfólio conectado de novo troca o token da conexão que já existe.
export async function metaExchangeCode(code) {
  if (!metaReady()) throw new Error('META_APP_ID, META_APP_SECRET e META_LOGIN_CONFIG_ID não configurados');
  const t = await mget('oauth/access_token', { client_id: config.meta.appId, client_secret: config.meta.appSecret, redirect_uri: metaCallbackUrl(), code }, { retries: 1 });
  if (!t.access_token) throw new Error('a Meta não devolveu o token');
  const token = t.access_token;
  // token de usuário do sistema do portfólio do cliente: /me traz client_business_id (CONFERIR)
  const me = await mget('me', { fields: 'id,name,client_business_id' }, { token });
  const businessId = me.client_business_id ? String(me.client_business_id) : null;
  let businessName = '';
  if (businessId) businessName = (await mget(businessId, { fields: 'name' }, { token }).catch(() => ({}))).name || '';
  const kind = businessId ? 'system_user' : 'user';
  const old = businessId ? await one('SELECT id FROM meta_connections WHERE workspace_id=$1 AND business_id=$2 ORDER BY id DESC LIMIT 1', [ws(), businessId]) : null;
  let id;
  if (old) {
    await q('UPDATE meta_connections SET token_enc=$2, token_kind=$3, revoked=false, last_error=NULL, business_name=COALESCE(NULLIF($4,\'\'), business_name) WHERE id=$1', [old.id, encrypt(token), kind, businessName]);
    id = old.id;
    await logEvent('info', 'conexoes', `Meta: portfólio ${businessName || businessId} reconectado`, 'meta.reconectada', { connection_id: id, business_id: businessId });
  } else {
    id = (await one('INSERT INTO meta_connections(workspace_id, business_id, business_name, token_enc, token_kind) VALUES ($1,$2,$3,$4,$5) RETURNING id',
      [ws(), businessId, businessName || me.name || 'Meta', encrypt(token), kind])).id;
    await logEvent('info', 'conexoes', `Meta: portfólio ${businessName || me.name || businessId || ''} conectado`, 'meta.nova', { connection_id: id, business_id: businessId });
  }
  await syncMeta(id, { force: true });
  return id;
}

export async function metaToken(connectionId) {
  const c = await one('SELECT token_enc, revoked FROM meta_connections WHERE workspace_id=$2 AND id=$1', [connectionId, ws()]);
  if (!c || c.revoked) throw new Error(`conexão da Meta ${connectionId} indisponível`);
  return decrypt(c.token_enc);
}

export async function metaTokenForAccount(accountId) {
  const a = await one('SELECT connection_id FROM meta_accounts WHERE workspace_id=$2 AND account_id=$1', [accountId, ws()]);
  if (!a?.connection_id) throw new Error(`conta da Meta ${accountId} sem conexão`);
  return metaToken(a.connection_id);
}

const syncing = new Map();
// Lê contas, Páginas, pixels e catálogos liberados. Cache de 10 min, como no TikTok.
export async function syncMeta(connectionId, { force = false } = {}) {
  const c = await one('SELECT * FROM meta_connections WHERE workspace_id=$2 AND id=$1 AND NOT revoked', [connectionId, ws()]);
  if (!c) return null;
  if (!force && c.last_ok_at && Date.now() - new Date(c.last_ok_at) < 10 * 60000) return null;
  const sk = `${ws()}:${connectionId}`;
  if (syncing.has(sk)) return syncing.get(sk);
  const p = (async () => {
    const token = await metaToken(connectionId);
    const warn = [];
    try {
      // contas de anúncios (funding_source_details: sem ela a conta não tem forma de pagamento; CONFERIR)
      const accs = await mgetAll('me/adaccounts', { fields: 'id,name,account_status,disable_reason,currency,timezone_name,business{id},funding_source_details' }, { token });
      let taken = 0;
      for (const a of accs) {
        const r = await q(`INSERT INTO meta_accounts(account_id, workspace_id, connection_id, business_id, name, currency, timezone, status, disable_reason, has_payment)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
            ON CONFLICT (account_id) DO UPDATE SET connection_id=$3, business_id=$4, name=$5, currency=$6, timezone=$7, status=$8, disable_reason=$9, has_payment=$10, updated_at=now()
            WHERE meta_accounts.workspace_id=$2`,
        [String(a.id), ws(), connectionId, a.business?.id ? String(a.business.id) : c.business_id, a.name || a.id, a.currency || null, a.timezone_name || null,
          a.account_status ?? null, a.disable_reason ?? null, a.funding_source_details ? true : 'funding_source_details' in a ? false : null]);
        if (!r.rowCount) taken++;
      }
      if (taken) await logEvent('warn', 'conexoes', `Meta: ${taken} conta(s) já estão ligadas a outro cliente do Kardume e não foram importadas`, 'meta.contas_de_outro', { accounts: taken });
      // Páginas e o Instagram ligado a cada uma
      const pages = await mgetAll('me/accounts', { fields: 'id,name,instagram_business_account{id,username}' }, { token }).catch((e) => { warn.push(`Páginas: ${e.message}`); return null; });
      if (pages) {
        await q('DELETE FROM meta_pages WHERE workspace_id=$1 AND connection_id=$2 AND NOT (page_id = ANY($3))', [ws(), connectionId, pages.map((x) => String(x.id))]);
        for (const pg of pages) {
          await q(`INSERT INTO meta_pages(page_id, workspace_id, connection_id, name, instagram_id, instagram_username) VALUES ($1,$2,$3,$4,$5,$6)
            ON CONFLICT (workspace_id, page_id) DO UPDATE SET connection_id=$3, name=$4, instagram_id=$5, instagram_username=$6, updated_at=now()`,
          [String(pg.id), ws(), connectionId, pg.name || pg.id, pg.instagram_business_account?.id ? String(pg.instagram_business_account.id) : null, pg.instagram_business_account?.username || null]);
        }
      }
      // pixels: os de cada conta (o mesmo pixel compartilhado aparece uma vez só)
      const px = new Map();
      for (const a of accs.slice(0, 60)) {
        const list = await mgetAll(`${a.id}/adspixels`, { fields: 'id,name,last_fired_time' }, { token }).catch(() => []);
        for (const x of list) px.set(String(x.id), x);
      }
      for (const x of px.values()) {
        await q(`INSERT INTO meta_pixels(pixel_id, workspace_id, connection_id, name, last_fired_at) VALUES ($1,$2,$3,$4,$5)
          ON CONFLICT (workspace_id, pixel_id) DO UPDATE SET connection_id=$3, name=$4, last_fired_at=$5, updated_at=now()`,
        [String(x.id), ws(), connectionId, x.name || x.id, x.last_fired_time || null]);
      }
      // catálogos do portfólio (próprios e de clientes; CONFERIR)
      if (c.business_id) {
        const cats = [];
        for (const edge of ['owned_product_catalogs', 'client_product_catalogs']) {
          cats.push(...await mgetAll(`${c.business_id}/${edge}`, { fields: 'id,name,product_count' }, { token }).catch((e) => { if (edge === 'owned_product_catalogs') warn.push(`Catálogos: ${e.message}`); return []; }));
        }
        for (const ct of cats) {
          await q(`INSERT INTO meta_catalogs(catalog_id, workspace_id, connection_id, name, product_count) VALUES ($1,$2,$3,$4,$5)
            ON CONFLICT (workspace_id, catalog_id) DO UPDATE SET connection_id=$3, name=$4, product_count=$5, updated_at=now()`,
          [String(ct.id), ws(), connectionId, ct.name || ct.id, ct.product_count ?? null]);
        }
      }
      await q('UPDATE meta_connections SET last_ok_at=now(), last_error=$2 WHERE id=$1', [connectionId, warn.length ? warn.join(' · ') : null]);
      return { accounts: accs.length, pages: pages?.length ?? null, pixels: px.size, warnings: warn };
    } catch (e) {
      const gone = e instanceof MetaError && e.tokenGone;
      const msg = gone ? 'o acesso foi removido ou expirou: conecte de novo' : e.message;
      await q('UPDATE meta_connections SET last_error=$2 WHERE id=$1', [connectionId, msg]);
      if (!c.last_error || c.last_error !== msg) await logEvent('error', 'conexoes', `Meta, portfólio ${c.business_name || connectionId}: ${msg}`, gone ? 'meta.conexao_caiu' : 'meta.erro', { connection_id: connectionId, meta_code: e.code ?? null });
      throw Object.assign(new Error(msg), { status: gone ? 409 : 502, code: e.code });
    }
  })().finally(() => syncing.delete(sk));
  syncing.set(sk, p);
  return p;
}

export async function syncAllMeta(opts) {
  for (const c of await all('SELECT id FROM meta_connections WHERE workspace_id=$1 AND NOT revoked ORDER BY id', [ws()])) await syncMeta(c.id, opts).catch(() => {});
}

// Tudo que a tela de Conexões mostra da Meta
export async function metaOverview() {
  const connections = await all('SELECT id, business_id, business_name, token_kind, created_at, revoked, last_ok_at, last_error FROM meta_connections WHERE workspace_id=$1 AND NOT revoked ORDER BY id', [ws()]);
  const accounts = (await all('SELECT * FROM meta_accounts WHERE workspace_id=$1 ORDER BY name', [ws()]))
    .map((a) => ({ ...a, status_label: a.has_payment === false && Number(a.status) === 1 ? 'sem forma de pagamento' : META_STATUS[a.status] || (a.status == null ? 'situação desconhecida' : `situação ${a.status}`), usable: metaActive(a) }));
  return {
    ready: metaReady(), simulator: !config.meta.apiBase.includes('graph.facebook.com'), callback: metaCallbackUrl(),
    connections, accounts,
    pages: await all('SELECT page_id, connection_id, name, instagram_id, instagram_username FROM meta_pages WHERE workspace_id=$1 ORDER BY name', [ws()]),
    pixels: await all('SELECT pixel_id, connection_id, name, last_fired_at FROM meta_pixels WHERE workspace_id=$1 ORDER BY name', [ws()]),
    catalogs: await all('SELECT catalog_id, connection_id, name, product_count FROM meta_catalogs WHERE workspace_id=$1 ORDER BY name', [ws()]),
  };
}

// Desconectar: apaga o token aqui (no portfólio do cliente, ele remove o app em Integrações)
export async function metaRevoke(connectionId) {
  const r = await q(`UPDATE meta_connections SET revoked=true, token_enc='' WHERE workspace_id=$2 AND id=$1`, [connectionId, ws()]);
  if (!r.rowCount) throw Object.assign(new Error('conexão não encontrada'), { status: 404 });
  await q('UPDATE meta_accounts SET connection_id=NULL WHERE workspace_id=$2 AND connection_id=$1', [connectionId, ws()]);
  await logEvent('info', 'conexoes', `Meta: conexão #${connectionId} removida (token apagado)`, 'meta.removida', { connection_id: connectionId });
  return { ok: true };
}
