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
    : `<a href="/">Company</a><a href="/home">Console</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a class="btn" href="/app">Sign in</a>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · ${esc(brand)}</title><meta name="description" content="${company ? `${esc(co.name)}: Brazilian company of digital marketing, sales promotion and software.` : `${esc(co.product)}: internal advertising management platform of ${esc(co.name)}.`}">
<link rel="icon" href="/app/favicon.svg"><link rel="stylesheet" href="/app/site.css"></head><body>
<header class="top"><a class="brand" href="${company ? '/' : '/home'}"><span class="logo">▲</span>${esc(brand)}</a>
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
<p class="lead">The internal advertising management platform of <b>${esc(co.name)}</b>. We use it to plan, create and optimize our own advertising campaigns on TikTok through the official TikTok API for Business.</p>
<a class="btn big" href="/app">Sign in</a></section>
<section class="grid">
<div class="card"><h3>Campaign management</h3><p>Create campaigns, ad groups and ads in bulk from saved templates for the ad accounts of our Business Centers. Everything is created paused and reviewed by our team before going live.</p></div>
<div class="card"><h3>Creative management</h3><p>Upload our video creatives once and reuse them across our ad accounts, with ad text, call to action and landing page from the template.</p></div>
<div class="card"><h3>Reporting</h3><p>Read spend, impressions, clicks and conversions per account, campaign, ad group and ad, and match them to our own sales data to calculate return on ad spend.</p></div>
<div class="card"><h3>Catalog management</h3><p>Maintain our product catalogs and product sets and run catalog ads, manual or Smart+.</p></div>
<div class="card"><h3>Automated rules</h3><p>Pause and resume our own ad groups based on spend and return thresholds set by our team, with a full history of every action.</p></div>
<div class="card"><h3>Security</h3><p>Access requires our administrator login. Access tokens are stored encrypted (AES-256-GCM) and can be revoked at any time in TikTok Business Center.</p></div>
</section>
<section class="note"><h2>Who uses it</h2><p>This tool is used only by the team of ${esc(co.name)} to manage advertising accounts that belong to our company. It is not offered to third parties. Questions: ${mail(co)}.</p></section>`);
}

export function privacyPage() {
  const co = c();
  return layout('Privacy Policy', `<article class="doc"><h1>Privacy Policy</h1><p class="muted">Last updated: ${UPDATED}</p>
<p>This policy explains how <b>${esc(co.name)}</b> ("we") handles data in ${esc(co.product)} (the "Platform"), an internal tool we use to manage our own advertising on TikTok through the TikTok API for Business. We comply with the Brazilian General Data Protection Law (LGPD, Law 13.709/2018).</p>
<h2>1. Data we access</h2><ul>
<li><b>TikTok advertising data</b> authorized by us in TikTok for Business: Business Center and ad account details, campaigns, ad groups, ads, creatives, pixels, catalogs and performance reports.</li>
<li><b>Access tokens</b> issued by TikTok when an administrator authorizes the Platform.</li>
<li><b>Sales data</b> from our own payment provider (order id, amount, status and the campaign tracking parameters of the link), used to measure the results of our ads.</li>
<li><b>Administrator login</b> session cookies.</li></ul>
<h2>2. How we use it</h2><p>Only to create and manage our campaigns, upload our creatives, manage our catalogs, read reports and apply the automated rules our team configures. We do not sell, rent or share this data with third parties, and we do not use it for any purpose other than managing our own advertising.</p>
<h2>3. Personal data of customers</h2><p>When we send a purchase event to TikTok (Events API), customer email and phone are hashed with SHA-256 before leaving our servers. We keep only what is needed to attribute sales to ads.</p>
<h2>4. Storage and security</h2><p>Data is stored in a managed PostgreSQL database with restricted access. TikTok access tokens are encrypted with AES-256-GCM, and secrets are kept in environment variables, never in source code. All traffic uses HTTPS.</p>
<h2>5. Retention and deletion</h2><p>Advertising and sales records are kept while needed for financial and performance analysis. Access can be revoked at any time in TikTok Business Center; after revocation the token stops working and is deleted from the Platform. To request deletion of any data, write to ${mail(co)}.</p>
<h2>6. Your rights</h2><p>Under the LGPD you may request access, correction or deletion of personal data. Contact: ${mail(co)}.</p>
<h2>7. Controller</h2><p>${esc(co.name)}${co.cnpj && !co.cnpj.startsWith('[') ? `, CNPJ ${esc(co.cnpj)}` : ''}${co.address ? `, ${esc(co.address)}` : ''}. ${co.email ? `Email: ${mail(co)}.` : ''}</p>
</article>`);
}

export function termsPage() {
  const co = c();
  return layout('Terms of Service', `<article class="doc"><h1>Terms of Service</h1><p class="muted">Last updated: ${UPDATED}</p>
<p>${esc(co.product)} (the "Platform") is an internal tool of <b>${esc(co.name)}</b>. By signing in you agree to these terms.</p>
<h2>1. Use</h2><p>The Platform is used exclusively by authorized members of ${esc(co.name)} to manage the company's own TikTok advertising accounts. Access is personal and protected by administrator credentials.</p>
<h2>2. TikTok policies</h2><p>All campaigns created through the Platform must follow the TikTok Advertising Policies and the TikTok for Business Terms. Ads remain subject to TikTok's review.</p>
<h2>3. Authorization</h2><p>The Platform acts only on Business Centers and ad accounts that an administrator explicitly authorized in TikTok for Business. Authorization can be revoked at any time in TikTok Business Center.</p>
<h2>4. Automated actions</h2><p>Automated rules are configured and enabled by our team. Every action is logged with its reason and can be reverted.</p>
<h2>5. Liability</h2><p>The Platform is provided "as is" for internal use. ${esc(co.name)} is responsible for the campaigns it creates and the budgets it sets.</p>
<h2>6. Law</h2><p>These terms are governed by the laws of Brazil.</p>
<h2>7. Contact</h2><p>${co.email ? mail(co) : `${esc(co.name)}${co.cnpj && !co.cnpj.startsWith('[') ? `, CNPJ ${esc(co.cnpj)}` : ''}`}</p></article>`);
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
