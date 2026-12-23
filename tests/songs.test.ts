import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { getPlatformProxy } from 'wrangler';
import type { Env } from '../server/env.ts';
import { ensureSchema, slugify, SongRepo } from '../server/songs.ts';

let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>;
let repo: SongRepo;
before(async () => {
  // Локальна D1 у пам'яті, та сама, що й у wrangler dev.
  proxy = await getPlatformProxy<Env>({ persist: false });
  await ensureSchema(proxy.env.DB);
  repo = new SongRepo(proxy.env.DB);
});
beforeEach(async () => {
  await proxy.env.DB.prepare('DELETE FROM songs').run();
});
after(() => proxy.dispose());

const titles = async () => (await repo.list()).map((s) => s.title);

test('slug лишається кирилицею', () => {
  assert.equal(slugify('Ой, у лузі — червона калина!'), 'ой-у-лузі-червона-калина');
});

test('список іде за українським алфавітом', async () => {
  for (const title of ['Явір', 'Їхали', 'Ґанок', 'Гей', 'Іван', 'Дощ']) await repo.add(title, null, null);
  assert.deepEqual(await titles(), ['Гей', 'Ґанок', 'Дощ', 'Іван', 'Їхали', 'Явір']);
});

test('пробіли не впливають на порядок', async () => {
  for (const title of ['В небеса', 'Вірим ми']) await repo.add(title, null, null);
  assert.deepEqual(await titles(), ['Вірим ми', 'В небеса']);
});

test('однакові назви отримують різні slug', async () => {
  await repo.add('Вишня', null, null);
  await repo.add('Вишня', null, null);
  assert.deepEqual((await repo.list()).map((s) => s.slug), ['вишня', 'вишня-2']);
});
