import { importFile, readEncounter, reconcileSession } from '../engine';
import type { Encounter, Session } from '../engine';
import { findRuleset } from '../rulesets';

/**
 * Local save in the browser. Every change is written at once; the last 10
 * versions of each encounter are kept. Other windows on the same device
 * (the player view) follow along through the "storage" event.
 */

const K = {
  index: 'eghs.library.v1',
  enc: (id: string) => `eghs.enc.${id}`,
  versions: (id: string) => `eghs.versions.${id}`,
  session: (id: string) => `eghs.session.${id}`,
  lastExport: 'eghs.lastExport',
  prefs: 'eghs.prefs',
};

export const MAX_VERSIONS = 10;
/** Minimum gap between automatic version snapshots. */
export const VERSION_GAP_MS = 5 * 60 * 1000;

export interface Version {
  savedAt: string;
  encounter: Encounter;
}

function read<T>(key: string): T | null {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  localStorage.setItem(key, JSON.stringify(value));
  bus.dispatchEvent(new CustomEvent('change', { detail: key }));
}

/** Same-window change notifications ("storage" events only fire in other windows). */
export const bus = new EventTarget();

export function listIds(): string[] {
  return read<string[]>(K.index) ?? [];
}

export function loadEncounter(id: string): Encounter | null {
  const raw = read<unknown>(K.enc(id));
  if (!raw) return null;
  try {
    return readEncounter(raw);
  } catch {
    return null;
  }
}

export function loadAll(): Encounter[] {
  return listIds()
    .map(loadEncounter)
    .filter((e): e is Encounter => !!e)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function saveEncounter(enc: Encounter, opts: { snapshot?: boolean } = {}) {
  const prev = loadEncounter(enc.id);
  const ids = listIds();
  if (!ids.includes(enc.id)) write(K.index, [...ids, enc.id]);
  if (prev) {
    const versions = loadVersions(enc.id);
    const last = versions[0];
    const due = !last || Date.now() - Date.parse(last.savedAt) > VERSION_GAP_MS;
    if (opts.snapshot || due) {
      write(K.versions(enc.id), [{ savedAt: new Date().toISOString(), encounter: prev }, ...versions].slice(0, MAX_VERSIONS));
    }
  }
  write(K.enc(enc.id), enc);
}

/** Writes an encounter as-is (used when pulling from the server; no version snapshot). */
export function writeEncounterRaw(enc: Encounter) {
  const ids = listIds();
  if (!ids.includes(enc.id)) write(K.index, [...ids, enc.id]);
  write(K.enc(enc.id), enc);
}

export function loadVersions(id: string): Version[] {
  return read<Version[]>(K.versions(id)) ?? [];
}

export function deleteEncounter(id: string) {
  write(K.index, listIds().filter((i) => i !== id));
  localStorage.removeItem(K.enc(id));
  localStorage.removeItem(K.versions(id));
  localStorage.removeItem(K.session(id));
  bus.dispatchEvent(new CustomEvent('change', { detail: K.index }));
}

export function loadSession(enc: Encounter): Session | null {
  const s = read<Session>(K.session(enc.id));
  return s ? reconcileSession(enc, s, findRuleset(enc.ruleset.id, enc.ruleset.version)) : null;
}

export function saveSession(s: Session | null, encId: string) {
  if (s) write(K.session(encId), s);
  else {
    localStorage.removeItem(K.session(encId));
    bus.dispatchEvent(new CustomEvent('change', { detail: K.session(encId) }));
  }
}

/** Imports encounters. Clashing ids get a copy rather than overwriting. */
export function importEncounters(text: string): Encounter[] {
  const encs = importFile(text);
  const existing = new Set(listIds());
  return encs.map((e) => {
    const enc = existing.has(e.id) ? { ...e, id: `${e.id}_copy${Date.now().toString(36)}`, name: `${e.name} (imported)` } : e;
    saveEncounter(enc);
    return enc;
  });
}

export function markExported() {
  write(K.lastExport, new Date().toISOString());
}

export function lastExport(): string | null {
  return read<string>(K.lastExport);
}

export interface Prefs {
  reduceMotion: boolean;
  /** Candlelight (the key is older than the theme). */
  scanlines: boolean;
  sound: boolean;
  volume: number;
  /** Candle gusts, dust and event effects. */
  atmosphere: 'off' | 'subtle' | 'intense';
  /** Button taps and the quill scratching as the chronicle is written. */
  uiSounds: boolean;
}

export function loadPrefs(): Prefs {
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  return { reduceMotion: reduce, scanlines: true, sound: true, volume: 0.5, atmosphere: 'subtle', uiSounds: true, ...(read<Partial<Prefs>>(K.prefs) ?? {}) };
}

export function savePrefs(p: Prefs) {
  write(K.prefs, p);
}

export function download(filename: string, text: string) {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'network';
