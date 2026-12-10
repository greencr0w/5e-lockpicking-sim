import type { Encounter, Ruleset, Session } from '../../engine';
import { useLocalController } from '../controller';
import type { Prefs } from '../storage';
import { Console } from './Console';

/**
 * Table mode player window (a second screen on the same device). Everything it
 * draws comes from the player View, the same filtered copy online players get.
 */
export function Play({ encounter, ruleset, session, prefs }: { encounter: Encounter; ruleset: Ruleset; session: Session | null; prefs: Prefs }) {
  const ctl = useLocalController(encounter, ruleset, session, false);
  return <Console ctl={ctl} ruleset={ruleset} prefs={prefs} />;
}
