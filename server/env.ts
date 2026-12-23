import type { D1Database, R2Bucket } from '@cloudflare/workers-types';

export interface Env {
  DB: D1Database;
  FILES: R2Bucket;
  BOT_TOKEN: string;
  ADMIN_IDS: string;
  SONGBOOK_CHAT_ID?: string;
}

export const adminIds = (env: Env) => (env.ADMIN_IDS ?? '').split(',').map(Number).filter(Boolean);
