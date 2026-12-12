/**
 * Arcane obstacles: wards laid on a part (or node) by a spell or esper power.
 *
 * This file is kept the same in both tools (5e-lockpicking-sim and Genesis
 * Terminal / sfhs-public), so a ward saved in one reads in the other. Words
 * that differ per game ("Dispel Magic" or "Unravel Effect", "level" or
 * "rank") come from the ruleset's optional `arcana` block.
 *
 * Three kinds of ward:
 * - seal: makes the part harder (Arcane Lock +10), sets its DC to the caster's
 *   (System Lock), or bars it outright (barrier) until suppressed or ended.
 * - glyph: a hidden trap that goes off when the part opens (Glyph of Warding,
 *   Programmed Trigger). Found with Investigation, or seen with Detect Magic.
 * - veil: an illusion hiding the part. Not found as its parent opens; an
 *   Investigation check on the parent or Detect Magic shows it.
 */
import type { Encounter, NetNode, Session } from './types';

export type WardKind = 'seal' | 'glyph' | 'veil';
export const WARD_KINDS: { id: WardKind; label: string; help: string }[] = [
  { id: 'seal', label: 'Seal', help: 'Locks the part with magic: adds to its DC, sets the DC to the caster\'s, or bars it until the seal is dealt with.' },
  { id: 'glyph', label: 'Glyph', help: 'A hidden trap that goes off when the part opens. Find it, then unravel or dispel it.' },
  { id: 'veil', label: 'Veil', help: 'An illusion hides the part. Investigation on the part before it, or detection magic, shows it.' },
];

/** What a glyph does when it goes off. */
export type WardEffect = 'damage' | 'alarm' | 'none';

export interface Ward {
  kind: WardKind;
  /** Preset id from the ruleset (arcane-lock, glyph-of-warding, system-lock, ...) or 'custom'. */
  power: string;
  /** Name players learn once it is identified ("Arcane Lock"). */
  name: string;
  /** Spell level or power rank, 1-9. Sets the identify and dispel DCs. */
  level: number;
  /** The caster's spell (or esper power) save DC: finding a glyph, seeing through a veil, unravelling by hand. */
  dc: number;
  /** seal: added to the part's DC while the seal holds (Arcane Lock +10). */
  bonus?: number;
  /** seal: the part's DC becomes the caster's DC while the seal holds (System Lock). */
  replaceDc?: boolean;
  /** seal: no check can open the part while the seal holds. */
  barrier?: boolean;
  /** Command word or password that quiets the ward for a minute. GM only. */
  password?: string | null;
  /** glyph: what happens when it goes off. */
  effect?: WardEffect;
  /** glyph: damage dice, such as "5d8". */
  damage?: string;
  /** glyph: damage type, such as "thunder". */
  damageType?: string;
  /** glyph: the saving throw for half, such as "Dexterity". */
  save?: string;
  /** School of magic or esper domain. Detection magic shows it. */
  school?: string;
  /** Shown to players once identified. */
  note?: string;
  /**
   * Another check that unravels it by hand, for techno-arcana that is part
   * machine ("Intelligence with tinker's tools", "Intelligence (Computers)").
   * Players may use it or the game's usual unravel check.
   */
  altCheck?: string;
}

/** Ward state in a running session (NodeState.ward). */
export interface WardState {
  /** Detection magic shows an aura (and its school) here. */
  sensed?: boolean;
  /** Players know exactly where the ward is (a glyph located, a veil seen through). */
  found?: boolean;
  /** Players know what it is: name, kind and level. */
  identified?: boolean;
  /** Suppressed until this round (exclusive). Knock, a password or a hand unravel. */
  suppressedUntil?: number;
  /** Gone for good: dispelled, unravelled, or a glyph that has gone off. */
  ended?: boolean;
  /** A glyph that has gone off. */
  fired?: boolean;
}

export type WardPurpose = 'find' | 'identify' | 'unravel';

export interface WardPreset extends Omit<Ward, 'dc' | 'password' | 'note'> {
  help: string;
}

/**
 * How a game system talks about and handles magic on locks or networks.
 * Optional on a ruleset; DEFAULT_ARCANA (5e) fills any gap.
 */
export interface ArcanaRules {
  /** "magic" or "esper power". */
  magic: string;
  /** "level" or "rank". */
  level: string;
  /** What players call each kind: a glyph in 5e, a trigger in Genesis Terminal. */
  kindNames: Record<WardKind, string>;
  /** Detection: Detect Magic, Esper Sense. */
  detect: string;
  /** Ends magic: Dispel Magic, Unravel Effect. */
  dispel: string;
  /** Ability check for a dispel above the slot: "spellcasting ability", "channeling ability". */
  dispelAbility: string;
  /** Opening magic that only suppresses a seal: Knock, Lock Breaker. */
  open: string;
  /** Check to find a glyph or see through a veil. */
  findCheck: string;
  /** Check to identify a ward. */
  identifyCheck: string;
  /** Check to unravel a ward by hand. */
  unravelCheck: string;
  /** Identify DC = this + the ward's level. */
  identifyBase: number;
  /** Rounds a seal stays quiet after the open spell (10 minutes = 100), its password (1 minute) or a hand unravel. */
  suppress: { open: number; word: number; unravel: number };
  /** Ready-made wards for the editor. */
  presets: WardPreset[];
}

export const DEFAULT_ARCANA: ArcanaRules = {
  magic: 'magic',
  level: 'level',
  kindNames: { seal: 'seal', glyph: 'glyph', veil: 'illusion' },
  detect: 'Detect Magic',
  dispel: 'Dispel Magic',
  dispelAbility: 'spellcasting ability',
  open: 'Knock',
  findCheck: 'Intelligence (Investigation)',
  identifyCheck: 'Intelligence (Arcana)',
  unravelCheck: 'Intelligence (Arcana)',
  identifyBase: 10,
  suppress: { open: 100, word: 10, unravel: 10 },
  presets: [
    { power: 'arcane-lock', kind: 'seal', name: 'Arcane Lock', level: 2, bonus: 10, school: 'abjuration', help: 'DC +10 while it holds. Knock suppresses it for 10 minutes; Dispel Magic ends it; its password quiets it for a minute.' },
    { power: 'glyph-of-warding', kind: 'glyph', name: 'Glyph of Warding', level: 3, effect: 'damage', damage: '5d8', damageType: 'thunder', save: 'Dexterity', school: 'abjuration', help: 'Goes off when the part opens: 5d8, Dexterity save for half. Investigation against the caster\'s DC finds it.' },
    { power: 'alarm', kind: 'glyph', name: 'Alarm', level: 1, effect: 'alarm', school: 'abjuration', help: 'Opening the part rings every alarm and calls the patrol. No damage.' },
    { power: 'symbol', kind: 'glyph', name: 'Symbol (death)', level: 7, effect: 'damage', damage: '10d10', damageType: 'necrotic', save: 'Constitution', school: 'abjuration', help: 'A deadly rune: 10d10 necrotic, Constitution save for half. Dispel Magic needs a check (DC 17) below 7th level.' },
    { power: 'illusory-wall', kind: 'veil', name: 'Major Image', level: 3, school: 'illusion', help: 'An illusion hides the part. Investigation on the part before it, against the caster\'s DC, sees through it.' },
    { power: 'warding-seal', kind: 'seal', name: 'Warding seal', level: 5, barrier: true, school: 'abjuration', help: 'Homebrew: no pick turns while the seal holds. Dispel it, unravel it with Arcana, or speak the word.' },
    { power: 'attuned-lock', kind: 'seal', name: 'Attuned lock', level: 4, barrier: true, school: 'abjuration', help: 'Homebrew: opens only for its attuned bearer. Set the bearer\'s true name as the command word; a sending or a forged token can stand in. Dispel Magic at 4th level ends the attunement.' },
    { power: 'magic-mouth', kind: 'glyph', name: 'Magic Mouth', level: 2, effect: 'alarm', school: 'illusion', help: 'A mouth appears on the lock and shouts a warning as it opens: every alarm rings and the patrol sets out.' },
    { power: 'invisible-keyhole', kind: 'veil', name: 'Invisibility', level: 2, school: 'illusion', help: 'The part is invisible. Investigation on the part before it (feeling for it) finds it; Detect Magic shows it.' },
    // Techno-arcana: artificer and gnomish work that is half spell, half machine.
    { power: 'clockwork-ward', kind: 'seal', name: 'Arcane clockwork', level: 3, bonus: 5, school: 'transmutation', altCheck: "Intelligence with tinker's tools", help: "Techno-arcana: an enchanted escapement that resets the pins as you lift them. DC +5. Arcana or tinker's tools against the maker's DC jam it for a minute; Dispel Magic ends the enchantment." },
    { power: 'arcane-capacitor', kind: 'glyph', name: 'Arcane capacitor', level: 4, effect: 'damage', damage: '4d10', damageType: 'lightning', save: 'Dexterity', school: 'evocation', altCheck: "Intelligence with tinker's tools", help: "Techno-arcana: a charged coil that discharges into whoever opens the part (4d10 lightning, Dexterity save for half). Earth it with tinker's tools or unravel it with Arcana." },
    { power: 'runic-engine', kind: 'seal', name: 'Runic engine', level: 6, barrier: true, school: 'abjuration', altCheck: "Intelligence with tinker's tools", help: "Techno-arcana: a humming engine of runes and gears holds the bolt. No pick turns until it is stopped: Dispel Magic at 6th level, Arcana or tinker's tools against its DC, or the operator's command word." },
  ],
};

export function arcanaOf(rs: { arcana?: Partial<ArcanaRules> }): ArcanaRules {
  return {
    ...DEFAULT_ARCANA,
    ...(rs.arcana ?? {}),
    kindNames: { ...DEFAULT_ARCANA.kindNames, ...(rs.arcana?.kindNames ?? {}) },
    suppress: { ...DEFAULT_ARCANA.suppress, ...(rs.arcana?.suppress ?? {}) },
  };
}

// ---------------------------------------------------------------- state helpers

export function wardState(session: Session | undefined, nodeId: string): WardState {
  return session?.nodes[nodeId]?.ward ?? {};
}

export function wardSuppressed(session: Session | undefined, nodeId: string): boolean {
  const ws = wardState(session, nodeId);
  return !!session && ws.suppressedUntil != null && session.round < ws.suppressedUntil;
}

/** The ward is there and working: not ended, not suppressed. */
export function wardActive(node: NetNode, session: Session | undefined): boolean {
  if (!node.ward) return false;
  const ws = wardState(session, node.id);
  return !ws.ended && !wardSuppressed(session, node.id);
}

/** Players know a ward is on this part (an aura seen, or the ward found). */
export function wardKnown(session: Session, nodeId: string): boolean {
  const ws = wardState(session, nodeId);
  return !!(ws.sensed || ws.found || ws.identified || ws.fired);
}

/** A seal's effect on the part's DC. Rulesets call this from nodeDc. */
export function wardDc(node: NetNode, session: Session | undefined, dc: number): number {
  const w = node.ward;
  if (!w || w.kind !== 'seal' || !wardActive(node, session)) return dc;
  return (w.replaceDc ? Math.max(dc, w.dc) : dc) + (w.bonus ?? 0);
}

/** A barrier seal is holding: no check opens the part. */
export function wardBars(node: NetNode, session: Session | undefined): boolean {
  return node.ward?.kind === 'seal' && !!node.ward.barrier && wardActive(node, session);
}

/** A veil still hides this part (it is not found as its parent opens). */
export function veiled(node: NetNode, session: Session | undefined): boolean {
  return node.ward?.kind === 'veil' && wardActive(node, session) && !wardState(session, node.id).found;
}

export function identifyDc(rs: { arcana?: Partial<ArcanaRules> }, ward: Ward): number {
  return arcanaOf(rs).identifyBase + ward.level;
}

/** Dispel against a ward: a slot at or above its level ends it; otherwise a check against 10 + level. */
export function dispelDc(ward: Ward): number {
  return 10 + ward.level;
}

/** True if the spoken word matches (case and outer spaces ignored). */
export function wordMatches(ward: Ward, text: string): boolean {
  return !!ward.password && ward.password.trim().toLowerCase() === text.trim().toLowerCase();
}

/** Parses "5d8" or "2d6+3". Null if it doesn't parse. */
export function parseDice(text: string | undefined): { count: number; die: number; plus: number } | null {
  const m = /^\s*(\d{1,2})\s*d\s*(\d{1,3})\s*(?:([+-])\s*(\d{1,3}))?\s*$/i.exec(text ?? '');
  if (!m) return null;
  const count = Number(m[1]);
  const die = Number(m[2]);
  if (count < 1 || die < 2) return null;
  return { count, die, plus: m[3] ? (m[3] === '-' ? -1 : 1) * Number(m[4]) : 0 };
}

// ---------------------------------------------------------------- views

/** A ward as a viewer may see it. Players get nothing until they know it is there. */
export interface WardView {
  kind?: WardKind;
  name?: string;
  level?: number;
  school?: string;
  note?: string;
  sensed: boolean;
  found: boolean;
  identified: boolean;
  /** Working right now. */
  active: boolean;
  suppressed: boolean;
  /** Rounds of suppression left. */
  suppressedFor?: number;
  ended: boolean;
  fired: boolean;
  /** Identified and it answers to a word (players never see the word). */
  hasWord?: boolean;
  /** Identified techno-arcana: the other check that unravels it. */
  altCheck?: string;
  /** GM only: the whole ward, password included. */
  gm?: Ward;
}

export function wardView(node: NetNode, session: Session, gm: boolean): WardView | undefined {
  const w = node.ward;
  if (!w) return undefined;
  const ws = wardState(session, node.id);
  if (!gm && !wardKnown(session, node.id)) return undefined;
  const suppressed = wardSuppressed(session, node.id);
  const known = gm || !!ws.identified;
  const v: WardView = {
    sensed: !!ws.sensed,
    found: !!ws.found,
    identified: !!ws.identified,
    active: wardActive(node, session),
    suppressed,
    ended: !!ws.ended,
    fired: !!ws.fired,
  };
  if (suppressed) v.suppressedFor = ws.suppressedUntil! - session.round;
  if (gm || ws.sensed || ws.identified) v.school = w.school;
  if (known || ws.fired) {
    v.kind = w.kind;
    v.name = w.name;
    v.level = w.level;
    if (w.note) v.note = w.note;
    if (w.password) v.hasWord = true;
    if (w.altCheck) v.altCheck = w.altCheck;
  } else if (ws.found) {
    // A located glyph or a seen-through veil: players know what sort of thing it is, not which spell.
    v.kind = w.kind;
  }
  if (gm) v.gm = { ...w };
  return v;
}

// ---------------------------------------------------------------- import

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const numOr = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const strOr = (v: unknown) => (typeof v === 'string' && v.trim() ? v.slice(0, 200) : undefined);

/** Reads a ward from a saved file. Anything unusable is dropped rather than failing the import. */
export function readWard(raw: unknown): Ward | undefined {
  if (!isObj(raw)) return undefined;
  const kind = raw.kind;
  if (kind !== 'seal' && kind !== 'glyph' && kind !== 'veil') return undefined;
  const w: Ward = {
    kind,
    power: strOr(raw.power) ?? 'custom',
    name: strOr(raw.name) ?? WARD_KINDS.find((k) => k.id === kind)!.label,
    level: Math.max(0, Math.min(9, Math.trunc(numOr(raw.level, 1)))),
    dc: Math.max(1, Math.min(40, Math.trunc(numOr(raw.dc, 13)))),
  };
  if (typeof raw.bonus === 'number' && Number.isFinite(raw.bonus)) w.bonus = Math.trunc(raw.bonus);
  if (raw.replaceDc === true) w.replaceDc = true;
  if (raw.barrier === true) w.barrier = true;
  if (typeof raw.password === 'string' && raw.password.trim()) w.password = raw.password.slice(0, 100);
  if (raw.effect === 'damage' || raw.effect === 'alarm' || raw.effect === 'none') w.effect = raw.effect;
  for (const k of ['damage', 'damageType', 'save', 'school', 'note', 'altCheck'] as const) {
    const v = strOr(raw[k]);
    if (v) w[k] = v;
  }
  return w;
}

/** A new ward from a preset, with the caster's DC. */
export function wardFromPreset(p: WardPreset, dc = 13): Ward {
  const { help: _help, ...rest } = p;
  return { ...rest, dc };
}

/** Nodes in an encounter that carry a ward. */
export function wardedNodes(enc: Encounter): NetNode[] {
  return enc.nodes.filter((n) => !!n.ward);
}
