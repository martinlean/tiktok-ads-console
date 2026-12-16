import pg from 'pg';
import { config } from './config.js';
import { ws, wsOrNull } from './tenant.js';

pg.types.setTypeParser(1700, (v) => (v === null ? null : Number(v))); // numeric -> number
pg.types.setTypeParser(20, (v) => (v === null ? null : Number(v))); // bigint -> number
pg.types.setTypeParser(1082, (v) => v); // date -> 'YYYY-MM-DD'

let pool;
export function db() {
  if (!config.databaseUrl) throw new Error('DATABASE_URL não configurado');
  if (!pool) {
    const local = /localhost|127\.0\.0\.1/.test(config.databaseUrl);
    pool = new pg.Pool({
      connectionString: config.databaseUrl,
      max: Number(process.env.DB_POOL || 5),
      ssl: local ? false : { rejectUnauthorized: false },
    });
  }
  return pool;
}
export const q = (text, params) => db().query(text, params);
export const one = async (text, params) => (await q(text, params)).rows[0] || null;
export const all = async (text, params) => (await q(text, params)).rows;

// Ajustes são por espaço de trabalho (cliente)
export async function getSetting(key, def) {
  const r = await one('SELECT value FROM settings WHERE workspace_id = $1 AND key = $2', [ws(), key]);
  return r ? { ...(typeof def === 'object' && !Array.isArray(def) ? def : {}), ...r.value } : def;
}
export async function setSetting(key, value) {
  await q('INSERT INTO settings(workspace_id, key, value) VALUES ($3, $1, $2) ON CONFLICT (workspace_id, key) DO UPDATE SET value = $2, updated_at = now()', [key, JSON.stringify(value), ws()]);
}
// code: identificador estável do tipo de evento (ex.: 'lote.ativado'); meta: dados do evento (IDs, contagens) para o Registro
// montar o texto sem depender da frase. Os dois são opcionais: a frase continua sendo gravada.
export async function logEvent(level, source, message, code = null, meta = null) {
  try {
    await q('INSERT INTO events_log(workspace_id, level, source, message, code, meta) VALUES ($4,$1,$2,$3,$5,$6)',
      [level, source, String(message).slice(0, 2000), wsOrNull(), code, meta ? JSON.stringify(meta) : null]);
  } catch {
    // banco ainda sem a migração 9: grava só a frase
    try { await q('INSERT INTO events_log(workspace_id, level, source, message) VALUES ($4,$1,$2,$3)', [level, source, String(message).slice(0, 2000), wsOrNull()]); } catch {}
  }
}
export async function closeDb() { if (pool) { await pool.end(); pool = null; } }
// Transação: fn recebe o cliente (use c.query). Funciona no pooler do Supabase em modo transação.
export async function tx(fn) {
  const c = await db().connect();
  try { await c.query('BEGIN'); const r = await fn(c); await c.query('COMMIT'); return r; }
  catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; }
  finally { c.release(); }
}

// Ajustes gerais do SaaS (planos, cobrança): valem para todos os clientes
export async function getAppSetting(key, def) {
  const r = await one('SELECT value FROM app_settings WHERE key = $1', [key]);
  return r ? r.value : def;
}
export async function setAppSetting(key, value) {
  await q('INSERT INTO app_settings(key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()', [key, JSON.stringify(value)]);
}
