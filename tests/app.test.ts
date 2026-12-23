import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { after, before, test } from 'node:test';
import { getPlatformProxy } from 'wrangler';
import { verifyInitData } from '../server/auth.ts';
import { webhookSecret } from '../server/bot.ts';
import type { Env } from '../server/env.ts';
import worker from '../server/worker.ts';

const TOKEN = 'test-token';
let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>;
let env: Env;
before(async () => {
  proxy = await getPlatformProxy<Env>({ persist: false });
  env = { DB: proxy.env.DB, FILES: proxy.env.FILES, BOT_TOKEN: TOKEN, ADMIN_IDS: '1', SONGBOOK_CHAT_ID: '-1' };
});
after(() => proxy.dispose());

function initData(userId: number, authDate = Math.floor(Date.now() / 1000)) {
  const fields = { auth_date: String(authDate), user: JSON.stringify({ id: userId }) };
  const check = Object.entries(fields).map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(TOKEN).digest();
  const hash = createHmac('sha256', secret).update(check).digest('hex');
  return new URLSearchParams({ ...fields, hash }).toString();
}

const send = (path: string, init: RequestInit = {}) =>
  worker.fetch(new Request(`https://app.test${path}`, init), env);
const call = (user: number, method: string, path: string, body?: string, headers = {}) =>
  send(path, { method, body, headers: { Authorization: `tma ${initData(user)}`, ...headers } });
const json = async (response: Promise<Response>) => (await (await response).json()) as any;

test('підроблений або прострочений initData відхиляється', () => {
  assert.equal(verifyInitData(initData(1), TOKEN), 1);
  assert.equal(verifyInitData(initData(1), 'інший-токен'), null);
  assert.equal(verifyInitData(initData(1, 1000), TOKEN), null);
});

test('читати можуть усі, змінювати лише адмін із Telegram', async () => {
  assert.equal((await send('/api/songs')).status, 200);
  assert.deepEqual(await json(send('/api/me')), { admin: false });
  assert.equal((await send('/api/songs', { method: 'POST', body: '{"title":"x"}' })).status, 401);
  assert.equal((await call(2, 'POST', '/api/songs', '{"title":"x"}')).status, 403);
});

test('адмін додає пісню, текст і файл у R2, потім видаляє', async () => {
  const { id } = await json(call(1, 'POST', '/api/songs', '{"title":"Вишня","tempo":"90"}'));
  await call(1, 'PUT', `/api/songs/${id}/parts/bass`, '{"content":"A E"}');
  const png = { 'Content-Type': 'image/png', 'X-Filename': encodeURIComponent('бас.png') };
  await call(1, 'POST', `/api/songs/${id}/parts/bass/files`, 'abcdef', png);

  const details = await json(send(`/api/songs/${id}`));
  assert.equal(details.parts.bass, 'A E');
  assert.equal(details.files[0].name, 'бас.png');
  const url = `/files/${details.files[0].stored}`;
  assert.equal(await (await send(url)).text(), 'abcdef');

  const part = await send(url, { headers: { Range: 'bytes=1-3' } });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), 'bytes 1-3/6');
  assert.equal(await part.text(), 'bcd');

  await call(1, 'DELETE', `/api/songs/${id}`);
  assert.equal((await send(url)).status, 404);
  assert.equal(await env.FILES.head(details.files[0].stored), null);
});

test('небезпечні файли та хибні дані відхиляються', async () => {
  const { id } = await json(call(1, 'POST', '/api/songs', '{"title":"Тест"}'));
  const svg = { 'Content-Type': 'image/svg+xml' };
  assert.equal((await call(1, 'POST', `/api/songs/${id}/parts/bass/files`, '<svg/>', svg)).status, 415);
  assert.equal((await call(1, 'POST', '/api/songs', '{"title":" "}')).status, 400);
  assert.equal((await call(1, 'POST', '/api/songs', '{"title":"a","tempo":"швидко"}')).status, 400);
});

test('вебхук приймає запити тільки з секретом', async () => {
  const post = (secret: string) =>
    send('/bot', { method: 'POST', body: '{}', headers: { 'X-Telegram-Bot-Api-Secret-Token': secret } });
  assert.equal((await post('wrong')).status, 401);
  assert.equal((await post(webhookSecret(TOKEN))).status, 200);
});
