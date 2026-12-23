import type { Instrument } from '../shared/instruments.ts';
import type { Song, SongDetails } from '../shared/types.ts';
import { tg } from './telegram.ts';

async function request<T>(method: string, path: string, body?: BodyInit, headers: Record<string, string> = {}) {
  const response = await fetch(path, {
    method,
    body,
    headers: { Authorization: `tma ${tg?.initData ?? ''}`, ...headers },
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data as T;
}

export type SongInput = { title: string; song_key: string; tempo: string };

export const api = {
  me: () => request<{ admin: boolean }>('GET', '/api/me'),
  songs: () => request<Song[]>('GET', '/api/songs'),
  song: (id: number) => request<SongDetails>('GET', `/api/songs/${id}`),
  add: (song: SongInput) => request<{ id: number }>('POST', '/api/songs', JSON.stringify(song)),
  update: (id: number, song: SongInput) => request('PUT', `/api/songs/${id}`, JSON.stringify(song)),
  remove: (id: number) => request('DELETE', `/api/songs/${id}`),
  setText: (id: number, instrument: Instrument, content: string) =>
    request('PUT', `/api/songs/${id}/parts/${instrument}`, JSON.stringify({ content })),
  upload: (id: number, instrument: Instrument, file: File) =>
    request('POST', `/api/songs/${id}/parts/${instrument}/files`, file, {
      'Content-Type': file.type,
      'X-Filename': encodeURIComponent(file.name),
    }),
  removeFile: (id: number) => request('DELETE', `/api/files/${id}`),
};
