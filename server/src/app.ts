import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { WebSocketServer } from 'ws';
import { ActionError, ImportError, readEncounter, validateGraph } from '../../src/engine';
import type { Action } from '../../src/engine';
import { findRuleset } from '../../src/rulesets';
import {
  RateLimiter,
  createInvite,
  createUser,
  endAuthSession,
  findUser,
  getInvite,
  getUser,
  listUsers,
  markInviteUsed,
  setPassword,
  startAuthSession,
  userCount,
  userForToken,
  validPassword,
  validUsername,
  verifyPassword,
} from './auth';
import type { User } from './auth';
import type { DB } from './db';
import { Rooms, send } from './rooms';
import type { RoomCommand } from './rooms';

export interface Config {
  staticDir: string;
  cookieSecure: boolean;
  trustProxy: boolean;
}

const MAX_BODY = 2 * 1024 * 1024;
const VERSIONS_KEPT = 10;
const VERSION_GAP_MS = 5 * 60 * 1000;
// Cookies ignore ports: a name of its own keeps sign-ins apart from Genesis Terminal
// and the dungeon puzzle tool when they run on the same host.
const COOKIE = 'lock_session';
/** Messages per WebSocket: a burst of this many, refilled at WS_RATE per second. */
export const WS_BURST = 30;
export const WS_RATE = 10;

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'SAMEORIGIN',
  'Content-Security-Policy':
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src 'self'; frame-ancestors 'self'",
};

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function cookies(req: IncomingMessage): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function json(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITY_HEADERS, ...headers });
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  // Requiring JSON blocks cross-site form posts (CSRF): browsers can't send it cross-origin without CORS.
  if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) throw new HttpError(415, 'Send JSON');
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) throw new HttpError(413, 'Too large');
    chunks.push(chunk as Buffer);
  }
  try {
    const v = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Error();
    return v as Record<string, unknown>;
  } catch {
    throw new HttpError(400, 'Bad JSON');
  }
}

export function createApp(db: DB, config: Config): { server: Server; rooms: Rooms } {
  const staticRoot = resolve(config.staticDir);
  const rooms = new Rooms(db);
  const loginLimiter = new RateLimiter(10, 15 * 60 * 1000);

  const ip = (req: IncomingMessage) => {
    if (config.trustProxy) {
      const cf = req.headers['cf-connecting-ip'];
      if (typeof cf === 'string') return cf;
      const xff = req.headers['x-forwarded-for'];
      if (typeof xff === 'string') return xff.split(',')[0]!.trim();
    }
    return req.socket.remoteAddress ?? '?';
  };

  const sessionCookie = (t: string, maxAge: number) =>
    `${COOKIE}=${t}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${config.cookieSecure ? '; Secure' : ''}`;

  const currentUser = (req: IncomingMessage): User | undefined => userForToken(db, cookies(req)[COOKIE]);
  const needUser = (req: IncomingMessage): User => {
    const u = currentUser(req);
    if (!u) throw new HttpError(401, 'Sign in first');
    return u;
  };

  const login = (res: ServerResponse, user: User) =>
    json(res, 200, { user }, { 'Set-Cookie': sessionCookie(startAuthSession(db, user.id), 30 * 86400) });

  async function api(req: IncomingMessage, res: ServerResponse, path: string) {
    const m = req.method ?? 'GET';
    const parts = path.split('/').filter(Boolean); // ['api', ...]
    const [, a, b, c] = parts;

    if (m === 'GET' && a === 'status') return json(res, 200, { setupNeeded: userCount(db) === 0, user: currentUser(req) ?? null });

    if (m === 'POST' && a === 'setup') {
      const body = await readJson(req);
      if (userCount(db) > 0) throw new HttpError(409, 'Already set up');
      if (!validUsername(body.username)) throw new HttpError(400, 'Usernames are 2 to 32 letters, digits, dots, dashes or underscores');
      if (!validPassword(body.password)) throw new HttpError(400, 'Passwords need at least 8 characters');
      return login(res, createUser(db, body.username, body.password, 'admin'));
    }

    if (m === 'POST' && a === 'login') {
      const body = await readJson(req);
      const key = `${ip(req)}|${String(body.username).toLowerCase()}`;
      if (!loginLimiter.hit(key) || !loginLimiter.hit(`ip|${ip(req)}`)) throw new HttpError(429, 'Too many attempts. Try again in 15 minutes.');
      const u = typeof body.username === 'string' ? findUser(db, body.username) : undefined;
      if (!u || typeof body.password !== 'string' || !verifyPassword(body.password, u.pass_hash)) throw new HttpError(401, 'Wrong username or password');
      loginLimiter.clear(key);
      return login(res, { id: u.id, username: u.username, role: u.role });
    }

    if (m === 'POST' && a === 'logout') {
      const t = cookies(req)[COOKIE];
      if (t) endAuthSession(db, t);
      return json(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie('', 0) });
    }

    if (m === 'GET' && a === 'me') {
      const u = currentUser(req);
      return u ? json(res, 200, { user: u }) : json(res, 401, { error: 'Not signed in' });
    }

    if (a === 'invites') {
      if (m === 'POST' && !b) {
        const u = needUser(req);
        return json(res, 200, { token: createInvite(db, u.id) });
      }
      if (m === 'GET' && b) {
        const inv = getInvite(db, b);
        if (!inv) throw new HttpError(404, 'This link has expired or been used');
        const target = inv.target_user ? getUser(db, inv.target_user) : undefined;
        return json(res, 200, { purpose: inv.purpose, username: target?.username ?? null });
      }
    }

    if (m === 'POST' && a === 'register') {
      const body = await readJson(req);
      if (!loginLimiter.hit(`reg|${ip(req)}`)) throw new HttpError(429, 'Too many attempts. Try again later.');
      const inv = typeof body.token === 'string' ? getInvite(db, body.token) : undefined;
      if (!inv) throw new HttpError(404, 'This link has expired or been used');
      if (!validPassword(body.password)) throw new HttpError(400, 'Passwords need at least 8 characters');
      if (inv.purpose === 'reset') {
        const target = inv.target_user ? getUser(db, inv.target_user) : undefined;
        if (!target) throw new HttpError(404, 'User not found');
        setPassword(db, target.id, body.password);
        markInviteUsed(db, inv.token, target.id);
        return login(res, target);
      }
      if (!validUsername(body.username)) throw new HttpError(400, 'Usernames are 2 to 32 letters, digits, dots, dashes or underscores');
      if (findUser(db, body.username)) throw new HttpError(409, 'That username is taken');
      const user = createUser(db, body.username, body.password, 'user');
      markInviteUsed(db, inv.token, user.id);
      return login(res, user);
    }

    if (a === 'users') {
      const u = needUser(req);
      if (u.role !== 'admin') throw new HttpError(403, 'Admins only');
      if (m === 'GET' && !b) return json(res, 200, { users: listUsers(db) });
      // The GM makes a player account with a password ahead of the game (no invite link needed).
      if (m === 'POST' && !b) {
        const body = await readJson(req);
        if (!validUsername(body.username)) throw new HttpError(400, 'Usernames are 2 to 32 letters, digits, dots, dashes or underscores');
        if (!validPassword(body.password)) throw new HttpError(400, 'Passwords need at least 8 characters');
        if (findUser(db, body.username)) throw new HttpError(409, 'That username is taken');
        return json(res, 200, { user: createUser(db, body.username, body.password, 'user') });
      }
      if (m === 'POST' && b && c === 'password') {
        const body = await readJson(req);
        const target = getUser(db, Number(b));
        if (!target) throw new HttpError(404, 'User not found');
        if (!validPassword(body.password)) throw new HttpError(400, 'Passwords need at least 8 characters');
        setPassword(db, target.id, body.password);
        return json(res, 200, { ok: true });
      }
      if (m === 'POST' && b && c === 'reset') {
        const target = getUser(db, Number(b));
        if (!target) throw new HttpError(404, 'User not found');
        return json(res, 200, { token: createInvite(db, u.id, 'reset', target.id) });
      }
    }

    if (a === 'encounters') {
      const u = needUser(req);
      if (m === 'GET' && !b) {
        const rows = db.prepare('SELECT data FROM encounters WHERE owner_id = ? AND deleted = 0 ORDER BY updated_at DESC').all(u.id) as { data: string }[];
        return json(res, 200, { encounters: rows.map((r) => JSON.parse(r.data)) });
      }
      if (b) {
        const row = db.prepare('SELECT owner_id, data, updated_at FROM encounters WHERE id = ?').get(b) as
          | { owner_id: number; data: string; updated_at: string }
          | undefined;
        if (row && row.owner_id !== u.id) throw new HttpError(403, 'Not your network');
        if (m === 'PUT' && !c) {
          const body = await readJson(req);
          const enc = readEncounter(body.encounter);
          if (enc.id !== b) throw new HttpError(400, 'Id mismatch');
          const rs = findRuleset(enc.ruleset.id, enc.ruleset.version);
          if (rs) {
            const problems = validateGraph(enc, rs);
            if (problems.length) throw new HttpError(400, problems.join('; '));
          }
          const data = JSON.stringify(enc);
          if (row) {
            const last = db.prepare('SELECT saved_at FROM encounter_versions WHERE encounter_id = ? ORDER BY saved_at DESC LIMIT 1').get(b) as
              | { saved_at: number }
              | undefined;
            if (!last || Date.now() - last.saved_at > VERSION_GAP_MS || body.snapshot === true) {
              db.prepare('INSERT INTO encounter_versions (encounter_id, saved_at, data) VALUES (?, ?, ?)').run(b, Date.now(), row.data);
              db.prepare(
                'DELETE FROM encounter_versions WHERE encounter_id = ? AND id NOT IN (SELECT id FROM encounter_versions WHERE encounter_id = ? ORDER BY saved_at DESC LIMIT ?)',
              ).run(b, b, VERSIONS_KEPT);
            }
            db.prepare('UPDATE encounters SET name = ?, data = ?, updated_at = ?, deleted = 0 WHERE id = ?').run(enc.name, data, enc.updatedAt, b);
          } else {
            db.prepare('INSERT INTO encounters (id, owner_id, name, data, updated_at) VALUES (?, ?, ?, ?, ?)').run(b, u.id, enc.name, data, enc.updatedAt);
          }
          return json(res, 200, { ok: true });
        }
        if (!row) throw new HttpError(404, 'Not found');
        if (m === 'GET' && !c) return json(res, 200, { encounter: JSON.parse(row.data) });
        if (m === 'DELETE' && !c) {
          db.prepare('UPDATE encounters SET deleted = 1 WHERE id = ?').run(b);
          return json(res, 200, { ok: true });
        }
        if (m === 'GET' && c === 'versions') {
          const vs = db.prepare('SELECT saved_at, data FROM encounter_versions WHERE encounter_id = ? ORDER BY saved_at DESC').all(b) as {
            saved_at: number;
            data: string;
          }[];
          return json(res, 200, { versions: vs.map((v) => ({ savedAt: new Date(v.saved_at).toISOString(), encounter: JSON.parse(v.data) })) });
        }
      }
    }

    // Shared template library: anyone signed in on this server can publish a lock or chamber as a template and use others'.
    if (a === 'templates') {
      const u = needUser(req);
      if (m === 'GET' && !b) {
        const rows = db
          .prepare(
            'SELECT t.id, t.name, t.description, t.ruleset_id, t.node_count, t.created_at, t.owner_id, u.username FROM templates t JOIN users u ON u.id = t.owner_id ORDER BY t.created_at DESC',
          )
          .all() as { id: string; name: string; description: string; ruleset_id: string; node_count: number; created_at: number; owner_id: number; username: string }[];
        return json(res, 200, {
          templates: rows.map((r) => ({
            id: r.id,
            name: r.name,
            description: r.description,
            rulesetId: r.ruleset_id,
            nodeCount: r.node_count,
            createdAt: new Date(r.created_at).toISOString(),
            author: r.username,
            mine: r.owner_id === u.id,
          })),
        });
      }
      if (m === 'POST' && !b) {
        const body = await readJson(req);
        const enc = readEncounter(body.encounter);
        const rs = findRuleset(enc.ruleset.id, enc.ruleset.version);
        if (!rs) throw new HttpError(400, 'Those rules are not installed on the server');
        const problems = validateGraph(enc, rs);
        if (problems.length) throw new HttpError(400, problems.join('; '));
        const name = (typeof body.name === 'string' && body.name.trim() ? body.name.trim() : enc.name).slice(0, 80);
        const description = (typeof body.description === 'string' ? body.description.trim() : '').slice(0, 1000);
        const count = (db.prepare('SELECT COUNT(*) AS n FROM templates WHERE owner_id = ?').get(u.id) as { n: number }).n;
        if (count >= 100) throw new HttpError(400, 'You have shared 100 templates. Delete some first.');
        const id = `tpl_${randomBytes(9).toString('base64url')}`;
        db.prepare('INSERT INTO templates (id, owner_id, name, description, ruleset_id, node_count, data, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
          id,
          u.id,
          name,
          description,
          enc.ruleset.id,
          enc.nodes.length,
          JSON.stringify({ ...enc, name }),
          Date.now(),
        );
        return json(res, 200, { id });
      }
      if (b) {
        const row = db.prepare('SELECT owner_id, data FROM templates WHERE id = ?').get(b) as { owner_id: number; data: string } | undefined;
        if (!row) throw new HttpError(404, 'That template has been deleted');
        if (m === 'GET') return json(res, 200, { encounter: JSON.parse(row.data) });
        if (m === 'DELETE') {
          if (row.owner_id !== u.id && u.role !== 'admin') throw new HttpError(403, 'Only its author or the admin can delete a template');
          db.prepare('DELETE FROM templates WHERE id = ?').run(b);
          return json(res, 200, { ok: true });
        }
      }
    }

    if (a === 'rooms') {
      const u = needUser(req);
      if (m === 'GET' && !b) return json(res, 200, { rooms: rooms.listFor(u.id) });
      if (m === 'POST' && !b) {
        const body = await readJson(req);
        const room = rooms.create(u, body.encounter, body.session);
        return json(res, 200, { code: room.code });
      }
      if (m === 'DELETE' && b) {
        if (!rooms.delete(b, u.id)) throw new HttpError(404, 'No such room of yours');
        return json(res, 200, { ok: true });
      }
    }

    throw new HttpError(404, 'Not found');
  }

  async function serveStatic(res: ServerResponse, pathname: string) {
    const path = normalize(join(staticRoot, decodeURIComponent(pathname)));
    if (!path.startsWith(staticRoot)) throw new HttpError(400, 'Bad path');
    const info = await stat(path).catch(() => null);
    const file = info?.isFile() ? path : join(staticRoot, 'index.html');
    const body = await readFile(file).catch(() => null);
    if (!body) throw new HttpError(404, 'Not built: run npm run build');
    res.writeHead(200, {
      'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
      'Cache-Control': pathname.startsWith('/assets/') && info?.isFile() ? 'public, max-age=31536000, immutable' : 'no-cache',
      ...(pathname === '/sw.js' ? { 'Service-Worker-Allowed': '/' } : {}),
      ...SECURITY_HEADERS,
    });
    res.end(body);
  }

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      if (url.pathname === '/healthz') {
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        return res.end('ok');
      }
      if (url.pathname.startsWith('/api/')) return await api(req, res, url.pathname);
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed');
      return await serveStatic(res, url.pathname);
    } catch (err) {
      if (err instanceof HttpError) return json(res, err.status, { error: err.message });
      if (err instanceof ActionError || err instanceof ImportError) return json(res, 400, { error: err.message });
      console.error(err);
      return json(res, 500, { error: 'Server error' });
    }
  });

  // Live play over WebSockets.
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const origin = req.headers.origin;
    const host = req.headers['x-forwarded-host'] ?? req.headers.host;
    // Refuse cross-site WebSocket hijacking.
    let sameSite = !origin;
    try {
      sameSite = sameSite || (!!host && new URL(origin!).host === host);
    } catch {
      sameSite = false;
    }
    if (url.pathname !== '/ws' || !sameSite) {
      socket.destroy();
      return;
    }
    const user = currentUser(req);
    if (!user) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      let joined: ReturnType<Rooms['get']>;
      const alive = { v: true };
      ws.on('pong', () => (alive.v = true));
      const ping = setInterval(() => {
        if (!alive.v) return ws.terminate();
        alive.v = false;
        ws.ping();
      }, 30000);
      ws.on('close', () => clearInterval(ping));
      // Every action re-sends the room to everyone, so a flooding client would slow the whole table.
      const bucket = { tokens: WS_BURST, at: Date.now() };
      ws.on('message', (raw) => {
        const t = Date.now();
        bucket.tokens = Math.min(WS_BURST, bucket.tokens + ((t - bucket.at) / 1000) * WS_RATE);
        bucket.at = t;
        if (bucket.tokens < 1) return send(ws, { t: 'error', message: 'Too many messages. Slow down.' });
        bucket.tokens -= 1;
        let msg: { t?: string; code?: string; action?: Action; actor?: string; cmd?: RoomCommand; id?: number };
        try {
          msg = JSON.parse(String(raw));
          // "null" or "7" is valid JSON; reading .id off it threw outside any catch and stopped the server.
          if (typeof msg !== 'object' || msg === null || Array.isArray(msg)) throw new Error();
        } catch {
          return send(ws, { t: 'error', message: 'Bad message' });
        }
        try {
          // The user may have been signed out (password reset) since connecting.
          const me = getUser(db, user.id);
          if (!me) throw new ActionError('Signed out');
          if (msg.t === 'join') {
            if (joined) throw new ActionError('Already in a room');
            const room = rooms.get(String(msg.code ?? ''));
            if (!room) throw new ActionError('No room with that code');
            joined = room;
            room.join(me, ws);
          } else if (msg.t === 'act') {
            if (!joined) throw new ActionError('Join a room first');
            if (!msg.action || typeof msg.action !== 'object') throw new ActionError('Bad action');
            joined.act(me, msg.action, msg.actor);
          } else if (msg.t === 'room') {
            if (!joined) throw new ActionError('Join a room first');
            if (!msg.cmd || typeof msg.cmd !== 'object') throw new ActionError('Bad command');
            joined.command(me, msg.cmd);
          } else throw new ActionError('Unknown message');
        } catch (e) {
          send(ws, { t: 'error', message: e instanceof Error ? e.message : 'Error', id: msg.id });
        }
      });
    });
  });

  return { server, rooms };
}
