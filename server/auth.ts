import { createHmac, timingSafeEqual } from 'node:crypto';

const MAX_AGE_SECONDS = 24 * 60 * 60;

/** Перевіряє підпис initData від Telegram. Повертає id користувача або null. */
export function verifyInitData(initData: string, token: string, now = Date.now()): number | null {
  const params = new URLSearchParams(initData);
  const hash = Buffer.from(params.get('hash') ?? '', 'hex');
  params.delete('hash');

  const checkString = [...params]
    .map(([key, value]) => `${key}=${value}`)
    .sort()
    .join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(token).digest();
  const expected = createHmac('sha256', secret).update(checkString).digest();

  if (hash.length !== expected.length || !timingSafeEqual(hash, expected)) return null;
  if (now / 1000 - Number(params.get('auth_date')) > MAX_AGE_SECONDS) return null;

  try {
    return JSON.parse(params.get('user') ?? '').id ?? null;
  } catch {
    return null;
  }
}
