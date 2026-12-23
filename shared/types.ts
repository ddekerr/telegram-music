import type { Instrument } from './instruments.ts';

export interface Song {
  id: number;
  title: string;
  slug: string;
  song_key: string | null;
  tempo: number | null;
}

export interface SongFile {
  id: number;
  instrument: Instrument;
  name: string;
  stored: string;
  mime: string;
}

export interface SongDetails {
  song: Song;
  parts: Partial<Record<Instrument, string>>;
  files: SongFile[];
}
