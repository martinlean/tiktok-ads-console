// Cria as tabelas (pode rodar de novo sem problema): npm run db:setup
import fs from 'node:fs/promises';
import { q, closeDb } from '../src/db.js';
const sql = await fs.readFile(new URL('../schema.sql', import.meta.url), 'utf8');
await q(sql);
console.log('Banco pronto.');
await closeDb();
