import type { Encounter, Session } from '../engine';

/** Talks to the self-hosted server. Everything works without it (table mode). */

export interface Me {
  id: number;
  username: string;
  role: 'admin' | 'user';
}

/** A lock someone shared to this server's template library. */
export interface SharedTemplate {
  id: string;
  name: string;
  description: string;
  rulesetId: string;
  nodeCount: number;
  createdAt: string;
  author: string;
  mine: boolean;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/${path}`, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError(0, 'The server cannot be reached');
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new ApiError(res.status, data.error ?? `Server error ${res.status}`);
  return data as T;
}

export const api = {
  status: () => call<{ setupNeeded: boolean; user: Me | null }>('GET', 'status'),
  me: () => call<{ user: Me }>('GET', 'me').then((r) => r.user),
  setup: (username: string, password: string) => call<{ user: Me }>('POST', 'setup', { username, password }).then((r) => r.user),
  login: (username: string, password: string) => call<{ user: Me }>('POST', 'login', { username, password }).then((r) => r.user),
  logout: () => call('POST', 'logout', {}),
  invite: () => call<{ token: string }>('POST', 'invites', {}).then((r) => r.token),
  inviteInfo: (token: string) => call<{ purpose: 'signup' | 'reset'; username: string | null }>('GET', `invites/${encodeURIComponent(token)}`),
  register: (token: string, username: string, password: string) =>
    call<{ user: Me }>('POST', 'register', { token, username, password }).then((r) => r.user),
  users: () => call<{ users: Me[] }>('GET', 'users').then((r) => r.users),
  createUser: (username: string, password: string) => call<{ user: Me }>('POST', 'users', { username, password }).then((r) => r.user),
  setUserPassword: (userId: number, password: string) => call('POST', `users/${userId}/password`, { password }),
  resetLink: (userId: number) => call<{ token: string }>('POST', `users/${userId}/reset`, {}).then((r) => r.token),
  encounters: () => call<{ encounters: unknown[] }>('GET', 'encounters').then((r) => r.encounters),
  putEncounter: (enc: Encounter, snapshot = false) => call('PUT', `encounters/${encodeURIComponent(enc.id)}`, { encounter: enc, snapshot }),
  deleteEncounter: (id: string) => call('DELETE', `encounters/${encodeURIComponent(id)}`),
  rooms: () => call<{ rooms: { code: string; name: string; encounterId?: string; updatedAt: number }[] }>('GET', 'rooms').then((r) => r.rooms),
  createRoom: (encounter: Encounter, session: Session | null) => call<{ code: string }>('POST', 'rooms', { encounter, session }).then((r) => r.code),
  closeRoom: (code: string) => call('DELETE', `rooms/${encodeURIComponent(code)}`),
  templates: () => call<{ templates: SharedTemplate[] }>('GET', 'templates').then((r) => r.templates),
  template: (id: string) => call<{ encounter: unknown }>('GET', `templates/${encodeURIComponent(id)}`).then((r) => r.encounter),
  shareTemplate: (encounter: Encounter, name: string, description: string) =>
    call<{ id: string }>('POST', 'templates', { encounter, name, description }).then((r) => r.id),
  deleteTemplate: (id: string) => call('DELETE', `templates/${encodeURIComponent(id)}`),
};

export const linkFor = (hash: string) => `${window.location.origin}${window.location.pathname}#/${hash}`;
