import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { rmSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { createApp } from '../server/app.ts';
import { verifyInitData } from '../server/auth.ts';
import { SongRepo } from '../server/songs.ts';

const TOKEN = 'test-token';
const config = { token: TOKEN, adminIds: [1], groupId: -1, webAppUrl: '', port: 0, dataDir: ':memory:' };

function initData(userId: number, authDate = Math.floor(Date.now() / 1000)) {
  const fields = { auth_date: String(authDate), user: JSON.stringify({ id: userId }) };
  const check = Object.entries(fields).map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(TOKEN).digest();
  const hash = createHmac('sha256', secret).update(check).digest('hex');
  return new URLSearchParams({ ...fields, hash }).toString();
}

const server = createApp(config, new SongRepo(':memory:'));
let base = '';
before(() => new Promise<void>((done) => server.listen(0, () => {
  base = `http://localhost:${(server.address() as AddressInfo).port}`;
  done();
})));
after(() => {
  server.close();
  rmSync('data/test-files', { recursive: true, force: true });
});

const call = (user: number, method: string, path: string, body?: BodyInit, headers = {}) =>
  fetch(base + path, { method, body, headers: { Authorization: `tma ${initData(user)}`, ...headers } });

test('підроблений або прострочений initData відхиляється', () => {
  assert.equal(verifyInitData(initData(1), TOKEN), 1);
  assert.equal(verifyInitData(initData(1), 'інший-токен'), null);
  assert.equal(verifyInitData(initData(2).replace('%22id%22%3A2', '%22id%22%3A1'), TOKEN), null);
  assert.equal(verifyInitData(initData(1, 1000), TOKEN), null);
});

test('читати можуть усі, змінювати лише адмін із Telegram', async () => {
  assert.equal((await fetch(`${base}/api/songs`)).status, 200);
  assert.deepEqual(await (await fetch(`${base}/api/me`)).json(), { admin: false });
  assert.equal((await fetch(`${base}/api/songs`, { method: 'POST', body: '{"title":"x"}' })).status, 401);
  assert.equal((await call(2, 'GET', '/api/songs')).status, 200);
  assert.equal((await call(2, 'POST', '/api/songs', '{"title":"x"}')).status, 403);
});

test('адмін додає пісню, текст і файли, потім видаляє', async () => {
  const { id } = await (await call(1, 'POST', '/api/songs', '{"title":"Вишня","tempo":"90"}')).json();
  await call(1, 'PUT', `/api/songs/${id}/parts/bass`, '{"content":"A E https://example.com"}');
  const png = { 'Content-Type': 'image/png', 'X-Filename': encodeURIComponent('бас.png') };
  for (const bytes of ['one', 'two']) await call(1, 'POST', `/api/songs/${id}/parts/bass/files`, bytes, png);

  const details = await (await call(2, 'GET', `/api/songs/${id}`)).json();
  assert.equal(details.parts.bass, 'A E https://example.com');
  assert.deepEqual(details.files.map((f: { name: string }) => f.name), ['бас.png', 'бас.png']);
  const url = `${base}/files/${details.files[0].stored}`;
  assert.equal(await (await fetch(url)).text(), 'one');

  await call(1, 'DELETE', `/api/songs/${id}`);
  assert.equal((await fetch(url)).status, 404);
});

test('небезпечні файли та хибні дані відхиляються', async () => {
  const { id } = await (await call(1, 'POST', '/api/songs', '{"title":"Тест"}')).json();
  const svg = { 'Content-Type': 'image/svg+xml' };
  assert.equal((await call(1, 'POST', `/api/songs/${id}/parts/bass/files`, '<svg/>', svg)).status, 415);
  assert.equal((await call(1, 'POST', '/api/songs', '{"title":" "}')).status, 400);
  assert.equal((await call(1, 'POST', '/api/songs', '{"title":"a","tempo":"швидко"}')).status, 400);
  assert.equal((await fetch(`${base}/..%2f.env`)).status, 404);
});
