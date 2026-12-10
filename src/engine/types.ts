/**
 * Core data types. The engine core knows nothing about any game system:
 * everything game-specific (DCs, skills, wording) comes from a Ruleset.
 */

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

/** Node types an encounter can contain in this release. */
export const SUPPORTED_NODE_TYPES: readonly NodeType[] = ['entry', 'directory', 'data', 'firewall'];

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
  /** Countermeasures only (later stages). */
  armed: boolean;
  /** Countermeasures only (later stages): nodes this trap guards. */
  guards: string[];
  position: Position;
  /** Exactly one parent. Only the entry node has none. */
  parentId: string | null;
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
  /** Who made the check (player id or name). */
  actor?: string;
}

export interface NodeState {
  discovered: boolean;
  unlocked: boolean;
}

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
}

export interface HackerState {
  failures: number;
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
  log: LogEntry[];
  nextLogId: number;
}
