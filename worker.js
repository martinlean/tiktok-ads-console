// Worker: fica ligado o tempo todo (Railway). Sobe a fila, lê o gasto, aplica a regra e manda alertas.
import { config, tiktokReady } from './src/config.js';
import { logEvent, closeDb, all, setAppSetting } from './src/db.js';
import { withWs } from './src/tenant.js';
import { ensureMigrated } from './src/migrate.js';
import { hasFeature } from './src/services/plans.js';
import { claimItem, processItem, syncReview } from './src/services/bulk.js';
import { syncSpend, syncAdgroups, syncAds, backfillAds } from './src/services/spend.js';
import { runRules } from './src/services/rules.js';
import { syncAll } from './src/services/connections.js';
import { syncAllMeta } from './src/services/meta.js';
import { syncMetaCatalogs } from './src/services/meta-catalog.js';
import { syncMetaSpend, syncMetaAdgroups, syncMetaAds } from './src/services/meta-spend.js';
import { syncBatchOnOff } from './src/services/spend.js';
import { checkAlerts } from './src/services/alerts.js';
import { checkLifecycle, checkActivity, catalogoAnalisado } from './src/services/emails.js';
import { autoReview, syncStoreFeeds, syncTikTokFeeds } from './src/services/catalog.js';
import { notify as telegram } from './src/services/telegram.js';
import { ws } from './src/tenant.js';
import { sleep } from './src/util.js';

const PARALLEL = Number(process.env.WORKER_PARALLEL || 3);
let stopping = false;

async function queueLoop(slot) {
  while (!stopping) {
    try {
      const item = await claimItem();
      if (!item) { await sleep(2000); continue; }
      await withWs(item.workspace_id, () => processItem(item));
    } catch (e) { console.error(`[fila ${slot}]`, e.message); await sleep(5000); }
  }
}

// Clientes com acesso ativo (teste, pago ou interno). Cada tarefa roda separada por cliente.
const ACTIVE = `SELECT * FROM workspaces WHERE status <> 'blocked' AND (plan = 'interno' OR paid_until > now() OR (plan = 'trial' AND trial_ends_at > now())) ORDER BY id`;
const perWorkspace = (name, fn, feature) => async () => {
  const out = {};
  for (const w of await all(ACTIVE)) {
    await withWs(w.id, async () => {
      if (feature && !(await hasFeature(feature, w))) return;
      try { out[w.id] = await fn(); } catch (e) { console.error(`[${name} #${w.id}]`, e.message); await logEvent('error', name, e.message, 'tarefa.falhou', { task: name, tiktok_code: e.code ?? null }); }
    });
  }
  return out;
};

function every(ms, name, fn) {
  let running = false;
  const tick = async () => {
    if (running || stopping) return;
    running = true;
    const t0 = Date.now();
    try { const r = await fn(); if (process.env.DEBUG) console.log(`[${name}]`, Date.now() - t0, 'ms', r ?? ''); }
    catch (e) { console.error(`[${name}]`, e.message); await logEvent('error', name, e.message, 'tarefa.falhou', { task: name }); }
    finally { running = false; }
  };
  tick();
  return setInterval(tick, ms);
}

console.log(`Worker iniciado. API: ${config.tiktok.apiBase} · limite ${config.tiktok.qps} QPS · ${PARALLEL} na fila`);
if (!tiktokReady()) console.log('Aviso: TIKTOK_APP_ID/SECRET ausentes (ok com o simulador).');
await ensureMigrated();
const timers = [
  every(10 * 60e3, 'conexoes', perWorkspace('conexoes', () => syncAll())),
  every(10 * 60e3, 'conexoes-meta', perWorkspace('conexoes-meta', () => syncAllMeta())),
  every(60e3, 'gasto', perWorkspace('gasto', () => syncSpend())),
  every(5 * 60e3, 'conjuntos', perWorkspace('conjuntos', () => syncAdgroups())),
  // Meta: gasto a cada 5 min (limite de chamadas da Meta é por conta), situação a cada 5 min, anúncios a cada 10 min
  every(5 * 60e3, 'gasto-meta', perWorkspace('gasto-meta', () => syncMetaSpend())),
  every(5 * 60e3, 'conjuntos-meta', perWorkspace('conjuntos-meta', () => syncMetaAdgroups().then(() => syncBatchOnOff()))),
  every(10 * 60e3, 'anuncios-meta', perWorkspace('anuncios-meta', () => syncMetaAds({ days: new Date().getMinutes() < 10 ? 2 : 1 }))),
  // gasto e status por anúncio: a cada 5 min; na virada da hora relê ontem também (fecha o dia)
  every(5 * 60e3, 'anuncios', perWorkspace('anuncios', () => syncAds({ days: new Date().getMinutes() < 5 ? 2 : 1 }))),
  // uma vez por conta: gasto por anúncio dos últimos 30 dias (poucas contas por rodada, em pedaços)
  every(10 * 60e3, 'anuncios-30d', perWorkspace('anuncios-30d', () => backfillAds())),
  every(60e3, 'regra', perWorkspace('regra', () => runRules().then((r) => r.acted), 'rules')),
  every(5 * 60e3, 'revisao', perWorkspace('revisao', () => syncReview())),
  // aprovação dos produtos do catálogo: confere sozinho enquanto houver produto em análise; avisa quando termina
  every(5 * 60e3, 'catalogo-aprovacao', perWorkspace('catalogo-aprovacao', async () => {
    const r = await autoReview();
    for (const c of r.done) {
      await telegram(`Catálogo "${c.name}": análise do TikTok terminou. ${c.approved} disponível(is) no TikTok${c.rejected ? `, ${c.rejected} reprovado(s): veja o motivo no catálogo` : ''}.`);
      await catalogoAnalisado(ws(), c).catch(() => {});
    }
    for (const c of r.offline) {
      await telegram(`Catálogo "${c.name}": ${c.skus.length} produto(s) saíram do ar no TikTok (${c.skus.slice(0, 5).join(', ')}${c.skus.length > 5 ? '…' : ''}). Os próximos lotes deixam esses produtos de fora.`);
    }
    return r.checked;
  })),
  // feed da loja: relê no intervalo escolhido e manda o que mudou ao TikTok; avisa quando a leitura começa a falhar
  every(5 * 60e3, 'feed-loja', perWorkspace('feed-loja', async () => {
    const r = await syncStoreFeeds();
    for (const c of r.filter((x) => x.newly_failed)) await telegram(`Catálogo "${c.name}": não conseguimos ler o feed da loja (${c.error}). Os produtos ficam como estavam até a próxima leitura dar certo.`);
    return r.length;
  })),
  // feed no TikTok: cadastra o que faltou e acompanha a situação (o TikTok relê o link de hora em hora)
  // catálogos na Meta: feed que faltou, situação do feed e aprovação dos produtos
  every(5 * 60e3, 'meta-catalogo', perWorkspace('meta-catalogo', () => syncMetaCatalogs().then((r) => r.reviewed.length))),
  every(10 * 60e3, 'feed-tiktok', perWorkspace('feed-tiktok', () => syncTikTokFeeds())),
  every(5 * 60e3, 'alertas', perWorkspace('alertas', () => checkAlerts())),
  every(30 * 60e3, 'emails', () => checkLifecycle()), // avisos de teste/plano acabando (uma vez por ciclo)
  every(10 * 60e3, 'avisos', () => checkActivity()), // lote pronto, regra agiu, conexão caiu, resumo semanal
  every(60e3, 'pulso', () => setAppSetting('worker', { seen_at: new Date().toISOString() })), // aba Servidor: worker visto há X
];
const loops = Array.from({ length: PARALLEL }, (_, i) => queueLoop(i + 1));

async function stop() {
  stopping = true; timers.forEach(clearInterval);
  await Promise.race([Promise.all(loops), sleep(20000)]);
  await closeDb(); process.exit(0);
}
process.on('SIGTERM', stop); process.on('SIGINT', stop);
