import type { Config } from './config.ts';

interface Message {
  message_id: number;
  text?: string;
  chat: { id: number; type: string };
  from?: { id: number };
}

/** Мінімальний бот: кнопка відкриття застосунку, /pin і /id. Бібліотека для цього не потрібна. */
export async function runBot(config: Config) {
  async function call<T>(method: string, body: object = {}): Promise<T> {
    const response = await fetch(`https://api.telegram.org/bot${config.token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(40_000),
    });
    const data = (await response.json()) as { ok: boolean; result: T; description?: string };
    if (!data.ok) throw new Error(`${method}: ${data.description}`);
    return data.result;
  }

  async function handle(message: Message, username: string) {
    const [command = ''] = (message.text ?? '').split(/\s+/);
    const name = command.replace(`@${username}`, '');
    const isAdmin = config.adminIds.includes(message.from?.id ?? 0);
    const reply = (text: string, extra: object = {}) =>
      call<Message>('sendMessage', { chat_id: message.chat.id, text, ...extra });

    if (name === '/id' && isAdmin) {
      await reply(`chat_id: ${message.chat.id}\nuser_id: ${message.from!.id}`);
    } else if (name === '/start' && message.chat.type === 'private' && config.webAppUrl) {
      await reply('База пісень', {
        reply_markup: { inline_keyboard: [[{ text: '📚 Відкрити', web_app: { url: config.webAppUrl } }]] },
      });
    } else if (name === '/pin' && isAdmin && message.chat.id === config.groupId) {
      // У групах кнопка web_app не працює, тому звичайне посилання на Mini App.
      const url = `https://t.me/${username}?startapp`;
      const sent = await reply('🎵 База пісень', {
        reply_markup: { inline_keyboard: [[{ text: '📚 Відкрити пісні', url }]] },
      });
      await call('pinChatMessage', {
        chat_id: message.chat.id,
        message_id: sent.message_id,
        disable_notification: true,
      }).catch(() => reply('Не вдалося закріпити: дайте боту це право або закріпіть вручну.'));
    }
  }

  const { username } = await call<{ username: string }>('getMe');
  if (config.webAppUrl) {
    await call('setChatMenuButton', {
      menu_button: { type: 'web_app', text: 'Пісні', web_app: { url: config.webAppUrl } },
    });
  }
  console.log(`@${username} запущено`);

  let offset = 0;
  for (;;) {
    try {
      const updates = await call<{ update_id: number; message?: Message }[]>('getUpdates', {
        offset,
        timeout: 30,
        allowed_updates: ['message'],
      });
      for (const update of updates) {
        offset = update.update_id + 1;
        if (update.message) await handle(update.message, username).catch(console.error);
      }
    } catch (error) {
      console.error(error);
      await new Promise((done) => setTimeout(done, 3000));
    }
  }
}
