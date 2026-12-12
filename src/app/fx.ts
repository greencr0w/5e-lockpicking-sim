/**
 * Atmosphere: the candle guttering in a draught, dust sifting from the beams,
 * and short effects when something happens at the lock (a trap jolts the
 * screen, the bolt drawing back throws a warm glow, magic leaves a faint ring of
 * runes). Anything can ask for one with trigger(); the AtmosphereLayer in App
 * draws it if the person has atmosphere on and Reduce motion off. Every effect
 * is short (under about 1.5 seconds) and dim, with no bright flashes.
 */

import type { Cue } from './sound';

export type FxKind = 'gust' | 'dust' | 'jolt' | 'glow' | 'arcane' | 'acid';
export type FxStrength = 1 | 2 | 3;
export type AtmosphereLevel = 'off' | 'subtle' | 'intense';

export interface FxRequest {
  kind: FxKind;
  strength: FxStrength;
  /** A sound to play with it (ambient effects; event effects have their own cue). */
  cue?: Cue;
}

export const fxBus = new EventTarget();

export function trigger(kind: FxKind, strength: FxStrength = 1, cue?: Cue) {
  fxBus.dispatchEvent(new CustomEvent<FxRequest>('fx', { detail: { kind, strength, cue } }));
}

/** How long each effect shows, in ms. */
export function durationOf(kind: FxKind, strength: FxStrength): number {
  const table: Record<FxKind, number> = { gust: 1400, dust: 2600, jolt: 600, glow: 1300, arcane: 1500, acid: 1800 };
  return table[kind] + (strength - 1) * 200;
}

/** Seconds between ambient moments: [min, max]. */
export const AMBIENT_GAP: Record<Exclude<AtmosphereLevel, 'off'>, [number, number]> = {
  subtle: [30, 80],
  intense: [10, 28],
};

/**
 * Picks an ambient moment: a draught that makes the candle gutter, dust from
 * the beams as timber creaks, or just a sound (a drip, a far-off bell).
 */
export function ambientPick(level: Exclude<AtmosphereLevel, 'off'>, rnd = Math.random): { kind: FxKind | null; strength: FxStrength; cue: Cue } {
  const r = rnd();
  const strength: FxStrength = level === 'intense' && rnd() < 0.4 ? 2 : 1;
  if (r < 0.35) return { kind: 'gust', strength, cue: 'wind' };
  if (r < 0.6) return { kind: 'dust', strength, cue: 'creak' };
  if (r < 0.88) return { kind: null, strength, cue: 'drip' };
  return { kind: null, strength, cue: 'distantBell' };
}

/** The strongest effect a batch of new log events deserves, if any. */
export function fxFor(events: string[]): { kind: FxKind; strength: FxStrength } | null {
  const has = (...names: string[]) => events.some((e) => names.includes(e));
  if (has('victory')) return { kind: 'glow', strength: 3 };
  if (has('glyph', 'shockgrid', 'threatHit', 'deepDiveDamage', 'feedback', 'mimic-bite', 'backlash')) return { kind: 'jolt', strength: 3 };
  if (has('watch-alerted')) return { kind: 'gust', strength: 3 };
  if (has('puzzle-solved', 'puzzle-edge')) return { kind: 'arcane', strength: 2 };
  if (has('spite')) return { kind: 'jolt', strength: 2 };
  if (has('complication')) return { kind: 'gust', strength: 1 };
  if (has('curse-spotted')) return { kind: 'arcane', strength: 1 };
  if (has('whisper')) return { kind: 'gust', strength: 2 };
  if (has('gnome-spring', 'puzzle-wrong', 'mech-wrong')) return { kind: 'jolt', strength: 1 };
  if (has('pick-broken', 'picks-out', 'cpZero')) return { kind: 'jolt', strength: 2 };
  if (has('purgeWarning', 'purgeExecuted')) return { kind: 'acid', strength: 2 };
  if (has('knock', 'knock-arcane', 'dispel', 'reveal', 'ward-ended', 'ward-suppressed', 'ward-word', 'veil-seen', 'glyph-alarm')) return { kind: 'arcane', strength: 2 };
  if (has('rootAccess', 'rootOverkill', 'rootOpen', 'mech-solved')) return { kind: 'glow', strength: 2 };
  if (has('forced', 'lockout')) return { kind: 'dust', strength: 2 };
  if (events.some((e) => (e.startsWith('alarm') && e !== 'alarmSilent') || e === 'traceStart' || e === 'noise' || e === 'threatHostile'))
    return { kind: 'gust', strength: 2 };
  return null;
}
