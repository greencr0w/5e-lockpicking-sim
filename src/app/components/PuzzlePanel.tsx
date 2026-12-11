import { useEffect, useState } from 'react';
import { ELEMENTS, PUZZLE_KINDS, PUZZLE_MODES, RING_SYMBOLS, sigilAdjacent } from '../../engine';
import type { Puzzle, PuzzleView } from '../../engine';
import { ELEMENT_COLOR, RUNES, RUNE_NAMES } from '../runes';
import { play } from '../sound';

/**
 * The puzzle on an Arcane Lock (or any part with one), as something to touch:
 * runes to wake in order, rings to turn, a sigil to trace, sockets to fill, or a
 * riddle to answer. Players only ever get the parts their hints have revealed;
 * the GM also sees the answer.
 */
export function PuzzlePanel({
  puzzle,
  answer,
  canAct,
  sound,
  onSolve,
}: {
  puzzle: PuzzleView;
  /** GM only: the full puzzle. */
  answer?: Puzzle;
  canAct: boolean;
  sound: boolean;
  onSolve(answer: unknown): void;
}) {
  const kind = PUZZLE_KINDS.find((k) => k.id === puzzle.kind);
  const mode = PUZZLE_MODES.find((m) => m.id === puzzle.mode);
  const tap = (cue: Parameters<typeof play>[0]) => sound && play(cue);
  return (
    <div className={`puzzle puzzle--${puzzle.kind}`}>
      <p className="puzzle__title">
        <RuneGlyph i={7} /> {kind?.label ?? 'Puzzle'}
      </p>
      {puzzle.clue && <blockquote className="puzzle__clue">{puzzle.clue}</blockquote>}
      <p className="hint">
        {mode?.help}
        {puzzle.mode === 'and' && (puzzle.checkPassed ? ' The mechanism is beaten; now the puzzle.' : '')}
        {puzzle.mode === 'hints' && puzzle.maxHints > 0 && ` Hints: ${puzzle.hints} of ${puzzle.maxHints}.`}
        {puzzle.tries > 0 && ` Wrong answers: ${puzzle.tries}.`}
      </p>
      {puzzle.kind === 'runes' && <Runes p={puzzle} canAct={canAct} tap={tap} onSolve={onSolve} />}
      {puzzle.kind === 'rings' && <Rings p={puzzle} canAct={canAct} tap={tap} onSolve={onSolve} />}
      {puzzle.kind === 'sigil' && <Sigil p={puzzle} canAct={canAct} tap={tap} onSolve={onSolve} />}
      {puzzle.kind === 'elements' && <Sockets p={puzzle} canAct={canAct} tap={tap} onSolve={onSolve} />}
      {puzzle.kind === 'riddle' && <Riddle p={puzzle} canAct={canAct} onSolve={onSolve} />}
      {answer && <p className="puzzle__gm">GM answer: {answerText(answer)}</p>}
    </div>
  );
}

export function answerText(p: Puzzle): string {
  switch (p.kind) {
    case 'runes':
      return (p.sequence ?? []).map((n) => RUNE_NAMES[n] ?? n).join(', ');
    case 'rings':
      return (p.sequence ?? []).map((n, i) => `ring ${i + 1}: ${RUNE_NAMES[n] ?? n}`).join(', ');
    case 'sigil':
      return (p.sequence ?? []).map((n) => n + 1).join(' → ') + ' (points numbered 1-9, left to right, top to bottom)';
    case 'elements':
      return (p.sockets ?? []).join(', ');
    case 'riddle':
      return `"${p.answer ?? ''}"`;
  }
}

export function RuneGlyph({ i, size = 14, className }: { i: number; size?: number; className?: string }) {
  return (
    <svg className={`rune ${className ?? ''}`} viewBox="-2 -2 10 14" width={size * 0.72} height={size} aria-label={RUNE_NAMES[i]} role="img">
      <path d={RUNES[i] ?? ''} />
    </svg>
  );
}

interface PartProps {
  p: PuzzleView;
  canAct: boolean;
  tap(cue: Parameters<typeof play>[0]): void;
  onSolve(answer: unknown): void;
}

/** Twelve runes in a ring around a keyhole. Touch them in order. */
function Runes({ p, canAct, tap, onSolve }: PartProps) {
  const [seq, setSeq] = useState<number[]>([]);
  useEffect(() => setSeq([]), [p.tries]);
  const R = 70;
  return (
    <>
      <svg className="puzzle__runes" viewBox="-100 -100 200 200" role="group" aria-label="Runes">
        <circle r={R + 16} className="puzzle__plate" />
        <circle r={R - 14} className="puzzle__inner" />
        <path d="M-6 -12 a8 8 0 1 1 12 0 l4 22 h-20 z" className="puzzle__keyhole" />
        {RUNES.map((d, i) => {
          const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
          const order = seq.indexOf(i);
          const known = p.revealed.indexOf(i);
          return (
            <g
              key={i}
              className={`puzzle__rune ${order >= 0 ? 'is-lit' : ''} ${known >= 0 ? 'is-known' : ''}`}
              transform={`translate(${Math.cos(a) * R} ${Math.sin(a) * R})`}
              onClick={() => {
                if (!canAct || order >= 0 || seq.length >= p.length) return;
                tap('runeTouch');
                setSeq([...seq, i]);
              }}
              role="button"
              aria-label={`${RUNE_NAMES[i]}${order >= 0 ? `, touched ${order + 1}` : ''}`}
            >
              <title>{RUNE_NAMES[i]}</title>
              <circle r={12} />
              <path d={d} transform="translate(-4.5 -7.5) scale(1.5)" />
              {order >= 0 && (
                <text x={-Math.cos(a) * 24} y={-Math.sin(a) * 24 + 3} className="puzzle__order">
                  {order + 1}
                </text>
              )}
              {known >= 0 && order < 0 && (
                <text x={-Math.cos(a) * 24} y={-Math.sin(a) * 24 + 3} className="puzzle__known">
                  {known + 1}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <p className="hint">Hover or long-press a rune to read its name.</p>
      <Known p={p} render={(v) => <RuneGlyph i={Number(v)} />} />
      {canAct && (
        <div className="btn-row">
          <button className="btn" disabled={!seq.length} onClick={() => setSeq([])}>
            Let them fade
          </button>
          <button className="btn btn--primary" disabled={seq.length !== p.length} onClick={() => onSolve(seq)}>
            Speak the runes ({seq.length}/{p.length})
          </button>
        </div>
      )}
    </>
  );
}

/** Concentric bronze rings, each with eight symbols. The symbol under the notch counts. */
function Rings({ p, canAct, tap, onSolve }: PartProps) {
  const [pos, setPos] = useState<number[]>(() => p.revealed.map((v) => (v === null ? 0 : Number(v))));
  useEffect(() => setPos((old) => p.revealed.map((v, i) => (v === null ? (old[i] ?? 0) : Number(v)))), [p.revealed.join(',')]);
  const turn = (ring: number, d: number) => {
    if (p.revealed[ring] !== null) return;
    tap('ringTurn');
    setPos(pos.map((v, i) => (i === ring ? (v + d + RING_SYMBOLS) % RING_SYMBOLS : v)));
  };
  return (
    <>
      <svg className="puzzle__rings" viewBox="-100 -100 200 200" role="group" aria-label="Rings">
        <path d="M0 -98 l-7 -0 l7 12 l7 -12 z" className="puzzle__notch" />
        {pos.map((v, ring) => {
          const r = 84 - ring * 22;
          const locked = p.revealed[ring] !== null;
          return (
            <g key={ring} className={`puzzle__ring ${locked ? 'is-locked' : ''}`} style={{ transform: `rotate(${-v * 45}deg)` }}>
              <circle r={r} className="puzzle__ring-band" />
              {Array.from({ length: RING_SYMBOLS }, (_, k) => {
                const a = (k / RING_SYMBOLS) * Math.PI * 2 - Math.PI / 2;
                return <path key={k} d={RUNES[k]!} transform={`translate(${Math.cos(a) * r} ${Math.sin(a) * r}) rotate(${k * 45}) translate(-3 -5)`} />;
              })}
            </g>
          );
        })}
        <circle r={84 - pos.length * 22 + 8} className="puzzle__inner" />
      </svg>
      {canAct && (
        <div className="puzzle__ring-ctl">
          {pos.map((v, ring) => (
            <span key={ring} className="puzzle__ring-row">
              Ring {ring + 1}
              <button className="btn btn--small" aria-label={`Turn ring ${ring + 1} left`} disabled={p.revealed[ring] !== null} onClick={() => turn(ring, -1)}>
                ◀
              </button>
              <RuneGlyph i={v} size={20} />
              <button className="btn btn--small" aria-label={`Turn ring ${ring + 1} right`} disabled={p.revealed[ring] !== null} onClick={() => turn(ring, 1)}>
                ▶
              </button>
              {p.revealed[ring] !== null && <span className="hint">set</span>}
            </span>
          ))}
          <button className="btn btn--primary" onClick={() => onSolve(pos)}>
            Turn the key
          </button>
        </div>
      )}
    </>
  );
}

/** A 3 x 3 grid of studs. Trace from stud to neighbouring stud without lifting. */
function Sigil({ p, canAct, tap, onSolve }: PartProps) {
  const [path, setPath] = useState<number[]>([]);
  useEffect(() => setPath([]), [p.tries]);
  const xy = (i: number) => [((i % 3) - 1) * 60, (Math.floor(i / 3) - 1) * 60] as const;
  const guide = p.revealed.filter((v): v is number => v !== null).map(Number);
  const line = (pts: number[]) => pts.map((i, k) => `${k ? 'L' : 'M'}${xy(i)[0]} ${xy(i)[1]}`).join(' ');
  return (
    <>
      <svg className="puzzle__sigil" viewBox="-100 -100 200 200" role="group" aria-label="Sigil">
        <rect x={-92} y={-92} width={184} height={184} className="puzzle__plate" />
        {guide.length > 1 && <path d={line(guide)} className="puzzle__guide" />}
        {path.length > 1 && <path d={line(path)} className="puzzle__trace" />}
        {Array.from({ length: 9 }, (_, i) => {
          const [x, y] = xy(i);
          const ok = canAct && !path.includes(i) && (path.length === 0 || sigilAdjacent(path.at(-1)!, i)) && path.length < p.length;
          return (
            <g
              key={i}
              className={`puzzle__stud ${path.includes(i) ? 'is-lit' : ''} ${ok ? 'is-ok' : ''} ${guide[0] === i ? 'is-start' : ''}`}
              transform={`translate(${x} ${y})`}
              onClick={() => {
                if (!ok) return;
                tap('runeTouch');
                setPath([...path, i]);
              }}
              role="button"
              aria-label={`Point ${i + 1}`}
            >
              <circle r={14} />
              <circle r={5} className="puzzle__stud-core" />
            </g>
          );
        })}
      </svg>
      {canAct && (
        <div className="btn-row">
          <button className="btn" disabled={!path.length} onClick={() => setPath([])}>
            Lift the stylus
          </button>
          <button className="btn btn--primary" disabled={path.length !== p.length} onClick={() => onSolve(path)}>
            Seal the trace ({path.length}/{p.length})
          </button>
        </div>
      )}
    </>
  );
}

/** Sockets, each taking one element. */
function Sockets({ p, canAct, tap, onSolve }: PartProps) {
  const [vals, setVals] = useState<string[]>(() => p.revealed.map((v) => (v === null ? '' : String(v))));
  useEffect(() => setVals((old) => p.revealed.map((v, i) => (v === null ? (old[i] ?? '') : String(v)))), [p.revealed.join(',')]);
  return (
    <>
      <div className="puzzle__sockets">
        {vals.map((v, i) => (
          <label key={i} className={`puzzle__socket ${p.revealed[i] !== null ? 'is-known' : ''}`}>
            <span className="puzzle__gem" style={{ background: v ? ELEMENT_COLOR[v] : undefined }} />
            <select
              value={v}
              disabled={!canAct || p.revealed[i] !== null}
              aria-label={`Socket ${i + 1}`}
              onChange={(e) => {
                tap('runeTouch');
                setVals(vals.map((x, j) => (j === i ? e.target.value : x)));
              }}
            >
              <option value="">empty</option>
              {ELEMENTS.map((el) => (
                <option key={el} value={el}>
                  {el}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      {canAct && (
        <div className="btn-row">
          <button className="btn btn--primary" disabled={vals.some((v) => !v)} onClick={() => onSolve(vals)}>
            Set the keys
          </button>
        </div>
      )}
    </>
  );
}

function Riddle({ p, canAct, onSolve }: Omit<PartProps, 'tap'>) {
  const [text, setText] = useState('');
  useEffect(() => setText(''), [p.tries]);
  return (
    <>
      <p className="puzzle__letters" aria-label="Letters revealed">
        {p.revealed.map((c, i) => (
          <span key={i} className={c === ' ' ? 'is-space' : ''}>
            {c === null ? '_' : c}
          </span>
        ))}
      </p>
      {canAct && (
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) onSolve(text);
          }}
        >
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Speak the word" aria-label="Answer" autoComplete="off" />
          <button className="btn btn--primary">Speak</button>
        </form>
      )}
    </>
  );
}

/** What hints have revealed so far, for sequence puzzles. */
function Known({ p, render }: { p: PuzzleView; render(v: number | string): React.ReactNode }) {
  if (!p.revealed.some((v) => v !== null)) return null;
  return (
    <p className="puzzle__known-row">
      Known:{' '}
      {p.revealed.map((v, i) => (
        <span key={i} className="puzzle__slot">
          {v === null ? '?' : render(v)}
        </span>
      ))}
    </p>
  );
}
