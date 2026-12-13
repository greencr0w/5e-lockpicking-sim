import { describe, expect, it } from 'vitest';
import { applyAction, buildView, nodeState, exportEncounter, importFile, puzzleProblems, startSession, validateGraph } from '../src/engine';
import type { Action, CheckInput, Encounter, Session } from '../src/engine';
import { dnd5eLocks as rs } from '../src/rulesets/dnd5e-locks';
import { TEMPLATES, TUTORIAL_PARTS, buildTemplate } from '../src/app/templates';
import { TUTORIAL_STEPS, tutorialIndex } from '../src/app/tutorial';

const t = (n: number): CheckInput => ({ total: n, mode: 'normal', actor: 'h1' });
const gm = { role: 'gm' as const };

describe('sample locks', () => {
  it.each(TEMPLATES.map((tp) => [tp.id, tp] as const))('%s builds a valid lock', (_id, tp) => {
    const enc = buildTemplate(rs, tp);
    expect(validateGraph(enc, rs)).toEqual([]);
    for (const n of enc.nodes) if (n.puzzle) expect(puzzleProblems(n.puzzle), n.name).toEqual([]);
    for (const o of enc.objectives ?? []) if (o.nodeId) expect(enc.nodes.some((n) => n.id === o.nodeId)).toBe(true);
    for (const n of enc.nodes) for (const g of [...n.guards, ...(n.requires ?? [])]) expect(enc.nodes.some((m) => m.id === g)).toBe(true);
    // Every setting it uses is one the rules know.
    for (const k of Object.keys(enc.settings)) expect(rs.settings.some((s) => s.key === k), k).toBe(true);
    // It survives export and import, and the session starts.
    const [back] = importFile(exportEncounter(enc));
    expect(back!.nodes.length).toBe(enc.nodes.length);
    expect(back!.tutorial).toBe(enc.tutorial);
    expect(() => startSession(enc, rs)).not.toThrow();
  });

  it('builds fresh ids each time', () => {
    const a = buildTemplate(rs, TEMPLATES[1]!);
    const b = buildTemplate(rs, TEMPLATES[1]!);
    expect(a.id).not.toBe(b.id);
    expect(a.nodes[1]!.id).not.toBe(b.nodes[1]!.id);
  });

  it('only the tutorial is marked as one', () => {
    expect(TEMPLATES.filter((tp) => tp.tutorial).map((tp) => tp.id)).toEqual(['tutorial']);
  });

  it('starts the watchhouse patrol walking', () => {
    const enc = buildTemplate(rs, TEMPLATES.find((tp) => tp.id === 'watchhouse')!);
    const s = startSession(enc, rs);
    expect(s.trace?.remaining).toBe(8);
  });
});

describe('tutorial', () => {
  const enc: Encounter = buildTemplate(rs, TEMPLATES.find((tp) => tp.tutorial)!);
  const id = (name: string) => enc.nodes.find((n) => n.name === name)!.id;

  it('has every part the coach names', () => {
    for (const name of Object.values(TUTORIAL_PARTS)) expect(enc.nodes.some((n) => n.name === name), name).toBe(true);
  });

  it('advances one step at a time through a full run', () => {
    let s: Session = startSession(enc, rs);
    let selected: string | null = null;
    const step = () => tutorialIndex(buildView(enc, s, rs, { gm: true }), selected);
    const act = (a: Action) => (s = applyAction(enc, s, rs, a, gm));

    expect(step()).toBe(0);
    act({ type: 'gmUpdateHacker', hackerId: 'h1', patch: { dexMod: 3, toolProf: 'proficient' } });
    expect(step()).toBe(1);
    act({ type: 'distractPatrol', check: t(20) });
    expect(step()).toBe(2);
    act({ type: 'hack', nodeId: id(TUTORIAL_PARTS.latch), check: t(15) });
    expect(step()).toBe(3);
    selected = id(TUTORIAL_PARTS.note);
    expect(step()).toBe(4);
    act({ type: 'solvePuzzle', nodeId: id(TUTORIAL_PARTS.dial), answer: [12, 30, 7] });
    expect(step()).toBe(5);
    act({ type: 'searchTraps', nodeId: id(TUTORIAL_PARTS.pin), check: t(15) });
    expect(s.nodes[id(TUTORIAL_PARTS.needle)]?.discovered).toBe(true);
    expect(step()).toBe(6);
    act({ type: 'detectMagic' });
    act({ type: 'wardWord', nodeId: id(TUTORIAL_PARTS.bolt), text: 'tam' });
    expect(step()).toBe(7);
    act({ type: 'hack', nodeId: id(TUTORIAL_PARTS.pin), check: t(15) });
    act({ type: 'hack', nodeId: id(TUTORIAL_PARTS.bolt), check: t(15) });
    expect(s.complete).toBeTruthy();
    // The Alarm was quieted, so it did not ring.
    expect(s.nodes[id(TUTORIAL_PARTS.bolt)]?.ward?.fired).toBeFalsy();
    expect(step()).toBe(TUTORIAL_STEPS.length - 1);
  });

  it('lets the GM skip ahead', () => {
    const s = startSession(enc, rs);
    expect(tutorialIndex(buildView(enc, s, rs, { gm: true }), null, 3)).toBe(3);
    expect(tutorialIndex(buildView(enc, s, rs, { gm: true }), null, 99)).toBe(TUTORIAL_STEPS.length - 1);
  });

  it('keeps going after a skip, even with earlier steps undone', () => {
    let s = startSession(enc, rs);
    s = applyAction(enc, s, rs, { type: 'searchTraps', nodeId: id(TUTORIAL_PARTS.pin), check: t(15) }, gm);
    // Skipped to "Search for traps" without setting up the picker: the search still counts.
    expect(tutorialIndex(buildView(enc, s, rs, { gm: true }), null, 5)).toBe(6);
  });

  it('counts a dispelled ward too', () => {
    let s = startSession(enc, rs);
    s = applyAction(enc, s, rs, { type: 'dispel', nodeId: id(TUTORIAL_PARTS.bolt), slot: 3 }, gm);
    expect(TUTORIAL_STEPS[6]!.done(buildView(enc, s, rs, { gm: true }), null)).toBe(true);
  });
});

describe('vestry reliquary sample', () => {
  const enc: Encounter = buildTemplate(rs, TEMPLATES.find((tp) => tp.id === 'vestry')!);
  const id = (name: string) => enc.nodes.find((n) => n.name === name)!.id;
  const open = (s: Session, name: string) => nodeState(s, id(name)).unlocked;

  it('can be won the long way round', () => {
    let s: Session = startSession(enc, rs);
    const act = (a: Action) => (s = applyAction(enc, s, rs, a, gm));
    act({ type: 'hack', nodeId: id('Loose Side Panel'), check: t(30) });
    act({ type: 'hack', nodeId: id('Crawlspace Hatch'), check: t(30) });
    // The bolt lifts by hand from the crawlspace side.
    expect(open(s, 'Vestry Bolt')).toBe(true);
    // The bell pull opens one seal and shows the niche.
    act({ type: 'useControl', nodeId: id('Bell Pull') });
    expect(open(s, "Abbot's Seal")).toBe(true);
    expect(s.nodes[id('Wall Niche')]?.discovered).toBe(true);
    act({ type: 'password', nodeId: id('Cabinet Doors'), text: 'benedicite' });
    expect(open(s, 'Cabinet Doors')).toBe(true);
    act({ type: 'hack', nodeId: id("Saint's Seal"), check: t(30) });
    act({ type: 'hack', nodeId: id("Martyr's Seal"), check: t(30) });
    // Two of three seals are enough, but the lid needs a second pair of hands.
    expect(() => act({ type: 'hack', nodeId: id('Reliquary Lid'), check: t(30) })).toThrow(/partner/);
    act({ type: 'helpPick', nodeId: id('Reliquary Lid') });
    act({ type: 'hack', nodeId: id('Reliquary Lid'), check: t(30) });
    expect(open(s, 'Reliquary Lid')).toBe(true);
    expect(buildView(enc, s, rs).objectives?.find((o) => o.label === 'Take the relic')?.done).toBe(true);
  });
});
