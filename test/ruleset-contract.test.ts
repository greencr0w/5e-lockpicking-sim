import { describe, expect, it } from 'vitest';
import { addNode, attemptHack, createEncounter, seededRng, rollDice, startSession } from '../src/engine';
import { RULESETS, findRuleset } from '../src/rulesets';

/** Every ruleset module must pass these. Add a ruleset to RULESETS and it is tested here. */
describe.each(RULESETS.map((r) => [r.id, r] as const))('ruleset contract: %s', (_id, rs) => {
  it('has an id, a positive whole version and a name', () => {
    expect(rs.id).toMatch(/^[a-z0-9-]+$/);
    expect(Number.isInteger(rs.version) && rs.version > 0).toBe(true);
    expect(rs.name.length).toBeGreaterThan(0);
    expect(findRuleset(rs.id, rs.version)).toBe(rs);
  });

  it('defines every tier from minTier to maxTier with non-decreasing DCs', () => {
    const tiers = rs.tiers.map((t) => t.tier);
    const expected = Array.from({ length: rs.maxTier - rs.minTier + 1 }, (_, i) => rs.minTier + i);
    expect(tiers).toEqual(expected);
    for (let i = 1; i < rs.tiers.length; i++) expect(rs.tiers[i]!.dc).toBeGreaterThanOrEqual(rs.tiers[i - 1]!.dc);
    for (const t of rs.tiers) expect(t.rootThreshold).toBeGreaterThanOrEqual(0);
  });

  it('supports the stage 1 node types', () => {
    for (const t of ['entry', 'directory', 'data', 'firewall'] as const) expect(rs.nodeTypes).toContain(t);
  });

  it('has a default skill that is in its skill list, and unique skill ids', () => {
    expect(rs.skills.map((s) => s.id)).toContain(rs.defaultSkill);
    expect(new Set(rs.skills.map((s) => s.id)).size).toBe(rs.skills.length);
  });

  it('has unique setting keys with defaults of the declared type', () => {
    expect(new Set(rs.settings.map((s) => s.key)).size).toBe(rs.settings.length);
    for (const s of rs.settings) expect(typeof s.default).toBe(s.type);
  });

  it('gives a numeric DC for every node type and tier', () => {
    const enc = createEncounter(rs);
    for (const type of rs.nodeTypes.filter((t) => t !== 'entry')) {
      for (const t of rs.tiers) {
        const { node } = addNode(enc, type, { tier: t.tier });
        const dc = rs.nodeDc(node, { encounter: enc });
        expect(Number.isFinite(dc)).toBe(true);
        expect(dc).toBeGreaterThanOrEqual(t.dc);
      }
    }
  });

  it('honours a custom DC', () => {
    const enc = createEncounter(rs);
    const { node } = addNode(enc, 'directory', { tier: 4, customDc: 7 });
    expect(rs.nodeDc(node, { encounter: enc })).toBe(7);
  });

  it('succeeds at exactly the DC and fails one below', () => {
    expect(rs.resolveCheck({ total: 14, mode: 'normal' }, 14).success).toBe(true);
    expect(rs.resolveCheck({ total: 13, mode: 'normal' }, 14).success).toBe(false);
  });

  it('turns rolled dice into a total in range', () => {
    const rng = seededRng(42);
    for (const mode of ['normal', 'advantage', 'disadvantage'] as const) {
      const dice = rollDice(rs.diceForMode(mode), 20, rng);
      const t = rs.totalFromDice(dice, 0, mode);
      expect(t).toBeGreaterThanOrEqual(1);
      expect(t).toBeLessThanOrEqual(20);
    }
  });

  it('writes a log line for every core event', () => {
    let enc = createEncounter(rs);
    const r = addNode(enc, 'directory', { tier: 0 });
    enc = r.encounter;
    const s = startSession(enc, rs);
    expect(s.log[0]!.text.length).toBeGreaterThan(0);
    const ok = attemptHack(enc, s, rs, r.node.id, { total: 99, mode: 'normal' });
    const bad = attemptHack(enc, s, rs, r.node.id, { total: -5, mode: 'normal' });
    expect(ok.session.log.at(-1)!.text.length).toBeGreaterThan(0);
    expect(bad.session.log.at(-1)!.text.length).toBeGreaterThan(0);
    for (const fn of Object.values(rs.messages)) expect(typeof fn).toBe('function');
  });
});

describe.each(RULESETS.map((r) => [r.id, r] as const))('ruleset contract (stage 2): %s', (_id, rs) => {
  it('has a phrase for every core event and a label for every check', async () => {
    const { PHRASE_KEYS, CHECK_KINDS } = await import('../src/engine');
    for (const k of PHRASE_KEYS) expect(rs.phrases[k]?.length).toBeGreaterThan(0);
    for (const k of CHECK_KINDS) expect(rs.checks[k]?.length).toBeGreaterThan(0);
  });

  it('gives threat stats, shockgrid dice and CP for every tier', () => {
    for (const t of rs.tiers) {
      const st = rs.threatStats(t.tier);
      expect(st.integrity).toBeGreaterThan(0);
      expect(st.damageDice).toBeGreaterThan(0);
      expect(rs.shockgridDice(t.tier)).toBeGreaterThan(0);
    }
    expect(rs.maxCp(0, 2)).toBeGreaterThan(0);
  });

  it('string settings with options default to one of them', () => {
    for (const s of rs.settings.filter((x) => x.options)) expect(s.options).toContain(s.default);
  });

  it('has unique situation modifier ids', () => {
    const mods = rs.modifiers(createEncounter(rs));
    expect(new Set(mods.map((m) => m.id)).size).toBe(mods.length);
  });
});
