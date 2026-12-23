# telegram-music

Telegram Mini App на Solid.js: база пісень гурту з матеріалами під кожен інструмент.

## Залежності

| Пакет | Навіщо |
|---|---|
| `solid-js`, `@solidjs/web` | інтерфейс, Solid 2 (єдине, що потрапляє в застосунок) |
| `vite`, `@solidjs/vite-plugin` | збірка |
| `typescript`, `@types/node` | перевірка типів |

Сервер, база, бот і тести на вбудованому в Node 24: `node:http`, `node:sqlite`, `fetch`, `node:test`.
Скрипт `telegram-web-app.js` підключається з telegram.org.

## Запуск

1. @BotFather → токен. `cp .env.example .env`, вписати `BOT_TOKEN`, `ADMIN_IDS`.
2. Отримати HTTPS-адресу, наприклад `cloudflared tunnel --url http://localhost:3000`, вписати у `WEBAPP_URL`.
3. @BotFather → `/mybots` → бот → Bot Settings → Configure Mini App → Enable, та сама адреса.
4. `npm ci && npm run build && npm start`
5. Додати бота в групу адміном (право закріплювати), `/id`, вписати `SONGBOOK_CHAT_ID`, перезапустити.
6. У групі напишіть `/pin`: бот надішле й закріпить кнопку відкриття застосунку.

Адреса тимчасового тунелю змінюється після перезапуску: оновіть `.env` і BotFather.
Для постійної роботи потрібен домен із HTTPS. Docker: `docker compose up -d --build`.

## Користування

- Кнопка в групі відкриває застосунок; інструмент обирається вкладкою й запам'ятовується на пристрої.
- Переглядати може кожен: у Telegram або в браузері за адресою `WEBAPP_URL` (локально `http://localhost:3000`).
- Додавати й редагувати лише `ADMIN_IDS` і тільки через Telegram.
- Файли: фото, PDF, аудіо до 20 МБ, скільки завгодно. Посилання в тексті клікабельні.

## Не забути

- Дані в `data/` (`bot.db` і `files/`). **Бекапу немає**, копіюйте теку.
- Файли, додані в стару версію бота, треба завантажити заново. Тексти збережуться.
- `.env` не комітити.

Перевірка: `npm test`, `npm run typecheck`
