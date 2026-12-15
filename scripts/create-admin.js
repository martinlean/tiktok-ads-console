// Cria (ou troca a senha de) um administrador do SaaS no espaço 1 (Digital Mastery Hub).
// Uso: DATABASE_URL=... node scripts/create-admin.js email@exemplo.com 'senha-forte' 'Nome'
import { one, closeDb } from '../src/db.js';
import { ensureMigrated } from '../src/migrate.js';
import { hashPassword, normEmail, validEmail } from '../src/auth.js';

export async function createAdmin(email, password, name = '') {
  email = normEmail(email);
  if (!validEmail(email)) throw new Error('e-mail inválido');
  if (String(password || '').length < 8) throw new Error('senha precisa de 8+ caracteres');
  await ensureMigrated();
  return one(`INSERT INTO users(email, name, pass_hash, workspace_id, is_admin) VALUES ($1,$2,$3,1,true)
    ON CONFLICT (email) DO UPDATE SET pass_hash=$3, is_admin=true, name=COALESCE(NULLIF($2,''), users.name) RETURNING id, email`, [email, name, hashPassword(password)]);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [email, password, name] = process.argv.slice(2);
  createAdmin(email, password, name).then((u) => console.log('admin pronto:', u)).catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(closeDb);
}
