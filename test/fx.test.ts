import { describe, expect, it } from 'vitest';
import { CUES, cueFor } from '../src/app/sound';
import { ambientPick, durationOf, fxFor } from '../src/app/fx';

describe('lock sounds', () => {
  it('gives each kind of event its own sound', () => {
    expect(cueFor('hack-success')).toBe('pinSet');
    expect(cueFor('hack-failure')).toBe('slip');
    expect(cueFor('rootAccess')).toBe('bolt');
    expect(cueFor('pick-broken')).toBe('snap');
    expect(cueFor('shockgrid')).toBe('trap');
    expect(cueFor('feedback')).toBe('needle');
    expect(cueFor('alarmLoud')).toBe('bell');
    expect(cueFor('noise')).toBe('bell');
    expect(cueFor('traceTick')).toBe('footsteps');
    expect(cueFor('lockout')).toBe('grind');
    expect(cueFor('purgeWarning')).toBe('acid');
    expect(cueFor('knock')).toBe('magic');
    expect(cueFor('forced')).toBe('splinter');
    expect(cueFor('session-start')).toBe('keyring');
    expect(cueFor('newRound')).toBe('toll');
    expect(cueFor('gm-note')).toBeNull();
  });
  it('only names cues that exist', () => {
    const events = ['hack-success', 'hack-failure', 'rootAccess', 'pick-broken', 'shockgrid', 'feedback', 'alarm', 'traceTick', 'lockout', 'purgeWarning', 'knock', 'forced', 'session-start', 'newRound', 'discovered', 'threatHostile', 'threatHit'];
    for (const e of events) expect(CUES).toContain(cueFor(e));
  });
});

describe('atmosphere', () => {
  it('jolts for traps, glows for the bolt, runes for magic', () => {
    expect(fxFor(['shockgrid'])).toEqual({ kind: 'jolt', strength: 3 });
    expect(fxFor(['hack-success', 'rootAccess'])).toEqual({ kind: 'glow', strength: 2 });
    expect(fxFor(['knock'])?.kind).toBe('arcane');
    expect(fxFor(['alarmLoud'])?.kind).toBe('gust');
    expect(fxFor(['alarmSilent'])).toBeNull();
    expect(fxFor(['hack-success'])).toBeNull();
  });
  it('keeps every effect short', () => {
    for (const k of ['gust', 'dust', 'jolt', 'glow', 'arcane', 'acid'] as const) expect(durationOf(k, 3)).toBeLessThanOrEqual(3000);
  });
  it('ambient moments always come with a sound', () => {
    for (const r of [0, 0.2, 0.4, 0.7, 0.95]) expect(CUES).toContain(ambientPick('subtle', () => r).cue);
  });
});
