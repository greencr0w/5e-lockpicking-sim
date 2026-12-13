/**
 * Core data types. The engine core knows nothing about any game system:
 * everything game-specific (DCs, skills, wording) comes from a Ruleset.
 */
import type { Ward, WardState } from './arcana';

/** Node types the core understands. Stage 1 builds the first four; the rest are reserved. */
export const NODE_TYPES = [
  'entry',
  'directory',
  'data',
  'firewall',
  // Reserved for later stages (see build plan):
  'root',
  'control',
  'security',
  'threat',
  'skill',
  'alarm',
  'feedback',
  'shockgrid',
  'lockout',
  'wipe',
  'fake-shell',
  'reveal',
  'diagnose',
  'trace',
  'search',
] as const;
export type NodeType = (typeof NODE_TYPES)[number];

export type NodeCategory = 'network' | 'module' | 'countermeasure' | 'special';

export const NODE_CATEGORY: Record<NodeType, NodeCategory> = {
  entry: 'network',
  directory: 'network',
  firewall: 'network',
  root: 'network',
  data: 'module',
  control: 'module',
  security: 'module',
  skill: 'module',
  threat: 'countermeasure',
  alarm: 'countermeasure',
  feedback: 'countermeasure',
  shockgrid: 'countermeasure',
  lockout: 'countermeasure',
  wipe: 'countermeasure',
  'fake-shell': 'countermeasure',
  trace: 'countermeasure',
  reveal: 'special',
  diagnose: 'special',
  search: 'special',
};

export const isCountermeasure = (t: NodeType) => NODE_CATEGORY[t] === 'countermeasure';

/** When a countermeasure fires. */
export type TrapTrigger =
  /** A failed check against a node it guards. */
  | 'fail'
  /** A check against a node it guards fails by 5 or more. */
  | 'fail5'
  /** The network's failure count reaches the threshold. */
  | 'threshold'
  /** Only when the GM fires it. */
  | 'manual'
  /** As soon as the session starts (a patrol already walking its rounds). */
  | 'start'
  /** Lock games: when a part it guards opens, however it was opened (a needle in the lid). */
  | 'open';

export const TRAP_TRIGGERS: TrapTrigger[] = ['fail', 'fail5', 'threshold', 'manual', 'start', 'open'];

export interface Position {
  x: number;
  y: number;
}

export interface NetNode {
  id: string;
  type: NodeType;
  name: string;
  /** 0 to 10. */
  tier: number;
  /** Replaces the tier DC when set. */
  customDc: number | null;
  /** Ruleset skill id used for the check, or null for the ruleset's default hack skill. */
  skill: string | null;
  /** Data node text, or a description for other nodes. Readable once unlocked. */
  content: string;
  /** Reserved for stage 2. Never sent to players. */
  password: string | null;
  /** Locked nodes need a successful check before they open. */
  locked: boolean;
  /** Discovered from the start of a session, without unlocking its parent. */
  visibleAtStart: boolean;
  /** Concealed: not discovered when its parent unlocks; only the GM (or later, Reveal/Search) can show it. */
  hidden: boolean;
  /** Countermeasures: whether it can fire. */
  armed: boolean;
  /** Countermeasures: nodes it guards. Empty means the nodes beside it (same parent) and its parent. */
  guards: string[];
  /** Countermeasures: when it fires. Null means the ruleset default for the type. */
  trigger: TrapTrigger | null;
  /**
   * Sub-kind. Control: generic, door, camera, turret, robot, ship.
   * Alarm: silent, siren, drone. Trace: located, crash, lockout, custom.
   */
  variant: string | null;
  /** Only found once the hacker has member rank (from a Security Daemon). */
  membersOnly: boolean;
  /**
   * Optional gate: every node listed must be open before this one can be attempted
   * (for example a bolt that needs all its pins set). Missing or empty = no gate.
   */
  requires?: string[];
  /** Optional: magical. A Detect Magic action finds it even when concealed. Security nodes always count. */
  magical?: boolean;
  /** Lock games: a puzzle that bars this part as well as (or instead of) the check. */
  puzzle?: Puzzle;
  /** Optional: a ward (seal, glyph or veil) laid on this part by a spell. See arcana.ts. */
  ward?: Ward;
  /** Lock games: this part's own maker's mark, condition or curse, in place of the lock-wide setting. */
  maker?: string;
  condition?: string;
  curse?: string;
  /** Lock games: concealed parts are found by searching the part they sit in against this DC (default 15). */
  searchDc?: number;
  /** Lock games: the part can be smashed (DMG object rules). */
  object?: ObjectStats;
  /** Lock games: patrols and acid vials, rounds before they arrive or eat through (in place of the setting). */
  rounds?: number;
  /** Lock games: acid vials, the contents this one ruins. Missing or empty = every Contents part. */
  ruins?: string[];
  position: Position;
  /** Main parent. Only the entry node has none. */
  parentId: string | null;
  /**
   * More routes in: other parents this part also hangs off (two ways in: pick the lock or
   * lift the hinges). Reachable once any one route is open. Same as Genesis Terminal.
   */
  extraParentIds?: string[];
  /** Secret ways in: extra routes (ids from extraParentIds) that don't count, and aren't shown, until found. */
  hiddenRoutes?: string[];
  /** Lock games: needs only this many of `requires` open (any 2 of 3). Missing: all of them. */
  requiresCount?: number;
  /** Lock games: two-person part. It can only be picked while someone else holds it (the Help action). */
  partner?: boolean;
  /** Lock games: one-way latch. Reached from one of these parents, it opens freely (from the far side). */
  freeFrom?: string[];
  /** Jamming plate (lockout) only: 'section' jams only the parts below it. Unset: the whole lock. */
  lockoutScope?: 'section';
  /** Mechanism (control) only: what working it does to other parts. */
  effects?: ControlEffect[];
}

export const CONTROL_EFFECT_KINDS = ['open', 'disarm', 'reveal', 'lock'] as const;
export type ControlEffectKind = (typeof CONTROL_EFFECT_KINDS)[number];
/** open: opens the part with no check. disarm: switches a trap off. reveal: shows the part and any secret ways into it. lock: locks it again. */
export interface ControlEffect {
  kind: ControlEffectKind;
  nodeId: string;
}

/** DMG object stats: armor class, hit points, an optional damage threshold. Fragile: smashing it ruins the contents in it. */
export interface ObjectStats {
  ac: number;
  hp: number;
  threshold?: number;
  fragile?: boolean;
}

/**
 * Lock games: a key the party can find or start with. It fits every part in `fits`.
 * A key that fits a part sets the pins and wards in front of it as it turns.
 */
export interface KeyDef {
  id: string;
  name: string;
  fits: string[];
  /** The part it is found in, given to the party as that part opens. */
  foundIn?: string | null;
  /** The party has it from the start. */
  held?: boolean;
  /** GM notes, such as who carries it. */
  note?: string;
}

/** A key on the party's ring. Copies cut from a wax impression fit only the part they were taken from. */
export interface HeldKey {
  id: string;
  name: string;
  fits: string[];
  copy?: boolean;
}

/**
 * Victory objectives. The same shape as Genesis Terminal (sfhs-public), so the
 * two tools stay portable: root = the bolt is drawn, open = a part is open,
 * gm = the GM marks it done.
 */
export type ObjectiveKind = 'root' | 'open' | 'control' | 'gm' | 'quiet' | 'untouched' | 'relocked';
/** Conditions to keep, not things to do: they start met and can be broken. A run is only won while they hold. */
export const KEEP_OBJECTIVES: ObjectiveKind[] = ['quiet', 'untouched'];
export type RewardKind = 'loot' | 'lore' | 'intel' | 'note';
export const REWARD_KINDS: { id: RewardKind; label: string }[] = [
  { id: 'loot', label: 'Loot' },
  { id: 'lore', label: 'Lore' },
  { id: 'intel', label: 'Intel' },
  { id: 'note', label: 'Note' },
];

/** Something the players gain or learn when an objective is done. */
export interface Reward {
  kind: RewardKind;
  title?: string;
  text: string;
}

export interface Objective {
  id: string;
  kind: ObjectiveKind;
  /** The part for open and control objectives. */
  nodeId?: string;
  /** What players see as the goal ("Open the strongbox"). Defaults to the part's name. */
  label?: string;
  /** Hidden from players until done. */
  hidden?: boolean;
  /** Shown to players once this objective is done. Never sent before. */
  rewards?: Reward[];
}

export type PuzzleKind = 'runes' | 'rings' | 'riddle' | 'sigil' | 'elements' | 'dial' | 'wards' | 'levers' | 'tiles';
/**
 * and: the check and the puzzle are both needed.
 * or: either one opens it.
 * hints: only the puzzle opens it; each successful check reveals part of the answer.
 * edge: the check still opens it; solving the puzzle first gives advantage on that check.
 */
export type PuzzleMode = 'and' | 'or' | 'hints' | 'edge';

export interface Puzzle {
  kind: PuzzleKind;
  mode: PuzzleMode;
  /** What players are told: the riddle, an inscription, a clue. */
  clue: string;
  /**
   * runes: rune numbers 0-11 in order; rings: each ring's symbol 0-7; sigil: grid points 0-8 in drawing order.
   * dial: combination numbers 0-39; wards: notch depth 0-3 at each place along the key bit; levers: lift height 1-5 per lever.
   */
  sequence?: number[];
  /** riddle: the answer (case, spaces and "the/a/an" are ignored). */
  answer?: string;
  /** elements: the element each socket takes, in order. */
  sockets?: string[];
  /** tiles: the scrambled seal, 9 places row by row, 0 = the gap, 1-8 the tiles. `sequence` holds a solution (tiles to slide). */
  tiles?: number[];
}

/** A pending edge on a check: advantage, disadvantage and/or a flat bonus, and where it came from. Same as Genesis Terminal. */
export interface Boost {
  advantage?: boolean;
  disadvantage?: boolean;
  bonus?: number;
  from: string;
}

/** Heist planning: scouting rolls before the attempt. Same layout as Genesis Terminal. */
export interface PlanningRules {
  rolls: number;
  dc: number;
}

export type IntelUse = 'reveal' | 'prep' | 'hint' | 'edge';
export const INTEL_USES: IntelUse[] = ['reveal', 'prep', 'hint', 'edge'];

export interface PlanningState {
  active: boolean;
  rollsLeft: number;
  intel: number;
}

/** Complications deck. Same layout as Genesis Terminal, with dungeon cards. */
export interface ComplicationRules {
  /** Draw every this many rounds. 0: only when the GM draws. */
  every: number;
  /** Card ids in the deck. Empty or missing: every card. */
  cards?: string[];
}

export interface DeckState {
  pile: string[];
  drawn: { card: string; round: number; text: string }[];
}

export interface RulesetRef {
  id: string;
  version: number;
}

export type SettingValue = number | boolean | string;

export interface Encounter {
  formatVersion: number;
  id: string;
  name: string;
  ruleset: RulesetRef;
  nodes: NetNode[];
  /** Per-encounter overrides of the ruleset's default settings. */
  settings: Record<string, SettingValue>;
  /** Failures across the network before countermeasures such as Lockout fire. */
  failureThreshold: number;
  /** Whether players can see the DC of discovered nodes. */
  showDcsToPlayers: boolean;
  /** Lock games: what lies behind the lock, shown to players once the challenge is won (the run's payload). */
  loot?: string;
  /** Victory objectives. None set: drawing the bolt wins, as before. */
  objectives?: Objective[];
  /** Win when all objectives are done (default) or any one. */
  objectiveMode?: 'all' | 'any';
  /** Timing bar on pick checks: stop it in the sweet spot for advantage. Off unless set. */
  timingBar?: boolean;
  /** Heist planning before the attempt. Off unless set. */
  planning?: PlanningRules | null;
  /** Complications deck. Off unless set. */
  complications?: ComplicationRules | null;
  /** Lock games: players may listen to a part (Perception) for its tell and advantage on the next pick. Off unless set. */
  tells?: boolean;
  /** Show the step-by-step tutorial on the run screen. */
  tutorial?: boolean;
  /** Lock games: keys the party can find or start with. */
  keys?: KeyDef[];
  /** Re-securing: when the watch is alerted (or the party has to slip away), the owners lock the last part opened again. */
  resecure?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type RollMode = 'normal' | 'advantage' | 'disadvantage';

/** A check as the hacker made it. Either rolled by the app or a total typed in. */
export interface CheckInput {
  /** Final total, after dice and bonus. */
  total: number;
  /** The d20 faces rolled, if the app rolled them (or the player entered them). */
  dice?: number[];
  mode: RollMode;
  bonus?: number;
  /** Hacker id who made the check. */
  actor?: string;
  /** Situation modifier ids that applied (ruleset-defined). */
  modifiers?: string[];
  /** Ask the server to roll (secret rolls): dice are rolled with `bonus` and `mode`, and `total` is ignored. */
  request?: boolean;
}

export interface NodeState {
  discovered: boolean;
  unlocked: boolean;
  /** Countermeasure hacked or switched off. */
  disarmed?: boolean;
  /** Countermeasure has fired at least once. */
  fired?: boolean;
  /** Data erased by Purge Protocol. */
  erased?: boolean;
  /** The hacker is inside a Fake Shell decoy of this node (looks open, isn't). */
  decoy?: string;
  /** Threat deleted. */
  destroyed?: boolean;
  /** Lock games: puzzle solved. */
  puzzleSolved?: boolean;
  /** Lock games: the check part of an "and" puzzle has been made. */
  checkPassed?: boolean;
  /** Lock games: hints earned toward the puzzle. */
  hints?: number;
  /** Lock games: wrong answers given. */
  puzzleTries?: number;
  /** An edge waiting for the next check on this part (edge puzzle, a tell, intel). */
  edge?: Boost;
  /** DC change from intel or complications. */
  dcMod?: number;
  /** Lock games: someone has listened to this part. */
  listened?: boolean;
  /** The ward on this part, as players have dealt with it so far. */
  ward?: WardState;
  /** Lock games: this part has been thawed or drained on its own. */
  treated?: boolean;
  /** Lock games: damage dealt to the part (DMG object rules). */
  damage?: number;
  /** Lock games: smashed open. It can't be locked again. */
  broken?: boolean;
  /** Lock games: it was opened once and the party locked it again behind them. */
  relocked?: boolean;
}

export type ConnectionType = 'basic' | 'shallow' | 'deep';
export type TimeMode = 'rounds' | 'seconds';
export type HackerStatus = 'connected' | 'crashed' | 'locked-out';

export type LogKind = 'info' | 'success' | 'failure' | 'warning' | 'gm';

export interface LogEntry {
  id: number;
  at: string;
  kind: LogKind;
  /** Machine-readable event type, for later stages and tests. */
  event: string;
  text: string;
  nodeId?: string;
  /** If true, only the GM sees this entry. */
  gmOnly?: boolean;
  /** Version without numbers, shown to players when the GM uses secret rolls. */
  publicText?: string;
}

export interface HackerState {
  id: string;
  name: string;
  /** Intelligence modifier, for CP. */
  intMod: number;
  proficiency: number;
  failures: number;
  cp: number;
  maxCp: number;
  /** Feedback infection: disadvantage on Computers checks until cleansed. */
  feedback: boolean;
  feedbackDc: number;
  status: HackerStatus;
  /** Lock games: rogue Reliable Talent (a d20 below 10 counts as 10 on proficient checks). */
  reliableTalent?: boolean;
  /** Lock games: passive Wisdom (Perception). Hidden traps at or below it are spotted without a search. */
  passivePerception?: number;
  /** Lock games: the picks this lockpicker carries. Missing means standard thieves' tools. */
  tools?: ToolQuality;
  /** Lock games: Dexterity modifier. When set, pick checks fill in Dex + proficiency as the bonus. */
  dexMod?: number | null;
  /** Lock games: thieves' tools proficiency. Expertise doubles the proficiency bonus (`proficiency`). */
  toolProf?: 'none' | 'proficient' | 'expertise';
}

export type ToolQuality = 'standard' | 'masterwork' | 'dwarven' | 'bent' | 'improvised';

export interface ThreatState {
  hostile: boolean;
  integrity: number;
  maxIntegrity: number;
  /** "Run threats at the table": HP the GM types in. */
  gmHp: number | null;
}

/** A countdown. In rounds mode `remaining` counts rounds; in seconds mode it counts seconds while paused, and `endsAt` is set while running. */
export interface Countdown {
  nodeId: string;
  unit: TimeMode;
  remaining: number;
  endsAt: number | null;
  paused: boolean;
}

export interface PurgeState extends Countdown {
  /** The hacker's one copy attempt has been used. */
  copyUsed: boolean;
}

/** A run of an encounter. Stored separately so playing never changes the design. */
export interface Session {
  formatVersion: number;
  encounterId: string;
  ruleset: RulesetRef;
  startedAt: string;
  nodes: Record<string, NodeState>;
  /** Failures across the whole network. */
  failures: number;
  hackers: Record<string, HackerState>;
  /** Root access: modules and countermeasures need no further checks. */
  root: boolean;
  rank: 'visitor' | 'member';
  /** Diagnose: players see every DC. */
  showAllDcs: boolean;
  /** Lockout: the terminal is frozen. */
  lockout: { nodeId: string } | null;
  threats: Record<string, ThreatState>;
  trace: Countdown | null;
  purge: PurgeState | null;
  /** Data nodes the hacker copied before a purge. */
  copied: string[];
  round: number;
  connection: ConnectionType;
  log: LogEntry[];
  nextLogId: number;
  /** Lock games: how much noise the party has made. */
  noise?: number;
  /** Lock games: the watch has already been called by noise. */
  noiseAlerted?: boolean;
  /** Lock games: a frozen or flooded lock has been thawed or drained. */
  treated?: boolean;
  /** Lock games: a mimic lock has shown itself. */
  mimicAwake?: boolean;
  /** Lock games: a gnomish spring has already jabbed. */
  springSprung?: boolean;
  /** Lock games: lockpickers who have started working the lock (picked, forced or tried a puzzle). */
  pickers?: string[];
  /** Ids of objectives done so far. */
  objectivesDone?: string[];
  /** Ids of conditions to keep ("spring no traps") that have been broken. */
  objectivesBroken?: string[];
  /** Set once the challenge is won. */
  complete?: { at: string; round: number } | null;
  /** Lock games: times the patrol has been drawn off. Each one makes them more suspicious (DC +1). */
  distractions?: number;
  /** Heist planning, before the attempt starts. */
  planning?: PlanningState | null;
  /** Complications deck. */
  deck?: DeckState | null;
  /** An edge (or a snag) waiting for the next pick, from a complication. */
  nextCheck?: Boost | null;
  /** Lock games: someone has studied the lock for a curse (Insight). True once the curse (or its absence) is known. */
  curseKnown?: boolean;
  /** Lock games: the curse was spotted before it showed itself, so it loses its surprise. */
  curseSpotted?: boolean;
  /** Lock games: the part opened most recently (a spiteful lock can spring it shut). */
  lastOpened?: string;
  /** Lock games: keys the party holds. */
  keyring?: HeldKey[];
  /** Lock games: parts the party has a wax impression of, ready to cut a key. */
  impressions?: string[];
  /** Other patrols on their way behind the nearest one (which is `trace`). */
  patrolsBehind?: Countdown[];
  /** Other acid vials eating through behind the soonest one (which is `purge`). */
  purgesBehind?: PurgeState[];
  /** Secret routes found so far, as "parentId>childId". */
  routesFound?: string[];
  /** Parts in the order they were opened (latest last), for re-securing. */
  openOrder?: string[];
  /** Keys and command words that worked, to try on other parts. */
  knownPasswords?: string[];
}
