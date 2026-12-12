import type { View } from '../engine';
import { TUTORIAL_PARTS as P } from './templates';

/**
 * The tutorial's steps, matched by name to the parts of the "Tutorial: The
 * Practice Door" template. Each step is done when the view shows it was done,
 * so the coach keeps up however the GM gets there (or if they skip ahead).
 */
export interface TutorialStep {
  title: string;
  body: string;
  done(v: View, selected: string | null): boolean;
}

const byName = (v: View, name: string) => v.nodes.find((n) => n.name === name);
const open = (v: View, name: string) => !!byName(v, name)?.unlocked;
const logged = (v: View, ...events: string[]) => v.log.some((l) => events.includes(l.event));

export const TUTORIAL_STEPS: TutorialStep[] = [
  {
    title: 'Meet your lockpicker',
    body: 'This is the GM screen. Open the "Lockpickers" panel on the right and set Picker 1\'s Dex (try +3) and thieves\' tools (Proficient, or Expertise for a rogue). Pick checks then fill in the bonus for you.',
    done: (v) => v.hackers.some((h) => typeof h.dexMod === 'number'),
  },
  {
    title: 'Draw off the patrol',
    body: `A watchman is already walking his round: see PATROL at the top, counting down. Before anyone starts on the lock, open "Distract the patrol" and roll. Success buys extra rounds; each try makes him more suspicious. Press "Next round" to move time on yourself.`,
    done: (v) => logged(v, 'patrol-distracted', 'patrol-not-fooled', 'patrol-ignores') || open(v, P.latch),
  },
  {
    title: 'Pick a pin',
    body: `Click "${P.latch}" on the lock face (or the Map tab). Bright parts can be worked now. Press "Roll 1d20": meet or beat the DC and it sets. A miss counts toward the failure limit at the top and makes noise.`,
    done: (v) => open(v, P.latch),
  },
  {
    title: 'Read what you find',
    body: `Opening the latch showed what was behind it. Select "${P.note}" and read it: it has the numbers for the dial.`,
    done: (v, sel) => sel === byName(v, P.note)?.id || open(v, P.dial),
  },
  {
    title: 'Work a puzzle',
    body: `Select "${P.dial}". Turn the dial to each number from the note in turn, then try it. Some puzzles need a check too, some open with either, and some only give hints for a good roll.`,
    done: (v) => open(v, P.dial),
  },
  {
    title: 'Search for traps',
    body: `"${P.pin}" looks innocent. Select it, and under "Other ways" open "Search for traps" and roll (Investigation). Found traps can be disarmed; a high passive Perception spots them for free.`,
    done: (v) => logged(v, 'traps-found', 'traps-none', 'passive-spot') || !!byName(v, P.needle)?.gm?.discovered || open(v, P.pin),
  },
  {
    title: 'Deal with a ward',
    body: `The note says "${P.bolt}" carries an Alarm spell that rings when it opens. Press "Detect Magic" in the toolbar to sense it, select the bolt, and under "Arcane" either speak the word from the note, cast Dispel Magic, or study and unravel it by hand.`,
    done: (v) => {
      const w = byName(v, P.bolt)?.ward;
      return !!w && (w.ended || w.suppressed || w.fired);
    },
  },
  {
    title: 'Draw the bolt',
    body: `Pick "${P.pin}", then select "${P.bolt}" and pick it. The bolt needs the dial and the pin first. The goal on the right ticks off, and everyone sees the victory card and what they won.`,
    done: (v) => !!v.complete,
  },
  {
    title: 'Run it for players',
    body: 'Press "Player window" in the toolbar: it shows players only what they have found, so put it on a second screen. To play on separate devices, sign in and press "Play online".',
    done: () => false,
  },
];

/** The step to show: the first one not yet done, or further on if the GM skipped. */
export function tutorialIndex(v: View, selected: string | null, skipped = 0): number {
  // Skipped steps stay skipped: look for the first unfinished step from there on.
  const auto = TUTORIAL_STEPS.findIndex((s, i) => i >= skipped && !s.done(v, selected));
  return auto === -1 ? TUTORIAL_STEPS.length - 1 : auto;
}
