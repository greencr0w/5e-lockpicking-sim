import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app';
import { hashPassword, validPassword } from './auth';
import { backupDb, openDb } from './db';
import { readAdminSeed, seedAdmin } from './seed';

// `server.mjs hash-password [password]` prints a GM_PASSWORD_HASH value and exits.
// With no argument it reads the password from stdin, which keeps it out of shell history.
if (process.argv[2] === 'hash-password') {
  let pw = process.argv[3];
  if (pw === undefined) {
    if (process.stdin.isTTY) process.stderr.write('Password: ');
    const chunks: Buffer[] = [];
    for await (const c of process.stdin) {
      chunks.push(c as Buffer);
      if (process.stdin.isTTY && String(c).includes('\n')) break;
    }
    pw = Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '');
  }
  if (!validPassword(pw)) {
    console.error('Passwords need at least 8 characters');
    process.exit(1);
  }
  console.log(hashPassword(pw));
  process.exit(0);
}

const here = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.env.PORT ?? 8080);
const host = process.env.HOST ?? '0.0.0.0';
const dataDir = resolve(process.env.DATA_DIR ?? './data');
const staticDir = resolve(process.env.STATIC_DIR ?? resolve(here, '../../dist'));
const production = process.env.NODE_ENV === 'production';

const db = openDb(dataDir);

// Optional GM account from the environment (GM_USERNAME + GM_PASSWORD or GM_PASSWORD_HASH, or their *_FILE forms).
try {
  const seed = readAdminSeed(process.env);
  if (seed) console.log(seedAdmin(db, seed));
} catch (e) {
  console.error(`GM account settings: ${(e as Error).message}`);
  process.exit(1);
}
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
