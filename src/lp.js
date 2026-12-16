// LP pública em dmhub.digital (direção 21 · grafite + limão). Sem script embutido: CSP script-src 'self'.
// Os números do painel e da subida em massa são só exemplo de tela.
import { config } from './config.js';
import { esc } from './util.js';

const brl = (n) => Number(n).toLocaleString('pt-BR');

// ---------- ícones (traço 16 × 16) ----------
const svg = (d, { s = 16, sw = 1.5, c = 'currentColor', cls = '' } = {}) => `<svg${cls ? ` class="${cls}"` : ''} width="${s}" height="${s}" viewBox="0 0 16 16" fill="none" stroke="${c}" stroke-width="${sw}" aria-hidden="true"><path d="${d}"/></svg>`;
const I = {
  check: 'M3 8.5l3 3 7-7',
  arrow: 'M3 8h10M9 4l4 4-4 4',
  up: 'M8 11V2.5M4.5 6L8 2.5 11.5 6M2.5 11v2.5h11V11',
  grid: 'M2.5 2.5h4.5v6h-4.5zM9 2.5h4.5v3.5H9zM9 8h4.5v5.5H9zM2.5 10.5h4.5v3H2.5z',
  users: 'M5.5 7a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM1.5 13.5c0-2.2 1.8-4 4-4s4 1.8 4 4M11 3a2 2 0 010 4M12 9.5c1.5.4 2.5 2 2.5 4',
  box: 'M2.5 3h11v3h-11zM3.5 6v7.5h9V6M6.5 8.5h3',
  sliders: 'M2.5 4h7M12 4h1.5M2.5 8h2M7 8h6.5M2.5 12h6M11 12h2.5M10.5 2.5v3M5.5 6.5v3M9.5 10.5v3',
  search: 'M7 11.5a4.5 4.5 0 100-9 4.5 4.5 0 000 9zM10.5 10.5L14 14',
  pen: 'M11 2.5l2.5 2.5L6 12.5 3 13l.5-3z',
};
const ok = (t) => `<li>${svg(I.check, { s: 14, sw: 2, cls: 'ok' })}<span>${t}</span></li>`;
const checks = (items) => `<ul class="checks">${items.map(ok).join('')}</ul>`;
const thumb = (g) => `<i class="th g${g}"></i>`;

// ---------- hero: 24 vídeos → 12 contas (desenhado em W × 300, caminhos fixos para o offset-path) ----------
const ROWS_Y = [12, 36, 58, 82, 104, 128, 150, 174, 196, 220, 242, 266];
const SW = [0, 0, 0, 1, 1, 2, 2, 2, 3, 3, 4, 4]; // cor do BC de cada conta
const SMALL_TH = [0, 1, 2, 3, 1, 0, 3, 2, 4, 1, 0, 3];
function fanStage({ W, tw, th, gap, left, hub, rowL, rowW, c1, c2, cls }) {
  const gridH = 3 * th + 2 * gap; const top = 142 - gridH / 2 - 2;
  const end = rowL - 8;
  const paths = ROWS_Y.map((y) => `M${hub} 142 C ${hub + c1} 142, ${hub + c2} ${y + 10}, ${end} ${y + 10}`);
  return `<div class="fan ${cls}" style="width:${W}px">
<div class="fan-th" style="left:${left}px;top:${top}px;grid-template-columns:repeat(4,${tw}px);gap:${gap}px">${SMALL_TH.map((g) => `<i class="th g${g}" style="height:${th}px"></i>`).join('')}</div>
<div class="fan-cap mono" style="left:${left}px;top:${top + gridH + 10}px">24 vídeos · 9:16</div>
<svg width="${W}" height="300" viewBox="0 0 ${W} 300">${paths.map((d) => `<path class="flow" d="${d}"/>`).join('')}<circle cx="${hub}" cy="142" r="4" fill="#EDEDEF"/><circle cx="${hub}" cy="142" r="9" fill="none" stroke="#333" stroke-width="1"/></svg>
${paths.map((d, i) => `<i class="dot" style="offset-path:path('${d}');animation-delay:${(i * 0.12).toFixed(2)}s"></i>`).join('')}
${ROWS_Y.map((y, i) => `<div class="fan-row" style="left:${rowL}px;top:${y}px;width:${rowW}px"><span><i class="sw s${SW[i]}"></i>Conta ${String(i + 1).padStart(2, '0')}</span><span class="chk" style="animation-delay:${(i * 0.12).toFixed(2)}s">${svg(I.check, { s: 10, sw: 2.6, c: '#050505' })}</span></div>`).join('')}
</div>`;
}
const fanCard = () => `<div class="fan-card in" style="animation-delay:220ms">
<div class="fan-head"><div><b>Subir em massa</b><span>24 vídeos para 12 contas, de uma vez</span></div><span class="pill mono"><i class="pulse"></i>288 anúncios</span></div>
<div class="fan-box" aria-hidden="true">
${fanStage({ W: 540, tw: 26, th: 44, gap: 5, left: 18, hub: 151, rowL: 338, rowW: 184, c1: 80, c2: 99, cls: 'fan-lg' })}
${fanStage({ W: 340, tw: 20, th: 34, gap: 4, left: 10, hub: 112, rowL: 214, rowW: 116, c1: 44, c2: 56, cls: 'fan-sm' })}
</div></div>`;

// ---------- painel de exemplo (inclinado) ----------
const BCS = [['BC Alfa', 3], ['BC Beta', 2], ['BC Gama', 3], ['BC Delta', 2], ['BC Épsilon', 2]];
const DAYS = [['09/12', 60], ['10/12', 68], ['11/12', 64], ['12/12', 80], ['13/12', 77], ['14/12', 90], ['15/12', 84]];
const CAMPS = [
  ['Gancho dor nas costas · V3', 'BC Alfa · Conta 01', 'R$ 120/dia', 'R$ 842,10', 'R$ 2.398,00', '2,85', 'Escalando'],
  ['Depoimento caseiro · V1', 'BC Alfa · Conta 02', 'R$ 80/dia', 'R$ 611,40', 'R$ 1.540,20', '2,52', 'Ativa'],
  ['Antes e depois 9:16 · V2', 'BC Beta · Conta 04', 'R$ 150/dia', 'R$ 1.104,80', 'R$ 2.870,50', '2,60', 'Ativa'],
  ['Unboxing rápido · V4', 'BC Gama · Conta 07', 'R$ 60/dia', 'R$ 488,00', 'R$ 312,90', '0,64', 'Ativa', true],
  ['Oferta relâmpago · V2', 'BC Gama · Conta 06', 'R$ 200/dia', 'R$ 1.322,00', 'R$ 4.215,40', '3,19', 'Escalando'],
  ['Prova social · V5', 'BC Delta · Conta 09', 'R$ 90/dia', 'R$ 444,00', 'R$ 1.340,10', '3,02', 'Ativa'],
];
const status = (st, off) => (off ? '<span class="st bad">Pausada pela regra</span>' : `<span class="st${st === 'Escalando' ? ' up' : ''}">${st}</span>`);
const nav = (icon, label, n, on) => `<span class="nv${on ? ' on' : ''}">${svg(I[icon])}<span>${label}</span><small class="mono">${n || ''}</small></span>`;

const panel = () => `<div class="stage" id="painel" data-wait><div class="tilt">
<i class="sweep" aria-hidden="true"></i>
<div class="p-bar"><div class="crumbs"><span class="lights"><i></i><i></i><i></i></span><span>Kardume</span><span>/</span><b>Painel</b></div>
<div class="p-tools"><span class="search">${svg(I.search, { s: 14, c: '#A1A1AA' })}Buscar campanha<kbd class="mono">⌘K</kbd></span><span class="avatar">LM</span></div></div>
<div class="p-body">
<aside class="p-side" aria-hidden="true"><div class="ws"><span class="ws-ico">OP</span><span><b>Operação BR</b><small>5 BCs · 12 contas</small></span></div>
<div class="grp">Plataforma</div>${nav('grid', 'Painel', '', true)}${nav('up', 'Subir em massa')}${nav('users', 'Contas', 14)}${nav('box', 'Catálogos', 3)}${nav('sliders', 'Regras', 2)}
<div class="grp">Business Centers</div>${BCS.map(([n, c], i) => `<span class="bc"><i class="sw s${i} r"></i><span>${n}</span><small class="mono">${c}</small></span>`).join('')}</aside>
<div class="p-main">
<div class="p-head"><div><b>Painel</b><small>Hoje · todas as contas</small></div>
<div class="p-acts"><span class="seg"><span class="on">Hoje</span><span>7 dias</span><span>30 dias</span></span><span class="btn sm lime">${svg(I.up, { s: 14, sw: 1.8 })}Subir em massa</span></div></div>
<div class="p-top">
<div class="kpis">
<div class="kpi"><small>Gasto hoje</small><b>R$ <span class="cu" style="--t:4"></span>.<span class="cu p3" style="--t:812"></span>,30</b><em>orçamento total R$ 6.400</em></div>
<div class="kpi"><small>Vendas</small><b>R$ <span class="cu" style="--t:12"></span>.<span class="cu p3" style="--t:677"></span>,10</b><em class="lime-t">147 pedidos atribuídos</em></div>
<div class="kpi"><small>ROI</small><b><span class="cu" style="--t:2"></span>,<span class="cu p2" style="--t:63"></span></b><span class="track"><i class="prog once" style="width:66%"></i></span></div>
<div class="kpi"><small>Contas ativas</small><b><span class="cu" style="--t:12"></span><span class="dim"> / 14</span></b><span class="accdots">${Array.from({ length: 14 }, (_, i) => `<i${i >= 12 ? ' class="off"' : ''}></i>`).join('')}</span></div>
</div>
<div class="chart"><div class="ch-head"><div><b>Gasto × vendas</b><small>Últimos 7 dias</small></div><div class="legend"><span><i class="lg-bar"></i>Gasto</span><span><i class="lg-line"></i>Vendas</span></div></div>
<div class="ch-bars">${DAYS.map(([, h], i) => `<i class="bar" style="height:${h}px;animation-delay:${700 + i * 50}ms"></i>`).join('')}</div>
<svg class="ch-line" viewBox="0 0 440 118" preserveAspectRatio="none" aria-hidden="true"><path d="M31 70 L94 61 L157 76 L220 30 L283 44 L346 12 L409 26 L409 118 L31 118Z" fill="rgba(200,255,77,.08)"/><path class="line" d="M31 70 L94 61 L157 76 L220 30 L283 44 L346 12 L409 26" fill="none" stroke="#C8FF4D" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>
<div class="ch-x">${DAYS.map(([d]) => `<span class="mono">${d}</span>`).join('')}</div></div>
</div>
<div class="tbl-box"><div class="tbl" role="table" aria-label="Campanhas de exemplo">
<div class="tr th" role="row"><span role="columnheader"><span class="sr">Ligada</span></span><span role="columnheader">Nome</span><span role="columnheader">Orçamento/dia</span><span role="columnheader">Gasto</span><span role="columnheader">Vendas</span><span role="columnheader">ROI</span><span role="columnheader">Status</span></div>
${CAMPS.map(([n, acc, b, sp, sa, roi, st, off]) => `<div class="tr${off ? ' off' : ''}" role="row" data-st="${st}"><span role="cell"><button type="button" class="tg" aria-pressed="${off ? 'false' : 'true'}" aria-label="${off ? 'Ligar' : 'Pausar'} ${n}"><i></i></button></span>
<span role="cell" class="nm"><b>${n}</b><small>${acc}</small></span><span role="cell"><span class="budget mono">${b}${svg(I.pen, { s: 12, c: '#A1A1AA' })}</span></span>
<span role="cell" class="mono soft">${sp}</span><span role="cell" class="mono strong">${sa}</span><span role="cell" class="mono strong${parseFloat(roi.replace(',', '.')) < 1 ? ' bad-t' : ''}">${roi}</span><span role="cell">${status(st, off)}</span></div>`).join('')}
</div></div>
</div></div></div></div>`;

// ---------- subir em massa: 3 passos ----------
const BIG_TH = [1, 3, 3, 1, 1, 2, 2, 0, 0, 0, 3, 4, 1, 3, 3, 1, 1, 2, 2, 0, 0, 0, 3, 4];
const PROG = [['Conta 01', 24, 1], ['Conta 02', 24, 1], ['Conta 04', 20], ['Conta 06', 15], ['Conta 07', 10], ['Conta 09', 3]];
const bulk = () => `<section class="bulk" id="subir"><div class="wrap">
<div class="bulk-head rv" data-wait><div><span class="kicker">Subir em massa</span><h2>Suba 288 anúncios em 12 contas em um clique.</h2></div>
<p>Escolha os vídeos, marque as contas e revise. O Kardume cria tudo em paralelo, pausado para você conferir, e mostra o andamento de cada conta.</p></div>
<div class="stepper rv" data-wait aria-hidden="true"><span class="stp"><i class="done">${svg(I.check, { s: 12, sw: 2.4, c: '#050505' })}</i>Criativos</span><span class="ln"></span><span class="stp"><i class="done">${svg(I.check, { s: 12, sw: 2.4, c: '#050505' })}</i>Contas</span><span class="ln fade"></span><span class="stp cur"><i class="mono">3</i>Revisar</span></div>
<div class="steps rv" data-wait>
<div class="card step"><div class="sh"><b>1. Criativos</b><small class="mono">24 vídeos · 1,2 GB</small></div>
<div class="bigth" aria-hidden="true">${BIG_TH.map(thumb).join('')}</div>
<div class="drop">${svg(I.up, { s: 14, c: '#D4D4D8' })}Arraste mais vídeos</div></div>
<div class="card step"><div class="sh"><b>2. Contas</b><small class="mono">12 de 14</small></div>
<ul class="acclist">${Array.from({ length: 14 }, (_, i) => { const on = i < 12; return `<li${on ? '' : ' class="lim"'}><span class="cb">${on ? svg(I.check, { s: 10, sw: 2.6, c: '#050505' }) : ''}</span>Conta ${String(i + 1).padStart(2, '0')}${on ? '' : ' · limite'}</li>`; }).join('')}</ul></div>
<div class="card step rev"><div class="sh"><b>3. Revisar</b><span class="pill lime-p"><i class="pulse"></i>Subindo</span></div>
<div class="eq"><span>24</span><em>×</em><span>12</span><em>=</em><span class="bk-cnt cu" style="--t:288"></span><small>anúncios</small></div>
<div class="progs">${PROG.map(([n, d, full], i) => `<div class="pg"><span>${n}</span><span class="track"><i class="prog${full ? ' full' : ''}" style="width:${Math.round((d / 24) * 100)}%;animation-delay:${i * 60}ms"></i></span><span class="mono">${d}/24</span></div>`).join('')}</div>
<div class="rev-acts" aria-hidden="true"><span class="btn ghost">Voltar</span><span class="btn lime grow">Subir 288 anúncios</span></div></div>
</div></div></section>`;

// ---------- regras ----------
const RULE_LOG = [['02:10', 'bad', 'Pausou Unboxing rápido · ROI 0,64', 'Gama · 07'], ['02:10', 'bad', 'Pausou 4 conjuntos sem venda', 'Beta'], ['07:40', 'lime', 'Religou Antes e depois · venda chegou', 'Beta · 04'], ['09:30', 'soft', 'Resumo do dia enviado no Telegram', 'todas']];
const rules = () => `<section id="regras"><div class="wrap split rv" data-wait>
<div class="txt"><span class="kicker">Regras</span><h2>Pare de perder dinheiro enquanto dorme.</h2>
<p class="lead">A regra pausa o conjunto que gastou e não vendeu, e religa sozinha o que ela mesma pausou quando a venda atrasada chega e o ROI volta ao alvo. Sua verba fica no que vende, 24 horas por dia.</p>
${checks(['Prejuízo cortado sem você olhar', 'Você define o gasto mínimo e o ROI alvo', 'Histórico de cada ação e aviso no celular'])}</div>
<div class="card log"><div class="log-h"><b>Regra · ROI abaixo de 0,8</b><small>Se gastou mais de R$ 50 e o ROI está abaixo de 0,8, pausa. Religa quando o ROI volta.</small></div>
${RULE_LOG.map(([t, c, x, y]) => `<div class="log-r"><span class="mono faint">${t}</span><i class="rd ${c}"></i><span>${x}</span><small class="faint">${y}</small></div>`).join('')}</div>
</div></section>`;

// ---------- antes × depois ----------
const PAIRS = [
  ['Verba queimando em anúncio sem venda até alguém perceber', 'Prejuízo cortado na hora e a verba indo só para o que vende'],
  ['Não saber qual anúncio realmente dá lucro', 'O ROI real de cada anúncio, com a venda do seu gateway'],
  ['Achar um vencedor e levar dias para replicar', 'O que funciona rodando em todas as contas no mesmo dia'],
  ['Escala presa em poucas contas porque não dá tempo', 'Dezenas de contas vendendo sem aumentar a equipe'],
  ['Uma conta cai e a operação para junto', 'Operação espalhada em várias BCs, sem depender de uma conta só'],
];
const vs = () => `<section id="problema"><div class="wrap"><div class="sec-head rv" data-wait><span class="kicker">O problema</span><h2>O que trava a sua escala não é o criativo.</h2>
<p class="lead">É verba indo para anúncio que não vende, o vencedor demorando para chegar nas outras contas e a operação inteira dependendo de poucas contas.</p></div>
<div class="card vs rv" data-wait><div class="vs-r hd"><div>Hoje</div><div>Com o Kardume</div></div>
${PAIRS.map(([a, b]) => `<div class="vs-r"><div><span class="x" aria-hidden="true">✕</span><s>${a}</s></div><div>${svg(I.check, { s: 14, sw: 2, cls: 'ok' })}<span>${b}</span></div></div>`).join('')}</div></div></section>`;

// ---------- extras ----------
const EXTRAS = [
  ['Replique o que deu certo', 'A estrutura vencedora vira modelo e vai para qualquer conta em um clique.'],
  ['Criativos sempre prontos', 'Seus vídeos guardados com a gente, prontos para subir em qualquer conta.'],
  ['Acompanhe de qualquer lugar', 'Cada venda e cada regra que disparou chegam no seu celular pelo Telegram.'],
  ['Toda venda no anúncio certo', 'As vendas da HubPay e de outras plataformas entram sozinhas pelo webhook e são ligadas ao anúncio pela UTM.'],
  ['Catálogos com vídeo', 'Planilha no modelo do TikTok, link de feed que se atualiza sozinho e aprovação de cada produto à vista.'],
  ['Pergunte e decida rápido', 'Conecte o Claude e pergunte como está a operação e o que vale pausar ou escalar.'],
];
const extras = () => `<section id="funcoes"><div class="wrap"><div class="sec-head rv" data-wait><span class="kicker">Feito para escalar</span><h2>Menos trabalho por conta, mais contas vendendo.</h2></div>
<div class="grid3 rv" data-wait>${EXTRAS.map(([t, x]) => `<div class="card mini"><b>${t}</b><span>${x}</span></div>`).join('')}</div></div></section>`;

// ---------- planos ----------
function plansHtml(plans) {
  return plans.map((p) => {
    const items = [`${brl(p.accounts)} contas de anúncio`, `${brl(p.catalogs)} catálogos · ${brl(p.products)} produtos`];
    items.push(p.id === 'start' ? 'Gestão e subida em massa' : p.id === 'pro' ? 'Regras automáticas e alertas' : 'Tudo do Pro');
    if (p.id === 'pro') items.push('Claude conectado');
    items.push(`${brl(p.storage_gb)} GB de mídia`);
    return `<div class="plan${p.highlight ? ' rec' : ''}"><div class="h"><b>${esc(p.name)}</b>${p.highlight ? '<span class="pill lime-p">Recomendado</span>' : ''}</div>
<span class="muted">${esc(p.pitch || '')}</span>
<div class="price"><span class="cur">R$</span><b class="num">${brl(p.price)}</b><span>/mês</span></div>${checks(items)}
<a class="btn${p.highlight ? ' lime' : ' ghost'}" href="/app#criar">Testar 7 dias grátis</a></div>`;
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

const arrow = svg(I.arrow, { s: 15, sw: 1.8 });
const logo = (s = 30) => `<img src="/app/mark-sm.svg" alt="" width="${s}" height="${s}">`;

export function landingPage(plans) {
  const co = config.company;
  const cnpj = co.cnpj && !co.cnpj.startsWith('[') ? co.cnpj : '';
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Kardume · Escale o que vende no TikTok Ads</title>
<meta name="description" content="Conecte vários Business Centers, suba 24 vídeos em 12 contas de uma vez e veja a venda real de cada anúncio. Mais ROI, menos tempo operando. 7 dias grátis.">
<meta name="theme-color" content="#050505"><link rel="icon" href="/app/favicon.svg">
<link rel="preload" href="/app/geist.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/app/lp.css"><script src="/app/lp.js" defer></script></head><body>
<header class="top"><div class="wrap"><div class="l"><a class="logo" href="/" aria-label="Kardume">${logo()}<span>Kardume</span></a>
<nav aria-label="Seções"><a href="#painel">Produto</a><a href="#subir">Subir em massa</a><a href="#regras">Regras</a><a href="#planos">Preços</a><a href="#duvidas">Dúvidas</a></nav></div>
<div class="acts"><a class="btn ghost bare" href="/app">Entrar</a><a class="btn lime sm-hide" href="/app#criar">Começar teste grátis</a><a class="btn lime sm-show" href="/app#criar">Testar grátis</a></div></div></header>
<main>
<div class="backdrop" aria-hidden="true"><i class="dots"></i><i class="glow"></i></div>
<section class="hero"><div class="wrap hero-grid">
<div class="hero-txt">
<a class="news in" href="#regras"><span class="pill-new">Novo</span>Regra de pausa automática por ROI${svg(I.arrow, { s: 14, sw: 1.6, c: '#A1A1AA' })}</a>
<h1 class="in" style="animation-delay:50ms">Escale o que vende.<br><span>Pause o que queima dinheiro.</span></h1>
<p class="lead in" style="animation-delay:100ms">Conecte vários Business Centers, suba criativos para todas as contas de uma vez e controle o tráfego inteiro num painel só. Mais ROI, menos tempo operando.</p>
<div class="ctas in" style="animation-delay:150ms"><a class="btn lime lg glow-b" href="/app#criar">Começar teste grátis${arrow}</a><a class="btn ghost lg" href="#subir">Ver como funciona</a></div>
<ul class="hero-checks in" style="animation-delay:200ms">${['Vários BCs, um login', 'Tudo nasce pausado', 'Gasto × vendas por campanha'].map(ok).join('')}</ul>
<small class="faint in" style="animation-delay:240ms">7 dias grátis. Sem cartão. Cancele quando quiser.</small>
</div>
${fanCard()}
</div></section>
<section class="stage-sec" aria-label="Painel do Kardume (exemplo)"><div class="wrap">${panel()}</div></section>
${bulk()}
${rules()}
${vs()}
${extras()}
<section id="planos"><div class="wrap"><div class="sec-head center rv" data-wait><span class="kicker">Planos</span><h2>Um plano para cada fase da sua escala.</h2>
<p class="lead">Cada plano tem tudo do anterior. Comece com 7 dias grátis e pague por Pix, mês a mês ou no ano com 2 meses de desconto.</p></div>
<div class="plans rv" data-wait>${plansHtml(plans)}</div></div></section>
<section id="duvidas"><div class="wrap faq"><div class="sec-head"><span class="kicker">Dúvidas</span><h2>Antes de entrar.</h2><p class="lead">Respostas rápidas sobre BCs, contas, criativos e pagamento.</p></div>
<div class="list">${FAQ.map(([q, a], i) => `<details${i === 0 ? ' open' : ''}><summary>${q}</summary><p>${a}</p></details>`).join('')}</div></div></section>
<section class="final-sec"><div class="wrap"><div class="final rv" data-wait><div><h2>Mais contas vendendo, menos tempo operando.</h2><p class="lead">7 dias grátis no plano Pro. Sem cartão.</p></div>
<div class="ctas"><a class="btn lime lg glow-b" href="/app#criar">Começar teste grátis${arrow}</a><a class="btn ghost lg" href="/app">Entrar</a></div></div></div></section>
</main>
<footer class="site"><div class="wrap"><span><b class="logo">${logo(22)}<span>Kardume</span></b><span class="faint">·</span>${esc(co.name)}${cnpj ? ` <span class="faint">·</span> CNPJ ${esc(cnpj)}` : ''}</span>
<nav aria-label="Rodapé"><a href="/empresa">Empresa</a><a href="/privacy">Privacidade</a><a href="/terms">Termos</a><a href="/home">Sobre o app (EN)</a></nav></div></footer>
</body></html>`;
}
