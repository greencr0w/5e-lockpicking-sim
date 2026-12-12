import { useEffect, useState } from 'react';
import { DIAL_NUMBERS, EDGE_TRIES, ELEMENTS, LEVER_HEIGHTS, PUZZLE_KINDS, PUZZLE_MODES, RING_SYMBOLS, TILES_SOLVED, WARD_DEPTHS, sigilAdjacent, slideTile } from '../../engine';
import type { Puzzle, PuzzleView } from '../../engine';
import { ELEMENT_COLOR, RUNES, RUNE_NAMES } from '../runes';
import { play } from '../sound';

/**
 * The puzzle on an Arcane Lock (or any part with one), as something to touch:
 * runes to wake in order, rings to turn, a sigil to trace, sockets to fill, a
 * riddle to answer, or (mechanical) a dial to spin, a key to cut, levers to lift. Players only ever get the parts their hints have revealed;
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
        {puzzle.mode === 'hints' && kind && ` Study with ${kind.hintCheck}.`}
        {puzzle.mode === 'hints' && puzzle.maxHints > 0 && ` Hints: ${puzzle.hints} of ${puzzle.maxHints}.`}
        {puzzle.tries > 0 && ` Wrong answers: ${puzzle.tries}.`}
        {puzzle.mode === 'edge' && !puzzle.burned && ` Tries left for the edge: ${Math.max(0, EDGE_TRIES - puzzle.tries)}.`}
        {puzzle.burned && ' The edge is lost here; pick it the hard way.'}
      </p>
      {puzzle.kind === 'runes' && <Runes p={puzzle} canAct={canAct} tap={tap} onSolve={onSolve} />}
      {puzzle.kind === 'rings' && <Rings p={puzzle} canAct={canAct} tap={tap} onSolve={onSolve} />}
      {puzzle.kind === 'sigil' && <Sigil p={puzzle} canAct={canAct} tap={tap} onSolve={onSolve} />}
      {puzzle.kind === 'elements' && <Sockets p={puzzle} canAct={canAct} tap={tap} onSolve={onSolve} />}
      {puzzle.kind === 'riddle' && <Riddle p={puzzle} canAct={canAct} onSolve={onSolve} />}
      {puzzle.kind === 'dial' && <Dial p={puzzle} canAct={canAct} tap={tap} onSolve={onSolve} />}
      {puzzle.kind === 'wards' && <Wards p={puzzle} canAct={canAct} tap={tap} onSolve={onSolve} />}
      {puzzle.kind === 'levers' && <Levers p={puzzle} canAct={canAct} tap={tap} onSolve={onSolve} />}
      {puzzle.kind === 'tiles' && <Tiles p={puzzle} canAct={canAct && !puzzle.burned} tap={tap} onSolve={onSolve} />}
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
    case 'dial':
      return (p.sequence ?? []).join(' – ');
    case 'wards':
      return (p.sequence ?? []).map((n, i) => `place ${i + 1}: ${n} (${DEPTH_NAMES[n] ?? "?"})`).join(', ');
    case 'levers':
      return (p.sequence ?? []).map((n, i) => `lever ${i + 1}: ${n}`).join(', ');
    case 'tiles':
      return 'slide ' + (p.sequence ?? []).join(', ');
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

const DEPTH_NAMES = ['uncut', 'shallow', 'middling', 'deep'];

/** A brass combination dial: turn to a number, stop, turn to the next. */
function Dial({ p, canAct, tap, onSolve }: PartProps) {
  const [at, setAt] = useState(0);
  const [seq, setSeq] = useState<number[]>([]);
  useEffect(() => setSeq([]), [p.tries]);
  const spin = (d: number) => {
    tap('dialClick');
    setAt((at + d + DIAL_NUMBERS) % DIAL_NUMBERS);
  };
  const R = 74;
  return (
    <>
      <svg className="puzzle__dial" viewBox="-100 -100 200 200" role="img" aria-label={`Dial at ${at}`}>
        <circle r={R + 18} className="puzzle__plate" />
        <path d="M0 -98 l-7 0 l7 12 l7 -12 z" className="puzzle__notch" />
        <g className="puzzle__dial-face" style={{ transform: `rotate(${(-at * 360) / DIAL_NUMBERS}deg)` }}>
          <circle r={R} className="puzzle__ring-band" />
          {Array.from({ length: DIAL_NUMBERS }, (_, n) => {
            const a = (n / DIAL_NUMBERS) * Math.PI * 2 - Math.PI / 2;
            const big = n % 5 === 0;
            return (
              <g key={n}>
                <line x1={Math.cos(a) * R} y1={Math.sin(a) * R} x2={Math.cos(a) * (R - (big ? 10 : 5))} y2={Math.sin(a) * (R - (big ? 10 : 5))} className="puzzle__tick" />
                {big && (
                  <text x={Math.cos(a) * (R - 20)} y={Math.sin(a) * (R - 20) + 4} className="puzzle__dial-num" transform={`rotate(${(n * 360) / DIAL_NUMBERS} ${Math.cos(a) * (R - 20)} ${Math.sin(a) * (R - 20) + 4})`}>
                    {n}
                  </text>
                )}
              </g>
            );
          })}
          <circle r={R - 34} className="puzzle__inner" />
          <rect x={-5} y={-R + 36} width={10} height={2 * (R - 36)} rx={4} className="puzzle__dial-grip" />
        </g>
        <text y={6} className="puzzle__dial-read">
          {at}
        </text>
      </svg>
      <Known p={p} render={(v) => String(v)} />
      {seq.length > 0 && <p className="puzzle__known-row">Stopped at: {seq.join(' – ')}</p>}
      {canAct && (
        <div className="puzzle__ring-ctl">
          <span className="puzzle__ring-row">
            <button className="btn btn--small" aria-label="Turn the dial left five" onClick={() => spin(-5)}>
              ◀◀
            </button>
            <button className="btn btn--small" aria-label="Turn the dial left one" onClick={() => spin(-1)}>
              ◀
            </button>
            <strong className="puzzle__dial-at">{at}</strong>
            <button className="btn btn--small" aria-label="Turn the dial right one" onClick={() => spin(1)}>
              ▶
            </button>
            <button className="btn btn--small" aria-label="Turn the dial right five" onClick={() => spin(5)}>
              ▶▶
            </button>
          </span>
          <div className="btn-row">
            <button className="btn" disabled={seq.length >= p.length || seq.at(-1) === at} onClick={() => (tap('pinSet'), setSeq([...seq, at]))}>
              Stop here
            </button>
            <button className="btn" disabled={!seq.length} onClick={() => setSeq([])}>
              Spin it clear
            </button>
            <button className="btn btn--primary" disabled={seq.length !== p.length} onClick={() => onSolve(seq)}>
              Pull the handle ({seq.length}/{p.length})
            </button>
          </div>
        </div>
      )}
    </>
  );
}

/** A key blank: file a notch at each place so the bit slips past the wards. */
function Wards({ p, canAct, tap, onSolve }: PartProps) {
  const [cuts, setCuts] = useState<number[]>(() => p.revealed.map((v) => (v === null ? 0 : Number(v))));
  useEffect(() => setCuts((old) => p.revealed.map((v, i) => (v === null ? (old[i] ?? 0) : Number(v)))), [p.revealed.join(',')]);
  const W = 26;
  const width = cuts.length * W;
  const cut = (i: number) => {
    if (!canAct || p.revealed[i] !== null) return;
    tap('keyCut');
    setCuts(cuts.map((v, j) => (j === i ? (v + 1) % WARD_DEPTHS : v)));
  };
  return (
    <>
      <svg className="puzzle__wards" viewBox={`-70 -40 ${width + 90} 90`} role="group" aria-label="Key blank">
        {/* Shank and bow. */}
        <circle cx={-48} cy={0} r={18} className="puzzle__key-bow" />
        <circle cx={-48} cy={0} r={8} className="puzzle__inner" />
        <rect x={-30} y={-5} width={34 + width} height={10} className="puzzle__key" />
        {cuts.map((d, i) => {
          const x = 4 + i * W;
          const known = p.revealed[i] !== null;
          return (
            <g key={i} className={`puzzle__bit ${known ? 'is-known' : ''}`} onClick={() => cut(i)} role="button" aria-label={`Place ${i + 1}: ${DEPTH_NAMES[d]}`}>
              <title>{`Place ${i + 1}: ${DEPTH_NAMES[d]}${known ? ' (you have seen this ward)' : ''}`}</title>
              <rect x={x} y={5} width={W - 2} height={30 - d * 8} className="puzzle__key" />
              {known && <line x1={x + W / 2 - 1} y1={44} x2={x + W / 2 - 1} y2={35 - d * 8 + 3} className="puzzle__ward" />}
              <text x={x + W / 2 - 1} y={-12} className="puzzle__order">
                {d}
              </text>
              <rect x={x} y={-24} width={W - 2} height={70} className="puzzle__hit" />
            </g>
          );
        })}
      </svg>
      <p className="hint">{canAct ? 'Click a place on the bit to file it deeper (0 uncut to 3 deep); past 3 it starts fresh.' : 'The key bit, as cut so far.'}</p>
      <Known p={p} render={(v) => <span title={DEPTH_NAMES[Number(v)]}>{v}</span>} />
      {canAct && (
        <div className="btn-row">
          <button className="btn" onClick={() => setCuts(p.revealed.map((v) => (v === null ? 0 : Number(v))))}>
            Fresh blank
          </button>
          <button className="btn btn--primary" onClick={() => onSolve(cuts)}>
            Try the key
          </button>
        </div>
      )}
    </>
  );
}

/** A stack of lever tumblers: lift each to its gate, no further. */
function Levers({ p, canAct, tap, onSolve }: PartProps) {
  const [lift, setLift] = useState<number[]>(() => p.revealed.map((v) => (v === null ? 1 : Number(v))));
  useEffect(() => setLift((old) => p.revealed.map((v, i) => (v === null ? (old[i] ?? 1) : Number(v)))), [p.revealed.join(',')]);
  const W = 30;
  const move = (i: number, d: number) => {
    if (p.revealed[i] !== null) return;
    const v = Math.max(1, Math.min(LEVER_HEIGHTS, (lift[i] ?? 1) + d));
    if (v === lift[i]) return;
    tap('leverLift');
    setLift(lift.map((x, j) => (j === i ? v : x)));
  };
  return (
    <>
      <svg className="puzzle__levers" viewBox={`-10 -10 ${lift.length * W + 20} 130`} role="img" aria-label="Levers">
        <rect x={-6} y={58} width={lift.length * W + 12} height={10} className="puzzle__bolt-stump" />
        {lift.map((h, i) => {
          const x = i * W;
          const known = p.revealed[i] !== null;
          return (
            <g key={i} className={`puzzle__lever ${known ? 'is-known' : ''}`} transform={`translate(${x} ${-(h - 1) * 9})`}>
              <rect x={2} y={20} width={W - 6} height={86} rx={3} />
              <rect x={W / 2 - 6} y={50} width={6} height={24} className="puzzle__gate" />
            </g>
          );
        })}
      </svg>
      <Known p={p} render={(v) => String(v)} />
      {canAct && (
        <div className="puzzle__ring-ctl">
          {lift.map((h, i) => (
            <span key={i} className="puzzle__ring-row">
              Lever {i + 1}
              <button className="btn btn--small" aria-label={`Lower lever ${i + 1}`} disabled={p.revealed[i] !== null || h <= 1} onClick={() => move(i, -1)}>
                ▼
              </button>
              <strong>{h}</strong>
              <button className="btn btn--small" aria-label={`Lift lever ${i + 1}`} disabled={p.revealed[i] !== null || h >= LEVER_HEIGHTS} onClick={() => move(i, 1)}>
                ▲
              </button>
              {p.revealed[i] !== null && <span className="hint">set</span>}
            </span>
          ))}
          <button className="btn btn--primary" onClick={() => onSolve(lift)}>
            Throw the bolt
          </button>
        </div>
      )}
    </>
  );
}

/** A 3x3 stone seal, slid out of true. Slide tiles into the gap until it reads 1-8. */
function Tiles({ p, canAct, tap, onSolve }: PartProps) {
  const start = p.board ?? TILES_SOLVED;
  const [board, setBoard] = useState<number[]>(start);
  const [moves, setMoves] = useState<number[]>([]);
  const reset = () => {
    setBoard(start);
    setMoves([]);
  };
  useEffect(reset, [p.tries, start.join(',')]);
  const nextHint = p.revealed[moves.length];
  const onTrack = p.revealed.slice(0, moves.length).every((v, i) => v === null || v === moves[i]);
  const S = 40;
  const slide = (t: number) => {
    if (!canAct) return;
    const next = slideTile(board, t);
    if (!next) return;
    tap('leverLift');
    setBoard(next);
    setMoves([...moves, t]);
  };
  const whole = board.every((v, i) => v === TILES_SOLVED[i]);
  return (
    <>
      <div className="tiles" role="group" aria-label="Sliding tile seal">
        {board.map((t) => {
          if (t === 0) return <span key="gap" className="tiles__gap" aria-label="Gap" />;
          const hinted = onTrack && nextHint !== null && nextHint !== undefined && nextHint === t;
          const ok = canAct && !!slideTile(board, t);
          return (
            <button
              key={t}
              type="button"
              className={`tiles__tile ${ok ? 'is-ok' : ''} ${hinted ? 'is-hint' : ''}`}
              onClick={() => slide(t)}
              aria-label={`Tile ${t}${ok ? ', can slide' : ''}`}
            >
              <svg viewBox={`0 0 ${S} ${S}`} aria-hidden="true">
                <path d={SEAL_PATHS[t - 1] ?? ''} className="tiles__carve" />
              </svg>
              <span className="tiles__num">{t}</span>
            </button>
          );
        })}
      </div>
      <p className="hint">
        Click a tile next to the gap to slide it. Moves: {moves.length}.{whole && ' The seal looks whole.'}
        {!onTrack && p.revealed.some((v) => v !== null) && ' You have strayed from what your study showed.'}
      </p>
      <Known p={p} render={(v) => `slide ${v}`} />
      {canAct && (
        <div className="btn-row">
          <button className="btn" onClick={reset} disabled={moves.length === 0}>
            Reset
          </button>
          <button className="btn btn--primary" disabled={moves.length === 0} onClick={() => onSolve(moves)}>
            Set the seal
          </button>
        </div>
      )}
    </>
  );
}

/**
 * The seal's carving: a ring and a cross split across the nine tiles, so each
 * tile shows its piece of the picture (tile n belongs at place n).
 */
const SEAL_PATHS: string[] = Array.from({ length: 8 }, (_, k) => {
  const ox = (k % 3) * 40;
  const oy = Math.floor(k / 3) * 40;
  // Full carving in seal space (0-120); each tile clips its own 40x40 window by offset.
  const R = 44;
  const cx = 60 - ox;
  const cy = 60 - oy;
  return [
    `M ${cx - R} ${cy} A ${R} ${R} 0 1 0 ${cx + R} ${cy} A ${R} ${R} 0 1 0 ${cx - R} ${cy}`,
    `M ${cx} ${cy - 56} L ${cx} ${cy + 56}`,
    `M ${cx - 56} ${cy} L ${cx + 56} ${cy}`,
    `M ${cx - 26} ${cy - 26} L ${cx + 26} ${cy + 26}`,
    `M ${cx + 26} ${cy - 26} L ${cx - 26} ${cy + 26}`,
  ].join(' ');
});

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
