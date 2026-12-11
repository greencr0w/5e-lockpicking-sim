import { readFileSync } from 'node:fs';
import { hashPassword, findUser, validPassword, validUsername, verifyPassword } from './auth';
import type { DB } from './db';

/** The GM (admin) account named in the environment. */
export interface AdminSeed {
  username: string;
  password?: string;
  hash?: string;
}

type Env = Record<string, string | undefined>;

/** NAME, or the contents of the file named by NAME_FILE (Docker secrets). Trailing newlines are dropped. */
export function envOrFile(env: Env, name: string, read: (path: string) => string = (p) => readFileSync(p, 'utf8')): string | undefined {
  const file = env[`${name}_FILE`];
  if (env[name] && file) throw new Error(`Set ${name} or ${name}_FILE, not both`);
  if (file) {
    try {
      return read(file).replace(/\r?\n$/, '');
    } catch (e) {
      throw new Error(`${name}_FILE: cannot read ${file} (${(e as Error).message})`);
    }
  }
  return env[name] || undefined;
}

const HASH_RE = /^scrypt\$[A-Za-z0-9+/]+=*\$[A-Za-z0-9+/]+=*$/;

/** Reads GM_USERNAME with GM_PASSWORD or GM_PASSWORD_HASH (each also as *_FILE). Null when no GM is configured. */
export function readAdminSeed(env: Env, read?: (path: string) => string): AdminSeed | null {
  const username = envOrFile(env, 'GM_USERNAME', read)?.trim();
  const password = envOrFile(env, 'GM_PASSWORD', read);
  const hash = envOrFile(env, 'GM_PASSWORD_HASH', read)?.trim();
  if (!username) {
    if (password || hash) throw new Error('GM_PASSWORD is set but GM_USERNAME is not');
    return null;
  }
  if (!validUsername(username)) throw new Error('GM_USERNAME: use 2 to 32 letters, digits, dots, dashes or underscores');
  if (password && hash) throw new Error('Set GM_PASSWORD or GM_PASSWORD_HASH, not both');
  if (!password && !hash) throw new Error('GM_USERNAME is set: also set GM_PASSWORD (or GM_PASSWORD_HASH)');
  if (password !== undefined && !validPassword(password)) throw new Error('GM_PASSWORD needs at least 8 characters');
  if (hash !== undefined && !HASH_RE.test(hash))
    throw new Error('GM_PASSWORD_HASH must look like scrypt$<salt>$<hash>. Make one with the hash-password command (see deploy/README.md)');
  return { username, password, hash };
}

/**
 * Makes sure the configured GM exists, is an admin and has the configured password.
 * The environment wins: a password changed in the app is put back on the next start.
 * Other accounts, including an earlier admin, are left alone.
 */
export function seedAdmin(db: DB, seed: AdminSeed): string {
  const passHash = seed.hash ?? hashPassword(seed.password!);
  const existing = findUser(db, seed.username);
  if (!existing) {
    db.prepare("INSERT INTO users (username, pass_hash, role, created_at) VALUES (?, ?, 'admin', ?)").run(
      seed.username,
      passHash,
      new Date().toISOString(),
    );
    return `GM account "${seed.username}" created from the environment`;
  }
  const changes: string[] = [];
  if (existing.role !== 'admin') {
    db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(existing.id);
    changes.push('made admin');
  }
  const same = seed.hash ? existing.pass_hash === seed.hash : verifyPassword(seed.password!, existing.pass_hash);
  if (!same) {
    db.prepare('UPDATE users SET pass_hash = ? WHERE id = ?').run(passHash, existing.id);
    db.prepare('DELETE FROM auth_sessions WHERE user_id = ?').run(existing.id);
    changes.push('password set from the environment, old sign-ins ended');
  }
  return `GM account "${existing.username}" ${changes.length ? changes.join('; ') : 'matches the environment'}`;
}
