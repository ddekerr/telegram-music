# telegram-music

Telegram Mini App на Solid.js: база пісень гурту. Працює на Cloudflare.

| Що | Де |
|---|---|
| Інтерфейс | Workers static assets |
| API та бот (вебхук) | Worker |
| Пісні й тексти | D1 |
| Фото, PDF, аудіо | R2 (у базі лише ключі файлів) |

## Деплой із GitHub

1. Cloudflare → R2: увімкнути R2 (може попросити картку).
2. Workers & Pages → Worker, підключений до репо, з назвою `telegram-music`.
   - Build command: `npm run build`
   - Deploy command: `npm run deploy`
3. Settings → Variables and Secrets, тип **Secret**: `BOT_TOKEN`, `ADMIN_IDS`, `SONGBOOK_CHAT_ID`.
4. Кожен пуш у `main` деплоїться сам. База D1 і bucket створюються під час першого деплою.
5. Один раз локально: `cp .dev.vars.example .dev.vars`, вписати `BOT_TOKEN`,
   потім `npm ci && npm run telegram -- https://telegram-music.ВАШ-АКАУНТ.workers.dev`
6. @BotFather → бот → Bot Settings → Configure Mini App → Enable, та сама адреса.
7. Додати бота в групу адміном, `/id`, оновити `SONGBOOK_CHAT_ID`, потім `/pin`.

## Локально

`npm ci`, заповнити `.dev.vars`, `npm run dev` → http://localhost:8787
(локальні D1 і R2, хмарні дані не чіпаються; бот-команди локально не працюють, бо вебхук дивиться в хмару).

## Доступ

Переглядати може кожен, хто знає адресу. Додавати й редагувати лише `ADMIN_IDS` через Telegram.

## Перевірка

`npm test`, `npm run typecheck`
