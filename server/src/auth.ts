import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { DB } from './db';

const SESSION_DAYS = 30;
const INVITE_DAYS = 7;
const SCRYPT = { N: 16384, r: 8, p: 1 };

export interface User {
  id: number;
  username: string;
  role: 'admin' | 'user';
}

export function hashPassword(pw: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(pw, salt, 64, SCRYPT);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(pw: string, stored: string): boolean {
  const [kind, saltB64, hashB64] = stored.split('$');
  if (kind !== 'scrypt' || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const got = scryptSync(pw, Buffer.from(saltB64, 'base64'), expected.length, SCRYPT);
  return timingSafeEqual(expected, got);
}

export const token = (bytes = 24) => randomBytes(bytes).toString('base64url');

export function validUsername(u: unknown): u is string {
  return typeof u === 'string' && /^[A-Za-z0-9_.-]{2,32}$/.test(u);
}

export function validPassword(p: unknown): p is string {
  return typeof p === 'string' && p.length >= 8 && p.length <= 200;
}

export function userCount(db: DB): number {
  return (db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n;
}

export function createUser(db: DB, username: string, password: string, role: 'admin' | 'user'): User {
  const r = db
    .prepare('INSERT INTO users (username, pass_hash, role, created_at) VALUES (?, ?, ?, ?)')
    .run(username, hashPassword(password), role, new Date().toISOString());
  return { id: Number(r.lastInsertRowid), username, role };
}

export function findUser(db: DB, username: string): (User & { pass_hash: string }) | undefined {
  return db.prepare('SELECT id, username, role, pass_hash FROM users WHERE username = ?').get(username) as
    | (User & { pass_hash: string })
    | undefined;
}

export function getUser(db: DB, id: number): User | undefined {
  return db.prepare('SELECT id, username, role FROM users WHERE id = ?').get(id) as User | undefined;
}

export function listUsers(db: DB): User[] {
  return db.prepare('SELECT id, username, role FROM users ORDER BY username').all() as unknown as User[];
}

export function startAuthSession(db: DB, userId: number, now = Date.now()): string {
  const t = token(32);
  db.prepare('INSERT INTO auth_sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(t, userId, now + SESSION_DAYS * 864e5);
  db.prepare('DELETE FROM auth_sessions WHERE expires_at < ?').run(now);
  return t;
}

export function userForToken(db: DB, t: string | undefined, now = Date.now()): User | undefined {
  if (!t) return undefined;
  const row = db.prepare('SELECT user_id, expires_at FROM auth_sessions WHERE token = ?').get(t) as
    | { user_id: number; expires_at: number }
    | undefined;
  if (!row || row.expires_at < now) return undefined;
  return getUser(db, row.user_id);
}

export function endAuthSession(db: DB, t: string) {
  db.prepare('DELETE FROM auth_sessions WHERE token = ?').run(t);
}

export interface Invite {
  token: string;
  purpose: 'signup' | 'reset';
  target_user: number | null;
  expires_at: number;
  used_by: number | null;
}

/** An invite link (sign-up) or a password reset link for an existing user. */
export function createInvite(
  db: DB,
  createdBy: number,
  purpose: 'signup' | 'reset' = 'signup',
  targetUser: number | null = null,
  now = Date.now(),
): string {
  const t = token(18);
  db.prepare('INSERT INTO invites (token, created_by, expires_at, purpose, target_user) VALUES (?, ?, ?, ?, ?)').run(
    t,
    createdBy,
    now + INVITE_DAYS * 864e5,
    purpose,
    targetUser,
  );
  return t;
}

export function getInvite(db: DB, t: string, now = Date.now()): Invite | undefined {
  const inv = db.prepare('SELECT token, purpose, target_user, expires_at, used_by FROM invites WHERE token = ?').get(t) as Invite | undefined;
  if (!inv || inv.used_by !== null || inv.expires_at < now) return undefined;
  return inv;
}

export function markInviteUsed(db: DB, t: string, userId: number) {
  db.prepare('UPDATE invites SET used_by = ? WHERE token = ?').run(userId, t);
}

export function setPassword(db: DB, userId: number, password: string) {
  db.prepare('UPDATE users SET pass_hash = ? WHERE id = ?').run(hashPassword(password), userId);
  db.prepare('DELETE FROM auth_sessions WHERE user_id = ?').run(userId);
}

/** Fixed-window limiter for sign-in attempts. */
export class RateLimiter {
  private hits = new Map<string, { count: number; reset: number }>();
  constructor(
    private max: number,
    private windowMs: number,
  ) {}
  /** Records an attempt; returns false when over the limit. */
  hit(key: string, now = Date.now()): boolean {
    const h = this.hits.get(key);
    if (!h || h.reset < now) {
      this.hits.set(key, { count: 1, reset: now + this.windowMs });
      if (this.hits.size > 10000) for (const [k, v] of this.hits) if (v.reset < now) this.hits.delete(k);
      return true;
    }
    h.count++;
    return h.count <= this.max;
  }
  clear(key: string) {
    this.hits.delete(key);
  }
}
