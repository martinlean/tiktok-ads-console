// Teste de ponta a ponta com o simulador: autorização, 50 campanhas em 5 contas, catálogo manual e Smart+,
// ativação, revisão, vendas por webhook, leitura de gasto e regra automática.
// Precisa de um Postgres vazio em DATABASE_URL. Rode: npm test
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';

const DB = process.env.DATABASE_URL || 'postgres://console:console@localhost:5432/console';
const PORT = 3100, MOCK = 4010;
const BASE = `http://localhost:${PORT}`;
const env = {
  ...process.env, DATABASE_URL: DB, PORT: String(PORT), PUBLIC_URL: BASE, ADMIN_PASSWORD: 'teste-123', SESSION_SECRET: 'segredo-de-teste',
  TOKEN_KEY: Buffer.alloc(32, 7).toString('base64'), TIKTOK_APP_ID: 'app_teste', TIKTOK_APP_SECRET: 'secret_teste',
  TIKTOK_API_BASE: `http://localhost:${MOCK}/open_api/v1.3`, TIKTOK_AUTH_URL: `http://localhost:${MOCK}/portal/auth`, TIKTOK_QPS: '40',
  MOCK_FLAKY: process.env.MOCK_FLAKY ?? '0.05', MOCK_DROP_CREATE_ONCE: '1', COMPANY_NAME: 'Empresa Teste Ltda', MCP_TOKEN: 'mcp-token-de-teste-0123456789abcdef', KINDS_OFFERED: 'all', CATALOG_WAIT_MIN: '0', ALLOW_PRIVATE_URLS: '1', META_APP_ID: 'meta_app_teste', META_APP_SECRET: 'meta_secret_teste', META_LOGIN_CONFIG_ID: 'cfg_teste', META_API_BASE: `http://localhost:${MOCK}/graph`, META_DIALOG_BASE: `http://localhost:${MOCK}/meta-dialog`, CONTACT_EMAIL: 'dev@exemplo.com', NO_PROXY: 'localhost,127.0.0.1', HUBPAY_API_BASE: `http://localhost:${MOCK}/hubpay/api/v1`, BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_lojateste_segredo123', MEDIA_SKIP_HEAD: '1',
  TELEGRAM_BOT_TOKEN: '123:tg-teste', TELEGRAM_API_BASE: `http://localhost:${MOCK}/telegram`, CDN_URL: `http://localhost:${MOCK}/cdn`, CDN_PASSWORD: 'cdn-teste',
  RESEND_API_KEY: 're_teste_123', MAIL_FROM: 'Kardume <nao-responda@exemplo.com>', RESEND_API_BASE: `http://localhost:${MOCK}/resend`,
};
Object.assign(process.env, env);
const procs = [];
const startProc = (file, name) => {
  const p = spawn(process.execPath, [file], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  p.stdout.on('data', (d) => process.env.VERBOSE && process.stdout.write(`[${name}] ${d}`));
  p.stderr.on('data', (d) => process.stdout.write(`[${name} ERR] ${d}`));
  procs.push(p); return p;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let cookies = {};
async function http(method, path, body, { redirect = 'follow', raw = false } = {}) {
  const go = () => fetch(path.startsWith('http') ? path : BASE + path, {
    method, redirect: 'manual',
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), Cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ') },
    body: body ? JSON.stringify(body) : undefined,
  });
  // Uma conexão keep-alive que o servidor acabou de fechar dá "fetch failed" sem a requisição chegar: tenta de novo uma vez.
  const res = await go().catch((e) => { if (e instanceof TypeError && /fetch failed/.test(e.message)) return go(); throw e; });
  for (const c of res.headers.getSetCookie?.() || []) { const [kv] = c.split(';'); const i = kv.indexOf('='); cookies[kv.slice(0, i)] = kv.slice(i + 1); }
  if (redirect === 'follow' && res.status === 302) return http('GET', res.headers.get('location'), null, { redirect, raw });
  if (raw) return res;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${JSON.stringify(data)}`);
  return data;
}
const mock = async () => (await fetch(`http://localhost:${MOCK}/__state`)).json();
// O TikTok (simulado) lê agora os feeds cadastrados nos catálogos
const feedTick = async () => (await fetch(`http://localhost:${MOCK}/__feedtick`, { method: 'POST' })).json();
const step = (s) => console.log(`\n▶ ${s}`);
const ok = (s) => console.log(`  ✓ ${s}`);

// O pixel é sempre escolhido por quem cria o lote: aqui aceita a sugestão da conferência (ou um pixel dado)
async function withPixels(req, force) {
  const ck = await http('POST', '/api/batches/check', { template_id: req.template_id, advertiser_ids: req.advertiser_ids });
  return { ...req, pixels: Object.fromEntries(ck.accounts.filter((a) => a.pixel?.ok).map((a) => [a.advertiser_id, force || a.pixel.id])) };
}
async function waitBatch(id, timeout = 120000) {
  const t0 = Date.now();
  for (;;) {
    const d = await http('GET', `/api/batches/${id}`);
    const open = d.items.filter((i) => ['pending', 'working'].includes(i.state)).length;
    if (!open) return d;
    if (Date.now() - t0 > timeout) throw new Error(`lote ${id} não terminou: ${open} abertos`);
    await sleep(1000);
  }
}

try {
  step('Banco e processos');
  const { q, closeDb } = await import('../src/db.js');
  const { withWs } = await import('../src/tenant.js');
  const W = (fn) => withWs(1, fn); // serviços chamados direto rodam no espaço 1
  await q('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  const fs = await import('node:fs/promises');
  await q(await fs.readFile(new URL('../schema.sql', import.meta.url), 'utf8'));
  const { createAdmin } = await import('../scripts/create-admin.js');
  await createAdmin('admin@teste.com', 'teste-1234', 'Admin');
  startProc('mock/tiktok-mock.js', 'mock'); startProc('server.js', 'web');
  await sleep(1500);
  ok('simulador e servidor no ar');

  step('Site público');
  for (const p of ['/home', '/empresa', '/privacy', '/terms', '/tiktok/business/callback']) {
    const r = await http('GET', p, null, { raw: true });
    assert.equal(r.status, 200, p);
    const html = await r.text();
    assert.ok(html.includes('Empresa Teste Ltda') || p.includes('callback'), `${p} sem a razão social`);
  }
  const emp = await (await http('GET', '/empresa', null, { raw: true })).text();
  assert.ok(emp.includes('id="contact"'), '/empresa sem o contato da empresa');
  const precos = await http('GET', '/precos', null, { redirect: 'manual', raw: true });
  assert.equal(precos.status, 302); assert.equal(precos.headers.get('location'), '/#planos');
  const root = await http('GET', '/', null, { redirect: 'manual', raw: true });
  assert.equal(root.status, 200);
  const rootHtml = await root.text();
  for (const t of ['lang="pt-BR"', 'id="planos"', 'R$</span><b class="num">197</b>', 'Empresa Teste Ltda', 'href="/empresa"', '/app/lp.css', '/app/lp.js', 'bk-cnt'])
    assert.ok(rootHtml.includes(t), `/ (LP) sem ${t}`);
  assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(rootHtml), 'LP com script embutido (a CSP bloquearia)');
  assert.ok(!/\son[a-z]+=/i.test(rootHtml), 'LP com handler embutido (a CSP bloquearia)');
  for (const f of ['/app/lp.css', '/app/lp.js', '/app/globe.svg', '/app/globe.js', '/app/bricolage.woff2', '/app/dmsans.woff2']) {
    const r = await http('GET', f, null, { raw: true }); assert.equal(r.status, 200, f);
  }
  ok('LP nova em / (pt-BR, planos do banco, sem script embutido); empresa em /empresa; /precos leva aos planos; arquivos da LP respondem');

  step('Login');
  await assert.rejects(http('POST', '/api/login', { email: 'admin@teste.com', password: 'errada' }));
  await assert.rejects(http('GET', '/api/status'));
  await http('POST', '/api/login', { email: 'admin@teste.com', password: 'teste-1234' });
  ok('senha errada recusada; API protegida; login ok');

  step('Autorização do TikTok (OAuth) pelo simulador');
  const cb = await http('GET', '/tiktok/connect', null, { redirect: 'manual', raw: true });
  assert.equal(cb.status, 302);
  const back = await fetch(cb.headers.get('location'), { redirect: 'manual' });
  const callbackUrl = back.headers.get('location');
  const bad = await http('GET', callbackUrl.replace(/state=[^&]+/, 'state=forjado'), null, { redirect: 'manual', raw: true });
  assert.equal(bad.status, 400, 'state forjado deveria ser recusado');
  // de novo, com state válido (o cookie foi apagado pela tentativa forjada)
  const cb2 = await http('GET', '/tiktok/connect', null, { redirect: 'manual', raw: true });
  const back2 = await fetch(cb2.headers.get('location'), { redirect: 'manual' });
  const done = await http('GET', back2.headers.get('location'), null, { redirect: 'manual', raw: true });
  assert.match(done.headers.get('location'), /#conexoes\?nova=/);
  const conns = await http('GET', '/api/connections');
  assert.equal(conns.connections.length, 1);
  assert.equal(conns.accounts.length, 6);
  assert.equal(conns.bcs.length, 2);
  const tokenRow = (await q('SELECT token_enc FROM connections')).rows[0].token_enc;
  assert.ok(!tokenRow.includes('mock_token'), 'token salvo sem criptografia');
  ok(`state forjado recusado; 1 conexão, ${conns.accounts.length} contas, ${conns.bcs.length} BCs; token criptografado`);
  // reconectar troca o token da mesma conexão (não cria outra), e o nome pode ser trocado
  const connId = conns.connections[0].id;
  const rc = await http('GET', `/tiktok/connect?reconnect=${connId}`, null, { redirect: 'manual', raw: true });
  const rcBack = await fetch(rc.headers.get('location'), { redirect: 'manual' });
  const rcDone = await http('GET', rcBack.headers.get('location'), null, { redirect: 'manual', raw: true });
  assert.match(rcDone.headers.get('location'), new RegExp(`#conexoes\\?reconectada=${connId}$`));
  const conns2 = await http('GET', '/api/connections');
  assert.equal(conns2.connections.length, 1, 'reconectar não cria conexão nova');
  assert.ok(conns2.plan && conns2.plan.accounts_in_use >= 1 && Array.isArray(conns2.notices), 'limite do plano e avisos na lista de conexões');
  assert.equal((await http('PATCH', `/api/connections/${connId}`, { label: 'Login principal' })).label, 'Login principal');
  assert.equal((await http('GET', '/api/connections')).connections[0].label, 'Login principal');
  await assert.rejects(http('PATCH', `/api/connections/${connId}`, { label: ' ' }), /400/);
  ok('reconectar reaproveita a conexão; nome editável; limite do plano exposto');

  step('Conexão com a Meta (Facebook Login for Business) pelo simulador');
  {
    const metaFlow = async () => {
      const go = await http('GET', '/meta/connect', null, { redirect: 'manual', raw: true });
      assert.equal(go.status, 302);
      const dlg = new URL(go.headers.get('location'));
      assert.equal(dlg.searchParams.get('config_id'), 'cfg_teste', 'login abre com a configuração do Kardume');
      assert.equal(dlg.searchParams.get('redirect_uri'), `${BASE}/meta/callback`);
      const backM = await fetch(dlg, { redirect: 'manual' });
      return backM.headers.get('location');
    };
    const cbUrl = await metaFlow();
    assert.equal((await http('GET', cbUrl.replace(/state=[^&]+/, 'state=forjado'), null, { redirect: 'manual', raw: true })).status, 400, 'state forjado recusado');
    const doneM = await http('GET', await metaFlow(), null, { redirect: 'manual', raw: true });
    assert.match(doneM.headers.get('location'), /#conexoes\?meta=\d+$/);
    let mo = await http('GET', '/api/meta');
    assert.equal(mo.ready, true); assert.equal(mo.simulator, true);
    assert.deepEqual(mo.connections.map((c) => [c.business_id, c.business_name, c.token_kind]), [['B100', 'Portfólio Loja Teste', 'system_user']]);
    assert.deepEqual(mo.accounts.map((a) => [a.account_id, a.status_label, a.usable]), [['act_1001', 'ativa', true], ['act_1002', 'sem forma de pagamento', false], ['act_1003', 'desativada pela Meta', false]]);
    assert.deepEqual(mo.pages.map((p) => [p.name, p.instagram_username]), [['Loja Teste', 'lojateste'], ['Loja Teste Promo', null]]);
    assert.deepEqual(mo.pixels.map((p) => p.pixel_id).sort(), ['px_900', 'px_901'], 'pixel compartilhado aparece uma vez');
    assert.deepEqual(mo.catalogs.map((c) => [c.catalog_id, c.product_count]), [['cat_m1', 12]]);
    assert.ok(!(await q('SELECT token_enc FROM meta_connections')).rows[0].token_enc.includes('meta_tok'), 'token da Meta criptografado');
    // conectar o mesmo portfólio de novo troca o token da mesma conexão
    await http('GET', await metaFlow(), null, { redirect: 'manual', raw: true });
    assert.equal((await http('GET', '/api/meta')).connections.length, 1, 'mesmo portfólio não duplica');
    // a pessoa fechou a janela da Meta
    assert.match((await http('GET', '/meta/callback?error=access_denied&state=x', null, { redirect: 'manual', raw: true })).headers.get('location'), /#conexoes\?meta=cancelada/);
    // o cliente tirou o app do portfólio: a próxima leitura marca a conexão como caída
    const mid = mo.connections[0].id;
    await fetch(`http://localhost:${MOCK}/__meta`, { method: 'POST', body: JSON.stringify({ token_gone: true }) });
    await assert.rejects(http('POST', `/api/meta/connections/${mid}/sync`), /409.*conecte de novo/);
    mo = await http('GET', '/api/meta');
    assert.match(mo.connections[0].last_error, /conecte de novo/);
    assert.ok((await q(`SELECT 1 FROM events_log WHERE code='meta.conexao_caiu'`)).rows.length, 'aviso de conexão caída registrado');
    await fetch(`http://localhost:${MOCK}/__meta`, { method: 'POST', body: JSON.stringify({ token_gone: false }) });
    await http('POST', `/api/meta/connections/${mid}/sync`);
    assert.equal((await http('GET', '/api/meta')).connections[0].last_error, null, 'volta ao normal ao ler de novo');
    await http('PATCH', '/api/meta/accounts/act_1003', { enabled: false });
    assert.equal((await http('GET', '/api/meta')).accounts.find((a) => a.account_id === 'act_1003').enabled, false);
  }
  ok('Meta: login com a configuração do Kardume, state conferido, portfólio, 3 contas com situação em palavras, Páginas com Instagram, pixels sem repetir, catálogo; token criptografado; reconectar não duplica; acesso removido vira "conecte de novo"');

  startProc('worker.js', 'worker');

  step('Criativos');
  const urls = ['https://ypsxykj7bzueafg0.public.blob.vercel-storage.com/videos/gancho-01.mp4', 'https://ypsxykj7bzueafg0.public.blob.vercel-storage.com/videos/gancho-02.mp4', 'https://ypsxykj7bzueafg0.public.blob.vercel-storage.com/videos/gancho-03.mp4'];
  await http('POST', '/api/videos', { urls: urls.join('\n') });
  const videos = await http('GET', '/api/videos');
  assert.equal(videos.length, 3);
  assert.ok(videos.every((v) => Array.isArray(v.uploads)));
  const [extra] = await http('POST', '/api/videos', { url: 'https://ypsxykj7bzueafg0.public.blob.vercel-storage.com/videos/apagar-99.mp4' });
  assert.equal((await http('POST', '/api/videos/delete', { ids: [extra.id] })).deleted, 1);
  assert.equal((await http('GET', '/api/videos')).length, 3);
  ok('3 vídeos na biblioteca');
  {
    // capa e duração: guardadas quando já se sabe no envio; medidas no navegador preenchem só o vazio
    const [wm] = await http('POST', '/api/videos', { url: 'https://ypsxykj7bzueafg0.public.blob.vercel-storage.com/videos/meta-77.mp4', duration: 21.5, poster_url: 'https://ypsxykj7bzueafg0.public.blob.vercel-storage.com/capas/meta-77.jpg', width: 1080, height: 1920 });
    assert.equal(Number(wm.duration), 21.5); assert.match(wm.poster_url, /meta-77\.jpg$/); assert.equal(wm.height, 1920);
    const fm = await http('PATCH', '/api/videos/meta', { items: [{ id: videos[0].id, duration: 9.8, width: 720, height: 1280 }, { id: wm.id, duration: 99 }] });
    assert.equal(fm.updated, 1, 'não sobrescreve duração já guardada');
    const vs = await http('GET', '/api/videos');
    assert.equal(Number(vs.find((v) => v.id === videos[0].id).duration), 9.8); assert.equal(Number(vs.find((v) => v.id === wm.id).duration), 21.5);
    await http('POST', '/api/videos/delete', { ids: [wm.id] });
  }
  ok('vídeos com capa e duração no servidor (no envio ou medidos depois, sem sobrescrever)');

  step('Modelos');
  const base = {
    product: 'produtoX', budget: { level: 'adgroup', mode: 'BUDGET_MODE_DAY', amount: 50 }, optimization_event: 'SHOPPING', bid: { type: 'BID_TYPE_NO_BID' },
    pixel: { mode: 'first' }, targeting: { location_ids: ['3469034'], gender: 'GENDER_UNLIMITED', age_groups: ['AGE_25_34', 'AGE_35_44'] }, placements: 'auto',
    identity: { display_name: 'Loja Teste' }, ad: { call_to_action: 'SHOP_NOW', landing_page_url: 'https://loja.exemplo.com/oferta', utm: true, texts: ['Texto A', 'Texto B'] },
  };
  const tWeb = await http('POST', '/api/templates', { name: 'Conversão BR', kind: 'web', config: base });
  ok(`modelo web #${tWeb.id}`);

  step('Catálogo');
  const bc = conns.bcs.find((b) => b.name === 'BC Principal').bc_id;
  const { catalog_id } = await http('POST', '/api/catalogs', { bc_id: bc, name: 'Loja Teste BR', region: 'BR', currency: 'BRL' });
  const csv = 'sku_id;title;description;price;sale_price;image_url;landing_page_url;brand\nK1;Kit 1;Kit um;"199,90";149,90;https://img.exemplo.com/k1.jpg;https://loja.exemplo.com/k1;Marca\nK2;Kit 2;Kit dois;299,90;;https://img.exemplo.com/k2.jpg;https://loja.exemplo.com/k2;Marca\nK3;Kit 3;Kit três;99,90;;https://img.exemplo.com/k3.jpg;https://loja.exemplo.com/k3;Marca';
  const up = await http('POST', `/api/catalogs/${catalog_id}/products`, { csv, send: true });
  assert.equal(up.valid, 3); assert.equal(up.push.sent, 0, 'nada é enviado pela API');
  // Por feed: no 1º produto válido o Kardume cadastra no TikTok o link de feed do catálogo, relido de hora em hora
  const cFeed = await http('GET', `/api/catalogs/${catalog_id}`);
  assert.ok(cFeed.feed_mode && cFeed.tiktok_feed_id, 'feed cadastrado no TikTok');
  let m0 = await mock();
  const tkFeed = m0.feeds.find((x) => x.catalog_id === catalog_id);
  assert.deepEqual([tkFeed.update_mode, tkFeed.schedule_param.interval_type, tkFeed.schedule_param.interval_count, tkFeed.schedule_param.source.uri], ['OVERWRITE', 'HOURLY', 1, cFeed.feed_url]);
  assert.equal(m0.feeds.filter((x) => x.catalog_id === catalog_id).length, 1);
  assert.ok(!m0.products.some((x) => x.catalog_id === catalog_id), 'antes de o TikTok ler o feed, nada lá');
  assert.ok((await http('GET', `/api/catalogs/${catalog_id}/products`)).items.every((p) => !p.sent_at));
  await feedTick();
  await http('POST', `/api/catalogs/${catalog_id}/review`);
  const prods = (await http('GET', `/api/catalogs/${catalog_id}/products`)).items;
  assert.equal(prods.find((p) => p.sku_id === 'K1').data.price, 199.9);
  assert.equal(prods.find((p) => p.sku_id === 'K1').data.sale_price, 149.9);
  assert.ok(prods.every((p) => p.sent_at), 'o TikTok leu o feed: produtos marcados como no TikTok');
  m0 = await mock();
  assert.equal(m0.products.find((x) => x.sku_id === 'K1').price_info.price, 199.9);
  assert.equal(m0.products.find((x) => x.sku_id === 'K1').landing_page.landing_page_url, 'https://loja.exemplo.com/k1');
  const { product_set_id } = await http('POST', `/api/catalogs/${catalog_id}/sets`, { name: 'Kits 1 e 2', sku_ids: ['K1', 'K2'] });
  const badUp = await http('POST', `/api/catalogs/${catalog_id}/products`, { csv: 'sku_id;title\nX;sem preço', send: true });
  assert.equal(badUp.valid, 0); assert.equal(badUp.invalid, 1); assert.ok(!badUp.push);
  assert.ok(badUp.errors[0].errors.some((e) => e.includes('price')));
  assert.equal((await http('POST', `/api/catalogs/${catalog_id}/products/delete`, { invalid: true })).deleted, 1);
  ok(`catálogo ${catalog_id}: 3 produtos (CSV com ; e vírgula decimal) lidos pelo TikTok no feed de hora em hora, conjunto ${product_set_id}; produto incompleto fica inválido e não vai`);
  // conjuntos: aparecem no catálogo, renomeia e apaga (no TikTok e no console)
  assert.ok((await http('GET', `/api/catalogs/${catalog_id}`)).sets.some((x) => x.product_set_id === product_set_id));
  await http('PATCH', `/api/catalogs/${catalog_id}/sets/${product_set_id}`, { name: 'Kits A' });
  assert.equal((await mock()).sets.find((x) => String(x.product_set_id) === product_set_id).product_set_name, 'Kits A');
  assert.equal((await http('GET', `/api/catalogs/${catalog_id}`)).sets.find((x) => x.product_set_id === product_set_id).name, 'Kits A');
  await http('DELETE', `/api/catalogs/${catalog_id}/sets/${product_set_id}`);
  assert.ok(!(await mock()).sets.some((x) => String(x.product_set_id) === product_set_id), 'conjunto apagado no TikTok');
  assert.equal((await http('GET', `/api/catalogs/${catalog_id}`)).sets.length, 0);
  // problemas agrupados, filtro "ver só esses" e edição em massa
  await http('PUT', `/api/catalogs/${catalog_id}/products/K9`, { title: 'Sem marca', description: 'x', price: '10', link: 'https://loja.exemplo.com/k9', image_link: 'https://img.exemplo.com/k9.jpg' });
  const iss = await http('GET', `/api/catalogs/${catalog_id}/issues`);
  const nb = iss.groups.find((g) => g.key === 'no_brand');
  assert.ok(nb && nb.count >= 1 && nb.action === 'brand', 'grupo "falta a marca"');
  assert.ok(iss.counts.total >= 4 && iss.brands.some((b) => b.brand === 'Marca'));
  const only = await http('GET', `/api/catalogs/${catalog_id}/products?issue=no_brand`);
  assert.ok(only.items.length >= 1 && only.items.every((x) => !x.data.brand));
  const bulkEd = await http('PATCH', `/api/catalogs/${catalog_id}/products`, { sku_ids: ['K9'], fields: { brand: 'Marca' } });
  assert.equal(bulkEd.updated, 1);
  assert.equal((await http('GET', `/api/catalogs/${catalog_id}/products?q=K9`)).items[0].data.brand, 'Marca');
  await assert.rejects(http('PATCH', `/api/catalogs/${catalog_id}/products`, { sku_ids: ['K9'], fields: { sku_id: 'Z' } }), /400/);
  assert.ok('top_issue' in (await http('GET', '/api/catalogs?issues=1')).catalogs[0]);
  const cols = await http('POST', '/api/catalogs/columns', { headers: ['codigo', 'nome', 'preço', 'obs'] });
  assert.deepEqual(cols.map((c) => c.field), ['sku_id', 'title', 'price', null]);
  assert.deepEqual((await http('GET', `/api/catalogs/${catalog_id}/products?skus=K1,K9`)).items.map((x) => x.sku_id).sort(), ['K1', 'K9']);
  await http('DELETE', `/api/catalogs/${catalog_id}/products/K9`);
  ok('conjuntos renomeados e apagados; problemas agrupados com filtro; marca preenchida em massa');

  step('Catálogo sem API: local, validação, planilha e feed');
  const loc = await http('POST', '/api/catalogs', { name: 'Loja Local', currency: 'BRL' });
  assert.ok(loc.catalog_id.startsWith('loc_'));
  const ptCsv = 'Código;Nome;Descrição;Preço;Preço promocional;Imagem;URL;Marca;Disponibilidade;Cor;Coluna estranha\n'
    + 'A1;Camiseta "Pro";Algodão, macia;R$ 1.299,90;999,90;https://img.ex.com/a1.jpg;https://loja.ex.com/a1;Marca;em estoque;Azul;x\n'
    + 'A2;Boné;;59,90;79,90;https://img.ex.com/a2.jpg;https://loja.ex.com/a2;;esgotado;;\n'
    + 'A3;Sem link;desc;10;;nao-e-link;;Marca;;;\n'
    + 'A1;Camiseta "Pro" v2;Algodão, macia;1299,90;;https://img.ex.com/a1.jpg;https://loja.ex.com/a1;Marca;sim;Azul;';
  const rep = await http('POST', `/api/catalogs/${loc.catalog_id}/products`, { csv: ptCsv });
  assert.equal(rep.saved, 3); assert.equal(rep.valid, 1); assert.equal(rep.invalid, 2);
  assert.deepEqual(rep.duplicates, ['A1']); assert.deepEqual(rep.ignored_columns, ['Coluna estranha']);
  assert.ok(rep.errors.find((e) => e.sku_id === 'A2').errors.some((x) => x.includes('menor que o preço cheio')));
  assert.ok(rep.errors.find((e) => e.sku_id === 'A3').errors.some((x) => x.includes('image_link')));
  const fix = await http('PUT', `/api/catalogs/${loc.catalog_id}/products/A2`, { sale_price: '49,90' });
  assert.equal(fix.valid, true); assert.ok(fix.warnings.some((w) => w.includes('marca')));
  const xml = `<?xml version="1.0"?><rss xmlns:g="http://base.google.com/ns/1.0"><channel><item><g:id>X9</g:id><title><![CDATA[Kit & Cia]]></title><description>Desc &amp; mais</description>
    <g:price>89.90 BRL</g:price><g:availability>in stock</g:availability><link>https://loja.ex.com/x9</link><g:image_link>https://img.ex.com/x9.jpg</g:image_link>
    <g:additional_image_link>https://img.ex.com/x9b.jpg</g:additional_image_link><g:additional_image_link>https://img.ex.com/x9c.jpg</g:additional_image_link>
    <g:brand>Marca</g:brand><g:shipping><g:country>BR</g:country></g:shipping></item></channel></rss>`;
  const rx = await http('POST', `/api/catalogs/${loc.catalog_id}/products`, { text: xml });
  assert.equal(rx.valid, 1);
  const list = (await http('GET', `/api/catalogs/${loc.catalog_id}/products?status=valid`)).items;
  assert.deepEqual(list.map((p) => p.sku_id).sort(), ['A1', 'A2', 'X9']);
  const a1 = list.find((p) => p.sku_id === 'A1').data;
  assert.equal(a1.price, 1299.9); assert.equal(a1.title, 'Camiseta "Pro" v2'); assert.equal(a1.availability, 'in stock'); assert.equal(a1.color, 'Azul');
  assert.equal(list.find((p) => p.sku_id === 'X9').data.additional_image_link, 'https://img.ex.com/x9b.jpg,https://img.ex.com/x9c.jpg');
  const exp = await http('GET', `/api/catalogs/${loc.catalog_id}/export.csv`, null, { raw: true });
  assert.match(exp.headers.get('content-type'), /text\/csv/);
  const expText = await exp.text();
  assert.ok(expText.startsWith('sku_id,title,description,availability,condition,price,sale_price,link,image_link'));
  assert.ok(expText.includes('"Camiseta ""Pro"" v2"') && expText.includes('1299.90 BRL') && expText.includes('49.90 BRL') && !expText.includes('A3'));
  const cat1 = await http('GET', `/api/catalogs/${loc.catalog_id}`);
  assert.equal(cat1.valid, 3); assert.equal(cat1.invalid, 1);
  const savedCookies = cookies; cookies = {};
  const feed = await http('GET', cat1.feed_url, null, { raw: true });
  assert.equal(feed.status, 200); assert.equal(await feed.text(), expText);
  assert.equal((await http('GET', '/feeds/token-que-nao-existe-123.csv', null, { raw: true })).status, 404);
  assert.equal((await http('GET', `/api/catalogs/${loc.catalog_id}/export.csv`, null, { raw: true })).status, 401);
  cookies = savedCookies;
  const rot = await http('POST', `/api/catalogs/${loc.catalog_id}/feed-token`);
  assert.notEqual(rot.feed_url, cat1.feed_url);
  assert.equal((await fetch(cat1.feed_url)).status, 404);
  const tpl = await (await http('GET', '/api/catalogs/template.csv', null, { raw: true })).text();
  assert.ok(tpl.includes('custom_label_4') && tpl.includes('199.90 BRL'));
  ok('catálogo local: nomes em português, R$ 1.299,90, repetidos, colunas ignoradas, erros por linha, correção, XML do Google, planilha TikTok e feed público (sem login, link trocável)');
  // Ligar o catálogo local ao TikTok pela API: troca o ID, mantém o feed
  const pushed = await http('POST', `/api/catalogs/${loc.catalog_id}/push`, { bc_id: bc });
  assert.equal(pushed.sent, 0); assert.ok(pushed.feed.feed_id && pushed.feed.created, 'ligar ao TikTok cadastra o feed');
  const linked = await http('GET', `/api/catalogs/${pushed.catalog_id}`);
  assert.equal(linked.source, 'tiktok'); assert.equal(linked.bc_id, bc); assert.equal(linked.feed_url, rot.feed_url); assert.equal(linked.feed_mode, true);
  await feedTick();
  m0 = await mock();
  assert.equal(m0.products.filter((x) => x.catalog_id === pushed.catalog_id).length, 3, 'só os válidos vão no feed');
  assert.equal((await http('POST', `/api/catalogs/${pushed.catalog_id}/push`, {})).feed.created, false, 'feed não é cadastrado duas vezes');
  await http('POST', `/api/catalogs/${pushed.catalog_id}/review`);
  await http('PUT', `/api/catalogs/${pushed.catalog_id}/products/X9`, { price: 79.9 });
  await http('POST', `/api/catalogs/${pushed.catalog_id}/review`);
  assert.equal((await q(`SELECT sent_at FROM catalog_products WHERE catalog_id=$1 AND sku_id='X9'`, [pushed.catalog_id])).rows[0].sent_at, null, 'editado: esperando o TikTok ler');
  await feedTick();
  assert.equal((await mock()).products.find((x) => x.catalog_id === pushed.catalog_id && x.sku_id === 'X9').price_info.price, 79.9, 'preço novo chega pelo feed');
  await http('POST', `/api/catalogs/${pushed.catalog_id}/review`);
  assert.ok((await q(`SELECT sent_at FROM catalog_products WHERE catalog_id=$1 AND sku_id='X9'`, [pushed.catalog_id])).rows[0].sent_at, 'o TikTok leu a versão nova');
  { // aprovação automática: produto enviado e ainda sem análise é conferido sozinho; quando nada mais aguarda, registra e avisa
    const { autoReview } = await import('../src/services/catalog.js');
    await q(`UPDATE catalog_products SET review_status=NULL WHERE catalog_id=$1 AND sent_at IS NOT NULL`, [pushed.catalog_id]);
    await q(`UPDATE catalogs SET review_checked_at=NULL WHERE catalog_id=$1`, [pushed.catalog_id]);
    const ar = await W(() => autoReview());
    const ev = await q(`SELECT meta FROM events_log WHERE code='catalogo.analise_concluida' AND meta->>'catalog_id'=$1`, [pushed.catalog_id]);
    assert.ok(ar.done.some((c) => c.catalog_id === pushed.catalog_id) || ev.rows.length, 'análise concluída registrada');
    assert.ok(ev.rows.length >= 1 && Number(ev.rows[0].meta.approved) >= 1);
    const st = await q(`SELECT count(*)::int AS n FROM catalog_products WHERE catalog_id=$1 AND sent_at IS NOT NULL AND (review_status IS NULL OR review_status IN ('sent','processing'))`, [pushed.catalog_id]);
    assert.equal(st.rows[0].n, 0, 'nada mais aguardando');
    const again = await W(() => autoReview());
    assert.ok(!again.done.some((c) => c.catalog_id === pushed.catalog_id), 'não confere de novo o que já terminou');
    const set = await http('GET', '/api/settings');
    assert.ok(set.emails.labels.catalogo && set.emails.previews.catalogo?.assunto, 'aviso de catálogo aparece em Ajustes');
    ok('aprovação do catálogo conferida sozinha e avisada');
  }
  const vurl = 'https://lojateste.public.blob.vercel-storage.com/console/ws-1/produtos/x9-AbC.mp4';
  await http('PUT', `/api/catalogs/${pushed.catalog_id}/products/X9`, { video_link: vurl });
  await feedTick();
  assert.equal((await mock()).products.find((x) => x.catalog_id === pushed.catalog_id && x.sku_id === 'X9').video_info?.video_url, vurl, 'vídeo do produto vai ao TikTok pelo feed');
  assert.equal((await http('POST', `/api/catalogs/${pushed.catalog_id}/feed`, {})).created, false);
  assert.equal((await mock()).feeds.filter((x) => x.catalog_id === pushed.catalog_id).length, 1);
  // Frequência do feed: diário às 6h (mesmo feed, agenda nova), parado (feed apagado no TikTok, não volta sozinho) e de volta de hora em hora
  {
    const fid0 = (await http('GET', `/api/catalogs/${pushed.catalog_id}`)).tiktok_feed_id;
    let cf = await http('PUT', `/api/catalogs/${pushed.catalog_id}/feed`, { every: 'DAILY', hour: 6 });
    assert.deepEqual([cf.tiktok_feed_every, cf.tiktok_feed_hour, cf.tiktok_feed_id], ['DAILY', 6, fid0]);
    let tf = (await mock()).feeds.find((x) => x.catalog_id === pushed.catalog_id);
    assert.deepEqual([tf.schedule_param.interval_type, tf.schedule_param.hour, tf.schedule_param.source.uri], ['DAILY', 6, cf.feed_url]);
    await assert.rejects(http('PUT', `/api/catalogs/${pushed.catalog_id}/feed`, { every: 'DAILY', hour: 24 }), /400/);
    await assert.rejects(http('PUT', `/api/catalogs/${pushed.catalog_id}/feed`, { every: 'WEEKLY' }), /400/);
    cf = await http('PUT', `/api/catalogs/${pushed.catalog_id}/feed`, { every: 'OFF' });
    assert.deepEqual([cf.tiktok_feed_every, cf.tiktok_feed_id], ['OFF', null]);
    assert.ok(!(await mock()).feeds.some((x) => x.catalog_id === pushed.catalog_id), 'parado: feed apagado no TikTok');
    assert.ok((await mock()).products.some((x) => x.catalog_id === pushed.catalog_id), 'os produtos ficam lá');
    const { syncTikTokFeeds } = await import('../src/services/catalog.js');
    await q(`UPDATE catalogs SET tiktok_feed_checked_at=NULL WHERE catalog_id=$1`, [pushed.catalog_id]);
    await W(() => syncTikTokFeeds());
    await http('PUT', `/api/catalogs/${pushed.catalog_id}/products/X9`, { price: 69.9 });
    assert.equal((await http('POST', `/api/catalogs/${pushed.catalog_id}/push`, {})).feed.off, true);
    assert.ok(!(await mock()).feeds.some((x) => x.catalog_id === pushed.catalog_id), 'parado não volta sozinho');
    cf = await http('PUT', `/api/catalogs/${pushed.catalog_id}/feed`, { every: 'HOURLY' });
    assert.ok(cf.tiktok_feed_id && cf.tiktok_feed_id !== fid0 && cf.tiktok_feed_every === 'HOURLY', 'ligar de novo cadastra outro feed');
    tf = (await mock()).feeds.find((x) => x.catalog_id === pushed.catalog_id);
    assert.equal(tf.schedule_param.interval_type, 'HOURLY');
  }
  ok(`catálogo local ligado ao BC (${pushed.catalog_id}) por feed: o TikTok lê só os válidos, mudança chega na próxima leitura, nada enviado pela API`);
  const catCfg = { ...base, catalog: { catalog_id, bc_id: bc, product_set_id } };
  const tCat = await http('POST', '/api/templates', { name: 'Catálogo manual', kind: 'catalog_manual', config: catCfg });
  const tSmart = await http('POST', '/api/templates', { name: 'Catálogo Smart+', kind: 'catalog_smart', config: { ...catCfg, ad: { ...catCfg.ad, texts: ['REJEITAR este texto'] } } });

  step('Subir em massa: 50 campanhas em 5 contas');
  const active = conns.accounts.filter((a) => a.status === 'STATUS_ENABLE').map((a) => a.advertiser_id);
  assert.equal(active.length, 5);
  const req = { template_id: tWeb.id, advertiser_ids: active, video_ids: videos.map((v) => v.id), campaigns_per_account: 10, adgroups_per_campaign: 1, ads_per_adgroup: 1, distribution: 'rotate', name: 'Teste 50' };
  const prev = await http('POST', '/api/batches/preview', req);
  assert.equal(prev.totals.campaigns, 50); assert.equal(prev.totals.ads, 50);
  assert.equal(prev.totals.dailyBudget.BRL, 2500);
  ok(`prévia: ${prev.totals.campaigns} campanhas, ${prev.totals.ads} anúncios, R$ ${prev.totals.dailyBudget.BRL}/dia, ~${prev.totals.apiCalls} chamadas`);
  const t0 = Date.now();
  await assert.rejects(http('POST', '/api/batches', req), /escolha o pixel/);
  const b1 = await http('POST', '/api/batches', await withPixels(req));
  const d1 = await waitBatch(b1.batch.id);
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  const errs = d1.items.filter((i) => i.state === 'error');
  assert.equal(errs.length, 0, `erros: ${errs.map((e) => e.error).join(' | ')}`);
  let m = await mock();
  const campOfBatch = m.campaigns.filter((c) => /_L1_/.test(c.campaign_name));
  assert.equal(campOfBatch.length, 50, 'campanhas duplicadas ou faltando');
  assert.equal(new Set(campOfBatch.map((c) => c.campaign_name)).size, 50);
  assert.ok(campOfBatch.every((c) => c.operation_status === 'DISABLE'), 'campanha criada ativa');
  assert.equal(m.adgroups.filter((g) => /_L1_/.test(g.adgroup_name)).length, 50);
  assert.equal(m.ads.filter((a) => /_L1_/.test(a.ad_name)).length, 50);
  assert.equal(m.videos, 15, 'cada vídeo deveria subir 1x por conta (3 × 5)');
  const ad0 = m.ads.find((a) => /_L1_/.test(a.ad_name));
  assert.match(ad0.landing_page_url_list[0].landing_page_url, /utm_content=__CID_NAME__\|__CID__/);
  // Controle manual dentro do Smart+: 1 vídeo e 1 texto por anúncio, sem criativos automáticos, público e orçamento no conjunto
  assert.equal(ad0.creative_list.length, 1); assert.equal(ad0.ad_text_list.length, 1);
  // Identidade: sempre o nome do modelo, mesmo na conta que já tinha outra ("Outra Loja")
  const idName = (adv, iid) => (m.identities[adv] || []).find((i) => String(i.identity_id) === String(iid))?.display_name;
  const l1Ads = m.ads.filter((a) => /_L1_/.test(a.ad_name));
  assert.ok(l1Ads.length && l1Ads.every((a) => idName(a.advertiser_id, a.creative_list[0].creative_info.identity_id) === 'Loja Teste'), 'anúncio deveria sair com o nome do modelo');
  assert.equal(ad0.ad_configuration.creative_auto_add_toggle, false);
  const g0 = m.adgroups.find((g) => /_L1_/.test(g.adgroup_name));
  assert.deepEqual(g0.targeting_spec.age_groups, ['AGE_25_34', 'AGE_35_44']);
  assert.equal(g0.targeting_optimization_mode, 'MANUAL'); assert.equal(g0.budget_mode, 'BUDGET_MODE_DYNAMIC_DAILY_BUDGET'); assert.equal(Number(g0.budget), 50);
  assert.ok(campOfBatch.every((c) => c.smart && c.budget_optimize_on === false), 'campanha manual deveria sair pelo Smart+ sem CBO');
  assert.equal((m.perPath['campaign/create/'] || 0) + (m.perPath['adgroup/create/'] || 0) + (m.perPath['ad/create/'] || 0), 0, 'nada pelas rotas antigas');
  ok(`50/50 criadas em ${secs}s, todas pausadas, sem duplicar mesmo com resposta perdida e ${Math.round(Number(env.MOCK_FLAKY) * 100)}% de erro 40100; 15 envios de vídeo; UTMs no link`);
  ok(`chamadas ao simulador: ${m.calls} (${Object.entries(m.perPath).filter(([k]) => /create|upload/.test(k)).map(([k, v]) => `${k} ${v}`).join(', ')})`);

  step('Catálogo manual e Smart+');
  const b2 = await http('POST', '/api/batches', await withPixels({ template_id: tCat.id, advertiser_ids: active.slice(0, 2), video_ids: [videos[0].id], campaigns_per_account: 2, distribution: 'rotate', name: 'Catálogo' }));
  const b3 = await http('POST', '/api/batches', await withPixels({ template_id: tSmart.id, advertiser_ids: active.slice(0, 1), video_ids: [videos[1].id], campaigns_per_account: 2, distribution: 'rotate', name: 'Smart' }));
  const d2 = await waitBatch(b2.batch.id), d3 = await waitBatch(b3.batch.id);
  assert.equal(d2.items.filter((i) => i.state === 'done').length, 4, JSON.stringify(d2.items.map((i) => i.error)));
  assert.equal(d3.items.filter((i) => i.state === 'done').length, 2, JSON.stringify(d3.items.map((i) => i.error)));
  m = await mock();
  const catGroup = m.adgroups.find((g) => /_L2_/.test(g.adgroup_name));
  assert.equal(catGroup.catalog_id, catalog_id); assert.equal(catGroup.product_source, 'CATALOG');
  const catAd = m.ads.find((a) => a.adgroup_id === catGroup.adgroup_id);
  assert.equal(catAd.ad_configuration.product_set_id, product_set_id);
  assert.ok(m.campaigns.filter((c) => /_L[23]_/.test(c.campaign_name)).every((c) => c.smart && c.catalog_enabled && c.objective_type === 'WEB_CONVERSIONS'));
  assert.equal(m.campaigns.filter((c) => !c.smart).length, 0);
  const smartGroup = m.adgroups.find((g) => /_L3_/.test(g.adgroup_name));
  assert.equal(smartGroup.targeting_optimization_mode, 'AUTOMATIC');
  ok('catálogo manual: 4 campanhas com catálogo e conjunto de produtos; automático: 2 campanhas; tudo pelas rotas smart_plus');

  // Anúncio de catálogo: 1 anúncio por produto com o vídeo do próprio produto (video_link); produto sem vídeo fica de fora
  {
    await http('POST', `/api/catalogs/${catalog_id}/products`, { products: [
      { sku_id: 'K1', title: 'Kit 1', description: 'Kit um', price: 199.9, sale_price: 149.9, link: 'https://loja.exemplo.com/k1', image_link: 'https://img.exemplo.com/k1.jpg', brand: 'Marca', video_link: 'https://loja.exemplo.com/videos/k1.mp4' },
      { sku_id: 'K2', title: 'Kit 2', description: 'Kit dois', price: 299.9, link: 'https://loja.exemplo.com/k2', image_link: 'https://img.exemplo.com/k2.jpg', brand: 'Marca', video_link: 'https://loja.exemplo.com/videos/k2.mp4' },
    ], send: true });
    const genCfg = { ...catCfg, catalog: { ...catCfg.catalog, product_set_id: '' }, ad: { ...catCfg.ad, landing_page_url: '' } };
    const tGen = await http('POST', '/api/templates', { name: 'Anúncio de catálogo', kind: 'catalog_ads', config: genCfg });
    const st = await http('GET', '/api/status');
    assert.equal(st.kinds.catalog_ads.generated, true); assert.equal(st.kinds.catalog_ads_smart.generated, true);
    // produto novo (K3 já estava; K1/K2 mudaram) ainda não lido pelo TikTok: fica de fora até a leitura
    await http('PUT', `/api/catalogs/${catalog_id}/products/K4`, { title: 'Kit 4', description: 'Kit quatro', price: 49.9, link: 'https://loja.exemplo.com/k4', image_link: 'https://img.exemplo.com/k4.jpg', brand: 'Marca', video_link: 'https://loja.exemplo.com/videos/k4.mp4' });
    const pg0 = await http('POST', '/api/batches/preview', { template_id: tGen.id, advertiser_ids: active.slice(0, 2), video_ids: [], campaigns_per_account: 2, adgroups_per_campaign: 1 });
    assert.ok(pg0.warnings.some((w) => /1 produto\(s\) que o TikTok ainda não leu/.test(w)), JSON.stringify(pg0.warnings));
    await http('DELETE', `/api/catalogs/${catalog_id}/products/K4`);
    await feedTick(); // o TikTok lê o feed com os vídeos dos produtos
    await http('POST', `/api/catalogs/${catalog_id}/review`);
    const pg = await http('POST', '/api/batches/preview', { template_id: tGen.id, advertiser_ids: active.slice(0, 2), video_ids: [], campaigns_per_account: 2, adgroups_per_campaign: 1 });
    assert.equal(pg.totals.campaigns, 4); assert.equal(pg.totals.ads, 8, '1 anúncio por produto com vídeo (2) em cada campanha');
    assert.ok(pg.items[0].plan.adgroups[0].ads.every((a) => a.video_ids.length === 1 && a.sku));
    assert.ok(pg.warnings.some((w) => /1 produto\(s\) do catálogo sem vídeo/.test(w)), JSON.stringify(pg.warnings));
    const b4 = await http('POST', '/api/batches', await withPixels({ template_id: tGen.id, advertiser_ids: active.slice(0, 2), campaigns_per_account: 1, adgroups_per_campaign: 1, name: 'Anúncio de catálogo' }));
    const d4 = await waitBatch(b4.batch.id);
    assert.equal(d4.items.filter((i) => i.state === 'done').length, 2, JSON.stringify(d4.items.map((i) => i.error)));
    m = await mock();
    const re = new RegExp(`_L${b4.batch.id}_`);
    const gAds = m.ads.filter((a) => re.test(a.ad_name));
    assert.equal(gAds.length, 4);
    const pid = (sku) => String(m.products.find((x) => x.catalog_id === catalog_id && x.sku_id === sku).product_id);
    assert.ok(gAds.every((a) => a.creative_list.length === 1 && a.creative_list[0].creative_info.ad_format === 'SINGLE_VIDEO' && a.creative_list[0].creative_info.video_info?.video_id));
    assert.ok(gAds.every((a) => a.ad_configuration.product_specific_type === 'CUSTOMIZED_PRODUCTS' && a.ad_configuration.product_ids.length === 1 && a.ad_configuration.catalog_creative_toggle === false));
    assert.ok(gAds.every((a) => /^https:\/\/loja\.exemplo\.com\/k[12]\?utm_/.test(a.landing_page_url_list[0].landing_page_url)), 'link do próprio produto com UTMs');
    assert.deepEqual([...new Set(gAds.map((a) => a.ad_configuration.product_ids[0]))].sort(), [pid('K1'), pid('K2')].sort());
    const k1 = gAds.find((a) => /_ad01$/.test(a.ad_name) || a.ad_configuration.product_ids[0] === pid('K1'));
    assert.ok(k1);
    assert.ok(m.adgroups.filter((g) => re.test(g.adgroup_name)).every((g) => g.catalog_id === catalog_id && g.product_source === 'CATALOG'));
    assert.ok(m.campaigns.filter((c) => re.test(c.campaign_name)).every((c) => c.smart && c.catalog_enabled && c.operation_status === 'DISABLE'));
    // Espera do catálogo: com produtos enviados há pouco, campanha só depois de 1 h (o servidor de teste roda com 0 min)
    {
      const { catalogWait } = await import('../src/services/bulk.js');
      const cw = await W(() => catalogWait(catalog_id, 60));
      assert.ok(cw && cw.minutes_left > 50 && cw.minutes_left <= 60 && /liberam às \d{2}\/\d{2},? \d{2}:\d{2} \(faltam \d+ min\)/.test(cw.message), JSON.stringify(cw));
      assert.equal(await W(() => catalogWait(catalog_id, 0)), null, 'sem espera configurada, libera');
      const back = await q(`SELECT created_at FROM catalogs WHERE catalog_id=$1`, [catalog_id]);
      const sent = await q(`SELECT sku_id, sent_at, first_sent_at FROM catalog_products WHERE catalog_id=$1`, [catalog_id]);
      assert.ok(sent.rows.some((r) => r.first_sent_at), 'envio marca a 1ª ida ao TikTok');
      await q(`UPDATE catalogs SET created_at = now() - interval '2 hours' WHERE catalog_id=$1`, [catalog_id]);
      await q(`UPDATE catalog_products SET sent_at = now() - interval '61 minutes' WHERE catalog_id=$1 AND sent_at IS NOT NULL`, [catalog_id]);
      await q(`UPDATE catalog_products SET first_sent_at = now() - interval '61 minutes' WHERE catalog_id=$1 AND first_sent_at IS NOT NULL`, [catalog_id]);
      assert.equal(await W(() => catalogWait(catalog_id, 60)), null, 'depois de 1 h, libera');
      await q(`UPDATE catalog_products SET sent_at = now() - interval '10 minutes' WHERE catalog_id=$1 AND sku_id='K1'`, [catalog_id]);
      assert.equal(await W(() => catalogWait(catalog_id, 60)), null, 'produto só atualizado (preço, estoque) não trava lote novo');
      await q(`UPDATE catalog_products SET first_sent_at = now() - interval '10 minutes' WHERE catalog_id=$1 AND sku_id='K1'`, [catalog_id]);
      assert.ok((await W(() => catalogWait(catalog_id, 60)))?.minutes_left >= 49, 'produto novo enviado há 10 min: volta a esperar');
      await q(`UPDATE catalogs SET created_at=$2 WHERE catalog_id=$1`, [catalog_id, back.rows[0].created_at]);
      for (const r of sent.rows) await q(`UPDATE catalog_products SET sent_at=$3, first_sent_at=$4 WHERE catalog_id=$1 AND sku_id=$2`, [catalog_id, r.sku_id, r.sent_at, r.first_sent_at]);
    }
    ok('catálogo novo ou com produto enviado há menos de 1 h: campanha só depois, com o horário de liberação');
    // Feed da loja: o Kardume relê sozinho, atualiza pelo SKU, deixa fora de estoque quem saiu e manda o que mudou ao TikTok
    {
      const { syncStoreFeeds, updateCatalog } = await import('../src/services/catalog.js');
      const { config: cfgIn } = await import('../src/config.js');
      const feed = (body, status = 200) => fetch(`http://localhost:${MOCK}/__storefeed`, { method: 'POST', body: JSON.stringify({ body, status }) });
      const row = (sku, price, av = 'in stock') => `${sku};Produto ${sku};Descrição ${sku};${price};${av};https://img.exemplo.com/${sku}.jpg;https://loja.exemplo.com/${sku};Marca`;
      const head = 'sku_id;title;description;price;availability;image_url;landing_page_url;brand';
      await feed([head, row('F1', '10,00'), row('F2', '20,00')].join('\n'));
      const { catalog_id: fc } = await http('POST', '/api/catalogs', { bc_id: bc, name: 'Loja com feed', region: 'BR', currency: 'BRL' });
      const fUrl = `http://localhost:${MOCK}/loja/redir`;
      let c = await http('PATCH', `/api/catalogs/${fc}`, { store_feed_url: fUrl, store_feed_every_min: 15 });
      assert.equal(c.store_feed_every_min, 15);
      assert.equal(c.store_feed_url, fUrl);
      assert.deepEqual({ ok: c.store_feed_status.ok, received: c.store_feed_status.received, changed: c.store_feed_status.changed }, { ok: true, received: 2, changed: 2 }, JSON.stringify(c.store_feed_status));
      assert.ok(c.tiktok_feed_id, 'catálogo com produto: feed cadastrado no TikTok');
      await feedTick();
      let mp = await mock();
      const inTk = (sku) => mp.products.find((x) => x.catalog_id === fc && x.sku_id === sku);
      assert.ok(inTk('F1') && inTk('F2'), 'ligou o feed da loja: 1ª leitura na hora e o TikTok lê pelo feed do catálogo');
      // a loja muda: F1 com preço novo, F2 sai do feed, F3 entra
      await feed([head, row('F1', '12,50'), row('F3', '30,00')].join('\n'));
      const r2 = await http('POST', `/api/catalogs/${fc}/store-feed/read`);
      assert.deepEqual({ changed: r2.changed, out: r2.out_of_stock, sent: r2.sent }, { changed: 3, out: 1, sent: undefined }, JSON.stringify(r2));
      await feedTick();
      mp = await mock();
      assert.equal(inTk('F1').price_info.price, 12.5, 'preço novo chegou ao TikTok');
      assert.equal(inTk('F2').available, false, 'quem saiu do feed fica fora de estoque no TikTok');
      assert.ok(inTk('F3'), 'produto novo enviado');
      await http('POST', `/api/catalogs/${fc}/review`);
      assert.equal((await http('POST', `/api/catalogs/${fc}/store-feed/read`)).changed, 0, 'o TikTok já leu tudo: nada esperando');
      // worker: só lê quando passa o intervalo
      assert.equal((await W(() => syncStoreFeeds())).filter((x) => x.catalog_id === fc).length, 0, 'dentro do intervalo não relê');
      await q(`UPDATE catalogs SET store_feed_read_at = now() - interval '16 minutes' WHERE catalog_id=$1`, [fc]);
      await feed('', 500);
      const f1 = (await W(() => syncStoreFeeds())).find((x) => x.catalog_id === fc);
      assert.ok(f1 && f1.ok === false && f1.newly_failed && /500/.test(f1.error), JSON.stringify(f1));
      assert.equal((await http('POST', `/api/catalogs/${fc}/store-feed/read`)).newly_failed, false, 'avisa só na 1ª falha');
      assert.equal((await http('GET', `/api/catalogs/${fc}/products?limit=10`)).total, 3, 'falha na leitura não apaga produtos');
      // link interno é recusado (o servidor busca sozinho)
      cfgIn.allowPrivateUrls = false;
      await assert.rejects(W(() => updateCatalog(fc, { store_feed_url: 'http://127.0.0.1:9/feed.csv' })), /endereço interno/);
      cfgIn.allowPrivateUrls = true;
      c = await http('PATCH', `/api/catalogs/${fc}`, { store_feed_url: '' });
      assert.equal(c.store_feed_url, null, 'desliga o feed da loja');
      await http('DELETE', `/api/catalogs/${fc}`);
    }
    // Pixel do catálogo: o lote de catálogo usa só os pixels vinculados ao catálogo (um para o lote inteiro)
    {
      const px = await http('GET', `/api/catalogs/${catalog_id}/pixels`);
      assert.deepEqual(px.bound.map((p) => [p.code, p.name]), [['PXLOJA0001', 'Pixel Loja']], JSON.stringify(px.bound));
      assert.equal(px.bound[0].accounts, px.accounts_total, 'pixel da loja liberado em todas as contas do BC');
      const promo = px.options.find((p) => p.name === 'Pixel Promo');
      assert.ok(promo && promo.accounts === 1, 'pixel só de uma conta aparece para vincular');
      const ck = await http('POST', '/api/batches/check', { template_id: tGen.id, advertiser_ids: active.slice(0, 2) });
      assert.deepEqual(ck.catalog_pixels.bound, [{ code: 'PXLOJA0001', name: 'Pixel Loja' }]);
      assert.ok(ck.accounts.every((a) => a.ok && a.pixels.length === 1 && a.pixels[0].code === 'PXLOJA0001' && a.pixel.by === 'catalogo'), 'conta só oferece o pixel do catálogo');
      // catálogo novo, sem pixel: a conferência pede para vincular e oferece os pixels das contas
      const { catalog_id: c2 } = await http('POST', '/api/catalogs', { bc_id: bc, name: 'Sem pixel', region: 'BR', currency: 'BRL' });
      const t2 = await http('POST', '/api/templates', { name: 'Catálogo sem pixel', kind: 'catalog_ads', config: { ...genCfg, catalog: { ...genCfg.catalog, catalog_id: c2 } } });
      const ck2 = await http('POST', '/api/batches/check', { template_id: t2.id, advertiser_ids: active.slice(0, 2) });
      assert.equal(ck2.catalog_pixels.bound.length, 0);
      assert.deepEqual(ck2.catalog_pixels.options.map((p) => [p.code, p.accounts]).sort(), [['PXLOJA0001', 2], [promo.code, 1]].sort());
      // vincula o pixel que só a 1ª conta tem: a 2ª conta falha com o motivo
      const after = await http('POST', `/api/catalogs/${c2}/pixels`, { pixel_code: promo.code });
      assert.deepEqual(after.bound.map((p) => p.code), [promo.code]);
      assert.equal((await mock()).catalogPixels[c2].length, 1, 'vinculado no TikTok');
      await http('POST', `/api/catalogs/${c2}/pixels`, { pixel_code: promo.code });
      assert.equal((await mock()).catalogPixels[c2].length, 1, 'vincular de novo não duplica');
      const ck3 = await http('POST', '/api/batches/check', { template_id: t2.id, advertiser_ids: active.slice(0, 2) });
      assert.ok(ck3.accounts[0].ok && ck3.accounts[0].pixels[0].code === promo.code);
      assert.ok(!ck3.accounts[1].ok && /não está liberado nesta conta/.test(ck3.accounts[1].problems[0].text), JSON.stringify(ck3.accounts[1].problems));
      await assert.rejects(http('POST', `/api/catalogs/${c2}/pixels`, { pixel_code: 'NAOEXISTE' }), /não está em nenhuma conta/);
      await http('DELETE', `/api/templates/${t2.id}`); await http('DELETE', `/api/catalogs/${c2}`);
    }
    // Meta, etapa 2: o mesmo catálogo publicado na Meta por feed (formato da Meta), frequência, aprovação e pixel
    {
      const metaTick = async () => (await fetch(`http://localhost:${MOCK}/__metatick`, { method: 'POST' })).json();
      const metaState = async () => (await fetch(`http://localhost:${MOCK}/__metastate`)).json();
      const mconn = (await q('SELECT id FROM meta_connections WHERE NOT revoked ORDER BY id LIMIT 1')).rows[0].id;
      const lm = await http('POST', '/api/catalogs', { name: 'Loja na Meta', currency: 'BRL' });
      const prodM = (sku, title, price) => ({ sku_id: sku, title, description: `${title} para teste`, price, link: `https://loja.exemplo.com/${sku}`, image_link: `https://img.exemplo.com/${sku}.jpg`, brand: 'Marca', video_link: `https://loja.exemplo.com/videos/${sku}.mp4` });
      await http('POST', `/api/catalogs/${lm.catalog_id}/products`, { products: [prodM('M1', 'Kit Meta', 59.9), prodM('M2', 'Kit PROIBIDO', 39.9)] });
      let cm = await http('GET', `/api/catalogs/${lm.catalog_id}`);
      const csvM = await (await fetch(cm.meta_feed_url)).text();
      assert.ok(csvM.startsWith('id,title,description,availability,condition,price,link,image_link,brand,video[0].url') || /^id,title,description,availability,condition,price/.test(csvM), csvM.split('\n')[0]);
      assert.ok(csvM.includes('video[0].url') && csvM.includes('59.90 BRL') && csvM.includes('https://loja.exemplo.com/videos/M1.mp4'), 'feed da Meta com preço e vídeo');
      assert.equal((await q(`SELECT platform FROM feed_reads WHERE catalog_id=$1 ORDER BY id DESC LIMIT 1`, [lm.catalog_id])).rows[0].platform, 'meta');
      await assert.rejects(http('POST', `/api/catalogs/${lm.catalog_id}/meta`, { connection_id: mconn, meta_catalog_id: 'cat_x' }), /não está entre os liberados/);
      const pub = await http('POST', `/api/catalogs/${lm.catalog_id}/meta`, { connection_id: mconn });
      assert.ok(pub.feed_id && pub.created, 'publicar cria o catálogo na Meta e o feed');
      cm = await http('GET', `/api/catalogs/${lm.catalog_id}`);
      let ms = await metaState();
      const mf = ms.feeds.find((x) => x.catalog_id === cm.meta_catalog_id);
      assert.deepEqual([mf.schedule.interval, mf.schedule.url], ['HOURLY', cm.meta_feed_url], 'a Meta relê o link do Kardume de hora em hora');
      assert.ok(ms.cats.some((c) => c.id === cm.meta_catalog_id && c.name === 'Loja na Meta'));
      let rv = await http('POST', `/api/catalogs/${lm.catalog_id}/meta/review`);
      assert.equal(rv.not_read, 2, 'antes da leitura: esperando a Meta ler');
      await metaTick();
      rv = await http('POST', `/api/catalogs/${lm.catalog_id}/meta/review`);
      assert.deepEqual([rv.processing, rv.rejected], [1, 1]);
      assert.deepEqual(rv.problems.map((p) => [p.sku_id, p.reasons[0]]), [['M2', 'O produto não segue as Políticas de Comércio.']]);
      await metaTick();
      rv = await http('POST', `/api/catalogs/${lm.catalog_id}/meta/review`);
      assert.deepEqual([rv.approved, rv.rejected, rv.not_read], [1, 1, 0]);
      assert.ok((await q(`SELECT meta_first_seen_at, meta_synced_at FROM catalog_products WHERE catalog_id=$1 AND sku_id='M1'`, [lm.catalog_id])).rows[0].meta_synced_at, 'a Meta tem a versão atual');
      // mudou o preço: fica desatualizado até a Meta olhar de novo
      await http('PUT', `/api/catalogs/${lm.catalog_id}/products/M1`, { price: 49.9 });
      assert.equal((await q(`SELECT meta_synced_at FROM catalog_products WHERE catalog_id=$1 AND sku_id='M1'`, [lm.catalog_id])).rows[0].meta_synced_at, null);
      await metaTick();
      rv = await http('POST', `/api/catalogs/${lm.catalog_id}/meta/review`);
      assert.equal(rv.outdated, 1, 'preço novo: desatualizado na Meta');
      // frequência: diário às 6h de Brasília (a Meta recebe no fuso do Pacífico), parado e de volta
      const { brToPacific } = await import('../src/services/meta-catalog.js');
      assert.equal(brToPacific(6, new Date('2026-12-19T12:00:00Z')), 1, '6h Brasília = 1h no Pacífico em dezembro');
      assert.equal(brToPacific(6, new Date('2026-07-01T12:00:00Z')), 2, 'no horário de verão de lá, 2h');
      cm = await http('PUT', `/api/catalogs/${lm.catalog_id}/meta/feed`, { every: 'DAILY', hour: 6 });
      ms = await metaState();
      assert.deepEqual([ms.feeds.find((x) => x.id === cm.meta_feed_id).schedule.interval, ms.feeds.find((x) => x.id === cm.meta_feed_id).schedule.hour], ['DAILY', brToPacific(6)]);
      cm = await http('PUT', `/api/catalogs/${lm.catalog_id}/meta/feed`, { every: 'OFF' });
      assert.equal(cm.meta_feed_id, null);
      assert.ok(!(await metaState()).feeds.some((x) => x.catalog_id === cm.meta_catalog_id), 'parado: feed apagado na Meta');
      assert.equal((await http('POST', `/api/catalogs/${lm.catalog_id}/meta/feed`)).off, true, 'parado não volta sozinho');
      cm = await http('PUT', `/api/catalogs/${lm.catalog_id}/meta/feed`, { every: 'HOURLY' });
      assert.ok(cm.meta_feed_id, 'ligar de novo cadastra outro feed');
      // pixel ligado ao catálogo na Meta
      let pxm = await http('GET', `/api/catalogs/${lm.catalog_id}/meta/pixels`);
      assert.deepEqual([pxm.bound.length, pxm.options.map((x) => x.id).sort()], [0, ['px_900', 'px_901']]);
      pxm = await http('POST', `/api/catalogs/${lm.catalog_id}/meta/pixels`, { pixel_id: 'px_900' });
      assert.deepEqual(pxm.bound.map((x) => [x.id, x.name]), [['px_900', 'Pixel Loja (Meta)']]);
      await assert.rejects(http('POST', `/api/catalogs/${lm.catalog_id}/meta/pixels`, { pixel_id: 'px_x' }), /não está entre os liberados/);
      const { syncMetaCatalogs } = await import('../src/services/meta-catalog.js');
      await q(`UPDATE catalogs SET meta_review_checked_at=NULL, meta_feed_checked_at=NULL WHERE catalog_id=$1`, [lm.catalog_id]);
      const sm = await W(() => syncMetaCatalogs());
      assert.ok(sm.feeds >= 1 && sm.reviewed.some((r) => r.catalog_id === lm.catalog_id), 'o worker acompanha feed e aprovação');
      assert.ok((await http('GET', `/api/catalogs/${lm.catalog_id}`)).meta_feed_status?.interval === 'HOURLY');
      await http('DELETE', `/api/catalogs/${lm.catalog_id}`);
    }
    ok('Meta: catálogo publicado por feed no formato da Meta (com vídeo), lido de hora em hora; aprovado, reprovado com motivo e desatualizado; diário no fuso do Pacífico, parado e de volta; pixel ligado ao catálogo');
    // Meta, etapa 3: modelo da Meta, conferência, lote (tudo pausado, 1 anúncio por produto), revisão, ativar e pausar
    {
      const metaTick = async () => (await fetch(`http://localhost:${MOCK}/__metatick`, { method: 'POST' })).json();
      const metaState = async () => (await fetch(`http://localhost:${MOCK}/__metastate`)).json();
      const mconn = (await q('SELECT id FROM meta_connections WHERE NOT revoked ORDER BY id LIMIT 1')).rows[0].id;
      const lb = await http('POST', '/api/catalogs', { name: 'Loja Lote Meta', currency: 'BRL' });
      const pr = (sku, title, video) => ({ sku_id: sku, title, description: `${title} para teste`, price: 79.9, link: `https://loja.exemplo.com/${sku}`, image_link: `https://img.exemplo.com/${sku}.jpg`, brand: 'Marca', ...(video ? { video_link: `https://loja.exemplo.com/videos/${sku}.mp4` } : {}) });
      await http('POST', `/api/catalogs/${lb.catalog_id}/products`, { products: [pr('N1', 'Kit Norte', true), pr('N2', 'Kit Sem Vídeo', false), pr('N3', 'Kit Sul', true)] });
      await http('POST', `/api/catalogs/${lb.catalog_id}/meta`, { connection_id: mconn });
      const tM = await http('POST', '/api/templates', { name: 'Meta Loja', platform: 'meta', config: { mode: 'advantage', catalog: { catalog_id: lb.catalog_id }, page_id: 'pg_1', budget: { amount: 20 }, ad: { text: 'Confira o kit', call_to_action: 'SHOP_NOW' }, targeting: { countries: ['BR'], age_min: 18, age_max: 65 }, product: 'kitmeta' } });
      assert.deepEqual([tM.platform, tM.kind], ['meta', 'meta_catalog']);
      await assert.rejects(http('POST', '/api/batches/preview', { template_id: tM.id, advertiser_ids: ['act_1001'], campaigns_per_account: 1 }), /a Meta ainda não leu o feed/);
      await metaTick(); await metaTick();
      await http('POST', `/api/catalogs/${lb.catalog_id}/meta/review`);
      const pvM = await http('POST', '/api/batches/preview', { template_id: tM.id, advertiser_ids: ['act_1001'], campaigns_per_account: 2 });
      assert.deepEqual([pvM.platform, pvM.totals.campaigns, pvM.totals.ads], ['meta', 2, 4], 'só os produtos com vídeo: 2 por campanha');
      assert.ok(pvM.warnings.some((w) => /1 produto\(s\) do catálogo sem vídeo/.test(w)), JSON.stringify(pvM.warnings));
      // conferência: conta sem pagamento e desativada falham; sem pixel ligado ao catálogo a tela pede para ligar
      let ckM = await http('POST', '/api/batches/check', { template_id: tM.id, advertiser_ids: ['act_1001', 'act_1002', 'act_1003'] });
      assert.equal(ckM.catalog_pixels.bound.length, 0);
      await http('POST', `/api/catalogs/${lb.catalog_id}/meta/pixels`, { pixel_id: 'px_900' });
      ckM = await http('POST', '/api/batches/check', { template_id: tM.id, advertiser_ids: ['act_1001', 'act_1002', 'act_1003'] });
      assert.deepEqual(ckM.catalog_pixels.bound, [{ code: 'px_900', name: 'Pixel Loja (Meta)' }]);
      assert.deepEqual(ckM.accounts.map((a) => [a.advertiser_id, a.ok, a.pixels.map((p) => p.id).join()]), [['act_1001', true, 'px_900'], ['act_1002', false, ''], ['act_1003', false, '']]);
      assert.match(ckM.accounts[1].problems[0].text, /sem forma de pagamento/);
      assert.deepEqual(ckM.accounts[0].identity, { ok: true, name: 'Loja Teste', instagram: 'lojateste', create: false });
      await assert.rejects(http('POST', '/api/batches', { template_id: tM.id, advertiser_ids: ['act_1002'], pixels: { act_1002: 'px_900' } }), /não podem receber lote/);
      await assert.rejects(http('POST', '/api/batches', { template_id: tM.id, advertiser_ids: ['act_1001'] }), /escolha o pixel/);
      const bM = await http('POST', '/api/batches', { template_id: tM.id, advertiser_ids: ['act_1001'], campaigns_per_account: 2, pixels: { act_1001: 'px_900' }, name: 'Lote Meta' });
      assert.equal(bM.batch.platform, 'meta');
      const dM = await waitBatch(bM.batch.id);
      assert.ok(dM.items.every((i) => i.state === 'done'), JSON.stringify(dM.items.map((i) => i.error)));
      let st = await metaState();
      const objs = Object.entries(st.objs).map(([id, o]) => ({ id, ...o }));
      const camps = objs.filter((o) => o.type === 'campaign' && dM.items.some((i) => i.campaign_id === o.id));
      assert.equal(camps.length, 2); assert.ok(camps.every((c) => c.status === 'PAUSED' && c.promoted_object.product_catalog_id), 'campanhas de vendas com catálogo, pausadas');
      const sets = objs.filter((o) => o.type === 'adset' && camps.some((c) => c.id === o.campaign_id));
      assert.ok(sets.length === 2 && sets.every((x) => x.daily_budget === 2000 && x.promoted_object.pixel_id === 'px_900' && x.promoted_object.custom_event_type === 'PURCHASE' && x.targeting.targeting_automation.advantage_audience === 1), 'conjunto: R$ 20 em centavos, pixel do catálogo, Advantage+');
      const adsM = objs.filter((o) => o.type === 'ad' && sets.some((x) => x.id === o.adset_id));
      assert.equal(adsM.length, 4); assert.deepEqual([...new Set(adsM.map((a) => a.sku))].sort(), ['N1', 'N3'], 'um anúncio por produto com vídeo');
      const cr0 = st.objs[adsM[0].creative_id];
      assert.ok(cr0.spec.page_id === 'pg_1' && cr0.spec.instagram_user_id === 'ig_1' && cr0.dof.creative_features_spec.standard_enhancements.enroll_status === 'OPT_OUT' && /utm_campaign=\{\{campaign\.name\}\}\|\{\{campaign\.id\}\}/.test(cr0.url_tags), 'Página, Instagram, UTMs com IDs e sem melhorias automáticas');
      // a Meta revisa: N3 reprovado com o motivo
      await fetch(`http://localhost:${MOCK}/__metareview`, { method: 'POST', body: JSON.stringify({ reject_sku: 'N3' }) });
      const { syncReview } = await import('../src/services/bulk.js');
      await q(`UPDATE batch_items SET review=NULL WHERE batch_id=$1`, [bM.batch.id]);
      await W(() => syncReview(500));
      const rvM = (await http('GET', `/api/batches/${bM.batch.id}`)).items.flatMap((i) => i.review.ads);
      assert.deepEqual([rvM.filter((a) => a.status === 'APPROVED').length, rvM.filter((a) => a.status === 'REJECTED').length], [2, 2]);
      assert.ok(rvM.find((a) => a.status === 'REJECTED').reason.includes('promete resultado'), 'motivo da reprovação');
      const acM = await http('POST', `/api/batches/${bM.batch.id}/activate`, { onlyApproved: true });
      assert.deepEqual([acM.campaigns, acM.ads, acM.errors.length], [2, 2, 0]);
      st = await metaState();
      assert.ok(Object.values(st.objs).filter((o) => o.type === 'ad' && o.sku === 'N1').every((o) => o.status === 'ACTIVE') && Object.values(st.objs).filter((o) => o.type === 'ad' && o.sku === 'N3').every((o) => o.status === 'PAUSED'), 'só os aprovados ligam');
      const paM = await http('POST', `/api/batches/${bM.batch.id}/pause`);
      assert.equal(paM.campaigns, 2);
      const st2 = await metaState();
      assert.ok(camps.every((c) => st2.objs[c.id].status === 'PAUSED'), 'pausar desliga as campanhas na Meta');
      assert.ok((await http('GET', `/api/batches/${bM.batch.id}`)).batch.paused_at);
      // os lotes do TikTok não mudam: a lista traz a plataforma
      assert.ok((await http('GET', '/api/batches')).some((b) => b.id === bM.batch.id && b.platform === 'meta'));
      // Meta, etapa 4: gasto e situação no painel, ligar/pausar e orçamento, regra e venda atribuída pela UTM
      {
        const { syncMetaSpend, syncMetaAdgroups, syncMetaAds } = await import('../src/services/meta-spend.js');
        await W(() => syncMetaAdgroups()); await W(() => syncMetaSpend()); await W(() => syncMetaAds());
        const sdM = (await q(`SELECT * FROM spend_daily WHERE advertiser_id='act_1001'`)).rows;
        assert.ok(sdM.length === 2 && sdM.every((r) => Number(r.spend) === 12.34 && Number(r.conversions) === 1), 'gasto da Meta por conjunto, com a compra');
        const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
        const ovM = await http('GET', `/api/overview?level=campaign&from=${today}&to=${today}&plat=meta`);
        assert.equal(ovM.rows.length, 2); assert.ok(ovM.rows.every((r) => r.account === 'Conta Meta 01' && r.active === false), 'campanhas da Meta com o nome da conta e pausadas');
        assert.equal(Number(ovM.totals.spend), 24.68);
        const ovT = await http('GET', `/api/overview?level=campaign&from=${today}&to=${today}&plat=tiktok`);
        assert.ok(!ovT.rows.some((r) => String(r.advertiser_id).startsWith('act_')), 'TikTok sem as campanhas da Meta');
        const ovA = await http('GET', `/api/overview?level=account&from=${today}&to=${today}`);
        assert.ok(ovA.rows.some((r) => r.id === 'act_1001' && r.name === 'Conta Meta 01'), 'Todas: a conta da Meta entra junto, com o nome');
        assert.equal((await q(`SELECT count(*)::int AS n FROM ad_spend_daily WHERE advertiser_id='act_1001'`)).rows[0].n, 2, 'gasto por anúncio (os 2 ligados)');
        // ligar uma campanha e mudar o orçamento de um conjunto pela tela
        const c0 = ovM.rows[0].id;
        await http('POST', '/api/status-update', { advertiser_id: 'act_1001', level: 'campaign', ids: [c0], status: 'ENABLE' });
        let stM = await metaState();
        assert.equal(stM.objs[c0].status, 'ACTIVE');
        assert.equal((await q('SELECT status FROM campaigns WHERE campaign_id=$1', [c0])).rows[0].status, 'ENABLE');
        const g0 = sdM[0].adgroup_id;
        await http('POST', '/api/budget-update', { advertiser_id: 'act_1001', level: 'adgroup', id: g0, budget: '35,50' });
        stM = await metaState();
        assert.equal(stM.objs[g0].daily_budget, 3550, 'orçamento em centavos na Meta');
        await assert.rejects(http('POST', '/api/budget-update', { advertiser_id: 'act_1001', level: 'adgroup', id: g0, budget: '0,50' }), /Meta recusou.*mínimo/);
        await http('POST', '/api/status-update', { advertiser_id: 'act_1001', level: 'campaign', ids: [c0], status: 'DISABLE' });
        // venda com as UTMs da Meta (nome|ID): atribuída à campanha, ao conjunto e ao anúncio
        const { recordSale } = await import('../src/services/sales.js');
        const adM = adsM.find((a) => a.adset_id === g0);
        const camp0 = st.objs[g0].campaign_id;
        await http('PUT', '/api/settings', { meta_events: { enabled: true } });
        assert.equal((await http('GET', '/api/settings')).meta_events.enabled, true);
        const sl = await W(() => recordSale('metateste', { code: 'MS1', sale_amount: 79.9, sale_status_enum: 2, customer: { email: 'Cliente@Exemplo.com' }, metadata: { utm_source: 'fb', utm_campaign: `x|${camp0}`, utm_medium: `y|${g0}`, utm_content: `z|${adM.id}` } }, { waitEvent: true }));
        assert.deepEqual([sl.campaign_id, sl.adgroup_id, sl.ad_id], [camp0, g0, adM.id]);
        const evM = (await metaState()).events || [];
        assert.ok(evM.some((e) => e.pixel === 'px_900' && e.event_name === 'Purchase' && e.event_id === 'metateste:MS1' && e.custom_data.value === 79.9 && /^[a-f0-9]{64}$/.test(e.user_data.em[0])), 'venda volta para a Meta pelo pixel do lote, com e-mail cifrado');
        assert.equal((await q(`SELECT event_status FROM sales WHERE id='metateste:MS1'`)).rows[0].event_status, 'sent');
        await http('PUT', '/api/settings', { meta_events: { enabled: false } });
        const ovS = await http('GET', `/api/overview?level=campaign&from=${today}&to=${today}&plat=meta`);
        assert.equal(ovS.rows.find((r) => r.id === camp0).sales, 1, 'venda da Meta aparece na campanha');
        await q(`DELETE FROM sales WHERE id='metateste:MS1'`);
        // regra: conjunto da Meta que gastou sem vender é pausado na Meta
        const { evaluate } = await import('../src/services/rules.js');
        const dec = await W(() => evaluate({ enabled: true, min_spend: 5, min_roi: 1 }));
        assert.ok(dec.decisions.some((d) => d.advertiser_id === 'act_1001' && d.action === 'pause'), JSON.stringify(dec.decisions.filter((d) => d.advertiser_id === 'act_1001')));
      }
      await http('DELETE', `/api/templates/${tM.id}`);
    }
    ok('Meta: modelo próprio, conferência (pagamento, Página, pixel do catálogo), lote com campanhas de vendas pausadas e 1 anúncio por produto com vídeo, revisão com motivo, ativa só aprovados e pausa');
    ok('pixel do catálogo: vinculado uma vez, o lote só oferece esse pixel; conta sem ele é avisada; catálogo sem pixel vincula na hora');
    ok('feed da loja: relê no intervalo, atualiza pelo SKU, quem sai fica fora de estoque e o que mudou vai sozinho ao TikTok');
    // Foto da identidade: sobe a foto em cada conta, cria a identidade com nome + foto e reaproveita no lote seguinte
    {
      const photo = 'https://img.exemplo.com/avatar-loja.jpg';
      const tPh = await http('POST', '/api/templates', { name: 'Catálogo com foto', kind: 'catalog_ads', config: { ...genCfg, identity: { display_name: 'Loja Foto', image_url: photo } } });
      const ckPh = await http('POST', '/api/batches/check', { template_id: tPh.id, advertiser_ids: active.slice(0, 1) });
      assert.deepEqual(ckPh.accounts[0].identity, { ok: true, name: 'Loja Foto', create: true, photo: true });
      const run = async () => { const b = await http('POST', '/api/batches', await withPixels({ template_id: tPh.id, advertiser_ids: active.slice(0, 1), campaigns_per_account: 1, adgroups_per_campaign: 1 })); return waitBatch(b.batch.id).then((d) => ({ b, d })); };
      const r1 = await run();
      assert.ok(r1.d.items.every((i) => i.state === 'done'), JSON.stringify(r1.d.items.map((i) => i.error)));
      let mp = await mock();
      const mine = (mp.identities[active[0]] || []).filter((i) => i.display_name === 'Loja Foto');
      assert.equal(mine.length, 1); assert.equal(mine[0].image_url, photo, 'identidade criada com a foto');
      const phAds = mp.ads.filter((a) => new RegExp(`_L${r1.b.batch.id}_`).test(a.ad_name));
      assert.ok(phAds.length && phAds.every((a) => String(a.creative_list[0].creative_info.identity_id) === String(mine[0].identity_id)), 'anúncios com a identidade da foto');
      assert.equal((await http('POST', '/api/batches/check', { template_id: tPh.id, advertiser_ids: active.slice(0, 1) })).accounts[0].identity.create, false, 'depois de criada, reaproveita');
      await run();
      mp = await mock();
      assert.equal((mp.identities[active[0]] || []).filter((i) => i.display_name === 'Loja Foto').length, 1, 'não cria outra no lote seguinte');
      const row = await q('SELECT identity_id FROM identity_photos WHERE advertiser_id=$1 AND display_name=$2 AND image_url=$3', [active[0], 'Loja Foto', photo]);
      assert.equal(row.rows[0]?.identity_id, String(mine[0].identity_id));
      await http('DELETE', `/api/templates/${tPh.id}`);
    }
    ok('foto da identidade: enviada à conta, identidade criada com nome + foto e reaproveitada no lote seguinte');
    // produto que sai do ar (sem estoque) depois de aprovado: a conferência de catálogo em uso pega e avisa; o lote deixa de fora
    {
      const { autoReview } = await import('../src/services/catalog.js');
      await q(`UPDATE catalog_products SET review_status='approved' WHERE catalog_id=$1 AND sku_id IN ('K1','K2')`, [catalog_id]);
      await http('POST', `/api/catalogs/${catalog_id}/products`, { products: [
        { sku_id: 'K2', title: 'Kit 2', description: 'Kit dois', price: 299.9, link: 'https://loja.exemplo.com/k2', image_link: 'https://img.exemplo.com/k2.jpg', brand: 'Marca', video_link: 'https://loja.exemplo.com/videos/k2.mp4', availability: 'out of stock' },
      ], send: true });
      await feedTick();
      assert.equal((await mock()).products.find((x) => x.catalog_id === catalog_id && x.sku_id === 'K2').available, false);
      await q(`UPDATE catalogs SET review_checked_at = now() - interval '4 hours' WHERE catalog_id=$1`, [catalog_id]);
      await q(`UPDATE catalog_products SET review_status='approved' WHERE catalog_id=$1 AND sku_id IN ('K1','K2')`, [catalog_id]);
      const ar = await W(() => autoReview({ max: 20 }));
      const off = ar.offline.find((c) => c.catalog_id === catalog_id);
      assert.ok(off && off.skus.includes('K2') && !off.skus.includes('K1'), JSON.stringify(ar.offline));
      const k2 = (await q(`SELECT review_status FROM catalog_products WHERE catalog_id=$1 AND sku_id='K2'`, [catalog_id])).rows[0];
      assert.equal(k2.review_status, 'unavailable', 'aprovado na análise mas sem estoque = indisponível');
      const pOff = await http('POST', '/api/batches/preview', { template_id: tGen.id, advertiser_ids: active.slice(0, 1), video_ids: [], campaigns_per_account: 1, adgroups_per_campaign: 1 });
      assert.equal(pOff.totals.ads, 1, 'indisponível fica de fora'); assert.equal(pOff.items[0].plan.adgroups[0].ads[0].sku, 'K1');
      assert.ok(pOff.warnings.some((w) => /1 produto\(s\) indisponível/.test(w)), JSON.stringify(pOff.warnings));
      const again = await W(() => autoReview({ max: 20 }));
      assert.ok(!again.offline.some((c) => c.catalog_id === catalog_id), 'não avisa de novo');
    }
    ok('produto aprovado que fica sem estoque vira "indisponível", é avisado e fica de fora do próximo lote');
    // catálogo sem nenhum vídeo: recusa com motivo
    await http('POST', `/api/catalogs/${catalog_id}/products`, { products: ['K1', 'K2'].map((k) => ({ sku_id: k, title: `Kit ${k}`, description: 'x', price: 10, link: `https://loja.exemplo.com/${k}`, image_link: `https://img.exemplo.com/${k}.jpg`, brand: 'Marca' })), send: false });
    await assert.rejects(http('POST', '/api/batches/preview', { template_id: tGen.id, advertiser_ids: active.slice(0, 1), campaigns_per_account: 1 }), /video_link/);
    // modelo de vídeo continua exigindo vídeo
    await assert.rejects(http('POST', '/api/batches/preview', { template_id: tCat.id, advertiser_ids: active.slice(0, 1), video_ids: [], campaigns_per_account: 1 }), /vídeo/);
    ok('anúncio de catálogo: 2 campanhas, 4 anúncios (1 por produto, com o vídeo do produto e ligado a ele), produto sem vídeo fica de fora, tudo pausado');
  }

  // Smart+ automático: 1 anúncio por conjunto com todos os vídeos
  const tAuto = await http('POST', '/api/templates', { name: 'Site automático', kind: 'web_smart', config: base });
  const pAuto = await http('POST', '/api/batches/preview', { template_id: tAuto.id, advertiser_ids: active.slice(0, 1), video_ids: videos.map((v) => v.id), campaigns_per_account: 2, distribution: 'all' });
  assert.equal(pAuto.totals.ads, 2); assert.deepEqual(pAuto.items[0].plan.adgroups[0].ads[0].video_ids.length, 3);
  ok('automático: 1 anúncio com os 3 vídeos por conjunto');
  // ordem de marcação dos vídeos = ordem do rodízio; uso dos modelos na lista; causa do erro em código
  const rev = videos.map((v) => v.id).reverse();
  const pRev = await http('POST', '/api/batches/preview', { ...req, video_ids: rev, advertiser_ids: active.slice(0, 1), campaigns_per_account: 3 });
  assert.deepEqual(pRev.items.map((i) => i.plan.adgroups[0].ads[0].video_ids[0]), rev, 'rodízio deveria seguir a ordem marcada');
  const tplList = await http('GET', '/api/templates');
  const tw = tplList.find((t) => t.id === tWeb.id);
  assert.equal(tw.uses, 1); assert.ok(tw.last_used);
  assert.equal(tplList.find((t) => t.id === tAuto.id).uses, 0);
  const lotes = await http('GET', '/api/batches');
  assert.equal(lotes.find((x) => x.id === b1.batch.id).accounts, 5);
  assert.equal(lotes.find((x) => x.id === b1.batch.id).input.campaigns_per_account, 10, 'lote devolve as escolhas (Repetir lote)');
  assert.ok('error_kind' in (await http('GET', `/api/batches/${b1.batch.id}`)).items[0]);
  const { errorKind } = await import('../src/services/bulk.js');
  assert.equal(errorKind('TikTok 0.1: conta 7 sem pixel com o nome "X"'), 'pixel');
  assert.equal(errorKind('TikTok 40100: too many requests'), 'rate');
  {
    const { offeredKinds } = await import('../src/tiktok/payloads.js');
    assert.deepEqual(offeredKinds('catalog_ads,catalog_ads_smart'), ['catalog_ads', 'catalog_ads_smart'], 'padrão: só anúncio de catálogo');
    const { brTime, tiktokTime } = await import('../src/util.js');
    assert.equal(tiktokTime(brTime('2026-12-18T10:00')), '2026-12-18 13:00:00', 'início do modelo é horário de Brasília');
    assert.equal(tiktokTime(brTime('2026-12-18T22:30')), '2026-12-19 01:30:00');
    assert.ok(offeredKinds('all').includes('web'));
  }
  ok('rodízio na ordem marcada; modelos com contagem de uso; lotes com nº de contas; erro com causa (error_kind)');
  {
    // Antes de criar: pixel e identidade conta por conta
    const ck = await http('POST', '/api/batches/check', { template_id: tWeb.id, advertiser_ids: active.slice(0, 2) });
    assert.equal(ck.failing, 0); assert.ok(ck.accounts.every((a) => a.ok && a.pixel.ok && a.identity.ok && a.pixel.name === 'Pixel Loja'));
    const tPix = await http('POST', '/api/templates', { name: 'Pixel errado', kind: 'web', config: { ...base, product: 'semPixel', pixel: { mode: 'name', name: 'Pixel Que Nao Existe' } } });
    // Pixel com o nome do modelo não existe: a conta não falha, mas a sugestão avisa e a pessoa escolhe entre os pixels da conta
    const ck2 = await http('POST', '/api/batches/check', { template_id: tPix.id, advertiser_ids: [...active.slice(0, 2), '7200000000000000006'] });
    assert.equal(ck2.failing, 1); assert.ok(ck2.accounts.slice(0, 2).every((a) => a.pixel.name_missing === 'Pixel Que Nao Existe' && a.pixel.by === 'primeiro'));
    assert.equal(ck2.accounts[2].problems[0].kind, 'account', 'conta suspensa avisada');
    // A 1ª conta tem 2 pixels: a lista vem inteira e a escolha anterior volta pré-selecionada
    assert.deepEqual(ck.accounts[0].pixels.map((p) => p.name), ['Pixel Loja', 'Pixel Promo']);
    const promo = ck.accounts[0].pixels[1].id;
    const ck3 = await http('POST', '/api/batches/check', { template_id: tWeb.id, advertiser_ids: active.slice(0, 1), pixels: { [active[0]]: promo } });
    assert.equal(ck3.accounts[0].pixel.id, promo); assert.equal(ck3.accounts[0].pixel.by, 'escolhido');
    // Evento do modelo: o pixel sem o evento vem marcado e a sugestão prefere o que tem; erro do TikTok vira pixel_event
    const tEv = await http('POST', '/api/templates', { name: 'Evento pedido', kind: 'web', config: { ...base, product: 'eventoPedido', optimization_event: 'ON_WEB_ORDER' } });
    const ck4 = await http('POST', '/api/batches/check', { template_id: tEv.id, advertiser_ids: active.slice(0, 1), pixels: { [active[0]]: promo } });
    assert.equal(ck4.accounts[0].event, 'ON_WEB_ORDER');
    assert.deepEqual(ck4.accounts[0].pixels.map((p) => p.has_event), [true, false]);
    const bEv = await http('POST', '/api/batches', { template_id: tEv.id, advertiser_ids: active.slice(0, 1), video_ids: [videos[0].id], campaigns_per_account: 1, name: 'Pixel sem evento', pixels: { [active[0]]: promo } });
    const dEv = await waitBatch(bEv.batch.id);
    assert.equal(dEv.items[0].state, 'error'); assert.equal(dEv.items[0].error_kind, 'pixel_event', dEv.items[0].error);
    // Lote com o 2º pixel escolhido: o conjunto sai com ele, não com o primeiro
    const bP = await http('POST', '/api/batches', { template_id: tWeb.id, advertiser_ids: active.slice(0, 1), video_ids: [videos[0].id], campaigns_per_account: 1, name: 'Pixel escolhido', product: 'pixelEscolhido', pixels: { [active[0]]: promo } });
    const dP = await waitBatch(bP.batch.id);
    assert.equal(dP.items[0].state, 'done', dP.items[0].error || '');
    assert.equal(dP.batch.config.pixel.by_account[active[0]], promo);
    assert.equal((await mock()).adgroups.find((g) => g.campaign_id === dP.items[0].campaign_id)?.pixel_id, promo, 'conjunto com o pixel escolhido');
    await assert.rejects(http('POST', '/api/batches/check', { template_id: 999999, advertiser_ids: active }), /404/);
    // Refazer um item só e tempo estimado
    const b4 = await http('POST', '/api/batches', await withPixels({ template_id: tPix.id, advertiser_ids: active.slice(0, 1), video_ids: [videos[0].id], campaigns_per_account: 2, distribution: 'rotate', name: 'Sem pixel' }, '123'));
    const d4 = await waitBatch(b4.batch.id);
    assert.equal(d4.items.filter((i) => i.state === 'error').length, 2); assert.equal(d4.eta, null);
    assert.ok(d4.items.every((i) => Array.isArray(i.video_errors)), 'item com erro lista os vídeos que falharam na conta');
    const it4 = d4.items[0];
    assert.equal((await http('POST', `/api/batches/${b4.batch.id}/items/${it4.id}/retry`)).ok, true);
    const d4b = await http('GET', `/api/batches/${b4.batch.id}`);
    assert.ok(['pending', 'working', 'error'].includes(d4b.items.find((i) => i.id === it4.id).state));
    assert.equal(d4b.items.find((i) => i.id === d4.items[1].id).state, 'error', 'o outro erro continua parado');
    await assert.rejects(http('POST', `/api/batches/${b1.batch.id}/items/${d1.items[0].id}/retry`), /400/);
    await assert.rejects(http('POST', `/api/batches/${b1.batch.id}/items/${it4.id}/retry`), /400/);
    await waitBatch(b4.batch.id);
    // Modelo já usado em lote pode ser apagado: o lote fica como "modelo excluído"
    assert.equal((await http('DELETE', `/api/templates/${tPix.id}`)).ok, true);
    assert.equal((await http('GET', '/api/batches')).find((b) => b.id === b4.batch.id).template_id, null);
    const { etaOf } = await import('../src/services/bulk.js');
    const t = Date.now(), at = (s) => new Date(t - s * 1000).toISOString();
    const eta = etaOf([{ state: 'done', updated_at: at(60) }, { state: 'done', updated_at: at(40) }, { state: 'error', updated_at: at(20) }, { state: 'done', updated_at: at(0) }, { state: 'pending' }, { state: 'pending' }, { state: 'working' }], t);
    assert.equal(eta.open, 3); assert.equal(eta.per_min, 3); assert.equal(eta.seconds, 60);
    assert.equal(etaOf([{ state: 'pending' }]).seconds, null); assert.equal(etaOf([{ state: 'done', updated_at: at(1) }]), null);
    // Refazer um vídeo numa conta
    const rv = await http('POST', `/api/videos/${videos[0].id}/retry`, { advertiser_id: active[0] });
    assert.equal(rv.ok, true); assert.equal(typeof rv.requeued, 'number');
    await assert.rejects(http('POST', '/api/videos/999999/retry', { advertiser_id: active[0] }), /404/);
    await assert.rejects(http('POST', `/api/videos/${videos[0].id}/retry`, { advertiser_id: 'nao-existe' }), /404/);
    await waitBatch(b4.batch.id);
  }
  ok('antes de criar: pixel e identidade por conta (pixel faltando e conta suspensa avisados); refazer um item só; tempo estimado pelo ritmo real; refazer um vídeo numa conta');

  step('Revisão dos anúncios e ativação');
  await sleep(3500);
  const { syncReview } = await import('../src/services/bulk.js');
  await W(() => syncReview(100));
  const d3r = await http('GET', `/api/batches/${b3.batch.id}`);
  const rej = d3r.items.flatMap((i) => i.review.ads).filter((a) => /REJECT/.test(a.status));
  assert.equal(rej.length, 2); assert.match(rej[0].reason, /simulado/);
  ok('anúncio reprovado aparece com o motivo');
  const act = await http('POST', `/api/batches/${b1.batch.id}/activate`, {});
  assert.equal(act.campaigns, 50); assert.equal(act.ads, 50); assert.equal(act.errors.length, 0);
  m = await mock();
  assert.ok(m.adgroups.filter((g) => /_L1_/.test(g.adgroup_name)).every((g) => g.status === 'ENABLE'));
  const act3 = await http('POST', `/api/batches/${b3.batch.id}/activate`, { onlyApproved: true });
  assert.equal(act3.ads, 0, 'reprovado não deveria ativar');
  ok('"Ativar tudo" ativou 50 campanhas, 50 conjuntos, 50 anúncios; "só aprovados" não ativou os reprovados');
  {
    // Pausar o lote: desliga as campanhas dele no TikTok; ativar de novo tira a marca de pausado
    const pz = await http('POST', `/api/batches/${b1.batch.id}/pause`);
    assert.equal(pz.campaigns, 50); assert.equal(pz.errors.length, 0);
    const ids1 = new Set(d1.items.map((i) => i.campaign_id));
    assert.ok((await mock()).campaigns.filter((c) => ids1.has(c.campaign_id)).every((c) => c.operation_status === 'DISABLE'), 'campanhas do lote pausadas');
    assert.ok((await http('GET', `/api/batches/${b1.batch.id}`)).batch.paused_at, 'lote marcado como pausado');
    assert.ok((await http('GET', '/api/batches')).find((b) => b.id === b1.batch.id).paused_at);
    await http('POST', `/api/batches/${b1.batch.id}/activate`, {});
    assert.equal((await http('GET', `/api/batches/${b1.batch.id}`)).batch.paused_at, null);
    assert.ok((await mock()).campaigns.filter((c) => ids1.has(c.campaign_id)).every((c) => c.operation_status === 'ENABLE'));
    ok('"Pausar o lote" desliga as 50 campanhas no TikTok; "Ativar de novo" religa');
    // Revisão conferida com o lote pausado é refeita depois de ligar
    assert.ok((await http('GET', `/api/batches/${b1.batch.id}`)).items.some((i) => i.review?.ads?.some((a) => /DISABLE/.test(a.status))), 'antes: revisão do lote pausado');
    await W(() => syncReview(200));
    const r1 = (await http('GET', `/api/batches/${b1.batch.id}`)).items.flatMap((i) => i.review?.ads || []);
    assert.ok(r1.length && r1.every((a) => a.status === 'AD_STATUS_DELIVERY_OK'), 'depois de ligar, revisão atualizada');
    ok('revisão conferida com o lote pausado é refeita depois de ligar');
  }

  step('Vendas pelo webhook');
  const gw = await http('POST', '/api/gateways', { name: 'perfectpay', currency: 'BRL' });
  const items = d1.items;
  const g1 = items[0].plan.adgroups[0], g2 = items[1].plan.adgroups[0];
  const sale = (code, amount, g, status = 2) => ({ code, sale_amount: amount, sale_status_enum: status, currency_enum: 1, customer: { email: 'Cliente@Exemplo.com' },
    metadata: g ? { utm_source: 'tiktok', utm_campaign: `${items[0].campaign_name}|${items.find((i) => i.plan.adgroups[0] === g).campaign_id}`, utm_medium: `${g.name}|${g.adgroup_id}`, utm_content: `${g.ads[0].name}|${g.ads[0].ad_id}` } : {} });
  const r1 = await http('POST', gw.url.replace(env.PUBLIC_URL, ''), sale('PPV1', 297, g1));
  assert.equal(r1.attributed, true);
  const r1b = await http('POST', gw.url.replace(env.PUBLIC_URL, ''), sale('PPV1', 297, g1));
  assert.equal(r1b.duplicate, true);
  await http('POST', gw.url.replace(env.PUBLIC_URL, ''), sale('PPV2', 97, null));
  await http('POST', gw.url.replace(env.PUBLIC_URL, ''), sale('PPV3', 197, g2));
  await http('POST', gw.url.replace(env.PUBLIC_URL, ''), sale('PPV3', 197, g2, 7));
  await assert.rejects(http('POST', `/webhooks/sales/perfectpay?s=errado`, sale('X', 1, g1)));
  const sales = await http('GET', '/api/sales');
  assert.equal(sales.length, 3);
  assert.equal(sales.find((s) => s.id === 'perfectpay:PPV1').adgroup_id, g1.adgroup_id);
  assert.equal(sales.find((s) => s.id === 'perfectpay:PPV3').status, 'refunded');
  assert.equal((await http('GET', '/api/sales?filter=unattributed')).length, 1);
  ok('venda ligada ao conjunto pela UTM; webhook repetido não duplica; estorno marcado; sem UTM fica "sem atribuição"; segredo errado recusado');
  {
    const sum0 = await http('GET', '/api/sales/summary');
    assert.equal(sum0.approved, 2); assert.equal(sum0.refunded, 1); assert.equal(sum0.unattributed, 1); assert.equal(Number(sum0.unattributed_amount), 97); assert.ok(sum0.last_at);
    const v1 = (await http('GET', '/api/sales')).find((x) => x.id === 'perfectpay:PPV1');
    assert.equal(v1.source, 'tiktok'); assert.equal(v1.matched, true); assert.ok(!('raw' in v1), 'lista não devolve o corpo cru do webhook');
    assert.equal((await http('GET', '/api/sales?filter=unattributed'))[0].reason, 'no_utm');
    assert.equal((await http('GET', '/api/sales?filter=attributed')).length, 1);
    assert.equal((await http('GET', '/api/sales?q=PPV3')).length, 1);
    assert.equal((await http('GET', '/api/sales?limit=1&offset=1')).length, 1);
    assert.equal((await http('GET', '/api/sales?from=2000-01-01&to=2000-01-02')).length, 0);
    assert.equal((await http('GET', '/api/sales/summary?gateway=outro')).total, 0);
    const gw1 = (await http('GET', '/api/gateways')).find((x) => x.key === 'perfectpay');
    assert.equal(gw1.sales, 3); assert.ok(gw1.last_at);
    const { productOf, unattributedReason } = await import('../src/services/sales.js');
    assert.equal(productOf({ product: { name: 'Kit Skincare' } }), 'Kit Skincare'); assert.equal(productOf({ items: [{ title: 'Ebook' }] }), 'Ebook'); assert.equal(productOf({ code: 1 }), null);
    assert.equal(unattributedReason({ utm_source: 'ig' }), 'other_source'); assert.equal(unattributedReason({ utm_source: 'tiktok' }), 'no_id');
  }
  ok('vendas: totais do recorte, filtros (aba, busca, período, gateway, página), origem, motivo sem atribuição, produto e última venda por gateway');
  {
    // Chargeback separado do reembolso, venda de teste (gateway, botão e manual) e envio ao TikTok com resultado
    const url = gw.url.replace(env.PUBLIC_URL, '');
    const { statusOf, isTestSale, utmIssues } = await import('../src/services/sales.js');
    assert.equal(statusOf({ order_status: 'chargedback' }, true), 'chargeback'); assert.equal(statusOf({ event: 'PURCHASE_CHARGEBACK' }, true), 'chargeback');
    assert.equal(statusOf({ order_status: 'chargedback' }), 'refunded', 'cobrança do plano continua tratando chargeback como reembolso');
    assert.equal(statusOf({ status: 'refunded' }, true), 'refunded'); assert.equal(statusOf({ sale_status_enum: 7 }, true), 'refunded');
    assert.ok(isTestSale({ data: { test: true } }) && isTestSale({ is_test: 'true' }) && isTestSale({ livemode: false }) && isTestSale({ environment: 'sandbox' }));
    assert.ok(!isTestSale({ code: 1, test: false }) && !isTestSale({ product: { name: 'Teste de produto' } }));
    await http('POST', url, sale('PPV5', 120, g2));
    await http('POST', url, sale('PPV5', 120, g2, 9));
    await http('POST', url, sale('PPV5', 120, g2, 2)); // aprovação atrasada não desfaz o chargeback
    assert.equal((await http('GET', '/api/sales?q=PPV5'))[0].status, 'chargeback');
    // venda de teste avisada pelo gateway, com UTM de um conjunto: aparece, mas fora de receita, ROI e regra
    const rt = await http('POST', url, { ...sale('PPT1', 5000, g1), test: true });
    assert.equal(rt.attributed, true);
    // botão "Enviar venda de teste": passa pelo próprio link do webhook
    const bt = await http('POST', '/api/gateways/perfectpay/test', {});
    assert.ok(bt.ok && /^TESTE-/.test(bt.order) && bt.id === `perfectpay:${bt.order}`);
    await assert.rejects(http('POST', '/api/gateways/naoexiste/test', {}), /404/);
    const sumT = await http('GET', '/api/sales/summary');
    assert.equal(sumT.approved, 2, 'teste não conta como aprovada'); assert.equal(Number(sumT.approved_amount), 394);
    assert.equal(sumT.test, 2); assert.equal(sumT.refunded, 2); assert.equal(sumT.chargeback, 1); assert.equal(Number(sumT.chargeback_amount), 120);
    const tests = await http('GET', '/api/sales?filter=test');
    assert.equal(tests.length, 2); assert.ok(tests.every((x) => x.is_test));
    assert.equal(tests.find((x) => x.id === 'perfectpay:PPT1').test_source, 'gateway'); assert.equal(tests.find((x) => x.id === bt.id).test_source, 'kardume');
    assert.equal((await http('GET', '/api/sales?filter=attributed')).length, 1, 'teste fora da aba Atribuídas');
    assert.equal((await http('GET', '/api/sales?filter=refunded')).length, 2, 'Estornos inclui chargeback');
    // marcação manual (e o webhook repetido não desfaz)
    const id2 = encodeURIComponent('perfectpay:PPV2');
    assert.equal((await http('PATCH', `/api/sales/${id2}`, { is_test: true })).test_source, 'manual');
    assert.equal((await http('GET', '/api/sales/summary')).unattributed, 0);
    await http('POST', url, sale('PPV2', 97, null));
    assert.equal((await http('GET', '/api/sales?q=PPV2'))[0].is_test, true, 'webhook repetido não desfaz a marca manual');
    await http('PATCH', `/api/sales/${id2}`, { is_test: false });
    assert.equal((await http('GET', '/api/sales/summary')).unattributed, 1);
    await assert.rejects(http('PATCH', `/api/sales/${id2}`, { is_test: 'sim' }), /400/);
    await assert.rejects(http('PATCH', `/api/sales/${encodeURIComponent('perfectpay:NADA')}`, { is_test: true }), /404/);
    // Events API: venda real enviada com horário e resultado; venda de teste sem código de teste não vai ao TikTok
    await http('PUT', '/api/settings', { events: { enabled: true, pixel_code: 'PIXELTESTE', token: 'tok-eventos-1234', test_event_code: '' } });
    const ev0 = (await mock()).events.length;
    await http('POST', url, sale('PPE1', 10, g1)); await http('POST', url, { ...sale('PPE2', 10, g1), sandbox: 1 });
    let e1, e2;
    for (let i = 0; i < 40 && !(e1?.event_status && e2?.event_status); i++) { await sleep(150); const l = await http('GET', '/api/sales?q=PPE'); e1 = l.find((x) => x.id === 'perfectpay:PPE1'); e2 = l.find((x) => x.id === 'perfectpay:PPE2'); }
    assert.equal(e1.event_status, 'sent'); assert.ok(e1.event_sent && e1.event_at);
    assert.equal(e2.event_status, 'skipped'); assert.ok(!e2.event_sent);
    const evs = (await mock()).events.slice(ev0);
    assert.ok(evs.some((x) => x.data?.[0]?.event_id === 'perfectpay:PPE1') && !evs.some((x) => x.data?.[0]?.event_id === 'perfectpay:PPE2'));
    // tira as vendas do teste de eventos e volta a configuração de eventos ao estado de antes
    await W(() => q(`DELETE FROM sales WHERE workspace_id=1 AND id IN ('perfectpay:PPE1','perfectpay:PPE2')`));
    await W(() => q(`DELETE FROM settings WHERE workspace_id=1 AND key='events'`));
    // Verificação de UTM dos modelos e lotes
    assert.deepEqual(utmIssues({ ad: { landing_page_url: 'https://loja.exemplo.com/p', utm: true } }, 'web').status, 'ok');
    const off = utmIssues({ ad: { landing_page_url: 'https://loja.exemplo.com/p', utm: false } }, 'web');
    assert.equal(off.status, 'off'); assert.deepEqual(off.missing, ['utm_campaign', 'utm_medium', 'utm_content']);
    const part = utmIssues({ ad: { landing_page_url: 'https://loja.exemplo.com/p?utm_campaign=__CAMPAIGN_ID__&utm_content=__CID__', utm: true } }, 'web');
    assert.equal(part.status, 'partial'); assert.deepEqual(part.missing, ['utm_medium']);
    assert.equal(utmIssues({ ad: {} }, 'catalog_smart').status, 'skip'); assert.equal(utmIssues({ ad: {} }, 'web').status, 'no_url');
    const uc = await http('GET', '/api/utm-check');
    assert.ok(Array.isArray(uc.templates) && Array.isArray(uc.batches) && uc.summary.templates.total >= 0 && 'problems' in uc.summary);
    assert.ok(uc.batches.every((x) => x.kind === 'batch' && x.status), 'cada lote com a situação da UTM');
  }
  ok('vendas: chargeback separado do reembolso, venda de teste (gateway, botão pelo próprio link e manual) fora da receita, envio ao TikTok com horário e resultado, verificação de UTM');

  step('Gasto e regra automática');
  const { syncSpend, syncAdgroups } = await import('../src/services/spend.js');
  const { runRules } = await import('../src/services/rules.js');
  await sleep(2500);
  await W(() => syncAdgroups()); const sp = await W(() => syncSpend());
  assert.ok(sp.rows >= 50, `linhas de gasto: ${sp.rows}`);
  const ov = await http('GET', '/api/overview?level=adgroup');
  assert.ok(ov.totals.spend > 0); assert.equal(ov.totals.sales, 2); assert.equal(ov.totals.revenue, 394); assert.equal(ov.totals.unattributed, 1);
  ok(`gasto lido: ${ov.totals.spend.toFixed(2)} em ${ov.rows.length} conjuntos; painel com 2 vendas (R$ 394), 1 delas sem atribuição`);
  {
    assert.ok(ov.prev && 'spend' in ov.prev && ov.prev.to < ov.from, 'período anterior para comparar');
    assert.ok(ov.series.length >= 14 && 'sales' in ov.series[0]); assert.equal(Number(ov.totals.unattributed_amount), 97);
    assert.ok(ov.rows.every((x) => 'spend_today' in x)); assert.equal(ov.rule.hours.length, 24); assert.ok(Array.isArray(ov.attention.nosale));
    const ovc = await http('GET', '/api/overview?level=campaign&from=2000-01-01&to=2000-01-31');
    assert.ok(ovc.series.length === 31 && ovc.prev.from === '1999-12-01', 'série cobre o período escolhido');
    assert.ok((await http('GET', '/api/overview?level=campaign')).attention.nosale.every((x) => x.days >= 1 && x.spend > 0 && x.name !== undefined));
  }
  ok('painel: totais do período anterior, série com vendas por dia, gasto de hoje por linha, faixa "Atenção" e regra por hora');
  {
    // Vendas: filtro por BC e conta (o mesmo do Painel); sem atribuição fica de fora
    const v1 = (await http('GET', '/api/sales')).find((x) => x.id === 'perfectpay:PPV1');
    assert.ok(v1.advertiser_id, 'venda atribuída com a conta');
    const accRow = (await http('GET', '/api/connections')).accounts.find((a) => a.advertiser_id === v1.advertiser_id);
    const byAcc = await http('GET', `/api/sales?acc=${v1.advertiser_id}`);
    assert.ok(byAcc.some((x) => x.id === v1.id) && byAcc.every((x) => x.advertiser_id === v1.advertiser_id));
    assert.equal((await http('GET', `/api/sales/summary?acc=${v1.advertiser_id}`)).unattributed, 0);
    assert.equal((await http('GET', '/api/sales?acc=000000000')).length, 0);
    const bcq = accRow?.bc_id ? accRow.bc_id : 'manual';
    assert.ok((await http('GET', `/api/sales?bc=${encodeURIComponent(bcq)}`)).some((x) => x.id === v1.id));
  }
  ok('vendas: filtro por BC e conta');
  // Gestão na tabela: orçamento e ligar/pausar pelo painel
  {
    const groups = (await http('GET', '/api/overview?level=adgroup')).rows;
    const g = groups.find((r) => r.advertiser_id && !String(r.advertiser_id).startsWith('act_') && r.budget_on === 'adgroup' && Number(r.budget) >= 20);
    assert.ok(g, 'conjunto com orçamento lido do TikTok');
    await http('POST', '/api/budget-update', { advertiser_id: g.advertiser_id, level: 'adgroup', id: g.id, budget: '75,5' });
    let ms = await mock();
    assert.equal(ms.adgroups.find((x) => x.adgroup_id === g.id).budget, 75.5, 'orçamento chegou ao TikTok');
    assert.equal(Number((await http('GET', '/api/overview?level=adgroup')).rows.find((r) => r.id === g.id).budget), 75.5, 'painel mostra o novo valor');
    await assert.rejects(http('POST', '/api/budget-update', { advertiser_id: g.advertiser_id, level: 'adgroup', id: g.id, budget: 5 }), /20/);
    await assert.rejects(http('POST', '/api/budget-update', { advertiser_id: g.advertiser_id, level: 'adgroup', id: g.id, budget: -1 }), /400/);
    await assert.rejects(http('POST', '/api/budget-update', { advertiser_id: g.advertiser_id, level: 'adgroup', id: '999', budget: 50 }), /404/);
    const camp = (await http('GET', '/api/overview?level=campaign')).rows.find((r) => r.id === g.campaign_id);
    assert.equal(camp.budget_on, 'adgroup', 'campanha sem orçamento único avisa "nos conjuntos"');
    await assert.rejects(http('POST', '/api/budget-update', { advertiser_id: camp.advertiser_id, level: 'campaign', id: camp.id, budget: 50 }), /ad groups/);
    await http('POST', '/api/status-update', { advertiser_id: camp.advertiser_id, level: 'campaign', ids: [camp.id], status: 'DISABLE' });
    ms = await mock();
    assert.equal(ms.campaigns.find((x) => x.campaign_id === camp.id).operation_status, 'DISABLE');
    await http('POST', '/api/status-update', { advertiser_id: camp.advertiser_id, level: 'campaign', ids: [camp.id], status: 'ENABLE' });
  }
  assert.ok((await http('GET', '/api/events')).some((e) => /^(ligou|pausou) a campanha .+ · /.test(e.message)), 'atividade com nome da campanha e da conta');
  ok('painel: orçamento do conjunto muda no TikTok (aceita vírgula; mínimo, negativo e ID de fora recusados); campanha avisa "nos conjuntos" e o TikTok recusa orçamento nela; pausar e religar campanha');
  {
    // Desligou/ligou direto no TikTok: o lote acompanha na próxima leitura
    const byAcc = new Map();
    for (const it of d1.items) byAcc.set(it.advertiser_id, [...(byAcc.get(it.advertiser_id) || []), it.campaign_id]);
    const setAll = async (status) => { for (const [adv, ids] of byAcc) await http('POST', '/api/status-update', { advertiser_id: adv, level: 'campaign', ids, status }); };
    const backdate = () => q(`UPDATE batches SET activated_at = activated_at - interval '5 minutes', paused_at = paused_at - interval '5 minutes' WHERE id=$1`, [b1.batch.id]);
    // parte desligada: o lote segue ligado e mostra "X de Y ligadas"
    const [adv0, ids0] = [...byAcc.entries()][0];
    await http('POST', '/api/status-update', { advertiser_id: adv0, level: 'campaign', ids: [ids0[0]], status: 'DISABLE' });
    await backdate(); await W(() => syncAdgroups());
    const part = await http('GET', `/api/batches/${b1.batch.id}`);
    assert.equal(part.batch.paused_at, null); assert.equal(part.batch.camps_known, 50); assert.equal(part.batch.camps_on, 49);
    assert.equal(part.items.find((i) => i.campaign_id === ids0[0]).campaign_status, 'DISABLE');
    const partL = (await http('GET', '/api/batches')).find((x) => x.id === b1.batch.id);
    assert.equal(partL.camps_on, 49); assert.equal(partL.camps_known, 50); assert.equal(partL.total, d1.items.length, 'contagem do lote não duplica');
    await setAll('DISABLE'); await backdate(); await W(() => syncAdgroups());
    assert.ok((await http('GET', `/api/batches/${b1.batch.id}`)).batch.paused_at, 'desligado no TikTok: lote pausado');
    await setAll('ENABLE'); await backdate(); await W(() => syncAdgroups());
    assert.equal((await http('GET', `/api/batches/${b1.batch.id}`)).batch.paused_at, null, 'ligado no TikTok: lote ligado');
    assert.ok((await http('GET', '/api/events')).some((e) => e.message === `lote #${b1.batch.id} pausado no TikTok`));
  }
  ok('lote acompanha quando as campanhas são desligadas ou ligadas direto no TikTok');
  // Anúncios: gasto por anúncio (AUCTION_AD), venda pelo ID do anúncio, ligar/pausar; ordem e página no servidor; orçamento em massa; colunas por usuário
  {
    const { syncAds } = await import('../src/services/spend.js');
    const sa = await W(() => syncAds());
    assert.equal(sa.errors, 0); assert.ok(sa.rows >= 50 && sa.ads >= 50, `anúncios lidos: ${sa.rows} linhas, ${sa.ads} status`);
    const adv = await http('GET', '/api/overview?level=ad');
    assert.equal(adv.level, 'ad'); assert.ok(adv.rows.length >= 50 && adv.rows.every((r) => r.advertiser_id && r.adgroup_id && r.campaign_name && 'spend_today' in r));
    const sold = adv.rows.find((r) => r.id === g1.ads[0].ad_id);
    const soldGroup = (await http('GET', '/api/overview?level=adgroup')).rows.find((r) => r.id === g1.adgroup_id);
    assert.ok(sold, 'anúncio vendido na lista'); assert.ok(sold.sales >= 1 && Number(sold.revenue) >= 297);
    assert.equal(sold.sales, soldGroup.sales, 'conjunto de 1 anúncio: vendas do anúncio = do conjunto'); assert.equal(Number(sold.revenue), Number(soldGroup.revenue));
    const on = adv.rows.find((r) => r.active === true && r.id !== sold.id && !String(r.advertiser_id).startsWith('act_'));
    assert.ok(on, 'anúncio ligado (lote ativado)');
    await http('POST', '/api/status-update', { advertiser_id: on.advertiser_id, level: 'ad', ids: [on.id], status: 'DISABLE' });
    let ms2 = await mock();
    assert.equal(ms2.ads.find((a) => String(a.smart_plus_ad_id || a.ad_id) === on.id).operation_status, 'DISABLE');
    assert.equal((await http('GET', '/api/overview?level=ad')).rows.find((r) => r.id === on.id).active, false);
    await http('POST', '/api/status-update', { advertiser_id: on.advertiser_id, level: 'ad', ids: [on.id], status: 'ENABLE' });
    // página, ordem, busca e status no servidor
    const p1 = await http('GET', '/api/overview?level=ad&limit=10&offset=0&sort=spend&dir=asc');
    assert.equal(p1.rows.length, 10); assert.equal(p1.total, adv.rows.length); assert.equal(p1.counts.all, adv.rows.length);
    assert.ok(p1.rows.every((r, i) => !i || Number(p1.rows[i - 1].spend) <= Number(r.spend)), 'ordem crescente por gasto');
    const p2 = await http('GET', '/api/overview?level=ad&limit=10&offset=10&sort=spend&dir=asc');
    assert.ok(p2.rows.every((r) => !p1.rows.some((x) => x.id === r.id)), 'páginas sem repetição');
    assert.ok(Math.abs(p1.sum.spend - adv.rows.reduce((x, r) => x + Number(r.spend), 0)) < 0.01, 'soma de todas as linhas, não só da página');
    const pq = await http('GET', `/api/overview?level=ad&limit=5&q=${encodeURIComponent(sold.id)}`);
    assert.equal(pq.total, 1); assert.equal(pq.rows[0].id, sold.id);
    const pn = await http('GET', '/api/overview?level=campaign&limit=3&sort=name&dir=asc');
    assert.ok(pn.rows.length === 3 && pn.rows[0].name.localeCompare(pn.rows[1].name, 'pt-BR') <= 0 && 'roi' in pn.rows[0]);
    const poff = await http('GET', '/api/overview?level=adgroup&limit=500&status=on');
    assert.ok(poff.rows.every((r) => r.active === true) && poff.total === poff.counts.on);
    const pc = await http('GET', `/api/overview?level=adgroup&limit=50&campaign_id=${sold.campaign_id}`);
    assert.ok(pc.total >= 1 && pc.rows.every((r) => r.campaign_id === sold.campaign_id));
    // orçamento em massa: resultado por item
    const gs = (await http('GET', '/api/overview?level=adgroup&plat=tiktok')).rows.filter((r) => r.advertiser_id && r.budget_on === 'adgroup' && Number(r.budget) >= 20).slice(0, 2);
    assert.equal(gs.length, 2);
    const bb = await http('POST', '/api/budget-update/bulk', { items: [...gs.map((g) => ({ advertiser_id: g.advertiser_id, level: 'adgroup', id: g.id, budget: 60 })), { advertiser_id: gs[0].advertiser_id, level: 'adgroup', id: gs[0].id, budget: 5 }, { advertiser_id: gs[0].advertiser_id, level: 'adgroup', id: '999', budget: 50 }] });
    assert.equal(bb.ok, 2); assert.equal(bb.failed, 2); assert.equal(bb.results.length, 4);
    assert.match(bb.results[2].error, /20/); assert.match(bb.results[3].error, /não encontrado/);
    ms2 = await mock();
    assert.ok(gs.every((g) => ms2.adgroups.find((x) => x.adgroup_id === g.id).budget === 60), 'orçamentos chegaram ao TikTok');
    await assert.rejects(http('POST', '/api/budget-update/bulk', { items: [] }), /400/);
    // colunas escolhidas por usuário (no servidor)
    assert.deepEqual(await http('GET', '/api/prefs/campanhas'), {});
    await http('PUT', '/api/prefs/campanhas', { cols: ['cpa', 'ctr'] });
    assert.deepEqual((await http('GET', '/api/prefs/campanhas')).cols, ['cpa', 'ctr']);
    await assert.rejects(http('GET', '/api/prefs/outra'), /404/);
    await assert.rejects(http('PUT', '/api/prefs/campanhas', { x: 'a'.repeat(5000) }), /400/);
  }
  ok('anúncios: gasto e venda por anúncio, pausar e religar; tabela com ordem, página, busca e status no servidor; orçamento em massa com resultado por item; colunas salvas por usuário');
  // Por BC e por conta, e filtro: a soma das partes bate com o total; filtrado não conta venda sem atribuição
  {
    const near = (a, b) => Math.abs(Number(a) - Number(b)) < 0.01;
    // O worker relê o gasto a cada 60 s e no simulador o gasto dos conjuntos ligados cresce com o tempo: compara as partes
    // com o total lido na mesma hora e, se uma leitura do worker cair no meio, repete (o total antes e depois tem de bater).
    const totalNow = async () => Number((await http('GET', '/api/overview?level=adgroup')).totals.spend);
    let snap;
    for (let tries = 0; tries < 4 && !snap; tries++) {
      const before = await totalNow();
      const byBcRows = (await http('GET', '/api/overview?level=bc')).rows;
      const accRows = (await http('GET', '/api/overview?level=account')).rows.filter((r) => Number(r.spend) > 0);
      const filtered = [];
      for (const r of accRows) filtered.push([r, await http('GET', `/api/overview?level=campaign&acc=${r.id}`)]);
      if (near(before, await totalNow())) snap = { total: before, byBcRows, accRows, filtered };
    }
    assert.ok(snap, 'gasto parou de mudar entre duas leituras');
    const { total, byBcRows, accRows, filtered } = snap;
    assert.ok(byBcRows.length >= 1 && near(byBcRows.reduce((x, r) => x + Number(r.spend), 0), total), 'soma por BC = total');
    assert.ok(byBcRows.every((r) => r.name && r.accounts >= 1));
    assert.ok(accRows.length >= 2, 'gasto em 2+ contas');
    let sumSpend = 0, sumSales = 0;
    for (const [r, f] of filtered) {
      assert.ok(near(f.totals.spend, r.spend), `filtro da conta ${r.id}`);
      assert.equal(f.totals.unattributed, 0);
      assert.ok(f.rows.every((x) => x.account === r.name || !x.account));
      sumSpend += Number(f.totals.spend); sumSales += f.totals.sales;
    }
    assert.ok(near(sumSpend, total), 'soma por conta = total');
    assert.equal(sumSales, 1, 'só a venda atribuída entra no filtro');
    const bcId = (await q("SELECT bc_id FROM accounts WHERE bc_id IS NOT NULL LIMIT 1")).rows[0]?.bc_id;
    if (bcId) assert.ok((await http('GET', `/api/overview?bc=${bcId}`)).totals.spend > 0);
    const none = await http('GET', '/api/overview?acc=conta-que-nao-existe');
    assert.equal(Number(none.totals.spend), 0); assert.equal(none.totals.sales, 0);
  }
  ok('painel por BC e por conta; filtro de BC/conta soma igual ao total e deixa de fora a venda sem atribuição');
  // Recuperação única dos últimos 30 dias por anúncio: AUCTION_AD em pedaços de até 10 dias, marcada por conta, não repete
  {
    const { backfillAds } = await import('../src/services/spend.js');
    await q('UPDATE accounts SET ad_backfill_at = NULL, ad_backfill_tries = 0 WHERE workspace_id = 1');
    const day = (n) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(Date.now() - n * 864e5));
    const h0 = (await http('GET', '/api/overview?level=ad&limit=5')).ad_history;
    assert.equal(h0.days, 30); assert.ok(h0.accounts >= 2 && h0.done === 0 && h0.complete === false, 'antes: recuperação pendente');
    const old = await http('GET', `/api/overview?level=ad&limit=5&from=${day(15)}&to=${day(15)}`);
    assert.equal(old.total, 0, 'antes: sem gasto por anúncio antigo');
    const reps0 = ((await mock()).adReports || []).length;
    let bf = { accounts: 1 }, runs = 0;
    while (bf.accounts && runs++ < 10) { bf = await W(() => backfillAds({ limit: 2 })); assert.equal(bf.errors, 0); }
    const reps = ((await mock()).adReports || []).slice(reps0);
    assert.ok(reps.length >= 3, 'pedaços do relatório');
    assert.ok(reps.every((r) => r.start_date && r.end_date && (Date.parse(r.end_date) - Date.parse(r.start_date)) / 864e5 <= 9), 'cada pedaço com até 10 dias');
    const one1 = reps.filter((r) => r.advertiser_id === reps[0].advertiser_id);
    assert.equal(one1.map((r) => r.start_date).sort()[0], day(29)); assert.equal(one1.map((r) => r.end_date).sort().at(-1), day(0), 'cobre os últimos 30 dias');
    const h1 = (await http('GET', '/api/overview?level=ad&limit=5')).ad_history;
    assert.equal(h1.done, h1.accounts); assert.equal(h1.complete, true); assert.ok(h1.done_at);
    const old1 = await http('GET', `/api/overview?level=ad&limit=5&from=${day(15)}&to=${day(15)}`);
    assert.ok(old1.total > 0 && old1.sum.spend > 0, 'depois: gasto por anúncio de 15 dias atrás');
    const again = await W(() => backfillAds());
    assert.equal(again.accounts, 0, 'feita uma vez por conta');
    assert.equal(((await mock()).adReports || []).length, reps0 + reps.length, 'não pede de novo ao TikTok');
  }
  ok('anúncios: recuperação única dos últimos 30 dias por conta (em pedaços, marcada, não repete) e aviso da aba Anúncio');
  // Nunca diminui gasto confirmado
  await q(`UPDATE spend_daily SET spend = spend + 1000 WHERE adgroup_id = $1`, [g2.adgroup_id]);
  await W(() => syncSpend());
  const kept = (await q('SELECT spend FROM spend_daily WHERE adgroup_id=$1', [g2.adgroup_id])).rows[0].spend;
  assert.ok(Number(kept) >= 1000, 'leitura nova diminuiu gasto confirmado');
  await q(`UPDATE spend_daily SET spend = spend - 1000 WHERE adgroup_id = $1`, [g2.adgroup_id]);
  ok('leitura nova não diminui gasto já confirmado');

  // Modo "só avisar": calcula mas não pausa
  await http('PUT', '/api/rules', { pause_enabled: true, resume_enabled: true, mode: 'notify', min_spend: 0.01, min_roi: 2, max_actions: 25 });
  let rr = await W(() => runRules());
  m = await mock();
  assert.ok(m.adgroups.filter((g) => /_L1_/.test(g.adgroup_name)).every((g) => g.status === 'ENABLE'), 'modo aviso não deveria pausar');
  assert.equal(rr.acted, 25, 'teto de 25 ações por rodada');
  const keepG1 = rr.decisions.find((x) => x.adgroup_id === g1.adgroup_id);
  assert.equal(keepG1, undefined, 'conjunto com ROI alto não deveria aparecer para pausar');
  ok(`modo "só avisar": ${rr.acted} avisos (teto 25), nada pausado; conjunto com venda (ROI alto) mantido`);
  // Fonte de vendas fora do ar: não age
  await http('PUT', '/api/rules', { mode: 'act', sales_source_ok: false });
  rr = await W(() => runRules());
  assert.equal(rr.acted, 0);
  ok('fonte de vendas marcada fora do ar: a regra não age');
  // Modo agir
  await http('PUT', '/api/rules', { mode: 'act', sales_source_ok: true, max_actions: 100 });
  rr = await W(() => runRules());
  m = await mock();
  const paused = m.adgroups.filter((g) => /_L1_/.test(g.adgroup_name) && g.status === 'DISABLE').length;
  assert.equal(paused, 49, `pausados: ${paused}`);
  assert.equal(m.adgroups.find((g) => g.adgroup_id === g1.adgroup_id).status, 'ENABLE');
  ok(`modo "agir": ${paused} conjuntos pausados (gasto e ROI < 2), o que vendeu continua ativo`);
  // Venda atrasada chega para um pausado → religa
  await http('POST', gw.url.replace(env.PUBLIC_URL, ''), sale('PPV4', 997, g2));
  await W(() => syncSpend());
  rr = await W(() => runRules());
  m = await mock();
  assert.equal(m.adgroups.find((g) => g.adgroup_id === g2.adgroup_id).status, 'ENABLE', 'deveria religar o pausado pela regra');
  ok('venda atrasada chegou: a regra religou só o conjunto que ela mesma pausou');
  const hist = await http('GET', '/api/rules');
  assert.ok(hist.actions.some((a) => a.action === 'resume' && a.ok));
  {
    assert.ok(hist.last_run, 'worker grava a hora da última rodada'); assert.ok(hist.last_sale_at); assert.ok(hist.settings.mode_since);
    assert.ok(hist.days.some((d) => d.action === 'pause' && d.mode === 'act' && d.ok && d.day === hist.today)); assert.equal(typeof hist.active, 'number');
    const pv = await http('POST', '/api/rules/preview', { min_spend: 999999 });
    assert.equal(pv.decisions.filter((d) => d.action === 'pause').length, 0);
    const pv2 = await http('POST', '/api/rules/preview', { min_spend: 0.01, min_roi: 1000 });
    const now0 = await http('GET', '/api/rules');
    assert.ok(pv2.decisions.filter((d) => d.action === 'pause').length >= now0.decisions.filter((d) => d.action === 'pause').length, 'simulação com o rascunho');
    assert.ok(pv2.decisions.every((d) => ['lowroi', 'nosale', 'resume', 'stale', 'fx'].includes(d.code)), 'decisão com o código do motivo');
    assert.equal((await http('GET', '/api/rules')).settings.min_roi, hist.settings.min_roi, 'simular não salva');
    assert.equal((await http('GET', `/api/rules?before=2000-01-01`)).actions.length, 0);
  }
  ok('regras: última rodada, última venda, resumo de 7 dias, simulação do rascunho sem salvar e histórico paginado');

  step('Planilha de campanhas e ligar/pausar');
  const planCsv = await (await http('POST', '/api/batches/plan.csv', { ...req, name: 'planilha' }, { raw: true })).text();
  const planLines = planCsv.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  assert.equal(planLines.length, 51);
  assert.ok(planLines[0].startsWith('conta;id_conta;moeda;campanha'));
  assert.ok(planLines[1].includes('utm_source=tiktok') && planLines[1].includes('AGE_25_34 AGE_35_44'));
  const fromBatch = await (await http('GET', `/api/batches/${b1.batch.id}/plan.csv`, null, { raw: true })).text();
  assert.ok(/;\d{6,};/.test(fromBatch.split(/\r?\n/)[1]), 'lote criado traz os IDs');
  await http('POST', '/api/accounts', { advertiser_id: '7000000000000000001', name: 'Conta Manual', currency: 'BRL' });
  const manReq = { ...req, advertiser_ids: ['7000000000000000001'], campaigns_per_account: 3, name: 'manual', product: 'manualx' };
  const manPrev = await http('POST', '/api/batches/preview', manReq);
  assert.ok(manPrev.warnings.some((w) => w.includes('conta manual')));
  const manCsv = await (await http('POST', '/api/batches/plan.csv', manReq, { raw: true })).text();
  assert.equal(manCsv.trim().split(/\r?\n/).length, 4);
  await assert.rejects(http('POST', '/api/batches', { ...manReq, pixels: { '7000000000000000001': '1' } }), /sem conexão/);
  await http('DELETE', '/api/accounts/7000000000000000001');
  await assert.rejects(http('DELETE', `/api/accounts/${active[0]}`));
  const anyGroup = (await http('GET', '/api/adgroups')).find((g) => g.status === 'ENABLE');
  await http('POST', '/api/status-update', { advertiser_id: anyGroup.advertiser_id, level: 'adgroup', ids: [anyGroup.adgroup_id], status: 'DISABLE' });
  m = await mock();
  assert.equal(m.adgroups.find((g) => g.adgroup_id === anyGroup.adgroup_id).status, 'DISABLE');
  await http('POST', '/api/status-update', { advertiser_id: anyGroup.advertiser_id, level: 'adgroup', ids: [anyGroup.adgroup_id], status: 'ENABLE' });
  await assert.rejects(http('POST', '/api/status-update', { advertiser_id: anyGroup.advertiser_id, level: 'x', ids: ['1'], status: 'ENABLE' }));
  ok('planilha com 50 anúncios (antes de criar e do lote com IDs); conta manual só gera planilha; pausar e religar um conjunto');

  step('MCP (Claude)');
  const MCP = `${BASE}/mcp/${env.MCP_TOKEN}`;
  const rpc = async (method, params, id = 1, url = MCP, headers = {}) => {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...headers }, body: JSON.stringify({ jsonrpc: '2.0', id, method, params }) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  assert.equal((await rpc('initialize', {}, 1, `${BASE}/mcp/chave-errada-chave-errada-123`)).status, 401);
  assert.equal((await rpc('ping', {}, 1, `${BASE}/mcp`, { Authorization: `Bearer ${env.MCP_TOKEN}` })).status, 200);
  const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'teste', version: '1' } });
  assert.equal(init.body.result.protocolVersion, '2025-06-18'); assert.ok(init.body.result.capabilities.tools);
  const note = await fetch(MCP, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) });
  assert.equal(note.status, 202);
  const tl = (await rpc('tools/list', {})).body.result.tools;
  assert.ok(tl.length >= 35, `ferramentas: ${tl.length}`);
  for (const t of tl) { assert.equal(t.inputSchema.type, 'object'); assert.ok(t.description.length > 20, t.name); }
  const call = async (name, args) => (await rpc('tools/call', { name, arguments: args })).body.result;
  const { TOOLS } = await import('../src/mcp/tools.js'); const TOOLS_BY = (n) => TOOLS.find((t) => t.name === n);
  const st = await call('status', {});
  assert.equal(st.isError, false); assert.equal(st.structuredContent.tiktok, true);
  const mc = await call('criar_catalogo', { name: 'Pelo Claude' });
  const mcId = mc.structuredContent.catalog_id;
  const mi = await call('importar_produtos', { catalog_id: mcId, products: [
    { sku: 'C1', nome: 'Produto do Claude', preco: '89,90', imagem: 'https://img.ex.com/c1.jpg', url: 'https://loja.ex.com/c1', marca: 'M' },
    { sku: 'C2', nome: 'Sem imagem', preco: 10, url: 'https://loja.ex.com/c2' },
  ] });
  assert.equal(mi.structuredContent.valid, 1); assert.equal(mi.structuredContent.invalid, 1);
  const fixed = await call('editar_produto', { catalog_id: mcId, sku_id: 'C2', fields: { image_link: 'https://img.ex.com/c2.jpg' } });
  assert.equal(fixed.structuredContent.valid, true);
  const fl = await call('link_do_feed', { catalog_id: mcId });
  assert.ok(fl.structuredContent.feed_url.includes('/feeds/')); assert.equal(fl.structuredContent.valid_products, 2);
  const pc = await call('planilha_catalogo', { catalog_id: mcId });
  assert.ok(pc.content[0].text.includes('89.90 BRL'));
  const pv = await call('prever_lote', { ...req, campaigns_per_account: 1 });
  assert.equal(pv.structuredContent.totals.campaigns, 5);
  const ps = await call('planilha_campanhas', { batch_id: b1.batch.id });
  assert.ok(ps.content[0].text.includes('conta;id_conta'));
  const err = await call('ver_catalogo', { catalog_id: 'nao-existe' });
  assert.equal(err.isError, true); assert.match(err.content[0].text, /404/);
  const ob = await call('ajustar_orcamento', { advertiser_id: '1', level: 'adgroup', id: '999999', budget: '50' });
  assert.equal(ob.isError, true); assert.match(ob.content[0].text, /404/);
  const ob2 = await call('ajustar_orcamento', { advertiser_id: '1', level: 'adgroup', id: '999999', budget: '-3' });
  assert.equal(ob2.isError, true); assert.match(ob2.content[0].text, /400/);
  // vendas pelo Claude: resumo com chargeback separado do reembolso; filtro de venda de teste e de chargeback
  {
    const lv = await call('listar_vendas', {});
    assert.equal(lv.isError, false); const rs = lv.structuredContent.resumo, sm = await http('GET', '/api/sales/summary');
    assert.equal(rs.chargebacks, sm.chargeback); assert.equal(rs.reembolsos, sm.refunded - sm.chargeback); assert.equal(rs.vendas_de_teste, sm.test); assert.equal(rs.receita, Number(sm.approved_amount));
    assert.ok(rs.chargebacks >= 1 && rs.vendas_de_teste >= 1, 'há chargeback e venda de teste no cenário');
    assert.ok(lv.structuredContent.vendas.some((v) => v.tipo === 'chargeback') && lv.structuredContent.vendas.some((v) => v.tipo === 'teste'));
    const lt = (await call('listar_vendas', { filter: 'test' })).structuredContent.vendas;
    assert.ok(lt.length === sm.test && lt.every((v) => v.is_test && v.tipo === 'teste'));
    const ln = (await call('listar_vendas', { teste: 'exclude' })).structuredContent.vendas;
    assert.ok(ln.length === lv.structuredContent.vendas.length - sm.test && ln.every((v) => !v.is_test));
    const lc = (await call('listar_vendas', { filter: 'chargeback' })).structuredContent.vendas;
    assert.ok(lc.length >= 1 && lc.every((v) => v.status === 'chargeback'));
  }
  // ligar/pausar e orçamento pelo Claude seguem iguais ao painel (mesmas rotas e validações)
  {
    const lp = TOOLS_BY('ligar_pausar'), ao = TOOLS_BY('ajustar_orcamento');
    assert.deepEqual(lp.call({ advertiser_id: 'A', level: 'adgroup', ids: ['1'], status: 'DISABLE' }), ['POST', '/api/status-update', { advertiser_id: 'A', level: 'adgroup', ids: ['1'], status: 'DISABLE' }]);
    assert.deepEqual(ao.call({ advertiser_id: 'A', level: 'adgroup', id: '1', budget: '50' }), ['POST', '/api/budget-update', { advertiser_id: 'A', level: 'adgroup', id: '1', budget: '50' }]);
    assert.ok(lp.annotations.destructiveHint && ao.annotations.destructiveHint, 'continuam marcadas como ações que gastam');
    const g = (await http('GET', '/api/overview?level=adgroup&plat=tiktok')).rows.find((r) => r.advertiser_id && r.budget_on === 'adgroup' && Number(r.budget) >= 20);
    assert.ok(g);
    const off = await call('ligar_pausar', { advertiser_id: g.advertiser_id, level: 'adgroup', ids: [g.id], status: 'DISABLE' });
    assert.equal(off.isError, false); assert.equal((await mock()).adgroups.find((x) => x.adgroup_id === g.id).operation_status, 'DISABLE');
    const n0 = (await mock()).perPath['smart_plus/adgroup/status/update/'] || 0;
    const on = await call('ligar_pausar', { advertiser_id: g.advertiser_id, level: 'adgroup', ids: [g.id], status: 'ENABLE' });
    // (o estado final pode voltar a DISABLE pela regra automática em modo "agir" rodando no worker; vale o pedido ao TikTok)
    assert.equal(on.isError, false); assert.deepEqual([on.structuredContent.ok, on.structuredContent.status], [true, 'ENABLE']);
    assert.ok(((await mock()).perPath['smart_plus/adgroup/status/update/'] || 0) > n0, 'ligar chegou ao TikTok');
    const bud = await call('ajustar_orcamento', { advertiser_id: g.advertiser_id, level: 'adgroup', id: g.id, budget: String(g.budget).replace('.', ',') });
    assert.equal(bud.isError, false); assert.equal((await mock()).adgroups.find((x) => x.adgroup_id === g.id).budget, Number(g.budget));
    const low = await call('ajustar_orcamento', { advertiser_id: g.advertiser_id, level: 'adgroup', id: g.id, budget: '5' });
    assert.equal(low.isError, true); assert.match(low.content[0].text, /20/, 'mínimo do painel vale para o Claude');
  }
  const miss = await call('ver_lote', {});
  assert.equal(miss.isError, true);
  const unknown = await rpc('metodo/inexistente', {});
  assert.equal(unknown.body.error.code, -32601);
  const prm = (await rpc('prompts/get', { name: 'subir_catalogo', arguments: { fonte: 'planilha X' } })).body.result;
  assert.ok(prm.messages[0].content.text.includes('planilha X'));
  const batchRpc = await (await fetch(MCP, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([{ jsonrpc: '2.0', id: 7, method: 'ping' }, { jsonrpc: '2.0', id: 8, method: 'tools/list' }]) })).json();
  assert.equal(batchRpc.length, 2);
  ok(`MCP: chave conferida, initialize, ${tl.length} ferramentas, catálogo criado/importado/corrigido pelo Claude, feed, planilhas, prévia de lote, erros e prompts`);

  step('SaaS: contas, separação dos dados, planos e cobrança');
  const adminJar = { ...cookies };
  const as = async (jar, fn) => { const keep = cookies; cookies = jar; try { return await fn(); } finally { cookies = keep; } };
  const adminCats = (await http('GET', '/api/catalogs')).catalogs;
  const adminTpls = await http('GET', '/api/templates');
  const adminAcc = (await http('GET', '/api/connections')).accounts.find((a) => a.connection_id);
  await http('PUT', '/api/admin/plans', { plans: [{ id: 'start', hubpay_ids: 'prod-start, 999' }, { id: 'pro', hubpay_ids_year: 'offer-pro-ano' }] });
  // Registro (filtros e resumo), Ajustes (prévias dos e-mails, fim do token) e aba Servidor do admin
  {
    const evAll = await http('GET', '/api/events');
    assert.ok(Array.isArray(evAll) && evAll.length > 0, 'registro tem eventos');
    const evErr = await http('GET', '/api/events?level=error&limit=5');
    assert.ok(evErr.length <= 5 && evErr.every((e) => e.level === 'error'), 'filtro de gravidade');
    const src = evAll[0].source;
    assert.ok((await http('GET', `/api/events?source=${encodeURIComponent(src)}`)).every((e) => e.source === src), 'filtro de origem');
    assert.ok((await http('GET', `/api/events?before=${evAll[0].id}&limit=3`)).every((e) => e.id < evAll[0].id), 'carregar anteriores');
    assert.deepEqual(await http('GET', '/api/events?q=%25_nada_assim_%25'), [], 'busca escapa % e _');
    const sum = await http('GET', '/api/events/summary');
    assert.equal(sum.hours.length, 24); assert.ok(Array.isArray(sum.sources));
    assert.equal(sum.hours.reduce((n, h) => n + h.error + h.warn + h.info, 0), sum.counts.error + sum.counts.warn + sum.counts.info, 'resumo por hora fecha com o total');
    const st = await http('GET', '/api/settings');
    assert.deepEqual(Object.keys(st.emails.freq), Object.keys(st.emails.labels)); assert.ok(st.emails.previews.lote.assunto && st.emails.previews.resumo.botao);
    if (!st.events.enabled && !st.events.has_token) {
      await http('PUT', '/api/settings', { events: { enabled: false, pixel_code: '', token: 'tok-abcd-9f2a', test_event_code: '' } });
      const st2 = await http('GET', '/api/settings');
      assert.equal(st2.events.token_tail, '9f2a'); assert.ok(!JSON.stringify(st2).includes('tok-abcd'), 'o token nunca volta inteiro');
    }
    await http('POST', '/api/telegram/test');
    assert.ok((await http('GET', '/api/settings')).telegram_test?.at, 'horário do último teste do Telegram');
    const et = await http('POST', '/api/emails/test');
    assert.equal(et.ok, true); assert.ok(et.to);
    assert.ok((await (await fetch(`http://localhost:${MOCK}/__mails`)).json()).some((m) => m.subject === 'Teste do Kardume: e-mails funcionando' && [].concat(m.to).includes(et.to)), 'e-mail de teste só para quem pediu');
    await assert.rejects(http('POST', '/api/emails/test'), /429/, '1 teste por minuto');
    assert.equal((await http('GET', '/api/settings')).email_test?.ok, true);
    const sv = await http('GET', '/api/admin/server');
    assert.equal(sv.db.ok, true); assert.ok('seen_at' in sv.worker); assert.equal(typeof sv.mail, 'boolean');
    assert.ok(!/password|secret|hp_live|token/i.test(JSON.stringify(sv)), 'aba Servidor sem segredos');
    await as({}, () => assert.rejects(http('GET', '/api/admin/server'), /40[13]/));
  }
  // cadastro
  const jarB = {};
  await as(jarB, async () => {
    await assert.rejects(http('POST', '/api/signup', { name: 'B', email: 'admin@teste.com', password: '12345678' }), /409/);
    await assert.rejects(http('POST', '/api/signup', { name: 'B', email: 'cliente@b.com', password: '123' }), /400/);
    await http('POST', '/api/signup', { name: 'Cliente B', company: 'Loja B', email: 'Cliente@B.com', password: 'senha-do-b-1' });
    const me = await http('GET', '/api/me');
    assert.equal(me.user.email, 'cliente@b.com'); assert.equal(me.workspace.plan, 'trial'); assert.equal(me.access.state, 'trial'); assert.equal(me.plan.accounts, 15);
    assert.equal(me.user.is_admin, false);
    // nada do admin aparece
    assert.equal((await http('GET', '/api/catalogs')).catalogs.length, 0);
    assert.equal((await http('GET', '/api/connections')).accounts.length, 0);
    assert.equal((await http('GET', '/api/batches')).length, 0);
    assert.equal((await http('GET', '/api/sales')).length, 0);
    assert.equal((await http('GET', '/api/templates')).length, 0);
    assert.equal((await http('GET', '/api/videos')).length, 0);
    assert.ok((await http('GET', '/api/events')).every((e) => !/lote|perfectpay/.test(e.message)));
    assert.equal((await http('GET', '/api/overview')).totals.sales, 0);
    await assert.rejects(http('GET', `/api/catalogs/${adminCats[0].catalog_id}`), /404/);
    await assert.rejects(http('GET', `/api/catalogs/${adminCats[0].catalog_id}/products`), /404/);
    await assert.rejects(http('POST', `/api/catalogs/${adminCats[0].catalog_id}/products/delete`, { all: true }), /404/);
    await assert.rejects(http('GET', `/api/batches/${b1.batch.id}`), /404/);
    await assert.rejects(http('POST', `/api/batches/${b1.batch.id}/cancel`), /404/);
    await assert.rejects(http('PATCH', `/api/accounts/${adminAcc.advertiser_id}`, { enabled: false }), /404/);
    await assert.rejects(http('POST', '/api/accounts', { advertiser_id: adminAcc.advertiser_id, name: 'roubada' }), /400/);
    await assert.rejects(http('POST', '/api/batches/preview', { template_id: adminTpls[0].id, advertiser_ids: [adminAcc.advertiser_id], video_ids: [1] }), /modelo não encontrado/);
    await http('DELETE', `/api/templates/${adminTpls[0].id}`);
    await assert.rejects(http('POST', '/api/videos/import-cdn'), /403/);
    await assert.rejects(http('GET', '/api/admin/overview'), /403/);
    await assert.rejects(http('POST', `/api/admin/workspaces/1/enter`), /403/);
    // catálogo e gateway próprios (mesmo nome de gateway do admin)
    const cb = await http('POST', '/api/catalogs', { name: 'Loja B' });
    await http('POST', `/api/catalogs/${cb.catalog_id}/products`, { products: [{ sku_id: 'B1', title: 'Produto B', price: '10', link: 'https://b.com/1', image_link: 'https://b.com/1.jpg', availability: 'in stock', brand: 'B', description: 'x' }] });
    const gwB = await http('POST', '/api/gateways', { name: 'perfectpay', currency: 'BRL' });
    const r = await http('POST', gwB.url.replace(BASE, ''), { transaction_id: 'B-1', status: 'approved', amount: 50 });
    assert.equal(r.ok, true);
    assert.equal((await http('GET', '/api/sales')).length, 1);
    // MCP só nos planos com conector (teste grátis = Pro)
    const m = await http('POST', '/api/mcp/rotate');
    const list = await (await fetch(m.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'listar_catalogos', arguments: {} } }) })).json();
    const names = list.result.structuredContent.catalogs.map((c) => c.name);
    assert.deepEqual(names, ['Loja B']);
    jarB.mcp = m.url;
  });
  assert.equal((await http('GET', '/api/templates')).length, adminTpls.length, 'cliente apagou modelo do admin');
  assert.ok(!(await http('GET', '/api/catalogs')).catalogs.some((c) => c.name === 'Loja B'));
  assert.ok(!(await http('GET', '/api/sales')).some((x) => /B-1/.test(x.id)));
  ok('cadastro com 7 dias grátis; o cliente não vê nem mexe em nada do admin (catálogos, lotes, contas, modelos, vendas, eventos, CDN, admin); gateway e MCP próprios');

  // admin: lista, plano, limites, vencimento
  const aov = await http('GET', '/api/admin/overview');
  const wB = aov.workspaces.find((w) => w.users?.[0]?.email === 'cliente@b.com');
  assert.ok(wB && wB.access.state === 'trial' && wB.catalogs === 1 && wB.products === 1);
  await http('PATCH', `/api/admin/workspaces/${wB.id}`, { plan: 'start', extend_days: 30 });
  await as(jarB, async () => {
    const me = await http('GET', '/api/me');
    assert.equal(me.plan.id, 'start'); assert.equal(me.access.state, 'paid');
    await http('POST', '/api/catalogs', { name: 'B2' }); await http('POST', '/api/catalogs', { name: 'B3' });
    await assert.rejects(http('POST', '/api/catalogs', { name: 'B4' }), /403.*plano Start/);
    await assert.rejects(http('PUT', '/api/rules', { pause_enabled: true }), /403/);
    const mc = await fetch(jarB.mcp, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }) });
    assert.equal(mc.status, 403, 'Start não tem MCP');
  });
  await http('PATCH', `/api/admin/workspaces/${wB.id}`, { end_now: true });
  await as(jarB, async () => {
    await assert.rejects(http('GET', '/api/catalogs'), /402/);
    const bill = await http('GET', '/api/billing');
    assert.equal(bill.access.ok, false); assert.equal(bill.plans.length, 3); assert.ok(!('hubpay_ids' in bill.plans[0]));
    assert.equal(typeof bill.contact, 'string', 'assinatura traz o contato do suporte');
  });
  // admin entra no espaço do cliente (suporte) e volta
  const adminJar2 = { ...adminJar };
  await as(adminJar2, async () => {
    await http('POST', `/api/admin/workspaces/${wB.id}/enter`);
    assert.ok((await http('GET', '/api/catalogs')).catalogs.some((c) => c.name === 'Loja B'));
    await http('POST', '/api/admin/workspaces/1/enter');
    assert.ok(!(await http('GET', '/api/catalogs')).catalogs.some((c) => c.name === 'Loja B'));
  });
  ok('admin: lista de clientes, troca de plano, limite do Start (3 catálogos, sem regra e sem MCP), vencido = 402 (só Assinatura abre), suporte entra e volta');

  // cobrança pela HubPay
  const hook = (await http('GET', '/api/admin/billing')).webhook_url.replace(BASE, '');
  await assert.rejects(http('POST', '/webhooks/hubpay/errado', {}), /401/);
  const pay = (id, email, prod, status = 'approved') => http('POST', hook, { event: 'sale', data: { transaction_id: id, status, customer: { email }, product: { id: prod }, amount: 97 } });
  let h = await pay('T1', 'CLIENTE@b.com', 'prod-start');
  assert.equal(h.applied, true);
  assert.equal((await pay('T1', 'cliente@b.com', 'prod-start')).duplicate, true);
  await as(jarB, async () => { const me = await http('GET', '/api/me'); assert.equal(me.access.state, 'paid'); assert.ok(me.access.days_left >= 29 && me.access.days_left <= 31); await http('GET', '/api/catalogs'); });
  h = await pay('T2', 'novo@c.com', 'offer-pro-ano');
  assert.equal(h.applied, false);
  const jarC = {};
  await as(jarC, async () => {
    await http('POST', '/api/signup', { name: 'C', email: 'novo@c.com', password: 'senha-do-c-1' });
    const me = await http('GET', '/api/me');
    assert.equal(me.workspace.plan, 'pro'); assert.equal(me.access.state, 'paid'); assert.ok(me.access.days_left > 360);
  });
  await pay('T1', 'cliente@b.com', 'prod-start', 'refunded');
  await as(jarB, async () => assert.equal((await http('GET', '/api/me')).access.ok, false));
  const unknownPay = await pay('T3', 'cliente@b.com', 'produto-que-nao-existe');
  assert.match(unknownPay.note, /oferta reconhecido/);
  const ov2 = await http('GET', '/api/admin/overview');
  assert.equal(ov2.totals.paying, 1); assert.equal(ov2.totals.mrr, 197);
  // ciclo real de cobrança no admin (impacto de preço): checkout anual da HubPay = 'year', mensal = 'month', sem pagamento = null
  assert.equal(ov2.workspaces.find((w) => w.users?.some((u) => u.email === 'novo@c.com')).cycle, 'year');
  assert.equal(ov2.workspaces.find((w) => w.users?.some((u) => u.email === 'cliente@b.com')).cycle, 'month');
  assert.ok(ov2.workspaces.filter((w) => w.plan === 'trial').every((w) => w.cycle === null));
  ok('HubPay: pagamento aprovado libera 30 dias do plano certo, repetido não soma, pagamento antes do cadastro vale quando a conta nasce (anual = 365 dias), reembolso corta, produto desconhecido fica para o admin; MRR no admin');

  // E-mails automáticos: boas-vindas, pagamento, senha, teste/plano acabando (uma vez por ciclo)
  {
    const mails = async () => (await fetch(`http://localhost:${MOCK}/__mails`)).json();
    const sentTo = (ms, to, re) => ms.filter((m) => m.to.includes(to) && re.test(m.subject));
    let ms = await mails();
    assert.equal(sentTo(ms, 'cliente@b.com', /Bem-vindo/).length, 1, 'boas-vindas no cadastro');
    assert.equal(sentTo(ms, 'cliente@b.com', /Pagamento confirmado: plano Start/).length, 1, 'pagamento confirmado');
    assert.equal(sentTo(ms, 'novo@c.com', /Pagamento confirmado/).length, 1, 'pagamento feito antes do cadastro também avisa');
    const w1 = sentTo(ms, 'cliente@b.com', /Bem-vindo/)[0];
    assert.match(w1.html, /C8FF4D/); assert.match(w1.text, /\/app#painel/); assert.match(w1.from, /Kardume/);
    await http('POST', '/api/password/forgot', { email: 'novo@c.com' });
    ms = await mails();
    const reset = sentTo(ms, 'novo@c.com', /Redefinir/)[0];
    assert.ok(reset && /#redefinir\//.test(reset.text), 'link de senha nova por e-mail');
    assert.equal((await http('GET', '/api/password/info')).mail, true);
    const { checkLifecycle } = await import('../src/services/emails.js');
    const wsOf = async (email) => (await q('SELECT workspace_id FROM users WHERE email=$1', [email])).rows[0].workspace_id;
    const jarD = {};
    await as(jarD, () => http('POST', '/api/signup', { name: 'Dora Teste', email: 'teste@d.com', password: 'senha-do-d-1' }));
    await q(`UPDATE workspaces SET trial_ends_at = now() + interval '30 hours' WHERE id=$1`, [await wsOf('teste@d.com')]);
    await q(`UPDATE workspaces SET plan='pro', paid_until = now() + interval '2 days' WHERE id=$1`, [await wsOf('novo@c.com')]);
    await checkLifecycle(); await checkLifecycle(); // a segunda volta não repete nada
    ms = await mails();
    assert.equal(sentTo(ms, 'teste@d.com', /teste do Kardume acaba em 2 dias/).length, 1, 'teste acabando');
    assert.equal(sentTo(ms, 'novo@c.com', /plano do Kardume vence em 2 dias/).length, 1, 'plano vencendo');
    assert.equal(sentTo(ms, 'cliente@b.com', /plano do Kardume venceu/).length, 1, 'reembolso = plano vencido avisa uma vez');
    await q(`UPDATE workspaces SET trial_ends_at = now() - interval '1 hour' WHERE id=$1`, [await wsOf('teste@d.com')]);
    await checkLifecycle();
    assert.equal(sentTo(await mails(), 'teste@d.com', /teste do Kardume terminou/).length, 1, 'teste terminou');
    const prev = await http('GET', '/api/admin/emails/plano_vence', null, { raw: true });
    assert.equal(prev.status, 200); assert.match(await prev.text(), /Renovar com Pix/);
    await as(jarD, async () => assert.equal((await http('GET', '/api/admin/emails/boas_vindas', null, { raw: true })).status, 403));
  }
  ok('e-mails automáticos: boas-vindas, pagamento confirmado (inclusive pago antes do cadastro), senha, teste acabando/terminou, plano vencendo/venceu, sem repetir; prévia só para o admin');

  // Avisos de operação: lote pronto, regra, conexão caiu, resumo semanal; preferências em Ajustes
  {
    const mails = async () => (await fetch(`http://localhost:${MOCK}/__mails`)).json();
    const sentTo = (ms, to, re) => ms.filter((m) => m.to.includes(to) && re.test(m.subject));
    const st = await http('GET', '/api/settings');
    assert.equal(st.emails.on, true); assert.deepEqual(Object.values(st.emails.prefs), [true, true, true, true, true]);
    await http('PUT', '/api/settings', { emails: { lote: false, regra: true, conexao: true, resumo: true } });
    assert.equal((await http('GET', '/api/settings')).emails.prefs.lote, false);
    const { checkActivity, _teste } = await import('../src/services/emails.js');
    await checkActivity();
    assert.equal(sentTo(await mails(), 'admin@teste.com', /^Lote /).length, 0, 'lote desligado não envia');
    await http('PUT', '/api/settings', { emails: { lote: true, regra: true, conexao: true, resumo: true } });
    await q(`UPDATE connections SET last_error='TikTok 40105: access token invalid', last_ok_at = now() - interval '2 hours' WHERE workspace_id=1`);
    await checkActivity(); await checkActivity();
    let ms = await mails();
    const lotes = sentTo(ms, 'admin@teste.com', /^Lote "/);
    assert.ok(lotes.length >= 2, 'um e-mail por lote pronto');
    assert.equal(new Set(lotes.map((m) => m.subject)).size, lotes.length, 'nenhum lote repetido');
    assert.match(lotes[0].text, /\/app#lote\/\d+/); assert.match(lotes[0].text, /pausado/);
    assert.equal(sentTo(ms, 'admin@teste.com', /^Regra automática/).length, 1, 'regra: um resumo, sem repetir');
    assert.equal(sentTo(ms, 'admin@teste.com', /conexão com o TikTok caiu/).length, 1, 'conexão caiu: uma vez por dia');
    await q(`UPDATE connections SET last_error = 'TikTok 40002: app_id: value is required but missing' WHERE workspace_id=1`);
    await q(`DELETE FROM email_log WHERE kind='conexao_caiu'`);
    await checkActivity();
    assert.equal(sentTo(await mails(), 'admin@teste.com', /conexão com o TikTok caiu/).length, 1, 'erro de configuração do servidor não vira e-mail para o cliente');
    await q(`UPDATE connections SET last_error = NULL, last_ok_at = now() WHERE workspace_id=1`);
    const today = new Date(); const mon = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + ((8 - today.getUTCDay()) % 7 || 7), 12));
    assert.equal(await _teste.resumo({ id: 1 }, new Date(mon.getTime() - 3 * 3600e3)), 0, 'antes das 8h de segunda não manda');
    assert.equal(await _teste.resumo({ id: 1 }, mon), true, 'resumo da semana');
    assert.equal(await _teste.resumo({ id: 1 }, mon), false, 'resumo só uma vez por semana');
    const rs = sentTo(await mails(), 'admin@teste.com', /^Sua semana no TikTok Ads/)[0];
    assert.match(rs.html, /Gasto/); assert.match(rs.html, /ROI/);
    const prev = await http('GET', '/api/admin/emails/lote_pronto', null, { raw: true });
    assert.equal(prev.status, 200); assert.match(await prev.text(), /288 anúncios/);
  }
  ok('avisos de operação: lote pronto (um por lote), regra agiu (resumo por hora), conexão caiu (só erro de autorização, 1 por dia), resumo semanal na segunda; cada um liga/desliga em Ajustes');

  // Pix pela API da HubPay (sem checkout): chave no admin, QR no console, confirmação pela consulta
  await as(jarB, async () => {
    assert.equal((await http('GET', '/api/billing')).pix, false);
    await assert.rejects(http('POST', '/api/billing/charge', { plan: 'pro', period: 'month' }), /503/);
  });
  await assert.rejects(http('PUT', '/api/admin/hubpay', { api_key: 'qualquer' }), /400/);
  await assert.rejects(http('PUT', '/api/admin/hubpay', { api_key: 'hp_live_chave_errada_0000' }), /502.*API key/);
  await as(jarB, async () => assert.rejects(http('PUT', '/api/admin/hubpay', { api_key: 'hp_live_x' }), /403|401/));
  const hps = await http('PUT', '/api/admin/hubpay', { api_key: 'hp_live_chave_de_teste_9f3a' });
  assert.equal(hps.configured, true); assert.equal(hps.key, 'hp_live_••••9f3a');
  assert.ok(!JSON.stringify(await http('GET', '/api/admin/billing')).includes('chave_de_teste'), 'a chave nunca volta inteira');
  const hpPay = (id) => fetch(`http://localhost:${MOCK}/__hubpay/pay/${id}`, { method: 'POST' });
  let chB;
  await as(jarB, async () => {
    const bill = await http('GET', '/api/billing');
    assert.equal(bill.pix, true);
    await assert.rejects(http('POST', '/api/billing/charge', { plan: 'nao-existe', period: 'month' }), /400/);
    chB = await http('POST', '/api/billing/charge', { plan: 'pro', period: 'month' });
    assert.equal(chB.status, 'pending'); assert.equal(chB.amount, 197); assert.ok(chB.qr_code.startsWith('000201')); assert.ok(chB.qr_base64);
    assert.equal((await http('POST', '/api/billing/charge', { plan: 'pro', period: 'month' })).id, chB.id, 'Pix em aberto é reaproveitado');
    assert.equal((await http('GET', `/api/billing/charge/${chB.id}`)).status, 'pending');
    assert.equal((await http('GET', '/api/me')).access.ok, false);
  });
  await as(jarC, async () => assert.rejects(http('GET', `/api/billing/charge/${chB.id}`), /404/));
  const hpId = (await http('GET', '/api/admin/billing')).charges.find((c) => c.id === chB.id).hubpay_id;
  assert.ok((await http('GET', '/api/admin/billing')).charges.find((c) => c.id === chB.id).workspace_id > 1, 'Pix traz o ID do cliente (gaveta do cliente)');
  // aviso falso antes de pagar não libera nada
  await http('POST', hook, { event: 'purchase.completed', data: { transaction_id: hpId, status: 'paid' } });
  await as(jarB, async () => assert.equal((await http('GET', '/api/me')).access.ok, false));
  await hpPay(hpId);
  await as(jarB, async () => {
    const r = await http('GET', `/api/billing/charge/${chB.id}`);
    assert.equal(r.status, 'paid'); assert.equal(r.access.state, 'paid');
    const me = await http('GET', '/api/me');
    assert.equal(me.workspace.plan, 'pro'); assert.ok(me.access.days_left >= 29 && me.access.days_left <= 31);
    await http('GET', `/api/billing/charge/${chB.id}`); await http('GET', '/api/billing');
    assert.ok((await http('GET', '/api/me')).access.days_left <= 31, 'conferir de novo não soma dias');
    const bill = await http('GET', '/api/billing');
    assert.ok(bill.history.some((x) => x.status === 'approved' && x.plan === 'pro' && x.days === 30));
    // anual, confirmado pelo aviso da HubPay (com a tela fechada)
    const chY = await http('POST', '/api/billing/charge', { plan: 'pro', period: 'year' });
    assert.equal(chY.amount, 1970);
    const idY = (await as(adminJar, () => http('GET', '/api/admin/billing'))).charges.find((c) => c.id === chY.id).hubpay_id;
    await hpPay(idY);
    const wh = await http('POST', hook, { event: 'purchase.completed', data: { transaction_id: idY, status: 'paid' } });
    assert.equal(wh.status, 'paid');
    await http('POST', hook, { event: 'purchase.completed', data: { transaction_id: idY, status: 'paid' } });
    const me2 = await http('GET', '/api/me');
    assert.ok(me2.access.days_left >= 393 && me2.access.days_left <= 396, `30 + 365 dias (${me2.access.days_left})`);
  });
  const hb = await http('GET', '/api/admin/billing');
  assert.equal(hb.charges.filter((c) => c.status === 'paid').length, 2);
  { const yr = hb.charges.find((c) => c.status === 'paid' && c.period === 'year');
    assert.equal((await http('GET', '/api/admin/overview')).workspaces.find((w) => w.id === yr.workspace_id).cycle, 'year', 'Pix anual pago depois do mensal: ciclo anual'); }
  ok('Pix pela API da HubPay: chave testada e guardada sem aparecer, QR no console, Pix em aberto reaproveitado, cliente não vê Pix de outro, aviso falso não libera, pago = plano e +30 dias uma vez só, anual +365 pelo aviso');

  step('Vídeo do produto');
  const vt = await http('POST', '/api/uploads/video', { name: 'Relógio Ação 01.MOV', size: 30 * 1048576, type: 'video/quicktime' });
  assert.ok(vt.token.startsWith('vercel_blob_client_')); assert.match(vt.pathname, /^console\/ws-1\/videos\/Relogio-Acao-01\.MOV$/);
  await assert.rejects(http('POST', '/api/uploads/video', { name: 'x.mp4', size: 900 * 1048576, type: 'video/mp4' }), /400.*500 MB/);
  await assert.rejects(http('POST', '/api/uploads/video', { name: 'x.pdf', size: 1000, type: 'application/pdf' }), /400/);
  await as(jarB, async () => assert.match((await http('POST', '/api/uploads/video', { name: 'b.mp4', size: 1000, type: 'video/mp4' })).pathname, new RegExp(`^console/ws-${wB.id}/`)));
  ok('vídeo do produto: envio direto liberado só para vídeo de até 500 MB, na pasta do próprio cliente; o link vai ao TikTok como video_url');
  const ft = await http('POST', '/api/media/upload', { kind: 'image', name: 'foto.png', size: 2 * 1048576, type: 'image/png' });
  assert.match(ft.pathname, /^console\/ws-1\/fotos\/foto\.png$/);
  await assert.rejects(http('POST', '/api/media/upload', { kind: 'image', name: 'x.gif', size: 1000, type: 'image/gif' }), /400/);
  await assert.rejects(http('POST', '/api/media/upload', { kind: 'doc', name: 'x', size: 1 }), /400/);
  const BL = 'https://lojateste.public.blob.vercel-storage.com/';
  const mv = await http('POST', '/api/media', { kind: 'video', url: `${BL}console/ws-1/videos/Relogio-AbC.mp4`, name: 'Relógio.mp4', size: 3 * 1048576, width: 1080, height: 1920, duration: 14.2, poster_url: `${BL}console/ws-1/capas/Relogio-capa-x.jpg` });
  assert.equal(mv.kind, 'video'); assert.equal(mv.width, 1080);
  await http('POST', '/api/media', { kind: 'image', url: `${BL}console/ws-1/fotos/foto-Zz.jpg`, size: 400000, width: 800, height: 800 });
  await assert.rejects(http('POST', '/api/media', { kind: 'image', url: 'https://outro-site.com/foto.jpg', size: 1 }), /400/);
  const lib = await http('GET', '/api/media');
  assert.equal(lib.items.length, 2); assert.ok(lib.used_bytes >= 3 * 1048576);
  assert.equal((await http('GET', '/api/media?kind=image')).items.length, 1);
  assert.ok((await http('GET', '/api/videos')).some((v) => v.url === mv.url), 'vídeo enviado vira criativo');
  { const cv = (await http('GET', '/api/videos')).find((v) => v.url === mv.url); assert.equal(Number(cv.duration), 14.2); assert.match(cv.poster_url, /Relogio-capa-x\.jpg$/); assert.equal(cv.width, 1080); }
  await as(jarB, async () => {
    await assert.rejects(http('POST', '/api/media', { kind: 'image', url: `${BL}console/ws-1/fotos/foto-Zz.jpg`, size: 1 }), /403/);
    assert.equal((await http('GET', '/api/media')).items.length, 0, 'cliente não vê mídia de outro');
    await assert.rejects(http('DELETE', `/api/media/${mv.id}`), /404/);
    await assert.rejects(http('POST', '/api/media/upload', { kind: 'video', name: 'g.mp4', size: 40 * 1024 ** 3, type: 'video/mp4' }), /400/);
  });
  // cota do plano: Start guarda 5 GB
  await http('PATCH', `/api/admin/workspaces/${wB.id}`, { plan: 'start' });
  await as(jarB, async () => {
    await http('POST', '/api/media', { kind: 'video', url: `${BL}console/ws-${wB.id}/videos/grande-Q.mp4`, size: 4.9 * 1024 ** 3 });
    await assert.rejects(http('POST', '/api/media/upload', { kind: 'video', name: 'mais.mp4', size: 400 * 1048576, type: 'video/mp4' }), /403.*5 GB/);
  });
  const lib2 = await http('GET', '/api/media');
  assert.ok(lib2.by_kind && lib2.by_kind.video.n === 1 && lib2.by_kind.image.n === 1, 'contagem por tipo');
  assert.ok(lib2.items.every((m) => typeof m.used_in === 'number'), 'em quantos produtos cada arquivo está');
  assert.equal((await http('DELETE', `/api/media/${mv.id}`)).ok, true);
  assert.ok(!(await http('GET', '/api/videos')).some((v) => v.url === mv.url));
  ok('mídia: foto e vídeo vão para a pasta do cliente, link de fora recusado, cliente não vê nem apaga a mídia de outro nem registra arquivo na pasta alheia, cota do plano (Start 5 GB), apagar tira do criativo');

  step('Segurança');
  {
    const raw = (method, path, { body, headers = {} } = {}) => fetch(BASE + path, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
    // cabeçalhos
    const h = (await raw('GET', '/app')).headers;
    assert.match(h.get('content-security-policy') || '', /script-src 'self'(;|$)/);
    assert.match(h.get('content-security-policy') || '', /frame-ancestors 'none'/);
    assert.equal(h.get('x-frame-options'), 'DENY'); assert.equal(h.get('x-content-type-options'), 'nosniff');
    assert.ok(h.get('referrer-policy')); assert.ok(h.get('permissions-policy'));
    // o painel não tem script embutido (a CSP bloquearia)
    const idx = await (await raw('GET', '/app')).text();
    const scripts = [...idx.matchAll(/<script src="(\/app\/[^"]+\.js)"><\/script>/g)].map((m) => m[1]);
    assert.ok(scripts.length >= 10 && scripts[0] === '/app/app.js' && scripts.at(-1) === '/app/app-boot.js', 'telas carregam entre o núcleo e o boot');
    let appJs = '';
    for (const sp of scripts) { const r = await raw('GET', sp); assert.equal(r.status, 200, sp); appJs += await r.text(); }
    assert.ok(!/\son[a-z]+="/.test(appJs), 'app*.js sem on*= embutido');
    // Telas carregadas num contexto isolado (sem navegador): Atividade do Painel pelo código do evento e tradução das recusas do TikTok
    {
      const vm = await import('node:vm');
      const escH = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
      const ctx = vm.createContext({ ROUTES: {}, ICONS: {}, esc: escH, ago: () => 'agora', num: (n) => String(n), money: (n) => `R$ ${n}`, ic: (n) => `<i data-ic="${n}"></i>`, tip: () => '', pill: (k, t) => t,
        emptyState: (i, t, d) => `<div class="empty">${t} ${d}</div>`, ME: { user: { is_admin: false } }, today: () => '2026-12-16', console, PCTX: null, PNAME: () => 'TikTok', PW: (k) => ({ do: 'do TikTok', no: 'no TikTok', o: 'o TikTok', O: 'O TikTok', pelo: 'pelo TikTok', ao: 'ao TikTok' })[k] });
      for (const f of ['/app/app-painel.js', '/app/app-campanhas.js', '/app/app-lote.js', '/app/app-ajustes.js']) vm.runInContext(await (await raw('GET', f)).text(), ctx, { filename: f });
      const act = (evs) => vm.runInContext('pnActivity', ctx)(evs);
      const h1 = act([{ source: 'lotes', level: 'info', code: 'lote.criado', meta: { batch_id: 7, campaigns: 3, accounts: 1 }, message: 'texto que não deve aparecer', at: new Date().toISOString() },
        { source: 'catalogo', level: 'info', code: 'catalogo.criado', meta: { catalog: 'Loja <X>', catalog_id: 'c 1' }, message: 'outro texto', at: new Date().toISOString() },
        { source: 'gestao', level: 'info', code: null, meta: null, message: 'pausou a campanha Verão · Conta 01 (x@y.com)', at: new Date().toISOString() }]);
      assert.ok(h1.includes('Lote #7 criado') && h1.includes('href="#lote/7"') && !h1.includes('texto que não deve aparecer'), 'título e link pelo código');
      assert.ok(h1.includes('Catálogo Loja &lt;X&gt; criado') && h1.includes('href="#catalogos/c%201"'), 'link do catálogo e texto escapado');
      assert.ok(h1.includes('Você pausou a campanha Verão à mão') && !h1.includes('x@y.com'), 'evento antigo sem código ainda cai no texto, sem e-mail');
      const real = await http('GET', '/api/events?limit=50'), coded = real.find((e) => e.code === 'lote.criado');
      assert.ok(coded, 'registro real tem evento com código'); assert.ok(act([coded]).includes(`#lote/${coded.meta.batch_id}`));
      const pt = vm.runInContext('cpErrPt', ctx), lotPt = vm.runInContext('lotErrPt', ctx);
      assert.match(pt('TikTok 40002: Budget must be at least 20 BRL'), /mínimo do TikTok \(20 BRL\)/);
      assert.match(pt('The ad is under review'), /revisão/); assert.equal(pt('Já está pausado'), 'Já está pausado');
      assert.match(lotPt('Advertiser account is suspended'), /suspensa/); assert.equal(lotPt('algo em português'), '');
      const cpSrc = await (await raw('GET', '/app/app-campanhas.js')).text(), ltSrc = await (await raw('GET', '/app/app-lote.js')).text();
      assert.ok(/toast\(`Erro: \$\{cpErrPt\(e\.message\)\}`/.test(cpSrc), 'ligar/pausar individual traduz');
      assert.ok(/budget-update', \{[^\n]+\.catch\(\(e\) => \{ throw new Error\(cpErrPt\(e\.message\)\)/.test(cpSrc), 'orçamento individual traduz');
      assert.ok(/cpErrPt\(res\.errs\[0\]\)/.test(cpSrc), 'ligar/pausar em massa traduz');
      assert.ok((ltSrc.match(/lotErrPt\(/g) || []).length >= 4, 'erros de item do lote traduzem');
    }
    assert.ok(!/<script>/.test(await (await raw('GET', '/app')).text()));
    // pedido de outro site
    const ck = Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ');
    assert.equal((await raw('POST', '/api/catalogs', { body: { name: 'x' }, headers: { cookie: ck, origin: 'https://site-malicioso.com' } })).status, 403);
    assert.equal((await raw('POST', '/api/login', { body: { email: 'a@b.com', password: 'x' }, headers: { 'sec-fetch-site': 'cross-site' } })).status, 403);
    assert.notEqual((await raw('GET', '/api/me', { headers: { cookie: ck, origin: 'https://site-malicioso.com' } })).status, 403, 'leitura não é barrada');
    // limite de tentativas: por IP (5) e por e-mail (10, mesmo trocando de IP)
    const tryLogin = (ip, email, pw = 'errada-123') => raw('POST', '/api/login', { body: { email, password: pw }, headers: { 'x-real-ip': ip } });
    for (let i = 0; i < 5; i++) assert.equal((await tryLogin('10.9.0.1', `ninguem${i}@x.com`)).status, 401);
    const blocked = await tryLogin('10.9.0.1', 'outro@x.com');
    assert.equal(blocked.status, 429); assert.match((await blocked.json()).error, /espere/);
    assert.equal((await tryLogin('10.9.0.2', 'outro@x.com')).status, 401, 'outro IP segue livre');
    for (let i = 0; i < 10; i++) { const st = (await tryLogin(`10.8.0.${i}`, 'cliente@b.com')).status; assert.equal(st, 401); }
    assert.equal((await tryLogin('10.8.1.1', 'cliente@b.com', 'senha-do-b-1')).status, 429, 'e-mail travado mesmo com a senha certa');
    await q("DELETE FROM auth_attempts WHERE key LIKE 'em:cliente@b.com'");
    // trocar a senha derruba as outras sessões; a atual continua
    const jarOld = {}, jarNew = {};
    await as(jarOld, () => http('POST', '/api/login', { email: 'cliente@b.com', password: 'senha-do-b-1' }));
    await as(jarNew, async () => {
      await http('POST', '/api/login', { email: 'cliente@b.com', password: 'senha-do-b-1' });
      await http('PUT', '/api/account', { password: 'senha-do-b-1', new_password: 'senha-nova-b-2' });
      assert.equal((await http('GET', '/api/me')).user.email, 'cliente@b.com');
    });
    await as(jarOld, async () => { assert.equal((await http('GET', '/api/me')).user, null); await assert.rejects(http('GET', '/api/catalogs'), /401/); });
    // sair de todos os aparelhos
    await as(jarNew, async () => { await http('POST', '/api/logout-all'); });
    await as(jarNew, async () => { await http('POST', '/api/login', { email: 'cliente@b.com', password: 'senha-nova-b-2' }); });
    const jarStale = { ...jarNew };
    await as(jarNew, () => http('POST', '/api/logout-all'));
    await as(jarStale, async () => { assert.equal((await http('GET', '/api/me')).user, null); await assert.rejects(http('GET', '/api/catalogs'), /401/); });
    // webhook com segredo inexistente / errado
    assert.equal((await raw('POST', '/webhooks/hubpay/undefined', { body: { event: 'purchase.completed' } })).status, 401);
    assert.equal((await raw('POST', '/webhooks/hubpay/', { body: {} })).status === 200, false);
    // erro interno não vaza detalhe do banco
    const bad = await raw('GET', '/api/catalogs/%27%3B%20select', { headers: { cookie: ck } });
    assert.ok(!/syntax|relation|column/i.test(await bad.text()));
  }
  ok('cabeçalhos (CSP sem script embutido, sem iframe, nosniff), pedido de outro site barrado, limite de tentativas por IP e por e-mail guardado no banco, trocar senha e "sair de todos" derrubam sessões, webhook sem segredo recusado, erro interno sem detalhe');

  step('Recuperar senha');
  {
    const info = await http('GET', '/api/password/info');
    assert.equal(info.mail, true);
    const before = (await (await fetch(`http://localhost:${MOCK}/__mails`)).json()).length;
    assert.equal((await http('POST', '/api/password/forgot', { email: 'ninguem@nao-existe.com' })).ok, true, 'mesma resposta para e-mail sem conta');
    assert.equal((await (await fetch(`http://localhost:${MOCK}/__mails`)).json()).length, before, 'e-mail sem conta não recebe nada');
    const [{ id: uidB }] = (await q("SELECT id FROM users WHERE email='cliente@b.com'")).rows;
    const { link } = await as(adminJar, () => http('POST', `/api/admin/users/${uidB}/reset-link`));
    const token = decodeURIComponent(link.split('#redefinir/')[1]);
    const jarR = {};
    await as(jarR, async () => {
      await assert.rejects(http('POST', `/api/admin/users/${uidB}/reset-link`), /40[13]/);
      assert.equal((await http('POST', '/api/password/check', { token })).email, 'cliente@b.com');
      await assert.rejects(http('POST', '/api/password/check', { token: token.slice(0, -3) + 'abc' }), /400/);
      await assert.rejects(http('POST', '/api/password/reset', { token, password: '123' }), /400/);
      await http('POST', '/api/password/reset', { token, password: 'senha-pelo-link-9' });
      assert.equal((await http('GET', '/api/me')).user.email, 'cliente@b.com');
      await assert.rejects(http('POST', '/api/password/reset', { token, password: 'outra-senha-99' }), /400/);
    });
    await as({}, () => http('POST', '/api/login', { email: 'cliente@b.com', password: 'senha-pelo-link-9' }));
  }
  ok('link de nova senha: só o admin gera, vale uma vez, adulterado ou curto é recusado, entra com a senha nova; pedido para e-mail sem conta responde igual e não envia nada');

  step('Conta, registro, catálogo, mídia e CDN (rodada 2)');
  {
    // registro: código estável e dados do evento (o texto continua como reserva)
    const evc = await http('GET', '/api/events?limit=1000');
    assert.ok(evc.some((e) => e.code === 'lote.criado' && e.meta?.batch_id > 0 && e.meta.campaigns > 0), 'lote criado com código e dados');
    assert.ok(evc.some((e) => e.code === 'catalogo.importado' && Number.isFinite(e.meta?.valid) && e.message.includes('importados')), 'importação com contagens e frase');
    // sessões por aparelho
    const jarS1 = {}, jarS2 = {};
    await as(jarS1, () => http('POST', '/api/signup', { name: 'Sessões', email: 'sessoes@teste.com', password: 'senha-sessoes-1' }));
    await as(jarS2, () => http('POST', '/api/login', { email: 'sessoes@teste.com', password: 'senha-sessoes-1' }));
    const ss = await as(jarS1, () => http('GET', '/api/sessions'));
    assert.equal(ss.length, 2); assert.equal(ss.filter((s) => s.current).length, 1);
    assert.ok(ss.every((s) => s.created_at && s.last_seen_at && !('token' in s)), 'sessão sem o segredo');
    const other = ss.find((s) => !s.current);
    await as(jarS1, () => http('DELETE', `/api/sessions/${other.id}`));
    await as(jarS2, async () => { assert.equal((await http('GET', '/api/me')).user, null); await assert.rejects(http('GET', '/api/catalogs'), /401/); });
    await as(jarS1, async () => {
      assert.equal((await http('GET', '/api/sessions')).length, 1);
      await assert.rejects(http('DELETE', `/api/sessions/${other.id}`), /404/);
    });
    // cookie antigo (sem sessão por aparelho) continua valendo e ganha uma sessão em /api/me
    const { sessionValue } = await import('../src/auth.js');
    const [{ id: uidS, workspace_id: wsS }] = (await q("SELECT id, workspace_id FROM users WHERE email='sessoes@teste.com'")).rows;
    const jarLegacy = { sess: sessionValue(uidS, wsS, 0) };
    await as(jarLegacy, async () => {
      assert.equal((await http('GET', '/api/me')).user.email, 'sessoes@teste.com');
      assert.ok((await http('GET', '/api/sessions')).some((s) => s.current), 'cookie antigo ganhou sessão');
    });
    ok('registro com código e dados; sessões por aparelho: lista, encerrar uma derruba só aquele aparelho, cookie antigo ganha sessão');
    // conector do Claude: criação e último uso
    await as(jarS1, async () => {
      assert.equal((await http('GET', '/api/mcp')).used_at, null);
      const { url } = await http('POST', '/api/mcp/rotate');
      const m1 = await http('GET', '/api/mcp');
      assert.ok(m1.created_at && !m1.used_at && !m1.server_token);
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) });
      assert.equal(r.status, 200);
      await sleep(300);
      assert.ok((await http('GET', '/api/mcp')).used_at, 'último uso do link');
    });
    assert.equal((await http('GET', '/api/mcp')).server_token, true, 'espaço 1 usa o link do servidor');
    // Telegram: nome do bot (getMe, guardado); Events API: horário da última venda enviada (campo presente)
    const stg = await http('GET', '/api/settings');
    assert.equal(stg.telegram_bot?.username, 'kardume_teste_bot'); assert.ok('last_sent_at' in stg.events);
    ok('link do Claude com data de criação e último uso; nome do bot do Telegram; última venda enviada ao TikTok');
    // catálogo: prévia de "Substituir tudo" e leituras do feed
    await as(jarS1, async () => {
      const c = await http('POST', '/api/catalogs', { name: 'Prévia', currency: 'BRL' });
      const row = (s) => `${s};Produto ${s};desc;19,90;;https://img.ex.com/${s}.jpg;https://loja.ex.com/${s};Marca;em estoque`;
      const head = 'Código;Nome;Descrição;Preço;Preço promocional;Imagem;URL;Marca;Disponibilidade\n';
      await http('POST', `/api/catalogs/${c.catalog_id}/products`, { csv: head + ['P1', 'P2', 'P3'].map(row).join('\n') });
      const dry = await http('POST', `/api/catalogs/${c.catalog_id}/products`, { csv: head + ['P1', 'P9'].map(row).join('\n'), mode: 'replace', dry_run: true });
      assert.equal(dry.dry_run, true); assert.deepEqual([dry.current, dry.update, dry.remove, dry.add], [3, 1, 2, 1]); assert.deepEqual(dry.skus, ['P1', 'P9']);
      assert.equal((await http('GET', `/api/catalogs/${c.catalog_id}`)).products, 3, 'prévia não grava');
      assert.deepEqual(await http('POST', `/api/catalogs/${c.catalog_id}/products/compare`, { skus: ['P1', 'P2', 'P7'] }), { current: 3, update: 2, remove: 1, add: 1 });
      const cat = await http('GET', `/api/catalogs/${c.catalog_id}`);
      const fr = await fetch(cat.feed_url, { headers: { 'User-Agent': 'TikTok-Feed-Fetcher/1.0' } });
      assert.equal(fr.status, 200);
      const reads = await http('GET', `/api/catalogs/${c.catalog_id}/feed-reads`);
      assert.equal(reads.reads[0].status, 200); assert.equal(reads.reads[0].products, 3); assert.equal(reads.reads[0].tiktok, true);
      assert.ok(reads.last_ok_at && reads.n_7d >= 1);
      // sem cache público: toda leitura chega ao servidor; com ETag igual responde 304 e também conta como leitura
      assert.equal(fr.headers.get('cache-control'), 'no-cache'); const etag = fr.headers.get('etag'); assert.ok(etag);
      const f304 = await fetch(cat.feed_url, { headers: { 'User-Agent': 'TikTok-Feed-Fetcher/1.0', 'If-None-Match': etag } });
      assert.equal(f304.status, 304); assert.equal(await f304.text(), '');
      const r2 = await http('GET', `/api/catalogs/${c.catalog_id}/feed-reads`);
      assert.equal(r2.reads.length, reads.reads.length + 1); assert.equal(r2.reads[0].status, 304); assert.equal(r2.reads[0].products, 3);
      await http('PUT', `/api/catalogs/${c.catalog_id}/products/P1`, { title: 'Produto P1 novo' });
      const fNew = await fetch(cat.feed_url, { headers: { 'If-None-Match': etag } });
      assert.equal(fNew.status, 200); assert.notEqual(fNew.headers.get('etag'), etag, 'feed mudou: ETag novo');
    });
    await as({}, async () => assert.rejects(http('GET', '/api/catalogs/x/feed-reads'), /401/));
    ok('catálogo: prévia exata de "Substituir tudo" sem gravar; leituras do link do feed com status e produtos');
    // mídia: ordem e formato no servidor
    const BLc = 'https://lojateste.public.blob.vercel-storage.com/console/ws-1/fotos/';
    const mq = await http('POST', '/api/media', { kind: 'image', url: `${BLc}ordem-quadrada-Q1.jpg`, name: 'quadrada.jpg', size: 111111, width: 900, height: 900 });
    const mh = await http('POST', '/api/media', { kind: 'image', url: `${BLc}ordem-horizontal-H1.jpg`, name: 'horizontal.jpg', size: 999999, width: 1600, height: 900 });
    const big = await http('GET', '/api/media?sort=big'), small = await http('GET', '/api/media?sort=small');
    assert.ok(big.items.length >= 2 && Number(big.items[0].size) >= Number(big.items.at(-1).size));
    assert.equal(small.items[0].id, big.items.at(-1).id); assert.equal(big.total, big.items.length);
    const sq = await http('GET', '/api/media?shape=square');
    assert.ok(sq.items.length >= 1 && sq.items.every((m) => m.width === m.height)); assert.equal(sq.total, sq.items.length);
    assert.ok((await http('GET', '/api/media?shape=vertical')).items.every((m) => m.height > m.width));
    assert.ok((await http('GET', '/api/media?shape=horizontal')).items.some((m) => m.id === mh.id) && sq.items.some((m) => m.id === mq.id));
    await http('DELETE', `/api/media/${mq.id}`); await http('DELETE', `/api/media/${mh.id}`);
    // CDN em fatias (progresso ao vivo)
    let off = 0, added = 0, total = 0, calls = 0;
    for (;;) { const r = await http('POST', '/api/videos/import-cdn', { offset: off, limit: 40 }); added += r.added; total = r.total; calls++; if (r.next === null) break; off = r.next; }
    assert.equal(total, 95); assert.equal(added, 95); assert.equal(calls, 3);
    assert.equal((await http('POST', '/api/videos/import-cdn', { offset: 0, limit: 40 })).added, 0, 'não duplica');
    const cdnIds = (await http('GET', '/api/videos')).filter((v) => v.url.includes('cdn.exemplo.com')).map((v) => v.id);
    assert.equal(cdnIds.length, 95);
    await http('POST', '/api/videos/delete', { ids: cdnIds });
    ok('mídia ordenada e filtrada por formato no servidor; CDN importado em fatias sem duplicar');
  }

  step('Público avançado do modelo (listas do TikTok e públicos por conta)');
  {
    const reg = await http('GET', '/api/targeting/regions');
    assert.equal(reg.source, 'tiktok');
    assert.deepEqual(reg.list.find((c) => c.code === 'BR'), { id: '3469034', code: 'BR', name: 'Brasil' });
    assert.ok(reg.list.length > 30 && !reg.list.some((c) => c.id === '3448433'), 'só países, sem estados');
    const opt = await http('GET', '/api/targeting/options');
    assert.equal(opt.source, 'tiktok');
    assert.equal(opt.languages.find((l) => l.code === 'pt').name, 'Português');
    assert.equal(opt.interests.find((i) => i.id === '1001').parent, '10');
    assert.equal(opt.actions.find((i) => i.id === '30').scene, 'CREATOR_RELATED');
    assert.ok(opt.os_versions.ANDROID.some((v) => v.version === '9.0') && opt.os_versions.IOS.length);
    const aud = await http('GET', '/api/targeting/audiences');
    const byName = (n) => aud.list.find((x) => x.name === n);
    const accN = (n) => aud.accounts.find((x) => x.name === n)?.advertiser_id;
    const [a1, a2, a3] = ['Conta 01', 'Conta 02', 'Conta 03'].map(accN);
    assert.ok(a1 && a2 && a3, 'contas 01 a 03 ativas');
    assert.ok(byName('Compradores 180 dias').accounts.includes(a1) && !byName('Compradores 180 dias').accounts.includes(a2));
    assert.equal(byName('Semelhante compradores 3%').lookalike, true);
    assert.deepEqual(byName('Visitantes do site 30 dias').accounts, [a1]);
    const tAud = await http('POST', '/api/templates', { name: 'Público avançado', kind: 'web', config: { ...base, product: 'aud', targeting: { ...base.targeting,
      languages: ['pt'], interest_category_ids: ['1001', '14'], operating_systems: ['ANDROID'], min_android_version: '9.0', min_ios_version: '15.0',
      actions: [{ action_scene: 'VIDEO_RELATED', action_period: 15, video_user_actions: ['WATCHED_TO_END', 'LIKED'], action_category_ids: ['2001'] }, { action_scene: 'CREATOR_RELATED', action_period: 15, video_user_actions: ['FOLLOWING', 'VIEW_HOMEPAGE'], action_category_ids: ['30'] }],
      audience_names: ['Compradores 180 dias'], excluded_audience_names: ['Visitantes do site 30 dias'] } } });
    const vid = (await http('GET', '/api/videos'))[0].id;
    const reqA = { template_id: tAud.id, advertiser_ids: [a1, a2, a3], video_ids: [vid], campaigns_per_account: 1, name: 'Público por conta' };
    const pv = await http('POST', '/api/batches/preview', reqA);
    assert.ok(pv.warnings.some((w) => /Conta 02/.test(w) && /Compradores 180 dias/.test(w) && /erro/.test(w)), 'aviso da conta sem o público');
    assert.ok(pv.warnings.some((w) => /Conta 03/.test(w) && /Visitantes do site 30 dias/.test(w) && /sem essa exclusão/.test(w)), 'aviso da exclusão que falta');
    const bA = await http('POST', '/api/batches', await withPixels(reqA));
    const dA = await waitBatch(bA.batch.id);
    const itOf = (adv) => dA.items.find((i) => i.advertiser_id === adv);
    assert.equal(itOf(a1).state, 'done'); assert.equal(itOf(a3).state, 'done');
    assert.equal(itOf(a2).state, 'error'); assert.match(itOf(a2).error, /público "Compradores 180 dias" não existe nesta conta/);
    const mA = await mock();
    const audId = (adv, n) => mA.audiences[adv].find((x) => x.name === n).audience_id;
    const gOf = (adv) => mA.adgroups.find((g) => g.advertiser_id === adv && g.campaign_id === itOf(adv).campaign_id).targeting_spec;
    const g1 = gOf(a1), g3 = gOf(a3);
    assert.deepEqual(g1.audience_ids, [audId(a1, 'Compradores 180 dias')]); assert.deepEqual(g1.excluded_audience_ids, [audId(a1, 'Visitantes do site 30 dias')]);
    assert.deepEqual(g3.audience_ids, [audId(a3, 'Compradores 180 dias')]); assert.equal(g3.excluded_audience_ids, undefined);
    assert.notEqual(g1.audience_ids[0], g3.audience_ids[0], 'cada conta com o seu ID');
    assert.deepEqual(g1.languages, ['pt']); assert.deepEqual(g1.interest_category_ids, ['1001', '14']);
    assert.deepEqual(g1.operating_systems, ['ANDROID']); assert.equal(g1.min_android_version, '9.0'); assert.equal(g1.min_ios_version, undefined);
    assert.deepEqual(g1.actions.map((x) => [x.action_scene, x.action_category_ids]), [['VIDEO_RELATED', ['2001']], ['CREATOR_RELATED', ['30']]]);
    ok('países, idiomas, interesses, comportamentos e sistema vêm do TikTok; público por nome vira o ID de cada conta; conta sem o público avisa na prévia e dá erro; exclusão que falta é ignorada');
  }

  step('Telas (status)');
  for (const p of ['/api/status', '/api/templates', '/api/batches', '/api/events', '/api/settings', '/api/catalogs', '/api/gateways']) await http('GET', p);
  ok('rotas do painel respondem');

  await closeDb();
  console.log('\n✅ TUDO PASSOU');
} catch (e) {
  console.error('\n❌ FALHOU:', e);
  process.exitCode = 1;
} finally {
  if (!process.env.KEEP) for (const p of procs) p.kill('SIGTERM');
  else console.log(`(KEEP: servidor em ${BASE}, senha teste-123)`);
}
