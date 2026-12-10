import { useEffect, useState } from 'react';
import { findRuleset } from '../rulesets';
import { go, useHashRoute, useStorageTick } from './hooks';
import { APP_NAME, APP_SUBTITLE } from './meta';
import { Credits } from './screens/Credits';
import { Editor } from './screens/Editor';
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
  }, [prefs]);

  const isPlayerWindow = view === 'play';
  let body: React.ReactNode;
  const encounter = id ? loadEncounter(id) : null;
  const ruleset = encounter ? findRuleset(encounter.ruleset.id, encounter.ruleset.version) : undefined;

  if (view === 'credits') body = <Credits />;
  else if (view === 'login') body = <Login next={id} />;
  else if (view === 'invite' && id) body = <Invite token={id} />;
  else if (view === 'join') body = <Join />;
  else if (view === 'account') body = <Account />;
  else if (view === 'room' && id) body = <Room code={id.toUpperCase()} prefs={prefs} />;
  else if (!view || !id) body = <Library encounters={loadAll()} />;
  else if (!encounter) body = <Missing text="That network is not on this device." />;
  else if (!ruleset)
    body = <Missing text={`This network needs the ${encounter.ruleset.id} rules (version ${encounter.ruleset.version}), which this version of the app does not have.`} />;
  else if (view === 'edit') body = <Editor encounter={encounter} ruleset={ruleset} />;
  else if (view === 'run') body = <Run encounter={encounter} ruleset={ruleset} session={loadSession(encounter)} prefs={prefs} />;
  else if (view === 'play') body = <Play encounter={encounter} ruleset={ruleset} session={loadSession(encounter)} prefs={prefs} />;
  else body = <Missing text="Page not found." />;

  return (
    <div className="app">
      <header className="topbar">
        {isPlayerWindow ? (
          <span className="brand">
            {APP_NAME} <small>{ruleset?.terminology.relay ?? ''} link</small>
          </span>
        ) : (
          <a className="brand" href="#/" onClick={() => go('')}>
            {APP_NAME} <small>{APP_SUBTITLE}</small>
          </a>
        )}
        <span className="spacer" />
        <label className="check">
          <input type="checkbox" checked={prefs.scanlines} onChange={(e) => setPref({ scanlines: e.target.checked })} /> Scanlines
        </label>
        <label className="check">
          <input type="checkbox" checked={prefs.reduceMotion} onChange={(e) => setPref({ reduceMotion: e.target.checked })} /> Reduce motion
        </label>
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
          <a className="link" href="#/credits">
            Credits
          </a>
        )}
      </header>
      <main>{body}</main>
    </div>
  );
}

function Missing({ text }: { text: string }) {
  return (
    <div className="screen screen--library">
      <div className="library">
        <p className="banner banner--error">{text}</p>
        <a className="btn" href="#/">
          Back to networks
        </a>
      </div>
    </div>
  );
}
