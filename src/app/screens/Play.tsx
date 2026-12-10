import { useMemo, useState } from 'react';
import { attemptHack, playerView, startSession } from '../../engine';
import type { CheckInput, Encounter, Ruleset, Session } from '../../engine';
import { HackPanel } from '../components/HackPanel';
import { NetworkMap } from '../components/NetworkMap';
import type { MapItem } from '../components/NetworkMap';
import { TerminalLog } from '../components/TerminalLog';
import { Icon, NODE_ICON } from '../icons';
import { saveSession } from '../storage';
import type { Prefs } from '../storage';

/**
 * The player's screen. Everything it draws comes from playerView(), the same
 * filtered copy the server will send to players in online play.
 */
export function Play({ encounter, ruleset, session, prefs }: { encounter: Encounter; ruleset: Ruleset; session: Session | null; prefs: Prefs }) {
  const [selected, setSelected] = useState<string | null>(null);
  const live = useMemo(() => session ?? startSession(encounter, ruleset), [session, encounter, ruleset]);
  const view = useMemo(() => playerView(encounter, live, ruleset), [encounter, live, ruleset]);

  const items: MapItem[] = view.nodes.map((n) => ({
    id: n.id,
    type: n.type,
    name: n.name,
    tier: n.tier,
    parentId: n.parentId,
    position: n.position,
    dc: n.dc,
    open: n.unlocked,
    hackable: n.hackable,
  }));

  const node = view.nodes.find((n) => n.id === selected);

  const hack = (check: CheckInput) => {
    if (!node) return;
    saveSession(attemptHack(encounter, live, ruleset, node.id, check).session, encounter.id);
  };

  return (
    <div className="screen screen--play">
      <div className="toolbar">
        <strong>{view.encounterName}</strong>
        <span className="spacer" />
        <span className={`counter ${view.failures >= view.failureThreshold ? 'counter--alert' : ''}`}>
          Failed attempts {view.failures} / {view.failureThreshold}
        </span>
      </div>
      <div className="split">
        <NetworkMap items={items} selectedId={selected} onSelect={setSelected} />
        <aside className="side">
          {node ? (
            <div className="inspector">
              <h2>
                <Icon name={NODE_ICON[node.type]} /> {node.name}
              </h2>
              {node.unlocked ? (
                node.content ? (
                  <pre className="file">{node.content}</pre>
                ) : (
                  <p className="hint">Open. Nothing to read here.</p>
                )
              ) : node.hackable ? (
                <HackPanel ruleset={ruleset} nodeName={node.name} dc={node.dc} onSubmit={hack} actor="player" />
              ) : (
                <p className="hint">Locked. Get through the node above it first.</p>
              )}
            </div>
          ) : (
            <div className="inspector">
              <p className="hint">Select a node to hack it or read it.</p>
            </div>
          )}
          <TerminalLog entries={view.log} reduceMotion={prefs.reduceMotion} />
        </aside>
      </div>
    </div>
  );
}
