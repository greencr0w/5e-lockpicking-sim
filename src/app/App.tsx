import { useEffect, useRef, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AtmosphereLayer } from './components/AtmosphereLayer';
import { trigger } from './fx';
import type { AtmosphereLevel } from './fx';
import { play, setVolume } from './sound';
import { findRuleset } from '../rulesets';
import { go, useHashRoute, useStorageTick } from './hooks';
import { APP_NAME, APP_SUBTITLE } from './meta';
import { Credits } from './screens/Credits';
import { Editor } from './screens/Editor';
import { Help } from './screens/Help';
import { Library } from './screens/Library';
import { Account, Invite, Join, Login, Room } from './screens/Online';
import { refreshAuth, useAuth } from './session-store';
import { Play } from './screens/Play';
import { Run } from './screens/Run';
import { loadAll, loadEncounter, loadPrefs, loadSession, savePrefs } from './storage';
import type { Prefs } from './storage';

export function App() {
  useStorageTick();
  const [view, id] = useHashRoute();
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs);
  const setPref = (p: Partial<Prefs>) => {
    const next = { ...prefs, ...p };
    setPrefs(next);
    savePrefs(next);
  };

  const auth = useAuth();
  useEffect(() => {
    void refreshAuth();
  }, []);

  useEffect(() => {
    document.body.classList.toggle('scanlines', prefs.scanlines && !prefs.reduceMotion);
    document.body.classList.toggle('reduce-motion', prefs.reduceMotion);
    setVolume(prefs.volume);
  }, [prefs]);

  // Soft taps on buttons and links.
  const clicks = prefs.sound && prefs.uiSounds;
  useEffect(() => {
    if (!clicks) return;
    const onDown = (e: PointerEvent) => {
      const el = e.target as Element | null;
      if (el?.closest?.('button, .btn, a, select, summary, input[type="checkbox"], input[type="radio"]')) play('click');
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [clicks]);

  const isPlayerWindow = view === 'play';
  let body: React.ReactNode;
  const encounter = id ? loadEncounter(id) : null;
  const ruleset = encounter ? findRuleset(encounter.ruleset.id, encounter.ruleset.version) : undefined;

  if (view === 'credits') body = <Credits />;
  else if (view === 'help') body = <Help />;
  else if (view === 'login') body = <Login next={id} />;
  else if (view === 'invite' && id) body = <Invite token={id} />;
  else if (view === 'join') body = <Join />;
  else if (view === 'account') body = <Account />;
  else if (view === 'room' && id) body = <Room code={id.toUpperCase()} prefs={prefs} />;
  else if (!view || !id) body = <Library encounters={loadAll()} />;
  else if (!encounter) body = <Missing text="That lock is not on this device." />;
  else if (!ruleset)
    body = <Missing text={`This lock needs the ${encounter.ruleset.id} rules (version ${encounter.ruleset.version}), which this version of the app does not have.`} />;
  else if (view === 'edit') body = <Editor encounter={encounter} ruleset={ruleset} />;
  else if (view === 'run') body = <Run encounter={encounter} ruleset={ruleset} session={loadSession(encounter)} prefs={prefs} />;
  else if (view === 'play') body = <Play encounter={encounter} ruleset={ruleset} session={loadSession(encounter)} prefs={prefs} />;
  else body = <Missing text="Page not found." />;

  return (
    <div className="app">
      <header className="topbar">
        {isPlayerWindow ? (
          <span className="brand">
            {APP_NAME} <small>player view</small>
          </span>
        ) : (
          <a className="brand" href="#/" onClick={() => go('')}>
            {APP_NAME} <small>{APP_SUBTITLE}</small>
          </a>
        )}
        <span className="spacer" />
        <Vigil />
        <label className="check" title="Sound on or off. Volume is under Effects.">
          <input type="checkbox" checked={prefs.sound} onChange={(e) => setPref({ sound: e.target.checked })} /> Sound
        </label>
        <EffectsMenu prefs={prefs} setPref={setPref} />
        {!isPlayerWindow && auth.server && (
          <>
            <a className="link" href="#/join">
              Join
            </a>
            {auth.me ? (
              <a className="link" href="#/account">
                {auth.me.username}
              </a>
            ) : (
              <a className="link" href="#/login">
                Sign in
              </a>
            )}
          </>
        )}
        {!isPlayerWindow && (
          <a className="link" href="#/help">
            How to play
          </a>
        )}
        {!isPlayerWindow && (
          <a className="link" href="#/credits">
            Credits
          </a>
        )}
      </header>
      <main>
        <ErrorBoundary key={`${view}/${id ?? ''}`} backLabel="Back to locks">
          {body}
        </ErrorBoundary>
      </main>
      {!prefs.reduceMotion && (
        <AtmosphereLayer level={prefs.atmosphere} ambient={view !== 'edit'} sound={prefs.sound} ambientSound={!isPlayerWindow} />
      )}
    </div>
  );
}

/** The monastic hour of the night or day, by local time. */
export function canonicalHour(h: number): string {
  if (h < 3) return 'Matins';
  if (h < 6) return 'Lauds';
  if (h < 9) return 'Prime';
  if (h < 12) return 'Terce';
  if (h < 15) return 'Sext';
  if (h < 18) return 'Nones';
  if (h < 21) return 'Vespers';
  return 'Compline';
}

/** A guttering candle and the hour, in the title bar. The flame leans when a draught passes. */
function Vigil() {
  const [hour, setHour] = useState(() => new Date().getHours());
  useEffect(() => {
    const t = setInterval(() => setHour(new Date().getHours()), 60_000);
    return () => clearInterval(t);
  }, []);
  return (
    <span className="vigil" title="The hour, by the bells">
      <svg className="vigil__candle" viewBox="0 0 16 28" aria-hidden="true">
        <ellipse className="vigil__halo" cx="8" cy="7" rx="7" ry="7" />
        <path className="vigil__flame" d="M8 1 C10.5 5 11 7.5 8 11 C5 7.5 5.5 5 8 1 Z" />
        <path d="M5 12 h6 v13 h-6 z" fill="#d8c8a4" />
        <path d="M5 12 q1.5 3 0 5" stroke="#bfae88" fill="none" />
        <path d="M2 25 h12 v2 h-12 z" fill="var(--iron-hi)" />
      </svg>
      <span className="vigil__hour">{canonicalHour(hour)}</span>
    </span>
  );
}

const LEVELS: { id: AtmosphereLevel; label: string }[] = [
  { id: 'off', label: 'Off' },
  { id: 'subtle', label: 'Subtle' },
  { id: 'intense', label: 'Intense' },
];

/** Light, atmosphere and sound settings, in a drop-down so the top bar stays short. */
function EffectsMenu({ prefs, setPref }: { prefs: Prefs; setPref: (p: Partial<Prefs>) => void }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (ref.current?.open && !ref.current.contains(e.target as Node)) ref.current.open = false;
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && ref.current) ref.current.open = false;
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', esc);
    };
  }, []);
  const still = prefs.reduceMotion;
  const off = still || prefs.atmosphere === 'off';
  const tryFx = (kind: Parameters<typeof trigger>[0], cue: Parameters<typeof play>[0]) => {
    if (prefs.sound) play(cue);
    trigger(kind, 2);
  };
  return (
    <details className="fxmenu" ref={ref}>
      <summary className="link" title="Candlelight, atmosphere and volume">
        Effects
      </summary>
      <div className="fxmenu__panel">
        <label className="check" title="Flickering candle glow, soot vignette and grain">
          <input type="checkbox" checked={prefs.scanlines} onChange={(e) => setPref({ scanlines: e.target.checked })} /> Candlelight
        </label>
        <div className="fxmenu__row fxmenu__row--stack">
          <span className={still ? 'hint' : ''}>Atmosphere (draughts, dust, traps)</span>
          <div className="seg seg--small" role="radiogroup" aria-label="Atmosphere">
            {LEVELS.map((l) => (
              <label key={l.id} className={prefs.atmosphere === l.id ? 'on' : ''}>
                <input type="radio" name="fx-atmosphere" checked={prefs.atmosphere === l.id} disabled={still} onChange={() => setPref({ atmosphere: l.id })} />
                {l.label}
              </label>
            ))}
          </div>
        </div>
        {still && <p className="hint fxmenu__note">Off while Reduce motion is on.</p>}
        <label className="check">
          <input type="checkbox" checked={prefs.reduceMotion} onChange={(e) => setPref({ reduceMotion: e.target.checked })} /> Reduce motion
        </label>
        <hr />
        <label className="fxmenu__row" title="Master volume">
          <span className={prefs.sound ? '' : 'hint'}>Volume</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={prefs.volume}
            disabled={!prefs.sound}
            onChange={(e) => setPref({ volume: Number(e.target.value) })}
            onPointerUp={() => play('pinSet')}
            aria-label="Volume"
          />
          <span className="fxmenu__val">{Math.round(prefs.volume * 100)}%</span>
        </label>
        <label className="check">
          <input type="checkbox" checked={prefs.uiSounds} disabled={!prefs.sound} onChange={(e) => setPref({ uiSounds: e.target.checked })} /> Button taps and
          quill scratches
        </label>
        {!prefs.sound && <p className="hint fxmenu__note">Sound is off. Tick Sound in the top bar to hear effects.</p>}
        <div className="fxmenu__row fxmenu__row--wrap">
          <span>Try it</span>
          <button type="button" className="btn btn--small" disabled={off} onClick={() => tryFx('gust', 'wind')}>
            Draught
          </button>
          <button type="button" className="btn btn--small" disabled={off} onClick={() => tryFx('jolt', 'trap')}>
            Trap
          </button>
          <button type="button" className="btn btn--small" disabled={off} onClick={() => tryFx('glow', 'bolt')}>
            Bolt
          </button>
          <button type="button" className="btn btn--small" disabled={off} onClick={() => tryFx('arcane', 'magic')}>
            Magic
          </button>
        </div>
      </div>
    </details>
  );
}

function Missing({ text }: { text: string }) {
  return (
    <div className="screen screen--library">
      <div className="library">
        <p className="banner banner--error">{text}</p>
        <a className="btn" href="#/">
          Back to locks
        </a>
      </div>
    </div>
  );
}
