// Worker: fica ligado o tempo todo (Railway). Sobe a fila, lê o gasto, aplica a regra e manda alertas.
import { config, tiktokReady } from './src/config.js';
import { logEvent, closeDb } from './src/db.js';
import { claimItem, processItem, syncReview } from './src/services/bulk.js';
import { syncSpend, syncAdgroups } from './src/services/spend.js';
import { runRules } from './src/services/rules.js';
import { syncAll } from './src/services/connections.js';
import { checkAlerts } from './src/services/alerts.js';
import { sleep } from './src/util.js';

const PARALLEL = Number(process.env.WORKER_PARALLEL || 3);
let stopping = false;

async function queueLoop(slot) {
  while (!stopping) {
    try {
      const item = await claimItem();
      if (!item) { await sleep(2000); continue; }
      await processItem(item);
    } catch (e) { console.error(`[fila ${slot}]`, e.message); await sleep(5000); }
  }
}

function every(ms, name, fn) {
  let running = false;
  const tick = async () => {
    if (running || stopping) return;
    running = true;
    const t0 = Date.now();
    try { const r = await fn(); if (process.env.DEBUG) console.log(`[${name}]`, Date.now() - t0, 'ms', r ?? ''); }
    catch (e) { console.error(`[${name}]`, e.message); await logEvent('error', name, e.message); }
    finally { running = false; }
  };
  tick();
  return setInterval(tick, ms);
}

console.log(`Worker iniciado. API: ${config.tiktok.apiBase} · limite ${config.tiktok.qps} QPS · ${PARALLEL} na fila`);
if (!tiktokReady()) console.log('Aviso: TIKTOK_APP_ID/SECRET ausentes (ok com o simulador).');
const timers = [
  every(10 * 60e3, 'conexoes', () => syncAll()),
  every(60e3, 'gasto', () => syncSpend()),
  every(5 * 60e3, 'conjuntos', () => syncAdgroups()),
  every(60e3, 'regra', () => runRules().then((r) => r.acted)),
  every(5 * 60e3, 'revisao', () => syncReview()),
  every(5 * 60e3, 'alertas', () => checkAlerts()),
];
const loops = Array.from({ length: PARALLEL }, (_, i) => queueLoop(i + 1));

async function stop() {
  stopping = true; timers.forEach(clearInterval);
  await Promise.race([Promise.all(loops), sleep(20000)]);
  await closeDb(); process.exit(0);
}
process.on('SIGTERM', stop); process.on('SIGINT', stop);
