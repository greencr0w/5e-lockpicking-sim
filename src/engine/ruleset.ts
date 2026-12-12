import type { ArcanaRules } from './arcana';
import type { CheckInput, ConnectionType, Encounter, NetNode, NodeType, RollMode, Session, SettingValue, TrapTrigger } from './types';

export interface TierDef {
  tier: number;
  /** Short label, such as "Tier 3". */
  label: string;
  /** Flavour example for the GM, such as "Corporate workstation". */
  example: string;
  dc: number;
  /** Beat the DC by this much for root access. 0 means automatic on success. */
  rootThreshold: number;
}

export interface SkillDef {
  id: string;
  name: string;
  ability: string;
  /** Icon key under src/app/icons (for example "skill/arcana"). */
  icon: string;
}

export interface ToolDef {
  id: string;
  name: string;
  icon: string;
}

export interface SettingDef {
  key: string;
  label: string;
  type: 'number' | 'boolean' | 'string';
  default: SettingValue;
  help?: string;
  /** For string settings: the allowed values. */
  options?: string[];
}

/** Words the UI and log use, so each game system can sound like itself. */
export interface Terminology {
  network: string;
  node: string;
  countermeasure: string;
  persona: string;
  hacker: string;
  relay: string;
}

export interface CheckResult {
  dc: number;
  total: number;
  success: boolean;
  /** total - dc. Positive means "beat by", negative means "fail by". */
  margin: number;
}

export interface DcContext {
  encounter: Encounter;
  session?: Session;
}

/** A condition the hacker or GM ticks before rolling. */
export interface SituationModifier {
  id: string;
  label: string;
  /** Added to the DC. */
  dc: number;
  mode: Exclude<RollMode, 'normal'> | null;
  help?: string;
}

/** The kinds of check the core asks for. The ruleset names the ability and skill for each. */
export const CHECK_KINDS = [
  'hack',
  'spotDecoy',
  'traceEvade',
  'threatAttack',
  'threatEvade',
  'threatProcess',
  'lockoutBypass',
  'cleanse',
  'purgeCopy',
] as const;
export type CheckKind = (typeof CHECK_KINDS)[number];

/** Log phrases for core events beyond the basics. Templates use {name} style placeholders. */
export const PHRASE_KEYS = [
  'rootAccess',
  'rootOverkill',
  'rootOpen',
  'memberRank',
  'passwordOk',
  'passwordBad',
  'disarmed',
  'alarmSilent',
  'alarmSiren',
  'alarmDrone',
  'feedback',
  'feedbackCleansed',
  'feedbackStill',
  'shockgrid',
  'lockout',
  'lockoutBypassed',
  'lockoutHeld',
  'lockoutCleared',
  'purgeWarning',
  'purgeCopy',
  'purgeCopyFail',
  'purgeExecuted',
  'purgeCancelled',
  'dataRestored',
  'traceStart',
  'traceGain',
  'traceSlip',
  'traceHold',
  'traceTick',
  'traceStopped',
  'traceLocated',
  'traceLockout',
  'disconnect',
  'fakeShellGm',
  'decoySpotted',
  'decoyMissed',
  'threatHostile',
  'threatHit',
  'threatMiss',
  'threatDeleted',
  'threatEvaded',
  'threatProcess',
  'threatHelp',
  'cpZero',
  'diveCrashBasic',
  'diveCrashShallow',
  'diveCrashDeep',
  'deepDiveDamage',
  'reconnect',
  'controlUsed',
  'reveal',
  'diagnose',
  'searchFound',
  'searchNothing',
  'newRound',
  'triggeredByGm',
  'secretSuccess',
  'secretFailure',
] as const;
export type PhraseKey = (typeof PHRASE_KEYS)[number];

export interface ThreatStats {
  integrity: number;
  dc: number;
  damageDice: number;
}

/** Wording for each core event, so the log reads in the ruleset's own voice. */
export interface RulesetMessages {
  sessionStart(encounter: Encounter): string;
  hackSuccess(node: NetNode, result: CheckResult): string;
  hackFailure(node: NetNode, result: CheckResult): string;
  discovered(node: NetNode): string;
  failureThreshold(failures: number, threshold: number): string;
  gmUnlock(node: NetNode): string;
  gmLock(node: NetNode): string;
  gmReveal(node: NetNode): string;
  gmHide(node: NetNode): string;
}

/**
 * A ruleset module. The core calls these and nothing else that is game-specific.
 * Every ruleset must pass the shared contract tests in test/ruleset-contract.test.ts.
 */
export interface Ruleset {
  id: string;
  version: number;
  name: string;
  /** Shown on the credits screen and in the app, e.g. "Unofficial; not affiliated with ...". */
  disclaimer: string;
  minTier: number;
  maxTier: number;
  tiers: TierDef[];
  /** Ability + skill used for a standard hack, as text. */
  defaultCheck: string;
  /** Skill id used when a node names none. */
  defaultSkill: string;
  skills: SkillDef[];
  tools: ToolDef[];
  /** Node types this ruleset supports. */
  nodeTypes: NodeType[];
  settings: SettingDef[];
  defaultFailureThreshold: number;
  terminology: Terminology;
  messages: RulesetMessages;
  /** The DC the hacker must meet to open this node. */
  nodeDc(node: NetNode, ctx: DcContext): number;
  /** Compares a check to a DC. */
  resolveCheck(check: CheckInput, dc: number): CheckResult;
  /** Turns dice and bonus into a total, applying the roll mode. */
  totalFromDice(dice: number[], bonus: number, mode: 'normal' | 'advantage' | 'disadvantage'): number;
  /** How many d20 to roll for a mode. */
  diceForMode(mode: 'normal' | 'advantage' | 'disadvantage'): number;

  /** Ability (skill) text for each kind of check. */
  checks: Record<CheckKind, string>;
  phrases: Record<PhraseKey, string>;
  /** Situation modifiers for this encounter (their numbers can depend on settings). */
  modifiers(encounter: Encounter): SituationModifier[];
  /** Default trigger for each countermeasure type. */
  defaultTrigger: Partial<Record<NodeType, TrapTrigger>>;
  /** The base DC for a node's tier, before bonuses. */
  tierDc(tier: number): number;
  /** Beat any node's DC by this much for root (0 = no overkill at this tier). */
  overkillThreshold(tier: number): number;
  threatStats(tier: number): ThreatStats;
  /** Number of d6 a Shockgrid deals. */
  shockgridDice(tier: number): number;
  /**
   * Optional: full damage trap stats (dice, die size, save DC). When given, the
   * Shockgrid-style damage trap uses this instead of shockgridDice d6 and the node DC.
   */
  trapDamage?(tier: number, encounter: Encounter): { count: number; die: number; saveDc: number };
  /** Persona health in Connection Points. */
  maxCp(intMod: number, proficiency: number): number;
  /** Connection types and what a dive crash does at each. */
  connections: Record<ConnectionType, { label: string; crash: string }>;
  /** Optional: how this game names and handles wards and detection magic (see arcana.ts). */
  arcana?: Partial<ArcanaRules>;
}

/** Fills {placeholders} in a phrase. */
export function phrase(ruleset: Ruleset, key: PhraseKey, vars: Record<string, string | number> = {}): string {
  return ruleset.phrases[key].replace(/\{(\w+)\}/g, (_, k: string) => (k in vars ? String(vars[k]) : `{${k}}`));
}

/** Reads a setting, falling back to the ruleset default. */
export function getSetting<T extends SettingValue>(ruleset: Ruleset, encounter: Encounter, key: string): T {
  if (key in encounter.settings) return encounter.settings[key] as T;
  const def = ruleset.settings.find((s) => s.key === key);
  if (!def) throw new Error(`Unknown setting "${key}" for ruleset ${ruleset.id}`);
  return def.default as T;
}

export function tierDef(ruleset: Ruleset, tier: number): TierDef {
  const t = ruleset.tiers.find((d) => d.tier === tier);
  if (!t) throw new Error(`Tier ${tier} is not defined by ruleset ${ruleset.id}`);
  return t;
}
