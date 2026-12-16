// E-mails automáticos do Kardume (Resend).
//
// TEXTOS: todos os assuntos e textos ficam em TEXTOS, logo abaixo. Quando o produto estiver 100%
// (nome no portal do TikTok, preços finais, cobrança recorrente, novas funções), atualize aqui.
// Pendências conhecidas para revisar nessa hora estão em docs/emails.md.
//
// Envio: imediato em boas-vindas, senha e pagamento; o resto sai do worker (checkLifecycle) a cada 30 min.
// Cada aviso é registrado em email_log (cliente + tipo + referência), então nunca sai duas vezes no mesmo ciclo.
import { config } from '../config.js';
import { q, one, all, logEvent } from '../db.js';

const base = () => (process.env.RESEND_API_BASE || 'https://api.resend.com').replace(/\/$/, '');
export const mailReady = () => Boolean(config.mail.resendKey && config.mail.from);
const esc = (s) => String(s ?? '').replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const first = (name) => esc(String(name || '').trim().split(/\s+/)[0] || '');
const fmtDate = (d) => new Date(d).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
const app = (hash = '') => `${config.publicUrl}/app${hash ? `#${hash}` : ''}`;

// ---------------------------------------------------------------- TEXTOS
// Cada texto recebe { nome, empresa, plano, ate, dias, link } e devolve { assunto, titulo, corpo (HTML simples), botao, link, rodape? }.
export const TEXTOS = {
  boas_vindas: (v) => ({
    assunto: 'Bem-vindo ao Kardume: seus 7 dias começaram',
    titulo: `${v.nome ? `${v.nome}, seu` : 'Seu'} teste grátis começou`,
    corpo: `<p>Você tem <b>7 dias com tudo do plano Pro</b>, sem cartão, até <b>${v.ate}</b>.</p>
<p>Para a primeira subida em massa:</p>
<ol style="padding-left:18px;margin:0 0 4px">
<li>Conecte o TikTok (seus Business Centers e contas de anúncio).</li>
<li>Escolha as contas e envie seus vídeos para a Mídia.</li>
<li>Crie um modelo e suba o lote. Tudo nasce pausado: você confere antes de gastar.</li>
</ol>`,
    botao: 'Abrir o painel', link: app('painel'),
  }),
  teste_acaba: (v) => ({
    assunto: `Seu teste do Kardume acaba em ${v.dias} dia${v.dias === 1 ? '' : 's'}`,
    titulo: `Faltam ${v.dias} dia${v.dias === 1 ? '' : 's'} do seu teste`,
    corpo: `<p>O teste grátis de <b>${v.empresa}</b> termina em <b>${v.ate}</b>.</p>
<p>Para não parar a subida em massa, a leitura de gasto e a regra automática, escolha um plano. O pagamento é por Pix e libera na hora.</p>
<p>Suas contas, modelos, catálogos e lotes continuam guardados.</p>`,
    botao: 'Escolher plano', link: app('assinatura'),
  }),
  teste_acabou: (v) => ({
    assunto: 'Seu teste do Kardume terminou',
    titulo: 'Seu teste terminou',
    corpo: `<p>O teste grátis de <b>${v.empresa}</b> terminou em <b>${v.ate}</b>. A subida em massa, a leitura de gasto e a regra automática estão paradas.</p>
<p>Nada foi apagado: assine e tudo volta de onde parou.</p>`,
    botao: 'Assinar com Pix', link: app('assinatura'),
  }),
  pagamento_ok: (v) => ({
    assunto: `Pagamento confirmado: plano ${v.plano}`,
    titulo: 'Pagamento confirmado',
    corpo: `<p>Recebemos o pagamento de <b>${v.empresa}</b>. O plano <b>${v.plano}</b> está ativo até <b>${v.ate}</b>.</p>
<p>O recibo fica em Assinatura, no painel.</p>`,
    botao: 'Ver assinatura', link: app('assinatura'),
  }),
  plano_vence: (v) => ({
    assunto: `Seu plano do Kardume vence em ${v.dias} dia${v.dias === 1 ? '' : 's'}`,
    titulo: `Seu plano vence em ${v.dias} dia${v.dias === 1 ? '' : 's'}`,
    corpo: `<p>O plano <b>${v.plano}</b> de <b>${v.empresa}</b> vale até <b>${v.ate}</b>.</p>
<p>A renovação não é automática: pague o Pix de renovação para a subida em massa, o gasto e a regra automática não pararem. Os dias pagos se somam aos que ainda restam.</p>`,
    botao: 'Renovar com Pix', link: app('assinatura'),
  }),
  plano_venceu: (v) => ({
    assunto: 'Seu plano do Kardume venceu',
    titulo: 'Seu plano venceu',
    corpo: `<p>O plano <b>${v.plano}</b> de <b>${v.empresa}</b> venceu em <b>${v.ate}</b>. A subida em massa, a leitura de gasto e a regra automática estão paradas.</p>
<p>Nada foi apagado: renove e tudo volta de onde parou.</p>`,
    botao: 'Renovar com Pix', link: app('assinatura'),
  }),
  senha: (v) => ({
    assunto: 'Redefinir sua senha do Kardume',
    titulo: 'Redefinir sua senha',
    corpo: `<p>Recebemos um pedido para trocar a senha da conta <b>${v.email}</b>.</p>`,
    botao: 'Criar senha nova', link: v.link,
    rodape: `O link vale por ${v.minutos} minutos e só funciona uma vez. Se não foi você, ignore este e-mail: a senha atual continua valendo.`,
  }),
  // ---- Avisos de operação (cada cliente liga/desliga em Ajustes > E-mails de aviso)
  lote_pronto: (v) => ({
    assunto: v.erros ? `Lote "${v.lote}" pronto, com ${v.erros} erro${v.erros === 1 ? '' : 's'}` : `Lote "${v.lote}" pronto: ${v.anuncios} anúncios criados`,
    titulo: v.erros ? 'Seu lote terminou, com erros' : 'Seu lote está pronto',
    corpo: `<p>O lote <b>${v.lote}</b> terminou: <b>${v.campanhas} campanha${v.campanhas === 1 ? '' : 's'}</b> e <b>${v.anuncios} anúncio${v.anuncios === 1 ? '' : 's'}</b> criados em <b>${v.contas} conta${v.contas === 1 ? '' : 's'}</b>.</p>
${v.erros ? `<p><b style="color:#FA7F75">${v.erros} campanha${v.erros === 1 ? '' : 's'} não subiu${v.erros === 1 ? '' : 'ram'}.</b> No lote, o botão "Refazer erros" tenta de novo só essas.</p>` : ''}
<p>Tudo nasce pausado: revise e ative quando quiser começar a gastar.</p>`,
    botao: 'Abrir o lote', link: app(`lote/${v.id}`),
  }),
  regra: (v) => ({
    assunto: v.modo === 'act' ? `Regra automática: ${v.resumo}` : `Regra automática sugere: ${v.resumo}`,
    titulo: v.modo === 'act' ? 'A regra automática agiu' : 'A regra automática tem sugestões',
    corpo: `<p>${v.modo === 'act' ? 'Desde o último aviso, a regra mexeu nestes conjuntos:' : 'A regra está no modo aviso: ela não mexeu em nada, só sugere:'}</p>${v.tabela}`,
    botao: 'Ver no painel', link: app('painel'),
  }),
  conexao_caiu: (v) => ({
    assunto: 'Sua conexão com o TikTok caiu',
    titulo: 'Reconecte o TikTok',
    corpo: `<p>A conexão <b>${v.conexao}</b> parou de responder${v.desde ? ` desde <b>${v.desde}</b>` : ''}. Enquanto ela estiver fora, o Kardume não lê gasto, não sobe lotes e a regra automática não age nessas contas.</p>
<p>Normalmente é só autorizar de novo: abra Conexões e clique em Reconectar.</p>
<p style="color:#8A8A93;font-size:13px">Detalhe técnico: ${v.erro}</p>`,
    botao: 'Reconectar', link: app('conexoes'),
  }),
  catalogo: (v) => ({
    assunto: v.reprovados ? `Catálogo "${v.catalogo}": ${v.aprovados} disponíveis, ${v.reprovados} reprovados` : `Catálogo "${v.catalogo}" disponível no TikTok`,
    titulo: v.reprovados ? 'O TikTok terminou de analisar seu catálogo' : 'Seu catálogo está disponível no TikTok',
    corpo: `<p>O TikTok terminou a análise do catálogo <b>${v.catalogo}</b>: <b>${v.aprovados} produto${v.aprovados === 1 ? '' : 's'} disponíve${v.aprovados === 1 ? 'l' : 'is'}</b>${v.reprovados ? ` e <b style="color:#FA7F75">${v.reprovados} reprovado${v.reprovados === 1 ? '' : 's'}</b>` : ''}.</p>
${v.reprovados ? `<p>No catálogo, o filtro "Reprovados" mostra o motivo e a sugestão do TikTok para cada produto.${v.motivos ? '</p>' + v.motivos + '<p>' : ''}</p>` : '<p>Os produtos disponíveis já podem ir para anúncios de catálogo.</p>'}`,
    botao: 'Abrir o catálogo', link: app(`catalogos/${v.id}`),
  }),
  teste: (v) => ({
    assunto: 'Teste do Kardume: e-mails funcionando',
    titulo: 'Os e-mails do Kardume estão chegando',
    corpo: `<p>Oi${v.nome ? `, ${v.nome}` : ''}. Este é um e-mail de teste pedido em Ajustes. Se ele chegou, os avisos de lote, regra, conexão, catálogo e o resumo vão chegar também.</p>`,
    botao: 'Abrir os ajustes', link: `${config.publicUrl}/app#ajustes`,
  }),
  resumo: (v) => ({
    assunto: `Sua semana no TikTok Ads: ${v.gasto} gastos, ${v.receita} em vendas`,
    titulo: `Resumo da semana ${v.periodo}`,
    corpo: `${v.cards}${v.tabela}<p style="color:#8A8A93;font-size:13px">Vendas atribuídas por UTM. ROI = vendas ÷ gasto. Comparado com os 7 dias anteriores.</p>`,
    botao: 'Abrir o painel', link: app('painel'),
  }),
};
// Quantos dias antes do fim sai cada lembrete
export const LEMBRETE_DIAS = { teste: 2, plano: 3 };
// Avisos que o cliente pode desligar (Ajustes). Todos começam ligados.
export const AVISOS = {
  lote: 'Lote pronto (com ou sem erros)',
  regra: 'Regra automática pausou ou religou conjuntos (no máximo 1 por hora)',
  conexao: 'Conexão com o TikTok caiu (no máximo 1 por dia)',
  catalogo: 'Catálogo terminou a análise do TikTok (disponíveis e reprovados)',
  resumo: 'Resumo da semana, segunda de manhã',
};
export const RESUMO_HORA = 8; // segunda-feira, horário de Brasília
// ---------------------------------------------------------------- fim dos textos

// Layout escuro da direção 21, só com tabelas e estilos inline (funciona no Gmail, Outlook e celular).
export function render(t) {
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark light"><title>${esc(t.assunto)}</title></head>
<body style="margin:0;padding:0;background:#050505">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#050505;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<tr><td style="padding:0 4px 18px;font-size:17px;font-weight:600;color:#EDEDEF;letter-spacing:-.01em">
<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#C8FF4D;margin-right:8px;vertical-align:1px"></span>Kardume</td></tr>
<tr><td style="background:#0D0D0D;border:1px solid #222222;border-radius:14px;padding:28px 26px;color:#D4D4D8;font-size:15px;line-height:1.6">
<h1 style="margin:0 0 14px;font-size:22px;line-height:1.25;font-weight:600;color:#EDEDEF;letter-spacing:-.02em">${t.titulo}</h1>
${t.corpo}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0 4px"><tr><td style="background:#C8FF4D;border-radius:8px">
<a href="${esc(t.link)}" style="display:inline-block;padding:12px 22px;color:#050505;font-weight:600;font-size:15px;text-decoration:none">${esc(t.botao)} &rarr;</a></td></tr></table>
${t.rodape ? `<p style="margin:16px 0 0;color:#A1A1AA;font-size:13px">${esc(t.rodape)}</p>` : ''}
</td></tr>
<tr><td style="padding:16px 4px 0;color:#8A8A93;font-size:12px;line-height:1.5">${esc(config.company.name)}${config.company.cnpj && !config.company.cnpj.startsWith('[') ? ` · CNPJ ${esc(config.company.cnpj)}` : ''}<br>
E-mail automático sobre a sua conta no Kardume.${config.company.email ? ` Dúvidas: ${esc(config.company.email)}` : ''}</td></tr>
</table></td></tr></table></body></html>`;
  const text = `${t.titulo}\n\n${t.corpo.replace(/<li>/g, '- ').replace(/<[^>]+>/g, '').replace(/\n{2,}/g, '\n').trim()}\n\n${t.botao}: ${t.link}${t.rodape ? `\n\n${t.rodape}` : ''}`;
  return { html, text };
}

export async function sendMail(to, t) {
  if (!mailReady()) throw new Error('e-mail não configurado (RESEND_API_KEY e MAIL_FROM)');
  const { html, text } = render(t);
  const r = await fetch(`${base()}/emails`, {
    method: 'POST', headers: { authorization: `Bearer ${config.mail.resendKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: config.mail.from, to: Array.isArray(to) ? to : [to], subject: t.assunto, html, text, ...(config.company.email ? { reply_to: config.company.email } : {}) }),
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw new Error(`envio de e-mail falhou (${r.status})`);
}

const planName = (id) => ({ start: 'Start', pro: 'Pro', escala: 'Escala', trial: 'Pro (teste)', interno: 'Interno' }[id] || id);

// Manda um aviso para as pessoas de um cliente, uma vez por (tipo, ref). Devolve true se enviou.
export async function notify(workspaceId, kind, ref, vars = {}) {
  if (!mailReady()) return false;
  const w = await one('SELECT id, name, plan, trial_ends_at, paid_until FROM workspaces WHERE id=$1', [workspaceId]);
  if (!w) return false;
  const users = await all('SELECT email, name FROM users WHERE workspace_id=$1 ORDER BY id', [workspaceId]);
  if (!users.length) return false;
  const claimed = await one(`INSERT INTO email_log(workspace_id, kind, ref) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id`, [workspaceId, kind, String(ref)]);
  if (!claimed) return false;
  try {
    const t = TEXTOS[kind]({ nome: first(users[0].name), empresa: esc(w.name), plano: esc(planName(w.plan)), ...vars });
    await sendMail(users.map((u) => u.email), t);
    await q('UPDATE email_log SET sent_at=now() WHERE id=$1', [claimed.id]);
    return true;
  } catch (e) {
    await q('DELETE FROM email_log WHERE id=$1', [claimed.id]); // tenta de novo na próxima volta
    await logEvent('error', 'emails', `aviso "${kind}" para o cliente #${workspaceId}: ${e.message}`, 'emails.falhou', { kind });
    return false;
  }
}

const DAY = 864e5;
const daysLeft = (d) => Math.max(1, Math.ceil((new Date(d) - Date.now()) / DAY));

// Roda no worker. Só olha janelas curtas (não manda nada atrasado de semanas atrás).
export async function checkLifecycle() {
  if (!mailReady()) return 0;
  let sent = 0;
  const ws = await all(`SELECT id, plan, trial_ends_at, paid_until FROM workspaces WHERE status <> 'blocked' AND plan <> 'interno'`);
  for (const w of ws) {
    const paid = w.paid_until && new Date(w.paid_until) > new Date();
    if (w.plan === 'trial' && w.trial_ends_at && !paid) {
      const end = new Date(w.trial_ends_at), ref = end.toISOString().slice(0, 10), ate = fmtDate(end);
      const left = end - Date.now();
      if (left > 0 && left <= LEMBRETE_DIAS.teste * DAY) sent += await notify(w.id, 'teste_acaba', ref, { ate, dias: daysLeft(end) });
      else if (left <= 0 && left > -3 * DAY) sent += await notify(w.id, 'teste_acabou', ref, { ate });
    } else if (w.plan !== 'trial' && w.paid_until) {
      const end = new Date(w.paid_until), ref = end.toISOString().slice(0, 10), ate = fmtDate(end);
      const left = end - Date.now();
      if (left > 0 && left <= LEMBRETE_DIAS.plano * DAY) sent += await notify(w.id, 'plano_vence', ref, { ate, dias: daysLeft(end) });
      else if (left <= 0 && left > -3 * DAY) sent += await notify(w.id, 'plano_venceu', ref, { ate });
    }
  }
  if (sent) await logEvent('info', 'emails', `${sent} aviso(s) de teste/plano enviados`, 'emails.enviados', { sent });
  return sent;
}

export async function welcome(workspaceId) {
  const w = await one('SELECT trial_ends_at FROM workspaces WHERE id=$1', [workspaceId]);
  return notify(workspaceId, 'boas_vindas', 'inicio', { ate: w?.trial_ends_at ? fmtDate(w.trial_ends_at) : '' });
}

export async function paymentConfirmed(workspaceId) {
  const w = await one('SELECT paid_until FROM workspaces WHERE id=$1', [workspaceId]);
  if (!w?.paid_until) return false;
  return notify(workspaceId, 'pagamento_ok', new Date(w.paid_until).toISOString(), { ate: fmtDate(w.paid_until) });
}

// ---------------------------------------------------------------- avisos de operação
const brl = (n) => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const brDay = (d = new Date()) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }); // AAAA-MM-DD
const td = 'padding:8px 10px;border-top:1px solid #222222;font-size:13px';
const table = (head, rows) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #222222;border-radius:10px;border-collapse:separate;margin:6px 0 14px;color:#D4D4D8">
<tr>${head.map((h, i) => `<td style="padding:8px 10px;font-size:12px;color:#8A8A93;${i ? 'text-align:right' : ''}">${h}</td>`).join('')}</tr>
${rows.map((r) => `<tr>${r.map((c, i) => `<td style="${td};${i ? 'text-align:right;white-space:nowrap' : ''}">${c}</td>`).join('')}</tr>`).join('')}</table>`;

export async function emailPrefs(workspaceId) {
  const r = await one(`SELECT value FROM settings WHERE workspace_id=$1 AND key='emails'`, [workspaceId]);
  return Object.fromEntries(Object.keys(AVISOS).map((k) => [k, r?.value?.[k] !== false]));
}

// Lotes que terminaram nas últimas 48 h (cada lote avisa uma vez)
async function lotes(w) {
  const rows = await all(`SELECT b.id, b.name, count(*)::int AS campanhas, count(*) FILTER (WHERE i.state='error')::int AS erros,
      count(DISTINCT i.advertiser_id)::int AS contas,
      COALESCE(sum((SELECT sum(jsonb_array_length(COALESCE(g->'ads','[]'::jsonb))) FROM jsonb_array_elements(COALESCE(i.plan->'adgroups','[]'::jsonb)) g)) FILTER (WHERE i.state='done'), 0)::int AS anuncios
    FROM batches b JOIN batch_items i ON i.batch_id=b.id
    WHERE b.workspace_id=$1 AND b.status IN ('done','error') AND b.created_at > now() - interval '7 days'
    GROUP BY b.id HAVING max(i.updated_at) > now() - interval '48 hours' ORDER BY b.id`, [w.id]);
  let n = 0;
  for (const b of rows) n += await notify(w.id, 'lote_pronto', `lote:${b.id}`, { id: b.id, lote: esc(b.name), campanhas: b.campanhas - b.erros, erros: b.erros, contas: b.contas, anuncios: b.anuncios });
  return n;
}

// Ações da regra desde o último aviso (no máximo um e-mail por hora)
async function regra(w) {
  const last = await one(`SELECT ref, sent_at FROM email_log WHERE workspace_id=$1 AND kind='regra' ORDER BY id DESC LIMIT 1`, [w.id]);
  if (last?.sent_at && Date.now() - new Date(last.sent_at) < 3600e3) return 0;
  const since = Number(String(last?.ref || '').split(':')[1] || 0);
  const acts = await all(`SELECT a.id, a.action, a.mode, a.spend, a.sales, a.roi, a.reason,
      (SELECT adgroup_name FROM spend_daily s WHERE s.adgroup_id=a.adgroup_id AND s.workspace_id=a.workspace_id ORDER BY day DESC LIMIT 1) AS nome
    FROM rule_actions a WHERE a.workspace_id=$1 AND a.id > $2 AND a.at > now() - interval '24 hours' AND (a.ok IS NOT false) ORDER BY a.id LIMIT 200`, [w.id, since]);
  if (!acts.length) return 0;
  const modo = acts.some((a) => a.mode === 'act') ? 'act' : 'notify';
  const p = acts.filter((a) => a.action === 'pause').length, r = acts.length - p;
  const verbo = modo === 'act' ? ['pausou', 'religou'] : ['pausar', 'religar'];
  const resumo = [p && `${verbo[0]} ${p} conjunto${p === 1 ? '' : 's'}`, r && `${verbo[1]} ${r}`].filter(Boolean).join(', ');
  const tabela = table(['Conjunto', 'Ação', 'Gasto', 'Vendas', 'ROI'], acts.slice(0, 25).map((a) => [
    `${esc(a.nome || 'conjunto')}${a.reason ? `<br><span style="color:#8A8A93;font-size:12px">${esc(a.reason)}</span>` : ''}`,
    a.action === 'pause' ? '<span style="color:#FA7F75">pausar</span>' : '<span style="color:#C8FF4D">religar</span>',
    brl(a.spend), String(a.sales ?? 0), a.roi == null ? '–' : Number(a.roi).toFixed(2).replace('.', ',')]))
    + (acts.length > 25 ? `<p style="color:#8A8A93;font-size:13px">E mais ${acts.length - 25} no painel.</p>` : '');
  return notify(w.id, 'regra', `ate:${acts.at(-1).id}`, { modo, resumo, tabela });
}

// Conexão com erro de autorização (token vencido, revogado). Erro de configuração do servidor não vai para o cliente.
const AUTH_ERR = /access.?token|4010[2-5]|expired|expirad|revok|revog|unauthori|não autorizad|permission denied|sem permiss/i;
async function conexoes(w) {
  const rows = await all(`SELECT id, label, last_error, last_ok_at FROM connections WHERE workspace_id=$1 AND NOT revoked AND last_error IS NOT NULL
    AND (last_ok_at IS NULL OR last_ok_at < now() - interval '30 minutes')`, [w.id]);
  let n = 0;
  for (const c of rows) {
    if (!AUTH_ERR.test(c.last_error) || /app_id|app_secret/i.test(c.last_error)) continue;
    n += await notify(w.id, 'conexao_caiu', `${c.id}:${brDay()}`, {
      conexao: esc(c.label || `#${c.id}`), desde: c.last_ok_at ? fmtDate(c.last_ok_at) : '', erro: esc(String(c.last_error).slice(0, 160)) });
  }
  return n;
}

// Resumo semanal: segunda depois das 8h (Brasília), sobre segunda a domingo da semana anterior
async function resumo(w, now = new Date()) {
  const hourBr = Number(now.toLocaleString('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hour12: false })) % 24;
  const dowBr = new Date(`${brDay(now)}T12:00:00Z`).getUTCDay();
  if (dowBr !== 1 || hourBr < RESUMO_HORA) return 0;
  const end = new Date(`${brDay(now)}T12:00:00Z`); // hoje (segunda)
  const d = (n) => new Date(end - n * 864e5).toISOString().slice(0, 10);
  const [ini, fim, ini0] = [d(7), d(1), d(14)];
  const tot = async (a, b) => one(`SELECT
      (SELECT COALESCE(sum(spend),0) FROM spend_daily WHERE workspace_id=$1 AND day BETWEEN $2 AND $3)::float AS gasto,
      (SELECT COALESCE(sum(amount),0) FROM sales WHERE workspace_id=$1 AND status='approved' AND NOT is_test AND (sold_at AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN $2 AND $3)::float AS receita,
      (SELECT count(*) FROM sales WHERE workspace_id=$1 AND status='approved' AND NOT is_test AND (sold_at AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN $2 AND $3)::int AS vendas`, [w.id, a, b]);
  const [cur, prev] = [await tot(ini, fim), await tot(ini0, d(8))];
  if (!cur.gasto && !cur.receita) return 0;
  const roi = (t) => (t.gasto ? t.receita / t.gasto : null);
  const delta = (a, b) => (b ? `${a >= b ? '+' : ''}${Math.round(((a - b) / b) * 100)}%` : '');
  const card = (label, val, dl) => `<td style="padding:12px;border:1px solid #222222;border-radius:10px;background:#141414" width="33%"><div style="font-size:12px;color:#8A8A93">${label}</div><div style="font-size:19px;font-weight:600;color:#EDEDEF;margin-top:4px">${val}</div><div style="font-size:12px;color:#A1A1AA">${dl ? `${dl} vs semana anterior` : '&nbsp;'}</div></td>`;
  const fr = (x) => (x == null ? '–' : x.toFixed(2).replace('.', ','));
  const cards = `<table role="presentation" width="100%" cellpadding="0" cellspacing="6" style="margin:0 -6px 10px"><tr>${card('Gasto', brl(cur.gasto), delta(cur.gasto, prev.gasto))}${card('Vendas', `${brl(cur.receita)}<span style="font-size:13px;color:#A1A1AA"> · ${cur.vendas}</span>`, delta(cur.receita, prev.receita))}${card('ROI', fr(roi(cur)), roi(prev) != null && roi(cur) != null ? `${roi(cur) >= roi(prev) ? '+' : ''}${(roi(cur) - roi(prev)).toFixed(2).replace('.', ',')}` : '')}</td></tr></table>`;
  const camps = await all(`WITH g AS (SELECT campaign_id, max(campaign_name) AS nome, sum(spend)::float AS gasto FROM spend_daily WHERE workspace_id=$1 AND day BETWEEN $2 AND $3 GROUP BY campaign_id),
      v AS (SELECT campaign_id, sum(amount)::float AS receita, count(*)::int AS vendas FROM sales WHERE workspace_id=$1 AND status='approved' AND NOT is_test AND (sold_at AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN $2 AND $3 GROUP BY campaign_id)
    SELECT g.nome, g.gasto, COALESCE(v.receita,0) AS receita, COALESCE(v.vendas,0) AS vendas FROM g LEFT JOIN v USING (campaign_id) WHERE g.gasto > 0 ORDER BY COALESCE(v.receita,0) DESC, g.gasto DESC LIMIT 5`, [w.id, ini, fim]);
  const semVenda = await one(`SELECT count(*)::int AS n, COALESCE(sum(gasto),0)::float AS gasto FROM (SELECT campaign_id, sum(spend) AS gasto FROM spend_daily WHERE workspace_id=$1 AND day BETWEEN $2 AND $3 GROUP BY campaign_id) g
    WHERE gasto > 0 AND NOT EXISTS (SELECT 1 FROM sales s WHERE s.workspace_id=$1 AND s.campaign_id=g.campaign_id AND s.status='approved' AND NOT s.is_test AND (s.sold_at AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN $2 AND $3)`, [w.id, ini, fim]);
  const tabela = (camps.length ? `<p style="margin:8px 0 0;color:#EDEDEF;font-weight:600">Campanhas que mais venderam</p>${table(['Campanha', 'Gasto', 'Vendas', 'ROI'], camps.map((c) => [esc(c.nome || 'campanha'), brl(c.gasto), brl(c.receita), fr(c.gasto ? c.receita / c.gasto : null)]))}` : '')
    + (semVenda.n ? `<p><b style="color:#FA7F75">${semVenda.n} campanha${semVenda.n === 1 ? '' : 's'} gastaram ${brl(semVenda.gasto)} sem nenhuma venda</b> na semana. Vale revisar ou ligar a regra automática.</p>` : '');
  const fmt = (x) => `${x.slice(8, 10)}/${x.slice(5, 7)}`;
  return notify(w.id, 'resumo', `semana:${ini}`, { periodo: `${fmt(ini)} a ${fmt(fim)}`, gasto: brl(cur.gasto), receita: brl(cur.receita), cards, tabela });
}

// Roda no worker a cada 10 min para os clientes com acesso ativo.
export async function checkActivity() {
  if (!mailReady()) return 0;
  let sent = 0;
  const ws = await all(`SELECT id FROM workspaces WHERE status <> 'blocked' AND (plan = 'interno' OR paid_until > now() OR (plan = 'trial' AND trial_ends_at > now())) ORDER BY id`);
  for (const w of ws) {
    const pref = await emailPrefs(w.id);
    for (const [k, fn] of [['lote', lotes], ['regra', regra], ['conexao', conexoes], ['resumo', resumo]]) {
      if (!pref[k]) continue;
      try { sent += await fn(w); } catch (e) { await logEvent('error', 'emails', `aviso "${k}" do cliente #${w.id}: ${e.message}`, 'emails.falhou', { kind: k }); }
    }
  }
  return sent;
}

// Catálogo terminou a análise do TikTok: um e-mail por análise concluída (ref = catálogo + hora da conferência)
export async function catalogoAnalisado(workspaceId, c) {
  if (!mailReady() || !(await emailPrefs(workspaceId)).catalogo) return false;
  const motivos = (c.problems || []).filter((p) => p.reasons?.length || p.image_problem).slice(0, 5)
    .map((p) => [esc(p.sku_id), esc(p.image_problem || p.reasons.map((r) => r.reason).filter(Boolean).join('; ') || p.status)]);
  return notify(workspaceId, 'catalogo', `catalogo:${c.catalog_id}:${c.checked_at}`, {
    id: encodeURIComponent(c.catalog_id), catalogo: esc(c.name), aprovados: c.approved || 0, reprovados: c.rejected || 0,
    motivos: motivos.length ? table(['Produto', 'Motivo'], motivos) : '' });
}

// Só para os testes: o resumo com uma data escolhida
export const _teste = { resumo };
