import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { slugify, SongRepo } from '../server/songs.ts';

let repo: SongRepo;
beforeEach(() => {
  repo = new SongRepo(':memory:');
});

test('slug лишається кирилицею', () => {
  assert.equal(slugify('Ой, у лузі — червона калина!'), 'ой-у-лузі-червона-калина');
});

test('список іде за українським алфавітом', () => {
  for (const title of ['Явір', 'Їхали', 'Ґанок', 'Гей', 'Іван', 'Дощ']) repo.add(title, null, null);
  assert.deepEqual(repo.list().map((s) => s.title), ['Гей', 'Ґанок', 'Дощ', 'Іван', 'Їхали', 'Явір']);
});

test('пробіли не впливають на порядок', () => {
  for (const title of ['В небеса', 'Вірим ми']) repo.add(title, null, null);
  assert.deepEqual(repo.list().map((s) => s.title), ['Вірим ми', 'В небеса']);
});

test('однакові назви отримують різні slug', () => {
  repo.add('Вишня', null, null);
  repo.add('Вишня', null, null);
  assert.deepEqual(repo.list().map((s) => s.slug), ['вишня', 'вишня-2']);
});
