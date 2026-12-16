// Alertas no Telegram (bot criado no @BotFather; o grupo recebe as mensagens)
import { config } from '../config.js';
import { getSetting, logEvent, getAppSetting, setAppSetting } from '../db.js';
import crypto from 'node:crypto';
import { wsOrNull } from '../tenant.js';

export async function notify(text) {
  const tg = await getSetting('telegram', {}).catch(() => ({}));
  const token = config.telegram.token;
  const chatId = tg.chat_id || (wsOrNull() === 1 ? config.telegram.chatId : ''); // o grupo padrão é só do espaço 1
  if (!token || !chatId || tg.enabled === false) return false;
  try {
    const r = await fetch(`${config.telegram.apiBase}/bot${token}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 4000), disable_web_page_preview: true }),
    });
    return r.ok;
  } catch (e) { await logEvent('warn', 'telegram', e.message, 'telegram.falhou'); return false; }
}

// Nome do bot do Kardume (getMe), para o passo "adicione o bot ao grupo". Guardado por 24 h (memória e banco);
// a chave do cache leva um resumo do token, então trocar o bot no servidor busca de novo. Falha devolve null.
let botMem = null;
export async function botInfo() {
  const token = config.telegram.token;
  if (!token) return null;
  const key = crypto.createHash('sha256').update(token).digest('hex').slice(0, 12);
  const fresh = (b) => b && b.key === key && Date.now() - new Date(b.at).getTime() < 864e5;
  if (fresh(botMem)) return botMem.bot;
  const saved = await getAppSetting('telegram_bot', null).catch(() => null);
  if (fresh(saved)) { botMem = saved; return saved.bot; }
  try {
    const r = await fetch(`${config.telegram.apiBase}/bot${token}/getMe`, { signal: AbortSignal.timeout(5000) });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.ok || !j.result?.username) return saved?.key === key ? saved.bot : null;
    botMem = { key, at: new Date().toISOString(), bot: { username: j.result.username, name: j.result.first_name || j.result.username } };
    await setAppSetting('telegram_bot', botMem).catch(() => {});
    return botMem.bot;
  } catch { return saved?.key === key ? saved.bot : null; }
}
