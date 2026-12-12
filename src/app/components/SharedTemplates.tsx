import { useEffect, useState } from 'react';
import { newId, readEncounter } from '../../engine';
import type { Encounter } from '../../engine';
import { api } from '../api';
import type { SharedTemplate } from '../api';
import { go } from '../hooks';
import { useAuth } from '../session-store';
import { saveEncounter } from '../storage';

/**
 * The server's shared template library, under the samples: anything a GM on this
 * server shared from the editor, for the rules picked above. Signed-in only.
 */
export function SharedTemplates({ rulesetId, noun }: { rulesetId: string; noun: string }) {
  const auth = useAuth();
  const [shared, setShared] = useState<SharedTemplate[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!auth.me) return setShared(null);
    api.templates().then(setShared, () => setShared(null));
  }, [auth.me, tick]);
  if (!auth.server || !auth.me) return null;
  const here = (shared ?? []).filter((t) => t.rulesetId === rulesetId);
  return (
    <section className="templates">
      <h2>Shared on this server</h2>
      {error && (
        <p className="banner banner--error" role="alert">
          {error}
        </p>
      )}
      {shared === null ? (
        <p className="hint">Loading…</p>
      ) : here.length === 0 ? (
        <p className="hint">Nothing shared yet for these rules. Share one of yours from its settings in the editor ("Share as a template").</p>
      ) : (
        <ul className="list list--cards">
          {here.map((t) => (
            <li key={t.id}>
              <div className="templates__text">
                <strong>{t.name}</strong>
                <div className="hint">
                  by {t.author} · {t.nodeCount} parts{t.description ? ` · ${t.description}` : ''}
                </div>
              </div>
              <div className="btn-row">
                <button
                  className="btn"
                  onClick={async () => {
                    try {
                      const enc: Encounter = readEncounter(await api.template(t.id));
                      const now = new Date().toISOString();
                      const copy = { ...enc, id: newId('enc'), createdAt: now, updatedAt: now };
                      saveEncounter(copy);
                      go(`edit/${copy.id}`);
                    } catch (e) {
                      setError(`Could not use that ${noun}: ${(e as Error).message}`);
                    }
                  }}
                >
                  Use
                </button>
                {t.mine && (
                  <button
                    className="btn btn--danger"
                    onClick={async () => {
                      if (!window.confirm(`Stop sharing "${t.name}"? Copies people already made are kept.`)) return;
                      await api.deleteTemplate(t.id).catch((e: Error) => setError(e.message));
                      setTick((x) => x + 1);
                    }}
                  >
                    Unshare
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Publishes a copy of this lock to the server's shared template library (in the editor's settings). */
export function ShareTemplate({ encounter, noun }: { encounter: Encounter; noun: string }) {
  const auth = useAuth();
  const [description, setDescription] = useState('');
  const [state, setState] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  if (!auth.server || !auth.me) return null;
  return (
    <div className="stack">
      <h3>Share as a template</h3>
      <p className="hint">
        Everyone with an account on this server can then start a copy from the library. They will see everything, answers and command words included.
      </p>
      <label className="field">
        One line about it <span className="hint">(optional)</span>
        <input value={description} maxLength={200} onChange={(e) => setDescription(e.target.value)} />
      </label>
      <button
        className="btn"
        onClick={async () => {
          try {
            await api.shareTemplate(encounter, encounter.name, description);
            setState({ kind: 'ok', text: `Shared "${encounter.name}". Later edits here are not shared; share again to publish a new version.` });
          } catch (e) {
            setState({ kind: 'error', text: (e as Error).message });
          }
        }}
      >
        Share this {noun}
      </button>
      {state && <p className={state.kind === 'error' ? 'banner banner--error' : 'hint'}>{state.text}</p>}
    </div>
  );
}
