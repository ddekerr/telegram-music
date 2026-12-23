import { createApp } from './app.ts';
import { runBot } from './bot.ts';
import { loadConfig } from './config.ts';
import { SongRepo } from './songs.ts';

const config = loadConfig();
const repo = new SongRepo(config.dataDir);

createApp(config, repo).listen(config.port, () => console.log(`Сервер: http://localhost:${config.port}`));
await runBot(config);
