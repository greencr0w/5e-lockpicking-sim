import { useEffect, useRef, useState } from 'react';

/**
 * The timing bar: a marker sweeps back and forth; stop it inside the sweet spot
 * for advantage on the check. One try per check. Harder DCs make the spot
 * smaller and the marker faster. The roll itself still decides the check.
 */
export function TimingBar({
  dc,
  result,
  onResult,
  label = 'Feel for the set',
  help = 'Stop the sweep inside the window for advantage on this check. One try.',
}: {
  dc?: number;
  result: 'hit' | 'miss' | null;
  onResult(r: 'hit' | 'miss'): void;
  label?: string;
  help?: string;
}) {
  const hard = Math.max(0, (dc ?? 15) - 10);
  const width = Math.max(7, Math.min(26, 26 - hard * 1.2));
  const period = Math.max(700, 1500 - hard * 35);
  const [start] = useState(() => 8 + Math.random() * (84 - width));
  const [pos, setPos] = useState(0);
  const [running, setRunning] = useState(false);
  const t0 = useRef(0);
  const posRef = useRef(0);

  useEffect(() => {
    if (!running) return;
    let raf = 0;
    const frame = (t: number) => {
      if (!t0.current) t0.current = t;
      const phase = ((t - t0.current) % (period * 2)) / period;
      const p = (phase <= 1 ? phase : 2 - phase) * 100;
      posRef.current = p;
      setPos(p);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [running, period]);

  const stop = () => {
    setRunning(false);
    const p = posRef.current;
    onResult(p >= start && p <= start + width ? 'hit' : 'miss');
  };

  return (
    <div className={`timing ${result ? `timing--${result}` : ''}`}>
      <p className="timing__label">
        {label} <span className="hint">{help}</span>
      </p>
      <div className="timing__track" aria-hidden>
        <span className="timing__spot" style={{ left: `${start}%`, width: `${width}%` }} />
        {(running || result) && <span className="timing__marker" style={{ left: `${pos}%` }} />}
      </div>
      {result ? (
        <p className={`timing__result ${result === 'hit' ? 'is-hit' : 'is-miss'}`}>{result === 'hit' ? 'In the sweet spot: advantage on this check.' : 'Missed it: roll as normal.'}</p>
      ) : running ? (
        <button type="button" className="btn btn--primary btn--small" autoFocus onClick={stop}>
          Stop
        </button>
      ) : (
        <button
          type="button"
          className="btn btn--small"
          onClick={() => {
            t0.current = 0;
            setRunning(true);
          }}
        >
          Start
        </button>
      )}
    </div>
  );
}
