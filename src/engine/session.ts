import { childrenOf, entryNode, getNode } from './encounter';
import { rollDice } from './dice';
import type { Rng } from './dice';
import { getSetting, phrase } from './ruleset';
import type { CheckResult, PhraseKey, Ruleset } from './ruleset';
import { NODE_CATEGORY, isCountermeasure } from './types';
import { EDGE_TRIES, checkAnswer, isArcanePuzzle, maxHints } from './puzzle';
import { COMPLICATIONS } from './complications';
import { arcanaOf, dispelDc, identifyDc, parseDice, veiled, wardActive, wardBars, wardKnown, wardState, wordMatches } from './arcana';
import type { WardPurpose, WardState } from './arcana';
import type {
  Boost,
  CheckInput,
  IntelUse,
  ConnectionType,
  Countdown,
  Encounter,
  HackerState,
  LogEntry,
  LogKind,
  NetNode,
  NodeState,
  Objective,
  Session,
  ThreatState,
  TimeMode,
  TrapTrigger,
} from './types';

export const SESSION_FORMAT_VERSION = 2;

/** Options for actions that roll dice or read the clock. Injected so tests are deterministic. */
export interface Opts {
  rng?: Rng;
  now?: number;
}

// ---------------------------------------------------------------- helpers

function clone(session: Session): Session {
  return structuredClone(session);
}

function pushLog(
  session: Session,
  kind: LogKind,
  event: string,
  text: string,
  extra: Partial<Pick<LogEntry, 'nodeId' | 'gmOnly'>> = {},
): void {
  session.log.push({ id: session.nextLogId++, at: new Date().toISOString(), kind, event, text, ...extra });
}

function say(
  s: Session,
  rs: Ruleset,
  kind: LogKind,
  key: PhraseKey,
  vars: Record<string, string | number> = {},
  extra: Partial<Pick<LogEntry, 'nodeId' | 'gmOnly'>> = {},
) {
  pushLog(s, kind, key, phrase(rs, key, vars), extra);
}

export function nodeState(session: Session, id: string): NodeState {
  return session.nodes[id] ?? { discovered: false, unlocked: false };
}

function st(session: Session, node: NetNode): NodeState {
  return (session.nodes[node.id] ??= { discovered: false, unlocked: !node.locked });
}

/** Open for real (a Fake Shell decoy looks open but is not). */
export function isOpen(session: Session, id: string): boolean {
  const n = nodeState(session, id);
  return n.unlocked && !n.decoy;
}

function canBeFound(node: NetNode, session: Session): boolean {
  return !node.membersOnly || session.rank === 'member';
}

/** Concealed nodes are only found by Reveal, Search or the GM. A Fake Shell is always concealed. */
function concealed(node: NetNode): boolean {
  return node.hidden || node.type === 'fake-shell';
}

function triggerOf(rs: Ruleset, node: NetNode): TrapTrigger {
  return node.trigger ?? rs.defaultTrigger[node.type] ?? 'fail';
}

/** Ids a countermeasure guards: its list, or else its parent and the nodes beside it. */
export function guardedIds(enc: Encounter, trap: NetNode): string[] {
  if (trap.guards.length) return trap.guards;
  if (!trap.parentId) return [];
  return [trap.parentId, ...childrenOf(enc, trap.parentId).filter((n) => n.id !== trap.id).map((n) => n.id)];
}

function isLive(session: Session, trap: NetNode): boolean {
  return trap.armed && !nodeState(session, trap.id).disarmed;
}

function trapsGuarding(enc: Encounter, session: Session, nodeId: string): NetNode[] {
  return enc.nodes.filter((t) => isCountermeasure(t.type) && isLive(session, t) && guardedIds(enc, t).includes(nodeId));
}

function setting<T extends number | boolean | string>(rs: Ruleset, enc: Encounter, key: string): T {
  return getSetting<T>(rs, enc, key);
}

function timeMode(rs: Ruleset, enc: Encounter): TimeMode {
  return setting<string>(rs, enc, 'timeMode') === 'seconds' ? 'seconds' : 'rounds';
}

function roundSeconds(rs: Ruleset, enc: Encounter): number {
  return setting<number>(rs, enc, 'realtimeRoundSeconds');
}

/** "Hacker" in the hacking sim; the lock game says "Lockpicker". */
function defaultHackerName(rs: Ruleset): string {
  const t = rs.terminology.hacker;
  return t[0]!.toUpperCase() + t.slice(1);
}

export function makeHacker(rs: Ruleset, id: string, name: string, intMod = 3, proficiency = 2): HackerState {
  const maxCp = rs.maxCp(intMod, proficiency);
  return { id, name, intMod, proficiency, failures: 0, cp: maxCp, maxCp, feedback: false, feedbackDc: 0, status: 'connected' };
}

function hackerFor(session: Session, actor?: string): HackerState | undefined {
  if (actor && session.hackers[actor]) return session.hackers[actor];
  return Object.values(session.hackers)[0];
}

function threatState(rs: Ruleset, node: NetNode): ThreatState {
  const stats = rs.threatStats(node.tier);
  return { hostile: false, integrity: stats.integrity, maxIntegrity: stats.integrity, gmHp: null };
}

function modifierDc(rs: Ruleset, enc: Encounter, check: CheckInput): number {
  if (!check.modifiers?.length) return 0;
  const mods = rs.modifiers(enc);
  return check.modifiers.reduce((sum, id) => sum + (mods.find((m) => m.id === id)?.dc ?? 0), 0);
}

/** The DC for a check against a node, including situation modifiers. */
export function checkDc(enc: Encounter, session: Session, rs: Ruleset, node: NetNode, check?: CheckInput, extra = 0): number {
  return nodeDcNow(enc, session, rs, node) + (check ? modifierDc(rs, enc, check) : 0) + extra;
}

/** A part's DC now: the ruleset's DC plus any change from intel or complications. */
export function nodeDcNow(enc: Encounter, session: Session, rs: Ruleset, node: NetNode): number {
  return rs.nodeDc(node, { encounter: enc, session }) + (nodeState(session, node.id).dcMod ?? 0);
}

/**
 * Discovers findable children of a node, continuing through children that are
 * really open. Returns the newly discovered nodes.
 */
function cascadeDiscover(enc: Encounter, session: Session, fromId: string): NetNode[] {
  const found: NetNode[] = [];
  const queue = [fromId];
  const seen = new Set<string>();
  while (queue.length) {
    const id = queue.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const child of childrenOf(enc, id)) {
      if (concealed(child) || veiled(child, session) || !canBeFound(child, session)) continue;
      const cs = st(session, child);
      if (!cs.discovered) {
        cs.discovered = true;
        found.push(child);
      }
      if (cs.unlocked && !cs.decoy) queue.push(child.id);
    }
  }
  return found;
}

function discoverFromAllOpen(enc: Encounter, session: Session): NetNode[] {
  const found: NetNode[] = [];
  for (const n of enc.nodes) {
    const ns = nodeState(session, n.id);
    if (ns.discovered && ns.unlocked && !ns.decoy) found.push(...cascadeDiscover(enc, session, n.id));
  }
  return found;
}

function logDiscovered(s: Session, rs: Ruleset, nodes: NetNode[]) {
  for (const d of nodes) pushLog(s, 'info', 'discovered', rs.messages.discovered(d), { nodeId: d.id });
}

/** True if every ancestor of the node is really open, so the hacker can reach it. */
export function pathOpen(enc: Encounter, session: Session, nodeId: string): boolean {
  let cur = getNode(enc, nodeId)?.parentId ?? null;
  const seen = new Set<string>();
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    if (!isOpen(session, cur)) return false;
    cur = getNode(enc, cur)?.parentId ?? null;
  }
  return true;
}

/** A Security Daemon is active while any armed daemon is not hacked. */
export function daemonActive(enc: Encounter, session: Session): boolean {
  return enc.nodes.some((n) => n.type === 'security' && !isOpen(session, n.id) && !nodeState(session, n.id).disarmed);
}

// ---------------------------------------------------------------- session start

export function startSession(enc: Encounter, ruleset: Ruleset, now = new Date()): Session {
  if (enc.ruleset.id !== ruleset.id) {
    throw new Error(`Encounter uses ruleset ${enc.ruleset.id}, not ${ruleset.id}`);
  }
  const connection = setting<string>(ruleset, enc, 'connection') as ConnectionType;
  const session: Session = {
    formatVersion: SESSION_FORMAT_VERSION,
    encounterId: enc.id,
    ruleset: { ...enc.ruleset },
    startedAt: now.toISOString(),
    nodes: {},
    failures: 0,
    hackers: { h1: makeHacker(ruleset, 'h1', defaultHackerName(ruleset)) },
    root: false,
    rank: 'visitor',
    showAllDcs: false,
    lockout: null,
    threats: {},
    trace: null,
    purge: null,
    copied: [],
    round: 1,
    connection: ['basic', 'shallow', 'deep'].includes(connection) ? connection : 'basic',
    log: [],
    nextLogId: 1,
  };
  for (const n of enc.nodes) {
    session.nodes[n.id] = {
      discovered: n.type === 'entry' || (n.visibleAtStart && !concealed(n) && !veiled(n, undefined) && !n.membersOnly),
      unlocked: n.type === 'entry' || !n.locked,
    };
    if (n.type === 'threat') session.threats[n.id] = threatState(ruleset, n);
  }
  pushLog(session, 'info', 'session-start', ruleset.messages.sessionStart(enc));
  discoverFromAllOpen(enc, session);
  openingNotes(enc, session, ruleset);
  const planning = planningRules(enc);
  if (enc.complications) session.deck = { pile: deckCards(enc), drawn: [] };
  if (planning) {
    session.planning = { active: true, rollsLeft: planning.rolls, intel: 0 };
    pushLog(session, 'info', 'planning-start', `PLANNING: before anyone touches the lock, the party may make ${planning.rolls} scouting check${planning.rolls === 1 ? '' : 's'} (DC ${planning.dc}) to case the place. The GM starts the attempt.`);
  } else fireStartTraps(enc, session, ruleset, {});
  return session;
}

// ---------------------------------------------------------------- hacking

export type AttemptBlock =
  | 'unknown-node'
  | 'not-discovered'
  | 'already-open'
  | 'parent-locked'
  | 'requires-open'
  | 'locked-out'
  | 'disconnected'
  | 'threat'
  | 'destroyed'
  | 'puzzle'
  | 'planning'
  | 'warded';

/** Why a node can't be hacked right now, or null if it can. */
export function attemptBlock(enc: Encounter, session: Session, nodeId: string, actor?: string): AttemptBlock | null {
  const node = getNode(enc, nodeId);
  if (!node) return 'unknown-node';
  const ns = nodeState(session, nodeId);
  if (!ns.discovered) return 'not-discovered';
  if (ns.destroyed || ns.erased) return 'destroyed';
  if (ns.unlocked) return 'already-open';
  if (session.planning?.active) return 'planning';
  if (node.type === 'threat') return 'threat';
  if (!pathOpen(enc, session, nodeId)) return 'parent-locked';
  if ((node.requires ?? []).some((r) => !isOpen(session, r))) return 'requires-open';
  if (puzzleWaiting(node, ns)) return 'puzzle';
  if (wardBars(node, session)) return 'warded';
  if (session.lockout) return 'locked-out';
  const h = hackerFor(session, actor);
  if (h && h.status !== 'connected') return 'disconnected';
  return null;
}

export interface HackOutcome {
  session: Session;
  result: CheckResult;
  discovered: NetNode[];
  thresholdReached: boolean;
}

/** Things that happen when a node opens (by check, password, root or the GM). */
function onUnlock(enc: Encounter, s: Session, rs: Ruleset, node: NetNode): NetNode[] {
  const ns = st(s, node);
  ns.discovered = true;
  ns.unlocked = true;
  delete ns.decoy;
  delete ns.edge;
  if (!isCountermeasure(node.type) && node.type !== 'entry' && node.type !== 'root') s.lastOpened = node.id;
  // A glyph goes off as the part it guards opens.
  if (node.ward?.kind === 'glyph' && wardActive(node, s)) fireGlyph(enc, s, rs, node, undefined, {});
  const found: NetNode[] = [];
  if (isCountermeasure(node.type)) {
    ns.disarmed = true;
    say(s, rs, 'success', 'disarmed', { name: node.name }, { nodeId: node.id });
    if (s.trace?.nodeId === node.id) s.trace = null;
    if (s.purge?.nodeId === node.id) s.purge = null;
    if (s.lockout?.nodeId === node.id) s.lockout = null;
  }
  switch (node.type) {
    case 'root':
      if (!s.root) {
        s.root = true;
        say(s, rs, 'success', 'rootAccess', { name: node.name }, { nodeId: node.id });
      }
      break;
    case 'security':
      if (s.rank !== 'member') {
        s.rank = 'member';
        say(s, rs, 'success', 'memberRank', { name: node.name }, { nodeId: node.id });
        found.push(...discoverFromAllOpen(enc, s));
      }
      break;
    case 'reveal': {
      for (const n of enc.nodes) {
        if (n.hidden && canBeFound(n, s) && !nodeState(s, n.id).discovered) {
          st(s, n).discovered = true;
          found.push(n);
        }
      }
      say(s, rs, 'success', 'reveal', { count: found.length }, { nodeId: node.id });
      break;
    }
    case 'diagnose':
      s.showAllDcs = true;
      say(s, rs, 'success', 'diagnose', {}, { nodeId: node.id });
      break;
  }
  found.push(...cascadeDiscover(enc, s, node.id));
  return found;
}

function recordFailure(s: Session, actor?: string) {
  s.failures += 1;
  const h = hackerFor(s, actor);
  if (h) h.failures += 1;
}

/** Resolves a hack attempt against one node. Pure: returns a new session. */
export function attemptHack(
  enc: Encounter,
  session: Session,
  rs: Ruleset,
  nodeId: string,
  check: CheckInput,
  opts: Opts = {},
): HackOutcome {
  const block = attemptBlock(enc, session, nodeId, check.actor);
  if (block) throw new Error(`Cannot hack ${nodeId}: ${block}`);
  const node = getNode(enc, nodeId)!;
  assertNotPatrol(rs, node);
  const s = clone(session);
  const dc = checkDc(enc, session, rs, node, check);
  const result = rs.resolveCheck(check, dc);
  let discovered: NetNode[] = [];
  let thresholdReached = false;
  const actor = hackerFor(s, check.actor)?.id;

  if (result.success) {
    const shell =
      !s.root && result.margin < 5 ? trapsGuarding(enc, s, nodeId).find((t) => t.type === 'fake-shell') : undefined;
    pushLog(s, 'success', 'hack-success', rs.messages.hackSuccess(node, result), { nodeId });
    s.log.at(-1)!.publicText = phrase(rs, 'secretSuccess', { name: node.name });
    if (shell) {
      // The hacker thinks they are in. They are in a decoy.
      const ns = st(s, node);
      ns.unlocked = true;
      ns.decoy = shell.id;
      st(s, shell).fired = true;
      say(s, rs, 'gm', 'fakeShellGm', { name: node.name, shell: shell.name }, { nodeId, gmOnly: true });
    } else {
      discovered = onUnlock(enc, s, rs, node);
      logDiscovered(s, rs, discovered);
      const threshold = rs.overkillThreshold(node.tier);
      if (
        !s.root &&
        node.type !== 'root' &&
        threshold > 0 &&
        result.margin >= threshold &&
        setting<boolean>(rs, enc, 'rootByOverkill')
      ) {
        s.root = true;
        say(s, rs, 'success', 'rootOverkill', { name: node.name, margin: result.margin }, { nodeId });
        s.log.at(-1)!.publicText = phrase(rs, 'rootAccess', { name: node.name });
      }
    }
  } else {
    recordFailure(s, actor);
    pushLog(s, 'failure', 'hack-failure', rs.messages.hackFailure(node, result), { nodeId });
    s.log.at(-1)!.publicText = phrase(rs, 'secretFailure', { name: node.name });
    // Lock games: an open lock still has its traps, so failures still set them off.
    const trapsCount = !s.root || lockRules(rs);
    if (trapsCount) {
      for (const trap of trapsGuarding(enc, s, nodeId)) {
        const trig = triggerOf(rs, trap);
        if (trig === 'fail' || (trig === 'fail5' && result.margin <= -5)) fireTrap(enc, s, rs, trap, actor, opts);
      }
      // Lock games: botching a disarm by 5 or more sets the trap off.
      if (lockRules(rs) && isCountermeasure(node.type) && node.type !== 'trace' && result.margin <= -5 && isLive(s, node)) fireTrap(enc, s, rs, node, actor, opts);
      if (node.type === 'security' && result.margin <= -5) {
        for (const alarm of enc.nodes.filter((n) => n.type === 'alarm' && isLive(s, n))) fireTrap(enc, s, rs, alarm, actor, opts);
      }
    }
    if (s.failures === enc.failureThreshold) {
      thresholdReached = true;
      pushLog(s, 'warning', 'failure-threshold', rs.messages.failureThreshold(s.failures, enc.failureThreshold));
      if (trapsCount) {
        for (const trap of enc.nodes.filter((t) => isCountermeasure(t.type) && isLive(s, t) && triggerOf(rs, t) === 'threshold')) {
          fireTrap(enc, s, rs, trap, actor, opts);
        }
      }
    }
  }
  return { session: s, result, discovered, thresholdReached };
}

/** Root access: open a module or countermeasure without a check. */
export function rootOpen(enc: Encounter, session: Session, rs: Ruleset, nodeId: string): Session {
  const node = getNode(enc, nodeId);
  if (!node) throw new Error(`No node ${nodeId}`);
  if (!session.root) throw new Error('No root access');
  const cat = NODE_CATEGORY[node.type];
  if (cat !== 'module' && cat !== 'countermeasure' && cat !== 'special') throw new Error('Root does not open network nodes');
  if (node.type === 'threat') throw new Error('Threats must be fought');
  assertNotPatrol(rs, node);
  if (lockRules(rs) && isCountermeasure(node.type)) throw new Error('An open lock does not disarm its traps. Disarm it with a check.');
  const block = attemptBlock(enc, session, nodeId);
  if (block && block !== 'locked-out') throw new Error(`Cannot open ${nodeId}: ${block}`);
  const s = clone(session);
  say(s, rs, 'success', 'rootOpen', { name: node.name }, { nodeId });
  logDiscovered(s, rs, onUnlock(enc, s, rs, node));
  return s;
}

/** Root can skip the check on this node. */
export function canRootOpen(enc: Encounter, session: Session, nodeId: string): boolean {
  const node = getNode(enc, nodeId);
  if (!node || !session.root || node.type === 'threat') return false;
  const cat = NODE_CATEGORY[node.type];
  if (cat === 'network') return false;
  const block = attemptBlock(enc, session, nodeId);
  return block === null || block === 'locked-out';
}

export function enterPassword(enc: Encounter, session: Session, rs: Ruleset, nodeId: string, text: string, actor?: string): Session {
  const block = attemptBlock(enc, session, nodeId, actor);
  if (block) throw new Error(`Cannot enter a password on ${nodeId}: ${block}`);
  const node = getNode(enc, nodeId)!;
  const s = clone(session);
  const ok = !!node.password && node.password.trim().toLowerCase() === text.trim().toLowerCase();
  if (ok) {
    say(s, rs, 'success', 'passwordOk', { name: node.name }, { nodeId });
    logDiscovered(s, rs, onUnlock(enc, s, rs, node));
  } else {
    say(s, rs, 'failure', 'passwordBad', { name: node.name }, { nodeId });
  }
  return s;
}

/** Check whether an open node is a Fake Shell decoy. Players only learn the truth on a success against a decoy. */
export function spotDecoy(enc: Encounter, session: Session, rs: Ruleset, nodeId: string, check: CheckInput): { session: Session; result: CheckResult } {
  const node = getNode(enc, nodeId);
  if (!node) throw new Error(`No node ${nodeId}`);
  const ns = nodeState(session, nodeId);
  if (!ns.unlocked) throw new Error('Only open nodes can be scanned');
  const s = clone(session);
  const dc = checkDc(enc, session, rs, node, check, setting<number>(rs, enc, 'fakeShellSpotBonus'));
  const result = rs.resolveCheck(check, dc);
  if (ns.decoy && result.success) {
    const n2 = st(s, node);
    n2.unlocked = false;
    delete n2.decoy;
    say(s, rs, 'warning', 'decoySpotted', { name: node.name }, { nodeId });
  } else {
    say(s, rs, 'info', 'decoyMissed', { name: node.name }, { nodeId });
  }
  return { session: s, result };
}

// ---------------------------------------------------------------- countermeasures

function startCountdown(rs: Ruleset, enc: Encounter, nodeId: string, rounds: number, seconds: number, now: number): Countdown {
  const unit = timeMode(rs, enc);
  const remaining = unit === 'rounds' ? rounds : seconds;
  return { nodeId, unit, remaining, endsAt: unit === 'seconds' ? now + remaining * 1000 : null, paused: false };
}

function remainingText(c: Countdown, now: number): string {
  const n = c.unit === 'seconds' && c.endsAt !== null ? Math.max(0, Math.ceil((c.endsAt - now) / 1000)) : c.remaining;
  return c.unit === 'rounds' ? `${n} round${n === 1 ? '' : 's'}` : `${n} seconds`;
}

/** Fires one countermeasure. Mutates the (already cloned) session. */
function fireTrap(enc: Encounter, s: Session, rs: Ruleset, trap: NetNode, actor: string | undefined, opts: Opts) {
  const rng = opts.rng;
  const now = opts.now ?? Date.now();
  const ns = st(s, trap);
  ns.fired = true;
  const silent = trap.type === 'alarm' && (trap.variant ?? 'silent') === 'silent';
  if (!silent && !ns.discovered) ns.discovered = true;
  const vars = { name: trap.name };
  const h = hackerFor(s, actor);
  switch (trap.type) {
    case 'alarm': {
      const v = trap.variant ?? 'silent';
      if (v === 'silent') say(s, rs, 'gm', 'alarmSilent', vars, { nodeId: trap.id, gmOnly: true });
      else say(s, rs, 'warning', v === 'drone' ? 'alarmDrone' : 'alarmSiren', vars, { nodeId: trap.id });
      break;
    }
    case 'feedback':
      if (h) {
        h.feedback = true;
        h.feedbackDc = rs.tierDc(trap.tier);
        say(s, rs, 'failure', 'feedback', { ...vars, hacker: h.name, dc: h.feedbackDc }, { nodeId: trap.id });
      }
      break;
    case 'shockgrid': {
      const td = rs.trapDamage?.(trap.tier, enc);
      const dice = td?.count ?? rs.shockgridDice(trap.tier);
      const die = td?.die ?? 6;
      const rolls = rollDice(dice, die, rng);
      const dmg = rolls.reduce((a, b) => a + b, 0);
      const dc = td?.saveDc ?? rs.nodeDc(trap, { encounter: enc, session: s });
      say(s, rs, 'failure', 'shockgrid', { ...vars, dc, dice: `${dice}d${die}`, damage: dmg }, { nodeId: trap.id });
      break;
    }
    case 'lockout':
      s.lockout = { nodeId: trap.id };
      say(s, rs, 'failure', 'lockout', vars, { nodeId: trap.id });
      break;
    case 'wipe':
      if (!s.purge) {
        s.purge = {
          ...startCountdown(rs, enc, trap.id, setting<number>(rs, enc, 'purgeWarningRounds'), roundSeconds(rs, enc) * setting<number>(rs, enc, 'purgeWarningRounds'), now),
          copyUsed: false,
        };
        say(s, rs, 'warning', 'purgeWarning', { ...vars, time: remainingText(s.purge, now) }, { nodeId: trap.id });
      }
      break;
    case 'trace':
      if (!s.trace) {
        s.trace = startCountdown(rs, enc, trap.id, setting<number>(rs, enc, 'traceRounds'), setting<number>(rs, enc, 'traceSeconds'), now);
        say(s, rs, 'warning', 'traceStart', { ...vars, time: remainingText(s.trace, now) }, { nodeId: trap.id });
      }
      break;
    case 'threat': {
      const t = (s.threats[trap.id] ??= threatState(rs, trap));
      if (!t.hostile && !ns.destroyed) {
        t.hostile = true;
        say(s, rs, 'warning', 'threatHostile', { ...vars, integrity: t.integrity, dc: rs.nodeDc(trap, { encounter: enc, session: s }) }, { nodeId: trap.id });
      }
      break;
    }
    case 'fake-shell':
      // Fake Shells act on narrow successes, not failures.
      break;
  }
}

/** GM: fire a countermeasure now. */
export function gmFireTrap(enc: Encounter, session: Session, rs: Ruleset, trapId: string, opts: Opts = {}): Session {
  const trap = getNode(enc, trapId);
  if (!trap || !isCountermeasure(trap.type)) throw new Error('Not a countermeasure');
  const s = clone(session);
  say(s, rs, 'gm', 'triggeredByGm', { name: trap.name }, { nodeId: trapId, gmOnly: true });
  fireTrap(enc, s, rs, trap, undefined, opts);
  return s;
}

/** GM: arm or disarm a countermeasure for this session. */
export function gmSetArmed(enc: Encounter, session: Session, trapId: string, armed: boolean): Session {
  const trap = getNode(enc, trapId);
  if (!trap || !isCountermeasure(trap.type)) throw new Error('Not a countermeasure');
  const s = clone(session);
  st(s, trap).disarmed = !armed;
  return s;
}

export function lockoutBypass(enc: Encounter, session: Session, rs: Ruleset, check: CheckInput): { session: Session; result: CheckResult } {
  if (!session.lockout) throw new Error('No lockout');
  const node = getNode(enc, session.lockout.nodeId)!;
  const s = clone(session);
  const result = rs.resolveCheck(check, checkDc(enc, session, rs, node, check));
  if (result.success) {
    s.lockout = null;
    say(s, rs, 'success', 'lockoutBypassed', { name: node.name, check: rs.checks.lockoutBypass });
  } else say(s, rs, 'failure', 'lockoutHeld', { name: node.name });
  return { session: s, result };
}

export function gmClearLockout(session: Session, rs: Ruleset): Session {
  const s = clone(session);
  s.lockout = null;
  say(s, rs, 'gm', 'lockoutCleared');
  return s;
}

export function cleanseFeedback(session: Session, rs: Ruleset, check: CheckInput): { session: Session; result: CheckResult } {
  const s = clone(session);
  const h = hackerFor(s, check.actor);
  if (!h?.feedback) throw new Error('No feedback to cleanse');
  const result = rs.resolveCheck(check, h.feedbackDc);
  if (result.success) {
    h.feedback = false;
    say(s, rs, 'success', 'feedbackCleansed', { hacker: h.name });
  } else say(s, rs, 'failure', 'feedbackStill', { hacker: h.name });
  return { session: s, result };
}

// ---------------------------------------------------------------- purge protocol

function executePurge(enc: Encounter, s: Session, rs: Ruleset) {
  let count = 0;
  for (const n of enc.nodes) {
    if (n.type === 'data' && !nodeState(s, n.id).erased) {
      st(s, n).erased = true;
      count++;
    }
  }
  const nodeId = s.purge?.nodeId;
  s.purge = null;
  say(s, rs, 'failure', 'purgeExecuted', { count, copied: s.copied.length }, nodeId ? { nodeId } : {});
}

/** The hacker's one chance to copy files before the purge. */
export function purgeCopy(
  enc: Encounter,
  session: Session,
  rs: Ruleset,
  nodeIds: string[],
  check: CheckInput,
): { session: Session; result: CheckResult; copied: string[] } {
  if (!session.purge) throw new Error('No purge in progress');
  if (session.purge.copyUsed) throw new Error('The copy attempt has been used');
  const trap = getNode(enc, session.purge.nodeId)!;
  const s = clone(session);
  s.purge!.copyUsed = true;
  const result = rs.resolveCheck(check, checkDc(enc, session, rs, trap, check));
  const valid = nodeIds.filter((id) => {
    const n = getNode(enc, id);
    const ns = nodeState(s, id);
    return n?.type === 'data' && ns.unlocked && !ns.decoy && !ns.erased && !s.copied.includes(id);
  });
  let copied: string[] = [];
  if (result.success) {
    copied = valid.slice(0, result.margin >= 5 ? 2 : 1);
    s.copied.push(...copied);
    say(s, rs, 'success', 'purgeCopy', { files: copied.map((id) => getNode(enc, id)!.name).join(', ') || 'nothing' });
  } else say(s, rs, 'failure', 'purgeCopyFail');
  return { session: s, result, copied };
}

export function gmExecutePurge(enc: Encounter, session: Session, rs: Ruleset): Session {
  const s = clone(session);
  executePurge(enc, s, rs);
  return s;
}

export function gmCancelPurge(session: Session, rs: Ruleset): Session {
  const s = clone(session);
  s.purge = null;
  say(s, rs, 'gm', 'purgeCancelled');
  return s;
}

export function gmRestoreData(session: Session, rs: Ruleset): Session {
  const s = clone(session);
  for (const ns of Object.values(s.nodes)) delete ns.erased;
  say(s, rs, 'gm', 'dataRestored');
  return s;
}

// ---------------------------------------------------------------- trace

function traceFinal(enc: Encounter, s: Session, rs: Ruleset, opts: Opts) {
  const trace = s.trace;
  if (!trace) return;
  const node = getNode(enc, trace.nodeId)!;
  s.trace = null;
  const effect = node.variant ?? 'located';
  if (effect === 'crash') {
    for (const h of Object.values(s.hackers)) if (h.status === 'connected') diveCrash(enc, s, rs, h, false, opts);
  } else if (effect === 'lockout') {
    for (const h of Object.values(s.hackers)) h.status = 'locked-out';
    say(s, rs, 'failure', 'traceLockout', { name: node.name }, { nodeId: node.id });
  } else if (effect === 'custom') {
    pushLog(s, 'failure', 'traceCustom', node.content || `${node.name} completes.`, { nodeId: node.id });
  } else {
    say(s, rs, 'failure', 'traceLocated', { name: node.name }, { nodeId: node.id });
  }
}

/** Fight the trace: success adds time, failing by 5 or more loses time. */
export function traceAction(enc: Encounter, session: Session, rs: Ruleset, check: CheckInput, opts: Opts = {}): { session: Session; result: CheckResult } {
  if (!session.trace) throw new Error('No trace running');
  if (patrolRules(rs)) throw new Error('Distract the patrol instead');
  const node = getNode(enc, session.trace.nodeId)!;
  const s = clone(session);
  const now = opts.now ?? Date.now();
  const result = rs.resolveCheck(check, checkDc(enc, session, rs, node, check));
  const delta = result.success ? (result.margin >= 5 ? 2 : 1) : result.margin <= -5 ? -1 : 0;
  const t = s.trace!;
  const amount = t.unit === 'rounds' ? delta : delta * roundSeconds(rs, enc);
  if (t.unit === 'seconds' && t.endsAt !== null) t.endsAt += amount * 1000;
  else t.remaining += amount;
  const time = remainingText(t, now);
  if (delta > 0) say(s, rs, 'success', 'traceGain', { name: node.name, time });
  else if (delta < 0) say(s, rs, 'failure', 'traceSlip', { name: node.name, time });
  else say(s, rs, 'info', 'traceHold', { name: node.name, time });
  const left = t.unit === 'seconds' && t.endsAt !== null ? t.endsAt - now : t.remaining;
  if (left <= 0) traceFinal(enc, s, rs, opts);
  return { session: s, result };
}

/** Disconnect: stops the trace, but the hacker is locked out of the network. */
export function disconnect(session: Session, rs: Ruleset, actor?: string): Session {
  const s = clone(session);
  s.trace = null;
  const h = hackerFor(s, actor);
  if (h) {
    h.status = 'locked-out';
    say(s, rs, 'warning', 'disconnect', { hacker: h.name });
  }
  return s;
}

export function gmStopTrace(session: Session, rs: Ruleset): Session {
  const s = clone(session);
  s.trace = null;
  say(s, rs, 'gm', 'traceStopped');
  return s;
}

/** Pause or resume a countdown. */
export function setPaused(session: Session, which: 'trace' | 'purge', paused: boolean, now = Date.now()): Session {
  const s = clone(session);
  const c = s[which];
  if (!c || c.paused === paused) return session;
  if (c.unit === 'seconds') {
    if (paused && c.endsAt !== null) {
      c.remaining = Math.max(0, Math.ceil((c.endsAt - now) / 1000));
      c.endsAt = null;
    } else if (!paused) c.endsAt = now + c.remaining * 1000;
  }
  c.paused = paused;
  return s;
}

/** Real-time mode: fire anything whose time has run out. Returns the same object if nothing changed. */
export function tick(enc: Encounter, session: Session, rs: Ruleset, opts: Opts = {}): Session {
  const now = opts.now ?? Date.now();
  const due = (c: Countdown | null) => !!c && c.unit === 'seconds' && !c.paused && c.endsAt !== null && c.endsAt <= now;
  if (!due(session.trace) && !due(session.purge)) return session;
  const s = clone(session);
  if (due(s.trace)) traceFinal(enc, s, rs, opts);
  if (due(s.purge)) executePurge(enc, s, rs);
  return s;
}

/** Combat rounds: advance one round. Round-based trace and purge count down. */
export function nextRound(enc: Encounter, session: Session, rs: Ruleset, opts: Opts = {}): Session {
  if (session.planning?.active) throw new Error('The attempt has not started yet');
  const s = clone(session);
  s.round += 1;
  say(s, rs, 'info', 'newRound', { round: s.round });
  const every = Math.floor(enc.complications?.every ?? 0);
  if (every > 0 && (s.round - 1) % every === 0 && !s.complete) drawComplication(enc, s, rs, opts);
  if (s.trace && s.trace.unit === 'rounds' && !s.trace.paused) {
    s.trace.remaining -= 1;
    const node = getNode(enc, s.trace.nodeId)!;
    if (s.trace.remaining <= 0) traceFinal(enc, s, rs, opts);
    else say(s, rs, 'warning', 'traceTick', { name: node.name, time: remainingText(s.trace, 0) });
  }
  if (s.purge && s.purge.unit === 'rounds' && !s.purge.paused) {
    s.purge.remaining -= 1;
    if (s.purge.remaining <= 0) executePurge(enc, s, rs);
  }
  return s;
}

// ---------------------------------------------------------------- threats, CP and dive crash

function diveCrash(enc: Encounter, s: Session, rs: Ruleset, h: HackerState, byThreat: boolean, opts: Opts) {
  h.status = 'crashed';
  const key: PhraseKey = s.connection === 'deep' ? 'diveCrashDeep' : s.connection === 'shallow' ? 'diveCrashShallow' : 'diveCrashBasic';
  say(s, rs, 'failure', key, { hacker: h.name, wait: byThreat ? '1 hour' : '1 minute' });
  if (byThreat && s.connection === 'deep' && setting<boolean>(rs, enc, 'deepDiveDamage')) {
    const rolls = rollDice(2, 10, opts.rng);
    say(s, rs, 'failure', 'deepDiveDamage', { hacker: h.name, damage: rolls[0]! + rolls[1]! });
  }
}

function damageCp(enc: Encounter, s: Session, rs: Ruleset, h: HackerState, threat: NetNode, opts: Opts) {
  const dice = rs.threatStats(threat.tier).damageDice;
  const dmg = rollDice(dice, 6, opts.rng).reduce((a, b) => a + b, 0);
  h.cp = Math.max(0, h.cp - dmg);
  say(s, rs, 'failure', 'threatHit', { name: threat.name, hacker: h.name, damage: dmg, cp: h.cp, maxCp: h.maxCp }, { nodeId: threat.id });
  if (h.cp === 0) {
    say(s, rs, 'failure', 'cpZero', { hacker: h.name });
    diveCrash(enc, s, rs, h, true, opts);
  }
}

function hostileThreat(enc: Encounter, session: Session, threatId: string): NetNode {
  const node = getNode(enc, threatId);
  if (!node || node.type !== 'threat') throw new Error('Not a threat');
  if (!session.threats[threatId]?.hostile || nodeState(session, threatId).destroyed) throw new Error('That threat is not hostile');
  return node;
}

function activeHacker(s: Session, actor?: string): HackerState {
  const h = hackerFor(s, actor);
  if (!h) throw new Error('No hacker');
  if (h.status !== 'connected') throw new Error(`${h.name} is not connected`);
  return h;
}

export type ThreatAction = 'attack' | 'evade' | 'process';

/** One round's action against a hostile Threat. */
export function threatAction(
  enc: Encounter,
  session: Session,
  rs: Ruleset,
  threatId: string,
  action: ThreatAction,
  check: CheckInput,
  opts: Opts = {},
): { session: Session; result: CheckResult } {
  const node = hostileThreat(enc, session, threatId);
  const s = clone(session);
  const h = activeHacker(s, check.actor);
  const t = s.threats[threatId]!;
  const result = rs.resolveCheck(check, checkDc(enc, session, rs, node, check));
  if (action === 'attack') {
    if (result.success) {
      t.integrity = Math.max(0, t.integrity - (result.margin >= 5 ? 2 : 1));
      if (t.integrity === 0) {
        t.hostile = false;
        st(s, node).destroyed = true;
        say(s, rs, 'success', 'threatDeleted', { name: node.name }, { nodeId: threatId });
      } else say(s, rs, 'success', 'threatMiss', { name: node.name, integrity: t.integrity, max: t.maxIntegrity }, { nodeId: threatId });
    } else damageCp(enc, s, rs, h, node, opts);
  } else if (action === 'evade') {
    if (result.success) say(s, rs, 'info', 'threatEvaded', { name: node.name, hacker: h.name }, { nodeId: threatId });
    else damageCp(enc, s, rs, h, node, opts);
  } else {
    if (result.success) {
      const heal = rollDice(1, 6, opts.rng)[0]! + h.intMod;
      h.cp = Math.min(h.maxCp, h.cp + Math.max(0, heal));
      say(s, rs, 'success', 'threatProcess', { hacker: h.name, amount: Math.max(0, heal), cp: h.cp, maxCp: h.maxCp }, { nodeId: threatId });
    } else say(s, rs, 'info', 'threatEvaded', { name: node.name, hacker: h.name }, { nodeId: threatId });
  }
  return { session: s, result };
}

/** A support hacker helps: the next attack has advantage. */
export function threatHelp(enc: Encounter, session: Session, rs: Ruleset, threatId: string, helperName: string): Session {
  const node = hostileThreat(enc, session, threatId);
  const s = clone(session);
  say(s, rs, 'info', 'threatHelp', { name: node.name, hacker: helperName }, { nodeId: threatId });
  return s;
}

export function gmSetThreat(enc: Encounter, session: Session, rs: Ruleset, threatId: string, patch: Partial<ThreatState>): Session {
  const node = getNode(enc, threatId);
  if (!node || node.type !== 'threat') throw new Error('Not a threat');
  const s = clone(session);
  const t = (s.threats[threatId] ??= threatState(rs, node));
  Object.assign(t, patch);
  if (patch.hostile) {
    st(s, node).discovered = true;
    delete st(s, node).destroyed;
    if (t.integrity <= 0) t.integrity = t.maxIntegrity;
    say(s, rs, 'warning', 'threatHostile', { name: node.name, integrity: t.integrity, dc: rs.nodeDc(node, { encounter: enc, session: s }) }, { nodeId: threatId });
  }
  return s;
}

// ---------------------------------------------------------------- modules and specials

export function useControl(enc: Encounter, session: Session, rs: Ruleset, nodeId: string, actor?: string): Session {
  const node = getNode(enc, nodeId);
  if (!node || node.type !== 'control') throw new Error('Not a control');
  const ns = nodeState(session, nodeId);
  if (!ns.unlocked) throw new Error('Control is locked');
  const s = clone(session);
  const h = hackerFor(s, actor);
  say(s, rs, 'success', 'controlUsed', { name: node.name, hacker: h?.name ?? 'Hacker', effect: ns.decoy ? 'Command accepted.' : node.content || 'Command accepted.' }, { nodeId });
  if (ns.decoy) pushLog(s, 'gm', 'decoy-control', `Decoy: ${node.name} did nothing.`, { nodeId, gmOnly: true });
  return s;
}

/** True if the hacker has an open Search node to use. */
export function canSearch(enc: Encounter, session: Session): boolean {
  return enc.nodes.some((n) => n.type === 'search' && isOpen(session, n.id));
}

export function search(enc: Encounter, session: Session, rs: Ruleset, term: string): { session: Session; found: NetNode[] } {
  if (!canSearch(enc, session)) throw new Error('No open Search node');
  const q = term.trim().toLowerCase();
  const s = clone(session);
  const found =
    q.length < 2
      ? []
      : enc.nodes.filter(
          (n) =>
            !nodeState(s, n.id).discovered &&
            canBeFound(n, s) &&
            !(n.type === 'alarm' && (n.variant ?? 'silent') === 'silent') &&
            (n.name.toLowerCase().includes(q) || n.content.toLowerCase().includes(q)),
        );
  for (const n of found) st(s, n).discovered = true;
  if (found.length) say(s, rs, 'success', 'searchFound', { term, names: found.map((n) => n.name).join(', ') });
  else say(s, rs, 'info', 'searchNothing', { term });
  return { session: s, found };
}

/** True if a node is magical for Detect Magic. */
export function isMagical(node: NetNode): boolean {
  return node.type === 'security' || node.magical === true || !!node.ward;
}

/**
 * Detect Magic (lock games): discovers every magical node that can be found,
 * concealed or not, and names what it found. Needs no Search node.
 */
export function detectMagic(enc: Encounter, session: Session, rs: Ruleset): { session: Session; found: NetNode[] } {
  const s = clone(session);
  // Wards: their auras show, glyphs are located and veils seen through. Ended wards leave nothing.
  const magical = (n: NetNode) => (n.ward ? !wardState(s, n.id).ended : isMagical(n));
  const found = enc.nodes.filter((n) => magical(n) && !nodeState(s, n.id).discovered && canBeFound(n, s));
  for (const n of found) st(s, n).discovered = true;
  for (const n of enc.nodes) {
    if (!n.ward || wardState(s, n.id).ended || !nodeState(s, n.id).discovered) continue;
    const ws = wardOf(s, n);
    ws.sensed = true;
    if (n.ward.kind !== 'seal') ws.found = true;
  }
  const all = enc.nodes.filter((n) => magical(n) && nodeState(s, n.id).discovered);
  if (all.length) {
    const names = all.map((n) => (n.ward?.school ? `${n.name} (${n.ward.school})` : n.name)).join(', ');
    pushLog(s, 'success', 'searchFound', phrase(rs, 'searchFound', { term: 'magic', names }));
  } else say(s, rs, 'info', 'searchNothing', { term: 'magic' });
  return { session: s, found };
}

// ---------------------------------------------------------------- GM controls

/** GM: open or close a node without a check. */
export function gmSetUnlocked(enc: Encounter, session: Session, ruleset: Ruleset, nodeId: string, unlocked: boolean): Session {
  const node = getNode(enc, nodeId);
  if (!node) throw new Error(`No node ${nodeId}`);
  if (node.type === 'entry' && !unlocked) throw new Error('Entry cannot be locked');
  const s = clone(session);
  if (unlocked) {
    pushLog(s, 'gm', 'gm-unlock', ruleset.messages.gmUnlock(node), { nodeId });
    logDiscovered(s, ruleset, onUnlock(enc, s, ruleset, node));
  } else {
    const ns = st(s, node);
    ns.discovered = true;
    ns.unlocked = false;
    delete ns.decoy;
    pushLog(s, 'gm', 'gm-lock', ruleset.messages.gmLock(node), { nodeId });
  }
  return s;
}

/** GM: show or hide a node from players. */
export function gmSetDiscovered(enc: Encounter, session: Session, ruleset: Ruleset, nodeId: string, discovered: boolean): Session {
  const node = getNode(enc, nodeId);
  if (!node) throw new Error(`No node ${nodeId}`);
  if (node.type === 'entry' && !discovered) throw new Error('Entry is always visible');
  const s = clone(session);
  const ns = st(s, node);
  ns.discovered = discovered;
  pushLog(s, 'gm', discovered ? 'gm-reveal' : 'gm-hide', discovered ? ruleset.messages.gmReveal(node) : ruleset.messages.gmHide(node), {
    nodeId,
    gmOnly: !discovered,
  });
  if (discovered && ns.unlocked && !ns.decoy) logDiscovered(s, ruleset, cascadeDiscover(enc, s, nodeId));
  return s;
}

/** GM: add a free-text line to the log. */
export function gmNote(session: Session, text: string, gmOnly = false): Session {
  const s = clone(session);
  pushLog(s, 'gm', 'gm-note', text, { gmOnly });
  return s;
}

export function gmSetConnection(session: Session, connection: ConnectionType): Session {
  const s = clone(session);
  s.connection = connection;
  return s;
}

export function gmSetRoot(session: Session, rs: Ruleset, root: boolean): Session {
  const s = clone(session);
  s.root = root;
  if (root) say(s, rs, 'gm', 'rootAccess', { name: 'GM' });
  return s;
}

export function gmAddHacker(session: Session, rs: Ruleset, name: string, intMod = 3, proficiency = 2): Session {
  const s = clone(session);
  let i = Object.keys(s.hackers).length + 1;
  while (s.hackers[`h${i}`]) i++;
  s.hackers[`h${i}`] = makeHacker(rs, `h${i}`, name, intMod, proficiency);
  return s;
}

export function gmUpdateHacker(
  session: Session,
  rs: Ruleset,
  id: string,
  patch: Partial<Pick<HackerState, 'name' | 'intMod' | 'proficiency' | 'cp' | 'feedback' | 'reliableTalent' | 'passivePerception' | 'tools' | 'dexMod' | 'toolProf'>>,
): Session {
  const s = clone(session);
  const h = s.hackers[id];
  if (!h) throw new Error(`No hacker ${id}`);
  const fullBefore = h.cp === h.maxCp;
  Object.assign(h, patch);
  h.maxCp = rs.maxCp(h.intMod, h.proficiency);
  if (patch.cp === undefined && (fullBefore || h.cp > h.maxCp)) h.cp = h.maxCp;
  h.cp = Math.max(0, Math.min(h.maxCp, h.cp));
  return s;
}

export function gmRemoveHacker(session: Session, id: string): Session {
  if (Object.keys(session.hackers).length <= 1) throw new Error('Keep at least one hacker');
  const s = clone(session);
  delete s.hackers[id];
  return s;
}

/** GM: let a crashed or locked-out hacker back in, with CP restored if it ran out. */
export function gmReconnect(session: Session, rs: Ruleset, id: string): Session {
  const s = clone(session);
  const h = s.hackers[id];
  if (!h) throw new Error(`No hacker ${id}`);
  h.status = 'connected';
  if (h.cp === 0) h.cp = h.maxCp;
  say(s, rs, 'info', 'reconnect', { hacker: h.name });
  return s;
}

/**
 * Brings a session in line with an encounter that was edited after the session started:
 * new nodes get their start state, deleted nodes are dropped.
 */
export function reconcileSession(enc: Encounter, session: Session, rs?: Ruleset): Session {
  const s = clone(session);
  // Sessions saved by stage 1 lack the newer fields.
  s.hackers ??= {};
  for (const [id, h] of Object.entries(s.hackers)) {
    if (!h.id && rs) s.hackers[id] = { ...makeHacker(rs, id, 'Hacker'), failures: h.failures ?? 0 };
  }
  if (rs && Object.keys(s.hackers).length === 0) s.hackers.h1 = makeHacker(rs, 'h1', 'Hacker');
  s.root ??= false;
  s.rank ??= 'visitor';
  s.showAllDcs ??= false;
  s.lockout ??= null;
  s.threats ??= {};
  s.trace ??= null;
  s.purge ??= null;
  s.copied ??= [];
  s.round ??= 1;
  s.connection ??= 'basic';
  s.formatVersion = SESSION_FORMAT_VERSION;

  const ids = new Set(enc.nodes.map((n) => n.id));
  for (const id of Object.keys(s.nodes)) if (!ids.has(id)) delete s.nodes[id];
  for (const id of Object.keys(s.threats)) if (!ids.has(id)) delete s.threats[id];
  if (s.trace && !ids.has(s.trace.nodeId)) s.trace = null;
  if (s.purge && !ids.has(s.purge.nodeId)) s.purge = null;
  if (s.lockout && !ids.has(s.lockout.nodeId)) s.lockout = null;
  s.copied = s.copied.filter((id) => ids.has(id));
  for (const n of enc.nodes) {
    if (!s.nodes[n.id]) {
      const parentOpen = n.parentId ? isOpen(s, n.parentId) && nodeState(s, n.parentId).discovered : true;
      s.nodes[n.id] = {
        discovered: n.type === 'entry' || (!concealed(n) && canBeFound(n, s) && (n.visibleAtStart || parentOpen)),
        unlocked: n.type === 'entry' || !n.locked,
      };
    }
    if (n.type === 'threat' && rs && !s.threats[n.id]) s.threats[n.id] = threatState(rs, n);
  }
  const e = entryNode(enc);
  s.nodes[e.id] = { discovered: true, unlocked: true };
  return s;
}

// ---------------------------------------------------------------- lockcraft (5e Lockpicking Sim)
// Lock-game actions. Kept in one block so the rest of this file stays in step with sfhs-public.

/** Every armed alarm and patrol that has not gone off yet hears the noise. */
function makeNoise(enc: Encounter, s: Session, rs: Ruleset, actor: string | undefined, opts: Opts) {
  for (const t of enc.nodes) {
    if ((t.type === 'alarm' || t.type === 'trace') && isLive(s, t) && !nodeState(s, t.id).fired) fireTrap(enc, s, rs, t, actor, opts);
  }
}

/**
 * Search a part for traps: Wisdom (Perception) or Intelligence (Investigation).
 * Finds every live, unfound trap guarding it whose DC the check meets.
 */
export function searchTraps(enc: Encounter, session: Session, rs: Ruleset, nodeId: string, check: CheckInput): { session: Session; found: NetNode[] } {
  const node = getNode(enc, nodeId);
  if (!node) throw new Error(`No node ${nodeId}`);
  if (!nodeState(session, nodeId).discovered) throw new Error('Players have not found that part');
  const s = clone(session);
  const found = trapsGuarding(enc, s, nodeId).filter(
    (t) => !(t.type === 'trace' && patrolRules(rs)) && !nodeState(s, t.id).discovered && check.total >= rs.nodeDc(t, { encounter: enc, session: s }),
  );
  for (const t of found) st(s, t).discovered = true;
  if (found.length) pushLog(s, 'warning', 'traps-found', `You find a trap on ${node.name}: ${found.map((t) => t.name).join(', ')}.`, { nodeId });
  else pushLog(s, 'info', 'traps-none', `You search ${node.name} and find no traps.`, { nodeId });
  return { session: s, found };
}

/**
 * Force a part with Strength (Athletics) against its DC. Loud either way:
 * every unsprung alarm rings and any patrol starts on its way.
 */
export function forceOpen(enc: Encounter, session: Session, rs: Ruleset, nodeId: string, check: CheckInput, opts: Opts = {}): { session: Session; result: CheckResult } {
  const node = getNode(enc, nodeId);
  if (!node) throw new Error(`No node ${nodeId}`);
  if (isCountermeasure(node.type) || node.type === 'threat') throw new Error('Traps and guardians cannot be forced');
  const block = attemptBlock(enc, session, nodeId, check.actor);
  if (block && block !== 'requires-open' && block !== 'puzzle') throw new Error(`Cannot force ${node.name}: ${block}`);
  if (node.puzzle && isArcanePuzzle(node.puzzle) && node.puzzle.mode !== 'or' && !nodeState(session, nodeId).puzzleSolved) throw new Error(`Magic holds ${node.name}. Brute force will not open it.`);
  const s = clone(session);
  const result = rs.resolveCheck(check, checkDc(enc, s, rs, node, check, forceDcAdjust(rs, enc)));
  if (result.success) {
    pushLog(s, 'success', 'forced', `CRACK: ${node.name} gives way to brute force. ${result.total} vs DC ${result.dc}.`, { nodeId });
    s.log.at(-1)!.publicText = `CRACK: ${node.name} gives way to brute force.`;
    logDiscovered(s, rs, onUnlock(enc, s, rs, node));
  } else {
    recordFailure(s, check.actor);
    pushLog(s, 'failure', 'force-failed', `${node.name} holds against the bar. ${result.total} vs DC ${result.dc}.`, { nodeId });
    s.log.at(-1)!.publicText = `${node.name} holds against the bar.`;
  }
  pushLog(s, 'warning', 'noise', 'The noise carries through the halls.', { nodeId });
  makeNoise(enc, s, rs, check.actor, opts);
  addNoise(enc, s, rs, 4, check.actor, opts);
  return { session: s, result };
}

/**
 * The Knock spell. While an Arcane Lock is active it only suppresses the Arcane Lock.
 * Otherwise it opens the chosen part outright, ignoring pins still unset. Its knock
 * is heard 300 feet away.
 */
export function castKnock(enc: Encounter, session: Session, rs: Ruleset, nodeId: string, actor?: string, opts: Opts = {}): Session {
  const node = getNode(enc, nodeId);
  if (!node) throw new Error(`No node ${nodeId}`);
  if (!nodeState(session, nodeId).discovered) throw new Error('Players have not found that part');
  if (isCountermeasure(node.type) || node.type === 'threat') throw new Error('Knock only opens locks');
  const s = clone(session);
  pushLog(s, 'warning', 'knock', `KNOCK: a loud knock rings out from ${node.name}, audible 300 feet away.`, { nodeId });
  if (node.ward?.kind === 'seal' && wardActive(node, s)) {
    // Like Arcane Lock, a seal on this part is only suppressed.
    const rounds = arcanaOf(rs).suppress.open;
    const ws = wardOf(s, node);
    ws.suppressedUntil = s.round + rounds;
    ws.sensed = true;
    pushLog(s, 'info', 'ward-suppressed', `The ${wardName(node, ws)} on ${node.name} is suppressed for ${rounds} rounds; the part itself stays shut.`, { nodeId });
    makeNoise(enc, s, rs, actor, opts);
    addNoise(enc, s, rs, 6, actor, opts);
    return s;
  }
  const arcane = enc.nodes.filter((n) => n.type === 'security' && !isOpen(s, n.id) && !nodeState(s, n.id).disarmed);
  if (arcane.length) {
    for (const a of arcane) logDiscovered(s, rs, onUnlock(enc, s, rs, a));
    pushLog(s, 'info', 'knock-arcane', 'The Arcane Lock is suppressed for 10 minutes instead; the lock itself stays shut.', { nodeId });
  } else if (!isOpen(s, nodeId)) {
    logDiscovered(s, rs, onUnlock(enc, s, rs, node));
  }
  makeNoise(enc, s, rs, actor, opts);
  addNoise(enc, s, rs, 6, actor, opts);
  return s;
}

/**
 * Dispel Magic on a part: ends a ward on it, an Arcane Lock or a magical trap.
 * A ward of a higher level than the slot needs a spellcasting ability check
 * against 10 + its level. Anything else is unaffected.
 */
export function castDispel(enc: Encounter, session: Session, rs: Ruleset, nodeId: string, slot = 3, check?: CheckInput): Session {
  const node = getNode(enc, nodeId);
  if (!node) throw new Error(`No node ${nodeId}`);
  if (!nodeState(session, nodeId).discovered) throw new Error('Players have not found that part');
  const s = clone(session);
  const A = arcanaOf(rs);
  const level = Math.max(1, Math.min(9, Math.trunc(Number(slot) || 3)));
  if (node.ward && !wardState(s, nodeId).ended) {
    const ws = wardOf(s, node);
    const name = wardName(node, ws);
    if (node.ward.level > level) {
      if (!check) throw new Error(`${name} is stronger than a ${ordinal(level)}-${A.level} ${A.dispel}. Roll a ${A.dispelAbility} check (DC ${dispelDc(node.ward)}).`);
      const result = rs.resolveCheck(check, dispelDc(node.ward));
      if (!result.success) {
        pushLog(s, 'failure', 'dispel-failed', `${A.dispel}: the ${name} on ${node.name} holds. ${result.total} vs DC ${result.dc}.`, { nodeId });
        s.log.at(-1)!.publicText = `${A.dispel}: the ${name} on ${node.name} holds.`;
        ws.sensed = true;
        return s;
      }
    }
    endWard(enc, s, rs, node, `${A.dispel}: the ${name} on ${node.name} unravels.`);
    return s;
  }
  if (!isMagical(node) || isOpen(s, nodeId) || nodeState(s, nodeId).disarmed) {
    pushLog(s, 'info', 'dispel-nothing', `${A.dispel}: nothing on ${node.name} to dispel.`, { nodeId });
    return s;
  }
  pushLog(s, 'success', 'dispel', `${A.dispel}: the magic on ${node.name} unravels.`, { nodeId });
  logDiscovered(s, rs, onUnlock(enc, s, rs, node));
  return s;
}

// ---------------------------------------------------------------- wards (arcana.ts)

const ordinal = (n: number) => (n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`);

function wardOf(s: Session, node: NetNode): WardState {
  return (st(s, node).ward ??= {});
}

/** What players call the ward: its name once identified, otherwise its kind. */
function wardName(node: NetNode, ws: WardState): string {
  if (!node.ward) return 'ward';
  if (ws.identified) return node.ward.name;
  return node.ward.kind === 'glyph' ? 'glyph' : node.ward.kind === 'veil' ? 'illusion' : 'magical seal';
}

/** Ends a ward for good. A veil ending shows the part it hid. */
function endWard(enc: Encounter, s: Session, rs: Ruleset, node: NetNode, text: string) {
  const ws = wardOf(s, node);
  ws.ended = true;
  ws.found = true;
  delete ws.suppressedUntil;
  pushLog(s, 'success', 'ward-ended', text, { nodeId: node.id });
  if (node.ward?.kind === 'veil') revealVeiled(enc, s, rs, node);
}

function revealVeiled(enc: Encounter, s: Session, rs: Ruleset, node: NetNode) {
  wardOf(s, node).found = true;
  const ns = st(s, node);
  if (!ns.discovered && canBeFound(node, s)) {
    ns.discovered = true;
    logDiscovered(s, rs, [node]);
    if (isOpen(s, node.id)) logDiscovered(s, rs, cascadeDiscover(enc, s, node.id));
  }
}

/** A glyph goes off: damage, or every alarm rings. Mutates the cloned session. */
function fireGlyph(enc: Encounter, s: Session, rs: Ruleset, node: NetNode, actor: string | undefined, opts: Opts) {
  const w = node.ward!;
  const ws = wardOf(s, node);
  ws.fired = true;
  ws.ended = true;
  ws.found = true;
  delete ws.suppressedUntil;
  const effect = w.effect ?? 'damage';
  if (effect === 'alarm') {
    pushLog(s, 'warning', 'glyph-alarm', `GLYPH: a ${w.name} on ${node.name} flares. Every alarm rings out.`, { nodeId: node.id });
    makeNoise(enc, s, rs, actor, opts);
    addNoise(enc, s, rs, noiseLimit(rs, enc), actor, opts);
    return;
  }
  const dice = parseDice(w.damage);
  if (effect === 'none' || !dice) {
    pushLog(s, 'warning', 'glyph', `GLYPH: a ${w.name} on ${node.name} goes off.${w.note ? ` ${w.note}` : ''}`, { nodeId: node.id });
    return;
  }
  const rolls = rollDice(dice.count, dice.die, opts.rng);
  const dmg = Math.max(0, rolls.reduce((a, b) => a + b, 0) + dice.plus);
  const save = w.save ? `, DC ${w.dc} ${w.save} save for half` : '';
  pushLog(s, 'failure', 'glyph', `GLYPH: a ${w.name} on ${node.name} erupts: ${dmg} ${w.damageType ?? ''} damage (${w.damage})${save}.`.replace('  ', ' '), { nodeId: node.id });
}

/**
 * A check against a ward.
 * find: Investigation against the caster's DC locates a glyph or seal on the part, and sees through any veil on the parts just past it.
 * identify: Arcana against identifyBase + level names the ward.
 * unravel: Arcana against the caster's DC ends a glyph or veil, or quiets a seal for a while. A glyph botched by 5 or more goes off.
 */
export function wardCheck(
  enc: Encounter,
  session: Session,
  rs: Ruleset,
  nodeId: string,
  purpose: WardPurpose,
  check: CheckInput,
  opts: Opts = {},
): { session: Session; result: CheckResult | null } {
  const node = getNode(enc, nodeId);
  if (!node) throw new Error(`No node ${nodeId}`);
  if (!nodeState(session, nodeId).discovered) throw new Error('Players have not found that part');
  const s = clone(session);
  const A = arcanaOf(rs);
  const w = node.ward && !wardState(s, nodeId).ended ? node.ward : undefined;
  if (purpose === 'find') {
    // Roll against the ward if there is one, else against nothing: players can't tell the difference.
    const targets: NetNode[] = [];
    if (w && w.kind !== 'veil') targets.push(node);
    targets.push(...childrenOf(enc, nodeId).filter((c) => veiled(c, s) && canBeFound(c, s)));
    let found = 0;
    let result: CheckResult | null = null;
    for (const t of targets) {
      const r = rs.resolveCheck(check, t.ward!.dc);
      result ??= r;
      if (!r.success) continue;
      found++;
      if (t.ward!.kind === 'veil') {
        pushLog(s, 'success', 'veil-seen', `The ${t.name} was hidden behind an illusion. You see through it.`, { nodeId: t.id });
        revealVeiled(enc, s, rs, t);
      } else {
        const ws = wardOf(s, t);
        ws.found = true;
        pushLog(s, 'warning', 'ward-found', t.ward!.kind === 'glyph' ? `You find a faint glyph worked into ${t.name}.` : `You find the traces of a magical seal on ${t.name}.`, { nodeId: t.id });
      }
    }
    if (!found) pushLog(s, 'info', 'ward-none', `You study ${node.name} closely and find nothing unusual.`, { nodeId });
    return { session: s, result };
  }
  if (!w || !wardKnown(s, nodeId)) throw new Error(`Nothing known on ${node.name} to ${purpose === 'identify' ? 'study' : 'unravel'}. Find it first (Investigation or ${A.detect}).`);
  const ws = wardOf(s, node);
  if (purpose === 'identify') {
    const result = rs.resolveCheck(check, identifyDc(rs, w));
    if (result.success) {
      ws.identified = true;
      const word = w.password ? ' It answers to a command word.' : '';
      pushLog(s, 'success', 'ward-identified', `You recognise the ${w.kind} on ${node.name}: ${w.name}, ${ordinal(w.level)} ${A.level}${w.school ? ` (${w.school})` : ''}.${word}${w.note ? ` ${w.note}` : ''}`, { nodeId });
      s.log.at(-1)!.publicText = s.log.at(-1)!.text;
    } else {
      pushLog(s, 'info', 'ward-unknown', `The pattern on ${node.name} eludes you. ${result.total} vs DC ${result.dc}.`, { nodeId });
      s.log.at(-1)!.publicText = `The pattern on ${node.name} eludes you.`;
    }
    return { session: s, result };
  }
  // unravel
  if (!wardActive(node, s)) throw new Error(`The ${wardName(node, ws)} on ${node.name} is already quiet.`);
  const result = rs.resolveCheck(check, w.dc);
  const name = wardName(node, ws);
  if (result.success) {
    if (w.kind === 'seal') {
      ws.suppressedUntil = s.round + A.suppress.unravel;
      pushLog(s, 'success', 'ward-suppressed', `You pick apart the ${name} on ${node.name}. It falls quiet for ${A.suppress.unravel} rounds.`, { nodeId });
    } else {
      endWard(enc, s, rs, node, `You unravel the ${name} on ${node.name}. It fades harmlessly.`);
    }
    s.log.at(-1)!.publicText = s.log.at(-1)!.text;
  } else {
    recordFailure(s, check.actor);
    pushLog(s, 'failure', 'ward-unravel-failed', `The ${name} on ${node.name} resists you. ${result.total} vs DC ${result.dc}.`, { nodeId });
    s.log.at(-1)!.publicText = `The ${name} on ${node.name} resists you.`;
    if (w.kind === 'glyph' && result.margin <= -5) fireGlyph(enc, s, rs, node, check.actor, opts);
  }
  return { session: s, result };
}

/**
 * Speak a command word at a part. The ward's word quiets it for a minute (a glyph lets you pass);
 * otherwise it is tried as the part's own password, as the 'password' action does.
 */
export function speakWard(enc: Encounter, session: Session, rs: Ruleset, nodeId: string, text: string): Session {
  const node = getNode(enc, nodeId);
  if (!node) throw new Error(`No node ${nodeId}`);
  if (!nodeState(session, nodeId).discovered) throw new Error('Players have not found that part');
  const s = clone(session);
  const said = text.trim().slice(0, 100);
  if (node.ward && wardActive(node, s) && wordMatches(node.ward, said)) {
    const rounds = arcanaOf(rs).suppress.word;
    const ws = wardOf(s, node);
    ws.suppressedUntil = s.round + rounds;
    ws.sensed = true;
    pushLog(s, 'success', 'ward-word', `The word is right: the ${wardName(node, ws)} on ${node.name} dims and lets you pass for ${rounds} rounds.`, { nodeId });
  } else if (node.password && !attemptBlock(enc, s, nodeId)) {
    // Not the ward's word: try it as the part's own key or password.
    return enterPassword(enc, session, rs, nodeId, said);
  } else {
    pushLog(s, 'info', 'ward-word-wrong', `You try a word at ${node.name}. Nothing happens.`, { nodeId });
  }
  return s;
}

/** GM: set a ward's state by hand (found, identified, ended, or suppressed for some rounds). */
export function gmSetWard(enc: Encounter, session: Session, nodeId: string, patch: Partial<Pick<WardState, 'sensed' | 'found' | 'identified' | 'ended'>> & { suppressRounds?: number }): Session {
  const node = getNode(enc, nodeId);
  if (!node?.ward) throw new Error('No ward there');
  const s = clone(session);
  const ws = wardOf(s, node);
  for (const k of ['sensed', 'found', 'identified', 'ended'] as const) if (typeof patch[k] === 'boolean') ws[k] = patch[k];
  if (typeof patch.suppressRounds === 'number') {
    if (patch.suppressRounds > 0) ws.suppressedUntil = s.round + Math.min(1000, Math.trunc(patch.suppressRounds));
    else delete ws.suppressedUntil;
  }
  if (node.ward.kind === 'veil' && (ws.found || ws.ended)) {
    const ns = st(s, node);
    if (!ns.discovered && canBeFound(node, s) && pathOpen(enc, s, node.id)) ns.discovered = true;
  }
  pushLog(s, 'gm', 'gm-ward', `GM: ward on ${node.name} updated.`, { nodeId, gmOnly: true });
  return s;
}

/** Rounds that each lock action uses, from the ruleset's optional roundsPerAttempt setting. */
export function roundsPerAttempt(rs: Ruleset, enc: Encounter): number {
  if (!rs.settings.some((d) => d.key === 'roundsPerAttempt')) return 0;
  return Math.max(0, Math.floor(setting<number>(rs, enc, 'roundsPerAttempt')));
}

/** Lets time pass after a lock action, so patrols and acid keep pressure on retries. */
export function spendTime(enc: Encounter, session: Session, rs: Ruleset, opts: Opts = {}): Session {
  const n = timeMode(rs, enc) === 'rounds' ? roundsPerAttempt(rs, enc) : 0;
  let s = session;
  for (let i = 0; i < n; i++) s = nextRound(enc, s, rs, opts);
  return s;
}

/** True when the ruleset has the optional pickBreakage setting and it is on. */
export function pickBreakageOn(rs: Ruleset, enc: Encounter): boolean {
  return rs.settings.some((d) => d.key === 'pickBreakage') && setting<boolean>(rs, enc, 'pickBreakage');
}

/** Pick checks are thieves' tools checks: every part except other-approach (skill) parts. */
export function usesPicks(node: NetNode): boolean {
  return node.type !== 'skill' && node.type !== 'entry';
}

/** Throws if pick breakage is on and the picker has no picks left. */
export function assertHasPicks(enc: Encounter, session: Session, rs: Ruleset, nodeId: string, actor?: string) {
  const node = getNode(enc, nodeId);
  const h = hackerFor(session, actor);
  if (node && h && usesPicks(node) && pickBreakageOn(rs, enc) && h.cp <= 0) throw new Error(`${h.name} has no picks left`);
}

/** After a pick attempt: failing by 5 or more snaps a pick, when pick breakage is on. */
export function afterPick(enc: Encounter, session: Session, rs: Ruleset, nodeId: string, result: CheckResult, actor?: string): Session {
  const node = getNode(enc, nodeId);
  const tools = hackerFor(session, actor)?.tools ?? 'standard';
  const snapAt = tools === 'bent' ? -3 : -5;
  if (!node || !usesPicks(node) || !pickBreakageOn(rs, enc) || result.margin > snapAt || tools === 'dwarven') return session;
  const s = clone(session);
  const h = hackerFor(s, actor);
  if (!h) return s;
  h.cp = Math.max(0, h.cp - 1);
  addNoise(enc, s, rs, 1, actor, {});
  pushLog(s, 'failure', 'pick-broken', `SNAP: ${h.name}'s pick breaks in ${node.name}. ${h.cp} left.`, { nodeId });
  if (h.cp === 0) pushLog(s, 'warning', 'picks-out', `${h.name} has no picks left. Force it, find a key, or borrow some tools.`, { nodeId });
  return s;
}

/** Reliable Talent: on a check the app rolled, any d20 below 10 counts as 10. */
export function applyReliableTalent(session: Session, rs: Ruleset, check: CheckInput): CheckInput {
  const h = hackerFor(session, check.actor);
  if (!h?.reliableTalent || !check.dice?.length) return check;
  if (check.dice.every((d) => d >= 10)) return check;
  const dice = check.dice.map((d) => Math.max(10, d));
  return { ...check, dice, total: rs.totalFromDice(dice, check.bonus ?? 0, check.mode) };
}

/** Passive Perception: spots hidden traps on found parts whose DC is at or below the best passive score. */
export function passiveSpot(enc: Encounter, session: Session, rs: Ruleset): Session {
  const best = Math.max(0, ...Object.values(session.hackers).map((h) => h.passivePerception ?? 0));
  if (best <= 0) return session;
  const spotted = enc.nodes.filter(
    (t) =>
      isCountermeasure(t.type) &&
      t.type !== 'fake-shell' &&
      !(t.type === 'trace' && patrolRules(rs)) &&
      isLive(session, t) &&
      !nodeState(session, t.id).discovered &&
      guardedIds(enc, t).some((g) => nodeState(session, g).discovered) &&
      rs.nodeDc(t, { encounter: enc, session }) <= best,
  );
  if (!spotted.length) return session;
  const s = clone(session);
  for (const t of spotted) st(s, t).discovered = true;
  pushLog(s, 'warning', 'passive-spot', `A sharp eye catches it: ${spotted.map((t) => t.name).join(', ')}.`);
  return s;
}

// ---------------------------------------------------------------- lock character (5e Lockpicking Sim)
// Puzzles, makers, condition, noise, tools and curses. Every setting is optional,
// so a ruleset without them (the Esper Genesis fixture) behaves exactly as before.

function lockSetting<T extends number | boolean | string>(rs: Ruleset, enc: Encounter, key: string, fallback: T): T {
  return rs.settings.some((d) => d.key === key) ? setting<T>(rs, enc, key) : fallback;
}

export function lockMaker(rs: Ruleset, enc: Encounter): string {
  return lockSetting<string>(rs, enc, 'maker', 'none');
}

export function lockCondition(rs: Ruleset, enc: Encounter): string {
  return lockSetting<string>(rs, enc, 'condition', 'sound');
}

export function lockCurse(rs: Ruleset, enc: Encounter): string {
  return lockSetting<string>(rs, enc, 'curse', 'none');
}

export function noiseLimit(rs: Ruleset, enc: Encounter): number {
  return Math.max(0, Math.floor(lockSetting<number>(rs, enc, 'noiseLimit', 0)));
}

/** Frozen or flooded locks must be thawed or drained before picking. */
export function needsTreatment(rs: Ruleset, enc: Encounter, session: Session): 'frozen' | 'flooded' | null {
  const c = lockCondition(rs, enc);
  return (c === 'frozen' || c === 'flooded') && !session.treated ? c : null;
}

/** A puzzle that is still barring the part: the check is done (or can only give hints and has given them all). */
function puzzleWaiting(node: NetNode, ns: NodeState): boolean {
  const p = node.puzzle;
  if (!p || ns.puzzleSolved || p.mode === 'or' || p.mode === 'edge') return false;
  if (p.mode === 'and') return !!ns.checkPassed;
  return (ns.hints ?? 0) >= maxHints(p);
}

/** Extra DC when forcing: dwarven iron is tougher, rust makes it easier. */
function forceDcAdjust(rs: Ruleset, enc: Encounter): number {
  return (lockMaker(rs, enc) === 'dwarven' ? 5 : 0) + (lockCondition(rs, enc) === 'rusted' ? -5 : 0);
}

/** Adds noise; at the limit the watch is called once (every alarm rings, every patrol sets out). */
export function addNoise(enc: Encounter, s: Session, rs: Ruleset, amount: number, actor: string | undefined, opts: Opts) {
  const limit = noiseLimit(rs, enc);
  if (limit <= 0 || amount <= 0) return;
  s.noise = (s.noise ?? 0) + amount;
  if (!s.noiseAlerted && s.noise >= limit) {
    s.noiseAlerted = true;
    pushLog(s, 'warning', 'watch-alerted', 'Too much noise. Somewhere above, the watch stirs: alarms ring and patrols set out.');
    const walking = s.trace;
    makeNoise(enc, s, rs, actor, opts);
    if (walking && patrolRules(rs)) {
      const node = getNode(enc, walking.nodeId)!;
      shiftCountdown(rs, enc, walking, -2);
      pushLog(s, 'warning', 'patrol-hurries', `The patrol heard that and quickens its step. ${remainingText(walking, opts.now ?? Date.now())} left.`, { nodeId: node.id });
      if (countdownLeft(walking, opts.now ?? Date.now()) <= 0) traceFinal(enc, s, rs, opts);
    }
  }
}

/** GM: the halls fall quiet again. */
export function gmQuiet(session: Session): Session {
  const s = clone(session);
  s.noise = 0;
  s.noiseAlerted = false;
  pushLog(s, 'gm', 'gm-quiet', 'The halls fall quiet again.');
  return s;
}

export const TOOL_QUALITY: { id: import('./types').ToolQuality; label: string; bonus: number; help: string }[] = [
  { id: 'standard', label: "Thieves' tools", bonus: 0, help: 'A standard set.' },
  { id: 'masterwork', label: 'Masterwork picks', bonus: 2, help: '+2 to pick.' },
  { id: 'dwarven', label: 'Dwarven pick set', bonus: 1, help: '+1 to pick, and these picks never break.' },
  { id: 'bent', label: 'Bent wire', bonus: -2, help: '-2 to pick, and it snaps on a failure by 3 or more when picks can break.' },
  { id: 'improvised', label: 'Hairpin (improvised)', bonus: -5, help: '-5 to pick.' },
];

/** Adds the lockpicker's tool quality to a pick check. */
export function applyTools(enc: Encounter, session: Session, nodeId: string, check: CheckInput): CheckInput {
  const node = getNode(enc, nodeId);
  const h = hackerFor(session, check.actor);
  const bonus = TOOL_QUALITY.find((t) => t.id === (h?.tools ?? 'standard'))?.bonus ?? 0;
  if (!node || !usesPicks(node) || node.puzzle || !bonus) return check;
  return { ...check, total: check.total + bonus, bonus: (check.bonus ?? 0) + bonus };
}

/** Throws if the lock must be thawed or drained before this part can be picked. */
export function assertTreated(enc: Encounter, session: Session, rs: Ruleset, nodeId: string) {
  const node = getNode(enc, nodeId);
  const need = needsTreatment(rs, enc, session);
  if (node && usesPicks(node) && need) throw new Error(need === 'frozen' ? 'The lock is frozen solid. Thaw it first.' : 'The lock is full of water. Drain it first.');
}

/** Thaw a frozen lock or drain a flooded one. Takes 3 rounds. */
export function treatLock(enc: Encounter, session: Session, rs: Ruleset, opts: Opts = {}): Session {
  const need = needsTreatment(rs, enc, session);
  if (!need) throw new Error('The lock needs no thawing or draining');
  let s = clone(session);
  s.treated = true;
  pushLog(
    s,
    'success',
    'lock-treated',
    need === 'frozen' ? 'Flame and patience: the ice in the keyway melts and drips away.' : 'You tip the lock, the water runs out, and the pins move freely again.',
  );
  if (timeMode(rs, enc) === 'rounds') for (let i = 0; i < 3; i++) s = nextRound(enc, s, rs, opts);
  return s;
}

const PUZZLE_NAMES: Record<string, string> = {
  runes: 'runes',
  rings: 'rings',
  riddle: 'riddle',
  sigil: 'sigil',
  elements: 'sockets',
  dial: 'dial',
  wards: 'wards',
  levers: 'levers',
  tiles: 'seal',
};

/** What a wrong answer looks and sounds like, per puzzle kind. */
const WRONG_TEXT: Record<string, string> = {
  dial: 'The handle will not turn. The wheels have not dropped.',
  wards: 'The cut key catches on a ward and will not turn.',
  levers: 'A lever rises too far and the detector trips with a click. Everything drops back.',
};

/** What a hint feels like, per puzzle kind. */
const HINT_TEXT: Record<string, string> = {
  dial: 'With an ear to the door you hear a wheel drop into place',
  wards: 'Peering into the keyway with a candle, you make out another ward',
  levers: 'Your pick finds the gate of another lever',
};

/**
 * A successful check on a part with a puzzle that it doesn't simply open. Returns
 * null when the ordinary pick rules apply (no puzzle, solved, "or" mode, or a failure).
 */
export function puzzleHack(enc: Encounter, session: Session, rs: Ruleset, nodeId: string, check: CheckInput): { session: Session; result: CheckResult } | null {
  const node = getNode(enc, nodeId);
  const p = node?.puzzle;
  if (!node || !p || p.mode === 'or' || p.mode === 'edge' || nodeState(session, nodeId).puzzleSolved) return null;
  const block = attemptBlock(enc, session, nodeId, check.actor);
  if (block) throw new Error(`Cannot attempt ${nodeId}: ${block}`);
  const result = rs.resolveCheck(check, checkDc(enc, session, rs, node, check));
  if (!result.success) return null;
  const s = clone(session);
  const ns = st(s, node);
  const what = PUZZLE_NAMES[p.kind] ?? 'puzzle';
  if (p.mode === 'and') {
    ns.checkPassed = true;
    const still = isArcanePuzzle(p) ? `${node.name} yields to your skill, but its ${what} still bar the way.` : `The first of ${node.name} yields to your pick, but its ${what} still hold.`;
    pushLog(s, 'success', 'puzzle-check', `${still} ${result.total} vs DC ${result.dc}.`, { nodeId });
    s.log.at(-1)!.publicText = still;
  } else {
    ns.hints = Math.min(maxHints(p), (ns.hints ?? 0) + 1);
    const done = ns.hints >= maxHints(p);
    pushLog(
      s,
      'success',
      isArcanePuzzle(p) ? 'puzzle-hint' : `${p.kind}-hint`,
      `${HINT_TEXT[p.kind] ?? `Study of ${node.name} reveals part of the ${what}`} (${ns.hints} of ${maxHints(p)}).${done ? ' That is all study can tell you.' : ''} ${result.total} vs DC ${result.dc}.`,
      { nodeId },
    );
    s.log.at(-1)!.publicText = `${HINT_TEXT[p.kind] ?? `Study of ${node.name} reveals part of the ${what}`}.`;
  }
  return { session: s, result };
}

/** Answer a puzzle. Right: it may open the part. Wrong: a failed attempt, and a sigil lashes back. */
export function solvePuzzle(enc: Encounter, session: Session, rs: Ruleset, nodeId: string, answer: unknown, actor?: string, opts: Opts = {}): Session {
  const node = getNode(enc, nodeId);
  const p = node?.puzzle;
  if (!node || !p) throw new Error('That part has no puzzle');
  const ns0 = nodeState(session, nodeId);
  if (ns0.puzzleSolved || ns0.unlocked) throw new Error('Already solved');
  const block = attemptBlock(enc, session, nodeId, actor);
  if (block && block !== 'puzzle') throw new Error(`Cannot attempt ${node.name}: ${block}`);
  const s = clone(session);
  const ns = st(s, node);
  const what = PUZZLE_NAMES[p.kind] ?? 'puzzle';
  const who = hackerFor(s, actor);
  if (p.mode === 'edge') return solveForEdge(s, node, answer, who?.name);
  if (checkAnswer(p, answer)) {
    ns.puzzleSolved = true;
    const opens = p.mode !== 'and' || ns.checkPassed;
    pushLog(
      s,
      'success',
      isArcanePuzzle(p) ? 'puzzle-solved' : 'mech-solved',
      isArcanePuzzle(p)
        ? opens
          ? `The ${what} answer. ${node.name} opens.`
          : `The ${what} fall quiet. Now the mechanism of ${node.name} itself.`
        : opens
          ? `The ${what} give${p.kind === 'dial' ? 's' : ''} way. ${node.name} opens.`
          : `The ${what} give${p.kind === 'dial' ? 's' : ''} way. Now the rest of ${node.name}.`,
      { nodeId },
    );
    if (opens) logDiscovered(s, rs, onUnlock(enc, s, rs, node));
    return s;
  }
  ns.puzzleTries = (ns.puzzleTries ?? 0) + 1;
  recordFailure(s, who?.id);
  pushLog(s, 'failure', isArcanePuzzle(p) ? 'puzzle-wrong' : 'mech-wrong', WRONG_TEXT[p.kind] ?? `The ${what} flare and fade. That was not the answer.`, { nodeId });
  if (p.kind === 'sigil') {
    pushLog(
      s,
      'failure',
      'backlash',
      `The sigil lashes back at ${who?.name ?? 'the picker'}: ${Math.max(1, node.tier)}d6 force damage (DC 13 Constitution save for half).`,
      { nodeId },
    );
  }
  if (!s.root) {
    for (const trap of trapsGuarding(enc, s, nodeId)) {
      const trig = triggerOf(rs, trap);
      if (trig === 'fail' || (trig === 'fail5' && p.kind === 'sigil')) fireTrap(enc, s, rs, trap, who?.id, opts);
    }
    if (s.failures === enc.failureThreshold) {
      pushLog(s, 'warning', 'failure-threshold', rs.messages.failureThreshold(s.failures, enc.failureThreshold));
      for (const trap of enc.nodes.filter((t) => isCountermeasure(t.type) && isLive(s, t) && triggerOf(rs, t) === 'threshold')) {
        fireTrap(enc, s, rs, trap, who?.id, opts);
      }
    }
  }
  addNoise(enc, s, rs, p.kind === 'sigil' ? 2 : 1, who?.id, opts);
  return s;
}

const WHISPERS = [
  'You are not the first hand to touch me. The others are still here.',
  'Turn back, little thief. I know your name now.',
  'Closer. Closer. Let me see your face.',
  'Every pin you set is a year I take.',
  'They left me in the dark too.',
];

/**
 * After a failed pick: you feel how close it was, the noise carries, a gnomish
 * spring may jab, and a cursed lock may bite or whisper.
 */
export function afterFailedPick(enc: Encounter, session: Session, rs: Ruleset, nodeId: string, result: CheckResult, actor?: string, opts: Opts = {}): Session {
  const node = getNode(enc, nodeId);
  if (!node || result.success || !usesPicks(node)) return session;
  const s = clone(session);
  const h = hackerFor(s, actor);
  const name = h?.name ?? 'the picker';
  const maker = lockMaker(rs, enc);
  const window = maker === 'elven' ? 4 : 2;
  if (result.margin >= -window && !node.puzzle) {
    pushLog(s, 'info', 'near-miss', `${node.name} gives a little under the pick. So close.`, { nodeId });
  } else if (result.margin <= -10 && !node.puzzle) {
    pushLog(s, 'info', 'far-miss', `Nothing. ${node.name} sits like stone.`, { nodeId });
  }
  if (maker !== 'elven') addNoise(enc, s, rs, result.margin <= -5 ? 2 : 1, actor, opts);
  if (maker === 'gnomish' && !s.springSprung && result.margin <= -5) {
    s.springSprung = true;
    pushLog(s, 'failure', 'gnome-spring', `A gnomish spring snaps out of the keyway and jabs ${name}: 1d4 piercing.`, { nodeId });
  }
  const curse = lockCurse(rs, enc);
  if (curse === 'mimic') {
    let ambushed = false;
    if (!s.mimicAwake) {
      s.mimicAwake = true;
      ambushed = !!s.curseSpotted;
      pushLog(s, 'warning', 'mimic-wakes', 'The keyhole splits into a mouth full of teeth. The lock is a mimic!', { nodeId });
    }
    if (ambushed) pushLog(s, 'info', 'mimic-miss', `${name} saw it coming and snatches their hand back. The mimic bites empty air.`, { nodeId });
    else pushLog(s, 'failure', 'mimic-bite', `The mimic bites ${name}: +5 to hit, 1d8 + 3 piercing. On a hit, DC 13 Strength save or be stuck fast.`, { nodeId });
  } else if (curse === 'soulbound') {
    const line = WHISPERS[(s.failures + node.tier) % WHISPERS.length]!;
    pushLog(s, 'warning', 'whisper', `The lock whispers to ${name}: "${line}" DC 13 Wisdom save or be frightened until the end of their next turn${s.curseSpotted ? ' (advantage on the save: they knew it was coming)' : ''}.`, { nodeId });
  } else if (curse === 'spiteful' && !s.root && result.margin <= (s.curseSpotted ? -10 : -5)) {
    const back = s.lastOpened ? getNode(enc, s.lastOpened) : undefined;
    if (back && isOpen(s, back.id)) {
      const bs = st(s, back);
      bs.unlocked = false;
      delete bs.checkPassed;
      delete s.lastOpened;
      pushLog(s, 'failure', 'spite', `The lock fights back: ${back.name} springs shut again with a vicious snap.`, { nodeId: back.id });
    }
  }
  return s;
}

/** What the picker notices as they kneel: the maker's mark and the lock's state. */
function openingNotes(enc: Encounter, s: Session, rs: Ruleset) {
  const maker = lockMaker(rs, enc);
  const notes: Record<string, string> = {
    dwarven: 'Dwarven work: heavy iron, hard to force.',
    elven: 'Elven work: fine and quiet. You will feel the pins from far off.',
    gnomish: 'Gnomish work: brass, gears, and probably a surprise.',
  };
  if (notes[maker]) pushLog(s, 'info', 'maker', notes[maker]!);
  if (maker === 'guild') {
    const traps = enc.nodes.filter((t) => isCountermeasure(t.type) && t.armed && t.type !== 'fake-shell');
    const first = traps[0];
    pushLog(
      s,
      'info',
      'maker',
      `A guild mark is scratched beside the keyhole. In thieves' cant it reads: "${traps.length ? `${traps.length} trap${traps.length > 1 ? 's' : ''}. Mind the ${first!.name}.` : 'Clean. No traps.'}"`,
    );
  }
  const cond: Record<string, string> = {
    rusted: 'Rust crusts the keyway: hard to pick, but it might give to a good shove.',
    oiled: 'The lock is freshly oiled. The pins move sweetly.',
    frozen: 'Ice fills the keyway. Nothing will move until it is thawed.',
    flooded: 'Water fills the lock. It must be drained before it can be picked.',
  };
  const c = lockCondition(rs, enc);
  if (cond[c]) pushLog(s, 'info', 'condition', cond[c]!);
  const curse = lockCurse(rs, enc);
  if (curse !== 'none') pushLog(s, 'gm', 'curse', curse === 'mimic' ? 'This lock is a mimic. It wakes on the first failed pick.' : curse === 'spiteful' ? 'This lock is spiteful. A pick failed by 5 or more springs the last opened part shut again.' : 'This lock is soulbound. It whispers on every failed pick.', { gmOnly: true });
}

// ---------------------------------------------------------------- patrols (5e Lockpicking Sim)
// A patrol is its own thing, not a trap on a pin: it walks its rounds from the
// start, can't be picked, and is held off by distracting it. Only rulesets with
// the distractRounds setting use these rules; others keep the hacking trace.

/** True when the ruleset runs patrols as distractable walkers rather than hackable traces. */
export function patrolRules(rs: Ruleset): boolean {
  return rs.settings.some((d) => d.key === 'distractRounds');
}

function assertNotPatrol(rs: Ruleset, node: NetNode) {
  if (node.type === 'trace' && patrolRules(rs)) throw new Error('A patrol cannot be picked. Distract it instead.');
}

/** Moves a countdown by whole rounds (seconds mode: rounds times the round length). */
function shiftCountdown(rs: Ruleset, enc: Encounter, c: Countdown, rounds: number) {
  if (c.unit === 'rounds') c.remaining = Math.max(0, c.remaining + rounds);
  else {
    const secs = rounds * roundSeconds(rs, enc);
    if (c.endsAt !== null) c.endsAt += secs * 1000;
    else c.remaining = Math.max(0, c.remaining + secs);
  }
}

function countdownLeft(c: Countdown, now: number): number {
  return c.unit === 'seconds' && c.endsAt !== null ? c.endsAt - now : c.remaining;
}

/** Notes that a lockpicker has started on the lock. From then on they are too busy to distract the patrol. */
export function markPicker(session: Session, actor?: string): Session {
  const h = hackerFor(session, actor);
  if (!h || session.pickers?.includes(h.id)) return session;
  const s = clone(session);
  s.pickers = [...(s.pickers ?? []), h.id];
  return s;
}

/** Lock parts opened so far (pins, wards, the bolt and so on), not counting traps or the keyhole itself. */
export function partsOpen(enc: Encounter, session: Session): number {
  return enc.nodes.filter((n) => n.type !== 'entry' && n.locked && !isCountermeasure(n.type) && isOpen(session, n.id)).length;
}

/** Parts that must be open before people other than the lockpicker can distract the patrol. */
export function distractAfter(rs: Ruleset, enc: Encounter): number {
  return Math.max(0, Math.floor(lockSetting<number>(rs, enc, 'distractAfter', 2)));
}

/** Rounds a successful distraction buys. */
export function distractRounds(rs: Ruleset, enc: Encounter): number {
  return Math.max(0, Math.floor(lockSetting<number>(rs, enc, 'distractRounds', 2)));
}

/** The DC to distract the patrol now: its own DC, +1 for every earlier distraction. */
export function distractDc(enc: Encounter, session: Session, rs: Ruleset, check?: CheckInput): number | null {
  const node = session.trace ? getNode(enc, session.trace.nodeId) : undefined;
  if (!node) return null;
  return checkDc(enc, session, rs, node, check, session.distractions ?? 0);
}

export type DistractBlock = 'no-patrol' | 'busy' | 'too-soon';

/**
 * Who may distract the patrol. Before anyone starts on the lock, anyone (the
 * lockpicker included). Once picking starts, the lockpicker is busy, and the
 * others can only slip away once more than `distractAfter` parts are open.
 */
export function distractBlock(enc: Encounter, session: Session, rs: Ruleset, actor?: string): DistractBlock | null {
  if (!session.trace || !patrolRules(rs)) return 'no-patrol';
  const started = (session.pickers ?? []).length > 0;
  if (!started) return null;
  if (actor && session.pickers!.includes(actor)) return 'busy';
  if (partsOpen(enc, session) <= distractAfter(rs, enc)) return 'too-soon';
  return null;
}

/**
 * Distract the patrol. Success buys `distractRounds` rounds and makes them more
 * suspicious (DC +1 next time). Failing by 5 or more hurries them on by a round.
 */
export function distractPatrol(
  enc: Encounter,
  session: Session,
  rs: Ruleset,
  check: CheckInput,
  who: { actor?: string; name?: string } = {},
  opts: Opts = {},
): { session: Session; result: CheckResult } {
  const actor = who.actor && session.hackers[who.actor] ? who.actor : undefined;
  const block = distractBlock(enc, session, rs, actor);
  if (block === 'no-patrol') throw new Error('There is no patrol on its way to distract');
  if (block === 'busy') throw new Error(`${session.hackers[actor!]!.name} is busy at the lock. Someone else must draw the patrol off.`);
  if (block === 'too-soon') throw new Error(`The others can only slip away to distract the patrol once more than ${distractAfter(rs, enc)} parts of the lock are open.`);
  const now = opts.now ?? Date.now();
  const node = getNode(enc, session.trace!.nodeId)!;
  const s = clone(session);
  const t = s.trace!;
  const name = (actor ? s.hackers[actor]!.name : who.name?.trim()) || 'Someone';
  const result = rs.resolveCheck(check, distractDc(enc, session, rs, check)!);
  if (result.success) {
    s.distractions = (s.distractions ?? 0) + 1;
    shiftCountdown(rs, enc, t, distractRounds(rs, enc));
    const text = `DISTRACTED: ${name} draws ${node.name} away. ${remainingText(t, now)} until they are back, and they are growing suspicious.`;
    pushLog(s, 'success', 'patrol-distracted', `${text} ${result.total} vs DC ${result.dc}; next time DC ${result.dc + 1}.`, { nodeId: node.id });
    s.log.at(-1)!.publicText = text;
  } else if (result.margin <= -5) {
    shiftCountdown(rs, enc, t, -1);
    const text = `${node.name} sees through ${name}'s ruse and hurries on. ${remainingText(t, now)} left.`;
    pushLog(s, 'failure', 'patrol-not-fooled', `${text} ${result.total} vs DC ${result.dc}.`, { nodeId: node.id });
    s.log.at(-1)!.publicText = text;
  } else {
    const text = `${node.name} doesn't take ${name}'s bait. ${remainingText(t, now)} left.`;
    pushLog(s, 'info', 'patrol-ignores', `${text} ${result.total} vs DC ${result.dc}.`, { nodeId: node.id });
    s.log.at(-1)!.publicText = text;
  }
  if (countdownLeft(t, now) <= 0) traceFinal(enc, s, rs, opts);
  return { session: s, result };
}

/** True for lock rulesets (they have a noise meter); the hacking fixture keeps hacking behaviour. */
export function lockRules(rs: Ruleset): boolean {
  return rs.settings.some((d) => d.key === 'noiseLimit');
}

/**
 * The bolt is drawn: every pin, ward and bolt counts as open, so whatever sits
 * behind them (contents, mechanisms, traps on them) can be reached. In the
 * hacking sim root access still leaves the network to walk; a physical lock that
 * is open is open.
 */
export function openWholeLock(enc: Encounter, session: Session, rs: Ruleset): Session {
  // A part barred by a magical seal stays shut: drawing the bolt does not end the magic.
  const parts = enc.nodes.filter((n) => (n.type === 'directory' || n.type === 'firewall' || n.type === 'root') && !isOpen(session, n.id) && !wardBars(n, session));
  if (!parts.length) return session;
  const s = clone(session);
  const found: NetNode[] = [];
  for (const n of parts) {
    const ns = st(s, n);
    ns.unlocked = true;
    delete ns.decoy;
    if ((!n.hidden && !veiled(n, s)) || ns.discovered) ns.discovered = true;
    if (n.ward?.kind === 'glyph' && wardActive(n, s)) fireGlyph(enc, s, rs, n, undefined, {});
  }
  for (const n of parts) found.push(...cascadeDiscover(enc, s, n.id));
  found.push(...cascadeDiscover(enc, s, entryNode(enc).id));
  logDiscovered(s, rs, found);
  return s;
}

/**
 * The lockpicker's thieves' tools bonus from their sheet: Dexterity modifier plus
 * proficiency bonus (twice it with expertise). Null when no Dexterity is set.
 * Tool quality is added separately by the engine.
 */
export function pickBonus(h: HackerState | undefined): { value: number; note: string } | null {
  if (!h || typeof h.dexMod !== 'number') return null;
  const prof = h.toolProf ?? 'proficient';
  const mult = prof === 'expertise' ? 2 : prof === 'proficient' ? 1 : 0;
  const p = (h.proficiency ?? 0) * mult;
  const sign = (n: number) => `${n >= 0 ? '+' : ''}${n}`;
  const note = `Dex ${sign(h.dexMod)}${mult ? `, ${prof === 'expertise' ? 'expertise' : 'proficiency'} ${sign(p)}` : ', not proficient'}`;
  return { value: h.dexMod + p, note };
}

/** Victory objectives (same shape as Genesis Terminal). */
export function objectiveDone(enc: Encounter, s: Session, o: Objective): boolean {
  switch (o.kind) {
    case 'root':
      return s.root;
    case 'open':
    case 'control':
      return !!o.nodeId && !!getNode(enc, o.nodeId) && isOpen(s, o.nodeId);
    case 'gm':
      return (s.objectivesDone ?? []).includes(o.id);
  }
}

export function objectiveLabel(enc: Encounter, o: Objective): string {
  if (o.label) return o.label;
  if (o.kind === 'root') return 'Draw the bolt';
  const n = o.nodeId ? getNode(enc, o.nodeId) : undefined;
  return n ? `Open ${n.name}` : 'Objective';
}

/**
 * Re-checks the objectives after an action. Logs each newly done objective once,
 * and the victory once, with how the attempt went. Done stays done.
 */
export function checkObjectives(enc: Encounter, session: Session, rs: Ruleset, now = new Date()): Session {
  const objs = enc.objectives ?? [];
  if (!objs.length && !lockRules(rs)) return session;
  const before = new Set(session.objectivesDone ?? []);
  const fresh = objs.filter((o) => !before.has(o.id) && objectiveDone(enc, session, o));
  const done = new Set([...before, ...fresh.map((o) => o.id)]);
  const won =
    !session.complete &&
    (objs.length ? (enc.objectiveMode === 'any' ? objs.some((o) => done.has(o.id)) : objs.every((o) => done.has(o.id))) : session.root);
  if (!fresh.length && !won) return session;
  const s = clone(session);
  s.objectivesDone = [...before, ...fresh.map((o) => o.id)];
  for (const o of fresh) pushLog(s, 'success', 'objective-done', `GOAL: ${objectiveLabel(enc, o)}. Done.`);
  if (won) {
    s.complete = { at: now.toISOString(), round: s.round };
    const bits = [`${s.round} round${s.round === 1 ? '' : 's'}`, `${s.failures} failed attempt${s.failures === 1 ? '' : 's'}`];
    if (s.distractions) bits.push(`the patrol drawn off ${s.distractions} time${s.distractions === 1 ? '' : 's'}`);
    const what = !objs.length ? `${enc.name} is open` : objs.length === 1 || enc.objectiveMode === 'any' ? 'the goal is done' : 'every goal is done';
    pushLog(s, 'success', 'victory', `VICTORY: ${what}. ${bits.join(', ')}.`);
  }
  return s;
}

/** GM: mark a GM-judged objective done or not done. */
export function gmSetObjective(enc: Encounter, session: Session, objectiveId: string, done: boolean): Session {
  const o = enc.objectives?.find((x) => x.id === objectiveId);
  if (!o) throw new Error('No such objective');
  if (o.kind !== 'gm') throw new Error('Only GM objectives are marked by hand');
  const s = clone(session);
  const cur = new Set(s.objectivesDone ?? []);
  if (done) cur.add(o.id);
  else cur.delete(o.id);
  s.objectivesDone = [...cur];
  return s;
}

// ---------------------------------------------------------------- edges (minigames, tells, planning, complications)
// The same rules and layout as Genesis Terminal (sfhs-public), with lock wording.

function fireStartTraps(enc: Encounter, s: Session, rs: Ruleset, opts: Opts) {
  for (const t of enc.nodes) {
    if (isCountermeasure(t.type) && isLive(s, t) && triggerOf(rs, t) === 'start') fireTrap(enc, s, rs, t, undefined, opts);
  }
}

function mergeBoost(a: Boost | null | undefined, b: Boost): Boost {
  if (!a) return { ...b };
  const out: Boost = { from: `${a.from}, ${b.from}`, bonus: (a.bonus ?? 0) + (b.bonus ?? 0) };
  if (a.advantage || b.advantage) out.advantage = true;
  if (a.disadvantage || b.disadvantage) out.disadvantage = true;
  if (!out.bonus) delete out.bonus;
  return out;
}

/** Everything waiting for the next pick on a part: its own edge and any complication. */
export function pendingBoost(session: Session, nodeId: string): Boost | null {
  const edge = nodeState(session, nodeId).edge;
  const next = session.nextCheck ?? null;
  if (!edge && !next) return null;
  return next ? mergeBoost(edge, next) : { ...edge! };
}

export function boostText(b: Boost): string {
  const parts: string[] = [];
  if (b.advantage && !b.disadvantage) parts.push('advantage');
  if (b.disadvantage && !b.advantage) parts.push('disadvantage');
  if (b.bonus) parts.push(b.bonus > 0 ? `+${b.bonus}` : String(b.bonus));
  return `${parts.join(' and ') || 'no change'} (${b.from})`;
}

/** After a pick on a part: its edges and the next-pick complication are used up. */
export function consumeBoosts(enc: Encounter, session: Session, nodeId: string, used: Boost | null): Session {
  const b = used;
  const node = getNode(enc, nodeId);
  if (!b || !node) return session;
  const s = clone(session);
  delete st(s, node).edge;
  s.nextCheck = null;
  pushLog(s, 'info', 'edge-used', `EDGE: ${boostText(b)} on that check.`, { nodeId });
  return s;
}

/** An edge-mode puzzle: right gives advantage on the next pick; wrong costs nothing but a try. */
function solveForEdge(s: Session, node: NetNode, answer: unknown, who?: string): Session {
  const p = node.puzzle!;
  const ns = st(s, node);
  const what = PUZZLE_NAMES[p.kind] ?? 'puzzle';
  if ((ns.puzzleTries ?? 0) >= EDGE_TRIES) throw new Error('The edge on this part is lost');
  if (checkAnswer(p, answer)) {
    ns.puzzleSolved = true;
    ns.edge = mergeBoost(ns.edge, { advantage: true, from: what });
    pushLog(s, 'success', 'puzzle-edge', `${who ?? 'The picker'} works out the ${what} of ${node.name}. The next pick on it has ${boostText(ns.edge)}.`, { nodeId: node.id });
    return s;
  }
  ns.puzzleTries = (ns.puzzleTries ?? 0) + 1;
  const left = EDGE_TRIES - ns.puzzleTries;
  pushLog(s, 'info', 'puzzle-edge-miss', `The ${what} of ${node.name} won't come right. ${left > 0 ? `${left} more tr${left === 1 ? 'y' : 'ies'}.` : 'You give up on it and pick it the hard way.'}`, { nodeId: node.id });
  return s;
}

// ---- sound and feel tells

/** What a part's tell sounds like: a false set, a guarding trap, or how hard the pin is. */
function tellOf(enc: Encounter, s: Session, rs: Ruleset, node: NetNode): string {
  const guards = trapsGuarding(enc, s, node.id);
  if (guards.some((t) => t.type === 'fake-shell')) return 'It feels springy, too eager to set. A false set is waiting for you.';
  if (guards.some((t) => t.type !== 'trace')) return 'Under the click there is a second, smaller tick: something is guarding this part.';
  const dc = nodeDcNow(enc, s, rs, node);
  return dc <= 12 ? 'A crisp, clean click. This one will not fight you.' : dc <= 17 ? 'A stiff, gritty drag. It will take care.' : 'Barely a whisper of movement. A hard pin.';
}

/**
 * Listen to a part (Wisdom (Perception), DC 5 lower than the pick, once per part).
 * Success: its tell, and advantage on the next pick of it. Failing by 5 or more: +1 noise.
 */
export function listenToPart(enc: Encounter, session: Session, rs: Ruleset, nodeId: string, check: CheckInput, opts: Opts = {}): { session: Session; result: CheckResult } {
  if (!enc.tells) throw new Error('Tells are off for this lock');
  const node = getNode(enc, nodeId);
  if (!node) throw new Error('No such part');
  const block = attemptBlock(enc, session, nodeId, check.actor);
  if (block && block !== 'puzzle') throw new Error(`Cannot listen to ${node.name} now: ${block}`);
  if (nodeState(session, nodeId).listened) throw new Error('You have already listened to that part');
  const s = clone(session);
  const ns = st(s, node);
  ns.listened = true;
  const result = rs.resolveCheck(check, Math.max(5, checkDc(enc, session, rs, node) - 5));
  if (result.success) {
    ns.edge = mergeBoost(ns.edge, { advantage: true, from: 'its tell' });
    const tell = tellOf(enc, s, rs, node);
    pushLog(s, 'success', 'tell', `Listening at ${node.name}: ${tell} Advantage on the next pick. ${result.total} vs DC ${result.dc}.`, { nodeId });
    s.log.at(-1)!.publicText = `Listening at ${node.name}: ${tell} Advantage on the next pick.`;
  } else {
    pushLog(s, 'info', 'tell-miss', `Listening at ${node.name}, you hear only your own heartbeat. ${result.total} vs DC ${result.dc}.`, { nodeId });
    s.log.at(-1)!.publicText = `Listening at ${node.name}, you hear only your own heartbeat.`;
    if (result.margin <= -5) addNoise(enc, s, rs, 1, check.actor, opts);
  }
  return { session: s, result };
}

// ---- spotting a cursed lock

export const CURSE_DC = 15;

const CURSE_FOUND: Record<string, string> = {
  none: 'Nothing unnatural about it. It is just a lock.',
  mimic: 'The keyhole is breathing. This lock is a mimic, and now you know it.',
  soulbound: 'Cold fingers brush your mind. Something bound in this lock will whisper on every slip.',
  spiteful: 'The lock is spiteful. Fumble badly and it will spring a part you opened shut again.',
};

/** Study the lock for a curse (Wisdom (Insight), DC 15). Spotting one first takes away its surprise. */
export function studyCurse(enc: Encounter, session: Session, rs: Ruleset, check: CheckInput, who: string, opts: Opts = {}): { session: Session; result: CheckResult } {
  if (session.curseKnown) throw new Error('The party already knows what this lock is');
  const s = clone(session);
  const curse = lockCurse(rs, enc);
  const result = rs.resolveCheck(check, CURSE_DC);
  const name = who.trim().slice(0, 40) || 'Someone';
  if (result.success) {
    s.curseKnown = true;
    if (curse !== 'none' && !(curse === 'mimic' && s.mimicAwake)) s.curseSpotted = true;
    pushLog(s, curse === 'none' ? 'info' : 'warning', 'curse-spotted', `${name} studies the lock. ${CURSE_FOUND[curse] ?? CURSE_FOUND.none} ${result.total} vs DC ${result.dc}.`);
  } else {
    pushLog(s, 'info', 'curse-unsure', `${name} studies the lock but can't read it. ${result.total} vs DC ${result.dc}.`);
    if (curse === 'mimic' && !s.mimicAwake && result.margin <= -5) {
      s.mimicAwake = true;
      pushLog(s, 'failure', 'mimic-bite', `${name} leans too close. The keyhole splits into a mouth and bites: +5 to hit, 1d8 + 3 piercing.`);
    }
  }
  s.log.at(-1)!.publicText = s.log.at(-1)!.text.replace(/ \d+ vs DC \d+\.$/, '');
  void opts;
  return { session: s, result };
}

// ---- heist planning

export function planningRules(enc: Encounter): { rolls: number; dc: number } | null {
  const p = enc.planning;
  if (!p || !(p.rolls > 0)) return null;
  return { rolls: Math.min(10, Math.floor(p.rolls)), dc: Math.max(1, Math.min(40, Math.floor(p.dc || 12))) };
}

/** A scouting check before the attempt. Success: 1 intel (2 if it beats the DC by 10). Failing by 5 or more: +1 noise. */
export function scout(enc: Encounter, session: Session, rs: Ruleset, check: CheckInput, who: string, opts: Opts = {}): { session: Session; result: CheckResult } {
  const rules = planningRules(enc);
  if (!rules || !session.planning?.active) throw new Error('There is no planning now');
  if (session.planning.rollsLeft <= 0) throw new Error('No scouting checks left');
  const s = clone(session);
  const p = s.planning!;
  p.rollsLeft -= 1;
  const result = rs.resolveCheck(check, rules.dc);
  const name = who.trim().slice(0, 40) || 'Someone';
  if (result.success) {
    const got = result.margin >= 10 ? 2 : 1;
    p.intel += got;
    pushLog(s, 'success', 'scout-success', `CASING THE PLACE: ${name} learns ${got === 2 ? 'a great deal' : 'something useful'} (+${got} intel). ${result.total} vs DC ${result.dc}.`);
  } else if (result.margin <= -5) {
    pushLog(s, 'failure', 'scout-noticed', `CASING THE PLACE: ${name} is noticed loitering. ${result.total} vs DC ${result.dc}.`);
    addNoise(enc, s, rs, 1, undefined, opts);
  } else pushLog(s, 'info', 'scout-nothing', `CASING THE PLACE: ${name} learns nothing new. ${result.total} vs DC ${result.dc}.`);
  s.log.at(-1)!.publicText = s.log.at(-1)!.text.replace(/ \d+ vs DC \d+\.$/, '');
  return { session: s, result };
}

export function revealCandidates(enc: Encounter, session: Session): NetNode[] {
  return enc.nodes.filter(
    (n) => !nodeState(session, n.id).discovered && !concealed(n) && !n.membersOnly && !!n.parentId && nodeState(session, n.parentId).discovered,
  );
}

/** Spend one intel: map a part, prep it (DC −2, at most −4), a puzzle hint, or an inside tip (advantage). */
export function spendIntel(enc: Encounter, session: Session, rs: Ruleset, use: IntelUse, nodeId?: string): Session {
  if (!session.planning?.active) throw new Error('There is no planning now');
  if (session.planning.intel <= 0) throw new Error('No intel to spend');
  const s = clone(session);
  const target = nodeId ? getNode(enc, nodeId) : undefined;
  if (use !== 'reveal' && (!target || !nodeState(s, target.id).discovered)) throw new Error('Pick a part you know about');
  switch (use) {
    case 'reveal': {
      const next = revealCandidates(enc, s)[0];
      if (!next) throw new Error('Nothing more to learn from the outside');
      st(s, next).discovered = true;
      pushLog(s, 'success', 'intel-reveal', `INTEL: a locksmith's apprentice describes ${next.name}.`, { nodeId: next.id });
      break;
    }
    case 'prep': {
      const ns = st(s, target!);
      if (ns.unlocked) throw new Error('That part is already open');
      if ((ns.dcMod ?? 0) <= -4) throw new Error('That part is as prepared as it gets (DC −4)');
      ns.dcMod = (ns.dcMod ?? 0) - 2;
      pushLog(s, 'success', 'intel-prep', `INTEL: you file a pick to fit ${target!.name} (DC ${ns.dcMod}).`, { nodeId: target!.id });
      break;
    }
    case 'hint': {
      const p = target!.puzzle;
      const ns = st(s, target!);
      if (!p || (ns.hints ?? 0) >= maxHints(p)) throw new Error('No hint to learn there');
      ns.hints = (ns.hints ?? 0) + 1;
      pushLog(s, 'success', 'intel-hint', `INTEL: an old servant remembers part of ${target!.name}'s puzzle.`, { nodeId: target!.id });
      break;
    }
    case 'edge': {
      const ns = st(s, target!);
      if (ns.unlocked) throw new Error('That part is already open');
      if (ns.edge?.advantage) throw new Error('That part already has an edge');
      ns.edge = mergeBoost(ns.edge, { advantage: true, from: 'inside tip' });
      pushLog(s, 'success', 'intel-edge', `INTEL: an inside tip about ${target!.name}: advantage on the first pick.`, { nodeId: target!.id });
      break;
    }
    default:
      throw new Error('Unknown use of intel');
  }
  s.planning!.intel -= 1;
  void rs;
  return s;
}

/** GM: planning is over; the attempt starts (and any patrol starts walking). */
export function gmStartRun(enc: Encounter, session: Session, rs: Ruleset, opts: Opts = {}): Session {
  if (!session.planning?.active) throw new Error('The attempt has already started');
  const s = clone(session);
  s.planning!.active = false;
  const left = s.planning!.intel;
  pushLog(s, 'info', 'run-start', `TO WORK.${left ? ` ${left} intel went unspent.` : ''}`);
  fireStartTraps(enc, s, rs, opts);
  return s;
}

// ---- complications deck

export function deckCards(enc: Encounter): string[] {
  const chosen = enc.complications?.cards?.length ? new Set(enc.complications.cards) : null;
  return COMPLICATIONS.filter((c) => !chosen || chosen.has(c.id)).map((c) => c.id);
}

function pickOne<T>(list: T[], opts: Opts): T | undefined {
  if (!list.length) return undefined;
  const r = (opts.rng ?? Math.random)();
  return list[Math.min(list.length - 1, Math.floor(r * list.length))];
}

function drawComplication(enc: Encounter, s: Session, rs: Ruleset, opts: Opts) {
  if (!enc.complications) return;
  s.deck ??= { pile: deckCards(enc), drawn: [] };
  if (!s.deck.pile.length) s.deck.pile = deckCards(enc);
  const id = pickOne(s.deck.pile, opts);
  if (!id) return;
  s.deck.pile = s.deck.pile.filter((c) => c !== id);
  const card = COMPLICATIONS.find((c) => c.id === id)!;
  const now = opts.now ?? Date.now();
  const lockedKnown = enc.nodes.filter((n) => nodeState(s, n.id).discovered && !nodeState(s, n.id).unlocked && n.type !== 'entry' && !isCountermeasure(n.type));
  let detail = '';
  switch (id) {
    case 'guard-change': {
      const walking = s.trace;
      if (walking && patrolRules(rs) && !walking.paused) {
        shiftCountdown(rs, enc, walking, -1);
        if (countdownLeft(walking, now) <= 0) traceFinal(enc, s, rs, opts);
      } else addNoise(enc, s, rs, 1, undefined, opts);
      break;
    }
    case 'candle-gutters':
      s.nextCheck = mergeBoost(s.nextCheck, { disadvantage: true, from: card.title });
      break;
    case 'quiet-moment':
      s.nextCheck = mergeBoost(s.nextCheck, { bonus: 2, from: card.title });
      break;
    case 'steady-hands':
      s.nextCheck = mergeBoost(s.nextCheck, { advantage: true, from: card.title });
      break;
    case 'wards-shift':
    case 'worn-tumbler': {
      const n = pickOne(lockedKnown, opts);
      if (n) {
        const ns = st(s, n);
        ns.dcMod = (ns.dcMod ?? 0) + (id === 'wards-shift' ? 2 : -2);
        detail = ` (${n.name})`;
      } else detail = ' (no locked part in sight: no effect)';
      break;
    }
    case 'cart-rumbles':
      if (s.noise && !s.noiseAlerted) s.noise = Math.max(0, s.noise - 2);
      break;
    case 'dog-barks':
      addNoise(enc, s, rs, 2, undefined, opts);
      break;
    case 'trap-resets': {
      const traps = enc.nodes.filter((t) => isCountermeasure(t.type) && t.type !== 'threat' && t.type !== 'trace' && nodeState(s, t.id).disarmed && !nodeState(s, t.id).destroyed);
      const t = pickOne(traps, opts);
      if (t) {
        const ns = st(s, t);
        ns.disarmed = false;
        ns.unlocked = false;
        ns.fired = false;
        detail = ` (${t.name})`;
      } else detail = ' (nothing to reset)';
      break;
    }
    case 'smudged-notes':
      for (const n of enc.nodes) {
        const ns = s.nodes[n.id];
        if (n.puzzle && ns && !ns.puzzleSolved && (ns.hints ?? 0) > 0) ns.hints! -= 1;
      }
      break;
  }
  const text = `${card.title}: ${card.text}${detail}`;
  s.deck.drawn.push({ card: id, round: s.round, text });
  pushLog(s, 'warning', 'complication', `COMPLICATION. ${text}`);
}

/** GM: draw a complication now. */
export function gmDrawComplication(enc: Encounter, session: Session, rs: Ruleset, opts: Opts = {}): Session {
  if (!enc.complications) throw new Error('This lock has no complications deck');
  const s = clone(session);
  drawComplication(enc, s, rs, opts);
  return s;
}
