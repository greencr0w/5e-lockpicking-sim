import type { Encounter, Ruleset, Session } from '../../engine';
import type { Prefs } from '../storage';
import { Console } from './Console';

/**
 * The player's screen. Everything it draws comes from the player View, the same
 * filtered copy the server will send to players in online play.
 */
export function Play(props: { encounter: Encounter; ruleset: Ruleset; session: Session | null; prefs: Prefs }) {
  return <Console {...props} gm={false} />;
}
