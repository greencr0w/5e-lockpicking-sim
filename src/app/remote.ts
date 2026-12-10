import { useEffect, useRef, useState } from 'react';
import type { Action, Encounter, Role, View } from '../engine';
import type { Controller } from './controller';

export interface Member {
  userId: number;
  username: string;
  hackerId: string | null;
  online: boolean;
  gm: boolean;
}

export interface RoomState {
  code: string;
  role: Role;
  you: { userId: number; username: string; hackerId: string | null };
  ruleset: { id: string; version: number };
  secretRolls: boolean;
  canUndo: boolean;
  members: Member[];
  view: View;
  encounter?: Encounter;
}

export type RoomCommand =
  | { type: 'assign'; userId: number; hackerId: string | 'new' | null }
  | { type: 'secretRolls'; on: boolean }
  | { type: 'undo' }
  | { type: 'updateEncounter'; encounter: Encounter };

export interface Remote {
  status: 'connecting' | 'open' | 'reconnecting' | 'closed' | 'failed';
  state: RoomState | null;
  error: string | null;
  ctl: Controller | null;
  command(cmd: RoomCommand): void;
}

/** Online play: the server runs the rules and sends each person only what their role may see. */
export function useRemote(code: string): Remote {
  const [state, setState] = useState<RoomState | null>(null);
  const [status, setStatus] = useState<Remote['status']>('connecting');
  const [error, setError] = useState<string | null>(null);
  const [actor, setActor] = useState<string | undefined>(undefined);
  const ws = useRef<WebSocket | null>(null);

  useEffect(() => {
    let stopped = false;
    let attempt = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const connect = () => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const sock = new WebSocket(`${proto}//${window.location.host}/ws`);
      ws.current = sock;
      sock.onopen = () => {
        attempt = 0;
        setStatus('open');
        sock.send(JSON.stringify({ t: 'join', code }));
      };
      sock.onmessage = (ev) => {
        const msg = JSON.parse(String(ev.data)) as { t: string; message?: string } & RoomState;
        if (msg.t === 'state') setState(msg);
        else if (msg.t === 'error') setError(msg.message ?? 'Error');
        else if (msg.t === 'closed') {
          stopped = true;
          setStatus('closed');
        }
      };
      sock.onclose = () => {
        if (stopped) return;
        attempt++;
        // Reconnect by itself, backing off up to 15 seconds.
        setStatus(attempt > 8 ? 'failed' : 'reconnecting');
        timer = setTimeout(connect, Math.min(15000, 500 * 2 ** attempt));
      };
    };
    connect();
    return () => {
      stopped = true;
      clearTimeout(timer);
      ws.current?.close();
    };
  }, [code]);

  const send = (msg: unknown) => {
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify(msg));
    else setError('Not connected. Reconnecting…');
  };

  const gm = state?.role === 'gm';
  const actorId = gm ? (actor && state?.view.hackers.some((h) => h.id === actor) ? actor : state?.view.hackers[0]?.id) : (state?.you.hackerId ?? undefined);

  const ctl: Controller | null = state
    ? {
        view: state.view,
        gm,
        error,
        clearError: () => setError(null),
        canUndo: state.canUndo,
        undo: () => send({ t: 'room', cmd: { type: 'undo' } }),
        actor: actorId,
        setActor: gm ? setActor : undefined,
        fixedActor: !gm,
        dispatch(action: Action) {
          setError(null);
          send({ t: 'act', action, actor: actorId });
        },
      }
    : null;

  return { status, state, error, ctl, command: (cmd) => send({ t: 'room', cmd }) };
}
