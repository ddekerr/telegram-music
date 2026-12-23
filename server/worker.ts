import { isInstrument } from '../shared/instruments.ts';
import { verifyInitData } from './auth.ts';
import { handleUpdate, webhookSecret, type Update } from './bot.ts';
import { adminIds, type Env } from './env.ts';
import { ensureSchema, SongRepo } from './songs.ts';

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

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  const data = await request.json().catch(() => null);
  if (data && typeof data === 'object') return data as Record<string, unknown>;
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

async function api(request: Request, path: string, env: Env, repo: SongRepo): Promise<unknown> {
  const initData = request.headers.get('authorization')?.replace(/^tma /, '') ?? '';
  const userId = verifyInitData(initData, env.BOT_TOKEN);
  const admin = userId !== null && adminIds(env).includes(userId);
  const method = request.method;

  if (method === 'GET' && path === '/api/me') return { admin };
  if (method === 'GET' && path === '/api/songs') return repo.list();
  // Читати можна всім, зокрема з браузера. Змінювати лише адмінам із Telegram.
  if (method !== 'GET' && userId === null) throw new HttpError(401, 'Відкрийте застосунок через Telegram');
  if (method !== 'GET' && !admin) throw new HttpError(403, 'Лише для адмінів');

  if (method === 'POST' && path === '/api/songs') {
    return { id: await repo.add(...songFields(await readJson(request))) };
  }

  const fileMatch = path.match(/^\/api\/files\/(\d+)$/);
  if (method === 'DELETE' && fileMatch) {
    const file = await repo.file('id', Number(fileMatch[1]));
    if (!file) throw new HttpError(404, 'Файл не знайдено');
    await repo.removeFile(file.id);
    await env.FILES.delete(file.stored);
    return {};
  }

  const match = path.match(/^\/api\/songs\/(\d+)(?:\/parts\/(\w+)(\/files)?)?$/);
  const found = match && (await repo.details(Number(match[1])));
  if (!match || !found) throw new HttpError(404, 'Не знайдено');
  const id = found.song.id;
  const [, , instrument, files] = match;

  if (!instrument) {
    if (method === 'GET') return found;
    if (method === 'PUT') {
      await repo.update(id, ...songFields(await readJson(request)));
      return {};
    }
    if (method === 'DELETE') {
      await repo.remove(id);
      if (found.files.length) await env.FILES.delete(found.files.map((f) => f.stored));
      return {};
    }
  } else if (isInstrument(instrument)) {
    if (method === 'PUT' && !files) {
      await repo.setText(id, instrument, String((await readJson(request)).content ?? ''));
      return {};
    }
    if (method === 'POST' && files) {
      const mime = request.headers.get('content-type') ?? '';
      const extension = UPLOADS[mime];
      if (!extension) throw new HttpError(415, 'Підходять фото, PDF та аудіо');
      if (Number(request.headers.get('content-length')) > MAX_FILE) throw new HttpError(413, 'Файл завеликий');
      const body = await request.arrayBuffer();
      if (body.byteLength > MAX_FILE) throw new HttpError(413, 'Файл завеликий');
      const name = decodeURIComponent(request.headers.get('x-filename') ?? 'файл');
      // Випадковий ключ: файли віддаються без авторизації, тож адресу не можна вгадати.
      const stored = crypto.randomUUID() + extension;
      await env.FILES.put(stored, body);
      await repo.addFile(id, { instrument, name, stored, mime });
      return {};
    }
  }
  throw new HttpError(404, 'Не знайдено');
}

/** Віддає файл з R2. Range потрібен, щоб аудіо грало на iPhone. */
async function serveFile(request: Request, env: Env, repo: SongRepo, key: string): Promise<Response> {
  const file = await repo.file('stored', key);
  if (!file) throw new HttpError(404, 'Не знайдено');
  const head = await env.FILES.head(file.stored);
  if (!head) throw new HttpError(404, 'Не знайдено');

  const headers = new Headers({
    'Content-Type': file.mime,
    'X-Content-Type-Options': 'nosniff',
    'Accept-Ranges': 'bytes',
  });
  const range = request.headers.get('range')?.match(/^bytes=(\d+)-(\d*)$/);
  const start = range ? Number(range[1]) : 0;
  const end = range?.[2] ? Math.min(Number(range[2]), head.size - 1) : head.size - 1;
  const partial = Boolean(range) && start <= end;

  const object = await env.FILES.get(file.stored, partial ? { range: { offset: start, length: end - start + 1 } } : {});
  if (!object) throw new HttpError(404, 'Не знайдено');
  if (partial) headers.set('Content-Range', `bytes ${start}-${end}/${head.size}`);
  headers.set('Content-Length', String(partial ? end - start + 1 : head.size));
  return new Response(object.body as unknown as ReadableStream, { status: partial ? 206 : 200, headers });
}

export default {
  // Статичні файли з dist Cloudflare віддає сам; сюди потрапляє решта запитів.
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    try {
      if (path === '/bot' && request.method === 'POST') {
        if (request.headers.get('x-telegram-bot-api-secret-token') !== webhookSecret(env.BOT_TOKEN)) {
          throw new HttpError(401, 'Невірний секрет');
        }
        // Помилку лише записуємо: інакше Telegram повторюватиме те саме оновлення.
        await handleUpdate((await request.json()) as Update, env, url.origin).catch(console.error);
        return Response.json({});
      }

      if (path.startsWith('/api/') || path.startsWith('/files/')) {
        await ensureSchema(env.DB);
        const repo = new SongRepo(env.DB);
        if (path.startsWith('/files/')) return await serveFile(request, env, repo, path.slice('/files/'.length));
        return Response.json(await api(request, path, env, repo));
      }
      throw new HttpError(404, 'Не знайдено');
    } catch (error) {
      if (!(error instanceof HttpError)) console.error(error);
      const status = error instanceof HttpError ? error.status : 500;
      const message = error instanceof HttpError ? error.message : 'Помилка сервера';
      return Response.json({ error: message }, { status });
    }
  },
};
