// Kardume: tela "ajustes" (conta, segurança, conector do Claude, Telegram, e-mails de aviso, vendas ao TikTok, aparência)
// e "ajustes/registro" (registro de atividade). Carregado depois de app.js e app-ui.js; tudo no mesmo escopo global.

// Ícones Lucide (ISC) que faltam no núcleo. Prefixo "k-" para não colidir; app-admin.js também usa.
Object.assign(ICONS, {
  'k-user': '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  'k-key': '<path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z"/><circle cx="16.5" cy="7.5" r=".5"/>',
  'k-send': '<path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"/><path d="m21.854 2.147-10.94 10.939"/>',
  'k-mail': '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
  'k-asterisk': '<path d="M12 6v12"/><path d="M17.196 9 6.804 15"/><path d="m6.804 9 10.392 6"/>',
  'k-contrast': '<circle cx="12" cy="12" r="10"/><path d="M12 18a6 6 0 0 0 0-12v12z"/>',
  'k-server': '<rect width="20" height="8" x="2" y="2" rx="2"/><rect width="20" height="8" x="2" y="14" rx="2"/><path d="M6 6h.01"/><path d="M6 18h.01"/>',
  'k-bell': '<path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/>',
  'k-bulb': '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
  'k-code': '<path d="m16 18 6-6-6-6"/><path d="m8 6-6 6 6 6"/>',
  'k-eyeoff': '<path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/>',
  'k-minus': '<path d="M5 12h14"/>',
  'k-inf': '<path d="M6 16c5 0 7-8 12-8a4 4 0 0 1 0 8c-5 0-7-8-12-8a4 4 0 1 0 0 8"/>',
  'k-phone': '<rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/>',
  'k-monitor': '<rect width="20" height="14" x="2" y="3" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/>',
  'k-globe': '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
  'k-down': '<path d="m6 9 6 6 6-6"/>',
  'k-arrow': '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  'k-gauge': '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
  'k-more': '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  'k-db': '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/>',
  'k-card': '<rect width="20" height="14" x="2" y="5" rx="2"/><path d="M2 10h20"/>',
  'k-ban': '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
  'k-list': '<path d="M3 12h.01"/><path d="M3 18h.01"/><path d="M3 6h.01"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M8 6h13"/>',
  'k-tag': '<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5"/>',
});

// Dica (i) com conteúdo em HTML (prévia de e-mail etc.). Mesmo visual de tip(); quem chama escapa o conteúdo.
const kTip = (html, cls = '') => `<span class="tip k-tip ${cls}" tabindex="0" role="note">${ic('info')}<span class="tip-box" role="tooltip">${html}</span></span>`;
// Cabeçalho de cartão: ícone, título com dica, frase e algo à direita
const kHead = (icon, title, help, sub, right = '') => `<div class="k-head"><span class="k-ico">${ic(icon)}</span><div class="k-ht"><h2>${title}${help ? tip(help) : ''}</h2>${sub ? `<p>${sub}</p>` : ''}</div>${right ? `<div class="k-hr">${right}</div>` : ''}</div>`;
const kHM = (d) => (d ? new Date(d).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '');

const AJ_SECTIONS = [['perfil', 'k-user', 'Perfil'], ['seguranca', 'lock', 'Segurança'], ['claude', 'k-asterisk', 'Conector do Claude'], ['telegram', 'k-send', 'Alertas no Telegram'],
  ['emails', 'k-mail', 'E-mails de aviso'], ['vendas', 'activity', 'Vendas ao TikTok'], ['vendas-meta', 'activity', 'Vendas à Meta'], ['aparencia', 'k-contrast', 'Aparência'], ['registro', 'k-list', 'Registro']];
let AJ_IO = null, AJ_GO = null;

ROUTES.ajustes = async (arg) => {
  const reg = arg === 'registro';
  AJ_IO?.disconnect(); AJ_IO = null;
  const sum = await api('GET', '/api/events/summary').catch(() => null);
  const errs = sum?.counts?.error || 0;
  view().innerHTML = `<div class="head"><div class="eyebrow">${ic('ajustes')}Conta</div><h1>Ajustes</h1><span class="sub">Sua conta, o conector do Claude, os alertas e o envio de vendas <span id="ajSubV">ao TikTok</span>.</span></div>
  <div class="aj">
    <nav class="aj-nav" aria-label="Nesta página"><div class="aj-nav-t">Nesta página</div>
      ${AJ_SECTIONS.map(([k, i, l]) => `<a href="#ajustes${k === 'registro' ? '/registro' : ''}" data-sec="${k}"${k === 'vendas-meta' ? ' hidden' : ''} class="${(reg ? k === 'registro' : k === 'perfil') ? 'on' : ''}">${ic(i)}<span>${l}</span>${k === 'registro' && errs ? `<b class="aj-badge" title="Erros nas últimas 24 h">${errs > 99 ? '99+' : errs}</b>` : ''}</a>`).join('')}
      <div class="aj-state" id="ajState">${ic('check')}<div><b>Tudo salvo</b><span>Alterações no perfil aparecem numa barra até você salvar.</span></div></div>
    </nav>
    <div class="aj-main" id="ajMain">${skel(6)}</div>
  </div>`;
  $$('.aj-nav [data-sec]').forEach((a) => (a.onclick = (e) => {
    const k = a.dataset.sec;
    if (k === 'registro') return;
    e.preventDefault();
    if (reg) { AJ_GO = k; location.hash = 'ajustes'; return; }
    $(`#aj-${k}`)?.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' });
  }));
  if (reg) return ajRegistro(sum);
  return ajConta();
};

// "Chrome no Windows" a partir do navegador gravado na sessão
function ajDevice(ua) {
  ua = String(ua || '');
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
  const os = /Windows/.test(ua) ? 'Windows' : /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  return { label: browser && os ? `${browser} no ${os}` : browser || os || 'Navegador desconhecido', mobile: /iPhone|Android|Mobile/.test(ua) };
}
const ajDay = (d) => (d ? new Date(d).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '');

async function ajConta() {
  const [s, mcp, sess] = await Promise.all([api('GET', '/api/settings'), api('GET', '/api/mcp').catch(() => ({ enabled: false })), api('GET', '/api/sessions').catch(() => null)]);
  if (s.meta_events?.connected) { $('.aj-nav [data-sec="vendas-meta"]')?.removeAttribute('hidden'); $('#ajSubV') && ($('#ajSubV').textContent = 'ao TikTok e à Meta'); }
  const a = ME.access || {};
  const planTxt = a.state === 'internal' ? 'Plano interno' : a.state === 'trial' ? `Teste grátis · ${a.days_left} dia${a.days_left === 1 ? '' : 's'}` : a.state === 'paid' ? `${esc(ME.plan?.name || '')} · até ${new Date(a.until).toLocaleDateString('pt-BR')}` : 'Sem plano ativo';
  const pwBox = (id, ac) => `<div class="k-in"><input type="password" id="${id}" autocomplete="${ac}"><button type="button" class="k-eye" data-eye="${id}" aria-label="Mostrar senha">${ic('eye')}</button></div>`;
  // Sessões ativas: este aparelho primeiro, depois o último uso mais recente
  const devices = (sess || [{ id: 0, current: true, ua: navigator.userAgent, last_seen_at: new Date().toISOString() }]).slice().sort((a, b) => b.current - a.current);
  const devRow = (d) => { const v = ajDevice(d.ua);
    return `<div class="k-device${d.current ? ' cur' : ''}"><span class="k-ico sm">${ic(v.mobile ? 'k-phone' : 'k-monitor')}</span><div><b>${esc(v.label)}</b><small>${[d.ip ? `IP ${esc(d.ip)}` : '', d.created_at ? `entrou em ${ajDay(d.created_at)}` : '', d.current ? 'ativo agora' : `último uso ${ago(d.last_seen_at)}`].filter(Boolean).join(' · ')}</small></div>
      ${d.current ? pill('ok', 'este aparelho') : `<button class="btn sm" data-endsess="${d.id}" data-label="${esc(v.label)}">${ic('logout')}Encerrar</button>`}</div>`; };

  // Conector do Claude
  const mUrl = mcp.url || '';
  const masked = mUrl ? `${mUrl.slice(0, mUrl.lastIndexOf('/') + 1)}${'•'.repeat(18)}${mUrl.slice(-6)}` : '';
  const steps = (list) => `<ol class="k-steps">${list.map((t, i) => `<li><span>${i + 1}</span><div>${t}</div></li>`).join('')}</ol>`;
  const can = ['Painel e vendas', 'Subir lotes (sempre pausados)', 'Catálogos e produtos', 'Planilhas', 'Regras', 'Vídeos da mídia'];
  const claude = !mcp.enabled
    ? `<div class="k-state">${ic('lock')}<div><small>Plano atual</small><b>Disponível nos planos Pro e Escala</b></div><a class="btn" href="#assinatura">Ver planos</a></div>`
    : `${steps(['Copie o link abaixo', 'No Claude, abra Configurações e depois Conectores', 'Adicionar conector personalizado e cole'])}
      ${mUrl ? `<div class="k-linkbox">${ic('link')}<span class="mono" id="mcpTxt" data-full="0">${esc(masked)}</span>
        <button type="button" class="btn icon ghost sm" id="mcpEye" aria-label="Mostrar link">${ic('eye')}</button>
        <button type="button" class="btn primary sm" data-copy="${esc(mUrl)}">${ic('copy')}Copiar link</button></div>
      <div class="k-sub">O que o Claude consegue fazer${tip('Ele usa o mesmo acesso que você tem aqui. Lotes criados pelo Claude também nascem pausados.')}</div>
      <div class="k-chips">${can.map((c) => `<span class="k-chip">${ic('check')}${c}</span>`).join('')}</div>
      <div class="k-meta">${mcp.server_token ? `<span>${ic('k-server')}Link definido no servidor</span>` : mcp.created_at ? `<span>${ic('calendar')}Criado em ${ajDay(mcp.created_at)}</span>` : ''}<span>${ic('clock')}${mcp.used_at ? `Último uso ${ago(mcp.used_at)}` : 'O Claude ainda não usou este link'}</span></div>
      <div class="k-row k-sep"><div><b>Gerar link novo</b>${tip('Quem tem o link opera o seu console. Se ele vazou, gere outro: o atual para de funcionar na hora e o Claude precisa do novo.')}</div><button class="btn" id="mcpNew">${ic('refresh')}Gerar link novo</button></div>`
      : `<div class="k-state">${ic('link')}<div><small>Ainda sem link</small><b>Crie o link em um clique</b></div><button class="btn primary" id="mcpNew">${ic('link')}Gerar link do conector</button></div>`}`;

  // Telegram
  const tg = s.telegram || {}, tt = s.telegram_test;
  const tgList = [['alert', 'Conta suspensa pelo TikTok', 'na hora'], ['regras', 'A regra pausou ou religou conjuntos', 'na hora'],
    ['k-tag', 'Muitas vendas chegando sem UTM', '1 por dia'], ['error', 'Erros seguidos ao ler o TikTok', '1 por hora']];
  const tgStatus = !STATUS?.telegram ? `<span class="pill warn"><i></i>Bot não configurado no servidor</span>${tip('Sem o bot do Kardume no servidor, nenhuma mensagem sai. O administrador resolve isso na aba Servidor.')}`
    : tt ? `<span class="pill ${tt.ok ? 'ok' : 'err'}"><i></i>${tt.ok ? 'Teste entregue' : 'Teste não chegou'} ${ago(tt.at)}</span>` : '';

  // E-mails de aviso
  const em = s.emails || {};
  const mailIco = { catalogo: 'catalogos', lote: 'massa', regra: 'regras', conexao: 'conexoes', resumo: 'calendar' };
  const mailName = (l) => String(l).split(/ \(|, /)[0];
  const prevTip = (k) => { const p = em.previews?.[k]; return p ? kTip(`<span class="k-mp-t">Prévia do e-mail</span><span class="k-mp"><span class="k-mp-from"><span class="logo"></span>Kardume</span><b>${esc(p.assunto)}</b><span class="k-mp-x">${esc(p.texto)}</span><span class="k-mp-b">${esc(p.botao)}</span></span>`, 'k-tip-mail') : ''; };
  const mailsOn = () => Object.values(em.prefs || {}).filter(Boolean).length;
  const emails = em.on
    ? `<div class="k-mails">${Object.entries(em.labels || {}).map(([k, l]) => `<div class="k-mail"><span class="k-ico sm">${ic(mailIco[k] || 'k-mail')}</span><div class="k-mail-n"><b>${esc(mailName(l))}</b>${prevTip(k)}</div><span class="k-freq mono">${esc(em.freq?.[k] || '')}</span>${toggle(`m-${k}`, em.prefs?.[k], '').replace('<input', `<input data-mail="${k}" aria-label="${esc(mailName(l))}"`)}</div>`).join('')}</div>
      <div class="k-note">${ic('lock')}<span>Avisos de teste grátis, plano e pagamento sempre chegam.</span><span class="k-saved" id="mailSaved">${ic('check')}Salva sozinho ao trocar</span></div>
      <div class="k-actions spread"><span class="k-status" id="mailStatus">${s.email_test ? `<span class="pill ${s.email_test.ok ? 'ok' : 'err'}"><i></i>${s.email_test.ok ? 'Teste enviado' : 'Teste falhou'} ${ago(s.email_test.at)}</span>` : ''}</span><button class="btn" id="mailtest">${ic('k-send')}Enviar e-mail de teste</button></div>`
    : `<div class="k-state dashed">${ic('k-mail')}<div><small>Envio desligado no servidor</small><b>O envio de e-mail ainda não está ligado. Os interruptores aparecem quando estiver.</b></div></div>`;

  // Vendas ao TikTok
  const ev = s.events || {};
  const flow = [['vendas', 'Venda aprovada', 'chega pelo webhook'], ['lock', 'Kardume protege', 'e-mail e telefone cifrados'], ['regras', 'Pixel do TikTok', 'evento de compra']];

  const theme = getTheme();
  const thumb = (t, label, icon) => `<button type="button" class="k-theme ${t}${theme === t ? ' on' : ''}" data-theme-pick="${t}" aria-pressed="${theme === t}"><span class="k-th-art"><i></i><i></i><i></i><b></b><b></b></span><span class="k-th-l">${ic(icon)}${label}<span class="k-radio"></span></span></button>`;

  $('#ajMain').innerHTML = `
  <section class="card k-card" id="aj-perfil">${kHead('k-user', 'Perfil', '', 'Como você aparece no Kardume.')}
    <div class="k-prof"><span class="k-ava">${esc(initials(ME.user.name || ME.user.email))}</span><div class="k-grid">
      ${field('Seu nome', `<input id="acName" value="${esc(ME.user.name || '')}" autocomplete="name">`, 'Aparece no menu e no começo dos e-mails do Kardume.')}
      ${field('Empresa', `<input id="acCo" value="${esc(ME.workspace.name || '')}" autocomplete="organization">`, 'Nome deste espaço de trabalho. Todos que entram nele veem o mesmo nome.')}
      ${field('E-mail', `<div class="k-in locked"><input value="${esc(ME.user.email)}" disabled>${ic('lock')}</div>`, 'É o seu login e o endereço dos avisos. Para trocar, fale com o suporte.')}
      ${field('Plano', `<a class="k-static" href="#assinatura">${ic('wallet')}<span>${planTxt}</span>${ic('chevron')}</a>`)}
    </div></div>
    <div class="k-bar" id="acBar" hidden><span class="k-dot"></span><span id="acMsg">Você mudou o perfil. Salve para aplicar.</span><button class="btn ghost" id="acUndo">Descartar</button><button class="btn primary" id="acSave">${ic('check')}Salvar alterações</button></div>
  </section>

  <section class="card k-card" id="aj-seguranca">${kHead('lock', 'Segurança', '', 'Senha e aparelhos com acesso.')}
    <div class="k-grid">
      ${field('Senha atual', pwBox('pw0', 'current-password'))}
      <div>${field('Nova senha', pwBox('pw1', 'new-password'), 'Use 8 ou mais caracteres. Misturar letras, números e símbolos deixa a senha mais forte.')}
        <div class="k-meter" id="pwMeter" data-s="0"><i></i><i></i><i></i><i></i></div>
        <div class="k-rule"><span id="pwLen">${ic('check')}8 ou mais caracteres</span><span id="pwStr"></span></div></div>
    </div>
    <div class="k-actions"><button class="btn" id="pwSave" disabled>${ic('lock')}Trocar senha</button></div>
    <div class="k-sub k-sep">Aparelhos conectados <span class="k-count mono">${devices.length}</span>${tip('Cada navegador onde você entrou aparece aqui. Encerrar desconecta só aquele aparelho. Trocar a senha desconecta todos os outros.')}</div>
    <div class="k-devices" id="devList">${devices.map(devRow).join('')}</div>
    <div class="k-actions"><button class="btn danger" id="outAll">${ic('logout')}Sair de todos os aparelhos</button></div>
  </section>

  <section class="card k-card" id="aj-claude">${kHead('k-asterisk', 'Conector do Claude', 'Cole o link no Claude e ele passa a operar este console por você: ler o painel, montar lotes, cuidar dos catálogos.', 'Converse com o Claude e ele opera o console por você.', mcp.enabled && mUrl ? pill('ok', 'Ativo') : '')}
    ${claude}
  </section>

  <section class="card k-card" id="aj-telegram">${kHead('k-send', 'Alertas no Telegram', '', 'Receba no seu grupo o que precisa da sua atenção.', toggle('tgon', tg.enabled !== false, 'Ligado'))}
    <div class="k-tg"><div>
      ${steps([s.telegram_bot ? `Adicione <a class="mono" href="https://t.me/${encodeURIComponent(s.telegram_bot.username)}" target="_blank" rel="noopener">@${esc(s.telegram_bot.username)}</a> ao grupo` : 'Adicione o bot do Kardume ao grupo', 'Cole o ID do grupo e salve', 'Toque em Mandar teste'])}
      ${field('ID do grupo', `<div class="k-in"><input id="tgchat" class="mono" value="${esc(tg.chat_id || '')}" inputmode="numeric" autocomplete="off"><span class="k-valid" id="tgOk"></span></div>`, 'Número do grupo, começa com -100. Para ver: abra o grupo no Telegram Web; o número aparece no endereço da página.')}
      <div class="k-sub">O que chega no grupo${tip('Os alertas saem sozinhos enquanto o interruptor estiver ligado. Cada tipo tem um limite para não lotar o grupo.')}</div>
      <div class="k-list">${tgList.map(([i, t, f]) => `<div>${ic(i)}<span>${t}</span><span class="k-freq mono">${f}</span></div>`).join('')}</div>
      <div class="k-actions spread"><span class="k-status" id="tgStatus">${tgStatus}</span><span class="row"><button class="btn" id="tgtest">${ic('k-send')}Mandar teste</button><button class="btn primary" id="tgsave">${ic('check')}Salvar</button></span></div>
    </div>
    <div class="k-tgprev" aria-label="Prévia no Telegram"><div class="k-cap">Prévia no Telegram</div>
      <div class="k-bub"><span class="logo"></span><div><b>${esc(s.telegram_bot?.name || 'Kardume')}</b><p>✅ Teste do Kardume: alertas funcionando.</p></div></div>
      <div class="k-bub"><span class="logo"></span><div><b>${esc(s.telegram_bot?.name || 'Kardume')}</b><p>🚫 Conta suspensa pelo TikTok: Conta 01</p><small>exemplo</small></div></div>
    </div></div>
  </section>

  <section class="card k-card" id="aj-emails">${kHead('k-mail', 'E-mails de aviso', 'Vão para o e-mail de quem entra nesta conta. Passe o mouse no (i) de cada aviso para ver como ele chega.', `${esc(ME.user.email)}${em.on ? ` · <span id="mailCount">${mailsOn()} de ${Object.keys(em.labels || {}).length}</span> ligados` : ''}`)}
    ${emails}
  </section>

  <section class="card k-card" id="aj-vendas">${kHead('activity', 'Enviar vendas ao TikTok', 'Cada venda aprovada vai ao pixel como evento de compra. Não depende do app do TikTok. E-mail e telefone saem cifrados (SHA-256).', 'O TikTok otimiza para quem compra de verdade.', toggle('evon', ev.enabled, 'Ligado'))}
    <div class="k-flow">${flow.map(([i, t, d], n) => `${n ? `<span class="k-flow-a">${ic('k-arrow')}</span>` : ''}<div class="${n === 1 ? 'on' : ''}"><span class="k-ico sm">${ic(i)}</span><div><b>${t}</b><small>${d}</small></div></div>`).join('')}</div>
    <div class="k-grid">
      ${field('Código do pixel', `<input id="evpx" class="mono" value="${esc(ev.pixel_code || '')}" autocomplete="off">`, 'Fica no Gerenciador de Eventos do TikTok, no pixel do seu site.')}
      ${field('Token do pixel', ev.has_token ? `<div class="k-tok" id="evTokChip">${ic('k-key')}<span>Token salvo</span>${ev.token_tail ? `<span class="mono">•••• ${esc(ev.token_tail)}</span>` : ''}<button type="button" class="btn sm ghost" id="evTokSwap">Trocar</button></div><input id="evtk" type="password" autocomplete="off" hidden>` : `<input id="evtk" type="password" autocomplete="off">`, 'Gere em Gerenciador de Eventos › Pixel › Configurações › Gerar token de acesso. Fica guardado cifrado.')}
    </div>
    <details class="k-test"${ev.test_event_code ? ' open' : ''}><summary>${ic('k-code')}<b>Modo de teste</b><span class="muted"> · opcional</span>${ic('k-down', 'k-car')}</summary>
      ${field('Código de teste', `<input id="evtest" class="mono" value="${esc(ev.test_event_code || '')}" autocomplete="off">`, 'Só para ver os eventos na aba Testar eventos do TikTok. Deixe vazio no dia a dia.')}</details>
    <div class="k-actions spread"><span class="k-status">${ev.last_sent_at ? `<span class="pill ok"><i></i>Última venda enviada ${ago(ev.last_sent_at)}</span>${tip(`Em ${new Date(ev.last_sent_at).toLocaleString('pt-BR')}. Cada venda aprovada sai sozinha logo que chega pelo webhook.`)}` : ev.enabled ? '<span class="pill"><i></i>Nenhuma venda enviada ainda</span>' : ''}</span><button class="btn primary" id="evsave">${ic('check')}Salvar</button></div>
  </section>

  ${s.meta_events?.connected ? `<section class="card k-card" id="aj-vendas-meta">${kHead('activity', 'Enviar vendas à Meta', 'Venda de campanha da Meta vai ao pixel que o lote usou, pela API de Conversões. E-mail e telefone saem cifrados (SHA-256).', 'Só vendas de campanhas da Meta, pela UTM. A Meta otimiza para quem compra de verdade.', toggle('mevon', s.meta_events.enabled, 'Ligado'))}
    ${field('Código de teste', `<input id="mevtest" class="mono" value="${esc(s.meta_events.test_event_code || '')}" autocomplete="off" placeholder="opcional">`, 'Só para ver os eventos em Testar eventos, no Gerenciador de Eventos da Meta. Deixe vazio no dia a dia.')}
    <div class="k-actions"><button class="btn primary" id="mevsave">${ic('check')}Salvar</button></div>
  </section>` : ''}

  <section class="card k-card" id="aj-aparencia">${kHead('k-contrast', 'Aparência', 'Vale só para este aparelho.', 'Escolha o tema do painel.')}
    <div class="k-themes">${thumb('dark', 'Escuro', 'moon')}${thumb('light', 'Claro', 'sun')}</div>
  </section>`;

  // ---- comportamento
  $$('#ajMain [data-copy]').forEach((el) => (el.onclick = () => copy(el.dataset.copy)));
  $$('#ajMain [data-eye]').forEach((b) => (b.onclick = () => { const i = $(`#${b.dataset.eye}`); const show = i.type === 'password'; i.type = show ? 'text' : 'password'; b.innerHTML = ic(show ? 'k-eyeoff' : 'eye'); b.setAttribute('aria-label', show ? 'Esconder senha' : 'Mostrar senha'); }));
  // Perfil: barra de salvar só quando muda
  const orig = { name: ME.user.name || '', co: ME.workspace.name || '' };
  const dirty = () => {
    const n = $('#acName').value !== orig.name, c = $('#acCo').value !== orig.co;
    $('#acBar').hidden = !(n || c);
    $('#acMsg').textContent = n && c ? 'Você mudou o nome e a empresa. Salve para aplicar.' : n ? 'Você mudou o nome. Salve para aplicar.' : 'Você mudou a empresa. Salve para aplicar.';
    $('#ajState').classList.toggle('dirty', n || c);
    $('#ajState').innerHTML = n || c ? `<span class="k-dot"></span><div><b>Alterações não salvas</b><span>Salve ou descarte no fim do Perfil.</span></div>` : `${ic('check')}<div><b>Tudo salvo</b><span>Alterações no perfil aparecem numa barra até você salvar.</span></div>`;
  };
  $('#acName').oninput = $('#acCo').oninput = dirty;
  $('#acUndo').onclick = () => { $('#acName').value = orig.name; $('#acCo').value = orig.co; dirty(); };
  $('#acSave').onclick = (e) => run(e.currentTarget, async () => {
    if (!$('#acCo').value.trim()) throw new Error('a empresa não pode ficar vazia');
    await api('PUT', '/api/account', { name: $('#acName').value.trim(), company: $('#acCo').value.trim() });
    ME = await api('GET', '/api/me'); orig.name = ME.user.name || ''; orig.co = ME.workspace.name || '';
    $('#acName').value = orig.name; $('#acCo').value = orig.co; dirty(); paintPlan(); toast('Perfil salvo');
  });
  // Senha: força ao vivo
  const strength = (p) => !p ? 0 : Math.max(1, Math.min(4, (p.length >= 8) + (p.length >= 12) + (/[a-z]/.test(p) && /[A-Z]/.test(p)) + /\d/.test(p) + /[^\w\s]/.test(p) - (p.length < 8 ? 1 : 0)));
  const pwCheck = () => {
    const p = $('#pw1').value, sc = strength(p), okLen = p.length >= 8;
    $('#pwMeter').dataset.s = sc; $('#pwLen').classList.toggle('ok', okLen);
    $('#pwStr').textContent = p ? `Força: ${['', 'fraca', 'média', 'boa', 'forte'][sc]}` : '';
    $('#pwSave').disabled = !(okLen && $('#pw0').value);
  };
  $('#pw1').oninput = $('#pw0').oninput = pwCheck;
  $('#pwSave').onclick = (e) => run(e.currentTarget, async () => { await api('PUT', '/api/account', { password: $('#pw0').value, new_password: $('#pw1').value }); $('#pw0').value = $('#pw1').value = ''; pwCheck(); toast('Senha trocada. Os outros aparelhos foram desconectados.'); });
  $('#devList').onclick = async (e) => {
    const b = e.target.closest('[data-endsess]'); if (!b) return;
    if (!(await confirmBox(`Encerrar a sessão do ${esc(b.dataset.label)}?`, 'Esse aparelho sai do Kardume na hora. Para voltar, entra de novo com e-mail e senha.', 'Encerrar', true))) return;
    run(b, async () => { await api('DELETE', `/api/sessions/${b.dataset.endsess}`); AJ_GO = 'seguranca'; toast('Sessão encerrada'); route(); });
  };
  $('#outAll').onclick = async (e) => { const b = e.currentTarget; if (await confirmBox('Sair de todos os aparelhos?', 'Este e todos os outros aparelhos saem do Kardume. Você entra de novo com seu e-mail e senha.', 'Sair de todos', true)) run(b, async () => { await api('POST', '/api/logout-all'); location.reload(); }); };
  // Claude
  $('#mcpEye') && ($('#mcpEye').onclick = () => { const t = $('#mcpTxt'), full = t.dataset.full !== '1'; t.dataset.full = full ? '1' : '0'; t.textContent = full ? mUrl : masked; $('#mcpEye').innerHTML = ic(full ? 'k-eyeoff' : 'eye'); $('#mcpEye').setAttribute('aria-label', full ? 'Esconder link' : 'Mostrar link'); });
  $('#mcpNew') && ($('#mcpNew').onclick = async (e) => { const b = e.currentTarget; if (mUrl && !(await confirmBox('Gerar um link novo?', 'O link atual para de funcionar na hora. Depois, troque o link no conector do Claude.', 'Gerar link novo', true))) return; run(b, async () => { await api('POST', '/api/mcp/rotate'); toast('Link novo gerado'); AJ_GO = 'claude'; route(); }); });
  // Telegram
  const tgFmt = () => { const v = $('#tgchat').value.trim(), el = $('#tgOk'); el.className = `k-valid ${!v ? '' : /^-?\d{5,}$/.test(v) ? 'ok' : 'bad'}`; el.innerHTML = !v ? '' : /^-?\d{5,}$/.test(v) ? `${ic('check')}formato ok` : 'só números'; };
  $('#tgchat').oninput = tgFmt; tgFmt();
  const tgBody = () => ({ telegram: { chat_id: $('#tgchat').value.trim(), enabled: $('#tgon').checked } });
  $('#tgsave').onclick = (e) => run(e.currentTarget, async () => { await api('PUT', '/api/settings', tgBody()); toast('Telegram salvo'); });
  $('#tgon').onchange = () => api('PUT', '/api/settings', tgBody()).then(() => toast($('#tgon').checked ? 'Alertas ligados' : 'Alertas desligados')).catch((er) => toast(`Erro: ${er.message}`));
  $('#tgtest').onclick = (e) => run(e.currentTarget, async () => {
    await api('PUT', '/api/settings', tgBody());
    const r = await api('POST', '/api/telegram/test');
    $('#tgStatus').innerHTML = `<span class="pill ${r.ok ? 'ok' : 'err'}"><i></i>${r.ok ? 'Teste entregue agora' : 'Teste não chegou'}</span>${r.ok ? '' : tip('Confira se o bot está no grupo e se o ID do grupo está certo.')}`;
    toast(r.ok ? 'Mensagem enviada ao grupo' : 'Erro: a mensagem não chegou. Confira o bot no grupo e o ID.');
  });
  // E-mail de teste: vai só para o e-mail do login
  if ($('#mailtest')) $('#mailtest').onclick = (e) => run(e.currentTarget, async () => {
    const r = await api('POST', '/api/emails/test');
    $('#mailStatus').innerHTML = `<span class="pill ${r.ok ? 'ok' : 'err'}"><i></i>${r.ok ? 'Teste enviado agora' : 'Teste falhou'}</span>${r.ok ? tip(`Enviado para ${esc(r.to)}. Se não aparecer em 1 ou 2 minutos, olhe o spam.`) : tip('O serviço de e-mail recusou o envio. O administrador confere a chave na aba Servidor.')}`;
    toast(r.ok ? `E-mail de teste enviado para ${r.to}` : 'Erro: o e-mail de teste não saiu.');
  });
  // E-mails: salva sozinho a cada troca (mesmo PUT /api/settings de antes)
  $$('[data-mail]').forEach((el) => (el.onchange = async () => {
    const saved = $('#mailSaved');
    try {
      await api('PUT', '/api/settings', { emails: Object.fromEntries($$('[data-mail]').map((x) => [x.dataset.mail, x.checked])) });
      $('#mailCount').textContent = `${$$('[data-mail]').filter((x) => x.checked).length} de ${$$('[data-mail]').length}`;
      saved.classList.remove('flash'); void saved.offsetWidth; saved.classList.add('flash'); saved.innerHTML = `${ic('check')}Salvo agora`;
    } catch (er) { el.checked = !el.checked; toast(`Erro: ${er.message}`); }
  }));
  // Vendas ao TikTok
  $('#evTokSwap') && ($('#evTokSwap').onclick = () => { $('#evTokChip').hidden = true; $('#evtk').hidden = false; $('#evtk').focus(); });
  const evBody = () => ({ events: { enabled: $('#evon').checked, pixel_code: $('#evpx').value.trim(), token: $('#evtk').value.trim(), test_event_code: $('#evtest').value.trim() } });
  $('#evsave').onclick = (e) => run(e.currentTarget, async () => {
    if ($('#evon').checked && (!$('#evpx').value.trim() || (!ev.has_token && !$('#evtk').value.trim()))) throw new Error('para ligar, preencha o código e o token do pixel');
    await api('PUT', '/api/settings', evBody()); toast('Envio de vendas salvo'); AJ_GO = 'vendas'; route();
  });
  // Vendas à Meta
  $('#mevsave') && ($('#mevsave').onclick = (e) => run(e.currentTarget, async () => {
    await api('PUT', '/api/settings', { meta_events: { enabled: $('#mevon').checked, test_event_code: $('#mevtest').value.trim() } });
    toast($('#mevon').checked ? 'Vendas da Meta: envio ligado' : 'Vendas da Meta: envio desligado'); route();
  }));
  // Aparência
  $$('[data-theme-pick]').forEach((b) => (b.onclick = () => {
    const t = b.dataset.themePick; try { localStorage.setItem(THEME_KEY, t); } catch {} applyTheme(t);
    $$('[data-theme-pick]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
    if ($('#themeBtn')) $('#themeBtn').innerHTML = ic(t === 'light' ? 'moon' : 'sun');
  }));
  // Índice: marca a seção visível
  const links = Object.fromEntries($$('.aj-nav [data-sec]').map((a) => [a.dataset.sec, a]));
  AJ_IO = new IntersectionObserver((ents) => {
    const vis = ents.filter((x) => x.isIntersecting).sort((x, y) => x.boundingClientRect.top - y.boundingClientRect.top)[0];
    if (!vis) return; const k = vis.target.id.slice(3);
    Object.entries(links).forEach(([kk, a]) => a.classList.toggle('on', kk === k));
  }, { rootMargin: '-15% 0px -70% 0px' });
  $$('#ajMain > section').forEach((sct) => AJ_IO.observe(sct));
  if (AJ_GO) { const go = AJ_GO; AJ_GO = null; requestAnimationFrame(() => $(`#aj-${go}`)?.scrollIntoView({ block: 'start' })); }
}

/* ---------------- Registro de atividade ---------------- */
const REG_SRC = { conexoes: 'Conexões', lotes: 'Lotes', gestao: 'Gestão', regra: 'Regra', catalogo: 'Catálogo', midia: 'Mídia', conta: 'Conta', cobranca: 'Cobrança', emails: 'E-mails', avisos: 'E-mails',
  admin: 'Administração', gasto: 'Gasto', conjuntos: 'Conjuntos', anuncios: 'Anúncios', revisao: 'Revisão', telegram: 'Telegram', 'events-api': 'Vendas ao TikTok', webhook: 'Vendas', mcp: 'Claude', alertas: 'Alertas' };
const regSrc = (s) => REG_SRC[s] || (s ? s[0].toUpperCase() + s.slice(1) : '—');
// Frase do servidor em linguagem simples: título, o que significa, como resolver e atalhos
const regShort = (t) => String(t).replace(/\b\d{10,}\b/g, (m) => `…${m.slice(-4)}`).replace(/adgroup\(s\)/g, 'conjunto(s)').replace(/\badgroups?\b/g, 'conjunto').replace(/campaign\(s\)/g, 'campanha(s)')
  .replace(/modo act\b/g, 'modo: agir').replace(/modo notify\b/g, 'modo: só avisar');
// Pelo código estável do evento (events_log.code) e seus dados (meta). Eventos antigos, sem código, caem no texto (regHuman).
const regN = (n, um, varios) => `${num(Number(n) || 0)} ${Number(n) === 1 ? um : varios}`;
const regTail = (e) => regShort(String(e.message || '').split(': ').slice(1).join(': ') || e.message || '');
const REG_CODE = {
  'conexao.erro': (d, e) => {
    const appId = /app_id/i.test(e.message || '');
    const admin = ME.user.is_admin, id = d.connection_id;
    return { title: d.tiktok_code ? `O TikTok recusou a conexão #${id}` : `Problema na conexão #${id}`,
      sub: appId ? 'Faltou o ID do app na chamada ao TikTok. Nada foi criado nem alterado nas contas.' : d.tiktok_code ? 'O TikTok respondeu com erro. Nada foi criado nem alterado nas contas.' : 'A leitura das contas desta conexão falhou.',
      fix: appId ? `O servidor está sem o ID do app do TikTok.${admin ? ' Confira o App do TikTok na aba Servidor e' : ' Avise o suporte e'} depois reconecte a conexão #${id} em Conexões.` : `Abra Conexões e reconecte a conexão #${id}. O Kardume tenta de novo sozinho na próxima sincronização.`,
      acts: [['Abrir Conexões', '#conexoes'], ...(admin && appId ? [['Situação do servidor', '#admin/servidor']] : [])] };
  },
  'conexao.callback_erro': (d, e) => ({ title: 'A autorização do TikTok não terminou', sub: regTail(e), fix: 'Abra Conexões e conecte de novo. Nada foi alterado nas contas.', acts: [['Abrir Conexões', '#conexoes']] }),
  'conexao.nova': (d) => ({ title: `Nova conexão #${d.connection_id}`, sub: `${regN(d.accounts, 'conta liberada', 'contas liberadas')} pelo TikTok.`, acts: [['Abrir Conexões', '#conexoes']] }),
  'conexao.reconectada': (d) => ({ title: `Conexão #${d.connection_id} reconectada`, sub: `${regN(d.accounts, 'conta liberada', 'contas liberadas')} pelo TikTok.` }),
  'conexao.removida': (d) => ({ title: `Conexão #${d.connection_id} removida`, sub: 'O acesso guardado foi apagado. As campanhas no TikTok não mudam.' }),
  'conexao.limite_contas': (d) => ({ title: `${regN(d.accounts, 'conta nova entrou desligada', 'contas novas entraram desligadas')}`, sub: 'O plano chegou ao limite de contas ativas.', fix: 'Desligue em Conexões as contas que não usa ou mude de plano.', acts: [['Abrir Conexões', '#conexoes'], ['Ver planos', '#assinatura']] }),
  'conexao.contas_de_outro': (d) => ({ title: `${regN(d.accounts, 'conta já está', 'contas já estão')} em outro cliente do Kardume`, sub: 'Não foram importadas para esta conta.', fix: 'Se a conta de anúncio é sua, fale com o suporte.' }),
  'conexao.bc_sem_contas': () => ({ title: 'O Business Center não listou as contas', sub: 'Usamos o Business Center dono de cada conta. Nada muda para você.' }),
  'regra.sem_vendas': () => ({ title: 'A regra não agiu: as vendas pararam de chegar', sub: 'Sem vendas chegando, a regra não pausa nada para não desligar campanha boa por engano.', fix: 'Confira se o webhook da sua plataforma de pagamento ainda manda as vendas. Em Vendas aparece a hora da última venda recebida.', acts: [['Abrir Vendas', '#vendas'], ['Ver a regra', '#regras']] }),
  'regra.ajustes': (d) => ({ title: 'Ajustes da regra alterados', sub: `Pausar ${d.pause ? 'ligado' : 'desligado'} · Religar ${d.resume ? 'ligado' : 'desligado'} · Modo: ${d.mode === 'act' ? 'agir' : 'só avisar'}`, acts: [['Ver a regra', '#regras']] }),
  'catalogo.importado': (d) => {
    const ok = Number(d.valid) || 0, bad = Number(d.invalid) || 0, tot = ok + bad;
    return { title: bad ? (ok ? `${d.catalog}: ${bad} de ${tot} produtos não entraram` : `${d.catalog}: ${bad === 1 ? 'o produto não entrou' : `nenhum dos ${tot} produtos entrou`}`) : `${d.catalog}: ${regN(ok, 'produto importado', 'produtos importados')}`,
      sub: bad ? (ok ? `${regN(ok, 'produto válido importado', 'produtos válidos importados')}. ${bad === 1 ? 'O outro tem' : 'Os outros têm'} campos faltando.` : `${bad === 1 ? 'Ele tem' : 'Todos têm'} campos faltando.`) : d.mode === 'replace' ? 'Todos os produtos entraram. O catálogo foi substituído pelo arquivo.' : 'Todos os produtos entraram.',
      fix: bad ? 'Abra o catálogo para ver qual campo falta em cada produto. Corrija a planilha e importe de novo: os válidos não duplicam.' : '', acts: [['Abrir catálogo', `#catalogos/${encodeURIComponent(d.catalog_id)}`]] };
  },
  'catalogo.enviado': (d) => ({ title: `${d.catalog} enviado ao TikTok`, sub: `${regN(d.sent, 'produto enviado', 'produtos enviados')}.`, acts: [['Abrir catálogo', `#catalogos/${encodeURIComponent(d.catalog_id)}`]] }),
  'catalogo.criado': (d) => ({ title: `Catálogo ${d.catalog} criado`, sub: 'Só no Kardume: leve ao TikTok pelo link do feed ou pela planilha.', acts: [['Abrir catálogo', `#catalogos/${encodeURIComponent(d.catalog_id)}`]] }),
  'catalogo.removido': () => ({ title: 'Catálogo removido do Kardume', sub: 'No TikTok nada muda.' }),
  'catalogo.ligado': (d) => ({ title: `${d.catalog} ligado ao TikTok`, sub: 'Os envios agora vão pela API.', acts: [['Abrir catálogo', `#catalogos/${encodeURIComponent(d.catalog_id)}`]] }),
  'catalogo.categoria': (d) => ({ title: `${d.catalog}: categoria do Google ${d.category ? 'trocada' : 'removida'}`, sub: `${d.category ? `${String(d.category).split(' > ').pop()} · ` : ''}${regN(d.products, 'produto volta', 'produtos voltam')} para "Enviar o que mudou".` }),
  'catalogo.conjunto_apagado': (d) => ({ title: `Conjunto ${d.set} apagado`, sub: d.catalog }),
  'catalogo.aprovacao': (d) => ({ title: `${d.catalog}: ${regN(d.approved, 'produto disponível', 'produtos disponíveis')}`, sub: `${regN(d.rejected, 'reprovado', 'reprovados')} · ${num(d.processing || 0)} em análise`,
    fix: Number(d.rejected) ? 'Abra o catálogo para ver o motivo de cada reprovação. Corrija e envie de novo.' : '', acts: [['Abrir catálogo', `#catalogos/${encodeURIComponent(d.catalog_id)}`]] }),
  'catalogo.analise_concluida': (d) => ({ title: `${d.catalog}: análise do TikTok terminou`, sub: `${regN(d.approved, 'produto disponível', 'produtos disponíveis')} · ${regN(d.rejected, 'reprovado', 'reprovados')}`,
    fix: Number(d.rejected) ? 'Abra o catálogo e filtre por "Reprovados" para ver o motivo e a sugestão do TikTok. Corrija e envie de novo.' : '', acts: [['Abrir catálogo', `#catalogos/${encodeURIComponent(d.catalog_id)}`]] }),
  'catalogo.aprovacao_erro': (d) => ({ title: `${d.catalog}: não deu para conferir a aprovação`, sub: 'O Kardume tenta de novo sozinho em 15 minutos.', fix: 'Se continuar, confira a conexão do Business Center em Conexões.', acts: [['Abrir Conexões', '#conexoes']] }),
  'lote.criado': (d) => ({ title: `Lote #${d.batch_id} criado`, sub: `${regN(d.campaigns, 'campanha', 'campanhas')} em ${regN(d.accounts, 'conta', 'contas')}, todas pausadas.`, acts: [['Abrir lote', `#lote/${d.batch_id}`]] }),
  'lote.ativado': (d) => ({ title: `Lote #${d.batch_id} ativado: ${regN(d.campaigns, 'campanha', 'campanhas')} e ${regN(d.ads, 'anúncio', 'anúncios')}`, sub: d.errors ? `${num(d.errors)} com erro ao ativar.` : Number(d.campaigns) ? 'Começou a gastar.' : 'Nada estava pronto para ativar.', fix: d.errors ? 'Abra o lote para ver e refazer os que deram erro.' : '', acts: [['Abrir lote', `#lote/${d.batch_id}`]] }),
  'lote.item_erro': (d) => ({ title: `Erro no lote #${d.batch_id}`, sub: regShort(d.campaign || ''), fix: 'Abra o lote: os itens com erro podem ser refeitos de uma vez. Nada foi ativado.', acts: [['Abrir lote', `#lote/${d.batch_id}`]] }),
  'lote.revisao_erro': (d, e) => ({ title: `Não deu para conferir a revisão de ${regShort(d.campaign || 'uma campanha')}`, sub: regTail(e), fix: 'O Kardume confere de novo sozinho daqui a pouco.', acts: d.batch_id ? [['Abrir lote', `#lote/${d.batch_id}`]] : [] }),
  'gestao.orcamento': (d) => ({ title: `Orçamento ${/campanha/.test(d.what || '') ? 'de uma campanha' : 'de um conjunto'} mudou para ${money(Number(d.value) || 0)}`, sub: `${d.account} · ${regShort(String(d.what || '').replace(/^(a|o) /, ''))}` }),
  'gestao.status': (d) => ({ title: `Você ${d.op === 'ENABLE' ? 'ligou' : 'pausou'} ${regShort(d.what || '')} à mão`, sub: d.account }),
  'gasto.erro': (d, e) => ({ title: `Não deu para ler o gasto de ${regShort(d.account || 'uma conta')}`, sub: regTail(e), fix: 'O Kardume tenta de novo a cada minuto. Se continuar, reconecte a conta em Conexões.', acts: [['Abrir Conexões', '#conexoes']] }),
  'conjuntos.erro': (d, e) => ({ title: `Não deu para ler os conjuntos de ${regShort(d.account || 'uma conta')}`, sub: regTail(e), fix: 'O Kardume tenta de novo na próxima leitura.' }),
  'anuncios.erro': (d, e) => ({ title: `Não deu para ler os anúncios de ${regShort(d.account || 'uma conta')}`, sub: regTail(e), fix: 'O Kardume tenta de novo na próxima leitura.' }),
  'midia.apagado': (d) => ({ title: `Arquivo apagado: ${d.name}`, sub: Number(d.products) ? `Estava em ${regN(d.products, 'produto', 'produtos')}: troque a mídia deles.` : 'Mídia', acts: Number(d.products) ? [['Abrir catálogos', '#catalogos']] : [] }),
  'mcp.chave_errada': () => ({ title: 'Tentaram usar o conector do Claude com um link errado', sub: 'Nada foi feito: o acesso foi recusado.', fix: 'Se não foi você, gere um link novo do conector. O link atual continua valendo até você trocar.', acts: [['Conector do Claude', '#ajustes']] }),
  'telegram.falhou': (d, e) => ({ title: 'Um alerta do Telegram não saiu', sub: regShort(e.message || ''), fix: 'Confira se o bot ainda está no grupo e se o ID do grupo está certo.', acts: [['Alertas no Telegram', '#ajustes']] }),
  'vendas.evento_falhou': (d, e) => ({ title: 'Uma venda não chegou ao TikTok', sub: regShort(e.message || ''), fix: 'Confira o código e o token do pixel em Vendas ao TikTok.', acts: [['Vendas ao TikTok', '#ajustes']] }),
  'webhook.erro': (d, e) => ({ title: `O webhook de ${d.gateway || 'vendas'} mandou algo que não entendemos`, sub: regTail(e), fix: 'Confira o link do webhook na plataforma de pagamento.', acts: [['Abrir Vendas', '#vendas']] }),
  'emails.falhou': (d, e) => ({ title: 'Um e-mail de aviso não saiu', sub: regTail(e) }),
  'emails.enviados': (d) => ({ title: `${regN(d.sent, 'aviso enviado', 'avisos enviados')} por e-mail`, sub: 'Teste grátis e plano' }),
  'cobranca.pix_gerado': (d) => ({ title: 'Pix da assinatura gerado', sub: `${money(Number(d.amount) || 0)} · ${d.period === 'year' ? 'anual' : 'mensal'}`, acts: [['Assinatura', '#assinatura']] }),
  'cobranca.pix_pago': (d) => ({ title: `Pagamento confirmado: +${num(d.days || 0)} dias`, sub: `Plano ${d.plan || ''}`.trim(), acts: [['Assinatura', '#assinatura']] }),
  'conta.criada': () => ({ title: 'Conta criada', sub: 'Bem-vindo ao Kardume.' }),
  'conta.senha_redefinida': () => ({ title: 'Senha trocada pelo link de recuperação', sub: 'Os outros aparelhos saíram.', fix: 'Se não foi você, troque a senha agora em Segurança.', acts: [['Segurança', '#ajustes']] }),
  'conta.recuperar_falhou': (d, e) => ({ title: 'O e-mail de nova senha não saiu', sub: regTail(e) }),
  'admin.assinatura': (d) => ({ title: 'O suporte ajustou a sua assinatura', sub: [d.plan ? `plano ${d.plan}` : '', d.extend_days ? `+${d.extend_days} dias` : '', d.end_now ? 'acesso encerrado' : '', d.status ? (d.status === 'blocked' ? 'bloqueada' : 'desbloqueada') : ''].filter(Boolean).join(' · ') || 'detalhes no registro técnico', acts: [['Assinatura', '#assinatura']] }),
  'tarefa.falhou': (d, e) => ({ title: `Erro numa tarefa automática (${regSrc(d.task)})`, sub: regShort(e.message || ''), fix: 'O Kardume tenta de novo sozinho. Se continuar acontecendo, mande o detalhe técnico ao suporte.' }),
};
function regHuman(e) {
  const byCode = e.code && REG_CODE[e.code];
  if (byCode) { try { const h = byCode(e.meta || {}, e); if (h?.title) return { sub: '', fix: '', acts: [], ...h }; } catch {} }
  const m = String(e.message || ''); let x;
  const admin = ME.user.is_admin;
  if ((x = m.match(/^conexão #(\d+): TikTok (\d+): (.*)$/))) {
    const appId = /app_id/i.test(x[3]);
    return { title: `O TikTok recusou a conexão #${x[1]}`, sub: appId ? 'Faltou o ID do app na chamada ao TikTok. Nada foi criado nem alterado nas contas.' : 'O TikTok respondeu com erro. Nada foi criado nem alterado nas contas.',
      fix: appId ? `O servidor está sem o ID do app do TikTok.${admin ? ' Confira o App do TikTok na aba Servidor e' : ' Avise o suporte e'} depois reconecte a conexão #${x[1]} em Conexões.` : `Abra Conexões e reconecte a conexão #${x[1]}. Se o erro continuar, o acesso pode ter sido removido no TikTok.`,
      acts: [['Abrir Conexões', '#conexoes'], ...(admin && appId ? [['Situação do servidor', '#admin/servidor']] : [])] };
  }
  if ((x = m.match(/^conexão #(\d+): (.*)$/))) return { title: `Problema na conexão #${x[1]}`, sub: 'A leitura das contas desta conexão falhou.', fix: 'Abra Conexões e reconecte. O Kardume tenta de novo sozinho na próxima sincronização.', acts: [['Abrir Conexões', '#conexoes']] };
  if (/fonte de vendas marcada como fora do ar/.test(m)) return { title: 'A regra não agiu: as vendas pararam de chegar', sub: 'Sem vendas chegando, a regra não pausa nada para não desligar campanha boa por engano.', fix: 'Confira se o webhook da sua plataforma de pagamento ainda manda as vendas. Em Vendas aparece a hora da última venda recebida.', acts: [['Abrir Vendas', '#vendas'], ['Ver a regra', '#regras']] };
  if ((x = m.match(/^(.+): (\d+) produto\(s\) importados \((\d+) válidos, (\d+) com erro\)$/))) {
    const bad = Number(x[4]);
    const ok = Number(x[3]), tot = ok + bad, pl = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
    return { title: bad ? (ok ? `${x[1]}: ${bad} de ${tot} produtos não entraram` : `${x[1]}: ${bad === 1 ? 'o produto não entrou' : `nenhum dos ${tot} produtos entrou`}`) : `${x[1]}: ${pl(ok, 'produto')} importado${ok === 1 ? '' : 's'}`,
      sub: bad ? (ok ? `${pl(ok, 'produto')} válido${ok === 1 ? '' : 's'} importado${ok === 1 ? '' : 's'}. ${bad === 1 ? 'O outro tem' : 'Os outros têm'} campos faltando.` : `${bad === 1 ? 'Ele tem' : 'Todos têm'} campos faltando.`) : 'Todos os produtos entraram.',
      fix: bad ? 'Abra o catálogo para ver qual campo falta em cada produto. Corrija a planilha e importe de novo: os válidos não duplicam.' : '', acts: bad ? [['Abrir catálogos', '#catalogos']] : [] };
  }
  if ((x = m.match(/^lote #(\d+) ativado: (\d+) campanhas, (\d+) anúncios(?:, (\d+) erro\(s\))?$/))) return { title: `Lote #${x[1]} ativado: ${x[2]} campanhas e ${x[3]} anúncios`, sub: x[4] ? `${x[4]} com erro ao ativar.` : Number(x[2]) ? 'Começou a gastar.' : 'Nada estava pronto para ativar.', fix: x[4] ? 'Abra o lote para ver e refazer os que deram erro.' : '', acts: [['Abrir lote', `#lote/${x[1]}`]] };
  if ((x = m.match(/^lote #(\d+) criado: (\d+) campanhas em (\d+) contas$/))) return { title: `Lote #${x[1]} criado`, sub: `${x[2]} campanhas em ${x[3]} contas, todas pausadas.`, acts: [['Abrir lote', `#lote/${x[1]}`]] };
  if ((x = m.match(/^lote #(\d+) (.+?): (.*)$/))) return { title: `Erro no lote #${x[1]}`, sub: regShort(x[2]), fix: 'Abra o lote: os itens com erro podem ser refeitos de uma vez. Nada foi ativado.', acts: [['Abrir lote', `#lote/${x[1]}`]] };
  if ((x = m.match(/^ajustes da regra alterados: (.*)$/))) return { title: 'Ajustes da regra alterados', sub: regShort(x[1]).replace(/, /g, ' · '), acts: [['Ver a regra', '#regras']] };
  if ((x = m.match(/^orçamento de (.+?) mudou para ([\d.,]+) · (.*)$/))) return { title: `Orçamento ${/campanha/.test(x[1]) ? 'de uma campanha' : 'de um conjunto'} mudou para R$ ${x[2]}`, sub: `${x[3]} · ${regShort(x[1])}` };
  if ((x = m.match(/^(ligou|pausou) (.+?) · (.*)$/))) return { title: `Você ${x[1]} ${regShort(x[2])} à mão`, sub: x[3] };
  if ((x = m.match(/^arquivo apagado: (.*)$/))) return { title: `Arquivo apagado: ${x[1]}`, sub: 'Mídia' };
  if ((x = m.match(/^(\d+) produto\(s\) enviados ao catálogo (.+) no TikTok$/))) return { title: `${x[2]} enviado ao TikTok`, sub: `${x[1]} produto${x[1] === '1' ? '' : 's'} enviado${x[1] === '1' ? '' : 's'}.` };
  if (/acesso ao MCP com chave errada/.test(m)) return { title: 'Tentaram usar o conector do Claude com um link errado', sub: 'Nada foi feito: o acesso foi recusado.', fix: 'Se não foi você, gere um link novo do conector. O link atual continua valendo até você trocar.', acts: [['Conector do Claude', '#ajustes']] };
  if (e.source === 'gasto' && e.level === 'error') return { title: `Não deu para ler o gasto${m.includes(':') ? ` de ${regShort(m.split(':')[0])}` : ''}`, sub: regShort(m.split(': ').slice(1).join(': ') || m), fix: 'O Kardume tenta de novo a cada minuto. Se continuar, reconecte a conta em Conexões.', acts: [['Abrir Conexões', '#conexoes']] };
  const t = regShort(m);
  return { title: t.length > 110 ? `${t.slice(0, 108)}…` : t[0].toUpperCase() + t.slice(1), sub: '', fix: e.level === 'error' ? 'Se continuar acontecendo, mande o detalhe técnico ao suporte.' : '', acts: [] };
}

async function ajRegistro(sum) {
  const main = $('#ajMain');
  let rows = await api('GET', '/api/events?limit=300');
  let more = rows.length >= 300;
  const st = { lv: 'all', src: '', group: true, period: 'all', q: '', open: new Set() };
  const counts = sum?.counts || { error: 0, warn: 0, info: 0 };
  const hours = sum?.hours || [];
  const max = Math.max(1, ...hours.map((h) => h.error + h.warn + h.info));
  const bars = hours.map((h) => { const tot = h.error + h.warn + h.info; const pct = (n) => (n / max) * 100; return `<span class="rg-bar" title="${kHM(h.at)} · ${tot} evento${tot === 1 ? '' : 's'}">${tot ? `<i class="i0" style="height:${pct(h.info)}%"></i><i class="i1" style="height:${pct(h.warn)}%"></i><i class="i2" style="height:${pct(h.error)}%"></i>` : '<i class="i9"></i>'}</span>`; }).join('');
  const axis = hours.length ? [0, 6, 12, 18].map((i) => `<span>${kHM(hours[i].at)}</span>`).join('') + '<span>agora</span>' : '';
  main.innerHTML = `<section class="card k-card" id="aj-registro">
    ${kHead('k-list', 'Registro de atividade', 'Tudo o que o Kardume fez sozinho e o que alguém fez na sua conta, pelo painel ou pelo Claude.', 'O que precisa da sua atenção aparece primeiro, em linguagem simples.', `<button class="btn" id="rgCsv">${ic('download')}Exportar CSV</button>`)}
    <div class="rg-stats">
      <div class="rg-stat err"><span><i></i>Erros</span><b>${num(counts.error)}</b><small>nas últimas 24 h</small></div>
      <div class="rg-stat warn"><span><i></i>Avisos</span><b>${num(counts.warn)}</b><small>nas últimas 24 h</small></div>
      <div class="rg-stat"><span><i></i>Informações</span><b>${num(counts.info)}</b><small>ações e envios</small></div>
      <div class="rg-chart"><span class="rg-ct">Últimas 24 horas${tip('Eventos por hora. Vermelho: erros; amarelo: avisos; cinza: o resto.')}</span><div class="rg-bars">${bars}</div><div class="rg-axis mono">${axis}</div></div>
    </div>
    <div class="rg-filters"><div class="rg-sev" id="rgSev" role="radiogroup" aria-label="Gravidade"></div><div class="rg-srcs" id="rgSrc"></div></div>
    <div class="rg-tools">${toggle('rgGroup', true, 'Agrupar repetidos')}${tip('Mensagens iguais viram uma linha só, com quantas vezes aconteceram.')}
      <select id="rgPer" class="rg-per" aria-label="Período"><option value="all">Tudo carregado</option><option value="24">Últimas 24 h</option><option value="168">Últimos 7 dias</option></select>
      <div class="search rg-q">${ic('search')}<input id="rgQ" type="search" placeholder="Buscar no registro" aria-label="Buscar no registro"></div></div>
  </section>
  <section class="card k-card rg-listc"><div class="rg-lh"><span class="mono" id="rgDay"></span><span id="rgInfo"></span></div><div id="rgList"></div>
    <div class="rg-more"><button class="btn ghost" id="rgMore">${ic('k-down')}Carregar dias anteriores</button></div></section>`;

  const filtered = () => {
    const since = st.period === 'all' ? 0 : Date.now() - Number(st.period) * 36e5;
    const qq = st.q.toLowerCase();
    return rows.filter((e) => (!since || new Date(e.at).getTime() >= since) && (!st.src || e.source === st.src) && (!qq || `${e.message} ${regSrc(e.source)}`.toLowerCase().includes(qq)));
  };
  const paint = () => {
    const base = filtered();
    const n = { all: base.length, error: 0, warn: 0, info: 0 };
    base.forEach((e) => { n[e.level in n ? e.level : 'info']++; });
    $('#rgSev').innerHTML = [['all', 'Tudo'], ['error', 'Erros'], ['warn', 'Avisos'], ['info', 'Info']].map(([k, l]) => `<button type="button" role="radio" aria-checked="${st.lv === k}" class="${st.lv === k ? 'on' : ''} ${k}" data-lv="${k}">${k !== 'all' ? '<i></i>' : ''}${l}<span class="mono">${num(n[k])}</span></button>`).join('');
    const srcs = [...new Set(rows.map((e) => e.source))].sort((a, b) => regSrc(a).localeCompare(regSrc(b)));
    $('#rgSrc').innerHTML = srcs.map((s) => `<button type="button" class="rg-chip${st.src === s ? ' on' : ''}" data-src="${esc(s)}" aria-pressed="${st.src === s}">${esc(regSrc(s))}</button>`).join('');
    const list = base.filter((e) => st.lv === 'all' || e.level === st.lv);
    const groups = [];
    const byKey = new Map();
    for (const e of list) {
      const k = st.group ? `${e.level}|${e.source}|${e.message}` : `#${e.id}`;
      let g = byKey.get(k); if (!g) { g = { key: k, items: [] }; byKey.set(k, g); groups.push(g); }
      g.items.push(e);
    }
    const rank = (g) => (g.items[0].level === 'error' ? 0 : g.items[0].level === 'warn' ? 1 : 2);
    groups.sort((a, b) => rank(a) - rank(b) || b.items[0].id - a.items[0].id);
    $('#rgInfo').innerHTML = `Problemas primeiro · mostrando <b>${num(groups.length)}</b> ${groups.length === 1 ? 'grupo' : 'grupos'} de ${num(list.length)} evento${list.length === 1 ? '' : 's'}`;
    const oldest = rows.at(-1);
    $('#rgDay').textContent = oldest ? `desde ${when(oldest.at)}` : '';
    $('#rgList').innerHTML = groups.length ? groups.map((g) => {
      const e = g.items[0], h = regHuman(e), lv = e.level === 'error' ? 'err' : e.level === 'warn' ? 'warn' : 'info';
      const open = st.open.has(g.key), n = g.items.length, first = g.items.at(-1);
      const times = n > 1 ? `${n} vezes entre ${when(first.at)} e ${when(e.at)}` : `às ${when(e.at)}`;
      return `<div class="rg-item ${lv}${open ? ' open' : ''}" data-g="${esc(g.key)}">
        <button type="button" class="rg-row" aria-expanded="${open}"><span class="rg-ico ${lv}">${ic(lv === 'err' ? 'error' : lv === 'warn' ? 'alert' : 'activity')}</span>
          <span class="rg-txt"><b>${esc(h.title)}${n > 1 ? `<em class="rg-n">${n}×</em>` : ''}</b>${h.sub ? `<small>${esc(h.sub)}</small>` : ''}<span class="rg-meta mono">${esc(regSrc(e.source))} · ${ago(e.at)}</span></span>
          <span class="rg-src">${esc(regSrc(e.source))}</span><span class="rg-when mono">${ago(e.at)}</span><span class="rg-car">${ic('k-down')}</span></button>
        ${open ? `<div class="rg-det">${h.fix ? `<div class="rg-fix"><b>${ic('k-bulb')}Como resolver</b><p>${esc(h.fix)}</p>${h.acts?.length ? `<div class="row">${h.acts.map(([l, href], i) => `<a class="btn ${i ? '' : 'primary'} sm" href="${href}">${i ? '' : ic('k-arrow')}${esc(l)}</a>`).join('')}</div>` : ''}</div>` : h.acts?.length ? `<div class="rg-fix plain"><div class="row">${h.acts.map(([l, href]) => `<a class="btn sm" href="${href}">${ic('k-arrow')}${esc(l)}</a>`).join('')}</div></div>` : ''}
          <div class="rg-tech"><div class="rg-tech-h"><b>${ic('k-code')}Detalhe técnico</b><button type="button" class="btn icon ghost sm" data-copy-raw aria-label="Copiar detalhe">${ic('copy')}</button></div><pre class="mono">${esc(e.message)}</pre><small>${ic('clock')}${esc(times)} · ${esc(regSrc(e.source))}</small></div></div>` : ''}
      </div>`;
    }).join('') : emptyState('k-list', rows.length ? 'Nada com esses filtros' : 'Nada registrado ainda', rows.length ? 'Troque a gravidade, a origem ou o período.' : 'O que o Kardume fizer na sua conta aparece aqui.');
    $('#rgMore').hidden = !more;
  };
  paint();
  $('#rgSev').onclick = (e) => { const b = e.target.closest('[data-lv]'); if (!b) return; st.lv = b.dataset.lv; paint(); };
  $('#rgSrc').onclick = (e) => { const b = e.target.closest('[data-src]'); if (!b) return; st.src = st.src === b.dataset.src ? '' : b.dataset.src; paint(); };
  $('#rgGroup').onchange = () => { st.group = $('#rgGroup').checked; st.open.clear(); paint(); };
  $('#rgPer').onchange = () => { st.period = $('#rgPer').value; paint(); };
  let qt; $('#rgQ').oninput = () => { clearTimeout(qt); qt = setTimeout(() => { st.q = $('#rgQ').value.trim(); paint(); }, 150); };
  $('#rgList').onclick = (e) => {
    const cp = e.target.closest('[data-copy-raw]');
    if (cp) { copy(cp.closest('.rg-tech').querySelector('pre').textContent); return; }
    const row = e.target.closest('.rg-row'); if (!row) return;
    const k = row.parentElement.dataset.g; st.open.has(k) ? st.open.delete(k) : st.open.add(k); paint();
  };
  $('#rgMore').onclick = (e) => run(e.currentTarget, async () => {
    const older = await api('GET', `/api/events?limit=300&before=${rows.at(-1).id}`);
    rows = rows.concat(older); more = older.length >= 300; paint();
    if (!older.length) toast('Não há eventos mais antigos');
  });
  $('#rgCsv').onclick = () => {
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const data = filtered().filter((e) => st.lv === 'all' || e.level === st.lv);
    const csv = ['quando;gravidade;origem;tipo;resumo;mensagem', ...data.map((e) => [new Date(e.at).toLocaleString('pt-BR'), { error: 'erro', warn: 'aviso' }[e.level] || 'info', regSrc(e.source), e.code || '', regHuman(e).title, e.message].map(q).join(';'))].join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' })); a.download = `registro-${today()}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
}
