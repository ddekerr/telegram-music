// Одноразово після деплою: npm run telegram -- https://ваш-worker.workers.dev
import { callTelegram, webhookSecret } from '../server/bot.ts';

const token = process.env.BOT_TOKEN;
const url = process.argv[2]?.replace(/\/$/, '');
if (!token || !url?.startsWith('https://')) {
  console.error('Потрібні BOT_TOKEN у .dev.vars і адреса: npm run telegram -- https://...');
  process.exit(1);
}

await callTelegram(token, 'setWebhook', {
  url: `${url}/bot`,
  secret_token: webhookSecret(token),
  allowed_updates: ['message'],
});
await callTelegram(token, 'setChatMenuButton', {
  menu_button: { type: 'web_app', text: 'Пісні', web_app: { url } },
});
console.log('Вебхук і кнопку меню налаштовано');
