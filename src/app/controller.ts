import { useEffect, useMemo, useRef, useState } from 'react';
import { ActionError, applyAction, buildView, startSession, tick } from '../engine';
import type { Action, Encounter, Ruleset, Session, View } from '../engine';
import { saveSession } from './storage';

/** What the play screen needs, whether the rules run here or on the server. */
export interface Controller {
  view: View;
  gm: boolean;
  dispatch(action: Action): void;
  error: string | null;
  clearError(): void;
  canUndo: boolean;
  undo(): void;
  /** The hacker this screen acts as. */
  actor?: string;
  setActor?(id: string): void;
  /** True when the actor is fixed (an online hacker can only be themselves). */
  fixedActor?: boolean;
}

/** Table mode: the rules run in this browser and the session lives in local storage. */
export function useLocalController(encounter: Encounter, ruleset: Ruleset, session: Session | null, gm: boolean): Controller {
  const [error, setError] = useState<string | null>(null);
  const [actor, setActor] = useState('h1');
  const undoStack = useRef<Session[]>([]);
  const live = useMemo(() => session ?? startSession(encounter, ruleset), [session, encounter, ruleset]);
  useEffect(() => {
    if (!session) saveSession(live, encounter.id);
  }, [session, live, encounter.id]);

  // Real-time countdowns run in whichever window is open.
  const running = [live.trace, live.purge].some((c) => c && c.unit === 'seconds' && !c.paused);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => {
      const next = tick(encounter, live, ruleset, { now: Date.now() });
      if (next !== live) saveSession(next, encounter.id);
    }, 500);
    return () => clearInterval(t);
  }, [running, encounter, live, ruleset]);

  const view = useMemo(() => buildView(encounter, live, ruleset, { gm }), [encounter, live, ruleset, gm]);
  const actorId = live.hackers[actor] ? actor : Object.keys(live.hackers)[0];

  return {
    view,
    gm,
    error,
    clearError: () => setError(null),
    canUndo: gm && undoStack.current.length > 0,
    undo: () => {
      const prev = undoStack.current.pop();
      if (prev) saveSession(prev, encounter.id);
    },
    actor: actorId,
    setActor,
    dispatch(action) {
      try {
        // Table mode: everyone at the table shares one device, so the player window acts with GM rights for its hackers.
        const next = applyAction(encounter, live, ruleset, action, { role: 'gm', actor: actorId, now: Date.now() });
        if (gm) undoStack.current = [...undoStack.current.slice(-49), live];
        if (action.type === 'reset') undoStack.current = [];
        saveSession(next, encounter.id);
        setError(null);
      } catch (e) {
        setError(e instanceof ActionError || e instanceof Error ? e.message : String(e));
      }
    },
  };
}
