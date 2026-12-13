import { rollDice } from './dice';
import type { Rng } from './dice';
import type { Ruleset } from './ruleset';
import { getNode } from './encounter';
import * as S from './session';
import { INTEL_USES } from './types';
import { parseDice } from './arcana';
import type { Boost, CheckInput, ConnectionType, Encounter, HackerState, IntelUse, RollMode, Session, ThreatState } from './types';

/**
 * Every change to a running session, as data. The same reducer runs in table
 * mode (in the browser) and in online play (on the server), so the server can
 * check who is allowed to do what before anything happens.
 */
export type Action =
  // Hacker actions (the GM may also take them, for any hacker)
  | { type: 'hack'; nodeId: string; check: CheckInput }
  | { type: 'password'; nodeId: string; text: string }
  | { type: 'rootOpen'; nodeId: string }
  | { type: 'spotDecoy'; nodeId: string; check: CheckInput }
  | { type: 'useControl'; nodeId: string }
  | { type: 'threat'; nodeId: string; act: S.ThreatAction; check: CheckInput }
  | { type: 'threatHelp'; nodeId: string }
  | { type: 'search'; term: string }
  | { type: 'detectMagic' }
  | { type: 'searchTraps'; nodeId: string; check: CheckInput }
  | { type: 'force'; nodeId: string; check: CheckInput }
  | { type: 'knock'; nodeId: string }
  /** Dispel Magic at a slot level (default 3); a stronger ward needs `check` (spellcasting ability vs 10 + its level). */
  | { type: 'dispel'; nodeId: string; slot?: number; check?: CheckInput }
  /** A check against a ward: find it (Investigation), identify it or unravel it (Arcana). */
  | { type: 'wardCheck'; nodeId: string; purpose: 'find' | 'identify' | 'unravel'; check: CheckInput }
  /** Speak a command word at a ward. */
  | { type: 'wardWord'; nodeId: string; text: string }
  | { type: 'solvePuzzle'; nodeId: string; answer: unknown }
  /** Thaw or drain the lock, or one part with its own frozen or flooded condition. */
  | { type: 'treatLock'; nodeId?: string }
  /** Try a key from the party's ring. */
  | { type: 'useKey'; nodeId: string; keyId: string }
  /** Press wax into a keyway, then cut a key from it. */
  | { type: 'impression'; nodeId: string; check: CheckInput }
  | { type: 'cutKey'; nodeId: string; check: CheckInput }
  /** The Help action: the next pick on this part has advantage. */
  | { type: 'helpPick'; nodeId: string }
  /** Work a part slowly until it gives. `bonus` is used only when the picker has no sheet bonus. */
  | { type: 'takeTime'; nodeId: string; bonus?: number }
  /** Smash a part: `check` is the attack roll; `damage` a number or dice such as "1d8+3" (the server rolls dice). */
  | { type: 'strike'; nodeId: string; check: CheckInput; damage: number | string }
  /** Lock a part again behind you, with a key or with picks. */
  | { type: 'relock'; nodeId: string; keyId?: string; check?: CheckInput }
  | { type: 'lockoutBypass'; check: CheckInput }
  | { type: 'traceFight'; check: CheckInput }
  /** Lock games: draw the patrol off. Spectators (watchers) may take this one too; `by` names a GM-run helper who has no character. */
  | { type: 'distractPatrol'; check: CheckInput; by?: string }
  | { type: 'listen'; nodeId: string; check: CheckInput }
  /** Anyone may study the lock for a curse, or scout and spend intel before the attempt. */
  | { type: 'studyCurse'; check: CheckInput; by?: string }
  | { type: 'scout'; check: CheckInput; by?: string }
  | { type: 'spendIntel'; use: IntelUse; nodeId?: string }
  | { type: 'disconnect' }
  | { type: 'purgeCopy'; nodeIds: string[]; check: CheckInput }
  | { type: 'cleanse'; check: CheckInput }
  // GM only
  | { type: 'nextRound' }
  | { type: 'gmUnlock'; nodeId: string; unlocked: boolean }
  | { type: 'gmDiscover'; nodeId: string; discovered: boolean }
  | { type: 'gmRoute'; nodeId: string; parentId: string; found: boolean }
  | { type: 'gmFire'; nodeId: string }
  | { type: 'gmArm'; nodeId: string; armed: boolean }
  | { type: 'gmThreat'; nodeId: string; patch: Partial<ThreatState> }
  | { type: 'gmClearLockout' }
  | { type: 'gmQuiet' }
  | { type: 'gmWard'; nodeId: string; patch: { sensed?: boolean; found?: boolean; identified?: boolean; ended?: boolean; suppressRounds?: number } }
  | { type: 'gmObjective'; objectiveId: string; done: boolean }
  | { type: 'pause'; which: 'trace' | 'purge'; paused: boolean }
  | { type: 'gmStopTrace' }
  | { type: 'gmExecutePurge' }
  | { type: 'gmCancelPurge' }
  | { type: 'gmRestoreData' }
  | { type: 'gmSetRoot'; root: boolean }
  | { type: 'gmConnection'; connection: ConnectionType }
  | { type: 'gmAddHacker'; name: string; intMod?: number; proficiency?: number }
  | { type: 'gmUpdateHacker'; hackerId: string; patch: Partial<Pick<HackerState, 'name' | 'intMod' | 'proficiency' | 'cp' | 'feedback' | 'reliableTalent' | 'passivePerception' | 'tools' | 'dexMod' | 'toolProf'>> }
  | { type: 'gmRemoveHacker'; hackerId: string }
  | { type: 'gmReconnect'; hackerId: string }
  | { type: 'gmNote'; text: string; gmOnly?: boolean }
  | { type: 'gmStartRun' }
  | { type: 'gmDrawComplication' }
  | { type: 'reset' };

export const HACKER_ACTIONS = new Set<Action['type']>([
  'hack',
  'password',
  'rootOpen',
  'spotDecoy',
  'useControl',
  'threat',
  'threatHelp',
  'search',
  'detectMagic',
  'searchTraps',
  'force',
  'knock',
  'dispel',
  'wardCheck',
  'wardWord',
  'solvePuzzle',
  'treatLock',
  'useKey',
  'impression',
  'cutKey',
  'helpPick',
  'takeTime',
  'strike',
  'relock',
  'lockoutBypass',
  'traceFight',
  'distractPatrol',
  'listen',
  'studyCurse',
  'scout',
  'spendIntel',
  'disconnect',
  'purgeCopy',
  'cleanse',
]);

export type Role = 'gm' | 'hacker' | 'spectator';

export const SPECTATOR_ACTIONS = new Set<Action['type']>(['distractPatrol', 'studyCurse', 'scout', 'spendIntel']);

export interface ActionContext {
  role: Role;
  /** The hacker this person controls. Hackers can only act as themselves; the GM may pick any. */
  actor?: string;
  rng?: Rng;
  now?: number;
  /** Secret rolls: hackers may only ask the server to roll; their own totals are refused. */
  secretRolls?: boolean;
  /** The person's display name, for watchers who act without a character. */
  name?: string;
}

export class ActionError extends Error {}

/** May this role take this action? */
export function allowed(role: Role, action: Action): boolean {
  if (role === 'gm') return true;
  if (role === 'hacker') return HACKER_ACTIONS.has(action.type);
  // Watchers can't pick, but they can distract the patrol, study the lock, and help plan.
  return SPECTATOR_ACTIONS.has(action.type);
}

function prepareCheck(rs: Ruleset, check: CheckInput, ctx: ActionContext, boost?: Boost | null): CheckInput {
  const mustRoll = check.request || (ctx.secretRolls && ctx.role !== 'gm');
  const base: CheckInput = { ...check, actor: ctx.role === 'gm' ? (check.actor ?? ctx.actor) : ctx.actor };
  if (!mustRoll) {
    if (typeof check.total !== 'number' || !Number.isFinite(check.total)) throw new ActionError('A check needs a total');
    return base;
  }
  let mode: RollMode = check.mode === 'advantage' || check.mode === 'disadvantage' ? check.mode : 'normal';
  let bonus = Number.isFinite(check.bonus) ? Math.max(-20, Math.min(30, Math.trunc(check.bonus!))) : 0;
  // The server rolls, so it adds edges itself (puzzles, tells, intel, complications). Players who roll their own add them on their screen.
  if (boost) {
    const adv = mode === 'advantage' || !!boost.advantage;
    const dis = mode === 'disadvantage' || !!boost.disadvantage;
    mode = adv && !dis ? 'advantage' : dis && !adv ? 'disadvantage' : 'normal';
    bonus += boost.bonus ?? 0;
  }
  const dice = rollDice(rs.diceForMode(mode), 20, ctx.rng);
  return { ...base, mode, bonus, dice, total: rs.totalFromDice(dice, bonus, mode), request: false };
}

/** Damage for a blow: a plain number, or dice like "2d6+3" that the server rolls. */
function rollDamage(damage: number | string, rng?: Rng): number {
  if (typeof damage === 'number') return Number.isFinite(damage) ? damage : 0;
  const d = parseDice(String(damage));
  if (!d) {
    const n = Number(damage);
    if (Number.isFinite(n)) return n;
    throw new ActionError('Damage must be a number or dice such as 1d8+3');
  }
  return Math.max(0, rollDice(Math.min(d.count, 20), d.die, rng).reduce((a, b) => a + b, 0) + d.plus);
}

/** Applies one action. Throws ActionError (or Error from the rules) when it can't happen. */
export function applyAction(enc: Encounter, session: Session, rs: Ruleset, action: Action, ctx: ActionContext): Session {
  let next = applyOne(enc, session, rs, action, ctx);
  // Lock games: once the bolt is drawn (picked, raked or opened by the GM) every pin, ward and bolt is open.
  if (!session.root && next.root && S.lockRules(rs)) next = S.openWholeLock(enc, next, rs);
  // Victory objectives are re-checked after every action.
  if (action.type !== 'reset') next = S.checkObjectives(enc, next, rs, ctx.now ? new Date(ctx.now) : new Date());
  // Lock games: passive Perception gets a look after every action.
  return S.passiveSpot(enc, next, rs);
}

/**
 * What the player's screen would allow. The table-mode GM may do anything, but an
 * online player's client is not trusted, so the server checks reach itself: a
 * player can only aim at parts they know about.
 */
function checkReach(enc: Encounter, session: Session, action: Action) {
  const id = 'nodeId' in action ? action.nodeId : undefined;
  if (id === undefined) return;
  // The same answer for "hidden" and "does not exist", so probing ids tells a player nothing.
  if (typeof id !== 'string' || !getNode(enc, id) || !S.nodeState(session, id).discovered) throw new ActionError('No such part');
  if (action.type === 'useControl' && !S.pathOpen(enc, session, id)) throw new ActionError('You cannot reach that yet');
}

function applyOne(enc: Encounter, session: Session, rs: Ruleset, action: Action, ctx: ActionContext): Session {
  if (!allowed(ctx.role, action)) throw new ActionError(ctx.role === 'spectator' ? 'Spectators can only watch' : 'Only the GM can do that');
  if (ctx.role === 'hacker' && (!ctx.actor || !session.hackers[ctx.actor])) throw new ActionError('You are not a hacker in this session');
  if (ctx.role !== 'gm') checkReach(enc, session, action);
  // Picking, forcing or working a puzzle means this lockpicker has started on the lock.
  if (action.type === 'hack' || action.type === 'force' || action.type === 'solvePuzzle') {
    const who = ctx.role === 'gm' ? ((action as { check?: CheckInput }).check?.actor ?? ctx.actor) : ctx.actor;
    const next = applyOneInner(enc, session, rs, action, ctx);
    return S.markPicker(next, who);
  }
  return applyOneInner(enc, session, rs, action, ctx);
}

function applyOneInner(enc: Encounter, session: Session, rs: Ruleset, action: Action, ctx: ActionContext): Session {
  const o = { rng: ctx.rng, now: ctx.now ?? Date.now() };
  const actor = ctx.actor;
  const c = (check: CheckInput) => prepareCheck(rs, check, ctx);
  switch (action.type) {
    case 'hack': {
      S.assertTreated(enc, session, rs, action.nodeId);
      const boost = typeof action.nodeId === 'string' ? S.pendingBoost(session, action.nodeId) : null;
      const ck = S.applyTools(enc, session, action.nodeId, S.applyReliableTalent(session, rs, prepareCheck(rs, action.check, ctx, boost)));
      S.assertHasPicks(enc, session, rs, action.nodeId, ck.actor);
      const gated = S.puzzleHack(enc, session, rs, action.nodeId, ck);
      if (gated) return S.spendTime(enc, S.consumeBoosts(enc, gated.session, action.nodeId, boost), rs, o);
      const out = S.attemptHack(enc, session, rs, action.nodeId, ck, o);
      const picked = S.afterPick(enc, S.consumeBoosts(enc, out.session, action.nodeId, boost), rs, action.nodeId, out.result, ck.actor);
      return S.spendTime(enc, S.afterFailedPick(enc, picked, rs, action.nodeId, out.result, ck.actor, o), rs, o);
    }
    case 'listen':
      return S.spendTime(enc, S.listenToPart(enc, session, rs, String(action.nodeId), c(action.check), o).session, rs, o);
    case 'studyCurse':
    case 'scout': {
      const who = ctx.role === 'spectator' ? ctx.name : ctx.role === 'gm' && typeof action.by === 'string' && action.by.trim() ? action.by : session.hackers[ctx.role === 'gm' ? (action.check?.actor ?? actor ?? '') : (actor ?? '')]?.name;
      return action.type === 'scout'
        ? S.scout(enc, session, rs, c(action.check), who ?? 'Someone', o).session
        : S.studyCurse(enc, session, rs, c(action.check), who ?? 'Someone', o).session;
    }
    case 'spendIntel':
      if (!INTEL_USES.includes(action.use)) throw new ActionError('Unknown use of intel');
      if (action.nodeId !== undefined && (typeof action.nodeId !== 'string' || (ctx.role !== 'gm' && !S.nodeState(session, action.nodeId).discovered))) throw new ActionError('No such part');
      return S.spendIntel(enc, session, rs, action.use, action.nodeId);
    case 'gmStartRun':
      return S.gmStartRun(enc, session, rs, o);
    case 'gmDrawComplication':
      return S.gmDrawComplication(enc, session, rs, o);
    case 'solvePuzzle':
      return S.spendTime(enc, S.solvePuzzle(enc, session, rs, String(action.nodeId), action.answer, actor, o), rs, o);
    case 'treatLock':
      return S.treatLock(enc, session, rs, o, typeof action.nodeId === 'string' ? action.nodeId : undefined);
    case 'useKey':
      return S.useKey(enc, session, rs, action.nodeId, String(action.keyId ?? ''), actor);
    case 'impression':
      return S.spendTime(enc, S.takeImpression(enc, session, rs, action.nodeId, c(action.check), o).session, rs, o);
    case 'cutKey':
      return S.cutKey(enc, session, rs, action.nodeId, c(action.check)).session;
    case 'helpPick':
      return S.helpPick(enc, session, rs, action.nodeId, actor ?? undefined);
    case 'takeTime':
      return S.takeTime(enc, session, rs, action.nodeId, Number(action.bonus) || 0, ctx.role === 'gm' ? (actor ?? Object.keys(session.hackers)[0]) : actor, o);
    case 'strike': {
      if (ctx.secretRolls && ctx.role !== 'gm' && parseDice(String(action.damage)) === null) throw new ActionError('With secret rolls, send damage as dice such as 1d8+3');
      const ck = c(action.check);
      return S.spendTime(enc, S.strikePart(enc, session, rs, action.nodeId, ck, rollDamage(action.damage, ctx.rng), o).session, rs, o);
    }
    case 'relock': {
      const how = typeof action.keyId === 'string' && action.keyId ? { keyId: action.keyId } : action.check ? { check: c(action.check) } : {};
      const out = S.relockPart(enc, session, rs, action.nodeId, how, actor).session;
      return how.check ? S.spendTime(enc, out, rs, o) : out;
    }
    case 'searchTraps':
      return S.spendTime(enc, S.searchTraps(enc, session, rs, action.nodeId, S.applyReliableTalent(session, rs, c(action.check))).session, rs, o);
    case 'force':
      return S.spendTime(enc, S.forceOpen(enc, session, rs, action.nodeId, c(action.check), o).session, rs, o);
    case 'knock':
      return S.castKnock(enc, session, rs, action.nodeId, actor, o);
    case 'dispel':
      return S.castDispel(enc, session, rs, action.nodeId, Number(action.slot) || 3, action.check ? c(action.check) : undefined);
    case 'wardCheck': {
      if (!['find', 'identify', 'unravel'].includes(action.purpose)) throw new ActionError('Unknown ward check');
      const ck = c(action.check);
      return S.spendTime(enc, S.wardCheck(enc, session, rs, action.nodeId, action.purpose, ck, o).session, rs, o);
    }
    case 'wardWord':
      return S.speakWard(enc, session, rs, action.nodeId, String(action.text ?? ''));
    case 'password':
      return S.enterPassword(enc, session, rs, action.nodeId, String(action.text ?? ''), actor);
    case 'rootOpen':
      return S.rootOpen(enc, session, rs, action.nodeId);
    case 'spotDecoy':
      return S.spotDecoy(enc, session, rs, action.nodeId, c(action.check)).session;
    case 'useControl':
      return S.useControl(enc, session, rs, action.nodeId, actor);
    case 'threat':
      if (!['attack', 'evade', 'process'].includes(action.act)) throw new ActionError('Unknown threat action');
      return S.threatAction(enc, session, rs, action.nodeId, action.act, c(action.check), o).session;
    case 'threatHelp':
      return S.threatHelp(enc, session, rs, action.nodeId, (actor && session.hackers[actor]?.name) || 'Support');
    case 'detectMagic':
      return S.detectMagic(enc, session, rs).session;
    case 'search':
      return S.search(enc, session, rs, String(action.term ?? '')).session;
    case 'lockoutBypass':
      return S.lockoutBypass(enc, session, rs, c(action.check)).session;
    case 'traceFight':
      return S.traceAction(enc, session, rs, c(action.check), o).session;
    case 'distractPatrol': {
      const ck = c(action.check);
      const name = ctx.role === 'spectator' ? ctx.name : ctx.role === 'gm' && !action.check.actor ? String(action.by ?? '').slice(0, 40) : undefined;
      const actor = ctx.role === 'spectator' || (ctx.role === 'gm' && !action.check.actor) ? undefined : ck.actor;
      return S.distractPatrol(enc, session, rs, ck, { actor, name }, o).session;
    }
    case 'disconnect':
      return S.disconnect(session, rs, actor);
    case 'purgeCopy':
      return S.purgeCopy(enc, session, rs, Array.isArray(action.nodeIds) ? action.nodeIds.map(String) : [], c(action.check)).session;
    case 'cleanse':
      return S.cleanseFeedback(session, rs, c(action.check)).session;
    case 'nextRound':
      return S.nextRound(enc, session, rs, o);
    case 'gmUnlock':
      return S.gmSetUnlocked(enc, session, rs, action.nodeId, !!action.unlocked);
    case 'gmRoute':
      return S.gmSetRouteFound(enc, session, rs, action.nodeId, String(action.parentId), !!action.found);
    case 'gmDiscover':
      return S.gmSetDiscovered(enc, session, rs, action.nodeId, !!action.discovered);
    case 'gmFire':
      return S.gmFireTrap(enc, session, rs, action.nodeId, o);
    case 'gmArm':
      return S.gmSetArmed(enc, session, action.nodeId, !!action.armed);
    case 'gmThreat':
      return S.gmSetThreat(enc, session, rs, action.nodeId, action.patch ?? {});
    case 'gmClearLockout':
      return S.gmClearLockout(session, rs);
    case 'gmQuiet':
      return S.gmQuiet(session);
    case 'gmWard':
      return S.gmSetWard(enc, session, action.nodeId, action.patch ?? {});
    case 'gmObjective':
      return S.gmSetObjective(enc, session, String(action.objectiveId), !!action.done);
    case 'pause':
      return S.setPaused(session, action.which === 'purge' ? 'purge' : 'trace', !!action.paused, o.now);
    case 'gmStopTrace':
      return S.gmStopTrace(session, rs);
    case 'gmExecutePurge':
      return S.gmExecutePurge(enc, session, rs);
    case 'gmCancelPurge':
      return S.gmCancelPurge(session, rs);
    case 'gmRestoreData':
      return S.gmRestoreData(session, rs);
    case 'gmSetRoot':
      return S.gmSetRoot(session, rs, !!action.root);
    case 'gmConnection':
      if (!['basic', 'shallow', 'deep'].includes(action.connection)) throw new ActionError('Unknown connection type');
      return S.gmSetConnection(session, action.connection);
    case 'gmAddHacker':
      return S.gmAddHacker(session, rs, String(action.name || 'Hacker').slice(0, 40), action.intMod, action.proficiency);
    case 'gmUpdateHacker':
      return S.gmUpdateHacker(session, rs, action.hackerId, action.patch ?? {});
    case 'gmRemoveHacker':
      return S.gmRemoveHacker(session, action.hackerId);
    case 'gmReconnect':
      return S.gmReconnect(session, rs, action.hackerId);
    case 'gmNote':
      return S.gmNote(session, String(action.text ?? '').slice(0, 500), action.gmOnly);
    case 'reset':
      return S.startSession(enc, rs);
    default:
      throw new ActionError('Unknown action');
  }
}
