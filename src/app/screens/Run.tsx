import type { Encounter, Ruleset, Session } from '../../engine';
import type { Prefs } from '../storage';
import { Console } from './Console';

/** GM screen for running a session. */
export function Run(props: { encounter: Encounter; ruleset: Ruleset; session: Session | null; prefs: Prefs }) {
  return <Console {...props} gm />;
}
