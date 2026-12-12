import { useEffect, useState } from 'react';
import type { Encounter } from '../../engine';
import { findRuleset } from '../../rulesets';
import { api, linkFor } from '../api';
import type { Me } from '../api';
import { go } from '../hooks';
import { useRemote } from '../remote';
import type { Member, Remote } from '../remote';
import { signOut, signedIn, useAuth } from '../session-store';
import { loadEncounter, loadSession } from '../storage';
import type { Prefs } from '../storage';
import { Console } from './Console';

function Page({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="screen screen--library">
      <div className="library narrow">
        <h1 className="glow">{title}</h1>
        {children}
      </div>
    </div>
  );
}

function Err({ text }: { text: string | null }) {
  return text ? (
    <p className="banner banner--error" role="alert">
      {text}
    </p>
  ) : null;
}

function CopyLink({ url, label }: { url: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="inline-form">
      <input readOnly value={url} aria-label={label} onFocus={(e) => e.currentTarget.select()} />
      <button
        className="btn"
        onClick={() => {
          void navigator.clipboard?.writeText(url).then(() => setDone(true));
        }}
      >
        {done ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

/** Sign in, or first-time setup of the admin account. */
export function Login({ next }: { next?: string }) {
  const auth = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!auth.checked) return <Page title="Sign in">Checking the server…</Page>;
  if (!auth.server)
    return (
      <Page title="Sign in">
        <p>This copy of the app has no server, so online play is off. Table mode still works.</p>
      </Page>
    );
  const setup = auth.setupNeeded;
  return (
    <Page title={setup ? 'Create the admin account' : 'Sign in'}>
      {setup && <p className="hint">Nobody has signed up yet. This first account is the admin: it can make player accounts, invite players and reset passwords.</p>}
      <Err text={error} />
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          setBusy(true);
          try {
            const me = setup
              ? await api.setup(String(f.get('username')), String(f.get('password')))
              : await api.login(String(f.get('username')), String(f.get('password')));
            signedIn(me);
            go(next ?? '');
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="field">
          Username
          <input name="username" autoComplete="username" required />
        </label>
        <label className="field">
          Password {setup && <span className="hint">(at least 8 characters)</span>}
          <input name="password" type="password" autoComplete={setup ? 'new-password' : 'current-password'} required minLength={setup ? 8 : 1} />
        </label>
        <button className="btn btn--primary" disabled={busy}>
          {setup ? 'Create admin account' : 'Sign in'}
        </button>
      </form>
      {!setup && <p className="hint">No account? Ask your GM for your sign-in details or an invite link.</p>}
    </Page>
  );
}

/** Sign up from an invite link, or set a new password from a reset link. */
export function Invite({ token }: { token: string }) {
  const [info, setInfo] = useState<{ purpose: 'signup' | 'reset'; username: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.inviteInfo(token).then(setInfo, (e: Error) => setError(e.message));
  }, [token]);
  const reset = info?.purpose === 'reset';
  return (
    <Page title={reset ? 'Set a new password' : 'Join with an invite'}>
      <Err text={error} />
      {info && (
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            try {
              signedIn(await api.register(token, String(f.get('username') ?? ''), String(f.get('password'))));
              go('join');
            } catch (err) {
              setError((err as Error).message);
            }
          }}
        >
          {reset ? (
            <p>
              Account: <strong>{info.username}</strong>
            </p>
          ) : (
            <label className="field">
              Choose a username
              <input name="username" autoComplete="username" required pattern="[A-Za-z0-9_.\-]{2,32}" />
            </label>
          )}
          <label className="field">
            Password <span className="hint">(at least 8 characters)</span>
            <input name="password" type="password" autoComplete="new-password" required minLength={8} />
          </label>
          <button className="btn btn--primary">{reset ? 'Save password' : 'Create account'}</button>
        </form>
      )}
    </Page>
  );
}

/** Enter a room code. */
export function Join() {
  const auth = useAuth();
  if (auth.checked && !auth.me) return <Login next="join" />;
  return (
    <Page title="Join a game">
      <form
        className="inline-form"
        onSubmit={(e) => {
          e.preventDefault();
          const code = String(new FormData(e.currentTarget).get('code') ?? '')
            .trim()
            .toUpperCase();
          if (code) go(`room/${code}`);
        }}
      >
        <input name="code" placeholder="Room code" aria-label="Room code" autoCapitalize="characters" maxLength={6} required />
        <button className="btn btn--primary">Join</button>
      </form>
      <p className="hint">You join as a spectator. The GM can make you a lockpicker.</p>
    </Page>
  );
}

/** A readable random password, for accounts the GM makes ahead of a game. */
function makePassword(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const s = Array.from(bytes, (b) => chars[b % chars.length]).join('');
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
}

/** Admin form: make a player account with a password, or set a new password for an existing one. */
function PasswordForm({
  submitLabel,
  withUsername,
  onSubmit,
}: {
  submitLabel: string;
  withUsername: boolean;
  onSubmit: (username: string, password: string) => Promise<void>;
}) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState(makePassword);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="inline-form pw-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await onSubmit(username.trim(), password);
          setUsername('');
          setPassword(makePassword());
        } finally {
          setBusy(false);
        }
      }}
    >
      {withUsername && (
        <input
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="Username"
          aria-label="Username"
          autoComplete="off"
          spellCheck={false}
          pattern="[A-Za-z0-9_.\-]{2,32}"
          required
        />
      )}
      {/* Shown in plain text: the GM has to pass it on. */}
      <input
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        placeholder="Password"
        aria-label="Password"
        autoComplete="off"
        spellCheck={false}
        minLength={8}
        required
      />
      <button type="button" className="btn" onClick={() => setPassword(makePassword())} title="Make a new random password">
        Generate
      </button>
      <button className="btn btn--primary" disabled={busy}>
        {submitLabel}
      </button>
    </form>
  );
}

/** Account page: invite links, admin password resets, open rooms, sign out. */
export function Account() {
  const auth = useAuth();
  const [invite, setInvite] = useState<string | null>(null);
  const [users, setUsers] = useState<Me[] | null>(null);
  const [reset, setReset] = useState<{ username: string; url: string } | null>(null);
  const [made, setMade] = useState<{ username: string; password: string; isNew: boolean } | null>(null);
  const [setPwFor, setSetPwFor] = useState<number | null>(null);
  const [rooms, setRooms] = useState<{ code: string; name: string; updatedAt: number }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const me = auth.me;
  useEffect(() => {
    if (!me) return;
    api.rooms().then(setRooms, () => undefined);
    if (me.role === 'admin') api.users().then(setUsers, () => undefined);
  }, [me]);
  if (auth.checked && !me) return <Login next="account" />;
  if (!me) return <Page title="Account">Loading…</Page>;
  return (
    <Page title={me.username}>
      <Err text={error} />
      <h2>Invite a player</h2>
      <p className="hint">Each link makes one account and lasts 7 days.</p>
      <button
        className="btn"
        onClick={async () => {
          try {
            setInvite(linkFor(`invite/${await api.invite()}`));
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      >
        New invite link
      </button>
      {invite && <CopyLink url={invite} label="Invite link" />}

      <h2>Your rooms</h2>
      {rooms.length === 0 && <p className="hint">None. Start one from a network's Run screen with "Play online".</p>}
      <ul className="list">
        {rooms.map((r) => (
          <li key={r.code}>
            <span>
              <strong>{r.code}</strong> · {r.name}
            </span>
            <span className="btn-row">
              <a className="btn" href={`#/room/${r.code}`}>
                Open
              </a>
              <button
                className="btn btn--danger"
                onClick={async () => {
                  if (!window.confirm(`Close room ${r.code}? Players are disconnected.`)) return;
                  await api.closeRoom(r.code).catch(() => undefined);
                  setRooms((rs) => rs.filter((x) => x.code !== r.code));
                }}
              >
                Close
              </button>
            </span>
          </li>
        ))}
      </ul>

      {users && (
        <>
          <h2>Users (admin)</h2>
          <h3>Make a player account</h3>
          <p className="hint">Set up accounts before the game and hand out the username and password, so players can sign in without an invite link.</p>
          <PasswordForm
            submitLabel="Create account"
            withUsername
            onSubmit={async (username, password) => {
              try {
                setError(null);
                const user = await api.createUser(username, password);
                setUsers((us) => [...(us ?? []), user].sort((x, y) => x.username.localeCompare(y.username)));
                setMade({ username: user.username, password, isNew: true });
              } catch (e) {
                setError((e as Error).message);
                throw e;
              }
            }}
          />
          {made && (
            <>
              <p className="hint">
                {made.isNew ? 'Account made.' : 'Password changed; their old sign-ins have ended.'} Give these to {made.username}. The password isn't shown again.
              </p>
              <CopyLink url={`Username: ${made.username}  Password: ${made.password}`} label="Sign-in details" />
            </>
          )}
          <ul className="list">
            {users.map((u) => (
              <li key={u.id}>
                <span>
                  {u.username} {u.role === 'admin' && <span className="hint">(admin)</span>}
                </span>
                <span className="btn-row">
                  <button className="btn" onClick={() => setSetPwFor(setPwFor === u.id ? null : u.id)} aria-expanded={setPwFor === u.id}>
                    Set password
                  </button>
                  <button
                    className="btn"
                    onClick={async () => {
                      try {
                        setReset({ username: u.username, url: linkFor(`invite/${await api.resetLink(u.id)}`) });
                      } catch (e) {
                        setError((e as Error).message);
                      }
                    }}
                  >
                    Password reset link
                  </button>
                </span>
                {setPwFor === u.id && (
                  <PasswordForm
                    submitLabel="Save password"
                    withUsername={false}
                    onSubmit={async (_, password) => {
                      try {
                        setError(null);
                        await api.setUserPassword(u.id, password);
                        setSetPwFor(null);
                        if (u.id === me.id) {
                          await signOut();
                          go('login');
                          return;
                        }
                        setMade({ username: u.username, password, isNew: false });
                      } catch (e) {
                        setError((e as Error).message);
                        throw e;
                      }
                    }}
                  />
                )}
              </li>
            ))}
          </ul>
          {reset && (
            <>
              <p className="hint">Send this to {reset.username}. It signs them out everywhere once used.</p>
              <CopyLink url={reset.url} label="Reset link" />
            </>
          )}
        </>
      )}

      <h2>Sign out</h2>
      <button
        className="btn"
        onClick={async () => {
          await signOut();
          go('');
        }}
      >
        Sign out
      </button>
    </Page>
  );
}

/** "Play online" on the GM's Run screen: reopens this lock's room, or copies the lock and session to a new one. */
export function GoOnline({ encounter }: { encounter: Encounter }) {
  const auth = useAuth();
  const [busy, setBusy] = useState(false);
  if (!auth.server) return null;
  if (!auth.me)
    return (
      <a className="btn" href={`#/login`} title="Sign in to play online">
        Play online
      </a>
    );
  return (
    <button
      className="btn"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          // Reopen this lock's room if one is already open, so players keep the same code.
          const open = (await api.rooms().catch(() => [])).find((r) => r.encounterId === encounter.id);
          const code = open?.code ?? (await api.createRoom(encounter, loadSession(encounter)));
          go(`room/${code}`);
        } catch (e) {
          window.alert((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      Play online
    </button>
  );
}

/** An online room, for the GM or a player. */
export function Room({ code, prefs }: { code: string; prefs: Prefs }) {
  const auth = useAuth();
  const remote = useRemote(code);
  if (auth.checked && !auth.me) return <Login next={`room/${code}`} />;
  const { state, ctl } = remote;
  if (remote.status === 'closed') return <Page title="Room closed">The GM closed this room.</Page>;
  if (!state || !ctl)
    return (
      <Page title={`Room ${code}`}>
        <Err text={remote.error} />
        <p>{remote.status === 'failed' ? 'Cannot reach the server.' : 'Connecting…'}</p>
        <a className="btn" href="#/join">
          Back
        </a>
      </Page>
    );
  const ruleset = findRuleset(state.ruleset.id, state.ruleset.version);
  if (!ruleset) return <Page title={`Room ${code}`}>This app version does not have the rules this room uses. Reload the page.</Page>;
  const gm = state.role === 'gm';
  return (
    <Console
      ctl={ctl}
      ruleset={ruleset}
      prefs={prefs}
      toolbarExtra={
        <>
          <span className={`chip ${remote.status === 'open' ? '' : 'chip--warn'}`} title="Room code">
            {state.code}
            {remote.status !== 'open' ? ' · reconnecting' : ''}
          </span>
          {!gm && <span className="chip">{state.role === 'hacker' ? `You: ${state.view.hackers.find((h) => h.id === state.you.hackerId)?.name ?? 'hacker'}` : 'Spectating'}</span>}
        </>
      }
      sideExtra={gm ? <RoomPanel remote={remote} /> : null}
    />
  );
}

function RoomPanel({ remote }: { remote: Remote }) {
  const state = remote.state!;
  const players = state.members.filter((m) => !m.gm);
  const local = state.encounter ? loadEncounter(state.encounter.id) : null;
  const newer = local && state.encounter && local.updatedAt > state.encounter.updatedAt;
  return (
    <details className="panel" open>
      <summary>Room {state.code}</summary>
      <p className="hint">Players sign in, choose Join and enter the code. Or send them this link:</p>
      <CopyLink url={linkFor(`room/${state.code}`)} label="Room link" />
      <h3>Players ({players.length})</h3>
      {players.length === 0 && <p className="hint">Nobody has joined yet.</p>}
      {players.map((m) => (
        <MemberRow key={m.userId} m={m} hackers={state.view.hackers} onAssign={(hackerId) => remote.command({ type: 'assign', userId: m.userId, hackerId })} />
      ))}
      <label className="check">
        <input type="checkbox" checked={state.secretRolls} onChange={(e) => remote.command({ type: 'secretRolls', on: e.target.checked })} />
        Secret rolls (the server rolls for hackers; players don't see totals or DCs in the log)
      </label>
      {newer && (
        <button className="btn" onClick={() => remote.command({ type: 'updateEncounter', encounter: local })}>
          Send my lock edits to this room
        </button>
      )}
      <div className="btn-row">
        {state.encounter && (
          <a className="btn" href={`#/edit/${state.encounter.id}`}>
            Edit lock
          </a>
        )}
        <button
          className="btn btn--danger"
          onClick={async () => {
            if (!window.confirm('Close this room? Everyone is disconnected.')) return;
            await api.closeRoom(state.code).catch(() => undefined);
            go('account');
          }}
        >
          Close room
        </button>
      </div>
    </details>
  );
}

function MemberRow({ m, hackers, onAssign }: { m: Member; hackers: { id: string; name: string }[]; onAssign(h: string | 'new' | null): void }) {
  return (
    <div className="row inline-form">
      <span title={m.online ? 'Online' : 'Offline'}>
        {m.online ? '●' : '○'} {m.username}
      </span>
      <select aria-label={`Role for ${m.username}`} value={m.hackerId ?? ''} onChange={(e) => onAssign(e.target.value === '' ? null : e.target.value)}>
        <option value="">Spectator</option>
        {hackers.map((h) => (
          <option key={h.id} value={h.id}>
            Lockpicker: {h.name}
          </option>
        ))}
        <option value="new">New lockpicker named {m.username}</option>
      </select>
    </div>
  );
}

export { loadSession };
