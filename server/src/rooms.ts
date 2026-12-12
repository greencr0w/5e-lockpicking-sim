import { randomInt } from 'node:crypto';
import type { WebSocket } from 'ws';
import {
  ActionError,
  applyAction,
  buildView,
  gmAddHacker,
  readEncounter,
  reconcileSession,
  startSession,
  tick,
  validateGraph,
} from '../../src/engine';
import type { Action, Encounter, Role, Ruleset, Session } from '../../src/engine';
import { findRuleset } from '../../src/rulesets';
import type { User } from './auth';
import type { DB } from './db';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const UNDO_DEPTH = 50;
/** A wrong word or answer costs nothing in the rules, so players wait this long between guesses. */
export const GUESS_GAP_MS = 2000;

export function newCode(): string {
  return Array.from({ length: 6 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');
}

/** Messages a client may send about a room, beyond game actions. */
export type RoomCommand =
  | { type: 'assign'; userId: number; hackerId: string | 'new' | null }
  | { type: 'secretRolls'; on: boolean }
  | { type: 'undo' }
  | { type: 'updateEncounter'; encounter: unknown };

interface Conn {
  user: User;
  socket: WebSocket;
}

export interface MemberInfo {
  userId: number;
  username: string;
  hackerId: string | null;
  online: boolean;
  gm: boolean;
}

export class Room {
  conns = new Set<Conn>();
  undo: Session[] = [];
  /** Everyone who has joined (so the GM can hand out roles to people who are offline for a moment). */
  known = new Map<number, string>();
  /** When each player last guessed a word or answer, for the guess throttle. */
  private lastGuess = new Map<number, number>();

  constructor(
    public code: string,
    public ownerId: number,
    public encounter: Encounter,
    public session: Session,
    public ruleset: Ruleset,
    public assignments: Record<number, string>,
    public secretRolls: boolean,
    private db: DB,
  ) {}

  role(userId: number): Role {
    if (userId === this.ownerId) return 'gm';
    const h = this.assignments[userId];
    return h && this.session.hackers[h] ? 'hacker' : 'spectator';
  }

  members(): MemberInfo[] {
    const online = new Set([...this.conns].map((c) => c.user.id));
    return [...this.known.entries()].map(([userId, username]) => ({
      userId,
      username,
      hackerId: this.assignments[userId] && this.session.hackers[this.assignments[userId]!] ? this.assignments[userId]! : null,
      online: online.has(userId),
      gm: userId === this.ownerId,
    }));
  }

  /** The state one person may see. Only the GM's copy holds secrets. */
  stateFor(user: User) {
    const role = this.role(user.id);
    const view = buildView(this.encounter, this.session, this.ruleset, { gm: role === 'gm', secretRolls: this.secretRolls });
    return {
      t: 'state' as const,
      code: this.code,
      role,
      you: { userId: user.id, username: user.username, hackerId: role === 'hacker' ? this.assignments[user.id]! : null },
      ruleset: { id: this.ruleset.id, version: this.ruleset.version },
      secretRolls: this.secretRolls,
      canUndo: role === 'gm' && this.undo.length > 0,
      members: this.members(),
      view,
      // The GM's client needs the full network to edit it mid-game.
      encounter: role === 'gm' ? this.encounter : undefined,
    };
  }

  broadcast() {
    for (const c of this.conns) send(c.socket, this.stateFor(c.user));
  }

  join(user: User, socket: WebSocket) {
    this.known.set(user.id, user.username);
    const conn = { user, socket };
    this.conns.add(conn);
    socket.on('close', () => {
      this.conns.delete(conn);
      this.broadcast();
    });
    this.broadcast();
    return conn;
  }

  /**
   * Lockpicker ids are reused (removing h3 then adding someone makes a new h3), so a
   * role whose character is gone must be dropped, or its old player would take over
   * the new character.
   */
  private pruneAssignments() {
    for (const [uid, hid] of Object.entries(this.assignments)) if (!this.session.hackers[hid]) delete this.assignments[Number(uid)];
  }

  private commit(next: Session) {
    this.undo = [...this.undo.slice(-(UNDO_DEPTH - 1)), this.session];
    this.session = next;
    this.pruneAssignments();
    this.save();
    this.broadcast();
  }

  /** A game action from one person. The rules check what their role allows. */
  act(user: User, action: Action, gmActor?: string, now = Date.now()) {
    const role = this.role(user.id);
    // Guesses cost nothing in the rules, so stop scripts from trying a dictionary of words or answers.
    if (role !== 'gm' && (action.type === 'password' || action.type === 'solvePuzzle' || action.type === 'wardWord')) {
      const last = this.lastGuess.get(user.id) ?? -Infinity;
      if (now - last < GUESS_GAP_MS) throw new ActionError(`Wait a moment before trying another ${action.type === 'solvePuzzle' ? 'answer' : 'word'}`);
      this.lastGuess.set(user.id, now);
    }
    const next = applyAction(this.encounter, this.session, this.ruleset, action, {
      role,
      actor: role === 'hacker' ? this.assignments[user.id] : typeof gmActor === 'string' ? gmActor : undefined,
      secretRolls: this.secretRolls,
      name: user.username,
      now,
    });
    if (action.type === 'reset') this.undo = [];
    this.commit(next);
  }

  command(user: User, cmd: RoomCommand) {
    if (this.role(user.id) !== 'gm') throw new ActionError('Only the GM can do that');
    switch (cmd.type) {
      case 'assign': {
        if (!this.known.has(cmd.userId) || cmd.userId === this.ownerId) throw new ActionError('Unknown player');
        if (cmd.hackerId === null) delete this.assignments[cmd.userId];
        else if (cmd.hackerId === 'new') {
          const next = gmAddHacker(this.session, this.ruleset, this.known.get(cmd.userId)!);
          const ids = Object.keys(next.hackers);
          this.assignments[cmd.userId] = ids[ids.length - 1]!;
          this.session = next;
        } else {
          if (!this.session.hackers[cmd.hackerId]) throw new ActionError('Unknown hacker');
          this.assignments[cmd.userId] = cmd.hackerId;
        }
        break;
      }
      case 'secretRolls':
        this.secretRolls = !!cmd.on;
        break;
      case 'undo': {
        const prev = this.undo.pop();
        if (prev) this.session = prev;
        this.pruneAssignments();
        break;
      }
      case 'updateEncounter': {
        const enc = readEncounter(cmd.encounter);
        if (enc.id !== this.encounter.id) throw new ActionError('That is a different network');
        if (enc.ruleset.id !== this.ruleset.id || enc.ruleset.version !== this.ruleset.version) throw new ActionError('Rules cannot change mid-game');
        const problems = validateGraph(enc, this.ruleset);
        if (problems.length) throw new ActionError(problems.join('; '));
        this.encounter = enc;
        this.session = reconcileSession(enc, this.session, this.ruleset);
        this.pruneAssignments();
        break;
      }
      default:
        throw new ActionError('Unknown command');
    }
    this.save();
    this.broadcast();
  }

  /** Real-time countdowns. Returns true if anything fired. */
  tick(now = Date.now()): boolean {
    const next = tick(this.encounter, this.session, this.ruleset, { now });
    if (next === this.session) return false;
    this.session = next;
    this.save();
    this.broadcast();
    return true;
  }

  save() {
    this.db
      .prepare('UPDATE rooms SET encounter = ?, session = ?, assignments = ?, secret_rolls = ?, updated_at = ? WHERE code = ?')
      .run(JSON.stringify(this.encounter), JSON.stringify(this.session), JSON.stringify(this.assignments), this.secretRolls ? 1 : 0, Date.now(), this.code);
  }

  close() {
    for (const c of this.conns) {
      send(c.socket, { t: 'closed' });
      c.socket.close();
    }
    this.conns.clear();
  }
}

export function send(socket: WebSocket, msg: unknown) {
  if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(msg));
}

export class Rooms {
  private live = new Map<string, Room>();
  private timer: NodeJS.Timeout;

  constructor(private db: DB) {
    this.timer = setInterval(() => {
      for (const r of this.live.values()) r.tick();
    }, 500);
    this.timer.unref();
  }

  create(owner: User, rawEncounter: unknown, rawSession?: unknown): Room {
    const enc = readEncounter(rawEncounter);
    const rs = findRuleset(enc.ruleset.id, enc.ruleset.version);
    if (!rs) throw new ActionError(`Rules ${enc.ruleset.id} v${enc.ruleset.version} are not installed on the server`);
    const problems = validateGraph(enc, rs);
    if (problems.length) throw new ActionError(problems.join('; '));
    let session: Session;
    try {
      session = rawSession && typeof rawSession === 'object' ? reconcileSession(enc, rawSession as Session, rs) : startSession(enc, rs);
      if (session.encounterId !== enc.id) session = startSession(enc, rs);
    } catch {
      session = startSession(enc, rs);
    }
    let code = newCode();
    while (this.get(code)) code = newCode();
    this.db
      .prepare('INSERT INTO rooms (code, owner_id, encounter, session, assignments, secret_rolls, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?)')
      .run(code, owner.id, JSON.stringify(enc), JSON.stringify(session), '{}', Date.now());
    const room = new Room(code, owner.id, enc, session, rs, {}, false, this.db);
    room.known.set(owner.id, owner.username);
    this.live.set(code, room);
    return room;
  }

  get(code: string): Room | undefined {
    const c = String(code).toUpperCase();
    const hit = this.live.get(c);
    if (hit) return hit;
    const row = this.db.prepare('SELECT * FROM rooms WHERE code = ?').get(c) as
      | { code: string; owner_id: number; encounter: string; session: string; assignments: string; secret_rolls: number }
      | undefined;
    if (!row) return undefined;
    const enc = readEncounter(JSON.parse(row.encounter));
    const rs = findRuleset(enc.ruleset.id, enc.ruleset.version);
    if (!rs) return undefined;
    const room = new Room(
      row.code,
      row.owner_id,
      enc,
      reconcileSession(enc, JSON.parse(row.session) as Session, rs),
      rs,
      JSON.parse(row.assignments) as Record<number, string>,
      !!row.secret_rolls,
      this.db,
    );
    const owner = this.db.prepare('SELECT username FROM users WHERE id = ?').get(row.owner_id) as { username: string } | undefined;
    room.known.set(row.owner_id, owner?.username ?? 'GM');
    for (const uid of Object.keys(room.assignments)) {
      const u = this.db.prepare('SELECT username FROM users WHERE id = ?').get(Number(uid)) as { username: string } | undefined;
      if (u) room.known.set(Number(uid), u.username);
    }
    this.live.set(c, room);
    return room;
  }

  listFor(userId: number) {
    return (
      this.db.prepare('SELECT code, encounter, updated_at FROM rooms WHERE owner_id = ? ORDER BY updated_at DESC').all(userId) as {
        code: string;
        encounter: string;
        updated_at: number;
      }[]
    ).map((r) => {
      const enc = JSON.parse(r.encounter) as Encounter;
      return { code: r.code, name: enc.name, encounterId: enc.id, updatedAt: r.updated_at };
    });
  }

  delete(code: string, userId: number): boolean {
    const room = this.get(code);
    if (!room || room.ownerId !== userId) return false;
    room.close();
    this.live.delete(room.code);
    this.db.prepare('DELETE FROM rooms WHERE code = ?').run(room.code);
    return true;
  }

  stop() {
    clearInterval(this.timer);
  }
}
