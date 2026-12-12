import { useRef } from 'react';
import type { ViewCountdown } from '../../engine';

/**
 * Patrol flourish: a guard's lantern light creeps in from the edge of the screen
 * as the patrol comes round. Purely for show, under everything you click; with
 * Reduce motion on it stops flickering but still grows.
 */
export function PatrolLantern({ clock, now }: { clock: ViewCountdown; now: number }) {
  const left = clock.unit === 'rounds' || clock.endsAt === null ? clock.remaining : Math.max(0, (clock.endsAt - now) / 1000);
  // The most time seen so far stands in for the whole round (a distraction adds time).
  const most = useRef(left);
  if (left > most.current) most.current = left;
  const gone = Math.min(1, Math.max(0, most.current > 0 ? 1 - left / most.current : 1));
  return (
    <div
      className={`patrol-lantern ${gone >= 0.75 ? 'is-near' : ''} ${clock.paused ? 'is-paused' : ''}`}
      style={{ '--p': gone.toFixed(3) } as React.CSSProperties}
      aria-hidden="true"
    />
  );
}
