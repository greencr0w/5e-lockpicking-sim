import { useRef, useState } from 'react';
import { createEncounter, exportLibrary } from '../../engine';
import type { Encounter } from '../../engine';
import { RULESETS, findRuleset } from '../../rulesets';
import { go } from '../hooks';
import { demoEncounter, heistEncounter, wardedDemoEncounter } from '../sample';
import { Samples } from '../components/Samples';
import { SharedTemplates } from '../components/SharedTemplates';
import { deleteRemote } from '../session-store';
import { deleteEncounter, download, importEncounters, lastExport, markExported, saveEncounter } from '../storage';

const REMIND_AFTER_DAYS = 7;

export function Library({ encounters }: { encounters: Encounter[] }) {
  const [rulesetId, setRulesetId] = useState(RULESETS[0]!.id);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const last = lastExport();
  const newest = encounters[0]?.updatedAt;
  const stale = newest && (!last || (last < newest && Date.now() - Date.parse(last) > REMIND_AFTER_DAYS * 864e5));
  const neverExported = encounters.length > 0 && !last;

  const create = () => {
    const rs = findRuleset(rulesetId)!;
    const blank = createEncounter(rs, 'New lock');
    const enc = { ...blank, nodes: blank.nodes.map((n) => (n.type === 'entry' ? { ...n, name: 'Keyhole' } : n)) };
    saveEncounter(enc);
    go(`edit/${enc.id}`);
  };

  const exportAll = () => {
    download(`eghs-library-${new Date().toISOString().slice(0, 10)}.json`, exportLibrary(encounters));
    markExported();
  };

  return (
    <div className="screen screen--library">
      <div className="library">
        <h1 className="glow">Locks</h1>
        {(stale || neverExported) && (
          <div className="banner banner--warn">
            {neverExported ? 'You have not exported a backup yet.' : `Your last backup is older than your latest changes (${new Date(last!).toLocaleDateString()}).`}{' '}
            Locks are saved only in this browser.{' '}
            <button className="btn" onClick={exportAll}>
              Export everything
            </button>
          </div>
        )}
        {msg && <div className={`banner ${msg.kind === 'error' ? 'banner--error' : 'banner--ok'}`}>{msg.text}</div>}
        <div className="toolbar toolbar--plain">
          <label className="field field--inline">
            Rules
            <select value={rulesetId} onChange={(e) => setRulesetId(e.target.value)}>
              {RULESETS.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
          <button className="btn btn--primary" onClick={create}>
            New lock
          </button>
          <button
            className="btn"
            onClick={() => {
              const enc = demoEncounter(findRuleset(rulesetId)!);
              saveEncounter(enc);
              go(`edit/${enc.id}`);
            }}
          >
            Demo lock
          </button>
          <button
            className="btn"
            title="A wizard's coffer with an Arcane Lock, a Glyph of Warding, an Alarm and an illusion"
            onClick={() => {
              const enc = wardedDemoEncounter(findRuleset(rulesetId)!);
              saveEncounter(enc);
              go(`edit/${enc.id}`);
            }}
          >
            Warded demo
          </button>
          <button
            className="btn"
            title="A heist with planning, complications, tells, the timing bar and edge puzzles"
            onClick={() => {
              const enc = heistEncounter(findRuleset(rulesetId)!);
              saveEncounter(enc);
              go(`edit/${enc.id}`);
            }}
          >
            Demo heist
          </button>
          <button className="btn" onClick={() => file.current?.click()}>
            Import
          </button>
          <button className="btn" onClick={exportAll} disabled={encounters.length === 0}>
            Export all
          </button>
          <input
            ref={file}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              try {
                const added = importEncounters(await f.text());
                setMsg({ kind: 'ok', text: `Imported ${added.map((a) => a.name).join(', ')}.` });
              } catch (err) {
                setMsg({ kind: 'error', text: `Import failed: ${(err as Error).message}` });
              }
            }}
          />
        </div>
        {encounters.length === 0 ? (
          <p className="hint">No locks yet. Start the tutorial below, try a sample lock, make a new one, or import a file.</p>
        ) : (
          <ul className="list list--cards">
            {encounters.map((e) => {
              const rs = findRuleset(e.ruleset.id, e.ruleset.version);
              return (
                <li key={e.id}>
                  <div>
                    <strong>{e.name}</strong>
                    <div className="hint">
                      {rs ? rs.name : `${e.ruleset.id} v${e.ruleset.version} (not installed)`} · {e.nodes.length} {e.nodes.length === 1 ? "node" : "nodes"} · edited{' '}
                      {new Date(e.updatedAt).toLocaleString()}
                    </div>
                  </div>
                  <div className="btn-row">
                    <button className="btn" onClick={() => go(`edit/${e.id}`)} disabled={!rs}>
                      Edit
                    </button>
                    <button className="btn btn--primary" onClick={() => go(`run/${e.id}`)} disabled={!rs}>
                      Run
                    </button>
                    <button
                      className="btn btn--danger"
                      onClick={() => {
                        if (window.confirm(`Delete "${e.name}" from this device? Export it first if you want a copy.`)) { deleteEncounter(e.id); deleteRemote(e.id); }
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <Samples rulesetId={rulesetId} encounters={encounters} />
        <SharedTemplates rulesetId={rulesetId} noun="lock" />
      </div>
    </div>
  );
}
