import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app';
import { backupDb, openDb } from './db';

const here = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.env.PORT ?? 8080);
const host = process.env.HOST ?? '0.0.0.0';
const dataDir = resolve(process.env.DATA_DIR ?? './data');
const staticDir = resolve(process.env.STATIC_DIR ?? resolve(here, '../../dist'));
const production = process.env.NODE_ENV === 'production';

const db = openDb(dataDir);
const { server, rooms } = createApp(db, {
  staticDir,
  cookieSecure: (process.env.COOKIE_SECURE ?? (production ? 'true' : 'false')) === 'true',
  trustProxy: (process.env.TRUST_PROXY ?? (production ? 'true' : 'false')) === 'true',
});

// Nightly backup to DATA_DIR/backups (7 kept). Keep a copy on another machine too.
const backup = () => {
  try {
    console.log(`Backup written: ${backupDb(db, dataDir)}`);
  } catch (e) {
    console.error('Backup failed', e);
  }
};
setTimeout(backup, 60_000).unref();
setInterval(backup, 24 * 3600_000).unref();

server.listen(port, host, () => console.log(`Listening on http://${host}:${port} (data in ${dataDir})`));
for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    rooms.stop();
    server.close(() => {
      db.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
