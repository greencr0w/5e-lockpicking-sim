// @vitest-environment node
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../server/src/app';
import { createUser, findUser, hashPassword, startAuthSession, userForToken, verifyPassword } from '../server/src/auth';
import { openDb } from '../server/src/db';
import { envOrFile, readAdminSeed, seedAdmin } from '../server/src/seed';

const freshDb = () => openDb(mkdtempSync(join(tmpdir(), 'eghs-acct-')));

describe('GM account from the environment', () => {
  it('reads plain values and *_FILE secrets, trimming the trailing newline', () => {
    const files: Record<string, string> = { '/run/secrets/gm_pw': 'secret pass\n' };
    const read = (p: string) => {
      if (!(p in files)) throw new Error('no such file');
      return files[p]!;
    };
    expect(readAdminSeed({}, read)).toBeNull();
    expect(readAdminSeed({ GM_USERNAME: 'gm', GM_PASSWORD_FILE: '/run/secrets/gm_pw' }, read)).toEqual({ username: 'gm', password: 'secret pass', hash: undefined });
    expect(() => envOrFile({ X: 'a', X_FILE: '/f' }, 'X', read)).toThrow(/not both/);
    expect(() => envOrFile({ X_FILE: '/missing' }, 'X', read)).toThrow(/cannot read/);
  });

  it('rejects incomplete or invalid settings', () => {
    expect(() => readAdminSeed({ GM_PASSWORD: 'password1' })).toThrow(/GM_USERNAME/);
    expect(() => readAdminSeed({ GM_USERNAME: 'gm' })).toThrow(/GM_PASSWORD/);
    expect(() => readAdminSeed({ GM_USERNAME: 'gm', GM_PASSWORD: 'short' })).toThrow(/8 characters/);
    expect(() => readAdminSeed({ GM_USERNAME: 'g m', GM_PASSWORD: 'password1' })).toThrow(/GM_USERNAME/);
    expect(() => readAdminSeed({ GM_USERNAME: 'gm', GM_PASSWORD: 'password1', GM_PASSWORD_HASH: hashPassword('x2345678') })).toThrow(/not both/);
    expect(() => readAdminSeed({ GM_USERNAME: 'gm', GM_PASSWORD_HASH: 'plaintext' })).toThrow(/scrypt/);
  });

  it('creates the GM on an empty database, so first-run setup is skipped', () => {
    const db = freshDb();
    expect(seedAdmin(db, { username: 'gm', password: 'password1' })).toMatch(/created/);
    const u = findUser(db, 'gm')!;
    expect(u.role).toBe('admin');
    expect(verifyPassword('password1', u.pass_hash)).toBe(true);
    expect(seedAdmin(db, { username: 'gm', password: 'password1' })).toMatch(/matches/);
  });

  it('accepts a ready-made hash', () => {
    const db = freshDb();
    const hash = hashPassword('hashed pw');
    seedAdmin(db, readAdminSeed({ GM_USERNAME: 'gm', GM_PASSWORD_HASH: hash })!);
    expect(verifyPassword('hashed pw', findUser(db, 'gm')!.pass_hash)).toBe(true);
    expect(seedAdmin(db, { username: 'gm', hash })).toMatch(/matches/);
  });

  it('on an existing database: promotes the named user, resets a changed password, ends old sign-ins, leaves others alone', () => {
    const db = freshDb();
    createUser(db, 'firstadmin', 'password1', 'admin');
    const p = createUser(db, 'Dana', 'oldpassword', 'user');
    const t = startAuthSession(db, p.id);
    expect(seedAdmin(db, { username: 'dana', password: 'newpassword' })).toMatch(/made admin.*password set/);
    const dana = findUser(db, 'dana')!;
    expect(dana.role).toBe('admin');
    expect(verifyPassword('newpassword', dana.pass_hash)).toBe(true);
    expect(userForToken(db, t)).toBeUndefined();
    expect(findUser(db, 'firstadmin')!.role).toBe('admin');
  });
});

describe('GM-made player accounts', () => {
  let base = '';
  let close: () => void;
  beforeAll(async () => {
    const db = freshDb();
    seedAdmin(db, { username: 'gm', password: 'gm password' });
    const { server } = createApp(db, { staticDir: tmpdir(), cookieSecure: false, trustProxy: false });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    close = () => server.close();
  });
  afterAll(() => close());

  async function call(path: string, body?: unknown, cookie?: string) {
    const res = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.get('set-cookie');
    return { status: res.status, data: (await res.json()) as Record<string, any>, cookie: set ? set.split(';')[0]! : undefined };
  }

  it('an env-seeded server needs no first-run setup', async () => {
    expect((await call('/api/status')).data.setupNeeded).toBe(false);
    expect((await call('/api/setup', { username: 'x', password: 'password1' })).status).toBe(409);
  });

  it('the GM creates a player with a password, the player signs in, and only admins can do it', async () => {
    const gm = (await call('/api/login', { username: 'gm', password: 'gm password' })).cookie!;
    const made = await call('/api/users', { username: 'rook', password: 'rook-pass-1' }, gm);
    expect(made.status).toBe(200);
    expect(made.data.user).toMatchObject({ username: 'rook', role: 'user' });
    expect((await call('/api/users', { username: 'ROOK', password: 'rook-pass-1' }, gm)).status).toBe(409);
    expect((await call('/api/users', { username: 'x y', password: 'rook-pass-1' }, gm)).status).toBe(400);
    expect((await call('/api/users', { username: 'shorty', password: 'short' }, gm)).status).toBe(400);

    const rook = await call('/api/login', { username: 'rook', password: 'rook-pass-1' });
    expect(rook.status).toBe(200);
    expect((await call('/api/users', { username: 'sneaky', password: 'password1' }, rook.cookie)).status).toBe(403);
    expect((await call(`/api/users/${made.data.user.id}/password`, { password: 'password1' }, rook.cookie)).status).toBe(403);
    expect((await call('/api/users', { username: 'anon', password: 'password1' })).status).toBe(401);

    // The GM sets a new password: the old one and the old sign-in stop working.
    expect((await call(`/api/users/${made.data.user.id}/password`, { password: 'new-rook-pass' }, gm)).status).toBe(200);
    expect((await call('/api/me', undefined, rook.cookie)).status).toBe(401);
    expect((await call('/api/login', { username: 'rook', password: 'rook-pass-1' })).status).toBe(401);
    expect((await call('/api/login', { username: 'rook', password: 'new-rook-pass' })).status).toBe(200);
    expect((await call('/api/users/9999/password', { password: 'password1' }, gm)).status).toBe(404);
  });
});
