import { describe, expect, it } from 'vitest';
import { addNode, attemptHack, createEncounter, seededRng, startSession } from '../src/engine';
import type { Encounter } from '../src/engine';
import { dnd5eLocks as rs, levelBand, severityForTier, TRAP_SEVERITY } from '../src/rulesets/dnd5e-locks';
import { DEFAULT_RULESET_ID } from '../src/rulesets';

const total = (n: number) => ({ total: n, mode: 'normal' as const });

describe('D&D 5e (2014) locks ruleset', () => {
  it('is the app default', () => {
    expect(DEFAULT_RULESET_ID).toBe('dnd5e-locks');
  });

  it('maps tiers 0 to 5 to the 5e DC ladder', () => {
    expect(rs.tiers.map((t) => t.dc)).toEqual([5, 10, 15, 20, 25, 30]);
  });

  it("uses the tier DC for pins and the bolt, with thieves' tools", () => {
    const enc = createEncounter(rs);
    for (const type of ['directory', 'root'] as const) {
      const { node } = addNode(enc, type, { tier: 2 });
      expect(rs.nodeDc(node, { encounter: enc })).toBe(15);
    }
    expect(rs.checks.hack).toBe("Dexterity with thieves' tools");
  });

  it('adds +2 to wards and spool pins', () => {
    const enc = createEncounter(rs);
    const { node } = addNode(enc, 'firewall', { tier: 3 });
    expect(rs.nodeDc(node, { encounter: enc })).toBe(22);
  });

  it('adds +10 to every other DC while an Arcane Lock is active', () => {
    let enc = createEncounter(rs);
    const lock = addNode(enc, 'security', { tier: 2, name: 'Arcane Lock' });
    enc = lock.encounter;
    const pin = addNode(enc, 'directory', { tier: 2, name: 'Pin' });
    enc = pin.encounter;
    const s = startSession(enc, rs);
    expect(rs.nodeDc(pin.node, { encounter: enc, session: s })).toBe(25);
    expect(rs.nodeDc(lock.node, { encounter: enc, session: s })).toBe(15);
    const after = attemptHack(enc, s, rs, lock.node.id, total(15)).session;
    expect(rs.nodeDc(pin.node, { encounter: enc, session: after })).toBe(15);
  });

  it('opens the whole lock when a pin is beaten by 10 (Simple and up only)', () => {
    let enc = createEncounter(rs);
    const r1 = addNode(enc, 'directory', { tier: 1 });
    enc = r1.encounter;
    const r0 = addNode(enc, 'directory', { tier: 0 });
    enc = r0.encounter;
    const s = startSession(enc, rs);
    expect(attemptHack(enc, s, rs, r0.node.id, total(25)).session.root).toBe(false);
    expect(attemptHack(enc, s, rs, r1.node.id, total(19)).session.root).toBe(false);
    expect(attemptHack(enc, s, rs, r1.node.id, total(20)).session.root).toBe(true);
  });

  it('uses the SRD trap severity tables, scaled by character level', () => {
    expect([0, 1, 2, 3, 4, 5].map(severityForTier)).toEqual(['setback', 'setback', 'dangerous', 'dangerous', 'deadly', 'deadly']);
    expect([1, 4, 5, 10, 11, 16, 17, 20].map(levelBand)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
    const enc = createEncounter(rs);
    expect(rs.trapDamage!(2, enc)).toEqual({ count: 2, die: 10, saveDc: 13 });
    const lvl11 = { ...enc, settings: { partyLevel: 11 } };
    expect(rs.trapDamage!(5, lvl11)).toEqual({ count: 18, die: 10, saveDc: 17 });
    expect(TRAP_SEVERITY.setback.d10).toEqual([1, 2, 4, 10]);
  });

  it('rolls trap damage in d10 at the severity save DC', () => {
    let enc: Encounter = { ...createEncounter(rs), settings: { partyLevel: 5 } };
    const pin = addNode(enc, 'directory', { tier: 4, name: 'Pin' });
    enc = pin.encounter;
    const trap = addNode(enc, 'shockgrid', { tier: 4, name: 'Blade', trigger: 'fail', guards: [pin.node.id] });
    enc = trap.encounter;
    const s = startSession(enc, rs);
    const next = attemptHack(enc, s, rs, pin.node.id, total(1), { rng: seededRng(1) }).session;
    const line = next.log.find((l) => l.text.startsWith('TRAP'))!;
    expect(line.text).toMatch(/DC 17 Dexterity save/);
    expect(line.text).toMatch(/\(10d10\)/);
  });

  it('describes the poison needle with the SRD save', () => {
    expect(rs.phrases.feedback).toMatch(/DC 15 Constitution save or poisoned for 1 hour/);
  });

  it('lists the 18 5e skills', () => {
    expect(rs.skills).toHaveLength(18);
    const names = rs.skills.map((s) => s.name);
    for (const n of ['Arcana', 'History', 'Nature', 'Religion', 'Animal Handling', 'Sleight of Hand']) expect(names).toContain(n);
    expect(names).not.toContain('Computers');
  });

  it('speaks about locks, not networks', () => {
    expect(rs.terminology.network).toBe('lock');
    const text = [...Object.values(rs.phrases), ...Object.values(rs.checks)].join(' ').replace(/\{\w+\}/g, '');
    expect(text).not.toMatch(/hack|network|root|daemon|SIM|CP\b/i);
  });
});
