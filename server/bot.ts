import { createHmac } from 'node:crypto';
import { adminIds, type Env } from './env.ts';

export interface Update {
  message?: { text?: string; chat: { id: number; type: string }; from?: { id: number } };
}

/** Секрет вебхука виводиться з токена, тож окремо його налаштовувати не треба. */
export const webhookSecret = (token: string) => createHmac('sha256', token).update('webhook').digest('hex');

export async function callTelegram<T>(token: string, method: string, body: object = {}): Promise<T> {
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await response.json()) as { ok: boolean; result: T; description?: string };
  if (!data.ok) throw new Error(`${method}: ${data.description}`);
  return data.result;
}

export async function handleUpdate(update: Update, env: Env, appUrl: string): Promise<void> {
  const message = update.message;
  if (!message?.text) return;
  // У групі команда може мати вигляд /pin@bot_username.
  const command = message.text.split(/\s+/)[0]!.split('@')[0];
  const isAdmin = adminIds(env).includes(message.from?.id ?? 0);
  const call = <T>(method: string, body: object = {}) => callTelegram<T>(env.BOT_TOKEN, method, body);
  const reply = (text: string, extra: object = {}) =>
    call<{ message_id: number }>('sendMessage', { chat_id: message.chat.id, text, ...extra });

  if (command === '/id' && isAdmin) {
    await reply(`chat_id: ${message.chat.id}\nuser_id: ${message.from!.id}`);
  } else if (command === '/start' && message.chat.type === 'private') {
    await reply('База пісень', {
      reply_markup: { inline_keyboard: [[{ text: '📚 Відкрити', web_app: { url: appUrl } }]] },
    });
  } else if (command === '/pin' && isAdmin && message.chat.id === Number(env.SONGBOOK_CHAT_ID)) {
    // У групах кнопка web_app не працює, тому звичайне посилання на Mini App.
    const { username } = await call<{ username: string }>('getMe');
    const sent = await reply('🎵 База пісень', {
      reply_markup: { inline_keyboard: [[{ text: '📚 Відкрити пісні', url: `https://t.me/${username}?startapp` }]] },
    });
    await call('pinChatMessage', {
      chat_id: message.chat.id,
      message_id: sent.message_id,
      disable_notification: true,
    }).catch(() => reply('Не вдалося закріпити: дайте боту це право або закріпіть вручну.'));
  }
}
