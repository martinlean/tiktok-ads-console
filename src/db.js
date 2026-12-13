import pg from 'pg';
import { config } from './config.js';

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

export async function getSetting(key, def) {
  const r = await one('SELECT value FROM settings WHERE key = $1', [key]);
  return r ? { ...(typeof def === 'object' && !Array.isArray(def) ? def : {}), ...r.value } : def;
}
export async function setSetting(key, value) {
  await q('INSERT INTO settings(key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()', [key, JSON.stringify(value)]);
}
export async function logEvent(level, source, message) {
  try { await q('INSERT INTO events_log(level, source, message) VALUES ($1,$2,$3)', [level, source, String(message).slice(0, 2000)]); } catch {}
}
export async function closeDb() { if (pool) { await pool.end(); pool = null; } }
// Transação: fn recebe o cliente (use c.query). Funciona no pooler do Supabase em modo transação.
export async function tx(fn) {
  const c = await db().connect();
  try { await c.query('BEGIN'); const r = await fn(c); await c.query('COMMIT'); return r; }
  catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; }
  finally { c.release(); }
}
