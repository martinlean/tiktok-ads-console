// Site público (sem login): é o que o TikTok analisa no pedido do app.
// Link de e-mail só quando há e-mail configurado
const mail = (co) => (co.email ? `<a href="mailto:${esc(co.email)}">${esc(co.email)}</a>` : 'our team through Business Center');
const UPDATED = process.env.POLICY_UPDATED || '2026-12-12';
// Em inglês, porque a análise do app é feita pela equipe global do TikTok.
import { config } from './config.js';
import { esc } from './util.js';

const c = () => config.company;
const year = () => new Date().getFullYear();

function layout(title, body, { company = false } = {}) {
  const co = c();
  const brand = company ? co.name : co.product;
  const nav = company
    ? `<a href="#about">About</a><a href="#what-we-do">What we do</a><a href="#contact">Contact</a><a href="/privacy">Privacy</a><a class="btn" href="/home">Media Buying Console</a>`
    : `<a href="/empresa">Company</a><a href="/home">Console</a><a href="/precos">Pricing</a><a href="/privacy">Privacy</a><a href="/app">Sign in</a><a class="btn" href="/app#criar">Start free trial</a>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · ${esc(brand)}</title><meta name="description" content="${company ? `${esc(co.name)}: Brazilian company of digital marketing, sales promotion and software.` : `${esc(co.product)}: TikTok advertising management platform by ${esc(co.name)}.`}">
<link rel="icon" href="/app/favicon.svg"><link rel="stylesheet" href="/app/site.css"></head><body>
<header class="top"><a class="brand" href="${company ? '/empresa' : '/home'}"><span class="logo">▲</span>${esc(brand)}</a>
<nav>${nav}</nav></header>
<main>${body}</main>
<footer><p>© ${year()} ${esc(co.name)}${co.cnpj && !co.cnpj.startsWith('[') ? ` · CNPJ ${esc(co.cnpj)}` : ''}${co.address ? ` · ${esc(co.address)}` : ''}</p>
<p><a href="/privacy">Privacy Policy</a> · <a href="/terms">Terms of Service</a>${co.email ? ` · ${mail(co)}` : ''}</p></footer>
</body></html>`;
}

// Site institucional na raiz: o TikTok exige "site da empresa publicamente acessível".
export function companyPage() {
  const co = c();
  const cnpj = co.cnpj && !co.cnpj.startsWith('[') ? co.cnpj : '';
  return layout('Home', `
<section class="hero"><h1>${esc(co.name)}</h1>
<p class="lead">A Brazilian company of digital marketing and software: we promote and sell products online, build our own marketing tools and offer professional training.</p>
<p class="muted">Empresa brasileira de marketing digital, promoção de vendas e desenvolvimento de software.</p>
<a class="btn big" href="#contact">Contact us</a></section>
<section id="about" class="note"><h2>About us</h2>
<p>${esc(co.name)}${cnpj ? ` (CNPJ ${esc(cnpj)})` : ''}, trade name Traffic Analisys, is a limited company registered in Brazil since 2022, based in Teresópolis, Rio de Janeiro. Our main activity is sales promotion: our team plans and buys online advertising, mainly video ads on TikTok, for our own offers.</p></section>
<section id="what-we-do" class="grid">
<div class="card"><h3>Sales promotion and advertising</h3><p>We create video ads and manage our own advertising accounts to promote products online, measuring results against real sales.</p></div>
<div class="card"><h3>Software development</h3><p>We build our own marketing software. One of them is the <a href="/home">Media Buying Console</a>, an internal tool that uses the official TikTok API for Business to manage our campaigns, creatives, catalogs and reports.</p></div>
<div class="card"><h3>Training</h3><p>Courses and guides on digital marketing and professional development, delivered online.</p></div>
</section>
<section id="contact" class="note"><h2>Contact</h2>
<p><b>${esc(co.name)}</b>${cnpj ? `<br>CNPJ ${esc(cnpj)}` : ''}${co.address ? `<br>${esc(co.address)}` : ''}<br>Brazil${co.email ? `<br>E-mail: ${mail(co)}` : ''}</p></section>`, { company: true });
}

export function homePage() {
  const co = c();
  return layout('Home', `
<section class="hero"><h1>${esc(co.product)}</h1>
<p class="lead">An advertising management platform by <b>${esc(co.name)}</b> for businesses and agencies that advertise on TikTok. Each customer connects their own Business Center through the official TikTok API for Business to plan, create and optimize their campaigns and product catalogs.</p>
<p><a class="btn big" href="/app#criar">Start 7-day free trial</a> <a class="btn big ghost" href="/precos">See pricing</a></p></section>
<section class="grid">
<div class="card"><h3>Campaign management</h3><p>Create campaigns, ad groups and ads in bulk from saved templates across the ad accounts you authorize. Everything is created paused and reviewed by you before going live.</p></div>
<div class="card"><h3>Creative management</h3><p>Add your video creatives once and reuse them across your ad accounts, with ad text, call to action and landing page from the template.</p></div>
<div class="card"><h3>Reporting</h3><p>Read spend, impressions, clicks and conversions per account, campaign, ad group and ad, and match them to your own sales data to calculate return on ad spend.</p></div>
<div class="card"><h3>Catalog management</h3><p>Maintain your product catalogs and product sets, with validation in the TikTok format, a feed link and catalog ads, manual or Smart+.</p></div>
<div class="card"><h3>Automated rules</h3><p>Pause and resume your own ad groups based on spend and return thresholds that you set, with a full history of every action.</p></div>
<div class="card"><h3>Security</h3><p>Each customer has a separate workspace with personal login. Access tokens are stored encrypted (AES-256-GCM) and can be revoked at any time in TikTok Business Center.</p></div>
</section>
<section class="note"><h2>Who uses it</h2><p>Businesses and agencies that advertise on TikTok subscribe to the Platform. Each customer only sees and manages the Business Centers and ad accounts that they authorize; data of different customers is kept separate. Questions: ${mail(co)}.</p></section>`);
}

// Página de preços (em português: os clientes são do Brasil)
export function pricingPage(plans) {
  const co = c();
  const n = (v) => Number(v).toLocaleString('pt-BR');
  const feat = (p) => [
    `${p.accounts >= 1e6 ? 'Contas ilimitadas' : `Até ${n(p.accounts)} contas de anúncio ativas`}`,
    `${n(p.catalogs)} catálogos · ${n(p.products)} produtos`,
    'Subida em massa (tudo nasce pausado)', 'Planilhas de campanhas e de catálogo', 'Vendas por webhook e ROI por conjunto',
    p.rules ? 'Regra automática de pausar/religar' : null, p.mcp ? 'Conector do Claude (MCP)' : null,
  ].filter(Boolean);
  return layout('Planos e preços', `<section class="hero" lang="pt-BR"><h1>Planos e preços</h1>
<p class="lead">7 dias grátis com tudo do plano Pro, sem cartão. Depois, escolha um plano. Pagamento por Pix ou cartão na HubPay; no anual você ganha 2 meses.</p></section>
<section class="grid pricing" lang="pt-BR">${plans.map((p) => `<div class="card ${p.highlight ? 'hl' : ''}"><h3>${esc(p.name)}</h3><p>${esc(p.pitch || '')}</p>
<p class="price">R$ ${n(p.price)}<small>/mês</small></p><p class="muted">ou R$ ${n(p.price_year)} por ano</p>
<ul>${feat(p).map((f) => `<li>${esc(f)}</li>`).join('')}</ul><a class="btn" href="/app#criar">Começar grátis</a></div>`).join('')}</section>
<section class="note" lang="pt-BR"><h2>Como funciona a cobrança</h2><p>Você cria a conta e usa 7 dias grátis. Para continuar, assina pela tela Assinatura do console usando o mesmo e-mail da conta; o acesso é liberado sozinho quando o pagamento é aprovado. Cada pagamento vale 30 dias (mensal) ou 365 dias (anual). Sem renovação automática: se não pagar, o acesso pausa e seus dados ficam guardados. Dúvidas: ${mail(co)}.</p></section>`);
}

export function privacyPage() {
  const co = c();
  return layout('Privacy Policy', `<article class="doc"><h1>Privacy Policy</h1><p class="muted">Last updated: ${UPDATED}</p>
<p>This policy explains how <b>${esc(co.name)}</b> ("we") handles data in ${esc(co.product)} (the "Platform"), a subscription service that lets businesses ("customers") manage their own advertising on TikTok through the TikTok API for Business. We comply with the Brazilian General Data Protection Law (LGPD, Law 13.709/2018).</p>
<h2>1. Data we process</h2><ul>
<li><b>Account data</b>: name, company name, email and a one-way hash of the password of each user.</li>
<li><b>TikTok advertising data</b> authorized by each customer in TikTok for Business: Business Center and ad account details, campaigns, ad groups, ads, creatives, pixels, catalogs and performance reports.</li>
<li><b>Access tokens</b> issued by TikTok when a customer authorizes the Platform.</li>
<li><b>Sales data</b> sent by the customer's own payment provider (order id, amount, status and the campaign tracking parameters of the link), used to measure the results of the customer's ads.</li>
<li><b>Billing data</b> from our payment provider (HubPay): email, plan, amount and payment status. We do not receive card numbers.</li>
<li><b>Session cookies</b> to keep users signed in.</li></ul>
<h2>2. How we use it</h2><p>Only to provide the Platform to each customer: create and manage their campaigns, upload their creatives, manage their catalogs, read their reports, apply the automated rules they configure, and manage their subscription. Each customer's data is kept in a separate workspace and is never shown to other customers. We do not sell or rent data, and we do not use one customer's data for another customer.</p>
<h2>3. Roles</h2><p>For the advertising and sales data of a customer, the customer is the controller and we act as processor on their instructions. For account and billing data, we are the controller.</p>
<h2>4. Personal data of end customers</h2><p>When a customer enables purchase events to TikTok (Events API), email and phone are hashed with SHA-256 before leaving our servers. We keep only what is needed to attribute sales to ads.</p>
<h2>5. Storage and security</h2><p>Data is stored in a managed PostgreSQL database with restricted access. TikTok access tokens are encrypted with AES-256-GCM, passwords are hashed with scrypt, and secrets are kept in environment variables, never in source code. All traffic uses HTTPS.</p>
<h2>6. Retention and deletion</h2><p>Data is kept while the customer's account exists. TikTok access can be revoked at any time in TikTok Business Center or in the Platform; after revocation the token is deleted. To delete an account and its data, write to ${mail(co)}.</p>
<h2>7. Your rights</h2><p>Under the LGPD you may request access, correction or deletion of personal data. Contact: ${mail(co)}.</p>
<h2>8. Company</h2><p>${esc(co.name)}${co.cnpj && !co.cnpj.startsWith('[') ? `, CNPJ ${esc(co.cnpj)}` : ''}${co.address ? `, ${esc(co.address)}` : ''}. ${co.email ? `Email: ${mail(co)}.` : ''}</p>
</article>`);
}

export function termsPage() {
  const co = c();
  return layout('Terms of Service', `<article class="doc"><h1>Terms of Service</h1><p class="muted">Last updated: ${UPDATED}</p>
<p>${esc(co.product)} (the "Platform") is a subscription service of <b>${esc(co.name)}</b>. By creating an account you agree to these terms.</p>
<h2>1. Accounts</h2><p>Each customer gets a separate workspace. You are responsible for your login credentials and for everything done in your workspace.</p>
<h2>2. Trial, plans and payment</h2><p>New accounts get a 7-day free trial. After that, access requires a paid plan, paid through our payment provider (HubPay). Each payment grants 30 days (monthly) or 365 days (annual) of access; there is no automatic renewal. Plan limits (ad accounts, catalogs, products and features) are shown on the pricing page. If access expires, your data is kept and access returns when you pay. Refunds follow the Brazilian Consumer Defense Code; a refunded payment ends the period it paid for.</p>
<h2>3. TikTok policies</h2><p>All campaigns created through the Platform must follow the TikTok Advertising Policies and the TikTok for Business Terms. Ads remain subject to TikTok's review. You are responsible for the products you advertise, your campaigns and your budgets.</p>
<h2>4. Authorization</h2><p>The Platform acts only on Business Centers and ad accounts that you explicitly authorized in TikTok for Business. Authorization can be revoked at any time in TikTok Business Center.</p>
<h2>5. Automated actions</h2><p>Automated rules are off by default and are configured and enabled by you. Every action is logged with its reason.</p>
<h2>6. Acceptable use</h2><p>You may not use the Platform for deceptive advertising, to evade ad review, or for products prohibited by TikTok or by law. We may suspend accounts that do.</p>
<h2>7. Liability</h2><p>The Platform is provided "as is". We are not responsible for decisions of TikTok's review, for ad spend, or for losses from campaigns you create.</p>
<h2>8. Law</h2><p>These terms are governed by the laws of Brazil.</p>
<h2>9. Contact</h2><p>${co.email ? mail(co) : `${esc(co.name)}${co.cnpj && !co.cnpj.startsWith('[') ? `, CNPJ ${esc(co.cnpj)}` : ''}`}</p></article>`);
}

// Política de privacidade da extensão "Baixador de Vídeos" (link exigido pela Chrome Web Store)
export function extensionPrivacyPage() {
  const co = c();
  const owner = `${esc(co.name)}${co.cnpj && !co.cnpj.startsWith('[') ? `, CNPJ ${esc(co.cnpj)}` : ''}`;
  return layout('Baixador de Vídeos — Política de Privacidade', `<article class="doc" lang="pt-BR"><h1>Baixador de Vídeos — Política de Privacidade</h1><p class="muted">Atualizada em ${UPDATED}</p>
<p>Esta política vale para a extensão do Chrome <b>Baixador de Vídeos</b>, publicada por ${owner}.</p>
<h2>1. O que a extensão faz</h2><p>Detecta os vídeos das páginas que você abre e salva no seu computador. Se você configurar, também envia os vídeos para um endereço de CDN escolhido por você.</p>
<h2>2. Dados que coletamos</h2><p><b>Nenhum.</b> A extensão não tem servidor próprio, não usa analytics e não envia dados de navegação, histórico ou dados pessoais para nós ou para terceiros.</p>
<h2>3. Dados que ficam no seu navegador</h2><p>A fila, o histórico de downloads, os ajustes e a senha do CDN (se você configurar) ficam guardados só no armazenamento local do Chrome, no seu computador. Você apaga tudo removendo a extensão ou limpando o histórico nos ajustes dela.</p>
<h2>4. Acesso às páginas</h2><p>A extensão lê os endereços de vídeo que as páginas carregam (MP4, HLS, DASH) apenas para listá-los e baixá-los quando você pede. Ela não altera, bloqueia nem registra outras requisições, e não lê formulários, senhas ou conteúdo pessoal das páginas.</p>
<h2>5. Envio ao CDN</h2><p>Só acontece quando você clica em "CDN" ou ativa o envio. O vídeo vai direto do seu navegador para o endereço que você configurou. Nada passa por servidores nossos.</p>
<h2>6. Conteúdo protegido</h2><p>A extensão recusa vídeos com DRM ou criptografia. Use apenas com conteúdo que você tem direito de baixar.</p>
<h2>7. Uso limitado</h2><p>O uso de informações recebidas pela extensão segue a Política de Dados do Usuário da Chrome Web Store, incluindo os requisitos de Uso Limitado.</p>
<h2>8. Contato</h2><p>${owner}. ${co.email ? `E-mail: ${mail(co)}.` : 'Contato pela página da extensão na Chrome Web Store.'}</p></article>`);
}
