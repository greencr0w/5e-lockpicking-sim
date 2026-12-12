import { describe, expect, it } from 'vitest';
import {
  COMPLICATIONS,
  RIDDLES,
  addNode,
  applyAction,
  buildView,
  checkAnswer,
  createEncounter,
  exportEncounter,
  importFile,
  puzzleProblems,
  randomPuzzle,
  scrambleTiles,
  seededRng,
  slideTile,
  startSession,
} from '../src/engine';
import type { Action, ActionContext, CheckInput, Encounter, Puzzle, Session } from '../src/engine';
import { dnd5eLocks as rs } from '../src/rulesets/dnd5e-locks';

const t = (n: number, actor = 'h1'): CheckInput => ({ total: n, mode: 'normal', actor });
const gm = (enc: Encounter, s: Session, a: Action, extra: Partial<ActionContext> = {}) => applyAction(enc, s, rs, a, { role: 'gm', actor: 'h1', ...extra });
const player = (enc: Encounter, s: Session, a: Action, extra: Partial<ActionContext> = {}) => applyAction(enc, s, rs, a, { role: 'hacker', actor: 'h1', ...extra });

/** Keyhole, two pins (the second guarded by a false set), a bolt, and optionally a patrol. */
function lock(extra: Partial<Encounter> = {}, settings: Encounter['settings'] = {}, patrol = false) {
  let enc: Encounter = { ...createEncounter(rs), settings: { rootByOverkill: false, roundsPerAttempt: 0, traceRounds: 6, ...settings } };
  const ids: Record<string, string> = {};
  const add = (key: string, type: Parameters<typeof addNode>[1], partial: Parameters<typeof addNode>[2]) => {
    const r = addNode(enc, type, partial);
    enc = r.encounter;
    ids[key] = r.node.id;
  };
  add('p1', 'directory', { name: 'First pin', tier: 1 });
  add('p2', 'directory', { name: 'Second pin', tier: 2, parentId: ids.p1 });
  add('false', 'fake-shell', { name: 'False set', tier: 1, parentId: ids.p1, guards: [ids.p2!] });
  add('bolt', 'root', { name: 'Bolt', tier: 2, parentId: ids.p2 });
  if (patrol) add('patrol', 'trace', { name: 'Watch', tier: 2, variant: 'located' });
  enc = { ...enc, ...extra };
  return { enc, ids, s: startSession(enc, rs) };
}

describe('sliding tile seal', () => {
  it('random seals are solvable and the stored solution completes them', () => {
    for (let i = 0; i < 30; i++) {
      const p = randomPuzzle('tiles', 'edge', seededRng(i));
      expect(puzzleProblems(p)).toEqual([]);
      expect(checkAnswer(p, p.sequence)).toBe(true);
      expect(checkAnswer(p, [])).toBe(false);
    }
  });
  it('only tiles next to the gap slide', () => {
    expect(slideTile([1, 2, 3, 4, 5, 6, 7, 0, 8], 8)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 0]);
    expect(slideTile([1, 2, 3, 4, 5, 6, 7, 0, 8], 1)).toBeNull();
    const { tiles, solution } = scrambleTiles(10, seededRng(4));
    expect(checkAnswer({ kind: 'tiles', mode: 'or', clue: '', tiles, sequence: solution }, [...solution, solution.at(-1)!])).toBe(false);
  });
  it('players see the scramble but never the solution', () => {
    const p = randomPuzzle('tiles', 'hints', seededRng(2));
    const { enc, ids } = lock();
    const e2 = { ...enc, nodes: enc.nodes.map((n) => (n.id === ids.p1 ? { ...n, puzzle: p } : n)) };
    const v = buildView(e2, startSession(e2, rs), rs).nodes.find((n) => n.id === ids.p1)!;
    expect(v.puzzle!.board).toEqual(p.tiles);
    expect(JSON.stringify(v)).not.toMatch(/"sequence":/);
  });
  it('the riddle bank gives a riddle and its answer', () => {
    const p = randomPuzzle('riddle', 'or', seededRng(3));
    expect(RIDDLES.some((r) => r.answer === p.answer && r.clue === p.clue)).toBe(true);
  });
});

describe('edge-mode puzzles', () => {
  it('solving gives advantage on the next pick, which the server adds to secret rolls', () => {
    const { enc, ids } = lock();
    const p: Puzzle = randomPuzzle('tiles', 'edge', seededRng(8));
    const e2 = { ...enc, nodes: enc.nodes.map((n) => (n.id === ids.p1 ? { ...n, puzzle: p } : n)) };
    let s = startSession(e2, rs);
    s = player(e2, s, { type: 'solvePuzzle', nodeId: ids.p1!, answer: p.sequence });
    expect(buildView(e2, s, rs).nodes.find((n) => n.id === ids.p1)!.edge?.advantage).toBe(true);
    s = player(e2, s, { type: 'hack', nodeId: ids.p1!, check: { total: 0, mode: 'normal', bonus: 5, request: true } }, { secretRolls: true, rng: seededRng(3) });
    const roll = s.log.find((l) => l.event === 'hack-success' || l.event === 'hack-failure')!;
    expect(roll.text).toMatch(/advantage|\d+ & \d+|vs DC/);
    expect(s.log.some((l) => l.event === 'edge-used')).toBe(true);
    expect(s.nodes[ids.p1!]!.edge).toBeUndefined();
  });
  it('wrong answers are not failures, and three lose the edge', () => {
    const { enc, ids } = lock();
    const e2 = { ...enc, nodes: enc.nodes.map((n) => (n.id === ids.p1 ? { ...n, puzzle: randomPuzzle('tiles', 'edge', seededRng(9)) } : n)) };
    let s = startSession(e2, rs);
    for (let i = 0; i < 3; i++) s = player(e2, s, { type: 'solvePuzzle', nodeId: ids.p1!, answer: [1] });
    expect(s.failures).toBe(0);
    expect(buildView(e2, s, rs).nodes.find((n) => n.id === ids.p1)!.puzzle!.burned).toBe(true);
  });
});

describe('sound and feel tells', () => {
  it('only when the GM turns them on; once per part; a tell and advantage on success', () => {
    const off = lock();
    expect(() => player(off.enc, off.s, { type: 'listen', nodeId: off.ids.p1!, check: t(30) })).toThrow(/off/);
    const { enc, ids, s } = lock({ tells: true });
    let x = player(enc, s, { type: 'listen', nodeId: ids.p1!, check: t(30) });
    expect(x.log.at(-1)!.event).toBe('tell');
    expect(x.nodes[ids.p1!]!.edge?.advantage).toBe(true);
    expect(() => player(enc, x, { type: 'listen', nodeId: ids.p1!, check: t(30) })).toThrow(/already/);
    // The second pin is guarded by a false set: its tell says so.
    x = gm(enc, x, { type: 'gmUnlock', nodeId: ids.p1!, unlocked: true });
    x = player(enc, x, { type: 'listen', nodeId: ids.p2!, check: t(30) });
    expect(x.log.at(-1)!.text).toMatch(/false set/);
  });
  it('a bad miss makes noise', () => {
    const { enc, ids, s } = lock({ tells: true }, { noiseLimit: 6 });
    const x = player(enc, s, { type: 'listen', nodeId: ids.p1!, check: t(0) });
    expect(x.noise).toBe(1);
    expect(x.nodes[ids.p1!]!.edge).toBeUndefined();
  });
});

describe('spotting a cursed lock', () => {
  it('Insight reveals the curse to players, and a spotted mimic does not get its ambush bite', () => {
    const { enc, ids, s } = lock({}, { curse: 'mimic' });
    expect(buildView(enc, s, rs).curse).toBe('none');
    let x = player(enc, s, { type: 'studyCurse', check: t(16) });
    expect(buildView(enc, x, rs).curse).toBe('mimic');
    x = player(enc, x, { type: 'hack', nodeId: ids.p1!, check: t(2) });
    expect(x.log.map((l) => l.event)).toContain('mimic-miss');
    expect(x.log.map((l) => l.event)).not.toContain('mimic-bite');
    x = player(enc, x, { type: 'hack', nodeId: ids.p1!, check: t(2) });
    expect(x.log.at(-1)!.event === 'mimic-bite' || x.log.some((l) => l.event === 'mimic-bite')).toBe(true);
  });
  it('spectators may study the lock; studying twice is refused once known', () => {
    const { enc, s } = lock();
    const x = applyAction(enc, s, rs, { type: 'studyCurse', check: t(20) }, { role: 'spectator', name: 'Wren' });
    expect(x.log.at(-1)!.text).toMatch(/Wren studies the lock\. Nothing unnatural/);
    expect(() => applyAction(enc, x, rs, { type: 'studyCurse', check: t(20) }, { role: 'spectator', name: 'Wren' })).toThrow();
  });
  it('a spiteful lock springs the last part shut on a bad miss', () => {
    const { enc, ids, s } = lock({}, { curse: 'spiteful' });
    let x = player(enc, s, { type: 'hack', nodeId: ids.p1!, check: t(30) });
    expect(x.nodes[ids.p1!]!.unlocked).toBe(true);
    x = player(enc, x, { type: 'hack', nodeId: ids.p2!, check: t(1) });
    expect(x.nodes[ids.p1!]!.unlocked).toBe(false);
    expect(x.log.map((l) => l.event)).toContain('spite');
  });
});

describe('heist planning', () => {
  it('holds the attempt and the patrol until the GM starts', () => {
    const { enc, ids, s } = lock({ planning: { rolls: 2, dc: 12 } }, {}, true);
    expect(s.trace).toBeNull();
    expect(() => player(enc, s, { type: 'hack', nodeId: ids.p1!, check: t(30) })).toThrow();
    let x = player(enc, s, { type: 'scout', check: t(25) });
    expect(x.planning).toMatchObject({ rollsLeft: 1, intel: 2 });
    x = player(enc, x, { type: 'spendIntel', use: 'prep', nodeId: ids.p1! });
    x = player(enc, x, { type: 'spendIntel', use: 'reveal' });
    expect(x.nodes[ids.p2!]!.discovered).toBe(true);
    expect(buildView(enc, x, rs, { gm: true }).nodes.find((n) => n.id === ids.p1)!.dcMod).toBe(-2);
    x = gm(enc, x, { type: 'gmStartRun' });
    expect(x.trace?.nodeId).toBe(ids.patrol);
  });
});

describe('complications deck', () => {
  it('draws every N rounds without repeats', () => {
    const { enc, s } = lock({ complications: { every: 1 } }, { noiseLimit: 10 }, true);
    let x = s;
    const rng = seededRng(5);
    for (let i = 0; i < COMPLICATIONS.length; i++) x = gm(enc, x, { type: 'nextRound' }, { rng });
    expect(new Set(x.deck!.drawn.map((d) => d.card)).size).toBe(COMPLICATIONS.length);
  });
  it('every card can be drawn, and players cannot draw', () => {
    for (const c of COMPLICATIONS) {
      const { enc, s } = lock({ complications: { every: 0, cards: [c.id] } }, { noiseLimit: 6 }, true);
      expect(() => player(enc, s, { type: 'gmDrawComplication' })).toThrow();
      expect(gm(enc, s, { type: 'gmDrawComplication' }).deck!.drawn[0]!.card).toBe(c.id);
    }
  });
  it('candle gutters: the next pick has disadvantage, then it is used up', () => {
    const { enc, ids, s } = lock({ complications: { every: 0, cards: ['candle-gutters'] } });
    let x = gm(enc, s, { type: 'gmDrawComplication' });
    expect(buildView(enc, x, rs).nextCheck?.disadvantage).toBe(true);
    x = player(enc, x, { type: 'hack', nodeId: ids.p1!, check: t(30) });
    expect(x.nextCheck).toBeNull();
  });
  it('settings survive export and import', () => {
    const { enc } = lock({ timingBar: true, tells: true, planning: { rolls: 3, dc: 14 }, complications: { every: 2, cards: ['dog-barks', 'nope'] } });
    const back = importFile(exportEncounter(enc))[0]!;
    expect(back).toMatchObject({ timingBar: true, tells: true, planning: { rolls: 3, dc: 14 }, complications: { every: 2, cards: ['dog-barks'] } });
  });
});

describe('demo heist', () => {
  it('builds a valid heist with working puzzles', async () => {
    const { heistEncounter } = await import('../src/app/sample');
    const { findRuleset } = await import('../src/rulesets');
    const { puzzleProblems, checkAnswer } = await import('../src/engine');
    const enc = heistEncounter(findRuleset('dnd5e-locks')!);
    const puzzles = enc.nodes.filter((n) => n.puzzle).map((n) => n.puzzle!);
    expect(puzzles).toHaveLength(2);
    for (const p of puzzles) expect(puzzleProblems(p)).toEqual([]);
    const tiles = puzzles.find((p) => p.kind === 'tiles')!;
    expect(checkAnswer(tiles, tiles.sequence)).toBe(true);
    expect(enc.planning?.rolls).toBe(3);
  });
});
