import { useEffect, useState } from 'react';
import { ELEMENTS, PUZZLE_KINDS, PUZZLE_MODES, RIDDLES, puzzleProblems, randomPuzzle, scrambleTiles } from '../../engine';
import type { Puzzle, PuzzleKind } from '../../engine';
import { RuneGlyph, answerText } from './PuzzlePanel';

/** Editor for a part's puzzle: kind, how it combines with the check, the clue and the answer. */
export function PuzzleEditor({ puzzle, arcane = true, onChange }: { puzzle: Puzzle | undefined; /** Magical part: start with a rune puzzle, otherwise a lever lock. */ arcane?: boolean; onChange(p: Puzzle | undefined): void }) {
  if (!puzzle) {
    return (
      <label className="check" title="Players must solve a puzzle as well as (or instead of) making the check">
        <input type="checkbox" checked={false} onChange={() => onChange(randomPuzzle(arcane ? 'runes' : 'levers'))} /> Add a puzzle
      </label>
    );
  }
  const problems = puzzleProblems(puzzle);
  const set = (patch: Partial<Puzzle>) => onChange({ ...puzzle, ...patch });
  const numbered = puzzle.kind !== 'riddle' && puzzle.kind !== 'elements' && puzzle.kind !== 'tiles';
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
          {[true, false].map((magic) => (
            <optgroup key={String(magic)} label={magic ? 'Arcane (cannot be forced)' : 'Mechanical'}>
              {PUZZLE_KINDS.filter((k) => k.arcane === magic).map((k) => (
                <option key={k.id} value={k.id}>
                  {k.label}
                </option>
              ))}
            </optgroup>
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
          From the riddle book
          <select
            value=""
            onChange={(e) => {
              const r = RIDDLES[Number(e.target.value)];
              if (r) set({ clue: r.clue, answer: r.answer });
            }}
          >
            <option value="">Pick a riddle…</option>
            {RIDDLES.map((r, i) => (
              <option key={i} value={i}>
                {r.answer}: {r.clue.slice(0, 60)}
                {r.clue.length > 60 ? '…' : ''}
              </option>
            ))}
          </select>
        </label>
      )}
      {puzzle.kind === 'tiles' && (
        <div className="field">
          Seal scramble <span className="hint">(the solution is worked out for you)</span>
          <div className="btn-row">
            {[6, 14, 24].map((n) => (
              <button key={n} type="button" className="btn btn--small" onClick={() => set(toTiles(scrambleTiles(n)))}>
                New scramble ({n <= 6 ? 'easy' : n <= 14 ? 'fair' : 'hard'})
              </button>
            ))}
          </div>
          <span className="hint">Slides needed: about {(puzzle.sequence ?? []).length}. Each hint shows the next tile to slide.</span>
        </div>
      )}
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

/** How each numbered kind is written in the editor: shown as stored plus `offset`. */
const NUMBERED: Partial<Record<PuzzleKind, { label: string; offset: number; range: string; note?: string }>> = {
  runes: { label: 'Runes in order', offset: 1, range: '1 to 12' },
  rings: { label: 'Symbol on each ring', offset: 1, range: '1 to 8' },
  sigil: { label: 'Points in drawing order', offset: 1, range: '1 to 9', note: 'points run 1-3 across the top, 7-9 across the bottom' },
  dial: { label: 'Dial numbers in order', offset: 0, range: '0 to 39' },
  wards: { label: 'Notch depth at each place of the bit', offset: 0, range: '0 uncut to 3 deep' },
  levers: { label: 'Lift for each lever', offset: 0, range: '1 to 5' },
};

/** The answer of a numbered puzzle, as the GM writes it, with a rune preview where it helps. */
function NumberList({ puzzle, onChange }: { puzzle: Puzzle; onChange(seq: number[]): void }) {
  const seq = puzzle.sequence ?? [];
  const spec = NUMBERED[puzzle.kind] ?? { label: 'Answer', offset: 0, range: 'numbers' };
  const show = (ns: number[]) => ns.map((n) => n + spec.offset).join(', ');
  const [text, setText] = useState(show(seq));
  useEffect(() => setText(show(seq)), [seq.join(','), puzzle.kind]);
  return (
    <label className="field">
      {spec.label} <span className="hint">({spec.range}, separated by commas{spec.note ? `; ${spec.note}` : ''})</span>
      <input
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const nums = e.target.value
            .split(/[\s,]+/)
            .filter(Boolean)
            .map((x) => Number(x) - spec.offset);
          if (nums.every((n) => Number.isInteger(n))) onChange(nums);
        }}
      />
      {(puzzle.kind === 'runes' || puzzle.kind === 'rings') && (
        <span className="puzzle-edit__preview">
          {seq.map((n, i) => (
            <RuneGlyph key={i} i={n} size={18} />
          ))}
        </span>
      )}
    </label>
  );
}

function toTiles(r: { tiles: number[]; solution: number[] }): Partial<Puzzle> {
  return { tiles: r.tiles, sequence: r.solution };
}
