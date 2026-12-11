import type { Ruleset } from '../engine/ruleset';
import { dnd5eLocks } from './dnd5e-locks';

/** Every ruleset the app ships. Add new game systems here. */
export const RULESETS: Ruleset[] = [dnd5eLocks];

export const DEFAULT_RULESET_ID = dnd5eLocks.id;

/** Finds the ruleset an encounter was built with. Versions must match exactly. */
export function findRuleset(id: string, version?: number): Ruleset | undefined {
  return RULESETS.find((r) => r.id === id && (version === undefined || r.version === version));
}

export function requireRuleset(id: string, version?: number): Ruleset {
  const r = findRuleset(id, version);
  if (!r) throw new Error(`Ruleset ${id}${version !== undefined ? ` v${version}` : ''} is not installed`);
  return r;
}
