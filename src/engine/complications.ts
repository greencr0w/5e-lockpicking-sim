/**
 * The complications deck: random twists the GM draws during an attempt (or that
 * come up every few rounds). The same layout as Genesis Terminal's deck, with
 * dungeon cards. Effects live in session.ts (drawComplication).
 */
export interface ComplicationCard {
  id: string;
  title: string;
  /** What everyone reads when it is drawn. */
  text: string;
}

export const COMPLICATIONS: ComplicationCard[] = [
  { id: 'guard-change', title: 'Guard change', text: 'Boots on the stair: the watch changes early. The patrol comes a round sooner (no patrol: +1 noise).' },
  { id: 'candle-gutters', title: 'Candle gutters', text: 'The light dies to a blue stub. The next pick has disadvantage.' },
  { id: 'wards-shift', title: 'Wards shift', text: 'Something inside the lock turns over. A locked part you know gets DC +2.' },
  { id: 'worn-tumbler', title: 'Worn tumbler', text: 'Years of keys have worn a pin smooth. A locked part you know gets DC −2.' },
  { id: 'quiet-moment', title: 'A quiet moment', text: 'The house goes still and you can hear every pin. The next pick gets +2.' },
  { id: 'cart-rumbles', title: 'Cart rumbles past', text: 'A cart rattles over the cobbles outside and covers your work. Noise −2.' },
  { id: 'dog-barks', title: 'Dog barks', text: 'A hound starts up in the yard. Noise +2.' },
  { id: 'trap-resets', title: 'Trap resets', text: 'A spring winds itself back. A trap you had disarmed is armed again.' },
  { id: 'smudged-notes', title: 'Smudged notes', text: 'Sweat smears your chalk marks. Every unsolved puzzle loses one hint.' },
  { id: 'steady-hands', title: 'Steady hands', text: 'Your breathing slows and your hands stop shaking. The next pick has advantage.' },
];
