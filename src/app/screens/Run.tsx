import { useEffect, useMemo, useRef, useState } from 'react';
import { attemptBlock, attemptHack, getNode, gmSetDiscovered, gmSetUnlocked, nodeState, startSession } from '../../engine';
import type { CheckInput, Encounter, Ruleset, Session } from '../../engine';
import { HackPanel } from '../components/HackPanel';
import { NetworkMap } from '../components/NetworkMap';
import type { MapItem } from '../components/NetworkMap';
import { TerminalLog } from '../components/TerminalLog';
import { go } from '../hooks';
import { Icon, NODE_ICON } from '../icons';
import { saveSession } from '../storage';
import type { Prefs } from '../storage';

const BLOCK_TEXT: Record<string, string> = {
  'not-discovered': 'Players have not found this node yet.',
  'already-open': 'Already open.',
  'parent-locked': 'Something above this node is still locked.',
};

/** GM screen for running a session: sees everything, can hack for the player, open, close, reveal and undo. */
export function Run({ encounter, ruleset, session, prefs }: { encounter: Encounter; ruleset: Ruleset; session: Session | null; prefs: Prefs }) {
  const [selected, setSelected] = useState<string | null>(null);
  const [flash, setFlash] = useState<{ id: string; kind: 'success' | 'failure' } | null>(null);
  const undo = useRef<Session[]>([]);

  const live = useMemo(() => session ?? startSession(encounter, ruleset), [session, encounter, ruleset]);
  useEffect(() => {
    if (!session) saveSession(live, encounter.id);
  }, [session, live, encounter.id]);

  const commit = (next: Session) => {
    undo.current = [...undo.current.slice(-49), live];
    saveSession(next, encounter.id);
  };

  const items: MapItem[] = useMemo(
    () =>
      encounter.nodes.map((n) => {
        const st = nodeState(live, n.id);
        return {
          id: n.id,
          type: n.type,
          name: n.name,
          tier: n.tier,
          parentId: n.parentId,
          position: n.position,
          dc: n.type === 'entry' ? undefined : ruleset.nodeDc(n, { encounter, session: live }),
          open: st.unlocked,
          hiddenFromPlayers: !st.discovered,
          flash: flash?.id === n.id ? flash.kind : undefined,
        };
      }),
    [encounter, ruleset, live, flash],
  );

  const node = selected ? getNode(encounter, selected) : undefined;
  const st = node ? nodeState(live, node.id) : null;
  const block = node ? attemptBlock(encounter, live, node.id) : null;

  const hack = (check: CheckInput) => {
    if (!node) return;
    const out = attemptHack(encounter, live, ruleset, node.id, check);
    commit(out.session);
    setFlash({ id: node.id, kind: out.result.success ? 'success' : 'failure' });
    setTimeout(() => setFlash(null), 900);
  };

  return (
    <div className="screen screen--run">
      <div className="toolbar">
        <span className={`counter ${live.failures >= encounter.failureThreshold ? 'counter--alert' : ''}`}>
          Failures {live.failures} / {encounter.failureThreshold}
        </span>
        <span className="spacer" />
        <button className="btn" disabled={undo.current.length === 0} onClick={() => saveSession(undo.current.pop() ?? live, encounter.id)}>
          Undo
        </button>
        <button
          className="btn"
          onClick={() => {
            if (confirmReset()) {
              undo.current = [];
              saveSession(startSession(encounter, ruleset), encounter.id);
            }
          }}
        >
          Reset session
        </button>
        <button className="btn" onClick={() => window.open(`#/play/${encounter.id}`, `eghs-play-${encounter.id}`, 'popup,width=1100,height=800')}>
          Open player window
        </button>
        <button className="btn" onClick={() => go(`edit/${encounter.id}`)}>
          Edit network
        </button>
      </div>
      <div className="split">
        <NetworkMap items={items} selectedId={selected} onSelect={setSelected} />
        <aside className="side">
          {node && st ? (
            <div className="inspector">
              <h2>
                <Icon name={NODE_ICON[node.type]} /> {node.name}
              </h2>
              <p className="readout">
                Tier {node.tier} · DC {ruleset.nodeDc(node, { encounter, session: live })} · {st.unlocked ? 'open' : 'locked'} ·{' '}
                {st.discovered ? 'visible to players' : 'hidden from players'}
              </p>
              {block ? <p className="hint">{BLOCK_TEXT[block]}</p> : <HackPanel ruleset={ruleset} nodeName={node.name} dc={ruleset.nodeDc(node, { encounter, session: live })} onSubmit={hack} actor="gm" />}
              {node.type !== 'entry' && (
                <div className="btn-row">
                  <button className="btn" onClick={() => commit(gmSetUnlocked(encounter, live, ruleset, node.id, !st.unlocked))}>
                    {st.unlocked ? 'Lock' : 'Open without a check'}
                  </button>
                  <button className="btn" onClick={() => commit(gmSetDiscovered(encounter, live, ruleset, node.id, !st.discovered))}>
                    {st.discovered ? 'Hide from players' : 'Reveal to players'}
                  </button>
                </div>
              )}
              {node.content && (
                <>
                  <h3>{node.type === 'data' ? 'File' : 'Description'} (GM copy)</h3>
                  <pre className="file">{node.content}</pre>
                </>
              )}
            </div>
          ) : (
            <div className="inspector">
              <h2>{encounter.name}</h2>
              <p className="hint">
                Select a node to hack it, open it or reveal it. Players use the player window (on a second screen) or this device's player view. Dim nodes with
                the crossed eye are still hidden from players.
              </p>
            </div>
          )}
          <TerminalLog entries={live.log} reduceMotion={prefs.reduceMotion} showGmOnly />
        </aside>
      </div>
    </div>
  );
}

function confirmReset() {
  return window.confirm('Reset this session? Progress and the log are cleared. The network itself is not changed.');
}
