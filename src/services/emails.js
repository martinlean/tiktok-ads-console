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
};
// Quantos dias antes do fim sai cada lembrete
export const LEMBRETE_DIAS = { teste: 2, plano: 3 };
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
    await logEvent('error', 'emails', `aviso "${kind}" para o cliente #${workspaceId}: ${e.message}`);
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
  if (sent) await logEvent('info', 'emails', `${sent} aviso(s) de teste/plano enviados`);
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
