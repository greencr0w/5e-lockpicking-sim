import { describe, expect, it } from 'vitest';
import { ActionError, allowed, applyAction, buildView, startSession } from '../src/engine';
import type { Action } from '../src/engine';
import { eg, sampleNetwork, total } from './helpers';

const fixed = (v: number) => () => v; // rng in [0,1)

describe('action permissions', () => {
  it('spectators cannot take any action', () => {
    const { enc, ids } = sampleNetwork();
    const s = startSession(enc, eg);
    const acts: Action[] = [
      { type: 'hack', nodeId: ids.dir!, check: total(30) },
      { type: 'nextRound' },
      { type: 'gmUnlock', nodeId: ids.dir!, unlocked: true },
      { type: 'reset' },
    ];
    for (const a of acts) {
      expect(allowed('spectator', a)).toBe(false);
      expect(() => applyAction(enc, s, eg, a, { role: 'spectator' })).toThrow(ActionError);
    }
  });

  it('hackers cannot use GM controls', () => {
    const { enc, ids } = sampleNetwork();
    const s = startSession(enc, eg);
    for (const a of [
      { type: 'gmUnlock', nodeId: ids.deep!, unlocked: true },
      { type: 'gmDiscover', nodeId: ids.secret!, discovered: true },
      { type: 'gmSetRoot', root: true },
      { type: 'gmAddHacker', name: 'x' },
      { type: 'reset' },
    ] as Action[]) {
      expect(() => applyAction(enc, s, eg, a, { role: 'hacker', actor: 'h1' })).toThrow(/Only the GM/);
    }
  });

  it('a hacker must be a hacker in the session and acts only as themselves', () => {
    const { enc, ids } = sampleNetwork();
    const s = startSession(enc, eg);
    const hack: Action = { type: 'hack', nodeId: ids.dir!, check: { ...total(5), actor: 'someone-else' } };
    expect(() => applyAction(enc, s, eg, hack, { role: 'hacker', actor: 'nobody' })).toThrow(/not a hacker/);
    const next = applyAction(enc, s, eg, hack, { role: 'hacker', actor: 'h1' });
    expect(next.hackers.h1!.failures).toBe(1);
  });

  it('hackers cannot act on nodes they have not found', () => {
    const { enc, ids } = sampleNetwork();
    const s = startSession(enc, eg);
    expect(() => applyAction(enc, s, eg, { type: 'hack', nodeId: ids.secret!, check: total(40) }, { role: 'hacker', actor: 'h1' })).toThrow();
    expect(() => applyAction(enc, s, eg, { type: 'password', nodeId: ids.deep!, text: 'x' }, { role: 'hacker', actor: 'h1' })).toThrow();
  });

  it('the GM can do everything', () => {
    const { enc, ids } = sampleNetwork();
    const s = startSession(enc, eg);
    const next = applyAction(enc, s, eg, { type: 'gmUnlock', nodeId: ids.dir!, unlocked: true }, { role: 'gm' });
    expect(next.nodes[ids.dir!]!.unlocked).toBe(true);
  });
});

describe('secret rolls', () => {
  it('ignores a hacker’s own total and rolls on the server', () => {
    const { enc, ids } = sampleNetwork();
    const s = startSession(enc, eg);
    // A claimed 99 with a die that always rolls 1: must fail.
    const next = applyAction(enc, s, eg, { type: 'hack', nodeId: ids.dir!, check: { total: 99, mode: 'normal', bonus: 0 } }, {
      role: 'hacker',
      actor: 'h1',
      secretRolls: true,
      rng: fixed(0),
    });
    expect(next.nodes[ids.dir!]?.unlocked ?? false).toBe(false);
  });

  it('clamps the bonus a player can claim', () => {
    const { enc, ids } = sampleNetwork();
    const s = startSession(enc, eg);
    const next = applyAction(enc, s, eg, { type: 'hack', nodeId: ids.dir!, check: { total: 0, mode: 'normal', bonus: 1000, request: true } }, {
      role: 'hacker',
      actor: 'h1',
      rng: fixed(0),
    });
    // 1 + 30 beats tier 1, so the clamp still lets a big bonus win; it must not exceed 30.
    expect(next.log.some((l) => /31/.test(l.text))).toBe(true);
    expect(next.log.some((l) => /1001/.test(l.text))).toBe(false);
  });

  it('players see redacted log text; the GM sees the numbers', () => {
    const { enc, ids } = sampleNetwork();
    const s = startSession(enc, eg);
    const next = applyAction(enc, s, eg, { type: 'hack', nodeId: ids.dir!, check: total(3) }, { role: 'gm', actor: 'h1' });
    const gmLog = buildView(enc, next, eg, { gm: true, secretRolls: true }).log.at(-1)!;
    const playerLog = buildView(enc, next, eg, { gm: false, secretRolls: true }).log.at(-1)!;
    const openLog = buildView({ ...enc, showDcsToPlayers: true }, next, eg, { gm: false, secretRolls: false }).log.at(-1)!;
    // Open rolls but hidden DCs: "3 vs DC 12, failed by 9" would give the DC away.
    const hiddenDcLog = buildView({ ...enc, showDcsToPlayers: false }, next, eg, { gm: false, secretRolls: false }).log.at(-1)!;
    expect(gmLog.text).toMatch(/\d/);
    expect(playerLog.text).toBe('ACCESS DENIED: dir.');
    expect(openLog.text).toBe(gmLog.text);
    expect(hiddenDcLog.text).toBe('ACCESS DENIED: dir.');
    expect('publicText' in playerLog).toBe(false);
  });
});

describe('player view holds no secrets', () => {
  it('leaves out passwords, hidden nodes, GM notes and GM-only log lines', () => {
    const { enc, ids } = sampleNetwork();
    enc.nodes.find((n) => n.id === ids.dir)!.password = 'swordfish';
    let s = startSession(enc, eg);
    s = applyAction(enc, s, eg, { type: 'gmNote', text: 'the vault code is 4242', gmOnly: true }, { role: 'gm' });
    const json = JSON.stringify(buildView(enc, s, eg, { gm: false }));
    expect(json).not.toContain('swordfish');
    expect(json).not.toContain('4242');
    expect(json).not.toContain(ids.secret!);
    expect(json).not.toContain('The codes are 1234');
    expect(json).not.toContain('"gm":{');
  });
});

describe('player reach (online clients are not trusted)', () => {
  it('a player cannot aim at a part they have not found, and gets the same answer as for a made-up id', () => {
    const { enc, ids } = sampleNetwork();
    const s = startSession(enc, eg);
    const ctx = { role: 'hacker' as const, actor: 'h1' };
    for (const nodeId of [ids.secret!, ids.deep!, 'no-such-id']) {
      expect(() => applyAction(enc, s, eg, { type: 'searchTraps', nodeId, check: total(30) }, ctx)).toThrow('No such part');
      expect(() => applyAction(enc, s, eg, { type: 'password', nodeId, text: 'x' }, ctx)).toThrow('No such part');
    }
    // The GM may do anything.
    expect(() => applyAction(enc, s, eg, { type: 'gmDiscover', nodeId: ids.secret!, discovered: true }, { role: 'gm' })).not.toThrow();
  });
});
