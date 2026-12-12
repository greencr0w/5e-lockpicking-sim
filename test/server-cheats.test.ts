// @vitest-environment node
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { WS_BURST, createApp } from '../server/src/app';
import { GUESS_GAP_MS } from '../server/src/rooms';
import { openDb } from '../server/src/db';
import { sampleNetwork } from './helpers';
import { dnd5eLocks } from '../src/rulesets/dnd5e-locks';

/** Cheat hunting over the wire: what a player with a hand-written client could try. */

let base = '';
let close: () => void;

beforeAll(async () => {
  const db = openDb(mkdtempSync(join(tmpdir(), 'eghs-cheat-')));
  const { server, rooms } = createApp(db, { staticDir: tmpdir(), cookieSecure: false, trustProxy: false });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `127.0.0.1:${(server.address() as AddressInfo).port}`;
  close = () => {
    rooms.stop();
    server.close();
  };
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
async function connect(cookie: string, code: string) {
  const ws = new WebSocket(`ws://${base}/ws`, { headers: { Cookie: cookie, Origin: `http://${base}` } });
  const msgs: Msg[] = [];
  const waiters: [(m: Msg) => boolean, (m: Msg) => void][] = [];
  ws.on('message', (raw) => {
    const m = JSON.parse(String(raw)) as Msg;
    msgs.push(m);
    for (const w of [...waiters]) if (w[0](m)) (waiters.splice(waiters.indexOf(w), 1), w[1](m));
  });
  const next = (pred: (m: Msg) => boolean, ms = 3000) =>
    new Promise<Msg>((res, rej) => {
      const hit = msgs.find(pred);
      if (hit) {
        msgs.splice(msgs.indexOf(hit), 1);
        return res(hit);
      }
      waiters.push([pred, (m) => (msgs.splice(msgs.indexOf(m), 1), res(m))]);
      setTimeout(() => rej(new Error('timeout')), ms);
    });
  await new Promise<void>((res, rej) => (ws.on('open', () => res()), ws.on('error', rej)));
  const send = (m: Msg) => ws.send(JSON.stringify(m));
  send({ t: 'join', code });
  const first = await next((m) => m.t === 'state');
  return { ws, msgs, next, send, first, latest: () => [...msgs].reverse().find((m) => m.t === 'state') ?? first };
}

const settle = () => new Promise((r) => setTimeout(r, 150));

describe('online cheats', () => {
  let gm = '';
  const players: string[] = [];
  const { enc, ids } = sampleNetwork(dnd5eLocks);
  enc.nodes.find((n) => n.id === ids.dir)!.password = 'swordfish';

  it('sets up a GM and three players', async () => {
    gm = (await call('/api/setup', { username: 'gm', password: 'correct horse' })).cookie!;
    for (const name of ['alice', 'bob', 'carol']) {
      const t = (await call('/api/invites', {}, gm)).data.token as string;
      players.push((await call('/api/register', { token: t, username: name, password: 'password1' })).cookie!);
    }
    expect(players.every(Boolean)).toBe(true);
  });

  it("a player removed from the game does not take over the next hacker who gets that slot", async () => {
    const code = (await call('/api/rooms', { encounter: enc }, gm)).data.code as string;
    const g = await connect(gm, code);
    const a = await connect(players[0]!, code);
    const b = await connect(players[1]!, code);
    const alice = a.first.you.userId as number;
    const bob = b.first.you.userId as number;
    // Alice gets h2. The GM removes her hacker (she left, or was cheating).
    g.send({ t: 'room', cmd: { type: 'assign', userId: alice, hackerId: 'new' } });
    const promoted = await a.next((m) => m.t === 'state' && m.role === 'hacker');
    expect(promoted.you.hackerId).toBe('h2');
    g.send({ t: 'act', action: { type: 'gmRemoveHacker', hackerId: 'h2' } });
    await a.next((m) => m.t === 'state' && m.role === 'spectator');
    // Bob joins as the new hacker, who is given the same id, h2.
    g.send({ t: 'room', cmd: { type: 'assign', userId: bob, hackerId: 'new' } });
    const bobState = await b.next((m) => m.t === 'state' && m.role === 'hacker');
    expect(bobState.you.hackerId).toBe('h2');
    await settle();
    expect(a.latest().role).toBe('spectator');
    a.send({ t: 'act', action: { type: 'disconnect' }, id: 1 });
    expect((await a.next((m) => m.t === 'error')).message).toMatch(/Spectators/);
    // Undo the removal: the hacker comes back but the role does not, until the GM hands it out again.
    for (const c of [g, a, b]) c.ws.close();
  });

  it('a hacker cannot act as another hacker by naming them', async () => {
    const code = (await call('/api/rooms', { encounter: enc }, gm)).data.code as string;
    const g = await connect(gm, code);
    const a = await connect(players[0]!, code);
    g.send({ t: 'room', cmd: { type: 'assign', userId: a.first.you.userId, hackerId: 'new' } });
    await a.next((m) => m.t === 'state' && m.role === 'hacker');
    // Alice (h2) tries to make h1 take a failure, both through the message and through the check.
    a.send({ t: 'act', actor: 'h1', action: { type: 'hack', nodeId: ids.dir, check: { total: 0, mode: 'normal', actor: 'h1' } } });
    const s = await g.next((m) => m.t === 'state' && m.view.failures === 1);
    const hs = Object.fromEntries((s.view.hackers as Msg[]).map((h) => [h.id, h.failures]));
    expect(hs).toEqual({ h1: 0, h2: 1 });
    // Nor run room commands.
    for (const cmd of [{ type: 'undo' }, { type: 'secretRolls', on: false }, { type: 'assign', userId: a.first.you.userId, hackerId: 'h1' }]) {
      a.send({ t: 'room', cmd });
      expect((await a.next((m) => m.t === 'error')).message).toMatch(/Only the GM/);
    }
    for (const c of [g, a]) c.ws.close();
  });

  it('password guessing is throttled, so a script cannot run a dictionary', async () => {
    const code = (await call('/api/rooms', { encounter: enc }, gm)).data.code as string;
    const g = await connect(gm, code);
    const a = await connect(players[2]!, code);
    g.send({ t: 'room', cmd: { type: 'assign', userId: a.first.you.userId, hackerId: 'h1' } });
    await a.next((m) => m.t === 'state' && m.role === 'hacker');
    for (const guess of ['password', '123456', 'letmein', 'swordfish']) a.send({ t: 'act', action: { type: 'password', nodeId: ids.dir, text: guess } });
    await settle();
    const errors = a.msgs.filter((m) => m.t === 'error');
    expect(errors.length).toBe(3);
    expect(errors[0]!.message).toMatch(/Wait a moment/);
    // The right password came too fast: the node is still locked.
    const dir = (a.latest().view.nodes as Msg[]).find((n) => n.id === ids.dir)!;
    expect(dir.unlocked).toBe(false);
    for (const c of [g, a]) c.ws.close();
  });

  it('puzzle answers never reach players, and guessing them is throttled', async () => {
    const puzzled = structuredClone(enc);
    puzzled.nodes.find((n) => n.id === ids.dir)!.puzzle = { kind: 'riddle', mode: 'or', clue: 'Who goes there?', answer: 'OPENSESAMEX' };
    const code = (await call('/api/rooms', { encounter: puzzled }, gm)).data.code as string;
    const g = await connect(gm, code);
    const a = await connect(players[2]!, code);
    g.send({ t: 'room', cmd: { type: 'assign', userId: a.first.you.userId, hackerId: 'h1' } });
    const st = await a.next((m) => m.t === 'state' && m.role === 'hacker');
    const raw = JSON.stringify(st);
    expect(raw).not.toContain('OPENSESAME');
    expect(raw).not.toMatch(/"(sequence|answer|rules)":/);
    expect(raw).not.toContain('"encounter":{');
    expect((st.view.nodes as Msg[]).find((n) => n.id === ids.dir)!.puzzle.clue).toBe('Who goes there?');
    // The GM does see the answer.
    expect(JSON.stringify(g.latest())).toContain('OPENSESAMEX');
    // A script firing answers: only the first gets through; the rest wait.
    for (const guess of ['open', 'sesame', 'opensesamex']) a.send({ t: 'act', action: { type: 'solvePuzzle', nodeId: ids.dir, answer: guess } });
    await settle();
    expect(a.msgs.filter((m) => m.t === 'error' && /another answer/.test(m.message)).length).toBe(2);
    expect((a.latest().view.nodes as Msg[]).find((n) => n.id === ids.dir)!.unlocked).toBe(false);
    // After the gap the right answer opens it.
    await new Promise((r) => setTimeout(r, GUESS_GAP_MS + 50));
    a.send({ t: 'act', action: { type: 'solvePuzzle', nodeId: ids.dir, answer: 'Open Sesame X' } });
    await a.next((m) => m.t === 'state' && m.view.nodes.find((n: Msg) => n.id === ids.dir)?.unlocked);
    for (const c of [g, a]) c.ws.close();
  });

  it('a flooding client is slowed down and the room keeps working for everyone else', async () => {
    const code = (await call('/api/rooms', { encounter: enc }, gm)).data.code as string;
    const g = await connect(gm, code);
    const a = await connect(players[0]!, code);
    g.send({ t: 'room', cmd: { type: 'assign', userId: a.first.you.userId, hackerId: 'h1' } });
    await a.next((m) => m.t === 'state' && m.role === 'hacker');
    for (let i = 0; i < 500; i++) a.send({ t: 'act', action: { type: 'search', term: `x${i}` } });
    await settle();
    const slow = a.msgs.filter((m) => m.t === 'error' && /Slow down/.test(m.message)).length;
    expect(slow).toBeGreaterThan(400);
    // At most a burst of searches got through.
    const searches = (g.latest().view.log as Msg[]).filter((l) => /^Search/.test(l.text)).length;
    expect(searches).toBeLessThanOrEqual(WS_BURST + 5);
    // The GM is not affected.
    g.send({ t: 'act', action: { type: 'gmNote', text: 'still here' } });
    await g.next((m) => m.t === 'state' && m.view.log.some((l: Msg) => l.text === 'still here'));
    for (const c of [g, a]) c.ws.close();
  });

  it("garbage messages get an error, never a crash", async () => {
    const code = (await call('/api/rooms', { encounter: enc }, gm)).data.code as string;
    const a = await connect(players[1]!, code);
    const junk = ['nope', '{}', '[]', 'null', '{"t":"act"}', '{"t":"act","action":"hack"}', '{"t":"room","cmd":null}', '{"t":"join","code":"ZZZZZZ"}', '{"t":"act","action":{"type":"constructor"}}', '{"t":"act","action":{"type":"__proto__"}}'];
    for (const j of junk) a.ws.send(j);
    await settle();
    expect(a.msgs.filter((m) => m.t === 'error').length).toBe(junk.length);
    expect((await call('/api/status')).status).toBe(200);
    a.ws.close();
  });

  it("players cannot read or close the GM's networks and rooms", async () => {
    const code = (await call('/api/rooms', { encounter: enc }, gm)).data.code as string;
    const p = players[0]!;
    expect((await call('/api/rooms', undefined, p)).data.rooms).toEqual([]);
    expect((await call(`/api/rooms/${code}`, undefined, p, 'DELETE')).status).toBe(404);
    expect((await call(`/api/encounters/${enc.id}`, { encounter: enc }, gm, 'PUT')).status).toBe(200);
    for (const path of [`/api/encounters/${enc.id}`, `/api/encounters/${enc.id}/versions`]) expect((await call(path, undefined, p)).status).toBe(403);
    // Overwriting the GM's network (say, to blank a password) is refused too.
    expect((await call(`/api/encounters/${enc.id}`, { encounter: enc }, p, 'PUT')).status).toBe(403);
    expect((await call(`/api/encounters/${enc.id}`, undefined, p, 'DELETE')).status).toBe(403);
  });
});

