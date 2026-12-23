export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const token = env.BOT_TOKEN;
  const adminIds = (env.ADMIN_IDS ?? '').split(',').map(Number).filter(Boolean);
  if (!token) throw new Error('BOT_TOKEN не задано');
  if (!adminIds.length) throw new Error('ADMIN_IDS не задано');

  return {
    token,
    adminIds,
    groupId: Number(env.SONGBOOK_CHAT_ID) || 0,
    webAppUrl: env.WEBAPP_URL ?? '',
    port: Number(env.PORT) || 3000,
    dataDir: env.DATA_DIR ?? 'data',
  };
}

export type Config = ReturnType<typeof loadConfig>;
