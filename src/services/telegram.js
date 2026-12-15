// Alertas no Telegram (bot criado no @BotFather; o grupo recebe as mensagens)
import { config } from '../config.js';
import { getSetting, logEvent } from '../db.js';
import { wsOrNull } from '../tenant.js';

export async function notify(text) {
  const tg = await getSetting('telegram', {}).catch(() => ({}));
  const token = config.telegram.token;
  const chatId = tg.chat_id || (wsOrNull() === 1 ? config.telegram.chatId : ''); // o grupo padrão é só do espaço 1
  if (!token || !chatId || tg.enabled === false) return false;
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 4000), disable_web_page_preview: true }),
    });
    return r.ok;
  } catch (e) { await logEvent('warn', 'telegram', e.message); return false; }
}
