import { useEffect, useRef, useState } from 'react';
import type { CheckInput, IntelUse, Ruleset, View, ViewNode } from '../../engine';
import { CheckForm } from './HackPanel';
import { play } from '../sound';

/** Heist planning: casing the place before the attempt, and intel to spend on what was learned. Same as Genesis Terminal. */
export function PlanningPanel({
  view,
  gm,
  selected,
  canScout,
  ruleset,
  onScout,
  onSpend,
  onStart,
}: {
  view: View;
  gm: boolean;
  selected?: ViewNode;
  canScout?: boolean;
  ruleset: Ruleset;
  onScout(c: CheckInput, by?: string): void;
  onSpend(use: IntelUse, nodeId?: string): void;
  onStart(): void;
}) {
  const p = view.planning;
  const [by, setBy] = useState('');
  if (!p?.active) return null;
  const sel = selected && selected.type !== 'entry' && !selected.unlocked ? selected : undefined;
  const can = !!canScout && p.intel > 0;
  return (
    <section className="extras-panel extras-panel--planning" aria-label="Planning">
      <h3>
        Planning <span className="intel-count">{p.intel} intel</span>
      </h3>
      <p className="hint">
        Before anyone touches the lock, case the place ({p.rollsLeft} check{p.rollsLeft === 1 ? '' : 's'} left, DC {p.dc}): ask around, watch the guards, bribe a servant. A success gives 1 intel (2
        if it beats the DC by 10). Failing by 5 or more gets someone noticed{view.noiseLimit ? ' (+1 noise)' : ''}.
      </p>
      {canScout && p.rollsLeft > 0 && (
        <CheckForm ruleset={ruleset} title="Case the place" check="Any fitting skill (Investigation, Persuasion, Stealth, Insight)" dc={p.dc} onSubmit={(c) => onScout(c, gm ? by : undefined)}>
          {gm && (
            <label className="field">
              Who is scouting <input value={by} placeholder="Name" onChange={(e) => setBy(e.target.value)} />
            </label>
          )}
        </CheckForm>
      )}
      <div className="btn-row">
        <button className="btn btn--small" disabled={!can || !p.canReveal} onClick={() => onSpend('reveal')} title="Learn about the next part of the lock">
          Learn a part
        </button>
        <button className="btn btn--small" disabled={!can || !sel} onClick={() => sel && onSpend('prep', sel.id)} title="DC −2 on the selected part (at most −4)">
          File a pick{sel ? `: ${sel.name}` : ''}
        </button>
        <button className="btn btn--small" disabled={!can || !sel?.puzzle || sel.puzzle.hints >= sel.puzzle.maxHints} onClick={() => sel && onSpend('hint', sel.id)} title="One more hint on the selected part's puzzle">
          Puzzle hint
        </button>
        <button className="btn btn--small" disabled={!can || !sel || !!sel.edge?.advantage} onClick={() => sel && onSpend('edge', sel.id)} title="Advantage on the first pick of the selected part">
          Inside tip
        </button>
      </div>
      {!sel && p.intel > 0 && <p className="hint">Select a locked part to spend intel on it.</p>}
      {gm && (
        <button className="btn btn--primary" onClick={onStart}>
          Start the attempt
        </button>
      )}
      {!gm && <p className="hint">The GM starts the attempt when the party is ready.</p>}
    </section>
  );
}

/** The complications deck: the latest twist, the ones before, and (GM) a draw button. */
export function DeckPanel({ view, gm, onDraw }: { view: View; gm: boolean; onDraw(): void }) {
  const d = view.deck;
  const last = d?.drawn.at(-1);
  const seen = useRef(d?.drawn.length ?? 0);
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    const n = d?.drawn.length ?? 0;
    if (n > seen.current) {
      setFresh(true);
      const t = setTimeout(() => setFresh(false), 600);
      seen.current = n;
      return () => clearTimeout(t);
    }
    seen.current = n;
  }, [d?.drawn.length]);
  if (!d || (!gm && !last)) return null;
  const [title, ...rest] = (last?.text ?? '').split(': ');
  return (
    <section className="extras-panel extras-panel--deck" aria-label="Complications">
      <h3>
        Complications <span className="hint">{d.every ? `every ${d.every} round${d.every === 1 ? '' : 's'}` : 'GM draws'}</span>
      </h3>
      {last ? (
        <div className={`card-drawn ${fresh ? 'card-drawn--new' : ''}`}>
          <p className="card-drawn__title">
            {title} <span className="hint">round {last.round}</span>
          </p>
          <p>{rest.join(': ')}</p>
        </div>
      ) : (
        <p className="hint">No complications yet.</p>
      )}
      {d.drawn.length > 1 && (
        <ol className="card-history" reversed>
          {d.drawn
            .slice(0, -1)
            .reverse()
            .map((c, i) => (
              <li key={i}>
                {c.text.split(':')[0]} <span className="hint">(round {c.round})</span>
              </li>
            ))}
        </ol>
      )}
      {gm && (
        <button className="btn btn--small" disabled={!!view.planning?.active} onClick={onDraw}>
          Draw a complication ({d.left} left)
        </button>
      )}
    </section>
  );
}

/**
 * The click rhythm: listen to the pin's clicks, then tap them back. Close enough
 * gives advantage on the Perception check. Each part has its own rhythm.
 */
export function ClickRhythm({ seed, sound, onResult, result }: { seed: string; sound: boolean; result: 'hit' | 'miss' | null; onResult(r: 'hit' | 'miss'): void }) {
  // Four clicks with gaps of 250 to 700 ms, from the part's id.
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const gaps = [0, 1, 2].map((i) => 250 + (((h >>> (i * 7)) % 10) * 50));
  const [phase, setPhase] = useState<'idle' | 'playing' | 'tapping'>('idle');
  const [lit, setLit] = useState(false);
  const taps = useRef<number[]>([]);
  const [count, setCount] = useState(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const click = () => {
    if (sound) play('dialClick');
    setLit(true);
    timers.current.push(setTimeout(() => setLit(false), 120));
  };
  const listen = () => {
    setPhase('playing');
    let at = 0;
    [0, ...gaps].forEach((g) => {
      at += g;
      timers.current.push(setTimeout(click, at));
    });
    timers.current.push(setTimeout(() => {
      taps.current = [];
      setCount(0);
      setPhase('tapping');
    }, at + 400));
  };
  const tap = () => {
    click();
    taps.current.push(performance.now());
    setCount(taps.current.length);
    if (taps.current.length < 4) return;
    const got = taps.current.slice(1).map((t, i) => t - taps.current[i]!);
    const err = got.reduce((a, g, i) => a + Math.abs(g - gaps[i]!), 0) / gaps.length;
    setPhase('idle');
    onResult(err <= 110 ? 'hit' : 'miss');
  };
  return (
    <div className="rhythm">
      <p className="timing__label">
        <span className={`rhythm__lamp ${lit ? 'is-on' : ''}`} aria-hidden />
        Click rhythm <span className="hint">Listen to the pin's four clicks, then tap them back. In time: advantage on this check.</span>
      </p>
      {result ? (
        <p className={`timing__result ${result === 'hit' ? 'is-hit' : 'is-miss'}`}>{result === 'hit' ? 'You caught the rhythm: advantage on this check.' : 'Out of time: roll as normal.'}</p>
      ) : phase === 'tapping' ? (
        <button type="button" className="btn btn--primary btn--small" autoFocus onClick={tap}>
          Tap ({count}/4)
        </button>
      ) : (
        <button type="button" className="btn btn--small" disabled={phase === 'playing'} onClick={listen}>
          {phase === 'playing' ? 'Listening…' : 'Listen to the clicks'}
        </button>
      )}
    </div>
  );
}
