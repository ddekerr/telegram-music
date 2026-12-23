import type { D1Database } from '@cloudflare/workers-types';
import type { Instrument } from '../shared/instruments.ts';
import type { Song, SongDetails, SongFile } from '../shared/types.ts';

// Схема створюється самим Worker, тож окремих міграцій і прав на них не потрібно.
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS songs (
    id INTEGER PRIMARY KEY, title TEXT NOT NULL, slug TEXT NOT NULL UNIQUE,
    song_key TEXT, tempo INTEGER, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE TABLE IF NOT EXISTS parts (
    id INTEGER PRIMARY KEY, song_id INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
    instrument TEXT NOT NULL, content TEXT, UNIQUE (song_id, instrument))`,
  `CREATE TABLE IF NOT EXISTS files (
    id INTEGER PRIMARY KEY, song_id INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
    instrument TEXT NOT NULL, name TEXT NOT NULL, stored TEXT NOT NULL UNIQUE, mime TEXT NOT NULL)`,
];

const ready = new WeakSet<D1Database>();

export async function ensureSchema(db: D1Database): Promise<void> {
  if (ready.has(db)) return;
  await db.batch(SCHEMA.map((sql) => db.prepare(sql)));
  ready.add(db);
}

const SONG = 'SELECT id, title, slug, song_key, tempo FROM songs';
const FILE = 'SELECT id, instrument, name, stored, mime FROM files';

export const slugify = (title: string): string =>
  title
    .normalize('NFC')
    .toLocaleLowerCase('uk')
    .replace(/['’ʼ]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '');

// ignorePunctuation: «Вірим ми» стоїть перед «В небеса».
const collator = new Intl.Collator('uk', { numeric: true, ignorePunctuation: true });

export class SongRepo {
  db: D1Database;

  constructor(db: D1Database) {
    this.db = db;
  }

  async list(): Promise<Song[]> {
    const { results } = await this.db.prepare(SONG).all<Song>();
    return results.sort((a, b) => collator.compare(a.slug, b.slug));
  }

  async details(id: number): Promise<SongDetails | undefined> {
    const song = await this.db.prepare(`${SONG} WHERE id = ?`).bind(id).first<Song>();
    if (!song) return;
    const parts = await this.db
      .prepare('SELECT instrument, content FROM parts WHERE song_id = ?')
      .bind(id)
      .all<{ instrument: Instrument; content: string | null }>();
    const files = await this.db.prepare(`${FILE} WHERE song_id = ? ORDER BY id`).bind(id).all<SongFile>();
    return {
      song,
      parts: Object.fromEntries(parts.results.map((r) => [r.instrument, r.content ?? ''])),
      files: files.results,
    };
  }

  async add(title: string, key: string | null, tempo: number | null): Promise<number> {
    const result = await this.db
      .prepare('INSERT INTO songs (title, slug, song_key, tempo) VALUES (?, ?, ?, ?)')
      .bind(title, await this.freeSlug(title), key, tempo)
      .run();
    return result.meta.last_row_id;
  }

  async update(id: number, title: string, key: string | null, tempo: number | null): Promise<void> {
    await this.db
      .prepare('UPDATE songs SET title = ?, slug = ?, song_key = ?, tempo = ? WHERE id = ?')
      .bind(title, await this.freeSlug(title, id), key, tempo, id)
      .run();
  }

  async remove(id: number): Promise<void> {
    await this.db.prepare('DELETE FROM songs WHERE id = ?').bind(id).run();
  }

  async setText(songId: number, instrument: Instrument, content: string): Promise<void> {
    const remove = this.db.prepare('DELETE FROM parts WHERE song_id = ? AND instrument = ?').bind(songId, instrument);
    const insert = this.db
      .prepare('INSERT INTO parts (song_id, instrument, content) VALUES (?, ?, ?)')
      .bind(songId, instrument, content);
    await this.db.batch(content.trim() ? [remove, insert] : [remove]);
  }

  async addFile(songId: number, file: Omit<SongFile, 'id'>): Promise<void> {
    await this.db
      .prepare('INSERT INTO files (song_id, instrument, name, stored, mime) VALUES (?, ?, ?, ?, ?)')
      .bind(songId, file.instrument, file.name, file.stored, file.mime)
      .run();
  }

  async file(where: 'id' | 'stored', value: number | string): Promise<SongFile | null> {
    return this.db.prepare(`${FILE} WHERE ${where} = ?`).bind(value).first<SongFile>();
  }

  async removeFile(id: number): Promise<void> {
    await this.db.prepare('DELETE FROM files WHERE id = ?').bind(id).run();
  }

  private async freeSlug(title: string, ownId = 0): Promise<string> {
    const base = slugify(title) || 'пісня';
    const taken = this.db.prepare('SELECT 1 FROM songs WHERE slug = ? AND id <> ?');
    let slug = base;
    for (let n = 2; await taken.bind(slug, ownId).first(); n++) slug = `${base}-${n}`;
    return slug;
  }
}
