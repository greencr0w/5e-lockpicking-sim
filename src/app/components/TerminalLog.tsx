import { useEffect, useRef, useState } from 'react';
import type { LogEntry } from '../../engine';

/** The terminal log. New lines type out unless motion is reduced. */
export function TerminalLog({ entries, reduceMotion, showGmOnly = false }: { entries: LogEntry[]; reduceMotion: boolean; showGmOnly?: boolean }) {
  const shown = showGmOnly ? entries : entries.filter((e) => !e.gmOnly);
  const end = useRef<HTMLDivElement>(null);
  const lastId = useRef<number>(shown.at(-1)?.id ?? 0);
  const [typingId, setTypingId] = useState<number | null>(null);
  const [chars, setChars] = useState(0);

  const newest = shown.at(-1);
  useEffect(() => {
    if (!newest || newest.id === lastId.current) return;
    lastId.current = newest.id;
    if (reduceMotion) return;
    setTypingId(newest.id);
    setChars(0);
    const len = newest.text.length;
    const t = setInterval(() => {
      setChars((c) => {
        if (c >= len) {
          clearInterval(t);
          setTypingId(null);
          return c;
        }
        return c + 2;
      });
    }, 12);
    return () => clearInterval(t);
  }, [newest, reduceMotion]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [shown.length, chars]);

  return (
    <div className="terminal" role="log" aria-live="polite" aria-label="Terminal log">
      {shown.map((e) => (
        <div key={e.id} className={`terminal__line terminal__line--${e.kind}${e.gmOnly ? ' terminal__line--gmonly' : ''}`}>
          <span className="terminal__prompt" aria-hidden="true">
            {e.kind === 'failure' ? '!!' : e.kind === 'warning' ? '/!\\' : e.kind === 'gm' ? 'GM' : '>'}
          </span>{' '}
          {e.id === typingId ? e.text.slice(0, chars) : e.text}
          {e.id === typingId && <span className="cursor">_</span>}
        </div>
      ))}
      <div ref={end} />
    </div>
  );
}
