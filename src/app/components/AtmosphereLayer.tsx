import { useEffect, useRef, useState } from 'react';
import { AMBIENT_GAP, ambientPick, durationOf, fxBus } from '../fx';
import type { AtmosphereLevel, FxKind, FxRequest, FxStrength } from '../fx';
import { play } from '../sound';

/** Twelve made-up runes, drawn as strokes in a 6 x 10 box (no font needed). */
const RUNES = [
  'M1 0V10M1 2L5 0M1 5L5 3',
  'M1 10V0L5 4V10',
  'M1 0V10M1 3L5 5L1 7',
  'M3 0V10M3 3L0 0M3 3L6 0',
  'M0 0L6 10M6 0L0 10',
  'M3 0V10M0 4L3 2L6 4',
  'M1 0V10M5 0V10M1 5L5 3',
  'M3 0L6 5L3 10L0 5Z',
  'M1 0V10M1 0L5 3L1 6L5 10',
  'M3 0V10M0 3H6M0 7H6',
  'M0 10L3 0L6 10M1 6H5',
  'M1 0V10M1 5H5V10',
];

interface Active {
  key: number;
  kind: FxKind;
  strength: FxStrength;
  motes: { left: number; delay: number; size: number; drift: number; dur: number }[];
}

/**
 * Draws atmosphere effects over the whole app and, when level is not off, sets
 * off ambient moments now and then. Ambient moments pause while the tab is
 * hidden and while `ambient` is false (the editor). `ambientSound` is false in
 * the player window, so a second screen at the table doesn't double the sound.
 */
export function AtmosphereLayer({ level, ambient, sound, ambientSound }: { level: AtmosphereLevel; ambient: boolean; sound: boolean; ambientSound: boolean }) {
  const [active, setActive] = useState<Active | null>(null);
  const soundRef = useRef(sound);
  soundRef.current = sound;
  const seq = useRef(0);

  // Show an effect when asked.
  useEffect(() => {
    if (level === 'off') return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onFx = (e: Event) => {
      const { kind, strength, cue } = (e as CustomEvent<FxRequest>).detail;
      if (cue && soundRef.current) play(cue);
      const n = kind === 'dust' ? 10 + strength * 8 : kind === 'acid' ? 6 + strength * 3 : 0;
      const motes = Array.from({ length: n }, () => ({
        left: Math.random() * 100,
        delay: Math.random() * 0.6,
        size: 1 + Math.random() * (kind === 'acid' ? 60 : 2.5),
        drift: (Math.random() - 0.5) * 40,
        dur: 1.2 + Math.random() * 1.2,
      }));
      setActive({ key: ++seq.current, kind, strength, motes });
      clearTimeout(timer);
      timer = setTimeout(() => setActive(null), durationOf(kind, strength));
    };
    fxBus.addEventListener('fx', onFx);
    return () => {
      fxBus.removeEventListener('fx', onFx);
      clearTimeout(timer);
      setActive(null);
    };
  }, [level]);

  // Ambient moments.
  useEffect(() => {
    if (level === 'off' || !ambient) return;
    const [min, max] = AMBIENT_GAP[level];
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      timer = setTimeout(
        () => {
          if (!document.hidden) {
            const { kind, strength, cue } = ambientPick(level);
            const withCue = ambientSound ? cue : undefined;
            if (kind) fxBus.dispatchEvent(new CustomEvent<FxRequest>('fx', { detail: { kind, strength, cue: withCue } }));
            else if (withCue && soundRef.current) play(withCue);
          }
          schedule();
        },
        (min + Math.random() * (max - min)) * 1000,
      );
    };
    schedule();
    return () => clearTimeout(timer);
  }, [level, ambient, ambientSound]);

  // A jolt shakes the page itself, so it goes on <body>.
  useEffect(() => {
    const cls = active && active.kind === 'jolt' ? ['fx-jolt', `fx-jolt--${active.strength}`] : [];
    if (cls.length) document.body.classList.add(...cls);
    return () => {
      if (cls.length) document.body.classList.remove(...cls);
    };
  }, [active]);

  if (!active) return null;
  return (
    <div key={active.key} className={`atmo atmo--${active.kind} atmo--s${active.strength}`} aria-hidden="true">
      {active.kind === 'arcane' && (
        <svg className="atmo__runes" viewBox="-100 -100 200 200">
          <circle r="80" />
          <circle r="66" />
          {RUNES.map((d, i) => (
            <path key={i} d={d} transform={`rotate(${i * 30}) translate(-3 -77)`} />
          ))}
        </svg>
      )}
      {active.motes.map((m, i) => (
        <span
          key={i}
          className="atmo__mote"
          style={{
            left: `${m.left}%`,
            width: `${m.size}px`,
            height: `${m.size}px`,
            animationDelay: `${m.delay}s`,
            animationDuration: `${m.dur}s`,
            ['--drift' as string]: `${m.drift}px`,
          }}
        />
      ))}
    </div>
  );
}
