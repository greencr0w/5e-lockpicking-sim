import { addNode, createEncounter } from '../engine';
import type { ControlEffect, Encounter, NetNode, Objective, Ruleset } from '../engine';

/**
 * Ready-made sample locks for the library, each built to show off a group of
 * features, plus the tutorial lock. Same shape as Genesis Terminal's templates
 * (sfhs-public src/app/templates.ts) so the two stay easy to compare.
 *
 * Parts are written by key: `guardKeys` and `requiresKeys` name other parts in
 * the same template, and objectives name their part by key too.
 */

type Partial2 = Partial<NetNode> & {
  guardKeys?: string[];
  requiresKeys?: string[];
  /** More ways in (extra parents); they must come earlier in the list. */
  routeKeys?: string[];
  /** Extra ways in that are secret until found. */
  secretRouteKeys?: string[];
  /** Parents this part opens freely from (one-way latch). */
  latchFromKeys?: string[];
  /** Mechanism effects: [kind, part key]. May name parts later in the list. */
  effectKeys?: [ControlEffect['kind'], string][];
};
type Spec = [key: string, type: NetNode['type'], parent: string, x: number, y: number, partial?: Partial2];

export interface Template {
  id: string;
  name: string;
  /** One line for the library card: what this sample shows off. */
  description: string;
  /** Feature tags shown on the card. */
  shows: string[];
  /** Shown first, and starts the step-by-step coach on the run screen. */
  tutorial?: boolean;
  /** The lock face (entry part): its name and where it sits on the map. */
  face: { name: string; x: number; content?: string };
  specs: Spec[];
  settings?: Encounter['settings'];
  failureThreshold?: number;
  showDcsToPlayers?: boolean;
  /** Objectives: [kind, part key, label, rewards, hidden]. */
  objectives?: [kind: Objective['kind'], key: string | undefined, label: string, rewards?: Objective['rewards'], hidden?: boolean][];
  objectiveMode?: Encounter['objectiveMode'];
  loot?: string;
  /** Keys: [name, part keys it fits, part key it is found in, held from the start, GM note]. */
  keys?: [name: string, fits: string[], foundIn?: string, held?: boolean, note?: string][];
  /** On alarm, someone locks the last part opened again. */
  resecure?: boolean;
}

/** Builds a fresh lock (new ids every time) from a template. */
export function buildTemplate(ruleset: Ruleset, t: Template): Encounter {
  let enc = createEncounter(ruleset, t.name);
  enc = { ...enc, nodes: enc.nodes.map((n) => ({ ...n, name: t.face.name, position: { x: t.face.x, y: 0 }, ...(t.face.content ? { content: t.face.content } : {}) })) };
  const ids: Record<string, string> = { entry: enc.nodes[0]!.id };
  for (const [key, type, parent, x, y, partial = {}] of t.specs) {
    const { guardKeys, requiresKeys, routeKeys, secretRouteKeys, latchFromKeys, effectKeys: _effects, ...rest } = partial;
    const parentId = ids[parent];
    if (!parentId) throw new Error(`Template ${t.id}: part "${key}" comes before its parent "${parent}"`);
    const extra = [...(routeKeys ?? []), ...(secretRouteKeys ?? [])].map((k) => ids[k] ?? missing(t, k));
    const r = addNode(enc, type, {
      ...rest,
      parentId,
      ...(extra.length ? { extraParentIds: extra } : {}),
      ...(secretRouteKeys?.length ? { hiddenRoutes: secretRouteKeys.map((k) => ids[k]!) } : {}),
      ...(latchFromKeys?.length ? { freeFrom: latchFromKeys.map((k) => ids[k] ?? missing(t, k)) } : {}),
      position: { x, y },
      guards: (guardKeys ?? []).map((k) => ids[k] ?? missing(t, k)),
      ...(requiresKeys ? { requires: requiresKeys.map((k) => ids[k] ?? missing(t, k)) } : {}),
    });
    enc = r.encounter;
    ids[key] = r.node.id;
  }
  // Mechanism effects can name parts further down the list, so they go in once every part exists.
  for (const [key, , , , , partial = {}] of t.specs) {
    if (!partial.effectKeys?.length) continue;
    const effects = partial.effectKeys.map(([kind, k]) => ({ kind, nodeId: ids[k] ?? missing(t, k) }));
    enc = { ...enc, nodes: enc.nodes.map((n) => (n.id === ids[key] ? { ...n, effects } : n)) };
  }
  const objectives: Objective[] = (t.objectives ?? []).map(([kind, key, label, rewards, hidden], i) => ({
    id: `goal-${i + 1}`,
    kind,
    ...(key ? { nodeId: ids[key] ?? missing(t, key) } : {}),
    label,
    ...(rewards?.length ? { rewards } : {}),
    ...(hidden ? { hidden: true } : {}),
  }));
  return {
    ...enc,
    settings: { ...(t.settings ?? {}) },
    failureThreshold: t.failureThreshold ?? enc.failureThreshold,
    showDcsToPlayers: t.showDcsToPlayers ?? false,
    ...(t.tutorial ? { tutorial: true } : {}),
    ...(objectives.length ? { objectives } : {}),
    ...(t.objectiveMode ? { objectiveMode: t.objectiveMode } : {}),
    ...(t.loot ? { loot: t.loot } : {}),
    ...(t.resecure ? { resecure: true } : {}),
    ...(t.keys?.length
      ? {
          keys: t.keys.map(([name, fits, foundIn, held, note], i) => ({
            id: `key-${i + 1}`,
            name,
            fits: fits.map((k) => ids[k] ?? missing(t, k)),
            ...(foundIn ? { foundIn: ids[foundIn] ?? missing(t, foundIn) } : {}),
            ...(held ? { held: true } : {}),
            ...(note ? { note } : {}),
          })),
        }
      : {}),
  };
}

function missing(t: Template, key: string): never {
  throw new Error(`Template ${t.id}: no part "${key}"`);
}

export const TUTORIAL_NAME = 'Tutorial: The Practice Door';

/**
 * The tutorial lock. The coach (components/Tutorial.tsx) finds its parts by
 * name, so keep the names in step with TUTORIAL_PARTS.
 */
export const TUTORIAL_PARTS = {
  patrol: 'Sleepy Watchman',
  latch: 'Practice Latch',
  note: "Tinker's Note",
  dial: 'Practice Dial',
  pin: 'Strongbox Pin',
  needle: 'Hidden Needle',
  bolt: 'Practice Bolt',
} as const;

const P = TUTORIAL_PARTS;

export const TEMPLATES: Template[] = [
  {
    id: 'tutorial',
    name: TUTORIAL_NAME,
    tutorial: true,
    description: 'A small, forgiving lock with step-by-step help on the run screen: your picker, a patrol, a pin, a note, a dial, a hidden trap, a magical ward and the bolt. Start here.',
    shows: ['Dex and proficiency', 'Patrol', 'Puzzle', 'Search for traps', 'Ward', 'Victory goal'],
    face: { name: 'Practice Door', x: 480, content: 'A stout training door in the back room of the Lockwrights\' Hall. Nothing behind it can hurt you much.' },
    showDcsToPlayers: true,
    settings: { traceRounds: 20, distractRounds: 3, partyLevel: 1, noiseLimit: 12 },
    specs: [
      ['patrol', 'trace', 'entry', 0, 160, { name: P.patrol, tier: 1, variant: 'lockout', content: 'Old Tam walks the corridor now and then. He is easily talked into a cup of tea.' }],
      ['latch', 'directory', 'entry', 240, 160, { name: P.latch, tier: 0, content: 'A simple latch. A knife blade would lift it.' }],
      ['note', 'data', 'latch', 240, 320, { name: P.note, locked: false, content: 'Dial: 12, then 30, then 7.\n(Turn the dial to each number in turn, then try it.)\nThe bolt has an Alarm on it. It answers to "Tam".' }],
      [
        'dial',
        'firewall',
        'entry',
        480,
        160,
        {
          name: P.dial,
          tier: 1,
          puzzle: { kind: 'dial', mode: 'hints', clue: 'A brass practice dial. The numbers are scratched on a note somewhere nearby.', sequence: [12, 30, 7] },
        },
      ],
      ['pin', 'directory', 'entry', 720, 160, { name: P.pin, tier: 1, content: 'The last pin before the bolt. Something glints in the keyhole.' }],
      ['needle', 'feedback', 'entry', 880, 320, { name: P.needle, tier: 1, guardKeys: ['pin'], trigger: 'fail5', content: 'A blunted practice needle on a spring. It stings, nothing worse.' }],
      [
        'bolt',
        'root',
        'entry',
        480,
        320,
        {
          name: P.bolt,
          tier: 1,
          requiresKeys: ['dial', 'pin'],
          content: 'The bolt slides back. The door swings open.',
          ward: { kind: 'glyph', power: 'alarm', name: 'Alarm', level: 1, dc: 10, effect: 'alarm', school: 'abjuration', password: 'Tam', note: 'A practice Alarm. If it goes off, Old Tam comes running.' },
        },
      ],
    ],
    objectives: [
      [
        'root',
        undefined,
        'Draw the practice bolt',
        [
          { kind: 'loot', title: 'Your first prize', text: 'A purse of 10 gp and a set of practice picks with your name scratched on the case.' },
          { kind: 'lore', title: 'The Lockwrights\' Hall', text: 'Old Tam says the Hall keeps a harder door upstairs, for those who pass this one.' },
        ],
      ],
    ],
    loot: 'A small strongbox with a congratulations card from the Lockwrights\' Hall.',
  },
  {
    id: 'watchhouse',
    name: 'Sample: The Watchhouse Postern',
    description:
      'A frozen side door on a winter night. The watch sergeant walks his round from the start: thaw the lock, draw him off with a distraction, and keep the noise down before the bell rings.',
    shows: ['Patrol', 'Distraction', 'Noise', 'Frozen lock', 'Alarm'],
    face: { name: 'Postern Door', x: 560, content: 'A low iron-banded door in the watchhouse wall, rimed with frost.' },
    settings: { condition: 'frozen', traceRounds: 8, distractRounds: 2, distractAfter: 1, noiseLimit: 6, partyLevel: 3 },
    specs: [
      ['patrol', 'trace', 'entry', 120, 160, { name: "Sergeant's Round", tier: 2, variant: 'located', content: 'Sergeant Holloway, lantern in hand, walks the wall every few minutes.' }],
      ['roster', 'data', 'entry', 120, 320, { name: 'Duty Roster', locked: false, visibleAtStart: true, content: 'Nailed by the door: "Holloway: the wall, every 8th bell-quarter. Do NOT stop at the tavern window."\n(A good place to stage a distraction.)' }],
      ['hinge', 'directory', 'entry', 400, 160, { name: 'Upper Tumbler', tier: 1 }],
      ['pin2', 'directory', 'hinge', 400, 320, { name: 'Middle Tumbler', tier: 2 }],
      ['pin3', 'directory', 'entry', 720, 160, { name: 'Lower Tumbler', tier: 2 }],
      ['bell', 'alarm', 'entry', 880, 320, { name: 'Hanging Bell', tier: 1, variant: 'siren', guardKeys: ['hinge', 'pin2', 'pin3'], trigger: 'fail5', content: 'A bell on a cord, tied to the inner bar.' }],
      ['window', 'control', 'pin3', 720, 320, { name: 'Guardroom Shutter', tier: 1, variant: 'camera', content: 'You ease the guardroom shutter closed. Nobody inside will see the door open.' }],
      ['bolt', 'root', 'entry', 560, 480, { name: 'Postern Bar', tier: 2, requiresKeys: ['pin2', 'pin3'], content: 'The bar lifts. The yard beyond is dark and empty.' }],
    ],
    objectives: [
      ['root', undefined, 'Get through the postern', [{ kind: 'intel', title: 'The yard', text: 'The armoury door across the yard is propped open with a bucket.' }]],
      ['control', 'window', 'Close the guardroom shutter', [{ kind: 'note', text: 'With the shutter closed, nobody inside will remember a thing.' }], true],
    ],
    loot: 'The watchhouse yard, and beyond it the armoury.',
  },
  {
    id: 'clockmaker',
    name: "Sample: The Clockmaker's Cabinet",
    description:
      'A gnomish cabinet of three mechanical puzzles: a combination dial, a warded keyway and a stack of lever tumblers. Listen, look and feel your way in; watch for the hidden spring.',
    shows: ['Combination dial', 'Warded keyway', 'Lever tumblers', 'Gnomish maker', 'Oiled'],
    face: { name: 'Cabinet Front', x: 480, content: 'A walnut cabinet, all brass fittings and tiny gears. It ticks.' },
    settings: { maker: 'gnomish', condition: 'oiled', partyLevel: 3 },
    showDcsToPlayers: true,
    specs: [
      [
        'dial',
        'firewall',
        'entry',
        160,
        160,
        {
          name: 'Brass Dial',
          tier: 2,
          puzzle: { kind: 'dial', mode: 'and', clue: 'A brass dial on the left door, 0 to 39. Pick the spindle and dial the right numbers; the apprentice\'s notebook may help.', sequence: [8, 33, 21] },
        },
      ],
      ['notebook', 'data', 'dial', 160, 320, { name: "Apprentice's Notebook", tier: 0, content: 'Master changed the dial again. Starts with 8. Middle one is his age (33). Last one I never caught.' }],
      [
        'keyway',
        'firewall',
        'entry',
        480,
        160,
        {
          name: 'Warded Keyway',
          tier: 2,
          puzzle: { kind: 'wards', mode: 'or', clue: 'A deep warded keyway in the centre door. A key blank and a file sit in the tray beneath, as if someone meant to cut a copy.', sequence: [2, 0, 3, 1, 2] },
        },
      ],
      ['tray', 'data', 'keyway', 480, 320, { name: 'Spare Parts Tray', tier: 1, content: 'Springs, gear wheels and a tiny brass owl with ruby eyes (25 gp).' }],
      [
        'levers',
        'directory',
        'entry',
        800,
        160,
        {
          name: 'Lever Tumblers',
          tier: 3,
          puzzle: { kind: 'levers', mode: 'hints', clue: 'Five levers behind the right-hand keyhole, each with its own gate. A detector lever waits for any that rise too far.', sequence: [3, 1, 4, 2, 5] },
        },
      ],
      ['spring', 'shockgrid', 'levers', 960, 320, { name: 'Detector Spring', tier: 2, guardKeys: ['levers'], trigger: 'fail5', content: 'A spring-loaded spike in the lever housing.' }],
      ['bolt', 'root', 'entry', 480, 480, { name: 'Escapement Bolt', tier: 2, requiresKeys: ['dial', 'keyway', 'levers'], content: 'The three doors unlock together with a chime.' }],
      ['drawer', 'data', 'bolt', 480, 640, { name: 'Secret Drawer', tier: 2, content: "The clockmaker's masterwork: a pocket watch that runs backwards. Inside the lid, a map of the sewers under the guildhall." }],
    ],
    objectives: [
      [
        'open',
        'drawer',
        'Find the secret drawer',
        [
          { kind: 'loot', title: 'The backwards watch', text: 'Worth 300 gp to a collector, and more to the clockmaker.' },
          { kind: 'intel', title: 'Sewer map', text: 'A way under the guildhall that nobody guards.' },
        ],
      ],
    ],
  },
  {
    id: 'reliquary',
    name: 'Sample: The Reliquary of Saint Aldra',
    description:
      'A shrine box sealed by an Arcane Lock and five arcane puzzles: runes, rings, a riddle, a sigil and elemental keys. Wards guard it too: a Glyph of Warding, a Magic Mouth and an illusion over a secret. The box whispers to anyone who fails it.',
    shows: ['Arcane Lock', 'Rune sequence', 'Rotating rings', 'Command word', 'Sigil', 'Elemental keys', 'Glyph of Warding', 'Magic Mouth', 'Illusion', 'Curse'],
    face: { name: 'Reliquary Box', x: 560, content: 'A silver-gilt box on the altar, cold to the touch. Runes crawl across the lid.' },
    settings: { curse: 'soulbound', partyLevel: 5 },
    specs: [
      ['prayer', 'data', 'entry', 0, 160, { name: "Pilgrim's Prayer", locked: false, visibleAtStart: true, content: 'Carved on the kneeler:\n"Need, then Gift, then the Gate, then Fehu: so the saint asked, so the saint received."\n"Burn, drown and salt: three things the saint forgave, in that order."\nScratched by a later hand: "Greet her by name at the rings."' }],
      [
        'seal',
        'security',
        'entry',
        240,
        160,
        {
          name: 'Arcane Lock',
          tier: 2,
          magical: true,
          puzzle: { kind: 'runes', mode: 'and', clue: 'Four runes glow faintly around the keyhole. The kneeler\'s prayer names them.', sequence: [9, 4, 11, 0] },
        },
      ],
      ['confession', 'data', 'seal', 240, 320, { name: "Heretic's Confession", tier: 1, ward: { kind: 'veil', power: 'illusory-wall', name: 'Major Image', level: 3, dc: 15, school: 'illusion', note: 'An illusion of bare silver hides a folded paper.' }, content: 'Folded under the seal: "The bones in this box are not the saint\'s. I sold hers in Varren. Forgive me."' }],
      [
        'rings',
        'firewall',
        'entry',
        480,
        160,
        { name: 'Bronze Rings', tier: 2, ward: { kind: 'glyph', power: 'magic-mouth', name: 'Magic Mouth', level: 2, dc: 15, effect: 'alarm', school: 'illusion', password: 'Aldra', note: 'A mouth on the rim shouts for the priests unless greeted by name.' }, puzzle: { kind: 'rings', mode: 'or', clue: 'Three bronze rings turn around the lid. Line up Thorn, Hail and Ur under the notch.', sequence: [2, 6, 1] } },
      ],
      [
        'riddle',
        'directory',
        'entry',
        720,
        160,
        { name: 'Speaking Seal', tier: 2, magical: true, puzzle: { kind: 'riddle', mode: 'hints', clue: 'A mouth carved in the silver asks: "I answer every prayer in this shrine, yet I have no voice of my own. What am I?"', answer: 'echo' } },
      ],
      [
        'sigil',
        'directory',
        'riddle',
        720,
        320,
        { name: 'Sigil Plate', tier: 3, ward: { kind: 'glyph', power: 'glyph-of-warding', name: 'Glyph of Warding', level: 3, dc: 15, effect: 'damage', damage: '5d8', damageType: 'radiant', save: 'Dexterity', school: 'abjuration' }, puzzle: { kind: 'sigil', mode: 'and', clue: "The saint's sign, worn half away: a stroke down the left side, then across the bottom and up the middle.", sequence: [0, 3, 6, 7, 4] } },
      ],
      [
        'sockets',
        'firewall',
        'entry',
        960,
        160,
        { name: 'Elemental Sockets', tier: 2, puzzle: { kind: 'elements', mode: 'or', clue: 'Three empty sockets under the saint\'s feet. The kneeler\'s prayer lists what she forgave.', sockets: ['fire', 'water', 'salt'] } },
      ],
      ['bolt', 'root', 'entry', 560, 480, { name: 'Reliquary Lid', tier: 3, requiresKeys: ['seal', 'rings', 'sigil', 'sockets'], content: 'The lid rises on silent hinges.' }],
      ['bones', 'data', 'bolt', 560, 640, { name: "Saint's Relic", tier: 1, content: 'A finger bone in a velvet bed, wrapped in gold wire.' }],
    ],
    objectives: [
      ['open', 'bones', "Take the saint's relic", [{ kind: 'loot', title: 'The relic', text: 'The church will pay 500 gp for its return. A collector in Varren will pay twice that.' }]],
      ['open', 'confession', 'Learn the truth about the relic', [{ kind: 'lore', title: 'A false saint', text: 'The relic is a fake. The real bones were sold in Varren, and the shrine has known for years.' }], true],
    ],
  },
  {
    id: 'smuggler',
    name: "Sample: The Smuggler's Strongbox",
    description:
      'Every kind of trap on one box: a poison needle, a blade, an acid vial over the papers, a jamming plate, a false set and a silent alarm. Search before you pick, and give the party a good passive Perception.',
    shows: ['Search for traps', 'Passive Perception', 'Poison needle', 'Acid vial', 'False set', 'Jamming plate'],
    face: { name: 'Iron Strongbox', x: 560, content: 'A squat iron box chained to the hold floor. Scratches round the keyhole: someone has tried before.' },
    settings: { partyLevel: 3 },
    failureThreshold: 3,
    specs: [
      ['pin1', 'directory', 'entry', 240, 160, { name: 'First Pin', tier: 1 }],
      ['needle', 'feedback', 'entry', 80, 320, { name: 'Poison Needle', tier: 1, guardKeys: ['pin1'], trigger: 'fail5', content: 'A needle in the keyhole, dark with purple worm venom (watered down).' }],
      ['pin2', 'directory', 'pin1', 400, 320, { name: 'Second Pin', tier: 2 }],
      ['falseset', 'fake-shell', 'pin1', 560, 320, { name: 'False Set', tier: 2, guardKeys: ['pin2'], content: 'The pin drops as if set, but springs back the moment you move on.' }],
      ['blade', 'shockgrid', 'pin2', 240, 480, { name: 'Scything Blade', tier: 2, guardKeys: ['pin2'], trigger: 'fail', content: 'A blade in the lid hinge that sweeps across the keyhole.' }],
      ['bell', 'alarm', 'entry', 880, 160, { name: 'Tripwire to the Cabin', tier: 1, variant: 'silent', content: 'A thin cord from the lid to a bell in the captain\'s cabin.' }],
      ['jam', 'lockout', 'entry', 880, 320, { name: 'Jamming Plate', tier: 2 }],
      ['bolt', 'root', 'pin2', 560, 480, { name: 'Box Bolt', tier: 2, content: 'The lid groans open.' }],
      ['manifest', 'data', 'bolt', 400, 640, { name: "Smuggler's Manifest", tier: 1, content: 'Cargo: 12 crates "salt fish" (black powder) for the Duke\'s cousin. Payment on delivery at Gull Rock, new moon.' }],
      ['coin', 'data', 'bolt', 720, 640, { name: 'Coin Bags', tier: 0, content: '220 gp in mixed coin, and a pearl the size of a thumbnail (100 gp).' }],
      ['acid', 'wipe', 'bolt', 560, 800, { name: 'Acid Vial', tier: 2, guardKeys: ['manifest', 'coin'], content: 'A glass vial hung over the papers. A failure too many and it cracks.' }],
    ],
    objectives: [
      ['open', 'manifest', 'Get the manifest intact', [{ kind: 'intel', title: 'Gull Rock', text: 'The powder lands at Gull Rock at the new moon. The Duke\'s cousin will be there in person.' }]],
      ['open', 'coin', 'Take the coin', [{ kind: 'loot', text: '220 gp and a fine pearl (100 gp).' }]],
    ],
  },
  {
    id: 'guild-exam',
    name: "Sample: The Guild Entrance Exam",
    description:
      'A practice board with one pin at every DC from 5 to 30. Set each candidate\'s Dex, proficiency, expertise and Reliable Talent, show the DCs, and see who earns which rank.',
    shows: ['Dex and proficiency', 'Expertise', 'Reliable Talent', 'Hidden goals'],
    face: { name: 'Exam Board', x: 480, content: 'A board of six locks, easiest at the bottom. The examiner taps the first. "Begin."' },
    settings: { rootByOverkill: false, roundsPerAttempt: 0, noiseLimit: 0, partyLevel: 1 },
    showDcsToPlayers: true,
    failureThreshold: 10,
    specs: [
      ['r0', 'directory', 'entry', 480, 160, { name: 'Crude Latch', tier: 0 }],
      ['r1', 'directory', 'r0', 480, 300, { name: 'Tavern Padlock', tier: 1 }],
      ['r2', 'directory', 'r1', 480, 440, { name: "Merchant's Strongbox", tier: 2 }],
      ['r3', 'directory', 'r2', 480, 580, { name: 'Manor Door', tier: 3 }],
      ['r4', 'directory', 'r3', 480, 720, { name: 'Dwarven Vault Lock', tier: 4 }],
      ['r5', 'root', 'r4', 480, 860, { name: "Guildmaster's Lock", tier: 5, content: 'Nobody has opened this in living memory.' }],
      ['card', 'data', 'entry', 760, 160, { name: "Examiner's Card", locked: false, visibleAtStart: true, content: 'Bonus = Dex modifier + proficiency (doubled with expertise). Reliable Talent: any d20 under 10 counts as 10.\nLevel 1 rogue, Dex +3, expertise: +7. Level 11 rogue, Dex +5, expertise: +13, and never rolls under 23.' }],
    ],
    objectives: [
      ['open', 'r1', 'Pass as Apprentice', [{ kind: 'note', title: 'Apprentice', text: 'You may carry guild picks in the city.' }]],
      ['open', 'r3', 'Pass as Journeyman', [{ kind: 'note', title: 'Journeyman', text: 'You may take contracts from the guild board.' }], true],
      ['open', 'r4', 'Pass as Master', [{ kind: 'note', title: 'Master', text: 'You may sit on the guild council and teach.' }], true],
      ['root', undefined, 'Open the Guildmaster\'s Lock', [{ kind: 'lore', title: 'The empty chair', text: 'Whoever opens it may claim the Guildmaster\'s seat. The last one to try still limps.' }], true],
    ],
    objectiveMode: 'all',
  },
  {
    id: 'stewards-office',
    name: "Sample: The Steward's Office",
    description:
      'A quiet burglary with no trace left behind: two patrols on their own clocks, a key hidden in a false bottom, a wax impression of the door, a needle that fires when the lid lifts, a strongbox you could smash (and ruin the deeds), and locking up on the way out.',
    shows: ['Keys', 'Wax impression', 'Hidden compartment', 'Smashing', 'Two patrols', 'Leave no trace', 'Mixed parts'],
    face: { name: 'Office Door', x: 480, content: "The steward's office, second floor of the counting house. The night watch passes every few minutes; the steward himself comes back at midnight." },
    settings: { noiseLimit: 8, takeTimeRounds: 10, partyLevel: 3, traceRounds: 12 },
    specs: [
      ['watch', 'trace', 'entry', 0, 160, { name: 'Night Watch', tier: 2, rounds: 12, variant: 'lockout', content: 'Two watchmen with a lantern. They try every door handle.' }],
      ['steward', 'trace', 'entry', 0, 320, { name: 'The Steward Returns', tier: 3, rounds: 20, variant: 'located', content: 'The steward climbs the stairs, keys jingling.' }],
      ['doorPins', 'directory', 'entry', 480, 160, { name: 'Door Pins', tier: 2, condition: 'rusted', content: "The door lock is old and crusted. A copy of the steward's key would be so much easier." }],
      ['doorBolt', 'root', 'doorPins', 480, 300, { name: 'Door Bolt', tier: 2, content: 'The bolt slides back. The office smells of ink and candle wax.' }],
      ['desk', 'directory', 'doorBolt', 300, 460, { name: 'Desk Drawer', tier: 1, condition: 'oiled', object: { ac: 15, hp: 3 } }],
      ['ledger', 'data', 'desk', 300, 600, { name: 'Ledger', locked: false, content: 'Ordinary accounts. Too ordinary. The drawer seems shallow for its size.' }],
      ['falseBottom', 'data', 'desk', 160, 600, { name: 'False Bottom', locked: false, hidden: true, searchDc: 15, content: 'The real accounts, and a heavy iron key tied with red thread.' }],
      ['box', 'directory', 'doorBolt', 660, 460, { name: 'Iron Strongbox', tier: 4, maker: 'dwarven', object: { ac: 19, hp: 10, threshold: 5, fragile: true }, content: 'Dwarven iron. Hard to force, harder to smash, and whatever is inside would not survive it.' }],
      ['deeds', 'data', 'box', 660, 600, { name: 'Coin and Deeds', locked: false, content: '40 gp in a purse, and the deeds to the warehouse on Tanner Street.' }],
      ['needle', 'feedback', 'doorBolt', 840, 460, { name: 'Lid Needle', tier: 2, trigger: 'open', guardKeys: ['box'], hidden: true, content: 'A needle in the lid hinge, wet with something dark.' }],
    ],
    keys: [
      ['Strongbox key', ['box'], 'falseBottom', false, 'Hidden in the false bottom of the desk drawer.'],
      ["Steward's office key", ['doorBolt'], undefined, false, 'The steward wears it on his belt. Lift it, or take a wax impression of the door and cut your own.'],
    ],
    objectives: [
      ['open', 'deeds', 'Take the deeds', [{ kind: 'loot', title: 'The deeds', text: 'The warehouse on Tanner Street is yours, if no one knows who took them.' }]],
      ['relocked', 'doorBolt', 'Lock the office behind you'],
      ['untouched', undefined, 'Leave no trace: spring no traps'],
    ],
  },
  {
    id: 'vestry',
    name: 'Sample: The Vestry Reliquary',
    description:
      'Two ways in (a hard front lock, or a long crawl that lifts the bolt from inside), a secret way to the cabinet, a bell pull that works other parts, seals where any two of three will do, a lid that takes two pairs of hands, a plate that jams only the cabinet, and a sexton who locks up again when he hears you.',
    shows: ['Two ways in', 'Secret way', 'One-way latch', 'Any 2 of 3', 'Two hands', 'Section jam', 'Mechanism', 'Re-securing'],
    face: { name: 'Vestry Door', x: 480, content: 'The vestry of the Chapel of Saint Orrin. The reliquary is said to hold a saint\'s finger bone, and a purse of tithes.' },
    settings: { noiseLimit: 8, traceRounds: 14, partyLevel: 3 },
    resecure: true,
    specs: [
      ['sexton', 'trace', 'entry', 0, 160, { name: 'The Sexton', tier: 2, variant: 'lockout', content: 'Old Brannoc does his rounds with a lamp and a ring of keys. He checks every door he passes.' }],
      ['front', 'directory', 'entry', 320, 160, { name: 'Front Lock', tier: 5, maker: 'dwarven', content: 'A dwarven lock with master pins. The quick way in, if you are good enough.' }],
      ['panel', 'directory', 'entry', 760, 160, { name: 'Loose Side Panel', tier: 1, content: 'A warped board in the outside wall. It gives with a little work.' }],
      ['crawl', 'directory', 'panel', 760, 300, { name: 'Crawlspace Hatch', tier: 1, content: 'A cramped crawl under the floor. It comes up just inside the vestry door.' }],
      ['bolt', 'root', 'front', 480, 300, { name: 'Vestry Bolt', tier: 3, routeKeys: ['crawl'], latchFromKeys: ['crawl'], content: 'From inside, the bolt is just a handle. It lifts with no trouble at all.' }],
      ['pull', 'control', 'bolt', 200, 460, { name: 'Bell Pull', locked: false, effectKeys: [['open', 'sealC'], ['reveal', 'niche']], content: 'A velvet rope. Pulling it gently turns a wheel behind the panelling, not the bell.' }],
      ['niche', 'data', 'bolt', 200, 600, { name: 'Wall Niche', locked: false, hidden: true, searchDc: 15, content: 'A prayer card tucked behind a candle: "Benedicite", underlined twice.' }],
      ['cabinet', 'directory', 'bolt', 560, 460, { name: 'Cabinet Doors', tier: 2, password: 'Benedicite', secretRouteKeys: ['crawl'], content: 'Carved oak doors. A loose plank in the crawlspace runs right under them.' }],
      ['sealA', 'directory', 'cabinet', 400, 600, { name: "Saint's Seal", tier: 2 }],
      ['sealB', 'directory', 'cabinet', 560, 600, { name: "Martyr's Seal", tier: 2 }],
      ['sealC', 'directory', 'cabinet', 720, 600, { name: "Abbot's Seal", tier: 3 }],
      ['plate', 'lockout', 'cabinet', 880, 600, { name: 'Jamming Plate', tier: 2, lockoutScope: 'section', guardKeys: ['sealA', 'sealB', 'sealC'], trigger: 'fail5', content: 'A brass plate that drops behind the seals if one is forced.' }],
      ['lid', 'directory', 'sealB', 560, 760, { name: 'Reliquary Lid', tier: 2, routeKeys: ['sealA', 'sealC'], requiresKeys: ['sealA', 'sealB', 'sealC'], requiresCount: 2, partner: true, content: 'A heavy lid. Any two seals free it, but it takes one person to hold it up and another to work the catch.' }],
      ['relic', 'data', 'lid', 560, 920, { name: 'Relic and Tithes', locked: false, content: 'A finger bone in a silver sleeve, and 60 gp in tithes.' }],
    ],
    objectives: [
      ['open', 'relic', 'Take the relic', [{ kind: 'loot', title: 'The relic', text: 'A finger bone in a silver sleeve, and 60 gp in tithes.' }]],
      ['quiet', undefined, 'Keep the sexton from raising the alarm'],
    ],
  },
];

/** A sample's name without the "Sample: " or "Tutorial: " prefix. */
export const shortName = (t: Template) => t.name.replace(/^(Sample|Tutorial): /, '');
