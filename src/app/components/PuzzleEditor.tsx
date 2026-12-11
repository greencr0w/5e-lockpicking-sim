import { useEffect, useState } from 'react';
import { ELEMENTS, PUZZLE_KINDS, PUZZLE_MODES, puzzleProblems, randomPuzzle } from '../../engine';
import type { Puzzle, PuzzleKind } from '../../engine';
import { RuneGlyph, answerText } from './PuzzlePanel';

/** Editor for a part's puzzle: kind, how it combines with the check, the clue and the answer. */
export function PuzzleEditor({ puzzle, onChange }: { puzzle: Puzzle | undefined; onChange(p: Puzzle | undefined): void }) {
  if (!puzzle) {
    return (
      <label className="check" title="Players must solve a puzzle as well as (or instead of) making the check">
        <input type="checkbox" checked={false} onChange={() => onChange(randomPuzzle('runes'))} /> Add a puzzle
      </label>
    );
  }
  const problems = puzzleProblems(puzzle);
  const set = (patch: Partial<Puzzle>) => onChange({ ...puzzle, ...patch });
  const numbered = puzzle.kind === 'runes' || puzzle.kind === 'rings' || puzzle.kind === 'sigil';
  return (
    <fieldset className="puzzle-edit">
      <legend>
        <label className="check">
          <input type="checkbox" checked onChange={() => onChange(undefined)} /> Puzzle
        </label>
      </legend>
      <label className="field">
        Kind
        <select value={puzzle.kind} onChange={(e) => onChange(randomPuzzle(e.target.value as PuzzleKind, puzzle.mode))}>
          {PUZZLE_KINDS.map((k) => (
            <option key={k.id} value={k.id}>
              {k.label}
            </option>
          ))}
        </select>
        <span className="hint">{PUZZLE_KINDS.find((k) => k.id === puzzle.kind)?.help}</span>
      </label>
      <label className="field">
        With the check
        <select value={puzzle.mode} onChange={(e) => set({ mode: e.target.value as Puzzle['mode'] })}>
          {PUZZLE_MODES.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
        <span className="hint">{PUZZLE_MODES.find((m) => m.id === puzzle.mode)?.help}</span>
      </label>
      <label className="field">
        {puzzle.kind === 'riddle' ? 'Riddle' : 'Clue or inscription'} <span className="hint">(players see this)</span>
        <textarea rows={3} value={puzzle.clue} onChange={(e) => set({ clue: e.target.value })} />
      </label>
      {numbered && <NumberList puzzle={puzzle} onChange={(sequence) => set({ sequence })} />}
      {puzzle.kind === 'riddle' && (
        <label className="field">
          Answer
          <input value={puzzle.answer ?? ''} autoComplete="off" onChange={(e) => set({ answer: e.target.value })} />
        </label>
      )}
      {puzzle.kind === 'elements' && (
        <div className="field">
          Sockets
          <div className="btn-row">
            {(puzzle.sockets ?? []).map((el, i) => (
              <select key={i} value={el} aria-label={`Socket ${i + 1}`} onChange={(e) => set({ sockets: (puzzle.sockets ?? []).map((x, j) => (j === i ? e.target.value : x)) })}>
                {ELEMENTS.map((x) => (
                  <option key={x} value={x}>
                    {x}
                  </option>
                ))}
              </select>
            ))}
            <button type="button" className="btn btn--small" disabled={(puzzle.sockets ?? []).length >= 6} onClick={() => set({ sockets: [...(puzzle.sockets ?? []), 'fire'] })}>
              + socket
            </button>
            <button type="button" className="btn btn--small" disabled={(puzzle.sockets ?? []).length <= 1} onClick={() => set({ sockets: (puzzle.sockets ?? []).slice(0, -1) })}>
              − socket
            </button>
          </div>
        </div>
      )}
      <p className="hint">Answer: {answerText(puzzle)}</p>
      {numbered && (
        <button type="button" className="btn btn--small" onClick={() => onChange({ ...randomPuzzle(puzzle.kind, puzzle.mode), clue: puzzle.clue })}>
          New random answer
        </button>
      )}
      {problems.map((p) => (
        <p key={p} className="banner banner--error">
          {p}
        </p>
      ))}
    </fieldset>
  );
}

/** The answer of a rune, ring or sigil puzzle as numbers counted from 1, with a preview. */
function NumberList({ puzzle, onChange }: { puzzle: Puzzle; onChange(seq: number[]): void }) {
  const seq = puzzle.sequence ?? [];
  const [text, setText] = useState(seq.map((n) => n + 1).join(', '));
  useEffect(() => setText(seq.map((n) => n + 1).join(', ')), [seq.join(',')]);
  const max = puzzle.kind === 'runes' ? 12 : puzzle.kind === 'rings' ? 8 : 9;
  const label = puzzle.kind === 'runes' ? 'Runes in order' : puzzle.kind === 'rings' ? 'Symbol on each ring' : 'Points in drawing order';
  return (
    <label className="field">
      {label} <span className="hint">(1 to {max}, separated by commas{puzzle.kind === 'sigil' ? '; points run 1-3 across the top, 7-9 across the bottom' : ''})</span>
      <input
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const nums = e.target.value
            .split(/[\s,]+/)
            .filter(Boolean)
            .map((x) => Number(x) - 1);
          if (nums.every((n) => Number.isInteger(n))) onChange(nums);
        }}
      />
      {puzzle.kind !== 'sigil' && (
        <span className="puzzle-edit__preview">
          {seq.map((n, i) => (
            <RuneGlyph key={i} i={n} size={18} />
          ))}
        </span>
      )}
    </label>
  );
}
