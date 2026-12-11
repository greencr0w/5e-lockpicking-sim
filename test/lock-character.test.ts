import { describe, expect, it } from 'vitest';
import { addNode, applyAction, buildView, checkAnswer, createEncounter, maxHints, puzzleProblems, puzzleView, randomPuzzle, seededRng, startSession, validateGraph } from '../src/engine';
import type { Action, Encounter, Puzzle, Session } from '../src/engine';
import { dnd5eLocks as rs } from '../src/rulesets/dnd5e-locks';

const gm = { role: 'gm' as const, rng: seededRng(1) };
const pick = (nodeId: string, total: number): Action => ({ type: 'hack', nodeId, check: { total, mode: 'normal', actor: 'h1' } });
const act = (enc: Encounter, s: Session, a: Action) => applyAction(enc, s, rs, a, gm);
const events = (s: Session) => s.log.map((l) => l.event);

function lockWith(puzzle?: Puzzle, settings: Encounter['settings'] = {}) {
  let enc = createEncounter(rs);
  const arcane = addNode(enc, 'security', { tier: 2, name: 'Arcane Lock', ...(puzzle ? { puzzle } : {}) });
  enc = arcane.encounter;
  const pin = addNode(enc, 'directory', { tier: 1, name: 'Pin' });
  enc = { ...pin.encounter, settings: { rootByOverkill: false, ...settings } };
  return { enc, arcane: arcane.node.id, pin: pin.node.id, s: startSession(enc, rs) };
}

const runes: Puzzle = { kind: 'runes', mode: 'and', clue: 'Wake them', sequence: [4, 11, 6, 1] };

describe('arcane lock puzzles', () => {
  it('"and": the check alone does not open it; the puzzle then does', () => {
    const { enc, arcane, s } = lockWith(runes);
    let t = act(enc, s, pick(arcane, 30));
    expect(t.nodes[arcane]!.unlocked).toBe(false);
    expect(t.nodes[arcane]!.checkPassed).toBe(true);
    expect(buildView(enc, t, rs).nodes.find((n) => n.id === arcane)!.hackable).toBe(false);
    t = act(enc, t, { type: 'solvePuzzle', nodeId: arcane, answer: [4, 11, 6, 1] });
    expect(t.nodes[arcane]!.unlocked).toBe(true);
    expect(t.rank).toBe('member');
  });

  it('"and": solving first, then the check opens it', () => {
    const { enc, arcane, s } = lockWith(runes);
    let t = act(enc, s, { type: 'solvePuzzle', nodeId: arcane, answer: [4, 11, 6, 1] });
    expect(t.nodes[arcane]!.unlocked).toBe(false);
    t = act(enc, t, pick(arcane, 30));
    expect(t.nodes[arcane]!.unlocked).toBe(true);
  });

  it('"or": either opens it', () => {
    const { enc, arcane, s } = lockWith({ ...runes, mode: 'or' });
    expect(act(enc, s, pick(arcane, 30)).nodes[arcane]!.unlocked).toBe(true);
    expect(act(enc, s, { type: 'solvePuzzle', nodeId: arcane, answer: [4, 11, 6, 1] }).nodes[arcane]!.unlocked).toBe(true);
  });

  it('"hints": checks reveal the answer a part at a time, never all of it', () => {
    const { enc, arcane, s } = lockWith({ ...runes, mode: 'hints' });
    let t = s;
    for (let i = 0; i < 3; i++) t = act(enc, t, pick(arcane, 30));
    expect(t.nodes[arcane]!.unlocked).toBe(false);
    const pv = buildView(enc, t, rs).nodes.find((n) => n.id === arcane)!.puzzle!;
    expect(pv.revealed).toEqual([4, 11, 6, null]);
    expect(() => act(enc, t, pick(arcane, 30))).toThrow();
    t = act(enc, t, { type: 'solvePuzzle', nodeId: arcane, answer: [4, 11, 6, 1] });
    expect(t.nodes[arcane]!.unlocked).toBe(true);
  });

  it('a wrong answer is a failed attempt; a wrong sigil lashes back', () => {
    const sigil: Puzzle = { kind: 'sigil', mode: 'or', clue: '', sequence: [0, 1, 2, 5] };
    const { enc, arcane, s } = lockWith(sigil);
    const t = act(enc, s, { type: 'solvePuzzle', nodeId: arcane, answer: [0, 4, 8] });
    expect(t.failures).toBe(1);
    expect(events(t)).toContain('puzzle-wrong');
    expect(events(t)).toContain('backlash');
    expect(t.nodes[arcane]!.puzzleTries).toBe(1);
  });

  it('never shows players the answer', () => {
    const { enc, arcane, s } = lockWith({ kind: 'riddle', mode: 'and', clue: 'What walks on four legs?', answer: 'a man' });
    const player = buildView(enc, s, rs);
    const json = JSON.stringify(player);
    expect(json).not.toContain('"answer"');
    expect(player.nodes.find((n) => n.id === arcane)!.puzzle!.revealed.every((c) => c === null || c === ' ')).toBe(true);
    expect(buildView(enc, s, rs, { gm: true }).nodes.find((n) => n.id === arcane)!.gm!.puzzle!.answer).toBe('a man');
  });

  it('checks answers sensibly', () => {
    expect(checkAnswer({ kind: 'riddle', mode: 'and', clue: '', answer: 'The Footsteps' }, '  footsteps! ')).toBe(true);
    expect(checkAnswer({ kind: 'elements', mode: 'and', clue: '', sockets: ['fire', 'salt'] }, ['Fire', 'salt'])).toBe(true);
    expect(checkAnswer({ kind: 'rings', mode: 'and', clue: '', sequence: [1, 2, 3] }, [1, 2])).toBe(false);
    expect(maxHints({ kind: 'riddle', mode: 'and', clue: '', answer: 'aurora' })).toBe(3);
    const rv = puzzleView({ kind: 'riddle', mode: 'hints', clue: '', answer: 'aurora' }, { hints: 1 });
    expect(rv.revealed.filter((c) => c !== null)).toHaveLength(1);
  });

  it('makes valid random puzzles and catches bad ones', () => {
    for (const k of ['runes', 'rings', 'riddle', 'sigil', 'elements'] as const) expect(puzzleProblems(randomPuzzle(k, 'and', seededRng(7)))).toEqual([]);
    expect(puzzleProblems({ kind: 'sigil', mode: 'and', clue: '', sequence: [0, 8, 4] })).not.toEqual([]);
    const { enc, arcane } = lockWith(runes);
    const bad = { ...enc, nodes: enc.nodes.map((n) => (n.id === arcane ? { ...n, puzzle: { ...runes, sequence: [99] } } : n)) };
    expect(validateGraph(bad).join()).toContain('puzzle');
  });

  it('cannot be forced while the puzzle holds; Knock still suppresses it', () => {
    const { enc, arcane, s } = lockWith(runes);
    expect(() => act(enc, s, { type: 'force', nodeId: arcane, check: { total: 40, mode: 'normal' } })).toThrow(/Magic holds/);
    expect(act(enc, s, { type: 'knock', nodeId: arcane }).nodes[arcane]!.unlocked).toBe(true);
  });
});

describe('feeling the pins', () => {
  it('a near miss says so, a far miss feels like stone', () => {
    const { enc, pin, s } = lockWith(undefined, { securityBonus: 0 });
    expect(events(act(enc, s, pick(pin, 9)))).toContain('near-miss');
    expect(events(act(enc, s, pick(pin, 0)))).toContain('far-miss');
    expect(events(act(enc, s, pick(pin, 6)))).not.toContain('near-miss');
  });
  it('elven locks are felt from further off', () => {
    const { enc, pin, s } = lockWith(undefined, { securityBonus: 0, maker: 'elven' });
    expect(events(act(enc, s, pick(pin, 6)))).toContain('near-miss');
  });
});

describe('noise and the watch', () => {
  it('fills with failures and calls the watch once', () => {
    const { enc, pin, s } = lockWith(undefined, { securityBonus: 0, noiseLimit: 3 });
    let t = act(enc, s, pick(pin, 0));
    expect(t.noise).toBe(2);
    t = act(enc, t, pick(pin, 8));
    expect(t.noise).toBe(3);
    expect(events(t)).toContain('watch-alerted');
    t = act(enc, t, pick(pin, 8));
    expect(events(t).filter((e) => e === 'watch-alerted')).toHaveLength(1);
    expect(act(enc, t, { type: 'gmQuiet' }).noise).toBe(0);
  });
  it('elven locks fail quietly, and 0 turns the meter off', () => {
    const elf = lockWith(undefined, { maker: 'elven' });
    expect(act(elf.enc, elf.s, pick(elf.pin, 0)).noise ?? 0).toBe(0);
    const off = lockWith(undefined, { noiseLimit: 0 });
    expect(act(off.enc, off.s, pick(off.pin, 0)).noise ?? 0).toBe(0);
  });
});

describe('makers, condition, tools, curses and loot', () => {
  it('dwarven locks are harder to force, rusted ones easier', () => {
    const d = lockWith(undefined, { maker: 'dwarven', securityBonus: 0 });
    expect(act(d.enc, d.s, { type: 'force', nodeId: d.pin, check: { total: 12, mode: 'normal' } }).nodes[d.pin]!.unlocked).toBe(false);
    const r = lockWith(undefined, { condition: 'rusted', securityBonus: 0 });
    expect(act(r.enc, r.s, { type: 'force', nodeId: r.pin, check: { total: 6, mode: 'normal' } }).nodes[r.pin]!.unlocked).toBe(true);
    expect(buildView(r.enc, r.s, rs).autoModifiers).toEqual(['rusted']);
  });
  it('a frozen lock must be thawed first, which takes 3 rounds', () => {
    const { enc, pin, s } = lockWith(undefined, { condition: 'frozen' });
    expect(() => act(enc, s, pick(pin, 30))).toThrow(/frozen/);
    const t = act(enc, s, { type: 'treatLock' });
    expect(t.round).toBe(s.round + 3);
    expect(buildView(enc, t, rs).needsTreatment).toBeNull();
    expect(act(enc, t, pick(pin, 30)).nodes[pin]!.unlocked).toBe(true);
  });
  it('tool quality changes the pick total', () => {
    const { enc, pin, s } = lockWith(undefined, { securityBonus: 0 });
    const good = act(enc, s, { type: 'gmUpdateHacker', hackerId: 'h1', patch: { tools: 'masterwork' } });
    expect(act(enc, good, pick(pin, 8)).nodes[pin]!.unlocked).toBe(true);
    const bad = act(enc, s, { type: 'gmUpdateHacker', hackerId: 'h1', patch: { tools: 'improvised' } });
    expect(act(enc, bad, pick(pin, 12)).nodes[pin]!.unlocked).toBe(false);
  });
  it('dwarven picks never break; bent wire snaps sooner', () => {
    const { enc, pin, s } = lockWith(undefined, { securityBonus: 0, pickBreakage: true });
    const dw = act(enc, s, { type: 'gmUpdateHacker', hackerId: 'h1', patch: { tools: 'dwarven' } });
    expect(act(enc, dw, pick(pin, 0)).hackers.h1!.cp).toBe(dw.hackers.h1!.cp);
    const bent = act(enc, s, { type: 'gmUpdateHacker', hackerId: 'h1', patch: { tools: 'bent' } });
    expect(act(enc, bent, pick(pin, 9)).hackers.h1!.cp).toBe(bent.hackers.h1!.cp - 1);
  });
  it('a mimic wakes on the first failed pick and bites; a soulbound lock whispers', () => {
    const m = lockWith(undefined, { curse: 'mimic' });
    expect(buildView(m.enc, m.s, rs).curse).toBe('none');
    const t = act(m.enc, m.s, pick(m.pin, 0));
    expect(events(t)).toEqual(expect.arrayContaining(['mimic-wakes', 'mimic-bite']));
    expect(buildView(m.enc, t, rs).curse).toBe('mimic');
    const w = lockWith(undefined, { curse: 'soulbound' });
    expect(events(act(w.enc, w.s, pick(w.pin, 0)))).toContain('whisper');
  });
  it('a gnomish spring jabs once', () => {
    const { enc, pin, s } = lockWith(undefined, { maker: 'gnomish' });
    const t = act(enc, act(enc, s, pick(pin, 0)), pick(pin, 0));
    expect(events(t).filter((e) => e === 'gnome-spring')).toHaveLength(1);
  });
  it('shows the loot to players only once the bolt is drawn', () => {
    let enc = createEncounter(rs);
    const bolt = addNode(enc, 'root', { tier: 0 });
    enc = { ...bolt.encounter, loot: '300 gp' };
    const s = startSession(enc, rs);
    expect(buildView(enc, s, rs).loot).toBeUndefined();
    expect(buildView(enc, s, rs, { gm: true }).loot).toBe('300 gp');
    expect(buildView(enc, act(enc, s, pick(bolt.node.id, 30)), rs).loot).toBe('300 gp');
  });
});
