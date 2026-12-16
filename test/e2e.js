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
  MOCK_FLAKY: process.env.MOCK_FLAKY ?? '0.05', MOCK_DROP_CREATE_ONCE: '1', COMPANY_NAME: 'Empresa Teste Ltda', MCP_TOKEN: 'mcp-token-de-teste-0123456789abcdef', CONTACT_EMAIL: 'dev@exemplo.com', NO_PROXY: 'localhost,127.0.0.1', HUBPAY_API_BASE: `http://localhost:${MOCK}/hubpay/api/v1`, BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_lojateste_segredo123', MEDIA_SKIP_HEAD: '1',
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
const step = (s) => console.log(`\n▶ ${s}`);
const ok = (s) => console.log(`  ✓ ${s}`);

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
  assert.equal(up.valid, 3); assert.equal(up.push.sent, 3);
  const prods = (await http('GET', `/api/catalogs/${catalog_id}/products`)).items;
  assert.equal(prods.find((p) => p.sku_id === 'K1').data.price, 199.9);
  assert.equal(prods.find((p) => p.sku_id === 'K1').data.sale_price, 149.9);
  assert.ok(prods.every((p) => p.sent_at));
  let m0 = await mock();
  assert.equal(m0.products.find((x) => x.sku_id === 'K1').price_info.price, 199.9);
  assert.equal(m0.products.find((x) => x.sku_id === 'K1').landing_page.landing_page_url, 'https://loja.exemplo.com/k1');
  const { product_set_id } = await http('POST', `/api/catalogs/${catalog_id}/sets`, { name: 'Kits 1 e 2', sku_ids: ['K1', 'K2'] });
  const badUp = await http('POST', `/api/catalogs/${catalog_id}/products`, { csv: 'sku_id;title\nX;sem preço', send: true });
  assert.equal(badUp.valid, 0); assert.equal(badUp.invalid, 1); assert.ok(!badUp.push);
  assert.ok(badUp.errors[0].errors.some((e) => e.includes('price')));
  assert.equal((await http('POST', `/api/catalogs/${catalog_id}/products/delete`, { invalid: true })).deleted, 1);
  ok(`catálogo ${catalog_id}: 3 produtos (CSV com ; e vírgula decimal) enviados pela API, conjunto ${product_set_id}; produto incompleto fica inválido e não vai`);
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
  assert.equal(pushed.sent, 3); assert.equal(pushed.skipped_invalid, 1);
  const linked = await http('GET', `/api/catalogs/${pushed.catalog_id}`);
  assert.equal(linked.source, 'tiktok'); assert.equal(linked.bc_id, bc); assert.equal(linked.feed_url, rot.feed_url);
  m0 = await mock();
  assert.equal(m0.products.filter((x) => x.catalog_id === pushed.catalog_id).length, 3);
  assert.equal((await http('POST', `/api/catalogs/${pushed.catalog_id}/push`, {})).sent, 0, 'só os não enviados');
  await http('PUT', `/api/catalogs/${pushed.catalog_id}/products/X9`, { price: 79.9 });
  assert.equal((await http('POST', `/api/catalogs/${pushed.catalog_id}/push`, {})).sent, 1, 'editado volta a ser enviado');
  const vurl = 'https://lojateste.public.blob.vercel-storage.com/console/ws-1/produtos/x9-AbC.mp4';
  await http('PUT', `/api/catalogs/${pushed.catalog_id}/products/X9`, { video_link: vurl });
  assert.equal((await http('POST', `/api/catalogs/${pushed.catalog_id}/push`, {})).sent, 1);
  assert.equal((await mock()).products.find((x) => x.catalog_id === pushed.catalog_id && x.sku_id === 'X9').video_url, vurl, 'vídeo do produto vai ao TikTok');
  await http('POST', `/api/catalogs/${pushed.catalog_id}/feed`, {});
  ok(`catálogo local ligado ao BC (${pushed.catalog_id}): 3 válidos enviados, inválido fica de fora, feed mantido, reenvio só do que mudou`);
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
  const b1 = await http('POST', '/api/batches', req);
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
  assert.equal(ad0.ad_configuration.creative_auto_add_toggle, false);
  const g0 = m.adgroups.find((g) => /_L1_/.test(g.adgroup_name));
  assert.deepEqual(g0.targeting_spec.age_groups, ['AGE_25_34', 'AGE_35_44']);
  assert.equal(g0.targeting_optimization_mode, 'MANUAL'); assert.equal(g0.budget_mode, 'BUDGET_MODE_DYNAMIC_DAILY_BUDGET'); assert.equal(Number(g0.budget), 50);
  assert.ok(campOfBatch.every((c) => c.smart && c.budget_optimize_on === false), 'campanha manual deveria sair pelo Smart+ sem CBO');
  assert.equal((m.perPath['campaign/create/'] || 0) + (m.perPath['adgroup/create/'] || 0) + (m.perPath['ad/create/'] || 0), 0, 'nada pelas rotas antigas');
  ok(`50/50 criadas em ${secs}s, todas pausadas, sem duplicar mesmo com resposta perdida e ${Math.round(Number(env.MOCK_FLAKY) * 100)}% de erro 40100; 15 envios de vídeo; UTMs no link`);
  ok(`chamadas ao simulador: ${m.calls} (${Object.entries(m.perPath).filter(([k]) => /create|upload/.test(k)).map(([k, v]) => `${k} ${v}`).join(', ')})`);

  step('Catálogo manual e Smart+');
  const b2 = await http('POST', '/api/batches', { template_id: tCat.id, advertiser_ids: active.slice(0, 2), video_ids: [videos[0].id], campaigns_per_account: 2, distribution: 'rotate', name: 'Catálogo' });
  const b3 = await http('POST', '/api/batches', { template_id: tSmart.id, advertiser_ids: active.slice(0, 1), video_ids: [videos[1].id], campaigns_per_account: 2, distribution: 'rotate', name: 'Smart' });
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
  ok('rodízio na ordem marcada; modelos com contagem de uso; lotes com nº de contas; erro com causa (error_kind)');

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
  // Gestão na tabela: orçamento e ligar/pausar pelo painel
  {
    const groups = (await http('GET', '/api/overview?level=adgroup')).rows;
    const g = groups.find((r) => r.advertiser_id && r.budget_on === 'adgroup' && Number(r.budget) >= 20);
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
  // Por BC e por conta, e filtro: a soma das partes bate com o total; filtrado não conta venda sem atribuição
  {
    const near = (a, b) => Math.abs(Number(a) - Number(b)) < 0.01;
    const byBcRows = (await http('GET', '/api/overview?level=bc')).rows;
    assert.ok(byBcRows.length >= 1 && near(byBcRows.reduce((x, r) => x + Number(r.spend), 0), ov.totals.spend));
    assert.ok(byBcRows.every((r) => r.name && r.accounts >= 1));
    const accRows = (await http('GET', '/api/overview?level=account')).rows.filter((r) => Number(r.spend) > 0);
    assert.ok(accRows.length >= 2, 'gasto em 2+ contas');
    let sumSpend = 0, sumSales = 0;
    for (const r of accRows) {
      const f = await http('GET', `/api/overview?level=campaign&acc=${r.id}`);
      assert.ok(near(f.totals.spend, r.spend), `filtro da conta ${r.id}`);
      assert.equal(f.totals.unattributed, 0);
      assert.ok(f.rows.every((x) => x.account === r.name || !x.account));
      sumSpend += Number(f.totals.spend); sumSales += f.totals.sales;
    }
    assert.ok(near(sumSpend, ov.totals.spend));
    assert.equal(sumSales, 1, 'só a venda atribuída entra no filtro');
    const bcId = (await q("SELECT bc_id FROM accounts WHERE bc_id IS NOT NULL LIMIT 1")).rows[0]?.bc_id;
    if (bcId) assert.ok((await http('GET', `/api/overview?bc=${bcId}`)).totals.spend > 0);
    const none = await http('GET', '/api/overview?acc=conta-que-nao-existe');
    assert.equal(Number(none.totals.spend), 0); assert.equal(none.totals.sales, 0);
  }
  ok('painel por BC e por conta; filtro de BC/conta soma igual ao total e deixa de fora a venda sem atribuição');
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
  await assert.rejects(http('POST', '/api/batches', manReq), /sem conexão/);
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
    assert.equal(st.emails.on, true); assert.deepEqual(Object.values(st.emails.prefs), [true, true, true, true]);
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
