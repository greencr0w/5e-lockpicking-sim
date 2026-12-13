import { getNode, isSecretRoute, parentsOf, routeKey } from './encounter';
import { CURSE_DC, nodeDcNow, planningRules, revealCandidates, objectiveDone, objectiveLabel, attemptBlock, canRootOpen, canSearch, daemonActive, distractAfter, distractDc, distractRounds, guardedIds, lockRules, partsOpen, patrolRules, lockCondition, anyCurse, lockMaker, needsTreatment, noiseLimit, nodeState, pickBreakageOn, keyBlock, canRelock, takeTimeRounds, isKeepObjective, partsNeedingTreatment, cutKeyDc, liveParents, lockoutSection } from './session';
import { puzzleView } from './puzzle';
import { wardView } from './arcana';
import type { WardView } from './arcana';
import type { PuzzleView } from './puzzle';
import { getSetting } from './ruleset';
import type { Ruleset, SituationModifier } from './ruleset';
import { isCountermeasure } from './types';
import type { Boost, ControlEffect, NetNode, ConnectionType, Countdown, Encounter, HackerState, HeldKey, KeyDef, LogEntry, NodeType, Objective, ObjectStats, Reward, Position, Puzzle, Session, ThreatState, TrapTrigger } from './types';

/** GM-only facts about a node. Never present in a player's view. */
export interface GmNodeInfo {
  discovered: boolean;
  /** Name of the Fake Shell feeding a decoy, if the hacker is in one. */
  decoyOf: string | null;
  armed: boolean;
  disarmed: boolean;
  fired: boolean;
  hidden: boolean;
  membersOnly: boolean;
  password: string | null;
  trigger: TrapTrigger | null;
  guards: string[];
  /** The real content (the player may be seeing decoy text). */
  content: string;
  /** Lock games: the whole puzzle, answer included. */
  puzzle?: Puzzle;
  /** Lock games: this part's own curse, DC to find it when concealed, and its own timer length. */
  curse?: string;
  searchDc?: number;
  rounds?: number;
  /** Keys that fit this part. */
  keys?: string[];
  /** Secret ways in: parent id and whether the party has found it. */
  secretRoutes?: { parentId: string; found: boolean }[];
  /** Mechanism effects on other parts. */
  effects?: ControlEffect[];
}

/** One node as a viewer may see it. */
export interface ViewNode {
  id: string;
  type: NodeType;
  name: string;
  tier: number;
  variant: string | null;
  /** Only when DCs are visible to this viewer. */
  dc?: number;
  /** Only once open (or decoy text inside a Fake Shell). */
  content?: string;
  unlocked: boolean;
  /** Parent, only if the parent is also visible. */
  parentId: string | null;
  /** Other visible routes in (two ways in). Secret ones only once found (the GM sees all). */
  extraParentIds?: string[];
  /** Parts that must be open first (only those this viewer can see), and how many of them. */
  requires?: string[];
  requiresCount?: number;
  /** A two-person part: someone must hold it (Help) before it can be picked. */
  partner?: boolean;
  /** One-way latch: the routes it opens freely from. */
  freeFrom?: string[];
  position: Position;
  /** True if the hacker could attempt it now. */
  hackable: boolean;
  /** Why it can't be attempted now, when it can't ('patrol' for a patrol, which is distracted instead). */
  block?: string | null;
  /** Skill or tool id for skill nodes. */
  skill: string | null;
  /** Root access can open it without a check. */
  rootOpenable: boolean;
  erased: boolean;
  destroyed: boolean;
  threat?: ThreatState;
  /** Lock games: the puzzle as this viewer may see it (never the answer, only revealed hints). */
  puzzle?: PuzzleView & { workable: boolean };
  /** An edge waiting for the next pick here (edge puzzle, a tell, intel). */
  edge?: Boost;
  /** DC change from intel or complications. */
  dcMod?: number;
  /** Someone has listened to this part already. */
  listened?: boolean;
  /** A ward on this part, once players know it is there (the GM always sees it, password included). */
  ward?: WardView;
  /** Lock games: a key can be tried here now. */
  keyable?: boolean;
  /** Lock games: a wax impression can be taken here now. */
  impressionable?: boolean;
  /** Lock games: this part's own maker's mark and condition (when it differs from the lock's). */
  maker?: string;
  condition?: string;
  /** Lock games: this part must be thawed or drained first. */
  needsTreatment?: 'frozen' | 'flooded' | null;
  /** Situation modifiers that always apply to picks here (rusted, oiled), ticked for the picker. */
  autoModifiers?: string[];
  /** Lock games: it can be smashed. Players see the damage dealt; the GM sees the stats. */
  breakable?: { damage: number } & Partial<ObjectStats>;
  broken?: boolean;
  relocked?: boolean;
  /** Lock games: open, and the party could lock it again behind them. */
  canRelock?: boolean;
  gm?: GmNodeInfo;
}

export interface ViewCountdown extends Countdown {
  nodeName: string;
  dc?: number;
}

export interface View {
  gm: boolean;
  encounterName: string;
  rulesetId: string;
  nodes: ViewNode[];
  log: LogEntry[];
  failures: number;
  failureThreshold: number;
  showDcs: boolean;
  /** Lock games: picks can break, so show the picks counter. */
  pickBreakage?: boolean;
  root: boolean;
  rank: 'visitor' | 'member';
  daemonActive: boolean;
  lockout: { nodeName: string; dc?: number; /** Section jam: only these parts are frozen. */ section?: string[] } | null;
  trace: ViewCountdown | null;
  purge: (ViewCountdown & { copyUsed: boolean }) | null;
  copied: { id: string; name: string; content: string }[];
  round: number;
  connection: ConnectionType;
  hackers: HackerState[];
  canSearch: boolean;
  timeMode: 'rounds' | 'seconds';
  /** Situation modifiers the hacker can tick. */
  modifiers: SituationModifier[];
  threatsAtTable: boolean;
  /** Players' log lines hide totals and DCs; the server rolls for hackers. */
  secretRolls: boolean;
  /** Lock games: the noise meter (limit 0 = off). */
  noise?: number;
  noiseLimit?: number;
  noiseAlerted?: boolean;
  /** Lock games: maker's mark and condition. */
  maker?: string;
  condition?: string;
  /** Lock games: the lock must be thawed or drained first. */
  needsTreatment?: 'frozen' | 'flooded' | null;
  /** Lock games: the curse. Players only learn of a mimic once it wakes. */
  curse?: string;
  mimicAwake?: boolean;
  /** Lock games: what lies behind the lock. Players see it once the bolt is drawn. */
  loot?: string;
  /** Situation modifiers that always apply here (a rusted or oiled lock), ticked for the picker. */
  autoModifiers?: string[];
  /** Victory objectives. Players never see a hidden one before it is done, nor any rewards before then. */
  objectives?: ViewObjective[];
  /** Set once the challenge is won. */
  complete?: { at: string; round: number } | null;
  /** Lock games: who may distract the patrol on its way, and how hard it is now. */
  patrol?: PatrolView;
  /** Pick checks show a timing bar: stop it in the sweet spot for advantage. */
  timingBar?: boolean;
  /** Players may listen to a part for its tell. */
  tells?: boolean;
  /** The curse (or its absence) is known to the party; the DC to study the lock. */
  curseKnown?: boolean;
  curseDc?: number;
  /** Heist planning, while it lasts. */
  planning?: { active: boolean; rollsLeft: number; intel: number; dc: number; canReveal: boolean } | null;
  /** Complications drawn so far (latest last) and how many are left. */
  deck?: { drawn: { card: string; round: number; text: string }[]; left: number; every: number } | null;
  /** A complication waiting for the next pick. */
  nextCheck?: Boost | null;
  /** Lock games: keys the party holds, and parts they have a wax impression of (with the DC to cut a key). */
  keyring?: HeldKey[];
  impressions?: { id: string; name: string; dc: number }[];
  /** GM only: every key in the encounter. */
  keys?: KeyDef[];
  /** Other patrols on their way and other vials eating through, behind the nearest. */
  patrolsBehind?: ViewCountdown[];
  purgesBehind?: ViewCountdown[];
  /** Keys and command words that worked, to try elsewhere. */
  knownPasswords?: string[];
  /** Rounds a patient pick takes (0 = off). */
  takeTimeRounds?: number;
  /** Parts with their own frozen or flooded condition still to see to. */
  partsToTreat?: { id: string; name: string; need: 'frozen' | 'flooded' }[];
}

export interface ViewObjective {
  id: string;
  kind: Objective['kind'];
  label: string;
  done: boolean;
  /** A condition to keep ("spring no traps"): broken once it fails. */
  keep?: boolean;
  broken?: boolean;
  hidden?: boolean;
  rewards?: Reward[];
}

export interface PatrolView {
  /** Distraction DC right now (own DC + 1 per earlier distraction). Only when DCs are shown. */
  dc?: number;
  distractions: number;
  /** Rounds each successful distraction buys. */
  rounds: number;
  /** Someone has started on the lock: from now on the lockpickers are busy. */
  started: boolean;
  /** Ids of lockpickers who have started on the lock. */
  pickers: string[];
  partsOpen: number;
  /** Others can distract once more than this many parts are open. */
  after: number;
}

/** Kept for stage 1 callers. */
export type PlayerView = View;
export type PublicNode = ViewNode;

const DECOY_TEXT = '[file index loaded]';

const DC_IN_TEXT = /\bvs DC \d+/;

/** A log line without its check result: "Bolt holds. 12 vs DC 15, failed by 3." becomes "Bolt holds." */
export function stripDc(text: string): string {
  return text
    .replace(/ ?\(-?\d+ vs DC \d+[^)]*\)/g, '')
    .replace(/ ?-?\d+ vs DC \d+(?:[,;][^.]*)?\.?/g, '')
    .trim();
}

/**
 * Builds what one viewer may see. With gm=false this is the player's copy:
 * passwords, undiscovered nodes, hidden DCs, locked or erased content, decoy
 * status and GM-only log lines never appear in it. In online play (stage 3)
 * the server sends players only this object.
 */
export function buildView(enc: Encounter, session: Session, ruleset: Ruleset, opts: { gm?: boolean; secretRolls?: boolean } = {}): View {
  const gm = !!opts.gm;
  const secret = !!opts.secretRolls;
  const showDcs = gm || enc.showDcsToPlayers || session.showAllDcs;
  const visible = new Set(enc.nodes.filter((n) => gm || nodeState(session, n.id).discovered).map((n) => n.id));
  const ctx = { encounter: enc, session };
  const patrols = patrolRules(ruleset);

  const nodes: ViewNode[] = enc.nodes
    .filter((n) => visible.has(n.id))
    .map((n) => {
      const ns = nodeState(session, n.id);
      const v: ViewNode = {
        id: n.id,
        type: n.type,
        name: n.name,
        tier: n.tier,
        variant: n.type === 'alarm' && !gm ? null : n.variant,
        unlocked: ns.unlocked,
        parentId: n.parentId && visible.has(n.parentId) ? n.parentId : null,
        ...extraRoutes(n, visible, gm ? undefined : session),
        ...((n.requires ?? []).some((r) => visible.has(r)) ? { requires: n.requires!.filter((r) => visible.has(r)), ...(n.requiresCount ? { requiresCount: n.requiresCount } : {}) } : {}),
        ...(n.partner ? { partner: true } : {}),
        ...(n.freeFrom?.some((p) => visible.has(p)) ? { freeFrom: n.freeFrom.filter((p) => visible.has(p)) } : {}),
        position: { ...n.position },
        hackable: ns.discovered && !(n.type === 'trace' && patrols) && attemptBlock(enc, session, n.id) === null,
        block: n.type === 'trace' && patrols ? 'patrol' : attemptBlock(enc, session, n.id),
        skill: n.type === 'skill' ? n.skill : null,
        rootOpenable: ns.discovered && !(isCountermeasure(n.type) && lockRules(ruleset)) && canRootOpen(enc, session, n.id),
        erased: !!ns.erased,
        destroyed: !!ns.destroyed,
      };
      if (showDcs && n.type !== 'entry') v.dc = nodeDcNow(enc, session, ruleset, n);
      if (ns.edge && !ns.unlocked) v.edge = { ...ns.edge };
      if (ns.dcMod && !ns.unlocked) v.dcMod = ns.dcMod;
      if (ns.listened) v.listened = true;
      if (ns.unlocked && !ns.erased) {
        if (ns.decoy) v.content = getNode(enc, ns.decoy)?.content || DECOY_TEXT;
        else if (n.content) v.content = n.content;
      }
      if (n.type === 'threat' && session.threats[n.id]) v.threat = { ...session.threats[n.id]! };
      if (n.puzzle) {
        const block = attemptBlock(enc, session, n.id);
        v.puzzle = { ...puzzleView(n.puzzle, ns), workable: ns.discovered && (block === null || block === 'puzzle') };
      }
      const wv = wardView(n, session, gm);
      if (wv) v.ward = wv;
      if (lockRules(ruleset)) {
        const kb = keyBlock(enc, session, ruleset, n.id);
        if (kb === null) v.keyable = true;
        if ((kb === null || kb === 'already-open' || kb === 'arcane') && !(session.impressions ?? []).includes(n.id)) v.impressionable = true;
        if (n.maker) v.maker = n.maker;
        if (n.condition) v.condition = n.condition;
        const need = needsTreatment(ruleset, enc, session, n);
        if (need) v.needsTreatment = need;
        const cond = lockCondition(ruleset, enc, n);
        if (cond === 'rusted' || cond === 'oiled') v.autoModifiers = [cond];
        if (n.object) v.breakable = gm ? { ...n.object, damage: ns.damage ?? 0 } : { damage: ns.damage ?? 0 };
        if (ns.broken) v.broken = true;
        if (ns.relocked) v.relocked = true;
        if (canRelock(enc, session, n.id)) v.canRelock = true;
      }
      if (gm) {
        v.gm = {
          discovered: ns.discovered,
          decoyOf: ns.decoy ? (getNode(enc, ns.decoy)?.name ?? null) : null,
          armed: n.armed,
          disarmed: !!ns.disarmed,
          fired: !!ns.fired,
          hidden: n.hidden,
          membersOnly: n.membersOnly,
          password: n.password,
          trigger: isCountermeasure(n.type) ? (n.trigger ?? ruleset.defaultTrigger[n.type] ?? 'fail') : null,
          guards: isCountermeasure(n.type) ? guardedIds(enc, n) : [],
          content: n.content,
          ...(n.puzzle ? { puzzle: { ...n.puzzle } } : {}),
          ...(n.curse ? { curse: n.curse } : {}),
          ...(n.hidden ? { searchDc: n.searchDc ?? 15 } : {}),
          ...(n.rounds ? { rounds: n.rounds } : {}),
          ...(n.hiddenRoutes?.some((p) => isSecretRoute(n, p))
            ? { secretRoutes: n.hiddenRoutes.filter((p) => isSecretRoute(n, p)).map((p) => ({ parentId: p, found: !!session.routesFound?.includes(routeKey(p, n.id)) })) }
            : {}),
          ...(n.effects?.length ? { effects: n.effects.map((e) => ({ ...e })) } : {}),
          ...((enc.keys ?? []).some((k) => k.fits.includes(n.id)) ? { keys: (enc.keys ?? []).filter((k) => k.fits.includes(n.id)).map((k) => k.name) } : {}),
        };
        if (!ns.discovered) v.hackable = false;
      }
      return v;
    });

  const countdown = (c: Countdown | null): ViewCountdown | null => {
    if (!c) return null;
    const node = getNode(enc, c.nodeId);
    const out: ViewCountdown = { ...c, nodeName: node?.name ?? '?' };
    if (showDcs && node) out.dc = ruleset.nodeDc(node, ctx);
    return out;
  };
  const lockNode = session.lockout ? getNode(enc, session.lockout.nodeId) : undefined;
  const timeSetting = enc.settings.timeMode ?? ruleset.settings.find((s) => s.key === 'timeMode')?.default;

  return {
    gm,
    encounterName: enc.name,
    rulesetId: enc.ruleset.id,
    nodes,
    log: session.log
      .filter((l) => gm || !l.gmOnly)
      .map((l) => {
        const { publicText, ...rest } = l;
        if (gm) return rest;
        if (secret && publicText) return { ...rest, text: publicText };
        // Check results name the DC ("17 vs DC 15, failed by 2"). With DCs hidden, one roll would give it away.
        if (!showDcs && DC_IN_TEXT.test(l.text)) return { ...rest, text: publicText ?? stripDc(l.text) };
        return rest;
      }),
    failures: session.failures,
    failureThreshold: enc.failureThreshold,
    showDcs,
    pickBreakage: pickBreakageOn(ruleset, enc),
    root: session.root,
    rank: session.rank,
    daemonActive: daemonActive(enc, session),
    lockout: lockNode
      ? {
          nodeName: lockNode.name,
          ...(showDcs ? { dc: ruleset.nodeDc(lockNode, ctx) } : {}),
          ...(lockNode.lockoutScope === 'section' ? { section: [...lockoutSection(enc, lockNode)].filter((id) => visible.has(id)) } : {}),
        }
      : null,
    ...(session.knownPasswords?.length ? { knownPasswords: [...session.knownPasswords] } : {}),
    trace: countdown(session.trace),
    purge: session.purge ? { ...countdown(session.purge)!, copyUsed: session.purge.copyUsed } : null,
    copied: session.copied.map((id) => {
      const n = getNode(enc, id);
      return { id, name: n?.name ?? '?', content: n?.content ?? '' };
    }),
    round: session.round,
    connection: session.connection,
    hackers: Object.values(session.hackers).map((h) => ({ ...h })),
    canSearch: canSearch(enc, session),
    timeMode: timeSetting === 'seconds' ? 'seconds' : 'rounds',
    modifiers: ruleset.modifiers(enc),
    threatsAtTable: ruleset.settings.some((s) => s.key === 'threatsAtTable') && !!getSetting<boolean>(ruleset, enc, 'threatsAtTable'),
    secretRolls: secret,
    noise: session.noise ?? 0,
    noiseLimit: noiseLimit(ruleset, enc),
    noiseAlerted: !!session.noiseAlerted,
    maker: lockMaker(ruleset, enc),
    condition: lockCondition(ruleset, enc),
    needsTreatment: needsTreatment(ruleset, enc, session),
    curse: gm || session.mimicAwake || session.curseKnown ? anyCurse(ruleset, enc) : 'none',
    curseKnown: !!session.curseKnown,
    ...(ruleset.settings.some((d) => d.key === 'curse') ? { curseDc: CURSE_DC } : {}),
    timingBar: !!enc.timingBar,
    tells: !!enc.tells,
    planning: (() => {
      const rules = planningRules(enc);
      return rules && session.planning ? { ...session.planning, dc: rules.dc, canReveal: revealCandidates(enc, session).length > 0 } : null;
    })(),
    deck: session.deck && enc.complications ? { drawn: session.deck.drawn.slice(-6), left: session.deck.pile.length, every: Math.floor(enc.complications.every ?? 0) } : null,
    nextCheck: session.nextCheck ? { ...session.nextCheck } : null,
    mimicAwake: !!session.mimicAwake,
    ...(enc.loot && (gm || session.complete || (!enc.objectives?.length && (session.root || enc.nodes.some((n) => n.type === 'root' && nodeState(session, n.id).unlocked)))) ? { loot: enc.loot } : {}),
    objectives: (enc.objectives ?? [])
      .map((o) => {
        const keep = isKeepObjective(o);
        const broken = keep && (session.objectivesBroken ?? []).includes(o.id);
        const done = keep ? !broken && objectiveDone(enc, session, o) : (session.objectivesDone ?? []).includes(o.id) || objectiveDone(enc, session, o);
        // A kept condition only pays out with the win.
        const paid = keep ? done && !!session.complete : done;
        return { id: o.id, kind: o.kind, label: objectiveLabel(enc, o), done, ...(keep ? { keep: true, broken } : {}), ...(o.hidden ? { hidden: true } : {}), ...((paid || gm) && o.rewards?.length ? { rewards: o.rewards.map((r) => ({ ...r })) } : {}) };
      })
      .filter((o) => gm || !o.hidden || o.done),
    complete: session.complete ?? null,
    ...(session.keyring?.length ? { keyring: session.keyring.map((k) => ({ ...k, fits: gm ? [...k.fits] : [] })) } : {}),
    ...(session.impressions?.length
      ? { impressions: session.impressions.map((id) => { const n = getNode(enc, id); return { id, name: n?.name ?? '?', dc: n ? cutKeyDc(ruleset, enc, n) : 15 }; }) }
      : {}),
    ...(gm && enc.keys?.length ? { keys: enc.keys.map((k) => ({ ...k, fits: [...k.fits] })) } : {}),
    ...(session.patrolsBehind?.length ? { patrolsBehind: session.patrolsBehind.map((c) => countdown(c)!) } : {}),
    ...(session.purgesBehind?.length ? { purgesBehind: session.purgesBehind.map((c) => countdown(c)!) } : {}),
    ...(lockRules(ruleset) ? { takeTimeRounds: takeTimeRounds(ruleset, enc) } : {}),
    ...(() => {
      const parts = lockRules(ruleset) ? partsNeedingTreatment(ruleset, enc, session).filter((n) => gm || nodeState(session, n.id).discovered) : [];
      return parts.length ? { partsToTreat: parts.map((n) => ({ id: n.id, name: n.name, need: needsTreatment(ruleset, enc, session, n)! })) } : {};
    })(),
    autoModifiers: ['rusted', 'oiled'].includes(lockCondition(ruleset, enc)) ? [lockCondition(ruleset, enc)] : [],
    ...(patrols && session.trace
      ? {
          patrol: {
            ...(showDcs ? { dc: distractDc(enc, session, ruleset)! } : {}),
            distractions: session.distractions ?? 0,
            rounds: distractRounds(ruleset, enc),
            started: (session.pickers ?? []).length > 0,
            pickers: [...(session.pickers ?? [])],
            partsOpen: partsOpen(enc, session),
            after: distractAfter(ruleset, enc),
          },
        }
      : {}),
  };
}

/** The player's copy of the game. */
export function playerView(enc: Encounter, session: Session, ruleset: Ruleset, opts: { secretRolls?: boolean } = {}): View {
  return buildView(enc, session, ruleset, { gm: false, secretRolls: opts.secretRolls });
}


/** A part's other routes in that this viewer can see. Players don't see secret routes until found. */
function extraRoutes(n: NetNode, visible: Set<string>, player?: Session): { extraParentIds?: string[] } {
  const live = player ? liveParents(n, player) : parentsOf(n);
  const extra = (n.extraParentIds ?? []).filter((p) => p !== n.parentId && visible.has(p) && live.includes(p));
  return extra.length ? { extraParentIds: extra } : {};
}
