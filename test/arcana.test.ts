import { describe, expect, it } from 'vitest';
import { addNode, applyAction, buildView, createEncounter, exportEncounter, importFile, playerView, readWard, seededRng, startSession, wardFromPreset, DEFAULT_ARCANA } from '../src/engine';
import type { Action, Encounter, NetNode, Session, Ward } from '../src/engine';
import { dnd5eLocks as rs } from '../src/rulesets/dnd5e-locks';

const gm = { role: 'gm' as const, rng: seededRng(7) };
const ck = (total: number) => ({ total, mode: 'normal' as const, actor: 'h1' });
const pick = (nodeId: string, total: number): Action => ({ type: 'hack', nodeId, check: ck(total) });
const act = (enc: Encounter, s: Session, a: Action) => applyAction(enc, s, rs, a, gm);
const events = (s: Session) => s.log.map((l) => l.event);
const preset = (id: string, dc = 15): Ward => wardFromPreset(DEFAULT_ARCANA.presets.find((p) => p.power === id)!, dc);

function chest(ward: Ward, extra: Partial<NetNode> = {}) {
  let enc = createEncounter(rs);
  const lid = addNode(enc, 'directory', { tier: 1, name: 'Lid', ward, ...extra });
  enc = lid.encounter;
  const tray = addNode(enc, 'data', { tier: 1, name: 'Tray', parentId: lid.node.id, content: 'gold' });
  enc = { ...tray.encounter, settings: { rootByOverkill: false } };
  return { enc, lid: lid.node.id, tray: tray.node.id, s: startSession(enc, rs) };
}

describe('seal wards', () => {
  it('Arcane Lock adds 10 to the part, and Knock only suppresses it', () => {
    const { enc, lid, s } = chest({ ...preset('arcane-lock'), password: 'Mellon' });
    const bare = { ...enc, nodes: enc.nodes.map((n) => ({ ...n, ward: undefined })) };
    const base = buildView(bare, startSession(bare, rs), rs, { gm: true }).nodes.find((n) => n.id === lid)!.dc!;
    expect(buildView(enc, s, rs, { gm: true }).nodes.find((n) => n.id === lid)!.dc).toBe(base + 10);
    let t = act(enc, s, { type: 'knock', nodeId: lid });
    expect(t.nodes[lid]!.unlocked).toBe(false);
    expect(events(t)).toContain('ward-suppressed');
    expect(buildView(enc, t, rs, { gm: true }).nodes.find((n) => n.id === lid)!.dc).toBe(base);
    t = act(enc, t, pick(lid, base));
    expect(t.nodes[lid]!.unlocked).toBe(true);
  });

  it('the password quiets it for a minute; a wrong word does nothing', () => {
    const { enc, lid, s } = chest({ ...preset('arcane-lock'), password: 'Mellon' });
    expect(act(enc, s, { type: 'wardWord', nodeId: lid, text: 'friend' }).nodes[lid]?.ward?.suppressedUntil).toBeUndefined();
    const t = act(enc, s, { type: 'wardWord', nodeId: lid, text: ' mellon ' });
    expect(t.nodes[lid]!.ward!.suppressedUntil).toBe(s.round + 10);
  });

  it('a barrier seal blocks every check until it is dispelled', () => {
    const { enc, lid, s } = chest(preset('warding-seal'));
    expect(buildView(enc, s, rs).nodes.find((n) => n.id === lid)!.block).toBe('warded');
    expect(() => act(enc, s, pick(lid, 40))).toThrow();
    // 5th level ward: a 3rd-level dispel needs a check against 15.
    expect(() => act(enc, s, { type: 'dispel', nodeId: lid })).toThrow(/DC 15/);
    let t = act(enc, s, { type: 'dispel', nodeId: lid, check: ck(14) });
    expect(events(t)).toContain('dispel-failed');
    t = act(enc, s, { type: 'dispel', nodeId: lid, slot: 5 });
    expect(t.nodes[lid]!.ward!.ended).toBe(true);
    expect(buildView(enc, t, rs).nodes.find((n) => n.id === lid)!.block).toBeNull();
  });

  it('Arcana against the caster DC quiets a known seal for a while', () => {
    const { enc, lid, s } = chest(preset('warding-seal', 16));
    expect(() => act(enc, s, { type: 'wardCheck', nodeId: lid, purpose: 'unravel', check: ck(20) })).toThrow(/Find it first/);
    let t = act(enc, s, { type: 'detectMagic' });
    expect(t.nodes[lid]!.ward!.sensed).toBe(true);
    t = act(enc, t, { type: 'wardCheck', nodeId: lid, purpose: 'unravel', check: ck(16) });
    expect(t.nodes[lid]!.ward!.suppressedUntil).toBeGreaterThan(t.round);
  });
});

describe('command words', () => {
  it("a word that isn't the ward's is tried as the part's own password", () => {
    const { enc, lid, s } = chest({ ...preset('glyph-of-warding'), password: 'ash' }, { password: 'aurora' });
    const t = act(enc, s, { type: 'wardWord', nodeId: lid, text: 'Aurora' });
    expect(t.nodes[lid]!.unlocked).toBe(true);
    expect(events(t)).toContain('glyph');
  });
});

describe('glyph wards', () => {
  it('goes off when the part opens, once, and the part still opens', () => {
    const { enc, lid, s } = chest(preset('glyph-of-warding'));
    const t = act(enc, s, pick(lid, 40));
    expect(t.nodes[lid]!.unlocked).toBe(true);
    expect(events(t)).toContain('glyph');
    expect(t.log.find((l) => l.event === 'glyph')!.text).toMatch(/5d8.*DC 15 Dexterity/);
    expect(t.nodes[lid]!.ward).toMatchObject({ fired: true, ended: true });
  });

  it('players do not see an unfound glyph; Investigation finds it, Arcana identifies and unravels it', () => {
    const { enc, lid, s } = chest({ ...preset('glyph-of-warding'), password: 'ash' });
    expect(playerView(enc, s, rs).nodes.find((n) => n.id === lid)!.ward).toBeUndefined();
    let t = act(enc, s, { type: 'wardCheck', nodeId: lid, purpose: 'find', check: ck(14) });
    expect(events(t)).toContain('ward-none');
    t = act(enc, s, { type: 'wardCheck', nodeId: lid, purpose: 'find', check: ck(15) });
    const pv = playerView(enc, t, rs).nodes.find((n) => n.id === lid)!.ward!;
    expect(pv).toMatchObject({ kind: 'glyph', found: true, identified: false });
    expect(pv.name).toBeUndefined();
    t = act(enc, t, { type: 'wardCheck', nodeId: lid, purpose: 'identify', check: ck(13) });
    const pv2 = playerView(enc, t, rs).nodes.find((n) => n.id === lid)!.ward!;
    expect(pv2).toMatchObject({ name: 'Glyph of Warding', level: 3, hasWord: true });
    expect(JSON.stringify(playerView(enc, t, rs))).not.toContain('ash');
    t = act(enc, t, { type: 'wardCheck', nodeId: lid, purpose: 'unravel', check: ck(15) });
    t = act(enc, t, pick(lid, 40));
    expect(events(t)).not.toContain('glyph');
  });

  it('botching an unravel by 5 or more sets it off', () => {
    const { enc, lid, s } = chest(preset('glyph-of-warding'));
    let t = act(enc, s, { type: 'detectMagic' });
    t = act(enc, t, { type: 'wardCheck', nodeId: lid, purpose: 'unravel', check: ck(10) });
    expect(events(t)).toContain('glyph');
  });

  it('an alarm glyph rings every alarm instead of dealing damage', () => {
    const { enc, lid, s } = chest(preset('alarm'));
    const t = act(enc, s, pick(lid, 40));
    expect(events(t)).toContain('glyph-alarm');
    expect(t.noiseAlerted).toBe(true);
  });
});

describe('veil wards', () => {
  it('hides the part until Investigation on its parent or Detect Magic', () => {
    let enc = createEncounter(rs);
    const lid = addNode(enc, 'directory', { tier: 1, name: 'Lid' });
    enc = lid.encounter;
    const cache = addNode(enc, 'data', { tier: 1, name: 'False bottom', parentId: lid.node.id, ward: preset('illusory-wall', 14) });
    enc = cache.encounter;
    const s0 = startSession(enc, rs);
    let t = act(enc, s0, pick(lid.node.id, 40));
    expect(t.nodes[cache.node.id]!.discovered).toBe(false);
    const found = act(enc, t, { type: 'wardCheck', nodeId: lid.node.id, purpose: 'find', check: ck(14) });
    expect(found.nodes[cache.node.id]!.discovered).toBe(true);
    t = act(enc, t, { type: 'detectMagic' });
    expect(t.nodes[cache.node.id]!.discovered).toBe(true);
  });
});

describe('ward files', () => {
  it('round-trip through export and import, and junk is dropped', () => {
    const { enc } = chest({ ...preset('symbol'), password: 'x' });
    const back = importFile(exportEncounter(enc))[0]!;
    expect(back.nodes.find((n) => n.ward)!.ward).toEqual(enc.nodes.find((n) => n.ward)!.ward);
    expect(readWard({ kind: 'nope' })).toBeUndefined();
    expect(readWard({ kind: 'seal', level: 99, dc: -3 })).toMatchObject({ level: 9, dc: 1, power: 'custom' });
  });
});

describe('warded demo', () => {
  it('is valid and every way past works', async () => {
    const { wardedDemoEncounter } = await import('../src/app/sample');
    const { validateGraph } = await import('../src/engine');
    const enc = wardedDemoEncounter(rs);
    expect(validateGraph(enc, rs)).toEqual([]);
    const id = (name: string) => enc.nodes.find((n) => n.name === name)!.id;
    let t = startSession(enc, rs);
    t = act(enc, t, { type: 'wardWord', nodeId: id('Silver Lid Lock'), text: 'nyx' });
    t = act(enc, t, pick(id('Silver Lid Lock'), 15));
    expect(t.nodes[id('Silver Lid Lock')]!.unlocked).toBe(true);
    expect(t.nodes[id('False Bottom')]!.discovered).toBe(false);
    t = act(enc, t, { type: 'detectMagic' });
    expect(t.nodes[id('False Bottom')]!.discovered).toBe(true);
    t = act(enc, t, pick(id('False Bottom'), 40));
    // Beating it by 10 rakes the lock open, but the barrier seal holds.
    expect(t.root).toBe(true);
    expect(buildView(enc, t, rs).nodes.find((n) => n.id === id('Sealed Compartment'))!.block).toBe('warded');
    t = act(enc, t, { type: 'dispel', nodeId: id('Sealed Compartment'), slot: 6 });
    expect(t.nodes[id('Sealed Compartment')]!.ward!.ended).toBe(true);
    t = act(enc, t, pick(id('Sealed Compartment'), 20));
    expect(t.complete).toBeTruthy();
  });
});

describe('techno-arcana in the lock', () => {
  it('arcane clockwork adds 5 and shows its machine check once identified', () => {
    const { enc, lid, s } = chest(preset('clockwork-ward', 14));
    let t = act(enc, s, { type: 'detectMagic' });
    expect(playerView(enc, t, rs).nodes.find((n) => n.id === lid)!.ward!.altCheck).toBeUndefined();
    t = act(enc, t, { type: 'wardCheck', nodeId: lid, purpose: 'identify', check: ck(13) });
    expect(playerView(enc, t, rs).nodes.find((n) => n.id === lid)!.ward).toMatchObject({ name: 'Arcane clockwork', altCheck: "Intelligence with tinker's tools" });
    t = act(enc, t, { type: 'wardCheck', nodeId: lid, purpose: 'unravel', check: ck(14) });
    expect(t.nodes[lid]!.ward!.suppressedUntil).toBeGreaterThan(t.round);
  });

  it('an arcane capacitor discharges 4d10 lightning as the part opens', () => {
    const { enc, lid, s } = chest(preset('arcane-capacitor', 14));
    const t = act(enc, s, pick(lid, 40));
    expect(t.log.find((l) => l.event === 'glyph')!.text).toMatch(/Arcane capacitor.*lightning damage \(4d10\).*DC 14 Dexterity/);
  });
});
