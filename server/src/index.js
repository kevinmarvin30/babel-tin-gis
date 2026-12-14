import path from 'node:path';
import { createApp } from './app.js';
import { config } from './config.js';
import { createFiles } from './files.js';
import { createJsonStore } from './stores/jsonStore.js';
import { createMysqlStore } from './stores/mysqlStore.js';

async function openStore() {
  if (!config.db) return createJsonStore(config.uploadDir);
  try { return await createMysqlStore(config.db); } catch (e) {
    // Never fall back silently: data would end up somewhere the user does not expect.
    const hint = e.code === 'ER_NO_SUCH_TABLE' || e.code === 'ER_BAD_DB_ERROR' ? 'Run "npm run db:init" first.' : 'Check the DB_ values in server/.env and that MySQL is running.';
    console.error(`MySQL is configured but not usable (${e.code ?? e.message}). ${hint} To run without MySQL, remove DB_NAME from server/.env.`);
    process.exit(1);
  }
}

const store = await openStore();
const files = await createFiles(path.join(config.uploadDir, 'files'), config.maxBytes);
const server = createApp({ store, files, clientOrigin: config.clientOrigin }).listen(config.port, config.host, (err) => {
  if (err) { console.error(err.code === 'EADDRINUSE' ? `Port ${config.port} is already in use. Set another PORT in server/.env.` : err.message); process.exit(1); }
  console.log(`API on http://${config.host}:${config.port}/api using ${store.name === 'mysql' ? `MySQL database "${config.db.database}"` : `JSON file storage in ${config.uploadDir}`}`);
});
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => server.close(async () => { await store.close(); process.exit(0); }));
