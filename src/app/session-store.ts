import { useSyncExternalStore } from 'react';
import { readEncounter } from '../engine';
import type { Encounter } from '../engine';
import { api } from './api';
import type { Me } from './api';
import { bus, listIds, loadEncounter, writeEncounterRaw } from './storage';

/**
 * Who is signed in, and two-way sync of encounters with the server.
 * Without a server (or signed out) the app keeps working from local storage.
 */

interface AuthState {
  checked: boolean;
  /** False when there is no server (static hosting, offline). */
  server: boolean;
  setupNeeded: boolean;
  me: Me | null;
  sync: 'idle' | 'syncing' | 'error';
}

let state: AuthState = { checked: false, server: false, setupNeeded: false, me: null, sync: 'idle' };
const listeners = new Set<() => void>();
const set = (p: Partial<AuthState>) => {
  state = { ...state, ...p };
  listeners.forEach((l) => l());
};

export function useAuth(): AuthState {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
  );
}

export async function refreshAuth() {
  try {
    const st = await api.status();
    const me: Me | null = st.user ?? null;
    set({ checked: true, server: true, setupNeeded: st.setupNeeded, me });
    if (me) void pullAll();
  } catch {
    set({ checked: true, server: false, me: null });
  }
}

export function signedIn(me: Me) {
  set({ me, setupNeeded: false });
  void pullAll();
}

export async function signOut() {
  await api.logout().catch(() => undefined);
  set({ me: null });
}

let pulling = false;
const pending = new Map<string, ReturnType<typeof setTimeout>>();

/** Merge server and local libraries: newest edit wins, both sides end up with everything. */
export async function pullAll() {
  if (!state.me) return;
  set({ sync: 'syncing' });
  try {
    const remote = (await api.encounters()).map((r) => {
      try {
        return readEncounter(r);
      } catch {
        return null;
      }
    });
    const remoteById = new Map<string, Encounter>();
    for (const r of remote) if (r) remoteById.set(r.id, r);
    pulling = true;
    try {
      for (const r of remoteById.values()) {
        const local = loadEncounter(r.id);
        if (!local || local.updatedAt < r.updatedAt) writeEncounterRaw(r);
      }
    } finally {
      pulling = false;
    }
    for (const id of listIds()) {
      const local = loadEncounter(id);
      const r = remoteById.get(id);
      if (local && (!r || r.updatedAt < local.updatedAt)) await api.putEncounter(local);
    }
    set({ sync: 'idle' });
  } catch {
    set({ sync: 'error' });
  }
}

// Push local edits to the server shortly after they happen.
bus.addEventListener('change', (e) => {
  const key = (e as CustomEvent<string>).detail;
  if (pulling || !state.me || !key?.startsWith('eghs.enc.')) return;
  const id = key.slice('eghs.enc.'.length);
  clearTimeout(pending.get(id));
  pending.set(
    id,
    setTimeout(() => {
      pending.delete(id);
      const enc = loadEncounter(id);
      if (!enc) return;
      set({ sync: 'syncing' });
      api
        .putEncounter(enc)
        .then(() => set({ sync: 'idle' }))
        .catch(() => set({ sync: 'error' }));
    }, 1500),
  );
});

/** Deleting on this device also deletes on the server. */
export function deleteRemote(id: string) {
  if (state.me) void api.deleteEncounter(id).catch(() => undefined);
}
