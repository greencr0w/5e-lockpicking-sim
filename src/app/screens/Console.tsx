import { useEffect, useRef, useState } from 'react';
import { isCountermeasure } from '../../engine';
import type { Action, CheckInput, ConnectionType, HackerState, Ruleset, ThreatAction, View, ViewCountdown, ViewNode } from '../../engine';
import { CheckForm, SecretRolls } from '../components/HackPanel';
import { NetworkMap } from '../components/NetworkMap';
import type { MapItem } from '../components/NetworkMap';
import { TerminalLog } from '../components/TerminalLog';
import type { Controller } from '../controller';
import { Icon, iconFor } from '../icons';
import { TYPE_LABEL } from '../labels';
import type { Prefs } from '../storage';

const ABILITY: Record<string, string> = { Str: 'Strength', Dex: 'Dexterity', Con: 'Constitution', Int: 'Intelligence', Wis: 'Wisdom', Cha: 'Charisma' };


const BLOCK_TEXT: Record<string, string> = {
  'not-discovered': 'Players have not found this node yet.',
  'parent-locked': 'Something above this node is still locked.',
  'locked-out': 'The terminal is locked out.',
  disconnected: 'This hacker is not connected.',
};

function clockText(c: ViewCountdown, now: number): string {
  if (c.unit === 'rounds') return `${c.remaining} round${c.remaining === 1 ? '' : 's'}`;
  const secs = c.endsAt !== null && !c.paused ? Math.max(0, Math.ceil((c.endsAt - now) / 1000)) : c.remaining;
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
}

function checkLabel(rs: Ruleset, node: { type: string }, skill: string | null): string {
  if (node.type !== 'skill' || !skill) return rs.checks.hack;
  const sk = rs.skills.find((s) => s.id === skill);
  if (sk) return `${ABILITY[sk.ability] ?? sk.ability} (${sk.name})`;
  const tool = rs.tools.find((t) => t.id === skill);
  return tool ? `${tool.name}` : rs.checks.hack;
}

/**
 * The play screen. The GM and the players render from a View (buildView); a
 * player's never contains secrets. Every change goes through ctl.dispatch, which
 * runs the rules locally (table mode) or on the server (online play).
 */
export function Console({
  ctl,
  ruleset,
  prefs,
  toolbarExtra,
  sideExtra,
}: {
  ctl: Controller;
  ruleset: Ruleset;
  prefs: Prefs;
  toolbarExtra?: React.ReactNode;
  sideExtra?: React.ReactNode;
}) {
  const { view, gm, dispatch } = ctl;
  const [selected, setSelected] = useState<string | null>(null);
  const [flash, setFlash] = useState<{ id: string; kind: 'success' | 'failure' } | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const hacker: HackerState | undefined = view.hackers.find((h) => h.id === ctl.actor) ?? (ctl.fixedActor ? undefined : view.hackers[0]);
  const actorId = hacker?.id;

  // Flash a node when its hack result arrives (locally or from the server).
  const lastLogId = useRef(view.log.at(-1)?.id ?? 0);
  useEffect(() => {
    const fresh = view.log.filter((l) => l.id > lastLogId.current);
    lastLogId.current = view.log.at(-1)?.id ?? lastLogId.current;
    const hit = [...fresh].reverse().find((l) => (l.event === 'hack-success' || l.event === 'hack-failure') && l.nodeId);
    if (!hit) return;
    setFlash({ id: hit.nodeId!, kind: hit.event === 'hack-success' ? 'success' : 'failure' });
    const t = setTimeout(() => setFlash(null), 900);
    return () => clearTimeout(t);
  }, [view.log]);

  // Redraw real-time clocks.
  const running = [view.trace, view.purge].some((c) => c && c.unit === 'seconds' && !c.paused);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [running]);

  const act = (a: Action) => dispatch(a);
  const check = (fn: (c: CheckInput) => Action) => (c: CheckInput) => dispatch(fn({ ...c, actor: actorId }));

  const skillIcon = (id: string) => ruleset.skills.find((s) => s.id === id)?.icon ?? ruleset.tools.find((t) => t.id === id)?.icon;
  const items: MapItem[] = view.nodes.map((n) => {
    const tags: string[] = [];
    let tone: MapItem['tone'] = isCountermeasure(n.type) ? 'countermeasure' : undefined;
    if (n.threat?.hostile) {
      tags.push(`HOSTILE ${n.threat.integrity}/${n.threat.maxIntegrity}`);
      tone = 'danger';
    }
    if (n.destroyed) (tags.push('DELETED'), (tone = 'dead'));
    if (n.erased) (tags.push('ERASED'), (tone = 'dead'));
    if (n.gm?.decoyOf) (tags.push('DECOY'), (tone = 'warn'));
    if (n.gm?.fired && !n.threat?.hostile) tags.push('FIRED');
    if (n.gm && isCountermeasure(n.type) && (n.gm.disarmed || !n.gm.armed)) tags.push('OFF');
    if (n.gm?.membersOnly) tags.push('MEMBERS');
    return {
      id: n.id,
      type: n.type,
      name: n.name,
      tier: n.tier,
      parentId: n.parentId,
      position: n.position,
      dc: n.type === 'entry' ? undefined : n.dc,
      open: n.unlocked,
      hiddenFromPlayers: gm ? !n.gm?.discovered : false,
      hackable: n.hackable || n.rootOpenable,
      flash: flash?.id === n.id ? flash.kind : undefined,
      icon: iconFor({ type: n.type, variant: n.variant, skill: n.skill }, skillIcon),
      tags,
      tone,
    };
  });

  const node = view.nodes.find((n) => n.id === selected);
  const modifiers = view.modifiers;
  const hostile = view.nodes.filter((n) => n.threat?.hostile && !n.destroyed);
  const anyErased = view.nodes.some((n) => n.erased);
  const canAct = gm || !!hacker;

  return (
    <SecretRolls.Provider value={view.secretRolls && !gm}>
    <div className={`screen ${gm ? 'screen--run' : 'screen--play'}`}>
      <div className="toolbar">
        {!gm && <strong>{view.encounterName}</strong>}
        <span className="chip">Round {view.round}</span>
        {gm && (
          <button className="btn" onClick={() => act({ type: 'nextRound' })}>
            Next round
          </button>
        )}
        <span className={`chip ${view.failures >= view.failureThreshold ? 'chip--danger' : ''}`}>
          Failures {view.failures}/{view.failureThreshold}
        </span>
        {view.root && <span className="chip chip--good">ROOT</span>}
        {view.rank === 'member' && <span className="chip chip--good">MEMBER</span>}
        {view.daemonActive && (gm || view.nodes.some((n) => n.type === 'security')) && <span className="chip chip--warn">DAEMON ACTIVE</span>}
        {gm ? (
          <select
            aria-label="Connection type"
            value={view.connection}
            onChange={(e) => act({ type: 'gmConnection', connection: e.target.value as ConnectionType })}
          >
            {(Object.keys(ruleset.connections) as ConnectionType[]).map((c) => (
              <option key={c} value={c}>
                {ruleset.connections[c].label}
              </option>
            ))}
          </select>
        ) : (
          <span className="chip">{ruleset.connections[view.connection].label}</span>
        )}
        <span className="spacer" />
        {gm && (
          <>
            <button className="btn" disabled={!ctl.canUndo} onClick={ctl.undo}>
              Undo
            </button>
            <button
              className="btn"
              onClick={() => {
                if (window.confirm('Reset this session? Progress and the log are cleared. The network itself is not changed.')) act({ type: 'reset' });
              }}
            >
              Reset
            </button>
          </>
        )}
        {toolbarExtra}
      </div>

      <Alerts
        view={view}
        gm={gm}
        now={now}
        ruleset={ruleset}
        modifiers={modifiers}
        hacker={hacker}
        hostile={hostile}
        onSelect={setSelected}
        canAct={canAct}
        act={{
          lockoutBypass: check((c) => ({ type: 'lockoutBypass', check: c })),
          clearLockout: () => act({ type: 'gmClearLockout' }),
          traceFight: check((c) => ({ type: 'traceFight', check: c })),
          disconnect: () => act({ type: 'disconnect' }),
          pause: (which, paused) => act({ type: 'pause', which, paused }),
          stopTrace: () => act({ type: 'gmStopTrace' }),
          purgeCopy: (ids) => check((c) => ({ type: 'purgeCopy', nodeIds: ids, check: c })),
          executePurge: () => act({ type: 'gmExecutePurge' }),
          cancelPurge: () => act({ type: 'gmCancelPurge' }),
          cleanse: check((c) => ({ type: 'cleanse', check: c })),
          reconnect: (id) => act({ type: 'gmReconnect', hackerId: id }),
        }}
      />
      {ctl.error && (
        <div className="banner banner--error" role="alert">
          {ctl.error} <button onClick={ctl.clearError}>×</button>
        </div>
      )}

      <div className="split">
        <NetworkMap items={items} selectedId={selected} onSelect={setSelected} />
        <aside className="side">
          <div className="inspector">
            {!ctl.fixedActor && view.hackers.length > 1 && (
              <label className="field field--inline">
                Acting as
                <select value={actorId} onChange={(e) => ctl.setActor?.(e.target.value)}>
                  {view.hackers.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!gm && !hacker && <p className="hint">You are watching. The GM can make you a hacker.</p>}
            {view.canSearch && canAct && (
              <form
                className="inline-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const term = new FormData(e.currentTarget).get('term') as string;
                  act({ type: 'search', term });
                  e.currentTarget.reset();
                }}
              >
                <Icon name="special/search" /> <input name="term" placeholder="Search the network" aria-label="Search term" />
                <button className="btn">Search</button>
              </form>
            )}
            {node ? (
              <NodePanel
                key={node.id}
                node={node}
                view={view}
                ruleset={ruleset}
                gm={gm}
                canAct={canAct}
                hacker={hacker}
                modifiers={modifiers}
                act={{
                  hack: check((c) => ({ type: 'hack', nodeId: node.id, check: c })),
                  password: (text) => act({ type: 'password', nodeId: node.id, text }),
                  rootOpen: () => act({ type: 'rootOpen', nodeId: node.id }),
                  spot: check((c) => ({ type: 'spotDecoy', nodeId: node.id, check: c })),
                  use: () => act({ type: 'useControl', nodeId: node.id }),
                  threat: (a) => check((c) => ({ type: 'threat', nodeId: node.id, act: a, check: c })),
                  help: () => act({ type: 'threatHelp', nodeId: node.id }),
                  gmUnlock: (unlocked) => act({ type: 'gmUnlock', nodeId: node.id, unlocked }),
                  gmDiscover: (discovered) => act({ type: 'gmDiscover', nodeId: node.id, discovered }),
                  gmFire: () => act({ type: 'gmFire', nodeId: node.id }),
                  gmArm: (armed) => act({ type: 'gmArm', nodeId: node.id, armed }),
                  gmThreat: (patch) => act({ type: 'gmThreat', nodeId: node.id, patch }),
                }}
              />
            ) : (
              <p className="hint">
                {gm
                  ? 'Select a node to hack it, open it or reveal it. Dim nodes with the crossed eye are hidden from players. Use "Next round" in combat to run round-based timers.'
                  : 'Select a node to hack it or read it.'}
              </p>
            )}
            {view.copied.length > 0 && (
              <details className="panel">
                <summary>Copied files ({view.copied.length})</summary>
                {view.copied.map((c) => (
                  <div key={c.id}>
                    <h3>{c.name}</h3>
                    <pre className="file">{c.content}</pre>
                  </div>
                ))}
              </details>
            )}
            <Hackers
              view={view}
              gm={gm}
              ruleset={ruleset}
              onAdd={() => act({ type: 'gmAddHacker', name: `Hacker ${view.hackers.length + 1}` })}
              onUpdate={(id, patch) => act({ type: 'gmUpdateHacker', hackerId: id, patch })}
              onRemove={(id) => act({ type: 'gmRemoveHacker', hackerId: id })}
              onReconnect={(id) => act({ type: 'gmReconnect', hackerId: id })}
            />
            {gm && (
              <details className="panel">
                <summary>GM tools</summary>
                <div className="btn-row">
                  <button className="btn" onClick={() => act({ type: 'gmSetRoot', root: !view.root })}>
                    {view.root ? 'Remove root access' : 'Grant root access'}
                  </button>
                  {anyErased && (
                    <button className="btn" onClick={() => act({ type: 'gmRestoreData' })}>
                      Restore erased data
                    </button>
                  )}
                </div>
              </details>
            )}
            {sideExtra}
          </div>
          <TerminalLog entries={view.log} reduceMotion={prefs.reduceMotion} showGmOnly={gm} />
        </aside>
      </div>
    </div>
    </SecretRolls.Provider>
  );
}

interface AlertActions {
  lockoutBypass(c: CheckInput): void;
  clearLockout(): void;
  traceFight(c: CheckInput): void;
  disconnect(): void;
  pause(which: 'trace' | 'purge', paused: boolean): void;
  stopTrace(): void;
  purgeCopy(ids: string[]): (c: CheckInput) => void;
  executePurge(): void;
  cancelPurge(): void;
  cleanse(c: CheckInput): void;
  reconnect(id: string): void;
}

function Alerts({
  view,
  gm,
  now,
  ruleset,
  modifiers,
  hacker,
  hostile,
  onSelect,
  act,
  canAct,
}: {
  view: View;
  gm: boolean;
  canAct: boolean;
  now: number;
  ruleset: Ruleset;
  modifiers: View['modifiers'];
  hacker?: HackerState;
  hostile: ViewNode[];
  onSelect(id: string): void;
  act: AlertActions;
}) {
  const [copyIds, setCopyIds] = useState<string[]>([]);
  const copyable = view.nodes.filter((n) => n.type === 'data' && n.unlocked && !n.erased && n.content !== undefined && !view.copied.some((c) => c.id === n.id));
  const any = view.lockout || view.trace || view.purge || hostile.length || hacker?.feedback || (hacker && hacker.status !== 'connected');
  if (!any) return null;
  return (
    <div className="alerts">
      {hacker && hacker.status !== 'connected' && (
        <div className="alert alert--danger" role="alert">
          <strong>{hacker.status === 'crashed' ? 'DIVE CRASH' : 'LOCKED OUT'}</strong> {hacker.name} is disconnected from the network.
          {gm && (
            <button className="btn" onClick={() => act.reconnect(hacker.id)}>
              Reconnect {hacker.name}
            </button>
          )}
        </div>
      )}
      {view.lockout && (
        <div className="alert alert--danger" role="alert">
          <strong>LOCKOUT</strong> {view.lockout.nodeName} has frozen the terminal.
          {canAct && <details>
            <summary>Bypass by hand</summary>
            <CheckForm ruleset={ruleset} title="Bypass lockout" check={ruleset.checks.lockoutBypass} dc={view.lockout.dc} onSubmit={act.lockoutBypass} />
          </details>}
          {gm && (
            <button className="btn" onClick={act.clearLockout}>
              Lift lockout
            </button>
          )}
        </div>
      )}
      {view.trace && (
        <div className="alert alert--danger" role="alert">
          <strong>TRACE</strong> <span className="clock">{clockText(view.trace, now)}</span>
          {view.trace.paused && <span>(paused)</span>}
          {canAct && <><details>
            <summary>Fight the trace</summary>
            <CheckForm ruleset={ruleset} title="Bounce the trace" check={ruleset.checks.traceEvade} dc={view.trace.dc} onSubmit={act.traceFight} modifiers={modifiers} feedback={hacker?.feedback} />
          </details>
          <button className="btn" onClick={act.disconnect}>
            Disconnect
          </button></>}
          {gm && (
            <>
              <button className="btn" onClick={() => act.pause('trace', !view.trace!.paused)}>
                {view.trace.paused ? 'Resume' : 'Pause'}
              </button>
              <button className="btn" onClick={act.stopTrace}>
                Stop
              </button>
            </>
          )}
        </div>
      )}
      {view.purge && (
        <div className="alert alert--danger" role="alert">
          <strong>PURGE PROTOCOL</strong> erases all data in <span className="clock">{clockText(view.purge, now)}</span>
          {view.purge.paused && <span>(paused)</span>}
          {canAct && !view.purge.copyUsed && copyable.length > 0 && (
            <details>
              <summary>Copy files out (one attempt)</summary>
              <div className="mods">
                {copyable.map((n) => (
                  <label key={n.id} className="check">
                    <input
                      type="checkbox"
                      checked={copyIds.includes(n.id)}
                      onChange={(e) => setCopyIds((ids) => (e.target.checked ? [...ids, n.id] : ids.filter((x) => x !== n.id)))}
                    />
                    {n.name}
                  </label>
                ))}
              </div>
              <p className="hint">Pick up to 2 in order. Success copies the first; beating the DC by 5 copies two.</p>
              <CheckForm ruleset={ruleset} title="Copy files" check={ruleset.checks.purgeCopy} dc={view.purge.dc} onSubmit={act.purgeCopy(copyIds)} />
            </details>
          )}
          {gm && (
            <>
              <button className="btn" onClick={() => act.pause('purge', !view.purge!.paused)}>
                {view.purge.paused ? 'Resume' : 'Pause'}
              </button>
              <button className="btn" onClick={act.executePurge}>
                Erase now
              </button>
              <button className="btn" onClick={act.cancelPurge}>
                Cancel
              </button>
            </>
          )}
        </div>
      )}
      {hostile.map((t) => (
        <div key={t.id} className="alert alert--danger" role="alert">
          <strong>THREAT</strong> {t.name}: integrity {t.threat!.integrity}/{t.threat!.maxIntegrity}
          {t.threat!.gmHp !== null && <span> · HP {t.threat!.gmHp}</span>}
          <button className="btn" onClick={() => onSelect(t.id)}>
            Engage
          </button>
        </div>
      ))}
      {canAct && hacker?.feedback && (
        <div className="alert alert--warn">
          <strong>FEEDBACK</strong> {hacker.name} has disadvantage on Computers checks.
          <details>
            <summary>Cleanse (one action)</summary>
            <CheckForm ruleset={ruleset} title="Cleanse feedback" check={ruleset.checks.cleanse} dc={view.showDcs ? hacker.feedbackDc : undefined} onSubmit={act.cleanse} />
          </details>
        </div>
      )}
    </div>
  );
}

interface NodeActions {
  hack(c: CheckInput): void;
  password(pw: string): void;
  rootOpen(): void;
  spot(c: CheckInput): void;
  use(): void;
  threat(a: ThreatAction): (c: CheckInput) => void;
  help(): void;
  gmUnlock(u: boolean): void;
  gmDiscover(d: boolean): void;
  gmFire(): void;
  gmArm(a: boolean): void;
  gmThreat(p: { hostile?: boolean; gmHp?: number | null; integrity?: number }): void;
}

function NodePanel({
  node,
  view,
  ruleset,
  gm,
  canAct,
  hacker,
  modifiers,
  act,
}: {
  node: ViewNode;
  view: View;
  ruleset: Ruleset;
  gm: boolean;
  canAct: boolean;
  hacker?: HackerState;
  modifiers: View['modifiers'];
  act: NodeActions;
}) {
  const [threatAct, setThreatAct] = useState<ThreatAction>('attack');
  const skill = node.skill;
  const atTable = view.threatsAtTable;
  const t = node.threat;
  const threatCheck = threatAct === 'attack' ? ruleset.checks.threatAttack : threatAct === 'evade' ? ruleset.checks.threatEvade : ruleset.checks.threatProcess;
  const nameOf = (id: string) => view.nodes.find((n) => n.id === id)?.name ?? '?';

  return (
    <div className="stack">
      <h2>
        <Icon name={iconFor({ type: node.type, variant: node.variant, skill })} /> {node.name}
      </h2>
      <p className="readout">
        {TYPE_LABEL[node.type]}
        {node.variant && node.type === 'control' ? ` (${node.variant})` : ''} · Tier {node.tier}
        {node.dc !== undefined && node.type !== 'entry' ? ` · DC ${node.dc}` : ''} · {node.erased ? 'erased' : node.destroyed ? 'deleted' : node.unlocked ? 'open' : 'locked'}
      </p>

      {node.erased && <p className="hint">Erased by the purge.</p>}

      {node.unlocked && !node.erased && (
        <>
          {node.content !== undefined && <pre className="file">{node.content}</pre>}
          {canAct && node.type === 'control' && (
            <button className="btn btn--primary" onClick={act.use}>
              Operate {node.name}
            </button>
          )}
          {canAct && node.type !== 'entry' && (
            <details>
              <summary className="hint">Something feels off? Check for a decoy</summary>
              <CheckForm ruleset={ruleset} title="Scan for a decoy" check={ruleset.checks.spotDecoy} onSubmit={act.spot} />
            </details>
          )}
        </>
      )}

      {canAct && node.rootOpenable && (
        <button className="btn btn--primary" onClick={act.rootOpen}>
          Open with root access
        </button>
      )}

      {canAct && node.hackable && (
        <>
          <CheckForm
            ruleset={ruleset}
            title={node.type === 'skill' ? `Check: ${node.name}` : isCountermeasure(node.type) ? `Disable ${node.name}` : `Hack ${node.name}`}
            check={checkLabel(ruleset, node, skill)}
            dc={node.dc}
            onSubmit={act.hack}
            modifiers={node.type === 'skill' ? undefined : modifiers}
            feedback={hacker?.feedback}
          />
          <form
            className="inline-form"
            onSubmit={(e) => {
              e.preventDefault();
              const pw = new FormData(e.currentTarget).get('pw') as string;
              act.password(pw);
              e.currentTarget.reset();
            }}
          >
            <input name="pw" placeholder="Enter password" aria-label="Password" autoComplete="off" />
            <button className="btn">Try</button>
          </form>
        </>
      )}

      {!node.unlocked && !node.hackable && !node.rootOpenable && !node.erased && !node.destroyed && node.type !== 'threat' && (
        <p className="hint">
          {view.lockout
            ? BLOCK_TEXT['locked-out']
            : hacker && hacker.status !== 'connected'
              ? BLOCK_TEXT.disconnected
              : gm && !node.gm?.discovered
                ? BLOCK_TEXT['not-discovered']
                : BLOCK_TEXT['parent-locked']}
        </p>
      )}

      {t && t.hostile && !node.destroyed && (
        <div className="stack">
          <h3>
            Threat: integrity {t.integrity}/{t.maxIntegrity}
          </h3>
          {!canAct && !gm ? (
            <p className="hint">The hackers are fighting it.</p>
          ) : atTable ? (
            gm ? (
              <label className="field">
                HP (full matrix combat at the table)
                <input type="number" value={t.gmHp ?? ''} onChange={(e) => act.gmThreat({ gmHp: e.target.value === '' ? null : Number(e.target.value) })} />
              </label>
            ) : (
              <p className="hint">Your GM runs this fight at the table{t.gmHp !== null ? ` (HP ${t.gmHp})` : ''}.</p>
            )
          ) : (
            <>
              <fieldset className="seg" aria-label="Threat action">
                {(['attack', 'evade', 'process'] as const).map((a) => (
                  <label key={a} className={threatAct === a ? 'on' : ''}>
                    <input type="radio" checked={threatAct === a} onChange={() => setThreatAct(a)} />
                    {a[0]!.toUpperCase() + a.slice(1)}
                  </label>
                ))}
              </fieldset>
              <p className="hint">
                {threatAct === 'attack'
                  ? 'Success removes 1 integrity (2 if you beat the DC by 5). Failure costs CP.'
                  : threatAct === 'evade'
                    ? 'Success: no damage this round, but no progress.'
                    : 'Support: success restores 1d6 + Int modifier CP.'}
              </p>
              <CheckForm key={threatAct} ruleset={ruleset} title={`${threatAct[0]!.toUpperCase()}${threatAct.slice(1)}`} check={threatCheck} dc={node.dc} onSubmit={act.threat(threatAct)} feedback={hacker?.feedback && threatAct === 'attack'} modifiers={threatAct === 'attack' ? modifiers.filter((m) => m.id === 'feedback') : undefined} />
              <button className="btn" onClick={act.help}>
                Help (next attack has advantage)
              </button>
            </>
          )}
        </div>
      )}

      {gm && node.gm && (
        <div className="stack">
          <h3 className="badge-gm">GM</h3>
          <p className="hint">
            {node.gm.discovered ? 'Visible to players' : 'Hidden from players'}
            {node.gm.hidden ? ' · concealed' : ''}
            {node.gm.membersOnly ? ' · members only' : ''}
            {node.gm.password ? ` · password "${node.gm.password}"` : ''}
            {node.gm.decoyOf ? ` · DECOY from ${node.gm.decoyOf}` : ''}
          </p>
          {isCountermeasure(node.type) && (
            <p className="hint">
              Trigger: {node.gm.trigger} · guards {node.gm.guards.map(nameOf).join(', ') || 'nothing'} ·{' '}
              {node.gm.disarmed || !node.gm.armed ? 'off' : 'armed'}
              {node.gm.fired ? ' · has fired' : ''}
            </p>
          )}
          {node.gm.decoyOf && node.gm.content && (
            <>
              <p className="hint">Real content:</p>
              <pre className="file">{node.gm.content}</pre>
            </>
          )}
          {!node.unlocked && node.gm.content && !node.gm.decoyOf && <pre className="file">{node.gm.content}</pre>}
          <div className="btn-row">
            {node.type !== 'entry' && (
              <>
                <button className="btn" onClick={() => act.gmUnlock(!node.unlocked)}>
                  {node.unlocked ? 'Lock' : 'Open without a check'}
                </button>
                <button className="btn" onClick={() => act.gmDiscover(!node.gm!.discovered)}>
                  {node.gm.discovered ? 'Hide from players' : 'Reveal to players'}
                </button>
              </>
            )}
            {isCountermeasure(node.type) && node.type !== 'fake-shell' && (
              <button className="btn" onClick={act.gmFire}>
                Fire now
              </button>
            )}
            {isCountermeasure(node.type) && (
              <button className="btn" onClick={() => act.gmArm(!!(node.gm!.disarmed || !node.gm!.armed))}>
                {node.gm.disarmed || !node.gm.armed ? 'Arm' : 'Switch off'}
              </button>
            )}
            {t && (
              <button className="btn" onClick={() => act.gmThreat({ hostile: !t.hostile })}>
                {t.hostile ? 'Stand down' : 'Make hostile'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Hackers({
  view,
  gm,
  ruleset,
  onAdd,
  onUpdate,
  onRemove,
  onReconnect,
}: {
  view: View;
  gm: boolean;
  ruleset: Ruleset;
  onAdd(): void;
  onUpdate(id: string, p: Partial<Pick<HackerState, 'name' | 'intMod' | 'proficiency' | 'cp' | 'feedback'>>): void;
  onRemove(id: string): void;
  onReconnect(id: string): void;
}) {
  return (
    <details className="panel" open={gm ? undefined : true}>
      <summary>
        {ruleset.terminology.hacker[0]!.toUpperCase() + ruleset.terminology.hacker.slice(1)}s ({view.hackers.length})
      </summary>
      <div className="hackers">
        {view.hackers.map((h) => {
          const pct = h.maxCp ? (h.cp / h.maxCp) * 100 : 0;
          return (
            <div key={h.id} className="hacker">
              <div className="row">
                {gm ? (
                  <input aria-label="Name" value={h.name} onChange={(e) => onUpdate(h.id, { name: e.target.value })} />
                ) : (
                  <strong>{h.name}</strong>
                )}
                <span className={h.status === 'connected' ? 'hint' : 'chip chip--danger'}>{h.status}</span>
                {h.feedback && <span className="chip chip--warn">FEEDBACK</span>}
              </div>
              <div className={`cpbar ${h.cp === 0 ? 'zero' : pct <= 50 ? 'low' : ''}`} title={`CP ${h.cp}/${h.maxCp}`}>
                <div style={{ width: `${pct}%` }} />
              </div>
              <div className="row hint">
                CP {h.cp}/{h.maxCp} · failures {h.failures}
              </div>
              {gm && (
                <div className="row">
                  <label>
                    Int <input type="number" value={h.intMod} onChange={(e) => onUpdate(h.id, { intMod: Number(e.target.value) || 0 })} />
                  </label>
                  <label>
                    Prof <input type="number" value={h.proficiency} onChange={(e) => onUpdate(h.id, { proficiency: Number(e.target.value) || 0 })} />
                  </label>
                  <label>
                    CP <input type="number" value={h.cp} onChange={(e) => onUpdate(h.id, { cp: Number(e.target.value) || 0 })} />
                  </label>
                  {h.feedback && (
                    <button className="btn" onClick={() => onUpdate(h.id, { feedback: false })}>
                      Clear feedback
                    </button>
                  )}
                  {h.status !== 'connected' && (
                    <button className="btn" onClick={() => onReconnect(h.id)}>
                      Reconnect
                    </button>
                  )}
                  {view.hackers.length > 1 && (
                    <button className="btn btn--danger" onClick={() => onRemove(h.id)}>
                      Remove
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
        {gm && (
          <button className="btn" onClick={onAdd}>
            Add hacker
          </button>
        )}
      </div>
    </details>
  );
}
