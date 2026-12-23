import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Instrument } from '../shared/instruments.ts';
import type { Song, SongDetails, SongFile } from '../shared/types.ts';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS songs (
  id         INTEGER PRIMARY KEY,
  title      TEXT NOT NULL,
  slug       TEXT NOT NULL UNIQUE,
  song_key   TEXT,
  tempo      INTEGER,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS parts (
  id         INTEGER PRIMARY KEY,
  song_id    INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  instrument TEXT NOT NULL,
  content    TEXT,
  UNIQUE (song_id, instrument)
);

CREATE TABLE IF NOT EXISTS files (
  id         INTEGER PRIMARY KEY,
  song_id    INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  instrument TEXT NOT NULL,
  name       TEXT NOT NULL,
  stored     TEXT NOT NULL UNIQUE,
  mime       TEXT NOT NULL
);
`;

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
  db: DatabaseSync;

  constructor(dataDir: string) {
    if (dataDir !== ':memory:') mkdirSync(dataDir, { recursive: true });
    this.db = new DatabaseSync(dataDir === ':memory:' ? dataDir : join(dataDir, 'bot.db'));
    this.db.exec('PRAGMA foreign_keys = ON');
    this.db.exec(SCHEMA);
  }

  list(): Song[] {
    const songs = this.db.prepare('SELECT id, title, slug, song_key, tempo FROM songs').all() as unknown as Song[];
    return songs.sort((a, b) => collator.compare(a.slug, b.slug));
  }

  details(id: number): SongDetails | undefined {
    const song = this.db
      .prepare('SELECT id, title, slug, song_key, tempo FROM songs WHERE id = ?')
      .get(id) as unknown as Song | undefined;
    if (!song) return;
    const rows = this.db.prepare('SELECT instrument, content FROM parts WHERE song_id = ?').all(id) as {
      instrument: Instrument;
      content: string | null;
    }[];
    const files = this.db
      .prepare('SELECT id, instrument, name, stored, mime FROM files WHERE song_id = ? ORDER BY id')
      .all(id) as unknown as SongFile[];
    return { song, parts: Object.fromEntries(rows.map((r) => [r.instrument, r.content ?? ''])), files };
  }

  add(title: string, key: string | null, tempo: number | null): number {
    const result = this.db
      .prepare('INSERT INTO songs (title, slug, song_key, tempo) VALUES (?, ?, ?, ?)')
      .run(title, this.freeSlug(title), key, tempo);
    return Number(result.lastInsertRowid);
  }

  update(id: number, title: string, key: string | null, tempo: number | null): void {
    this.db
      .prepare('UPDATE songs SET title = ?, slug = ?, song_key = ?, tempo = ? WHERE id = ?')
      .run(title, this.freeSlug(title, id), key, tempo, id);
  }

  remove(id: number): void {
    this.db.prepare('DELETE FROM songs WHERE id = ?').run(id);
  }

  setText(songId: number, instrument: Instrument, content: string): void {
    this.db.prepare('DELETE FROM parts WHERE song_id = ? AND instrument = ?').run(songId, instrument);
    if (content.trim()) {
      this.db
        .prepare('INSERT INTO parts (song_id, instrument, content) VALUES (?, ?, ?)')
        .run(songId, instrument, content);
    }
  }

  addFile(songId: number, file: Omit<SongFile, 'id'>): void {
    this.db
      .prepare('INSERT INTO files (song_id, instrument, name, stored, mime) VALUES (?, ?, ?, ?, ?)')
      .run(songId, file.instrument, file.name, file.stored, file.mime);
  }

  file(where: 'id' | 'stored', value: number | string): SongFile | undefined {
    return this.db
      .prepare(`SELECT id, instrument, name, stored, mime FROM files WHERE ${where} = ?`)
      .get(value) as unknown as SongFile | undefined;
  }

  removeFile(id: number): void {
    this.db.prepare('DELETE FROM files WHERE id = ?').run(id);
  }

  private freeSlug(title: string, ownId = 0): string {
    const base = slugify(title) || 'пісня';
    const taken = this.db.prepare('SELECT 1 FROM songs WHERE slug = ? AND id <> ?');
    let slug = base;
    for (let n = 2; taken.get(slug, ownId); n++) slug = `${base}-${n}`;
    return slug;
  }
}
