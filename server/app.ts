import { randomUUID } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { isInstrument } from '../shared/instruments.ts';
import { verifyInitData } from './auth.ts';
import type { Config } from './config.ts';
import type { SongRepo } from './songs.ts';

const MAX_FILE = 20 * 1024 * 1024;

/** Дозволені типи файлів. SVG і HTML навмисно відсутні: у них можуть бути скрипти. */
const UPLOADS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'application/pdf': '.pdf',
  'audio/mpeg': '.mp3',
  'audio/mp4': '.m4a',
  'audio/ogg': '.ogg',
  'audio/wav': '.wav',
};

const STATIC: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
};

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function readBody(req: IncomingMessage, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, 'Файл завеликий');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  try {
    const data = JSON.parse((await readBody(req, 200_000)).toString());
    if (data && typeof data === 'object') return data;
  } catch (error) {
    if (error instanceof HttpError) throw error;
  }
  throw new HttpError(400, 'Некоректні дані');
}

function songFields(body: Record<string, unknown>) {
  const title = String(body.title ?? '').trim();
  const key = String(body.song_key ?? '').trim() || null;
  const tempo = body.tempo ? Number(body.tempo) : null;
  if (!title || title.length > 100) throw new HttpError(400, 'Назва: від 1 до 100 символів');
  if (tempo !== null && !(Number.isInteger(tempo) && tempo > 0 && tempo < 400)) {
    throw new HttpError(400, 'Темп: ціле число від 1 до 399');
  }
  return [title, key, tempo] as const;
}

function sendFile(res: ServerResponse, path: string, type: string) {
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': statSync(path).size,
    'X-Content-Type-Options': 'nosniff',
  });
  createReadStream(path).pipe(res);
}

export function createApp(config: Config, repo: SongRepo, webDir = 'dist') {
  const filesDir = join(config.dataDir === ':memory:' ? 'data/test-files' : config.dataDir, 'files');
  mkdirSync(filesDir, { recursive: true });
  const deleteFromDisk = (stored: string) => rmSync(join(filesDir, stored), { force: true });

  async function api(req: IncomingMessage, path: string): Promise<unknown> {
    const initData = req.headers.authorization?.replace(/^tma /, '') ?? '';
    const userId = verifyInitData(initData, config.token);
    const admin = userId !== null && config.adminIds.includes(userId);
    const method = req.method;
    if (method === 'GET' && path === '/api/me') return { admin };
    if (method === 'GET' && path === '/api/songs') return repo.list();
    // Читати можна всім, зокрема з браузера. Змінювати лише адмінам із Telegram.
    if (method !== 'GET' && userId === null) throw new HttpError(401, 'Відкрийте застосунок через Telegram');
    if (method !== 'GET' && !admin) throw new HttpError(403, 'Лише для адмінів');

    if (method === 'POST' && path === '/api/songs') {
      return { id: repo.add(...songFields(await readJson(req))) };
    }

    const fileMatch = path.match(/^\/api\/files\/(\d+)$/);
    if (method === 'DELETE' && fileMatch) {
      const file = repo.file('id', Number(fileMatch[1]));
      if (!file) throw new HttpError(404, 'Файл не знайдено');
      repo.removeFile(file.id);
      deleteFromDisk(file.stored);
      return {};
    }

    const match = path.match(/^\/api\/songs\/(\d+)(?:\/parts\/(\w+)(\/files)?)?$/);
    const found = match && repo.details(Number(match[1]));
    if (!match || !found) throw new HttpError(404, 'Не знайдено');
    const id = found.song.id;
    const [, , instrument, files] = match;

    if (!instrument) {
      if (method === 'GET') return found;
      if (method === 'PUT') {
        repo.update(id, ...songFields(await readJson(req)));
        return {};
      }
      if (method === 'DELETE') {
        repo.remove(id);
        found.files.forEach((f) => deleteFromDisk(f.stored));
        return {};
      }
    } else if (isInstrument(instrument)) {
      if (method === 'PUT' && !files) {
        repo.setText(id, instrument, String((await readJson(req)).content ?? ''));
        return {};
      }
      if (method === 'POST' && files) {
        const mime = req.headers['content-type'] ?? '';
        const extension = UPLOADS[mime];
        if (!extension) throw new HttpError(415, 'Підходять фото, PDF та аудіо');
        const body = await readBody(req, MAX_FILE);
        const name = decodeURIComponent(String(req.headers['x-filename'] ?? 'файл'));
        // Випадкове ім'я: файли віддаються без авторизації, тож адресу не можна вгадати.
        const stored = randomUUID() + extension;
        writeFileSync(join(filesDir, stored), body);
        repo.addFile(id, { instrument, name, stored, mime });
        return {};
      }
    }
    throw new HttpError(404, 'Не знайдено');
  }

  return createServer(async (req, res) => {
    try {
      const path = new URL(req.url ?? '/', 'http://localhost').pathname;

      if (path.startsWith('/api/')) {
        const data = await api(req, path);
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(data));
        return;
      }
      if (path.startsWith('/files/')) {
        const file = repo.file('stored', path.slice('/files/'.length));
        if (!file) throw new HttpError(404, 'Не знайдено');
        return sendFile(res, join(filesDir, file.stored), file.mime);
      }

      const root = resolve(webDir);
      const target = resolve(root, path === '/' ? 'index.html' : path.slice(1));
      if (!target.startsWith(root + sep) || !existsSync(target) || !statSync(target).isFile()) {
        throw new HttpError(404, 'Не знайдено');
      }
      sendFile(res, target, STATIC[extname(target)] ?? 'application/octet-stream');
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      if (status === 500) console.error(error);
      const message = error instanceof HttpError ? error.message : 'Помилка сервера';
      res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: message }));
    }
  });
}
