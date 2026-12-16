// Kardume: tela "admin" (Clientes e planos: clientes, planos e preços, cobrança HubPay, servidor). Só o administrador do SaaS.
// Carregado depois de app.js, app-ui.js, app-ajustes.js (ícones k-* e peças k-*) e app-assinatura.js (FEATURES).
let AD_OPEN = null; // cliente cuja gaveta reabre depois de uma ação
let AD_PLANS = null; // rascunho do editor de planos (sobrevive à troca de plano no editor)
let AD_PLAN_SEL = 'pro';

const AD_STATE = { internal: ['info', 'Interno'], trial: ['warn', 'Teste'], paid: ['ok', 'Pago'], expired: ['err', 'Vencido'], blocked: ['err', 'Bloqueado'] };
const adDate = (d, y = true) => (d ? new Date(d).toLocaleDateString('pt-BR', y ? undefined : { day: '2-digit', month: '2-digit' }) : '—');
const adCap = (s) => (s ? String(s)[0].toUpperCase() + String(s).slice(1) : '');
const adInf = (n) => Number(n) >= 1e6;
const adPlanName = (o, id) => (id === 'trial' ? 'Teste grátis' : id === 'interno' ? 'Interno' : o.plans.find((p) => p.id === id)?.name || id);
const adLimits = (o, w) => (w.plan === 'interno' ? null : o.plans.find((p) => p.id === (w.plan === 'trial' ? 'pro' : w.plan)) || null);
const adShort = (n) => (adInf(n) ? '∞' : n >= 1000 ? `${num(n / 1000, n % 1000 ? 1 : 0)} mil` : num(n));
const adStatePill = (w) => {
  const [k, l] = AD_STATE[w.access?.state] || ['off', '—'];
  return pill(k, w.access?.days_left !== undefined && (w.access.state === 'paid' || w.access.state === 'trial') ? `${l} · ${w.access.days_left} dia${w.access.days_left === 1 ? '' : 's'}` : l);
};
// Barra de dias restantes (teste: 7 dias; pago: 30 ou 365)
const adDaysBar = (w) => {
  const a = w.access || {};
  if (a.state === 'internal') return '<div class="ad-days"><span class="ad-track"><i style="width:100%"></i></span><small class="mono">não vence</small></div>';
  if (a.state === 'blocked') return '<div class="ad-days"><span class="ad-track err"><i style="width:100%"></i></span><small class="mono">—</small></div>';
  const span = a.state === 'trial' ? 7 : (a.days_left || 0) > 31 ? 365 : 30;
  const pct = a.state === 'expired' ? 0 : Math.min(100, Math.max(4, ((a.days_left || 0) / span) * 100));
  return `<div class="ad-days"><span class="ad-track ${a.state === 'trial' ? 'warn' : a.state === 'expired' ? 'err' : ''}"><i style="width:${pct}%"></i></span><small class="mono">${a.until ? adDate(a.until, (a.days_left || 0) > 300) : '—'}</small></div>`;
};
const adMeter = (used, lim) => {
  if (lim === null || adInf(lim)) return `<span class="ad-m"><i style="width:3%"></i></span><span class="mono">${num(used)} / ∞</span>`;
  const pct = Math.min(100, (used / Math.max(1, lim)) * 100);
  return `<span class="ad-m ${pct >= 100 ? 'err' : pct >= 80 ? 'warn' : ''}"><i style="width:${Math.max(used ? 3 : 0, pct)}%"></i></span><span class="mono">${adShort(used)} / ${adShort(lim)}</span>`;
};

ROUTES.admin = async (arg) => {
  if (!ME.user.is_admin) { location.hash = 'painel'; return; }
  if (/^\d+$/.test(arg || '')) { AD_OPEN = Number(arg); arg = 'clientes'; }
  const tab = ['clientes', 'planos', 'cobranca', 'servidor'].includes(arg) ? arg : 'clientes';
  const [o, bill, sv] = await Promise.all([api('GET', '/api/admin/overview'), api('GET', '/api/admin/billing'), api('GET', '/api/admin/server').catch(() => null)]);
  const t = o.totals;
  const paid = o.workspaces.filter((w) => w.access.state === 'paid');
  const byPlan = o.plans.map((p) => ({ p, n: paid.filter((w) => w.plan === p.id).length, v: paid.filter((w) => w.plan === p.id).length * (p.price || 0) }));
  const internos = o.workspaces.filter((w) => w.plan === 'interno').length;
  const ending = o.workspaces.filter((w) => w.access.state === 'trial' && w.access.days_left <= 2).length;
  const svIssues = adServerItems(sv).filter((x) => x.attn).length;
  const mrrBar = t.mrr ? `<div class="ad-split">${byPlan.filter((x) => x.v).map((x, i) => `<i class="s${i}" style="flex:${x.v}" title="${esc(x.p.name)}: ${money(x.v)}"></i>`).join('')}</div><div class="ad-leg">${byPlan.map((x, i) => `<span><i class="s${i}"></i>${esc(x.p.name)} ${x.n}</span>`).join('')}</div>` : '<div class="h">nenhuma assinatura paga ainda</div>';

  view().innerHTML = `<div class="head"><div class="eyebrow">${ic('shield')}Administração</div><h1>Clientes e planos</h1><span class="push ad-only">${ic('lock')}Só você vê esta área</span></div>
  <div class="kpis ad-kpis">
    <div class="kpi hero"><div class="l">${ic('coins')}Receita mensal${tip('Soma do preço mensal do plano de cada cliente com pagamento em dia. Quem pagou o ano entra pelo preço mensal do plano.')}</div><div class="v">${money(t.mrr)}</div><div class="h">${num(t.paying)} assinatura${t.paying === 1 ? '' : 's'} paga${t.paying === 1 ? '' : 's'} e ativa${t.paying === 1 ? '' : 's'}</div>${mrrBar}</div>
    <div class="kpi"><div class="l">${ic('users')}Clientes</div><div class="v">${num(t.clients)}</div><div class="h">${internos ? `e ${internos} espaço${internos === 1 ? '' : 's'} interno${internos === 1 ? '' : 's'}` : 'todos os espaços'}</div></div>
    <div class="kpi"><div class="l">${ic('check')}Pagantes</div><div class="v ok">${num(t.paying)}</div><div class="h">${t.clients ? `${Math.round((t.paying / t.clients) * 100)}% dos clientes` : '—'}</div></div>
    <div class="kpi"><div class="l">${ic('clock')}Em teste</div><div class="v">${num(t.trial)}</div><div class="h">${ending ? `${ending} termina${ending === 1 ? '' : 'm'} em até 2 dias` : 'nenhum acabando'}</div></div>
    <div class="kpi"><div class="l">${ic('alert')}Vencidos</div><div class="v ${t.expired ? 'err' : ''}">${num(t.expired)}</div><div class="h">${t.expired ? 'precisam renovar' : 'nenhum agora'}</div></div>
  </div>
  <div class="ad-tabs" role="tablist">${[['clientes', 'users', 'Clientes', o.workspaces.length], ['planos', 'k-card', 'Planos e preços'], ['cobranca', 'coins', 'Cobrança HubPay', (bill.charges || []).length], ['servidor', 'k-server', 'Servidor', svIssues || undefined]]
    .map(([k, i, l, n]) => `<button role="tab" aria-selected="${tab === k}" data-tab="${k}" class="${tab === k ? 'on' : ''}">${ic(i)}${l}${n !== undefined ? `<span class="count${k === 'servidor' ? ' warn' : ''}">${n}</span>` : ''}</button>`).join('')}</div>
  <div id="atab"></div>`;
  $$('[data-tab]').forEach((b) => (b.onclick = () => { location.hash = `admin/${b.dataset.tab}`; }));
  const el = $('#atab');
  if (tab === 'clientes') adClientes(el, o, bill);
  else if (tab === 'planos') adPlanos(el, o, bill);
  else if (tab === 'cobranca') adCobranca(el, bill);
  else adServidor(el, sv);
};

/* ---------------- Clientes ---------------- */
const AD_FILTERS = [['all', 'Todos', () => true], ['paid', 'Pagos', (w) => w.access.state === 'paid'], ['trial', 'Em teste', (w) => w.access.state === 'trial'],
  ['expired', 'Vencidos', (w) => w.access.state === 'expired'], ['blocked', 'Bloqueados', (w) => w.access.state === 'blocked'], ['internal', 'Interno', (w) => w.access.state === 'internal']];
const AD_VIEW = { f: 'all', q: '', sort: 'new' };

function adClientes(el, o, bill) {
  const planOpts = (cur) => ['trial', ...o.plans.map((p) => p.id), 'interno'].map((id) => `<option value="${id}" ${cur === id ? 'selected' : ''}>${esc(adPlanName(o, id))}</option>`).join('');
  const who = (w) => (w.users || [])[0] || {};
  const lastLogin = (w) => (w.users || []).reduce((m, u) => (u.last_login_at && (!m || u.last_login_at > m) ? u.last_login_at : m), null);
  const menu = (w) => { const u = who(w); return `<details class="menu ad-menu"><summary class="btn sm ghost icon" aria-label="Mais ações para ${esc(w.name)}">${ic('k-more')}</summary><div>
      <button data-act="ext7" data-w="${w.id}">${ic('plus')}Somar 7 dias</button>
      ${u.id ? `<button data-act="rl" data-u="${u.id}" data-email="${esc(u.email)}">${ic('link')}Link para nova senha</button><button data-act="pw" data-u="${u.id}" data-email="${esc(u.email)}">${ic('k-key')}Gerar nova senha</button>` : ''}
      <hr><button data-act="block" data-w="${w.id}">${ic(w.status === 'blocked' ? 'check' : 'lock')}${w.status === 'blocked' ? 'Desbloquear' : 'Bloquear'}</button>
      <button class="danger" data-act="end" data-w="${w.id}">${ic('x')}Encerrar acesso agora</button></div></details>`; };
  const planSel = (w) => `<span class="ad-plan p-${esc(w.plan)}"><i></i><select data-plan="${w.id}" aria-label="Plano de ${esc(w.name)}">${planOpts(w.plan)}</select></span>`;
  const usage = (w) => { const L = adLimits(o, w); return `<div class="ad-use"><span>contas</span>${adMeter(w.accounts, L ? L.accounts : null)}<span>catálogos</span>${adMeter(w.catalogs, L ? L.catalogs : null)}<span>produtos</span>${adMeter(w.products, L ? L.products : null)}</div>`; };
  const acts = (w) => `<button class="btn sm" data-act="ext" data-w="${w.id}">+30 dias</button><button class="btn sm ghost" data-act="enter" data-w="${w.id}">${ic('eye')}Entrar</button>`;

  el.innerHTML = `<div class="ad-tool">
      <div class="search">${ic('search')}<input id="cq" type="search" placeholder="Buscar cliente ou e-mail" aria-label="Buscar cliente ou e-mail" value="${esc(AD_VIEW.q)}"></div>
      <div class="ad-chips" id="cf" role="radiogroup" aria-label="Situação">${AD_FILTERS.map(([k, l, f]) => `<button type="button" role="radio" aria-checked="${AD_VIEW.f === k}" class="rg-chip${AD_VIEW.f === k ? ' on' : ''}" data-f="${k}">${l} <span class="mono">${o.workspaces.filter(f).length}</span></button>`).join('')}</div>
      <span class="ad-tool-r"><select id="cs" class="ad-sort" aria-label="Ordenar"><option value="new">Mais recentes</option><option value="old">Mais antigos</option><option value="name">Nome A–Z</option><option value="end">Acaba antes</option></select>
      <button class="btn" id="cCsv" title="Baixa os clientes do filtro e da busca atuais">${ic('download')}CSV</button></span>
    </div>
    <div class="card ad-tablec"><table class="ad-table"><thead><tr><th>Cliente</th><th>Plano</th><th>Situação${tip('Pago ou em teste, com quantos dias faltam e a data final do acesso.')}</th><th>Uso do plano${tip('Uso de cada cliente contra o limite do plano. Amarelo a partir de 80%, vermelho no limite.')}</th><th>Criado</th><th class="n">Ações</th></tr></thead>
      <tbody id="ctb">${o.workspaces.map((w) => { const u = who(w), ll = lastLogin(w); return `<tr data-w="${w.id}">
        <td><div class="who-c"><span class="avatar sm">${esc(initials(w.name))}</span><div><b>${esc(w.name)}</b><small>${esc(u.email || '—')}</small></div></div></td>
        <td>${planSel(w)}</td><td><div class="ad-st">${adStatePill(w)}${adDaysBar(w)}</div></td><td>${usage(w)}</td>
        <td class="small"><span class="mono">${adDate(w.created_at)}</span><small class="ad-sub">${ll ? `entrou ${ago(ll)}` : 'nunca entrou'}</small></td>
        <td class="n"><div class="row end nowrap">${acts(w)}${menu(w)}</div></td></tr>`; }).join('')}</tbody></table>
      <div class="ad-cards" id="ccards">${o.workspaces.map((w) => `<div class="ad-card" data-w="${w.id}"><div class="ad-card-h"><span class="avatar sm">${esc(initials(w.name))}</span><div><b>${esc(w.name)}</b><small>${esc(who(w).email || '—')}</small></div>${menu(w)}</div>
        <div class="ad-card-m"><span class="ad-chipp">${esc(adPlanName(o, w.plan))}</span>${adStatePill(w)}<small class="mono">${w.access.until ? `até ${adDate(w.access.until, false)}` : ''}</small></div><div class="ad-card-a">${acts(w)}</div></div>`).join('')}</div>
      <div class="ad-foot"><span id="cn"></span><span class="muted">clique numa linha para ver o cliente inteiro</span></div></div>`;
  $('#cs').value = AD_VIEW.sort;

  const ws = new Map(o.workspaces.map((w) => [w.id, w]));
  const apply = () => {
    const f = AD_FILTERS.find(([k]) => k === AD_VIEW.f)[2], v = AD_VIEW.q.toLowerCase();
    const match = (w) => f(w) && (!v || `${w.name} ${(w.users || []).map((x) => x.email).join(' ')}`.toLowerCase().includes(v));
    const key = { new: (w) => -new Date(w.created_at), old: (w) => +new Date(w.created_at), name: (w) => w.name.toLowerCase(), end: (w) => (w.access.until ? +new Date(w.access.until) : Infinity) }[AD_VIEW.sort];
    const order = [...o.workspaces].sort((a, b) => { const x = key(a), y = key(b); return x < y ? -1 : x > y ? 1 : 0; });
    let n = 0;
    for (const host of [$('#ctb'), $('#ccards')]) order.forEach((w) => { const r = host.querySelector(`[data-w="${w.id}"]`); const show = match(w); r.hidden = !show; host.append(r); });
    n = o.workspaces.filter(match).length;
    $('#cn').textContent = `Mostrando ${n} de ${o.workspaces.length}`;
  };
  apply();
  $('#cq').oninput = () => { AD_VIEW.q = $('#cq').value.trim(); apply(); };
  $('#cf').onclick = (e) => { const b = e.target.closest('[data-f]'); if (!b) return; AD_VIEW.f = b.dataset.f; $$('#cf [data-f]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); }); apply(); };
  $('#cs').onchange = () => { AD_VIEW.sort = $('#cs').value; apply(); };
  $('#cCsv').onclick = () => {
    const rows = $$('#ctb tr[data-w]').filter((r) => !r.hidden).map((r) => ws.get(Number(r.dataset.w)));
    const price = (w) => (w.access.state === 'paid' ? o.plans.find((p) => p.id === w.plan)?.price || 0 : 0);
    const st = (w) => (AD_STATE[w.access?.state] || ['', '—'])[1];
    const qv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const d = (x) => (x ? new Date(x).toLocaleDateString('pt-BR') : '');
    const csv = [['cliente', 'e-mail', 'pessoas', 'plano', 'situação', 'dias restantes', 'acesso até', 'contas ativas', 'catálogos', 'produtos', 'lotes', 'criado em', 'último acesso', 'receita mensal'].join(';'),
      ...rows.map((w) => [w.name, (w.users || []).map((u) => u.email).join(', '), (w.users || []).length, adPlanName(o, w.plan), st(w), w.access.days_left ?? '', d(w.access.until), w.accounts, w.catalogs, w.products, w.batches,
        d(w.created_at), d(lastLogin(w)), price(w).toFixed(2).replace('.', ',')].map(qv).join(';'))].join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8' })); a.download = `clientes-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast(`${rows.length} cliente${rows.length === 1 ? '' : 's'} exportado${rows.length === 1 ? '' : 's'}`);
  };

  // Ações (tabela, cartões e gaveta usam os mesmos data-act)
  const act = (root) => (e) => {
    const b = e.target.closest('[data-act]');
    if (b) { e.stopPropagation(); b.closest('details')?.removeAttribute('open'); return adAction(b, ws, o); }
    if (e.target.closest('select, details, a, button, input')) return;
    const row = e.target.closest('[data-w]'); if (row && root.contains(row)) adDrawer(ws.get(Number(row.dataset.w)), o, bill);
  };
  $('#ctb').onclick = act($('#ctb')); $('#ccards').onclick = act($('#ccards'));
  $$('[data-plan]', el).forEach((s) => (s.onchange = async () => {
    const w = ws.get(Number(s.dataset.plan)), prev = w.plan;
    await run(null, async () => {
      await api('PATCH', `/api/admin/workspaces/${w.id}`, { plan: s.value });
      toastUndo(`${w.name}: plano ${adPlanName(o, s.value)}`, async () => { await api('PATCH', `/api/admin/workspaces/${w.id}`, { plan: prev }); route(); });
      route();
    });
  }));
  adMenus();
  if (AD_OPEN && ws.get(AD_OPEN)) { const id = AD_OPEN; AD_OPEN = null; adDrawer(ws.get(id), o, bill); } else AD_OPEN = null;
}

// Só um menu ⋯ aberto por vez; clique fora fecha
function adMenus() {
  if (adMenus.on) return; adMenus.on = true;
  document.addEventListener('click', (e) => { $$('details.ad-menu[open]').forEach((d) => { if (!d.contains(e.target)) d.removeAttribute('open'); }); });
  document.addEventListener('toggle', (e) => { if (e.target.matches?.('details.ad-menu') && e.target.open) $$('details.ad-menu[open]').forEach((d) => d !== e.target && d.removeAttribute('open')); }, true);
}

async function adAction(b, ws, o) {
  const w = ws.get(Number(b.dataset.w)), a = b.dataset.act;
  const patch = (body, msg) => run(b.matches('.btn') ? b : null, async () => { await api('PATCH', `/api/admin/workspaces/${w.id}`, body); toast(msg); if ($('dialog.drawer[open]')) AD_OPEN = w.id; route(); });
  if (a === 'ext') return patch({ extend_days: 30 }, `${w.name}: +30 dias`);
  if (a === 'ext7') return patch({ extend_days: 7 }, `${w.name}: +7 dias`);
  if (a === 'end') { if (await confirmBox(`Encerrar o acesso de ${esc(w.name)}?`, 'O acesso termina agora. Os dados continuam guardados e voltam quando o cliente pagar ou você somar dias.', 'Encerrar acesso', true)) patch({ end_now: true }, `${w.name}: acesso encerrado`); return; }
  if (a === 'block') {
    const on = w.status !== 'blocked';
    if (on && !(await confirmBox(`Bloquear ${esc(w.name)}?`, 'Ninguém desse cliente consegue entrar até você desbloquear. A regra automática e as subidas param.', 'Bloquear', true))) return;
    return patch({ status: on ? 'blocked' : 'active' }, on ? `${w.name}: bloqueado` : `${w.name}: desbloqueado`);
  }
  if (a === 'enter') {
    if (!(await confirmBox(`Entrar no console de ${esc(w.name)}?`, 'Você passa a ver e mexer no espaço deste cliente. Uma barra no rodapé leva de volta ao seu.', 'Entrar'))) return;
    return run(null, async () => { await api('POST', `/api/admin/workspaces/${w.id}/enter`); location.hash = 'painel'; location.reload(); });
  }
  if (a === 'rl') return run(null, async () => {
    const r = await api('POST', `/api/admin/users/${b.dataset.u}/reset-link`);
    modal('Link para nova senha', `<p class="muted">Envie a <b>${esc(b.dataset.email)}</b>. A pessoa cria a senha que quiser; o link vale ${r.minutes} minutos e só uma vez.</p><div class="k-linkbox">${ic('link')}<span class="mono">${esc(r.link)}</span><button class="btn sm primary" id="crl">${ic('copy')}Copiar</button></div>`, '', (d) => { $('#crl', d).onclick = () => copy(r.link); });
  });
  if (a === 'pw') {
    if (!(await confirmBox('Gerar uma senha nova?', `A senha atual de ${esc(b.dataset.email)} para de funcionar e a pessoa sai dos aparelhos.`, 'Gerar senha', true))) return;
    return run(null, async () => {
      const r = await api('POST', `/api/admin/users/${b.dataset.u}/password`);
      modal('Senha nova', `<p class="muted">Envie a <b>${esc(b.dataset.email)}</b>. Ela pode trocar em Ajustes › Segurança.</p><div class="k-linkbox">${ic('k-key')}<span class="mono">${esc(r.password)}</span><button class="btn sm primary" id="cpw">${ic('copy')}Copiar</button></div>`, '', (d) => { $('#cpw', d).onclick = () => copy(r.password); });
    });
  }
}

function adDrawer(w, o, bill) {
  if (!w) return;
  const L = adLimits(o, w), a = w.access || {};
  const pays = (bill.charges || []).filter((c) => c.workspace_id === w.id);
  const chTag = (st) => ({ paid: pill('ok', 'pago'), pending: pill('warn', 'aguardando'), expired: pill('off', 'venceu'), refunded: pill('err', 'reembolsado'), failed: pill('err', 'falhou'), creating: pill('off', 'criando') }[st] || pill('off', esc(st)));
  const use = (l, used, lim) => `<span>${l}</span>${adMeter(used, lim)}`;
  const firstUser = (w.users || [])[0];
  const html = `<div class="ad-dw">
    <div class="ad-dw-who"><span class="avatar">${esc(initials(w.name))}</span><div><b>${esc(w.name)}</b><small>${esc(firstUser?.email || '—')} · criado ${adDate(w.created_at)}</small></div></div>
    <div class="k-sub">Acesso${tip('Somar dias estende a partir de hoje ou do fim atual, o que for mais tarde. Encerrar corta o acesso agora sem apagar nada.')}</div>
    <div class="ad-box"><div class="ad-box-h">${adStatePill(w)}<span class="mono muted">${a.until ? `até ${adDate(a.until)}` : a.state === 'internal' ? 'não vence' : ''}</span></div>${adDaysBar(w).replace('<small', '<small hidden')}
      <div class="row"><button class="btn sm" data-act="ext7" data-w="${w.id}">+7 dias</button><button class="btn sm" data-act="ext" data-w="${w.id}">+30 dias</button><button class="btn sm danger push" data-act="end" data-w="${w.id}">Encerrar agora</button></div></div>
    <div class="k-sub">Plano${tip('Trocar o plano muda os limites na hora. Não cobra nem devolve nada.')}</div>
    ${seg('dwPlan', ['trial', ...o.plans.map((p) => p.id), 'interno'].map((id) => [id, id === 'trial' ? 'Teste' : esc(adPlanName(o, id))]), w.plan)}
    <div class="k-sub">Uso do plano${L ? ` ${esc(L.name)}` : ''}</div>
    <div class="ad-use big">${use('Contas ativas', w.accounts, L ? L.accounts : null)}${use('Catálogos', w.catalogs, L ? L.catalogs : null)}${use('Produtos', w.products, L ? L.products : null)}</div>
    <div class="k-sub">Pessoas com acesso</div>
    <div class="ad-people">${(w.users || []).map((u) => `<div><span class="k-ico sm">${ic('k-user')}</span><div><b>${esc(u.email)}</b><small>${u.last_login_at ? `entrou ${ago(u.last_login_at)}` : 'nunca entrou'}</small></div>
      <button class="btn sm" data-act="rl" data-w="${w.id}" data-u="${u.id}" data-email="${esc(u.email)}">${ic('link')}Link de senha</button><button class="btn sm icon ghost" data-act="pw" data-w="${w.id}" data-u="${u.id}" data-email="${esc(u.email)}" aria-label="Gerar nova senha" title="Gerar nova senha">${ic('k-key')}</button></div>`).join('') || '<p class="muted small">Ninguém ainda.</p>'}</div>
    <div class="k-sub ad-sp">Pagamentos pela HubPay<a class="small" href="#admin/cobranca">ver todos</a></div>
    ${pays.length ? `<div class="ad-pays">${pays.slice(0, 8).map((c) => `<div><span class="mono muted">${when(c.created_at)}</span><span>${esc(adPlanName(o, c.plan))} · ${c.period === 'year' ? 'anual' : 'mensal'}</span>${chTag(c.status)}<b class="mono">${money(c.amount)}</b></div>`).join('')}</div>` : '<p class="muted small">Nenhum Pix gerado por este cliente.</p>'}
  </div>`;
  const foot = `<button class="btn" data-act="block" data-w="${w.id}">${ic(w.status === 'blocked' ? 'check' : 'lock')}${w.status === 'blocked' ? 'Desbloquear' : 'Bloquear'}</button><button class="btn primary" data-act="enter" data-w="${w.id}">${ic('eye')}Entrar no console dele</button>`;
  const ws = new Map(o.workspaces.map((x) => [x.id, x]));
  drawer('Cliente', html, foot, (d) => {
    d.classList.add('ad-drawer');
    $('.dlg-foot [data-x]', d)?.remove();
    d.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b) adAction(b, ws, o); });
    $('#dwPlan', d).addEventListener('change', () => run(null, async () => {
      const v = segValue($('#dwPlan', d)), prev = w.plan;
      await api('PATCH', `/api/admin/workspaces/${w.id}`, { plan: v });
      toastUndo(`${w.name}: plano ${adPlanName(o, v)}`, async () => { await api('PATCH', `/api/admin/workspaces/${w.id}`, { plan: prev }); route(); });
      AD_OPEN = w.id; d.close(); route();
    }));
  });
}

/* ---------------- Planos e preços ---------------- */
// Impacto de uma mudança no plano para quem já usa: preço (pagantes, próxima renovação, receita mensal), limites abaixo do uso
// e recursos que saem. Calculado com a lista de clientes e os Pix pagos (o período do último pagamento diz quem é anual).
function adImpact(o, bill, p, b) {
  const out = [];
  if (!b) return out;
  const payers = o.workspaces.filter((w) => w.access.state === 'paid' && w.plan === p.id);
  const users = o.workspaces.filter((w) => w.plan === p.id || (p.id === 'pro' && w.plan === 'trial'));
  const lastPaid = (w) => (bill?.charges || []).filter((c) => c.workspace_id === w.id && c.status === 'paid').sort((x, y) => new Date(y.paid_at || y.created_at) - new Date(x.paid_at || x.created_at))[0];
  const yearly = payers.filter((w) => lastPaid(w)?.period === 'year');
  const monthly = payers.length - yearly.length;
  const first = (list) => list.map((w) => w.access.until).filter(Boolean).sort()[0];
  const cl = (n) => `${n} cliente${n === 1 ? '' : 's'}`;
  if (Number(p.price) !== Number(b.price)) {
    const diff = (Number(p.price) - Number(b.price)) * payers.length;
    out.push(payers.length
      ? { k: 'price', html: `<b>${cl(payers.length)}</b> paga${payers.length === 1 ? '' : 'm'} o ${esc(b.name)} hoje${yearly.length ? ` (${yearly.length} no anual)` : ''}. Ninguém é cobrado agora: cada um mantém o que já pagou e ${monthly ? `a próxima renovação mensal sai por <b>${money(p.price)}</b> em vez de ${money(b.price)}${first(payers.filter((w) => !yearly.includes(w))) ? `, a primeira em ${adDate(first(payers.filter((w) => !yearly.includes(w))))}` : ''}` : 'a mudança vale na próxima renovação'}. Receita mensal: ${money(o.totals.mrr)} → <b>${money(o.totals.mrr + diff)}</b> (${diff >= 0 ? '+' : '−'}${money(Math.abs(diff))}).` }
      : { k: 'price', info: true, html: `Ninguém paga o ${esc(b.name)} hoje: o preço novo vale para as próximas assinaturas.` });
  }
  if (Number(p.price_year || 0) !== Number(b.price_year || 0) && yearly.length) out.push({ k: 'year', html: `<b>${cl(yearly.length)}</b> no anual: o preço anual novo (${money(p.price_year || 0)}) só vale quando renovarem${first(yearly) ? `, o primeiro em ${adDate(first(yearly))}` : ''}.` });
  for (const [k, l, what] of [['accounts', 'contas ativas', 'contas novas entram desligadas'], ['catalogs', 'catálogos', 'não criam catálogos novos'], ['products', 'produtos', 'não importam produtos novos']]) {
    if (adInf(p[k]) || Number(p[k]) >= Number(b[k])) continue;
    const over = users.filter((w) => Number(w[k]) > Number(p[k]));
    if (over.length) out.push({ k, html: `<b>${cl(over.length)}</b> já passa${over.length === 1 ? '' : 'm'} do novo limite de ${l} (${adShort(p[k])}). Nada é apagado, mas ${what} até ficarem abaixo dele.` });
  }
  for (const [k, l] of [['rules', 'a regra automática'], ['mcp', 'o conector do Claude']]) if (b[k] && !p[k] && users.length) out.push({ k, html: `<b>${cl(users.length)}</b> perde${users.length === 1 ? '' : 'm'} ${l} na hora.` });
  if (out.some((x) => x.k === 'price' || x.k === 'year') && (p.checkout_url || p.checkout_url_year)) out.push({ k: 'co', info: true, html: 'O link de checkout da HubPay tem preço próprio: mude também lá.' });
  return out;
}

function adPlanos(el, o, bill) {
  const saved = JSON.stringify(o.plans);
  if (!AD_PLANS || AD_PLANS.base !== saved) AD_PLANS = { base: saved, list: JSON.parse(saved) };
  const list = AD_PLANS.list;
  if (!list.find((p) => p.id === AD_PLAN_SEL)) AD_PLAN_SEL = list[0].id;
  const payers = (id) => o.workspaces.filter((w) => w.access.state === 'paid' && w.plan === id).length;
  const orig = (id) => JSON.parse(saved).find((p) => p.id === id);
  const ids = (s) => String(s || '').split(/[\s,;]+/).filter(Boolean);

  el.innerHTML = `<div class="ad-plans">
    <div class="ad-plist"><div class="k-cap">${list.length} planos</div><div id="pList"></div>
      <div class="ad-fixed">Teste grátis e Interno são fixos: 7 dias com os limites do Pro, e sem vencimento.</div></div>
    <div class="card k-card ad-editor" id="pEd"></div>
    <div class="ad-prevw"><div class="k-cap">Como o cliente vê${tip('Prévia do cartão do plano na tela de Assinatura, com o que está no editor agora.')}</div><div id="pPrev"></div></div>
  </div>
  <div class="ad-savebar" id="pBar" hidden><span class="k-dot"></span><span id="pMsg"></span><button class="btn ghost" id="pUndo">Descartar</button><button class="btn primary" id="savePlans">${ic('check')}Salvar planos</button></div>`;

  const paintList = () => {
    $('#pList').innerHTML = list.map((p) => `<button type="button" class="ad-pcard${p.id === AD_PLAN_SEL ? ' on' : ''}" data-pid="${p.id}"><span class="ad-pc-h"><b>${esc(p.name)}</b><span class="mono muted">${p.id}</span>${p.highlight ? '<span class="tag accent">destaque</span>' : ''}</span>
      <span class="ad-pc-p mono">${money(p.price)}<small>/mês</small></span><small>${adShort(p.accounts)} contas · ${adShort(p.catalogs)} catálogos · ${adShort(p.products)} produtos</small>
      <small class="ad-pc-n"><i></i>${payers(p.id)} cliente${payers(p.id) === 1 ? '' : 's'} pagante${payers(p.id) === 1 ? '' : 's'}</small></button>`).join('');
  };
  const paintPrev = () => {
    const p = list.find((x) => x.id === AD_PLAN_SEL);
    const feats = (typeof FEATURES === 'function' ? FEATURES(p) : []).filter((f) => !Array.isArray(f) || f[0]).map((f) => (Array.isArray(f) ? f[1] : f));
    $('#pPrev').innerHTML = `<div class="ad-pv${p.highlight ? ' hl' : ''}"><div class="ad-pv-h"><b>${esc(p.name)}</b>${p.highlight ? '<span class="tag accent">Mais escolhido</span>' : ''}</div><p>${esc(p.pitch || '')}</p>
      <div class="ad-pv-price"><small>R$</small><b>${num(p.price)}</b><small>/mês</small></div><small class="muted">${p.price_year ? `ou ${money(p.price_year)} por ano` : 'sem opção anual'}</small>
      <ul>${feats.map((f) => `<li>${ic('check')}${esc(f)}</li>`).join('')}</ul><span class="btn primary ad-pv-b">Assinar ${esc(p.name)} · Pix</span></div>`;
  };
  const dirtyMsg = () => {
    const ch = [];
    for (const p of list) { const b = orig(p.id); for (const k of Object.keys(p)) if (JSON.stringify(p[k]) !== JSON.stringify(b[k])) ch.push([p, k]); }
    $('#pBar').hidden = !ch.length;
    if (!ch.length) return;
    const lbl = { price: 'Preço mensal', price_year: 'Preço anual', accounts: 'Limite de contas', catalogs: 'Limite de catálogos', products: 'Limite de produtos', name: 'Nome', pitch: 'Frase', rules: 'Regra automática', mcp: 'Conector do Claude', highlight: 'Destaque' };
    const [p, k] = ch[0];
    $('#pMsg').textContent = `${lbl[k] || 'Checkout'} do ${p.name} mudou${ch.length > 1 ? ` (e mais ${ch.length - 1} alteraç${ch.length - 1 === 1 ? 'ão' : 'ões'})` : ''}.${/price/.test(ch.map((x) => x[1]).join()) ? ' Clientes que já pagaram não são afetados.' : ''}`;
  };
  const step = (k) => (k === 'products' ? 1000 : 1);
  const limit = (p, k, l, help) => `<div class="fld"><label>${l}${tip(help)}</label><div class="ad-step${adInf(p[k]) ? ' inf' : ''}"><div class="ad-num"><button type="button" data-dec="${k}" aria-label="Menos">${ic('k-minus')}</button><input data-k="${k}" type="number" min="0" step="${step(k)}" value="${adInf(p[k]) ? '' : p[k]}" ${adInf(p[k]) ? 'disabled placeholder="sem limite"' : ''} aria-label="${l}"><button type="button" data-inc="${k}" aria-label="Mais">${ic('plus')}</button></div><button type="button" class="ad-inf" data-inf="${k}" aria-pressed="${adInf(p[k])}" title="Sem limite">${ic('k-inf')}</button></div></div>`;
  const chipsIn = (k, p) => `<div class="ad-ids" data-ids="${k}">${ids(p[k]).map((x) => `<span class="chip" data-v="${esc(x)}">${esc(x)}<button type="button" class="chip-x" aria-label="Remover ${esc(x)}">${ic('x')}</button></span>`).join('')}<input placeholder="cole e aperte Enter" aria-label="Adicionar ID"></div>`;
  const yearInfo = (p) => (p.price && p.price_year ? (() => { const m = p.price_year / p.price, free = 12 - m; return `${ic('check')}Equivale a ${num(m, m % 1 ? 1 : 0)} meses${free > 0.05 ? ` · ${num(free, free % 1 ? 1 : 0)} ${free === 1 ? 'mês grátis' : 'meses grátis'}` : ''}`; })() : '');
  const paintEd = () => {
    const p = list.find((x) => x.id === AD_PLAN_SEL);
    $('#pEd').innerHTML = `<div class="ad-ed-h"><h2>Editar ${esc(p.name)} <span class="mono ad-id">${p.id}</span></h2><span class="muted small">${payers(p.id)} cliente${payers(p.id) === 1 ? '' : 's'} pagante${payers(p.id) === 1 ? '' : 's'} neste plano</span></div>
      <div class="k-grid">${field('Nome', `<input data-k="name" value="${esc(p.name)}">`)}${field('Frase', `<input data-k="pitch" value="${esc(p.pitch || '')}">`, 'Aparece embaixo do nome no cartão do plano.')}
      ${field('Preço mensal', `<div class="ad-money"><span>R$</span><input data-k="price" type="number" min="0" step="1" value="${p.price}"><span>/mês</span></div>`)}
      <div>${field('Preço anual', `<div class="ad-money"><span>R$</span><input data-k="price_year" type="number" min="0" step="1" value="${p.price_year || 0}"><span>/ano</span></div>`, 'Valor cobrado uma vez por 12 meses. O cálculo embaixo mostra o desconto que o cliente vê.')}<small class="ad-yr" id="pYr">${yearInfo(p)}</small></div></div>
      <div class="ad-impact" id="pImp" hidden></div>
      <div class="k-sub k-sep">Limites</div>
      <div class="ad-lims">${limit(p, 'accounts', 'Contas ativas', 'Contas de anúncio ligadas ao mesmo tempo. Contas novas acima do limite entram desligadas.')}${limit(p, 'catalogs', 'Catálogos', 'Quantos catálogos o cliente pode ter.')}${limit(p, 'products', 'Produtos', 'Soma dos produtos de todos os catálogos.')}</div>
      <div class="k-sub k-sep">Recursos</div>
      <div class="k-list ad-feats">${[['rules', 'Regra automática', 'Pausar e religar conjuntos sozinho pelo ROI.'], ['mcp', 'Conector do Claude', 'Link para o Claude operar o console.'], ['highlight', 'Destacar como mais escolhido', 'Mostra a etiqueta no cartão. Use em um plano só.']]
        .map(([k, l, h]) => `<div><span>${l}${tip(h)}</span>${toggle(`pf-${k}`, p[k], '').replace('<input', `<input data-k="${k}" aria-label="${l}"`)}</div>`).join('')}</div>
      <details class="k-test ad-co"${p.checkout_url || p.hubpay_ids || p.checkout_url_year || p.hubpay_ids_year ? ' open' : ''}><summary>${ic('link')}<b>Checkout da HubPay</b><span class="muted"> · opcional, para vender por link</span>${tip('Só para vender o plano por um link de checkout da HubPay. O Pix da tela de Assinatura não precisa disso. Cada pagamento aprovado com um destes IDs soma 30 dias (mensal) ou 365 dias (anual).')}${ic('k-down', 'k-car')}</summary>
        <div class="k-grid">${field('Link do checkout mensal', `<input data-k="checkout_url" type="url" value="${esc(p.checkout_url || '')}">`)}${field('IDs do produto ou oferta mensal', chipsIn('hubpay_ids', p), 'IDs que a HubPay manda no aviso de venda. Cole um e aperte Enter.')}
        ${field('Link do checkout anual', `<input data-k="checkout_url_year" type="url" value="${esc(p.checkout_url_year || '')}">`)}${field('IDs do produto ou oferta anual', chipsIn('hubpay_ids_year', p))}</div></details>`;
  };
  const paintImp = () => {
    const box = $('#pImp'); if (!box) return;
    const p = list.find((x) => x.id === AD_PLAN_SEL), it = adImpact(o, bill, p, orig(p.id));
    box.hidden = !it.length;
    box.innerHTML = it.length ? `<div class="ad-imp-h">${ic('alert')}<b>O que muda para quem já usa o ${esc(orig(p.id)?.name || p.name)}</b></div><ul>${it.map((x) => `<li>${x.html}</li>`).join('')}</ul>` : '';
  };
  const paint = () => { paintList(); paintEd(); paintPrev(); dirtyMsg(); paintImp(); };
  paint();
  const cur = () => list.find((x) => x.id === AD_PLAN_SEL);
  const soft = () => { paintList(); paintPrev(); dirtyMsg(); paintImp(); $('#pYr').innerHTML = yearInfo(cur()); };
  $('#pList').onclick = (e) => { const b = e.target.closest('[data-pid]'); if (!b) return; AD_PLAN_SEL = b.dataset.pid; paint(); };
  const ed = $('#pEd');
  ed.addEventListener('input', (e) => {
    const i = e.target.closest('[data-k]'); if (!i) return;
    const p = cur(), k = i.dataset.k;
    p[k] = i.type === 'checkbox' ? i.checked : i.type === 'number' ? Math.max(0, Number(i.value) || 0) : i.value;
    soft();
  });
  ed.addEventListener('change', (e) => { if (e.target.matches('input[type=checkbox][data-k]')) { cur()[e.target.dataset.k] = e.target.checked; soft(); } });
  ed.addEventListener('click', (e) => {
    const p = cur();
    const dec = e.target.closest('[data-dec]'), inc = e.target.closest('[data-inc]'), inf = e.target.closest('[data-inf]'), x = e.target.closest('.chip-x');
    if (dec || inc) { const k = (dec || inc).dataset[dec ? 'dec' : 'inc']; if (adInf(p[k])) return; p[k] = Math.max(0, (Number(p[k]) || 0) + (dec ? -step(k) : step(k))); ed.querySelector(`input[data-k="${k}"]`).value = p[k]; soft(); }
    if (inf) { const k = inf.dataset.inf; const b = orig(p.id)[k]; p[k] = adInf(p[k]) ? (adInf(b) ? 10 : b) : 1e6; paintEd(); soft(); }
    if (x) { const box = x.closest('[data-ids]'), k = box.dataset.ids; p[k] = ids(p[k]).filter((v) => v !== x.parentElement.dataset.v).join(', '); paintEd(); soft(); }
  });
  ed.addEventListener('keydown', (e) => {
    const i = e.target.closest('[data-ids] input'); if (!i) return;
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); const v = i.value.trim().replace(/,$/, ''); if (!v) return; const k = i.parentElement.dataset.ids, p = cur(); p[k] = [...new Set([...ids(p[k]), ...ids(v)])].join(', '); paintEd(); soft(); ed.querySelector(`[data-ids="${k}"] input`).focus(); }
    if (e.key === 'Backspace' && !i.value) { const k = i.parentElement.dataset.ids, p = cur(); p[k] = ids(p[k]).slice(0, -1).join(', '); paintEd(); soft(); ed.querySelector(`[data-ids="${k}"] input`).focus(); }
  });
  $('#pUndo').onclick = () => { AD_PLANS = null; adPlanos(el, o); };
  $('#savePlans').onclick = async (e) => {
    const b = e.currentTarget;
    const all = list.map((p) => [p, adImpact(o, bill, p, orig(p.id))]).filter(([, it]) => it.some((x) => !x.info));
    if (all.length && !(await confirmBox('Salvar com impacto em clientes?', all.map(([p, it]) => `<span class="ad-imp-l"><b>${esc(p.name)}</b>${it.map((x) => `<span>${x.html}</span>`).join('')}</span>`).join(''), 'Salvar planos'))) return;
    adSavePlans(b);
  };
  const adSavePlans = (btn) => run(btn, async () => {
    const out = await api('PUT', '/api/admin/plans', { plans: list });
    o.plans = out; AD_PLANS = null; toast('Planos salvos'); adPlanos(el, o, bill);
  });
}

/* ---------------- Cobrança HubPay ---------------- */
const AD_EV_ST = { approved: ['ok', 'aprovado'], paid: ['ok', 'aprovado'], completed: ['ok', 'aprovado'], refunded: ['err', 'reembolso'], chargeback: ['err', 'estorno'], canceled: ['off', 'cancelado'], cancelled: ['off', 'cancelado'], pending: ['warn', 'pendente'], waiting_payment: ['warn', 'aguardando'], expired: ['off', 'venceu'] };
const adEvSt = (s) => { const [k, l] = AD_EV_ST[s] || ['off', s || '—']; return pill(k, esc(l)); };
const AD_CH_F = { all: 'Todos', paid: 'Pagos', pending: 'Aguardando', bad: 'Com problema' };
let AD_CH = 'all';

function adCobranca(el, bill) {
  const hp = bill.hubpay || {};
  const charges = bill.charges || [], events = bill.events || [];
  const now = new Date(), mStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthPaid = charges.filter((c) => c.status === 'paid' && new Date(c.paid_at || c.created_at) >= mStart);
  const monthName = now.toLocaleDateString('pt-BR', { month: 'long' });
  const chTag = (st) => ({ paid: pill('ok', 'pago'), pending: pill('warn', 'aguardando Pix'), expired: pill('off', 'venceu'), refunded: pill('err', 'reembolsado'), failed: pill('err', 'falhou'), creating: pill('off', 'criando') }[st] || pill('off', esc(st)));
  const shortId = (s) => (s && s.length > 14 ? `${s.slice(0, 6)}…${s.slice(-4)}` : s);
  const hook = bill.webhook_url || '';
  const hookMasked = hook ? `${hook.slice(0, hook.lastIndexOf('/') + 1)}${'•'.repeat(12)}` : '';
  const recent = events.some((e) => Date.now() - new Date(e.received_at) < 30 * 864e5);
  const orphans = events.filter((e) => !e.workspace_id).length;
  const flow = [['k-card', 'Cliente escolhe o plano', 'na tela de Assinatura'], ['coins', 'HubPay gera o Pix', 'pela API, na hora'], ['check', 'Acesso liberado', 'sozinho, em segundos']];

  el.innerHTML = `<section class="card k-card">${kHead('k-key', 'Chave da API da HubPay', 'Crie a chave na HubPay em API e chaves › Nova chave, com a permissão Ler e criar cobranças. Ela é testada antes de salvar e fica guardada cifrada.', 'O cliente paga o plano por Pix na tela de Assinatura. Sem checkout e sem produto cadastrado.', hp.configured ? pill('ok', 'Ligada') : pill('warn', 'Falta a chave'))}
    <div class="k-flow">${flow.map(([i, t, d], n) => `${n ? `<span class="k-flow-a">${ic('k-arrow')}</span>` : ''}<div class="${n === 2 && hp.configured ? 'on' : ''}"><span class="k-ico sm">${ic(i)}</span><div><b>${t}</b><small>${d}</small></div></div>`).join('')}</div>
    ${hp.configured ? `<div class="ad-key">${ic('k-key')}<div><b>Chave salva</b><small>${hp.from_env ? 'definida no servidor' : hp.checked_at ? `conferida ${ago(hp.checked_at)}` : 'ainda não conferida'}</small></div><button class="btn" id="hptest">${ic('refresh')}Testar agora</button>${hp.from_env ? '' : `<button class="btn danger" id="hpdel">${ic('trash')}Remover</button>`}</div>` : ''}
    ${hp.from_env ? '' : `<div class="ad-keyin">${field(hp.configured ? 'Trocar a chave' : 'Chave secreta', `<div class="k-in"><input id="hpkey" type="password" autocomplete="off" class="mono" aria-label="Chave secreta da HubPay"></div>`, 'Começa com hp_live_ (ou hp_test_ para testes). A chave nunca volta para a tela depois de salva.')}<button class="btn primary" id="hpsave">${ic('check')}Testar e salvar</button></div>`}
  </section>

  <section class="card k-card ad-flush"><div class="ad-pad">${kHead('coins', 'Pix gerados pelo Kardume', 'Cada vez que um cliente escolhe um plano na Assinatura, o Kardume cria um Pix pela API e confere o pagamento sozinho.', `Recebido em ${monthName}: <b class="mono ok-t">${money(monthPaid.reduce((s, c) => s + Number(c.amount || 0), 0))}</b> em ${monthPaid.length} pagamento${monthPaid.length === 1 ? '' : 's'}`, seg('chF', Object.entries(AD_CH_F), AD_CH))}</div>
    <div id="chT"></div></section>

  <section class="card k-card">${kHead('k-bell', 'Aviso instantâneo da HubPay', 'Não é preciso: o Kardume confere o Pix sozinho. O aviso só faz o Kardume perguntar à HubPay na hora; nada é liberado pelo conteúdo do aviso.', 'Opcional · confirma o pagamento na hora, mesmo com a tela fechada.', recent ? pill('ok', 'Recebendo') : '')}
    <div class="k-linkbox">${ic('link')}<span class="mono">${esc(hookMasked)}</span><button class="btn sm primary" data-copy="${esc(hook)}">${ic('copy')}Copiar link</button></div>
    <div class="ad-hookn"><span>Na HubPay, marque só o evento <code class="mono">purchase.completed</code></span><span class="warn-t">${ic('alert')}Não mexa nos webhooks dos seus outros funis</span></div>
  </section>

  <section class="card k-card ad-flush"><div class="ad-pad">${kHead('wallet', 'Avisos recebidos da HubPay', 'Cada aviso de venda que chegou e o que o Kardume fez com ele.', orphans ? `${orphans} aviso${orphans === 1 ? '' : 's'} sem cliente correspondente: confira se o e-mail da compra é o mesmo do login.` : 'Todos os avisos acharam o cliente pelo e-mail.', `<div class="search">${ic('search')}<input id="evq" type="search" placeholder="Buscar por e-mail" aria-label="Buscar por e-mail"></div>`)}</div>
    ${events.length ? `<table class="ad-evt"><thead><tr><th>Quando</th><th>E-mail</th><th>Situação</th><th>Plano</th><th>Cliente</th><th>O que o Kardume fez</th><th></th></tr></thead><tbody>${events.map((e) => `<tr data-em="${esc((e.email || '').toLowerCase())}"><td class="mono small">${when(e.received_at)}</td><td class="small">${esc(e.email || '—')}</td><td>${adEvSt(e.status)}</td><td>${esc(adCap(e.plan) || '—')}${e.days ? ` · ${e.days}d` : ''}</td><td class="small">${esc(e.workspace || '—')}</td>
      <td class="small ${e.applied ? 'ok-t' : 'muted'}"><span class="ad-did">${ic(e.applied ? 'check' : 'info')}${esc(e.note || (e.applied ? 'aplicado' : '—'))}</span></td><td class="n"><button class="btn sm ghost" data-raw="${e.id}">Ver</button></td></tr>`).join('')}</tbody></table>`
    : `<div class="ad-pad">${emptyState('wallet', 'Nenhum aviso ainda', 'Quando a HubPay mandar o primeiro aviso de venda, ele aparece aqui com o que o Kardume fez.')}</div>`}
  </section>`;

  const paintCh = () => {
    const f = { all: () => true, paid: (c) => c.status === 'paid', pending: (c) => c.status === 'pending' || c.status === 'creating', bad: (c) => ['failed', 'refunded', 'expired'].includes(c.status) || c.error }[AD_CH];
    const rows = charges.filter(f);
    $('#chT').innerHTML = rows.length ? `<table class="ad-ch"><thead><tr><th>Criado</th><th>Cliente</th><th>Plano</th><th>Situação</th><th class="n">Valor</th><th class="n">ID na HubPay</th></tr></thead><tbody>${rows.map((c) => `<tr><td class="mono small">${when(c.created_at)}</td><td>${c.workspace_id ? `<a href="#admin/${c.workspace_id}">${esc(c.workspace)}</a>` : esc(c.workspace)}</td><td>${esc(adCap(c.plan))} · ${c.period === 'year' ? 'anual' : 'mensal'}</td><td>${chTag(c.status)}${c.error ? `<div class="small err-t ad-err">${esc(c.error)}</div>` : ''}</td><td class="n mono">${money(c.amount)}</td><td class="n">${c.hubpay_id ? `<span class="ad-cid"><span class="mono small">${esc(shortId(c.hubpay_id))}</span><button class="btn icon ghost sm" data-copy="${esc(c.hubpay_id)}" aria-label="Copiar ID">${ic('copy')}</button></span>` : '<span class="faint">—</span>'}</td></tr>`).join('')}</tbody></table>`
      : `<div class="ad-pad">${emptyState('coins', charges.length ? 'Nada neste filtro' : 'Nenhum Pix ainda', charges.length ? 'Troque o filtro para ver os outros.' : 'Quando um cliente escolher um plano, a cobrança aparece aqui.')}</div>`;
    $$('#chT [data-copy]').forEach((b) => (b.onclick = () => copy(b.dataset.copy)));
  };
  paintCh();
  $('#chF').addEventListener('change', () => { AD_CH = segValue($('#chF')); paintCh(); });
  $$('.k-linkbox [data-copy]', el).forEach((b) => (b.onclick = () => copy(b.dataset.copy)));
  $('#evq') && ($('#evq').oninput = () => { const v = $('#evq').value.trim().toLowerCase(); $$('tr[data-em]').forEach((r) => { r.hidden = v && !r.dataset.em.includes(v); }); });
  $('#hpsave') && ($('#hpsave').onclick = (e) => run(e.currentTarget, async () => { const k = $('#hpkey').value.trim(); if (!k) throw new Error('cole a chave'); await api('PUT', '/api/admin/hubpay', { api_key: k }); $('#hpkey').value = ''; toast('Chave da HubPay conferida e salva'); route(); }));
  $('#hptest') && ($('#hptest').onclick = (e) => run(e.currentTarget, async () => { await api('POST', '/api/admin/hubpay/test'); toast('HubPay respondeu: chave ok'); route(); }));
  $('#hpdel') && ($('#hpdel').onclick = async (e) => { const b = e.currentTarget; if (await confirmBox('Remover a chave da HubPay?', 'Os clientes não conseguem pagar até você cadastrar outra.', 'Remover chave', true)) run(b, async () => { await api('PUT', '/api/admin/hubpay', { api_key: '' }); toast('Chave removida'); route(); }); });
  $$('[data-raw]', el).forEach((b) => (b.onclick = () => run(null, async () => {
    const e = await api('GET', `/api/admin/billing/${b.dataset.raw}`);
    const row = (l, v) => `<div><span>${l}</span><b>${v}</b></div>`;
    drawer('Aviso da HubPay', `<div class="ad-sum">${row('Quando', esc(when(e.received_at)))}${row('E-mail', esc(e.email || '—'))}${row('Situação', adEvSt(e.status))}${e.amount ? row('Valor', money(e.amount)) : ''}${row('Plano', `${esc(e.plan || '—')}${e.days ? ` · ${e.days} dias` : ''}`)}${row('O que o Kardume fez', `<span class="${e.applied ? 'ok-t' : 'muted'}">${esc(e.note || '—')}</span>`)}</div>
      <details class="k-test"><summary>${ic('k-code')}<b>Conteúdo recebido</b>${ic('k-down', 'k-car')}</summary><pre class="raw">${esc(JSON.stringify(e.raw, null, 2))}</pre></details>`);
  })));
}

/* ---------------- Servidor ---------------- */
// Só nomes e estado: nenhuma variável tem o valor mostrado
function adServerItems(sv) {
  if (!sv) return [];
  const w = sv.worker || {}, age = w.seen_at ? (Date.now() - new Date(w.seen_at)) / 1000 : null;
  const workerOk = age !== null && age < 180;
  return [
    { icon: 'k-db', name: 'Banco de dados', ok: sv.db?.ok, attn: !sv.db?.ok, label: sv.db?.ok ? 'Conectado' : 'Sem resposta', desc: sv.db?.ok ? `Respondeu em ${sv.db.ms} ms.` : 'O painel não consegue ler nem gravar.', tip: 'DATABASE_URL nas variáveis do servidor.', fix: 'Confira DATABASE_URL e se o banco está no ar.' },
    { icon: 'activity', name: 'Worker', ok: workerOk, attn: !workerOk, label: workerOk ? 'Rodando' : age === null ? 'Ainda não visto' : 'Parado', desc: `${age === null ? 'Nunca deu sinal.' : `Visto ${ago(w.seen_at)}.`}${w.queue !== null && w.queue !== undefined ? ` ${num(w.queue)} ${w.queue === 1 ? 'item' : 'itens'} na fila.` : ''}`, tip: 'Processo que sobe a fila de lotes, lê o gasto, aplica a regra e manda os avisos. Dá sinal a cada minuto.', fix: 'Reinicie o serviço do worker (node worker.js) e veja os logs dele.' },
    { icon: 'k-mail', name: 'E-mail', ok: sv.mail, attn: !sv.mail, label: sv.mail ? 'Ligado' : 'Falta configurar', desc: sv.mail ? 'Boas-vindas, senha e avisos saem.' : 'Sem e-mail, os avisos e a troca de senha não saem.', tip: 'RESEND_API_KEY e MAIL_FROM nas variáveis do servidor.', fix: 'Defina RESEND_API_KEY e MAIL_FROM e publique de novo.' },
    { icon: 'coins', name: 'Pix pela HubPay', ok: sv.hubpay, attn: !sv.hubpay, label: sv.hubpay ? 'Ligado' : 'Falta a chave', desc: sv.hubpay ? 'Clientes pagam o plano na Assinatura.' : 'Clientes ainda não conseguem pagar.', tip: 'A chave fica na aba Cobrança HubPay (ou em HUBPAY_API_KEY).', fix: 'Cadastre a chave na aba Cobrança HubPay.', href: '#admin/cobranca' },
    { icon: 'k-send', name: 'Bot do Telegram', ok: sv.telegram, attn: !sv.telegram, label: sv.telegram ? 'Conectado' : 'Falta configurar', desc: sv.telegram ? 'Alertas saem para os grupos dos clientes.' : 'Sem o bot, os alertas não saem.', tip: 'TELEGRAM_BOT_TOKEN nas variáveis do servidor.', fix: 'Defina TELEGRAM_BOT_TOKEN nas variáveis do servidor e publique de novo.' },
    { icon: 'image', name: 'CDN de vídeos', ok: sv.cdn, attn: !sv.cdn, label: sv.cdn ? 'Conectado' : 'Falta configurar', desc: 'Importar a lista de vídeos da CDN.', tip: 'CDN_PASSWORD nas variáveis do servidor.', fix: 'Defina CDN_PASSWORD nas variáveis do servidor e publique de novo.' },
    { icon: 'massa', name: 'App do TikTok', ok: sv.tiktok?.ready, attn: !sv.tiktok?.ready, label: sv.tiktok?.ready ? 'Conectado' : 'Falta configurar', desc: 'Contas e campanhas pela API oficial.', tip: 'TIKTOK_APP_ID e TIKTOK_APP_SECRET nas variáveis do servidor.', fix: 'Defina TIKTOK_APP_ID e TIKTOK_APP_SECRET e publique de novo.' },
    { icon: 'k-globe', name: 'API em uso', ok: !sv.tiktok?.simulator, warn: sv.tiktok?.simulator, attn: false, label: sv.tiktok?.simulator ? 'Simulador' : 'TikTok', desc: sv.tiktok?.simulator ? 'Nada vai ao TikTok de verdade.' : 'Chamadas vão à API oficial.', tip: 'TIKTOK_API_BASE define o endereço. O simulador serve para testes.' },
  ];
}
function adServidor(el, sv) {
  if (!sv) { el.innerHTML = `<div class="card">${emptyState('k-server', 'Não deu para ler a situação do servidor', 'Tente de novo em alguns segundos.')}</div>`; return; }
  const items = adServerItems(sv), attn = items.filter((x) => x.attn).length;
  const qps = Number(sv.tiktok?.qps || 0), qmax = Math.max(40, qps);
  const cb = sv.callback || '';
  const card = (x) => `<div class="ad-sv${x.attn ? ' attn' : ''}"><div class="ad-sv-h">${ic(x.icon)}<b>${x.name}</b>${tip(x.tip)}</div>${pill(x.ok ? 'ok' : x.warn ? 'warn' : x.attn ? 'warn' : 'off', x.label)}<p>${esc(x.desc)}</p>
    ${x.attn && x.fix ? `<details class="ad-fix"><summary>Como resolver ${ic('chevron')}</summary><p>${esc(x.fix)}</p>${x.href ? `<a class="btn sm" href="${x.href}">Abrir</a>` : ''}</details>` : ''}</div>`;
  el.innerHTML = `<section class="card k-card">${kHead('k-server', 'Situação do servidor', 'Sobre o Kardume inteiro, não sobre a conta de quem está logado. Os nomes das variáveis ficam nas dicas; os valores nunca aparecem aqui.', attn ? `${attn} ${attn === 1 ? 'item pede' : 'itens pedem'} atenção.` : 'Tudo certo.', '<span class="ad-adm mono">só admin</span>')}
    <div class="ad-svg">${items.map(card).join('')}
      <div class="ad-sv"><div class="ad-sv-h">${ic('k-gauge')}<b>Limite de chamadas</b>${tip('TIKTOK_QPS: chamadas por segundo ao TikTok. Fique abaixo do aprovado para o app (começa em 10).')}<span class="mono ad-qps">${qps}/s</span></div>
        <div class="ad-qbar"><i style="width:${(qps / qmax) * 100}%"></i><b style="left:${(10 / qmax) * 100}%"></b></div><div class="ad-qax mono"><span>0</span><span>início: 10</span><span>${qmax}</span></div></div>
      <div class="ad-sv"><div class="ad-sv-h">${ic('link')}<b>Rota de retorno do app</b>${tip('Cadastre este endereço no app do TikTok, no campo de Redirect URL.')}<button class="btn icon ghost sm ad-cp" data-copy="${esc(cb)}" aria-label="Copiar rota">${ic('copy')}</button></div><p class="mono ad-cb">…${esc(cb.replace(/^https?:\/\/[^/]+/, ''))}</p></div>
      <div class="ad-sv"><div class="ad-sv-h">${ic('alert')}<b>Erros nas últimas 24 h</b>${tip('Soma dos erros do registro de todos os clientes.')}</div><span class="ad-big mono ${sv.errors_24h ? 'err-t' : ''}">${num(sv.errors_24h || 0)}</span><p>${sv.errors_24h ? 'Veja o registro de cada cliente em Ajustes › Registro.' : 'Nenhum erro.'}</p></div>
    </div></section>`;
  $$('[data-copy]', el).forEach((b) => (b.onclick = () => copy(b.dataset.copy)));
}
