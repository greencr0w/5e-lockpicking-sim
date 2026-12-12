// @vitest-environment node
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { createApp } from '../server/src/app';
import { openDb } from '../server/src/db';
import { sampleNetwork } from './helpers';
import { dnd5eLocks } from '../src/rulesets/dnd5e-locks';

let base = '';
let close: () => void;

beforeAll(async () => {
  const db = openDb(mkdtempSync(join(tmpdir(), 'eghs-')));
  const { server } = createApp(db, { staticDir: tmpdir(), cookieSecure: false, trustProxy: false });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `127.0.0.1:${(server.address() as AddressInfo).port}`;
  close = () => server.close();
});
afterAll(() => close());

async function call(path: string, body?: unknown, cookie?: string, method = body ? 'POST' : 'GET') {
  const res = await fetch(`http://${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const set = res.headers.get('set-cookie');
  return { status: res.status, data: (await res.json()) as Record<string, any>, cookie: set ? set.split(';')[0]! : undefined };
}

type Msg = Record<string, any>;
function connect(cookie: string, origin = `http://${base}`) {
  const ws = new WebSocket(`ws://${base}/ws`, { headers: { Cookie: cookie, Origin: origin } });
  const msgs: Msg[] = [];
  const waiters: [(m: Msg) => boolean, (m: Msg) => void][] = [];
  ws.on('message', (raw) => {
    const m = JSON.parse(String(raw)) as Msg;
    msgs.push(m);
    for (const w of [...waiters]) if (w[0](m)) (waiters.splice(waiters.indexOf(w), 1), w[1](m));
  });
  const next = (pred: (m: Msg) => boolean) =>
    new Promise<Msg>((res, rej) => {
      waiters.push([pred, res]);
      setTimeout(() => rej(new Error('timeout')), 3000);
    });
  const open = new Promise<void>((res, rej) => (ws.on('open', () => res()), ws.on('error', rej)));
  const send = (m: Msg) => ws.send(JSON.stringify(m));
  return { ws, msgs, next, open, send };
}

describe('online play server', () => {
  let gm = '';
  let p1 = '';
  let p2 = '';
  let code = '';
  const { enc, ids } = sampleNetwork(dnd5eLocks);
  enc.nodes.find((n) => n.id === ids.dir)!.password = 'swordfish';

  it('sets up the first admin, then refuses a second setup', async () => {
    expect((await call('/api/status')).data.setupNeeded).toBe(true);
    const r = await call('/api/setup', { username: 'gm', password: 'correct horse' });
    expect(r.status).toBe(200);
    gm = r.cookie!;
    expect((await call('/api/setup', { username: 'x', password: 'correct horse' })).status).toBe(409);
  });

  it('signs up players only with an invite', async () => {
    expect((await call('/api/register', { token: 'nope', username: 'p1', password: 'password1' })).status).toBe(404);
    const t1 = (await call('/api/invites', {}, gm)).data.token as string;
    const r1 = await call('/api/register', { token: t1, username: 'p1', password: 'password1' });
    expect(r1.status).toBe(200);
    p1 = r1.cookie!;
    expect((await call('/api/register', { token: t1, username: 'again', password: 'password1' })).status).toBe(404);
    const t2 = (await call('/api/invites', {}, gm)).data.token as string;
    p2 = (await call('/api/register', { token: t2, username: 'p2', password: 'password2' })).cookie!;
    expect((await call('/api/users', undefined, p1)).status).toBe(403);
  });

  it('keeps networks private to their owner', async () => {
    expect((await call(`/api/encounters/${enc.id}`, { encounter: enc }, gm, 'PUT')).status).toBe(200);
    expect((await call(`/api/encounters/${enc.id}`, undefined, p1)).status).toBe(403);
    expect((await call('/api/encounters', undefined, p1)).data.encounters).toEqual([]);
  });

  it('shares templates with everyone signed in; only the author or admin can unshare', async () => {
    expect((await call('/api/templates')).status).toBe(401);
    const id = (await call('/api/templates', { encounter: enc, name: 'Shared net', description: 'For testing' }, p1)).data.id as string;
    expect(id).toMatch(/^tpl_/);
    const list = (await call('/api/templates', undefined, p2)).data.templates as { id: string; author: string; mine: boolean }[];
    expect(list).toContainEqual(expect.objectContaining({ id, author: 'p1', mine: false }));
    const got = (await call(`/api/templates/${id}`, undefined, p2)).data.encounter as { name: string; nodes: unknown[] };
    expect(got.name).toBe('Shared net');
    expect(got.nodes.length).toBe(enc.nodes.length);
    expect((await call(`/api/templates/${id}`, undefined, p2, 'DELETE')).status).toBe(403);
    expect((await call(`/api/templates/${id}`, undefined, gm, 'DELETE')).status).toBe(200);
    expect((await call(`/api/templates/${id}`, undefined, p1)).status).toBe(404);
    expect((await call('/api/templates', { encounter: { nodes: 'bad' } }, p1)).status).toBe(400);
  });

  it('runs a room: GM hands out a role, spectators see no secrets and cannot act', async () => {
    code = (await call('/api/rooms', { encounter: enc }, gm)).data.code as string;
    expect(code).toMatch(/^[A-Z2-9]{6}$/);

    const g = connect(gm);
    await g.open;
    g.send({ t: 'join', code });
    const gs = await g.next((m) => m.t === 'state');
    expect(gs.role).toBe('gm');
    expect(JSON.stringify(gs)).toContain('swordfish');

    const a = connect(p1);
    const b = connect(p2);
    await Promise.all([a.open, b.open]);
    a.send({ t: 'join', code: code.toLowerCase() });
    b.send({ t: 'join', code });
    const as = await a.next((m) => m.t === 'state');
    await b.next((m) => m.t === 'state');
    expect(as.role).toBe('spectator');
    for (const text of ['swordfish', ids.secret!, 'The codes are 1234', '"gm":{']) expect(JSON.stringify(as)).not.toContain(text);
    expect(as.encounter).toBeUndefined();

    // Spectator tries to act and to run room commands.
    a.send({ t: 'act', action: { type: 'gmUnlock', nodeId: ids.dir, unlocked: true }, id: 1 });
    expect((await a.next((m) => m.t === 'error')).message).toMatch(/Spectators/);
    a.send({ t: 'room', cmd: { type: 'assign', userId: as.you.userId, hackerId: 'new' }, id: 2 });
    expect((await a.next((m) => m.t === 'error')).message).toMatch(/Only the GM/);

    // GM makes p1 a hacker.
    g.send({ t: 'room', cmd: { type: 'assign', userId: as.you.userId, hackerId: 'new' } });
    const promoted = await a.next((m) => m.t === 'state' && m.role === 'hacker');
    expect(promoted.you.hackerId).toBeTruthy();

    // Hacker can hack but not use GM controls; secret rolls ignore their totals.
    g.send({ t: 'room', cmd: { type: 'secretRolls', on: true } });
    await a.next((m) => m.t === 'state' && m.secretRolls);
    a.send({ t: 'act', action: { type: 'hack', nodeId: ids.dir, check: { total: 99, mode: 'normal', bonus: -20 } } });
    const after = await b.next((m) => m.t === 'state' && m.view.log.some((l: Msg) => /dir (sets|won)/.test(l.text)));
    const last = [...after.view.log].reverse().find((l: Msg) => /dir (sets|won)/.test(l.text));
    expect(last.text).toMatch(/^(CLICK: dir sets|dir won.t give)\.$/);
    a.send({ t: 'act', action: { type: 'gmSetRoot', root: true }, id: 3 });
    expect((await a.next((m) => m.t === 'error')).message).toMatch(/Only the GM/);

    for (const c of [g, a, b]) c.ws.close();
  });

  it('refuses WebSockets from another site or without a session', async () => {
    const bad = connect(gm, 'http://evil.example');
    await expect(bad.open).rejects.toBeTruthy();
    const anon = connect('eghs=nope');
    await expect(anon.open).rejects.toBeTruthy();
  });

  it('lets only the owner close a room', async () => {
    expect((await call(`/api/rooms/${code}`, undefined, p1, 'DELETE')).status).toBe(404);
    expect((await call(`/api/rooms/${code}`, undefined, gm, 'DELETE')).status).toBe(200);
  });
});
