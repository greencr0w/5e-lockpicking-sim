import { describe, expect, it } from 'vitest';
import { PUZZLE_KINDS, addNode, applyAction, buildView, checkAnswer, createEncounter, isArcanePuzzle, maxHints, puzzleProblems, randomPuzzle, seededRng, startSession } from '../src/engine';
import type { Action, Encounter, Puzzle, Session } from '../src/engine';
import { dnd5eLocks as rs } from '../src/rulesets/dnd5e-locks';

const gm = { role: 'gm' as const, rng: seededRng(1) };
const pick = (nodeId: string, total: number): Action => ({ type: 'hack', nodeId, check: { total, mode: 'normal', actor: 'h1' } });
const act = (enc: Encounter, s: Session, a: Action) => applyAction(enc, s, rs, a, gm);
const events = (s: Session) => s.log.map((l) => l.event);

function wardWith(puzzle: Puzzle) {
  const made = addNode(createEncounter(rs), 'firewall', { tier: 1, name: 'Old ward', puzzle });
  const enc = { ...made.encounter, settings: { rootByOverkill: false } };
  return { enc, id: made.node.id, s: startSession(enc, rs) };
}

const dial: Puzzle = { kind: 'dial', mode: 'and', clue: 'A brass dial', sequence: [12, 33, 7] };
const wards: Puzzle = { kind: 'wards', mode: 'or', clue: 'A keyway', sequence: [0, 2, 3, 1, 0] };
const levers: Puzzle = { kind: 'levers', mode: 'hints', clue: 'Levers', sequence: [3, 1, 5, 2] };

describe('mechanical puzzles', () => {
  it('are listed as mechanical, with their own hint checks', () => {
    for (const k of ['dial', 'wards', 'levers'] as const) {
      const kind = PUZZLE_KINDS.find((x) => x.id === k)!;
      expect(kind.arcane).toBe(false);
      expect(kind.hintCheck).not.toContain('Arcana');
      expect(isArcanePuzzle(randomPuzzle(k))).toBe(false);
    }
    expect(isArcanePuzzle(randomPuzzle('runes'))).toBe(true);
  });

  it('random ones are always valid', () => {
    for (const k of ['dial', 'wards', 'levers'] as const) for (let i = 0; i < 50; i++) expect(puzzleProblems(randomPuzzle(k))).toEqual([]);
  });

  it('flags bad answers in the editor', () => {
    expect(puzzleProblems({ ...dial, sequence: [5, 5, 9] })).toContain('Two numbers in a row cannot be the same.');
    expect(puzzleProblems({ ...dial, sequence: [40, 2] })).toContain('Dial numbers run 0 to 39.');
    expect(puzzleProblems({ ...wards, sequence: [0, 0, 0] })).toContain('At least one place needs a notch.');
    expect(puzzleProblems({ ...levers, sequence: [0, 6] })).toContain('Lever heights run 1 to 5.');
  });

  it('checks answers in order', () => {
    expect(checkAnswer(dial, [12, 33, 7])).toBe(true);
    expect(checkAnswer(dial, [33, 12, 7])).toBe(false);
    expect(checkAnswer(levers, [3, 1, 5, 2])).toBe(true);
  });

  it('"and" on a ward: the pick and the dial are both needed', () => {
    const { enc, id, s } = wardWith(dial);
    let t = act(enc, s, pick(id, 30));
    expect(t.nodes[id]!.unlocked).toBe(false);
    expect(events(t)).toContain('puzzle-check');
    t = act(enc, t, { type: 'solvePuzzle', nodeId: id, answer: [12, 33, 7] });
    expect(t.nodes[id]!.unlocked).toBe(true);
    expect(events(t)).toContain('mech-solved');
  });

  it('a wrong key is a failure with its own sound event', () => {
    const { enc, id, s } = wardWith(wards);
    const t = act(enc, s, { type: 'solvePuzzle', nodeId: id, answer: [0, 2, 3, 2, 0] });
    expect(t.failures).toBe(1);
    expect(events(t)).toContain('mech-wrong');
    expect(events(t)).not.toContain('backlash');
    expect(act(enc, s, { type: 'solvePuzzle', nodeId: id, answer: [0, 2, 3, 1, 0] }).nodes[id]!.unlocked).toBe(true);
  });

  it('"hints": feeling out levers reveals one at a time, never all', () => {
    const { enc, id, s } = wardWith(levers);
    let t = s;
    for (let i = 0; i < maxHints(levers); i++) t = act(enc, t, pick(id, 30));
    expect(events(t)).toContain('levers-hint');
    const pv = buildView(enc, t, rs).nodes.find((n) => n.id === id)!.puzzle!;
    expect(pv.revealed).toEqual([3, 1, 5, null]);
    expect(JSON.stringify(buildView(enc, s, rs))).not.toContain('"sequence"');
  });

  it('can be forced, unlike an arcane puzzle', () => {
    const { enc, id, s } = wardWith(dial);
    const t = act(enc, s, { type: 'force', nodeId: id, check: { total: 40, mode: 'normal', actor: 'h1' } });
    expect(t.nodes[id]!.unlocked).toBe(true);
    const arcane = wardWith({ kind: 'runes', mode: 'and', clue: '', sequence: [1, 2, 3] });
    expect(() => act(arcane.enc, arcane.s, { type: 'force', nodeId: arcane.id, check: { total: 40, mode: 'normal', actor: 'h1' } })).toThrow(/Brute force/);
  });
});
