import { describe, expect, it } from 'vitest';
import { addNode, applyAction, attemptBlock, attemptHack, createEncounter, seededRng, startSession, validateGraph } from '../src/engine';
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

describe('lock mechanics added in phase 2', () => {
  const total2 = (n: number) => ({ total: n, mode: 'normal' as const });

  it('keeps a bolt shut until every required pin is set', () => {
    let enc = createEncounter(rs);
    const p1 = addNode(enc, 'directory', { tier: 1, name: 'Pin 1' });
    enc = p1.encounter;
    const p2 = addNode(enc, 'directory', { tier: 1, name: 'Pin 2' });
    enc = p2.encounter;
    const bolt = addNode(enc, 'root', { tier: 1, name: 'Bolt', visibleAtStart: true, requires: [p1.node.id, p2.node.id] });
    enc = bolt.encounter;
    let s = startSession(enc, rs);
    expect(attemptBlock(enc, s, bolt.node.id)).toBe('requires-open');
    s = attemptHack(enc, s, rs, p1.node.id, total2(12)).session;
    expect(attemptBlock(enc, s, bolt.node.id)).toBe('requires-open');
    s = attemptHack(enc, s, rs, p2.node.id, total2(12)).session;
    expect(attemptBlock(enc, s, bolt.node.id)).toBeNull();
  });

  it('Detect Magic finds the Arcane Lock and magical parts, even concealed ones', () => {
    let enc = createEncounter(rs);
    const lock = addNode(enc, 'security', { tier: 2, name: 'Arcane Lock', hidden: true });
    enc = lock.encounter;
    const glyph = addNode(enc, 'shockgrid', { tier: 2, name: 'Glyph', magical: true });
    enc = glyph.encounter;
    const needle = addNode(enc, 'feedback', { tier: 2, name: 'Needle' });
    enc = needle.encounter;
    const s = startSession(enc, rs);
    const after = applyAction(enc, s, rs, { type: 'detectMagic' }, { role: 'gm' });
    const found = (id: string) => after.nodes[id]?.discovered;
    expect(found(lock.node.id)).toBe(true);
    expect(found(glyph.node.id)).toBe(true);
    expect(found(needle.node.id)).toBeFalsy();
    expect(after.log.at(-1)!.text).toMatch(/Arcane Lock/);
  });

  it('runs guardians at the table by default and drops the name Search part', () => {
    expect(rs.settings.find((x) => x.key === 'threatsAtTable')!.default).toBe(true);
    expect(rs.nodeTypes).not.toContain('search');
  });

  it('ships a valid demo lock that uses every part type and gates the bolt', async () => {
    const { demoEncounter } = await import('../src/app/sample');
    const enc = demoEncounter(rs);
    expect(validateGraph(enc, rs)).toEqual([]);
    expect(new Set(enc.nodes.map((n) => n.type))).toEqual(new Set(rs.nodeTypes));
    expect(enc.nodes.find((n) => n.type === 'root')!.requires).toHaveLength(3);
    expect(() => startSession(enc, rs)).not.toThrow();
  });
});

describe('lockcraft actions', () => {
  const t = (n: number) => ({ total: n, mode: 'normal' as const });
  function lock() {
    let enc = createEncounter(rs);
    const pin = addNode(enc, 'directory', { tier: 2, name: 'Pin', visibleAtStart: true });
    enc = pin.encounter;
    const needle = addNode(enc, 'feedback', { tier: 1, name: 'Needle', guards: [pin.node.id] });
    enc = needle.encounter;
    const bell = addNode(enc, 'alarm', { tier: 1, name: 'Bell', variant: 'siren' });
    enc = bell.encounter;
    const patrol = addNode(enc, 'trace', { tier: 1, name: 'Watch', variant: 'located' });
    enc = patrol.encounter;
    return { enc, pin: pin.node, needle: needle.node, bell: bell.node, patrol: patrol.node };
  }

  it('finds a trap only when the search meets its DC', () => {
    const { enc, pin, needle } = lock();
    const s = startSession(enc, rs);
    const miss = applyAction(enc, s, rs, { type: 'searchTraps', nodeId: pin.id, check: t(9) }, { role: 'gm' });
    expect(miss.nodes[needle.id]?.discovered).toBeFalsy();
    const hit = applyAction(enc, s, rs, { type: 'searchTraps', nodeId: pin.id, check: t(10) }, { role: 'gm' });
    expect(hit.nodes[needle.id]?.discovered).toBe(true);
  });

  it('spends a round per attempt so patrols keep moving', () => {
    const { enc, pin } = lock();
    const s = startSession(enc, rs);
    const next = applyAction(enc, s, rs, { type: 'hack', nodeId: pin.id, check: t(1) }, { role: 'gm' });
    expect(next.round).toBe(s.round + 1);
  });

  it('forcing is loud: alarms ring and the patrol sets out, win or lose', () => {
    const { enc, pin, bell, patrol } = lock();
    const s = startSession(enc, rs);
    const ok = applyAction(enc, s, rs, { type: 'force', nodeId: pin.id, check: t(20) }, { role: 'gm', rng: seededRng(3) });
    expect(ok.nodes[pin.id]?.unlocked).toBe(true);
    expect(ok.nodes[bell.id]?.fired).toBe(true);
    expect(ok.trace?.nodeId).toBe(patrol.id);
    const bad = applyAction(enc, s, rs, { type: 'force', nodeId: pin.id, check: t(2) }, { role: 'gm', rng: seededRng(3) });
    expect(bad.nodes[pin.id]?.unlocked).toBeFalsy();
    expect(bad.nodes[bell.id]?.fired).toBe(true);
  });

  it('Knock suppresses an Arcane Lock first, then opens the bolt outright', () => {
    let enc = createEncounter(rs);
    const al = addNode(enc, 'security', { tier: 2, name: 'Arcane Lock', visibleAtStart: true });
    enc = al.encounter;
    const p = addNode(enc, 'directory', { tier: 2, name: 'Pin' });
    enc = p.encounter;
    const bolt = addNode(enc, 'root', { tier: 2, name: 'Bolt', visibleAtStart: true, requires: [p.node.id] });
    enc = bolt.encounter;
    let s = startSession(enc, rs);
    s = applyAction(enc, s, rs, { type: 'knock', nodeId: bolt.node.id }, { role: 'gm' });
    expect(s.nodes[bolt.node.id]?.unlocked).toBeFalsy();
    expect(s.nodes[al.node.id]?.unlocked).toBe(true);
    s = applyAction(enc, s, rs, { type: 'knock', nodeId: bolt.node.id }, { role: 'gm' });
    expect(s.nodes[bolt.node.id]?.unlocked).toBe(true);
    expect(s.root).toBe(true);
  });

  it('Dispel Magic ends magical traps and the Arcane Lock, but not a mundane needle', () => {
    let enc = createEncounter(rs);
    const glyph = addNode(enc, 'shockgrid', { tier: 2, name: 'Glyph', magical: true, hidden: false, visibleAtStart: true });
    enc = glyph.encounter;
    const needle = addNode(enc, 'feedback', { tier: 2, name: 'Needle', hidden: false, visibleAtStart: true });
    enc = needle.encounter;
    let s = startSession(enc, rs);
    s = applyAction(enc, s, rs, { type: 'dispel', nodeId: glyph.node.id }, { role: 'gm' });
    s = applyAction(enc, s, rs, { type: 'dispel', nodeId: needle.node.id }, { role: 'gm' });
    expect(s.nodes[glyph.node.id]?.disarmed).toBe(true);
    expect(s.nodes[needle.node.id]?.disarmed).toBeFalsy();
  });
});

describe('picks, Reliable Talent and passive Perception', () => {
  const ck = (n: number) => ({ total: n, mode: 'normal' as const });
  function setup(settings: Record<string, number | boolean | string> = {}) {
    let enc = { ...createEncounter(rs), settings: { roundsPerAttempt: 0, ...settings } } as Encounter;
    const pin = addNode(enc, 'directory', { tier: 2, name: 'Pin', visibleAtStart: true });
    enc = pin.encounter;
    const needle = addNode(enc, 'feedback', { tier: 1, name: 'Needle', guards: [pin.node.id] });
    enc = needle.encounter;
    const s = startSession(enc, rs);
    const actor = Object.keys(s.hackers)[0]!;
    return { enc, pin: pin.node, needle: needle.node, s, actor };
  }

  it('snaps a pick on a fail by 5 only when pick breakage is on, and stops picking at zero', () => {
    const off = setup();
    const a = applyAction(off.enc, off.s, rs, { type: 'hack', nodeId: off.pin.id, check: { ...ck(1), actor: off.actor } }, { role: 'gm' });
    expect(a.hackers[off.actor]!.cp).toBe(5);

    const on = setup({ pickBreakage: true });
    let s = on.s;
    s = applyAction(on.enc, s, rs, { type: 'hack', nodeId: on.pin.id, check: { ...ck(11), actor: on.actor } }, { role: 'gm' });
    expect(s.hackers[on.actor]!.cp).toBe(5); // failed by 4: no snap
    for (let i = 0; i < 5; i++) s = applyAction(on.enc, s, rs, { type: 'hack', nodeId: on.pin.id, check: { ...ck(1), actor: on.actor } }, { role: 'gm' });
    expect(s.hackers[on.actor]!.cp).toBe(0);
    expect(s.log.some((l) => /SNAP/.test(l.text))).toBe(true);
    expect(() => applyAction(on.enc, s, rs, { type: 'hack', nodeId: on.pin.id, check: { ...ck(30), actor: on.actor } }, { role: 'gm' })).toThrow(/no picks left/);
  });

  it('Reliable Talent lifts a low d20 to 10 on rolled checks', () => {
    const { enc, pin, s, actor } = setup();
    const rt = applyAction(enc, s, rs, { type: 'gmUpdateHacker', hackerId: actor, patch: { reliableTalent: true } }, { role: 'gm' });
    // rolled a 3 with +5: 8 fails DC 15 normally, but counts as 10 + 5 = 15
    const out = applyAction(enc, rt, rs, { type: 'hack', nodeId: pin.id, check: { total: 8, dice: [3], bonus: 5, mode: 'normal', actor } }, { role: 'gm' });
    expect(out.nodes[pin.id]?.unlocked).toBe(true);
  });

  it('passive Perception spots a hidden trap without a search', () => {
    const { enc, needle, s, actor } = setup();
    const low = applyAction(enc, s, rs, { type: 'gmUpdateHacker', hackerId: actor, patch: { passivePerception: 9 } }, { role: 'gm' });
    expect(low.nodes[needle.id]?.discovered).toBeFalsy();
    const high = applyAction(enc, s, rs, { type: 'gmUpdateHacker', hackerId: actor, patch: { passivePerception: 10 } }, { role: 'gm' });
    expect(high.nodes[needle.id]?.discovered).toBe(true);
  });
});
