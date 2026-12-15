// LP pública em dmhub.digital (direção H). Sem script embutido: CSP script-src 'self'.
import { config } from './config.js';
import { esc } from './util.js';

const brl = (n) => Number(n).toLocaleString('pt-BR');
const chk = '<span class="chk" aria-hidden="true">✓</span>';
const checks = (items) => `<ul class="checks">${items.map((i) => `<li>${chk}<span>${i}</span></li>`).join('')}</ul>`;

// ---------- animação da subida em massa (desenhada em 1280 × 520) ----------
function bulkAnim() {
  const tiles = [['gancho_01.mp4', '0:14'], ['gancho_02.mp4', '0:21'], ['unboxing.mp4', '0:32'], ['review_a.mp4', '0:18'], ['review_b.mp4', '0:25'], ['oferta.mp4', '0:12']];
  const centers = [];
  const tl = tiles.map(([n, d], i) => {
    const x = 24 + (i % 3) * 100; const y = 112 + Math.floor(i / 3) * 190;
    centers.push([x + 82, y + 71]);
    return `<div class="bk-tile" style="left:${x}px;top:${y}px;animation-delay:${(i * 0.3).toFixed(1)}s"><span class="d num">${d}</span><span class="pl"></span><span class="n">${n}</span></div>`;
  }).join('');
  const hl = [470, 260]; const hr = [770, 260];
  const bcs = [['BC Loja principal', 1], ['BC Agência', 5], ['BC Escala', 9]];
  const bcPts = [];
  const bcHtml = bcs.map(([name, first], j) => {
    const y = 8 + j * 172; bcPts.push([890, y + 20]);
    const accs = [0, 1, 2, 3].map((k) => {
      const d = ((j * 4 + k) * 0.12).toFixed(2);
      return `<div class="bk-acc"><div class="t"><span>Conta ${String(first + k).padStart(2, '0')}</span><small>6 campanhas</small><span class="ok" style="animation-delay:${d}s">✓</span></div><div class="bar"><i style="animation-delay:${d}s"></i></div></div>`;
    }).join('');
    return `<div class="bk-bc" style="top:${y}px"><header><b>${name}</b><span>conectada</span></header><div class="bk-accs">${accs}</div></div>`;
  }).join('');
  const curve = ([x1, y1], [x2, y2]) => { const m = (x1 + x2) / 2; return `M${x1},${y1} C${m},${y1} ${m},${y2} ${x2},${y2}`; };
  const pin = centers.map((c) => curve(c, hl));
  const pout = bcPts.map((p) => curve(hr, p));
  const svg = `<svg width="1280" height="520" aria-hidden="true"><g fill="none" style="stroke:var(--line)" stroke-width="1.5">${pin.map((d) => `<path d="${d}"/>`).join('')}</g><g fill="none" style="stroke:var(--info)" stroke-width="1.5" opacity=".7">${pout.map((d) => `<path class="bk-line" d="${d}"/>`).join('')}</g></svg>`;
  const parts = pin.map((d, i) => `<span class="bk-p1" style="offset-path:path('${d}');animation-delay:${(i * 0.3).toFixed(1)}s"></span>`).join('')
    + pout.flatMap((d, j) => [0, 1, 2].map((r) => `<span class="bk-p2" style="offset-path:path('${d}');animation-delay:${(j * 0.25 + r * 0.45).toFixed(2)}s"></span>`)).join('');
  const hub = `<div class="bk-hub"><div style="display:flex;justify-content:space-between;font-size:13px;color:var(--muted)"><span>Lote</span><span>modelo salvo</span></div>
<b style="font-size:20px">Black · TikTok Shop</b>
<div class="top3"><div><b>6</b>criativos</div><div><b>12</b>contas</div><div><b>3</b>BCs</div></div>
<div style="display:flex;justify-content:space-between;align-items:baseline;margin-top:auto"><span style="font-size:13px;color:var(--muted)">Campanhas criadas</span><span class="num" style="font-size:26px;font-weight:700"><span class="bk-cnt"></span><span style="color:var(--muted);font-size:16px"> / 72</span></span></div></div>`;
  return `<div class="bk-scale" role="img" aria-label="Seis criativos entram num lote e viram 72 campanhas em 12 contas de 3 BCs"><div class="bk">
<div class="bk-col"><header><b>Criativos</b><span>6 vídeos</span></header><div class="bk-tiles">${tl}</div></div>${svg}${hub}${bcHtml}${parts}</div></div>`;
}

// ---------- telas de exemplo ----------
const tblBCs = () => `<div class="card tbl"><div class="cap"><b>Conexões</b><small>sincronizado há 2 min</small></div>
<div class="tr th" style="grid-template-columns:1.6fr .8fr 1fr 1fr"><span>Business Center</span><span>Contas</span><span>Gasto hoje</span><span>Status</span></div>
${[['Loja principal', 4, 'R$ 3.120'], ['Agência', 4, 'R$ 4.870'], ['Escala', 4, 'R$ 1.995'], ['Teste novos', 3, 'R$ 0']].map(([a, b, c]) => `<div class="tr" style="grid-template-columns:1.6fr .8fr 1fr 1fr"><span style="display:flex;gap:10px;align-items:center"><span class="bcico">BC</span>${a}</span><span class="muted">${b} contas</span><span class="num">${c}</span><span><span class="chip ok">Conectada</span></span></div>`).join('')}</div>`;

const tblCamps = () => `<div class="card tbl"><div class="cap"><b>Campanhas · hoje</b><span class="live">ao vivo · 3 BCs · 12 contas</span></div>
<div class="tr th" style="grid-template-columns:1.8fr 1.2fr 1fr .8fr .8fr"><span>Campanha</span><span>BC · conta</span><span>Gasto</span><span>Vendas</span><span>ROI</span></div>
${[['Fone ANC · Black', 'Agência · 07', 'R$ 412', 19, '2,9', 1], ['Kit skincare', 'Loja · 02', 'R$ 688', 24, '2,3', 1], ['Tênis casual', 'Escala · 11', 'R$ 156', 8, '3,4', 1], ['Garrafa térmica', 'Agência · 05', 'R$ 301', 11, '2,1', 1], ['Relógio smart', 'Loja · 03', 'R$ 94', 1, '0,4', 0]].map(([a, b, c, d, e, ok], i) => `<div class="tr${i === 0 ? ' hl' : ''}" style="grid-template-columns:1.8fr 1.2fr 1fr .8fr .8fr"><span>${a}</span><span class="muted">${b}</span><span class="num">${c}</span><span class="num">${d}</span><span class="num ${ok ? 'pos' : 'neg'}">${e}</span></div>`).join('')}</div>`;

const tblCat = () => `<div class="card tbl"><div class="cap"><b>Catálogo · Loja TT</b><small>2.140 produtos · feed atualizado</small></div>
${[['Tênis casual', 'R$ 189,90', 'foto + vídeo', 'ok', 'Aprovado'], ['Sérum facial', 'R$ 97,00', 'foto + vídeo', 'ok', 'Aprovado'], ['Fone ANC', 'R$ 249,00', 'foto + vídeo', 'inf', 'Em análise'], ['Garrafa térmica', 'R$ 79,90', 'foto', 'ok', 'Aprovado']].map(([a, b, c, k, s]) => `<div class="tr" style="grid-template-columns:44px 1.6fr 1fr 1fr;gap:12px"><span class="thumb"></span><span>${a}<br><small class="muted">${b}</small></span><span class="muted hide-sm" style="font-size:13px">${c}</span><span><span class="chip ${k}">${s}</span></span></div>`).join('')}</div>`;

const tblRule = () => `<div class="card tbl"><div class="cap" style="flex-direction:column;align-items:flex-start;gap:6px"><b>Regra · ROI abaixo de 0,8 em 2 h</b><small>Se gastou mais de R$ 50 e o ROI está abaixo de 0,8, pausa. Religa às 08:00.</small></div>
${[['02:10', 'var(--loss)', 'Pausou Relógio smart · ROI 0,4', 'Loja · 03'], ['02:10', 'var(--loss)', 'Pausou 4 conjuntos sem venda', 'Agência'], ['08:00', 'var(--profit)', 'Religou 11 campanhas', '3 BCs'], ['09:30', 'var(--info)', 'Resumo do dia enviado no Telegram', 'todas']].map(([t, c, x, y]) => `<div class="tr" style="grid-template-columns:44px 10px 1fr auto;gap:12px"><span class="muted num">${t}</span><span class="rdot" style="background:${c}"></span><span>${x}</span><small class="muted hide-sm">${y}</small></div>`).join('')}</div>`;

const dash = () => `<div class="dash"><aside><b style="display:flex;align-items:center;gap:8px"><img src="/app/mark-sm.svg" alt="" width="22" height="22">kardume</b><span class="on">Painel</span><span>Campanhas</span><span>Subir em massa</span><span>Catálogos</span><span>Criativos</span><span>Regras</span><span>Conexões</span></aside>
<div class="main"><div style="display:flex;justify-content:space-between;align-items:center"><h3 style="font-size:30px">Hoje</h3><span class="btn sm primary">Novo lote</span></div>
<div class="kpis">${[['Gasto', 'R$ 9.985', ''], ['Vendas', 'R$ 18.420', ''], ['ROI', '▲ 1,84', 'pos'], ['Pedidos', '94', '']].map(([a, b, c]) => `<div class="card kpi"><small>${a}</small><b class="num ${c}">${b}</b></div>`).join('')}</div>
<div class="two">${tblCamps()}<div class="card feed"><b>Ao vivo</b>${[['var(--profit)', 'Venda de R$ 197', 'agora · Fone ANC'], ['var(--loss)', 'Regra pausou Relógio smart', 'há 15 min'], ['var(--act)', 'Lote “Black” publicado', 'há 1 h · 72 campanhas'], ['var(--info)', '12 produtos aprovados', 'há 2 h · catálogo']].map(([c, a, b]) => `<div><span class="rdot" style="background:${c};margin-top:6px"></span><span>${a}<small>${b}</small></span></div>`).join('')}</div></div></div></div>`;

const feat = (k, title, text, items, vis, flip) => `<div class="feat${flip ? ' flip' : ''} reveal"><div class="txt"><span class="kicker">${k}</span><h3>${title}</h3><p>${text}</p>${checks(items)}</div><div class="vis">${vis}</div></div>`;
const mini = (t, x, vis = '') => `<div class="card mini reveal">${vis}<b>${t}</b><span>${x}</span></div>`;

function plansHtml(plans) {
  return plans.map((p) => {
    const items = [`${brl(p.accounts)} contas de anúncio`, `${brl(p.catalogs)} catálogos · ${brl(p.products)} produtos`];
    items.push(p.id === 'start' ? 'Gestão e subida em massa' : p.id === 'pro' ? 'Regras automáticas e alertas' : 'Tudo do Pro');
    if (p.id === 'pro') items.push('Claude conectado');
    items.push(`${brl(p.storage_gb)} GB de mídia`);
    return `<div class="plan${p.highlight ? ' rec' : ''}"><div class="h"><b>${esc(p.name)}</b>${p.highlight ? '<span class="badge">Recomendado</span>' : ''}</div>
<span class="muted" style="font-size:15px">${esc(p.pitch || '')}</span>
<div class="price"><span style="font-size:18px">R$</span><b class="num">${brl(p.price)}</b><span>/mês</span></div>${checks(items)}
<a class="btn${p.highlight ? ' primary' : ''}" href="/app#criar">Testar 7 dias grátis</a></div>`;
  }).join('');
}

const FAQ = [
  ['Isso aumenta o meu ROI?', 'Você passa a ver a venda real de cada anúncio e corta o prejuízo na hora. Com a verba indo para o que vende, o ROI tende a subir. O quanto sobe depende da sua oferta e dos seus criativos.'],
  ['Posso conectar várias BCs?', 'Sim. Você conecta suas Business Centers pelo login do TikTok e escolhe quais contas de anúncio usar. O número de contas depende do plano.'],
  ['Preciso saber programar?', 'Não. Tudo é feito pelas telas. Webhooks e o Claude são opcionais, para quem quer integrar.'],
  ['Posso subir a mesma campanha em várias contas?', 'Sim. Você monta o modelo uma vez e publica em várias contas. Tudo nasce pausado para você revisar antes de ligar.'],
  ['Meus vídeos ficam públicos?', 'Só o link que vai para o catálogo, que o TikTok precisa ler. A sua biblioteca é da sua conta e só você vê pelo painel.'],
  ['De onde vem a venda que aparece no anúncio?', 'Do seu gateway, pelo webhook. A venda aprovada é ligada ao anúncio pela UTM do link.'],
  ['Como eu pago?', 'Por Pix, pela HubPay, mês a mês ou no ano com 2 meses de desconto. Sem fidelidade.'],
];

export function landingPage(plans) {
  const co = config.company;
  const cnpj = co.cnpj && !co.cnpj.startsWith('[') ? co.cnpj : '';
  const pairs = [
    ['Verba queimando em anúncio sem venda até alguém perceber', 'Prejuízo cortado na hora e a verba indo só para o que vende'],
    ['Não saber qual anúncio realmente dá lucro', 'O ROI real de cada anúncio, com a venda do seu gateway'],
    ['Achar um vencedor e levar dias para replicar', 'O que funciona rodando em todas as contas no mesmo dia'],
    ['Escala presa em poucas contas porque não dá tempo', 'Dezenas de contas vendendo sem aumentar a equipe'],
    ['Uma conta cai e a operação para junto', 'Operação espalhada em várias BCs, sem depender de uma conta só'],
  ];
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Kardume · Escale no TikTok Ads com mais ROI</title>
<meta name="description" content="Conecte todas as suas BCs e contas de anúncio, suba criativos em massa e veja a venda real de cada anúncio. 7 dias grátis.">
<meta name="theme-color" content="#000000"><link rel="icon" href="/app/favicon.svg">
<link rel="preload" href="/app/bricolage.woff2" as="font" type="font/woff2" crossorigin><link rel="preload" href="/app/dmsans.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/app/lp.css"><script src="/app/lp.js" defer></script><script src="/app/globe.js" defer></script></head><body>
<header class="top"><div class="wrap"><a class="logo" href="/" aria-label="Kardume"><img src="/app/mark-sm.svg" alt="" width="30" height="30">kardume</a>
<nav aria-label="Seções"><a href="#funcoes">Funções</a><a href="#escala">Como funciona</a><a href="#planos">Planos</a><a href="#duvidas">Dúvidas</a></nav>
<div class="acts"><a class="enter" href="/app">Entrar</a><a class="btn sm primary" href="/app#criar">Testar 7 dias</a></div></div></header>
<main>
<section class="hero"><div class="wrap"><div class="hero-box">
<div class="hero-txt"><span class="tag">Para quem escala no TikTok Ads</span>
<h1>Escale em dezenas de contas com mais <span>ROI</span></h1>
<p class="lead">Coloque a verba só no que vende, corte o prejuízo na hora e multiplique o que funciona em todas as suas BCs e contas de anúncio.</p>
<div class="ctas"><a class="btn primary" href="/app#criar">Testar 7 dias grátis</a><a class="btn" href="#planos">Ver os planos</a></div>
<small class="muted">Sem cartão. Cancele quando quiser.</small></div>
<div class="hero-vis" aria-hidden="true"><img class="globe-fb" src="/app/globe.svg" alt="" width="520" height="520"><canvas class="globe" data-globe width="620" height="620"></canvas>
<div class="float f1"><span class="rs">R$</span><span>Venda aprovada · <b>R$ 197</b><small>São Paulo · agora</small></span></div>
<div class="float f2"><span><b>Lote publicado</b><small>72 campanhas · 12 contas · 3 BCs</small></span></div>
<div class="float f3"><span class="dot"></span><span>Regra pausou Fone ANC<small>ROI 0,47 · há 2 min</small></span></div></div>
</div></div></section>

<section id="problema"><div class="wrap"><div class="sec-head"><span class="kicker">O problema</span><h2>O que trava a sua escala não é o criativo</h2>
<p class="lead">É verba indo para anúncio que não vende, o vencedor demorando para chegar nas outras contas e a operação inteira dependendo de poucas contas.</p></div>
<div class="card vs"><div class="row hd"><div>Hoje</div><div>Com o Kardume</div></div>
${pairs.map(([a, b]) => `<div class="row"><div><span class="chk x" aria-hidden="true">✕</span><s>${a}</s></div><div>${chk}<span>${b}</span></div></div>`).join('')}</div></div></section>

<section id="escala"><div class="wrap"><div class="sec-head center"><span class="kicker">Escala</span><h2 style="max-width:1000px">Achou o criativo que vende? Coloque ele em todas as contas no mesmo dia</h2>
<p class="lead">Seus melhores criativos rodando em dezenas de contas e em várias BCs ao mesmo tempo. Mais contas vendendo o que funciona, mais faturamento no fim do dia.</p></div>
${bulkAnim()}
<div class="steps">${[['1', 'Escolha o que vende', 'Os criativos que estão dando resultado, todos de uma vez.'], ['2', 'Marque onde escalar', 'Todas as BCs e contas em que você quer vender mais.'], ['3', 'Pronto para vender', 'As campanhas sobem em todas as contas, pausadas para você revisar, enquanto você cuida do próximo teste.']].map(([n, t, x]) => `<div><span class="n">${n}</span><div><b>${t}</b><span>${x}</span></div></div>`).join('')}</div></div></section>

<section id="funcoes"><div class="wrap"><div class="sec-head center"><span class="kicker">O principal</span><h2>Mais resultado com a mesma verba</h2></div>
<div class="feats">
${feat('Escala', 'Escale em várias BCs sem perder o controle', 'Quanto mais contas rodando o que vende, mais faturamento. Todas aparecem juntas, então crescer não vira bagunça.', ['Dezenas de contas vendendo ao mesmo tempo', 'Operação espalhada, menos risco de parar', 'Gasto de cada conta à vista'], tblBCs())}
${feat('ROI', 'Saiba qual anúncio dá lucro e coloque mais verba nele', 'A venda real do seu gateway aparece em cada anúncio, de todas as contas. Você para de adivinhar e investe no que dá retorno.', ['ROI real de cada campanha e anúncio', 'Vencedores e perdedores à vista', 'Decisão em segundos, não no fim do dia'], tblCamps(), true)}
${feat('Vendas', 'Mais produtos vendendo, com vídeo em cada um', 'Coloque o catálogo inteiro para rodar, com foto e vídeo em cada produto, e saiba na hora quais já estão aprovados para vender.', ['Vídeo em cada produto', 'Catálogo sempre atualizado', 'Aprovação de cada item à vista'], tblCat())}
${feat('Proteção', 'Pare de perder dinheiro enquanto dorme', 'A regra corta o que dá prejuízo e religa de manhã. Sua verba vai para o que vende, 24 horas por dia.', ['Prejuízo cortado sozinho', 'Verba concentrada nos vencedores', 'Aviso no celular quando algo acontece'], tblRule(), true)}
</div></div></section>

<section id="extras"><div class="wrap"><div class="sec-head"><span class="kicker">Feito para escalar</span><h2>Menos trabalho por conta, mais contas vendendo</h2></div>
<div class="grid3">
${mini('Replique o que deu certo', 'A estrutura vencedora vira modelo e vai para qualquer conta em um clique.', '<div class="pills"><span>Black · catálogo</span><span>Conta nova</span><span>Teste de gancho</span></div>')}
${mini('Criativos sempre prontos', 'Seus vídeos guardados com a gente, prontos para subir em qualquer conta.', '<div class="vis"><div class="ln" style="flex-direction:column;align-items:stretch;gap:6px"><span style="display:flex;justify-content:space-between"><span>Mídia</span><span class="muted">12,4 de 30 GB</span></span><span style="height:4px;border-radius:99px;background:var(--line)"><span style="display:block;width:41%;height:100%;border-radius:99px;background:var(--info)"></span></span></div></div>')}
${mini('Acompanhe de qualquer lugar', 'Cada venda e cada regra que disparou chegam no seu celular pelo Telegram.', '<div class="vis"><div class="ln"><span class="rdot" style="background:var(--profit)"></span>Venda aprovada · R$ 197</div><div class="ln"><span class="rdot" style="background:var(--loss)"></span>Regra pausou Relógio smart</div></div>')}
${mini('Toda venda no anúncio certo', 'As vendas da HubPay e de outras plataformas entram sozinhas pelo webhook.', '<div class="mono">POST /webhook/vendas → <span style="color:var(--profit)">200</span></div>')}
${mini('Seu resultado num olhar', 'Faturamento, gasto e ROI de hoje, de todas as contas juntas.')}
${mini('Pergunte e decida rápido', 'Pergunte ao Claude como está a operação e o que vale pausar ou escalar.')}
</div></div></section>

<section id="painel"><div class="wrap"><div class="sec-head"><span class="kicker">Por dentro</span><h2>O resultado de todas as contas numa tela só</h2></div>${dash()}</div></section>

<section id="planos"><div class="wrap"><div class="sec-head center"><span class="kicker">Planos</span><h2>Um plano para cada fase da sua escala</h2>
<p class="lead">Cada plano tem tudo do anterior. Comece com 7 dias grátis e pague por Pix, mês a mês ou no ano com 2 meses de desconto.</p></div>
<div class="plans">${plansHtml(plans)}</div></div></section>

<section id="duvidas"><div class="wrap faq"><div class="sec-head" style="margin:0"><span class="kicker">Dúvidas</span><h2>Antes de entrar</h2><p class="muted">Respostas rápidas sobre BCs, contas, criativos e pagamento.</p></div>
<div class="list">${FAQ.map(([q, a], i) => `<details${i === 0 ? ' open' : ''}><summary>${q}</summary><p>${a}</p></details>`).join('')}</div></div></section>

<section><div class="wrap"><div class="final"><div style="display:flex;flex-direction:column;gap:14px"><h2>Mais ROI, mais contas, mais venda</h2><p class="lead">7 dias grátis no plano Pro. Sem cartão.</p></div>
<div class="ctas"><a class="btn primary" href="/app#criar">Testar 7 dias grátis</a><a class="btn" href="/app">Entrar</a></div></div></div></section>
</main>
<footer class="site"><div class="wrap"><span><b class="logo" style="font-size:18px;color:var(--text)"><img src="/app/mark-sm.svg" alt="" width="22" height="22">kardume</b> · ${esc(co.name)}${cnpj ? ` · CNPJ ${esc(cnpj)}` : ''}</span>
<nav aria-label="Rodapé"><a href="/empresa">Empresa</a><a href="/privacy">Privacidade</a><a href="/terms">Termos</a><a href="/home">Sobre o app (EN)</a></nav></div></footer>
</body></html>`;
}
