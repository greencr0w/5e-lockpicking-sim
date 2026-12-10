import type { CheckInput, Encounter, NetNode, NodeType, Session, SettingValue } from './types';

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
  /** Icon key under src/app/icons (for example "skill/computers"). */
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
