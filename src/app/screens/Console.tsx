import { useEffect, useRef, useState } from 'react';
import { play, playFor } from '../sound';
import { fxFor, trigger } from '../fx';
import { PUZZLE_KINDS, TOOL_QUALITY, isCountermeasure, pickBonus } from '../../engine';
import type { Action, CheckInput, HackerState, Ruleset, ThreatAction, View, ViewCountdown, ViewNode, ViewObjective } from '../../engine';
import { WardPanel } from '../components/WardPanel';
import type { WardActions } from '../components/WardPanel';
import { CheckForm, SecretRolls } from '../components/HackPanel';
import { NetworkMap } from '../components/NetworkMap';
import type { MapItem } from '../components/NetworkMap';
import { LockFace } from '../components/LockFace';
import { PuzzlePanel } from '../components/PuzzlePanel';
import { ClickRhythm, DeckPanel, PlanningPanel } from '../components/Extras';
import { TerminalLog } from '../components/TerminalLog';
import type { Controller } from '../controller';
import { Icon, iconFor } from '../icons';
import { PatrolLantern } from '../components/PatrolLantern';
import { TYPE_LABEL } from '../labels';
import type { Prefs } from '../storage';

const ABILITY: Record<string, string> = { Str: 'Strength', Dex: 'Dexterity', Con: 'Constitution', Int: 'Intelligence', Wis: 'Wisdom', Cha: 'Charisma' };


/** How a hint check reads for each mechanical puzzle. */
const STUDY_VERB: Record<string, string> = { dial: 'Listen at', wards: 'Peer into', levers: 'Feel out' };

const EFFECT_VERB: Record<string, string> = { open: 'opens', disarm: 'disarms', reveal: 'reveals', lock: 'locks' };

const BLOCK_TEXT: Record<string, string> = {
  'not-discovered': 'Players have not found this part yet.',
  'parent-locked': 'Other parts must be opened or set first.',
  'requires-open': 'Other parts must be open first.',
  'locked-out': 'The lock is jammed.',
  'locked-out-section': 'A jamming plate has frozen this part of the lock.',
  partner: 'This part takes two pairs of hands: someone must hold it (Help) while another works it.',
  puzzle: 'Solve the puzzle to go on.',
  disconnected: 'This picker has stepped away from the lock.',
  patrol: 'A patrol cannot be picked. Distract it from the patrol panel at the top.',
  threat: 'A guardian. It only matters if it wakes.',
  warded: 'A magical seal bars this part. Quiet it, dispel it, or speak its word (see Arcane below).',
};

/** How much noise the party has made, as a row of notches that fill toward the watch. */
function NoiseMeter({ noise, limit, alerted }: { noise: number; limit: number; alerted: boolean }) {
  const n = Math.min(limit, noise);
  const pct = n / limit;
  return (
    <span className={`noise ${alerted ? 'noise--alerted' : pct >= 0.7 ? 'noise--high' : ''}`} title={alerted ? 'The watch has heard you.' : `Noise ${n} of ${limit}. At ${limit} the watch comes.`}>
      Noise
      <span className="noise__bar" aria-hidden="true">
        {Array.from({ length: Math.min(limit, 20) }, (_, i) => (
          <span key={i} className={i < Math.round((n / limit) * Math.min(limit, 20)) ? 'on' : ''} />
        ))}
      </span>
      <span className="sr-only">
        {n} of {limit}
      </span>
    </span>
  );
}

/** The edges waiting on a part's next pick: its own, plus the party's next check. */
function nodeBoost(view: View, node: ViewNode) {
  const a = node.edge;
  const b = view.nextCheck;
  if (!a && !b) return null;
  if (!a || !b) return { ...(a ?? b)! };
  const bonus = (a.bonus ?? 0) + (b.bonus ?? 0);
  return { from: `${a.from}, ${b.from}`, ...(a.advantage || b.advantage ? { advantage: true } : {}), ...(a.disadvantage || b.disadvantage ? { disadvantage: true } : {}), ...(bonus ? { bonus } : {}) };
}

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
  coach,
}: {
  ctl: Controller;
  ruleset: Ruleset;
  prefs: Prefs;
  toolbarExtra?: React.ReactNode;
  sideExtra?: React.ReactNode;
  /** Tutorial panel, given what is selected. */
  coach?: (view: View, selected: string | null) => React.ReactNode;
}) {
  const { view, gm, dispatch } = ctl;
  const [selected, setSelected] = useState<string | null>(null);
  const [face, setFace] = useState(!gm);
  // Players start with the first pin they can work already selected, so the pick form is right there.
  const autoPicked = useRef(false);
  useEffect(() => {
    if (gm || autoPicked.current || selected) return;
    const first = view.nodes
      .filter((n) => n.hackable && (n.type === 'directory' || n.type === 'firewall' || n.type === 'root'))
      .sort((a, b) => a.position.x - b.position.x)[0];
    if (first) {
      autoPicked.current = true;
      setSelected(first.id);
    }
  }, [gm, selected, view.nodes]);
  const [flash, setFlash] = useState<{ id: string; kind: 'success' | 'failure' | 'near' } | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const hacker: HackerState | undefined = view.hackers.find((h) => h.id === ctl.actor) ?? (ctl.fixedActor ? undefined : view.hackers[0]);
  const actorId = hacker?.id;

  // Flash a node when its hack result arrives (locally or from the server).
  const lastLogId = useRef(view.log.at(-1)?.id ?? 0);
  useEffect(() => {
    const fresh = view.log.filter((l) => l.id > lastLogId.current);
    lastLogId.current = view.log.at(-1)?.id ?? lastLogId.current;
    const events = fresh.map((l) => l.event);
    if (prefs.sound && fresh.length) playFor(events, { quill: prefs.uiSounds });
    const fx = fxFor(events);
    if (fx) trigger(fx.kind, fx.strength);
    const hit = [...fresh].reverse().find((l) => (l.event === 'hack-success' || l.event === 'hack-failure') && l.nodeId);
    if (!hit) return;
    const near = fresh.some((l) => l.event === 'near-miss' && l.nodeId === hit.nodeId);
    setFlash({ id: hit.nodeId!, kind: hit.event === 'hack-success' ? 'success' : near ? 'near' : 'failure' });
    const t = setTimeout(() => setFlash(null), 900);
    return () => clearTimeout(t);
  }, [view.log]);

  // Tools come out as the lock is approached.
  useEffect(() => {
    if (prefs.sound) play('keyring');
    trigger('gust', 1);
    // Only on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
      tags.push('HOSTILE');
      tone = 'danger';
    }
    if (n.destroyed) (tags.push('DESTROYED'), (tone = 'dead'));
    if (n.erased) (tags.push('RUINED'), (tone = 'dead'));
    if (n.gm?.decoyOf) (tags.push('FALSE SET'), (tone = 'warn'));
    if (n.gm?.fired && !n.threat?.hostile) tags.push('SPRUNG');
    if (n.gm && isCountermeasure(n.type) && (n.gm.disarmed || !n.gm.armed)) tags.push('OFF');
    if (n.gm?.membersOnly) tags.push('ARCANE');
    if (n.edge && !n.unlocked) tags.push('EDGE');
    if (n.dcMod && !n.unlocked) tags.push(`DC ${n.dcMod > 0 ? '+' : ''}${n.dcMod}`);
    if (!n.unlocked && n.requires?.length && n.block === 'requires-open') tags.push('NEEDS OTHERS');
    if (!n.unlocked && n.partner) tags.push('TWO HANDS');
    if (view.lockout?.section?.includes(n.id) && !n.unlocked) (tags.push('FROZEN'), (tone ??= 'warn'));
    if (n.ward && !n.ward.ended) tags.push(n.ward.suppressed ? 'WARD QUIET' : n.ward.kind ? n.ward.kind.toUpperCase() : 'AURA');
    return {
      id: n.id,
      type: n.type,
      name: n.name,
      tier: n.tier,
      parentId: n.parentId,
      extraParentIds: n.extraParentIds,
      secretRouteIds: n.gm?.secretRoutes?.filter((r) => !r.found).map((r) => r.parentId),
      freeRouteIds: n.freeFrom,
      position: n.position,
      dc: n.type === 'entry' ? undefined : n.dc,
      open: n.unlocked,
      hiddenFromPlayers: gm ? !n.gm?.discovered : false,
      hackable: n.hackable || n.rootOpenable,
      flash: flash?.id === n.id ? (flash.kind === 'near' ? 'failure' : flash.kind) : undefined,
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
        {view.planning?.active && <span className="chip chip--warn">PLANNING</span>}
        {gm && view.planning?.active && (
          <button className="btn btn--primary" onClick={() => act({ type: 'gmStartRun' })}>
            Start the attempt
          </button>
        )}
        {gm && !view.planning?.active && (
          <button className="btn" onClick={() => act({ type: 'nextRound' })}>
            Next round
          </button>
        )}
        <span className={`chip ${view.failures >= view.failureThreshold ? 'chip--danger' : ''}`}>
          Failures {view.failures}/{view.failureThreshold}
        </span>
        {view.root && <span className="chip chip--good">LOCK OPEN</span>}
        {view.rank === 'member' && <span className="chip chip--good">ARCANE LOCK SUPPRESSED</span>}
        {view.daemonActive && !view.root && (gm || view.nodes.some((n) => n.type === 'security')) && <span className="chip chip--warn">ARCANE LOCK +10</span>}
        {(view.noiseLimit ?? 0) > 0 && <NoiseMeter noise={view.noise ?? 0} limit={view.noiseLimit!} alerted={!!view.noiseAlerted} />}
        {gm && (view.noise ?? 0) > 0 && (
          <button className="btn" title="Let the halls fall quiet: the noise meter goes back to empty" onClick={() => act({ type: 'gmQuiet' })}>
            Quiet
          </button>
        )}
        {view.condition && view.condition !== 'sound' && <span className={`chip ${view.needsTreatment ? 'chip--warn' : ''}`}>{view.condition.toUpperCase()}</span>}
        {view.maker && view.maker !== 'none' && <span className="chip">{view.maker.toUpperCase()}</span>}
        {view.curse === 'mimic' && view.mimicAwake && <span className="chip chip--danger">MIMIC</span>}
        {gm && view.curse && view.curse !== 'none' && !(view.curse === 'mimic' && view.mimicAwake) && <span className="chip chip--warn" title="Only you can see this">{view.curse.toUpperCase()} (secret)</span>}
        {canAct && view.needsTreatment && (
          <button className="btn btn--primary" title="Takes 3 rounds" onClick={() => act({ type: 'treatLock' })}>
            {view.needsTreatment === 'frozen' ? 'Thaw the lock' : 'Drain the lock'}
          </button>
        )}
        {canAct && (
          <button
            className="btn"
            title="Reveals Arcane Locks, wards and every part marked magical: glyphs are located and illusions seen through"
            onClick={() => {
              act({ type: 'detectMagic' });
              if (prefs.sound) play('magic');
              trigger('arcane', 1);
            }}
          >
            <Icon name="special/search" /> Detect Magic
          </button>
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
                if (window.confirm('Reset this attempt? Progress and the chronicle are cleared. The lock itself is not changed.')) act({ type: 'reset' });
              }}
            >
              Reset
            </button>
          </>
        )}
        {toolbarExtra}
      </div>

      <Victory view={view} />
      {view.patrol && view.trace && !view.complete && <PatrolLantern clock={view.trace} now={now} />}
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
          distract: (c, who) => dispatch({ type: 'distractPatrol', check: { ...c, actor: who.actor }, ...(who.by ? { by: who.by } : {}) }),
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
        <div className="stage">
          <div className="stage__tabs" role="tablist" aria-label="Lock display">
            <button role="tab" aria-selected={face} className={`stage__tab ${face ? 'on' : ''}`} onClick={() => setFace(true)}>
              Lock face
            </button>
            <button role="tab" aria-selected={!face} className={`stage__tab ${!face ? 'on' : ''}`} onClick={() => setFace(false)}>
              Map
            </button>
          </div>
          {face ? <LockFace view={view} gm={gm} selectedId={selected} onSelect={setSelected} flash={flash} /> : <NetworkMap items={items} selectedId={selected} onSelect={setSelected} />}
        </div>
        <aside className="side">
          <div className="inspector">
            {coach?.(view, selected)}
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
            {!gm && !hacker && <p className="hint">You are watching. The GM can make you a lockpicker.</p>}
            <PlanningPanel
              view={view}
              gm={gm}
              selected={node}
              canScout
              ruleset={ruleset}
              onScout={(c, by) => dispatch({ type: 'scout', check: { ...c, actor: actorId }, ...(by ? { by } : {}) })}
              onSpend={(use, nodeId) => act({ type: 'spendIntel', use, ...(nodeId ? { nodeId } : {}) })}
              onStart={() => act({ type: 'gmStartRun' })}
            />
            <DeckPanel view={view} gm={gm} onDraw={() => act({ type: 'gmDrawComplication' })} />
            {view.curseDc !== undefined && !view.curseKnown && !view.root && (
              <details className="panel">
                <summary>Study the lock (Insight, DC {view.curseDc})</summary>
                <p className="hint">Some locks are more than locks. Spot a mimic, a soul bound in the wards or a spiteful mechanism before it springs its surprise. Anyone may try, even someone only watching.</p>
                <CheckForm ruleset={ruleset} title="Study the lock" check="Wisdom (Insight)" dc={view.curseDc} onSubmit={(c) => dispatch({ type: 'studyCurse', check: { ...c, actor: actorId } })} />
              </details>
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
                sound={prefs.sound}
                act={{
                  hack: check((c) => ({ type: 'hack', nodeId: node.id, check: c })),
                  listen: check((c) => ({ type: 'listen', nodeId: node.id, check: c })),
                  solve: (answer) => act({ type: 'solvePuzzle', nodeId: node.id, answer }),
                  password: (text) => act({ type: 'password', nodeId: node.id, text }),
                  rootOpen: () => act({ type: 'rootOpen', nodeId: node.id }),
                  spot: check((c) => ({ type: 'spotDecoy', nodeId: node.id, check: c })),
                  use: () => act({ type: 'useControl', nodeId: node.id }),
                  threat: (a) => check((c) => ({ type: 'threat', nodeId: node.id, act: a, check: c })),
                  help: () => act({ type: 'threatHelp', nodeId: node.id }),
                  searchTraps: check((c) => ({ type: 'searchTraps', nodeId: node.id, check: c })),
                  force: check((c) => ({ type: 'force', nodeId: node.id, check: c })),
                  knock: () => act({ type: 'knock', nodeId: node.id }),
                  useKey: (keyId) => act({ type: 'useKey', nodeId: node.id, keyId }),
                  impression: check((c) => ({ type: 'impression', nodeId: node.id, check: c })),
                  helpPick: () => act({ type: 'helpPick', nodeId: node.id }),
                  takeTime: (bonus) => act({ type: 'takeTime', nodeId: node.id, bonus }),
                  strike: (c, damage) => dispatch({ type: 'strike', nodeId: node.id, check: { ...c, actor: actorId }, damage }),
                  relockKey: (keyId) => act({ type: 'relock', nodeId: node.id, keyId }),
                  relockPick: check((c) => ({ type: 'relock', nodeId: node.id, check: c })),
                  treat: () => act({ type: 'treatLock', nodeId: node.id }),
                  ward: {
                    check: (purpose) => check((c) => ({ type: 'wardCheck', nodeId: node.id, purpose, check: c })),
                    word: (text) => act({ type: 'wardWord', nodeId: node.id, text }),
                    dispel: (slot, c) => act({ type: 'dispel', nodeId: node.id, slot, ...(c ? { check: c } : {}) }),
                    gm: (patch) => act({ type: 'gmWard', nodeId: node.id, patch }),
                  },
                  gmUnlock: (unlocked) => act({ type: 'gmUnlock', nodeId: node.id, unlocked }),
                  gmDiscover: (discovered) => act({ type: 'gmDiscover', nodeId: node.id, discovered }),
                  gmRoute: (parentId, found) => act({ type: 'gmRoute', nodeId: node.id, parentId, found }),
                  gmFire: () => act({ type: 'gmFire', nodeId: node.id }),
                  gmArm: (armed) => act({ type: 'gmArm', nodeId: node.id, armed }),
                  gmThreat: (patch) => act({ type: 'gmThreat', nodeId: node.id, patch }),
                }}
              />
            ) : (
              <p className="hint">
                {gm
                  ? 'Select a part to pick it, open it or reveal it. Dim parts with the crossed eye are hidden from players. Use "Next round" to run round-based timers such as a patrol.'
                  : 'Select a part to pick it or look at it.'}
              </p>
            )}
            <Goals view={view} gm={gm} onGm={(id, done) => act({ type: 'gmObjective', objectiveId: id, done })} />
            <KeyRing view={view} gm={gm} canAct={canAct} ruleset={ruleset} hacker={hacker} onCut={(nodeId) => check((c) => ({ type: 'cutKey', nodeId, check: c }))} />
            {view.copied.length > 0 && (
              <details className="panel">
                <summary>Grabbed ({view.copied.length})</summary>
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
              onAdd={() => act({ type: 'gmAddHacker', name: `Picker ${view.hackers.length + 1}` })}
              onUpdate={(id, patch) => act({ type: 'gmUpdateHacker', hackerId: id, patch })}
              onRemove={(id) => act({ type: 'gmRemoveHacker', hackerId: id })}
              onReconnect={(id) => act({ type: 'gmReconnect', hackerId: id })}
            />
            {gm && (
              <details className="panel">
                <summary>GM tools</summary>
                <div className="btn-row">
                  <button className="btn" onClick={() => act({ type: 'gmSetRoot', root: !view.root })}>
                    {view.root ? 'Lock it again' : 'Open the whole lock'}
                  </button>
                  {anyErased && (
                    <button className="btn" onClick={() => act({ type: 'gmRestoreData' })}>
                      Restore ruined contents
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

const REWARD_LABEL: Record<string, string> = { loot: 'Loot', lore: 'Lore', intel: 'Intel', note: 'Note' };

/** Rewards as cards: kind, optional title, text. */
function Rewards({ rewards }: { rewards: NonNullable<ViewObjective['rewards']> }) {
  return (
    <>
      {rewards.map((r, i) => (
        <div key={i} className={`reward reward--${r.kind}`}>
          <p className="reward__title">
            {REWARD_LABEL[r.kind] ?? r.kind}
            {r.title ? `: ${r.title}` : ''}
          </p>
          {r.text && <p className="reward__text">{r.text}</p>}
        </div>
      ))}
    </>
  );
}

/**
 * The challenge is won: a card over the lock once every goal is done (or the bolt
 * is drawn when the lock has no goals), with the goals' reveals and what lies
 * behind the lock. Dismissed per win.
 */
function Victory({ view }: { view: View }) {
  const win = [...view.log].reverse().find((l) => l.event === 'victory');
  const key = `lps.victory.${view.encounterName}`;
  const [seen, setSeen] = useState<string>(() => sessionStorage.getItem(key) ?? '');
  if (!view.complete) return null;
  const stamp = view.complete.at;
  const dismiss = () => {
    setSeen(stamp);
    try {
      sessionStorage.setItem(key, stamp);
    } catch {
      /* private mode */
    }
  };
  if (seen === stamp) {
    return (
      <div className="victory-strip" role="status">
        <strong>CHALLENGE COMPLETE</strong> {view.objectives?.length ? 'Every goal is done.' : 'The lock is open.'}
      </div>
    );
  }
  const summary = win?.text.replace(/^VICTORY: /, '') ?? '';
  const rewards = (view.objectives ?? []).filter((o) => o.done).flatMap((o) => o.rewards ?? []);
  return (
    <div className="victory" role="dialog" aria-modal="true" aria-label="Challenge complete" onClick={dismiss}>
      <div className="victory__card" onClick={(e) => e.stopPropagation()}>
        <p className="victory__eyebrow">Challenge complete</p>
        <h2 className="victory__title">{view.objectives?.length ? 'Victory' : 'The lock is open'}</h2>
        {summary && <p className="victory__summary">{summary.charAt(0).toUpperCase() + summary.slice(1)}</p>}
        {rewards.length > 0 && (
          <div className="victory__rewards">
            <Rewards rewards={rewards} />
          </div>
        )}
        {view.loot && (
          <div className="victory__loot">
            <p className="victory__loot-title">Behind the lock</p>
            <p>{view.loot}</p>
          </div>
        )}
        <button className="btn btn--primary" autoFocus onClick={dismiss}>
          Onward
        </button>
      </div>
    </div>
  );
}

/** The goals for this lock, ticked off as they're done, with what each revealed. */
function Goals({ view, gm, onGm }: { view: View; gm: boolean; onGm(id: string, done: boolean): void }) {
  const list = view.objectives ?? [];
  if (!list.length) return null;
  return (
    <details className="panel goals" open>
      <summary>
        Goals ({list.filter((o) => o.done).length}/{list.length}){list.some((o) => o.broken) ? ' · one is lost' : ''}
      </summary>
      {list.map((o) => (
        <div key={o.id} className={`goal ${o.done ? 'is-done' : ''}`}>
          <div className="row">
            {gm && (o.kind === 'gm' || o.keep) ? (
              <label className="check" title={o.keep ? 'Untick to break it by hand; tick to forgive it' : undefined}>
                <input type="checkbox" checked={o.done} onChange={(e) => onGm(o.id, e.target.checked)} /> {o.label}
                {o.broken ? ' (broken)' : ''}
              </label>
            ) : (
              <span className={o.broken ? 'goal--broken' : ''}>
                {o.broken ? '✗' : o.done ? '✓' : '○'} {o.label}
                {o.keep && !o.broken ? <span className="hint"> (keep it that way)</span> : null}
              </span>
            )}
            {gm && o.hidden && <span className="chip" title="Players learn of it when it's done">secret</span>}
          </div>
          {o.rewards && (o.done || gm) && (
            <div className={o.done ? '' : 'goal__pending'}>
              {!o.done && <p className="hint">Revealed when done:</p>}
              <Rewards rewards={o.rewards} />
            </div>
          )}
        </div>
      ))}
    </details>
  );
}

/**
 * Distract the patrol. Before anyone starts on the lock, anyone may (usually
 * the lockpicker). Once picking starts, lockpickers are busy, and the others
 * (other characters or watchers) may go once enough parts are open.
 */
function DistractPatrol({
  view,
  gm,
  hacker,
  ruleset,
  onSubmit,
}: {
  view: View;
  gm: boolean;
  hacker?: HackerState;
  ruleset: Ruleset;
  onSubmit(c: CheckInput, who: { actor?: string; by?: string }): void;
}) {
  const p = view.patrol!;
  const tooSoon = p.started && p.partsOpen <= p.after;
  const busy = (id: string) => p.pickers.includes(id);
  const free = view.hackers.filter((h) => !busy(h.id));
  const [pick, setPick] = useState<string>(() => (p.started ? (free[0]?.id ?? 'other') : (view.hackers[0]?.id ?? 'other')));
  const [by, setBy] = useState('');
  const rule = p.started
    ? tooSoon
      ? `The lockpicker is busy. The others can slip away to distract the patrol once more than ${p.after} parts are open (${p.partsOpen} so far).`
      : 'The lockpicker is busy, but the others can slip away and draw the patrol off.'
    : 'Nobody has started on the lock yet: distract the patrol now to buy time.';
  const status = `${p.distractions ? `Distracted ${p.distractions} time${p.distractions === 1 ? '' : 's'}; they are growing suspicious. ` : ''}`;

  let reason: string | null = null;
  let who: { actor?: string; by?: string } = {};
  let picker: React.ReactNode = null;
  if (gm) {
    picker = (
      <label className="inline-form">
        Who goes{' '}
        <select value={pick} onChange={(e) => setPick(e.target.value)}>
          {view.hackers.map((h) => (
            <option key={h.id} value={h.id}>
              {h.name}
              {p.started && busy(h.id) ? ' (busy picking)' : ''}
            </option>
          ))}
          <option value="other">Someone else</option>
        </select>
        {pick === 'other' && <input aria-label="Name" placeholder="Name" value={by} maxLength={40} onChange={(e) => setBy(e.target.value)} />}
      </label>
    );
    if (pick === 'other') who = { by: by || 'Someone' };
    else who = { actor: pick };
    if (p.started && pick !== 'other' && busy(pick)) reason = 'That character is busy at the lock.';
    else if (tooSoon) reason = rule;
  } else if (hacker) {
    who = { actor: hacker.id };
    if (p.started && busy(hacker.id)) reason = 'You are busy at the lock. Someone else must draw the patrol off.';
    else if (tooSoon) reason = rule;
  } else if (tooSoon) reason = rule;

  return (
    <details>
      <summary>Distract the patrol (+{p.rounds} rounds each time)</summary>
      <p className="hint">
        {status}
        {rule}
      </p>
      {picker}
      {reason ? (
        <p className="hint">{reason}</p>
      ) : (
        <CheckForm ruleset={ruleset} title="Distract the patrol" check={ruleset.checks.traceEvade} dc={p.dc} onSubmit={(c) => onSubmit(c, who)} feedback={hacker?.feedback} />
      )}
    </details>
  );
}

interface AlertActions {
  lockoutBypass(c: CheckInput): void;
  clearLockout(): void;
  traceFight(c: CheckInput): void;
  distract(c: CheckInput, who: { actor?: string; by?: string }): void;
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
          <strong>JAMMED</strong> {view.lockout.nodeName} has jammed {view.lockout.section ? 'its own section of the lock. Parts elsewhere can still be worked' : 'the lock'}.
          {canAct && <details>
            <summary>Clear the jam</summary>
            <CheckForm ruleset={ruleset} title="Clear the jam" check={ruleset.checks.lockoutBypass} dc={view.lockout.dc} onSubmit={act.lockoutBypass} />
          </details>}
          {gm && (
            <button className="btn" onClick={act.clearLockout}>
              Clear jam
            </button>
          )}
        </div>
      )}
      {view.trace && (
        <div className="alert alert--danger" role="alert">
          <strong>PATROL</strong> {view.patrolsBehind?.length ? <span>{view.trace.nodeName}: </span> : null}<span className="clock">{clockText(view.trace, now)}</span>
          {view.trace.paused && <span>(paused)</span>}
          {view.patrolsBehind?.length ? (
            <p className="hint">
              Also on the way: {view.patrolsBehind.map((c) => `${c.nodeName} (${clockText(c, now)})`).join(', ')}. Distractions draw off the nearest.
            </p>
          ) : null}
          {view.patrol && <DistractPatrol view={view} gm={gm} hacker={hacker} ruleset={ruleset} onSubmit={act.distract} />}
          {canAct && <>{!view.patrol && <details>
            <summary>Keep quiet (slow them)</summary>
            <CheckForm ruleset={ruleset} title="Keep quiet" check={ruleset.checks.traceEvade} dc={view.trace.dc} onSubmit={act.traceFight} modifiers={modifiers} feedback={hacker?.feedback} />
          </details>}
          <button className="btn" onClick={act.disconnect}>
            Step away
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
          <strong>ACID</strong> ruins the contents in <span className="clock">{clockText(view.purge, now)}</span>
          {view.purge.paused && <span>(paused)</span>}
          {view.purgesBehind?.length ? <p className="hint">More acid eating through: {view.purgesBehind.map((c) => `${c.nodeName} (${clockText(c, now)})`).join(', ')}.</p> : null}
          {canAct && !view.purge.copyUsed && copyable.length > 0 && (
            <details>
              <summary>Grab something (one attempt)</summary>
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
              <p className="hint">Pick up to 2 in order. Success saves the first; beating the DC by 5 saves two.</p>
              <CheckForm ruleset={ruleset} title="Grab" check={ruleset.checks.purgeCopy} dc={view.purge.dc} onSubmit={act.purgeCopy(copyIds)} />
            </details>
          )}
          {gm && (
            <>
              <button className="btn" onClick={() => act.pause('purge', !view.purge!.paused)}>
                {view.purge.paused ? 'Resume' : 'Pause'}
              </button>
              <button className="btn" onClick={act.executePurge}>
                Ruin now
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
          <strong>GUARDIAN</strong> {t.name} attacks
          {t.threat!.gmHp !== null && <span> · HP {t.threat!.gmHp}</span>}
          <button className="btn" onClick={() => onSelect(t.id)}>
            Engage
          </button>
        </div>
      ))}
      {canAct && hacker?.feedback && (
        <div className="alert alert--warn">
          <strong>POISONED</strong> {hacker.name} has disadvantage on ability checks.
          <details>
            <summary>Treat the poison (one action)</summary>
            <CheckForm ruleset={ruleset} title="Treat the poison" check={ruleset.checks.cleanse} dc={view.showDcs ? hacker.feedbackDc : undefined} onSubmit={act.cleanse} />
          </details>
        </div>
      )}
    </div>
  );
}

interface NodeActions {
  hack(c: CheckInput): void;
  listen(c: CheckInput): void;
  password(pw: string): void;
  gmRoute(parentId: string, found: boolean): void;
  rootOpen(): void;
  spot(c: CheckInput): void;
  use(): void;
  threat(a: ThreatAction): (c: CheckInput) => void;
  help(): void;
  searchTraps(c: CheckInput): void;
  force(c: CheckInput): void;
  knock(): void;
  useKey(keyId: string): void;
  impression(c: CheckInput): void;
  helpPick(): void;
  takeTime(bonus: number): void;
  strike(c: CheckInput, damage: string): void;
  relockKey(keyId: string): void;
  relockPick(c: CheckInput): void;
  treat(): void;
  ward: WardActions;
  solve(answer: unknown): void;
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
  sound,
  act,
}: {
  node: ViewNode;
  view: View;
  ruleset: Ruleset;
  gm: boolean;
  canAct: boolean;
  hacker?: HackerState;
  modifiers: View['modifiers'];
  sound: boolean;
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
        {node.dc !== undefined && node.type !== 'entry' ? ` · DC ${node.dc}` : ''} · {node.erased ? 'ruined' : node.destroyed ? 'destroyed' : node.unlocked ? 'open' : 'locked'}
      </p>

      {node.erased && <p className="hint">Ruined{node.broken ? '' : ' by acid'}.</p>}
      {(node.condition || node.maker) && (
        <p className="readout">
          {[node.maker && node.maker !== 'none' ? `${node.maker} work` : '', node.condition && node.condition !== 'sound' ? node.condition : ''].filter(Boolean).join(' · ')}
        </p>
      )}
      {node.broken && <p className="hint">Smashed open. It won't lock again.</p>}
      {node.relocked && !node.unlocked && <p className="hint">Locked again behind you.</p>}
      {node.breakable && !node.unlocked && node.breakable.damage > 0 && (
        <p className="readout">
          Damage dealt: {node.breakable.damage}
          {node.breakable.hp ? ` of ${node.breakable.hp}` : ''}
        </p>
      )}
      {canAct && node.needsTreatment && (
        <button className="btn" onClick={act.treat} title="Takes 3 rounds">
          {node.needsTreatment === 'frozen' ? `Thaw ${node.name}` : `Drain ${node.name}`}
        </button>
      )}

      {node.unlocked && !node.erased && (
        <>
          {node.content !== undefined && <pre className="file">{node.content}</pre>}
          {canAct && node.type === 'control' && (
            <button className="btn btn--primary" onClick={act.use}>
              Work {node.name}
            </button>
          )}
          {canAct && node.type !== 'entry' && (
            <details>
              <summary className="hint">Feels too easy? Check for a false set</summary>
              <CheckForm ruleset={ruleset} title="Check for a false set" check={ruleset.checks.spotDecoy} onSubmit={act.spot} />
            </details>
          )}
          {canAct && !isCountermeasure(node.type) && node.type !== 'threat' && (
            <details>
              <summary className="hint">Search {node.type === 'entry' ? 'around the lock' : `inside ${node.name}`} for anything hidden</summary>
              <CheckForm ruleset={ruleset} title={`Search ${node.name}`} check="Intelligence (Investigation) or Wisdom (Perception)" onSubmit={act.searchTraps} modifiers={modifiers} feedback={hacker?.feedback} />
            </details>
          )}
          {canAct && node.canRelock && (
            <details>
              <summary className="hint">Lock it again behind you</summary>
              {(view.keyring?.length ?? 0) > 0 && <KeyPicker keys={view.keyring!} label="With a key (free and quiet)" onPick={act.relockKey} />}
              <CheckForm ruleset={ruleset} title={`Lock ${node.name} with picks`} check="Dexterity with thieves' tools" dc={node.dc} onSubmit={act.relockPick} suggestedBonus={pickBonus(hacker)} />
              {node.type === 'root' && <p className="hint">Locking the bolt locks the whole lock again: every pin and ward.</p>}
            </details>
          )}
        </>
      )}

      {canAct && node.rootOpenable && (
        <button className="btn btn--primary" onClick={act.rootOpen}>
          Open (the bolt is drawn)
        </button>
      )}

      {node.puzzle && !node.puzzle.solved && !node.unlocked && !node.erased && (
        <PuzzlePanel puzzle={node.puzzle} answer={node.gm?.puzzle} canAct={canAct && node.puzzle.workable} sound={sound} onSolve={act.solve} />
      )}
      {node.puzzle?.solved && !node.unlocked && <p className="hint">The puzzle is solved. Now the mechanism itself.</p>}

      {canAct && node.hackable && (
        <>
          <CheckForm
            ruleset={ruleset}
            title={
              node.puzzle?.mode === 'hints'
                ? `${STUDY_VERB[node.puzzle.kind] ?? 'Study'} ${node.name}`
                : node.type === 'skill'
                  ? `Check: ${node.name}`
                  : isCountermeasure(node.type)
                    ? `Disarm ${node.name}`
                    : `Pick ${node.name}`
            }
            check={node.puzzle?.mode === 'hints' ? (PUZZLE_KINDS.find((k) => k.id === node.puzzle!.kind)?.hintCheck ?? 'Intelligence (Arcana)') : checkLabel(ruleset, node, skill)}
            dc={node.dc}
            onSubmit={act.hack}
            modifiers={node.type === 'skill' || node.puzzle?.mode === 'hints' ? undefined : modifiers}
            feedback={hacker?.feedback}
            preset={node.puzzle ? undefined : (node.autoModifiers ?? [])}
            suggestedBonus={node.puzzle?.mode !== 'hints' && checkLabel(ruleset, node, skill) === ruleset.checks.hack ? pickBonus(hacker) : null}
            boost={nodeBoost(view, node)}
            timing={view.timingBar && node.puzzle?.mode !== 'hints' && !isCountermeasure(node.type) && node.type !== 'skill' ? { dc: node.dc } : null}
          />
          {view.tells && !node.listened && !isCountermeasure(node.type) && node.type !== 'skill' && <Listen node={node} ruleset={ruleset} sound={sound} onSubmit={act.listen} />}
          {!isCountermeasure(node.type) && node.type !== 'skill' && node.type !== 'threat' && (
            <div className="btn-row">
              {!node.edge?.from.includes('help from') && (
                <button className="btn" onClick={act.helpPick} title="The Help action: another character steadies the tension wrench">
                  Help (next pick has advantage)
                </button>
              )}
            </div>
          )}
          {(view.takeTimeRounds ?? 0) > 0 && !isCountermeasure(node.type) && node.type !== 'skill' && node.type !== 'threat' && (
            <TakeTime rounds={view.takeTimeRounds!} hacker={hacker} onGo={act.takeTime} />
          )}
        </>
      )}

      {canAct && node.block === 'partner' && !node.unlocked && (
        <div className="btn-row">
          <button className="btn btn--primary" onClick={act.helpPick} title="The Help action: one character holds the part steady so another can work it">
            Hold it steady (Help)
          </button>
        </div>
      )}
      {canAct && node.keyable && (view.keyring?.length ?? 0) > 0 && <KeyPicker keys={view.keyring!} label={`Try a key in ${node.name}`} onPick={act.useKey} />}
      {canAct && !node.unlocked && !node.erased && !node.destroyed && !isCountermeasure(node.type) && node.type !== 'threat' && node.type !== 'entry' && (
        <div className="lockcraft">
          <p className="lockcraft__title">Other ways</p>
          {node.impressionable && (
            <details>
              <summary>Take a wax impression</summary>
              <p className="hint">Press wax into the keyway to cut a key later (an hour's work, from the key ring panel). Quiet.</p>
              <CheckForm ruleset={ruleset} title={`Wax impression of ${node.name}`} check="Dexterity with thieves' tools" dc={node.dc} onSubmit={act.impression} suggestedBonus={pickBonus(hacker)} />
            </details>
          )}
          {node.breakable && <Smash node={node} ruleset={ruleset} onSubmit={act.strike} />}
          {node.hackable && <WordForm onTry={act.password} known={view.knownPasswords} open={!!view.knownPasswords?.length} />}
          <details>
            <summary>Search for traps</summary>
            <CheckForm ruleset={ruleset} title={`Search ${node.name} for traps`} check="Wisdom (Perception) or Intelligence (Investigation)" onSubmit={act.searchTraps} modifiers={modifiers} feedback={hacker?.feedback} />
          </details>
          <details>
            <summary>Force it (loud)</summary>
            <p className="hint">Brute force with a crowbar or a shoulder. Every alarm hears it, and any patrol starts on its way.</p>
            <CheckForm ruleset={ruleset} title={`Force ${node.name}`} check="Strength (Athletics)" dc={node.dc} onSubmit={act.force} feedback={hacker?.feedback} />
          </details>
          <details>
            <summary>Cast a spell</summary>
            <div className="btn-row">
              <button className="btn" title="Opens this part outright, or suppresses an Arcane Lock. Heard 300 feet away." onClick={act.knock}>
                Knock (loud)
              </button>
</div>
          </details>
        </div>
      )}
      {node.type !== 'threat' && !node.erased && !node.destroyed && (canAct || node.ward) && (
        <WardPanel ward={node.ward} ruleset={ruleset} canAct={canAct} gm={gm} nodeName={node.name} act={act.ward} />
      )}

      {!node.unlocked && !node.hackable && !node.rootOpenable && !node.erased && !node.destroyed && node.type !== 'threat' && (
        <p className="hint">
          {view.lockout && (!view.lockout.section || view.lockout.section.includes(node.id))
            ? BLOCK_TEXT[view.lockout.section ? 'locked-out-section' : 'locked-out']
            : hacker && hacker.status !== 'connected'
              ? BLOCK_TEXT.disconnected
              : gm && !node.gm?.discovered
                ? BLOCK_TEXT['not-discovered']
                : (node.block && BLOCK_TEXT[node.block]) || BLOCK_TEXT['parent-locked']}
        </p>
      )}

      {t && t.hostile && !node.destroyed && (
        <div className="stack">
          <h3>
            Guardian: integrity {t.integrity}/{t.maxIntegrity}
          </h3>
          {!canAct && !gm ? (
            <p className="hint">The party is fighting it.</p>
          ) : atTable ? (
            gm ? (
              <label className="field">
                HP (fought at the table)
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
                  ? 'Success removes 1 integrity (2 if you beat the DC by 5). Failure ruins picks.'
                  : threatAct === 'evade'
                    ? 'Success: no damage this round, but no progress.'
                    : 'Support: success straightens 1d6 + modifier picks.'}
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
            {node.gm.membersOnly ? ' · behind the Arcane Lock' : ''}
            {node.gm.password ? ` · key word "${node.gm.password}"` : ''}
            {node.gm.decoyOf ? ` · FALSE SET from ${node.gm.decoyOf}` : ''}
          </p>
          {node.gm.effects?.length ? <p className="hint">Working it: {node.gm.effects.map((e) => `${EFFECT_VERB[e.kind]} ${nameOf(e.nodeId)}`).join(', ')}</p> : null}
          {node.gm.secretRoutes?.map((r) => (
            <div key={r.parentId} className="btn-row">
              <span className="hint">
                Secret way in from {nameOf(r.parentId)}: {r.found ? 'found' : 'not found yet'}
              </span>
              <button className="btn" onClick={() => act.gmRoute(r.parentId, !r.found)}>
                {r.found ? 'Hide it again' : 'Reveal it'}
              </button>
            </div>
          ))}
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
                Spring it now
              </button>
            )}
            {isCountermeasure(node.type) && (
              <button className="btn" onClick={() => act.gmArm(!!(node.gm!.disarmed || !node.gm!.armed))}>
                {node.gm.disarmed || !node.gm.armed ? 'Arm' : 'Disarm'}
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

/** Put an ear to the part: a Perception check (DC 5 below the pick) to hear its tell. The click rhythm gives advantage. */
function Listen({ node, ruleset, sound, onSubmit }: { node: ViewNode; ruleset: Ruleset; sound: boolean; onSubmit(c: CheckInput): void }) {
  const [rhythm, setRhythm] = useState<'hit' | 'miss' | null>(null);
  return (
    <details className="lockcraft">
      <summary>Listen to {node.name}</summary>
      <p className="hint">Ear to the lock, feel for the tell. Success tells you how it will fight and gives advantage on the next pick. Once per part; failing badly makes noise.</p>
      <ClickRhythm seed={node.id} sound={sound} result={rhythm} onResult={setRhythm} />
      <CheckForm
        ruleset={ruleset}
        title={`Listen to ${node.name}`}
        check="Wisdom (Perception)"
        dc={node.dc !== undefined ? Math.max(5, node.dc - 5) : undefined}
        edge={rhythm === 'hit' ? 'caught the rhythm' : null}
        onSubmit={onSubmit}
      />
    </details>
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
  onUpdate(id: string, p: Partial<Pick<HackerState, 'name' | 'intMod' | 'proficiency' | 'cp' | 'feedback' | 'reliableTalent' | 'passivePerception' | 'tools' | 'dexMod' | 'toolProf'>>): void;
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
          // Picks only matter with pick breakage on, or once a guardian has ruined some.
          const showPicks = view.pickBreakage === true || h.cp < h.maxCp;
          const pct = h.maxCp ? (h.cp / h.maxCp) * 100 : 0;
          return (
            <div key={h.id} className="hacker">
              <div className="row">
                {gm ? (
                  <input aria-label="Name" value={h.name} onChange={(e) => onUpdate(h.id, { name: e.target.value })} />
                ) : (
                  <strong>{h.name}</strong>
                )}
                <span className={h.status === 'connected' ? 'hint' : 'chip chip--danger'}>{h.status === 'connected' ? 'at the lock' : 'stepped away'}</span>
                {h.feedback && <span className="chip chip--warn">POISONED</span>}
                {h.reliableTalent && <span className="chip" title="Reliable Talent">RT</span>}
                {pickBonus(h) && (
                  <span className="chip" title={`Thieves' tools: ${pickBonus(h)!.note}`}>
                    Pick {pickBonus(h)!.value >= 0 ? '+' : ''}
                    {pickBonus(h)!.value}
                  </span>
                )}
                {h.tools && h.tools !== 'standard' && (
                  <span className={`chip ${(TOOL_QUALITY.find((t) => t.id === h.tools)?.bonus ?? 0) < 0 ? 'chip--warn' : ''}`} title={TOOL_QUALITY.find((t) => t.id === h.tools)?.help}>
                    {TOOL_QUALITY.find((t) => t.id === h.tools)?.label}
                  </span>
                )}
                {view.pickBreakage && h.cp === 0 && <span className="chip chip--danger">NO PICKS</span>}
              </div>
              {showPicks && (
                <div className={`cpbar ${h.cp === 0 ? 'zero' : pct <= 50 ? 'low' : ''}`} title={`Picks ${h.cp}/${h.maxCp}`}>
                  <div style={{ width: `${pct}%` }} />
                </div>
              )}
              <div className="row hint">
                {showPicks ? `Picks ${h.cp}/${h.maxCp} · ` : ''}failures {h.failures}
              </div>
              {gm && (
                <div className="row">
                  {showPicks && (
                    <label>
                      Picks <input type="number" value={h.cp} onChange={(e) => onUpdate(h.id, { cp: Number(e.target.value) || 0 })} />
                    </label>
                  )}
                  <label title="Dexterity modifier. With it set, pick checks fill in Dex + proficiency as the bonus. Leave blank to type bonuses by hand.">
                    Dex mod <input type="number" value={h.dexMod ?? ''} placeholder="—" onChange={(e) => onUpdate(h.id, { dexMod: e.target.value === '' ? null : Number(e.target.value) || 0 })} />
                  </label>
                  <label title="Proficiency bonus (+2 at levels 1-4, +3 at 5-8, +4 at 9-12, +5 at 13-16, +6 at 17-20).">
                    Prof. bonus <input type="number" value={h.proficiency} onChange={(e) => onUpdate(h.id, { proficiency: Number(e.target.value) || 0 })} />
                  </label>
                  <label title="Thieves' tools proficiency. Expertise (rogues, some feats) doubles the proficiency bonus.">
                    Thieves' tools{' '}
                    <select value={h.toolProf ?? 'proficient'} onChange={(e) => onUpdate(h.id, { toolProf: e.target.value as HackerState['toolProf'] })}>
                      <option value="none">Not proficient</option>
                      <option value="proficient">Proficient</option>
                      <option value="expertise">Expertise</option>
                    </select>
                  </label>
                  <label title="Passive Wisdom (Perception). Hidden traps at or below it are spotted without a search.">
                    Passive Perc. <input type="number" value={h.passivePerception ?? ''} placeholder="—" onChange={(e) => onUpdate(h.id, { passivePerception: e.target.value === '' ? 0 : Number(e.target.value) || 0 })} />
                  </label>
                  <label title="The picks this lockpicker carries. Added to every pick check.">
                    Tools{' '}
                    <select value={h.tools ?? 'standard'} onChange={(e) => onUpdate(h.id, { tools: e.target.value as HackerState['tools'] })}>
                      {TOOL_QUALITY.map((t) => (
                        <option key={t.id} value={t.id} title={t.help}>
                          {t.label} ({t.bonus >= 0 ? '+' : ''}
                          {t.bonus})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="check" title="Rogue 11+: on picking and searching, a d20 below 10 counts as 10 (when the app rolls).">
                    <input type="checkbox" checked={h.reliableTalent === true} onChange={(e) => onUpdate(h.id, { reliableTalent: e.target.checked })} /> Reliable Talent
                  </label>
                  {h.feedback && (
                    <button className="btn" onClick={() => onUpdate(h.id, { feedback: false })}>
                      Cure poison
                    </button>
                  )}
                  {h.status !== 'connected' && (
                    <button className="btn" onClick={() => onReconnect(h.id)}>
                      Back to the lock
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
            Add lockpicker
          </button>
        )}
      </div>
    </details>
  );
}

/** Speak a command word or try a combination; words that worked before are offered as buttons. */
function WordForm({ onTry, known, open }: { onTry(word: string): void; known?: string[]; open: boolean }) {
  return (
    <details open={open}>
      <summary>Speak a word or dial a combination</summary>
      <form
        className="inline-form"
        onSubmit={(e) => {
          e.preventDefault();
          const f = e.currentTarget;
          const v = (new FormData(f).get('word') as string).trim();
          if (v) onTry(v);
          f.reset();
        }}
      >
        <input name="word" placeholder="Word or combination" aria-label="Word or combination" autoComplete="off" />
        <button className="btn">Try</button>
      </form>
      {!!known?.length && (
        <div className="btn-row">
          <span className="hint">Words that worked before:</span>
          {known.map((k) => (
            <button key={k} type="button" className="btn" onClick={() => onTry(k)} title={`Try "${k}" here`}>
              {k}
            </button>
          ))}
        </div>
      )}
    </details>
  );
}

/** Pick a key from the party's ring and try it. */
function KeyPicker({ keys, label, onPick }: { keys: NonNullable<View['keyring']>; label: string; onPick(id: string): void }) {
  const [id, setId] = useState(keys[0]?.id ?? '');
  const cur = keys.some((k) => k.id === id) ? id : (keys[0]?.id ?? '');
  return (
    <form
      className="inline-form key-picker"
      onSubmit={(e) => {
        e.preventDefault();
        if (cur) onPick(cur);
      }}
    >
      <label className="field field--inline">
        {label}
        <select value={cur} onChange={(e) => setId(e.target.value)}>
          {keys.map((k) => (
            <option key={k.id} value={k.id}>
              {k.name}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" className="btn btn--primary">
        Turn it
      </button>
    </form>
  );
}

/** Work the part slowly until it gives (no roll), if the picker could make the DC at all. */
function TakeTime({ rounds, hacker, onGo }: { rounds: number; hacker?: HackerState; onGo(bonus: number): void }) {
  const sheet = pickBonus(hacker);
  const [bonus, setBonus] = useState(String(sheet?.value ?? 0));
  return (
    <details>
      <summary className="hint">No rush? Take your time ({rounds} rounds)</summary>
      <p className="hint">
        With no one pressing you, work it until it gives: if you could make the DC on a 20, it opens after {rounds} rounds. Patrols keep walking, and traps that fire on a failure
        still go off once from the slips along the way.
      </p>
      <form
        className="inline-form"
        onSubmit={(e) => {
          e.preventDefault();
          onGo(Number.parseInt(bonus, 10) || 0);
        }}
      >
        {!sheet && (
          <label className="field field--inline">
            Your pick bonus
            <input className="num" type="number" value={bonus} onChange={(e) => setBonus(e.target.value)} />
          </label>
        )}
        <button type="submit" className="btn">
          Take your time
        </button>
      </form>
    </details>
  );
}

/** Smash a part: an attack roll against its AC, then damage (a number, or dice the app rolls). */
function Smash({ node, ruleset, onSubmit }: { node: ViewNode; ruleset: Ruleset; onSubmit(c: CheckInput, damage: string): void }) {
  const [damage, setDamage] = useState('1d8+3');
  return (
    <details>
      <summary>Smash it (loud)</summary>
      <p className="hint">Attack it with a weapon or a hammer. Every alarm hears it.{node.breakable?.ac ? ` AC ${node.breakable.ac}, ${node.breakable.hp} HP${node.breakable.threshold ? `, threshold ${node.breakable.threshold}` : ''}.` : ''}</p>
      <CheckForm ruleset={ruleset} title={`Attack ${node.name}`} check="Attack roll" onSubmit={(c) => onSubmit(c, damage)} submitLabel="Attack">
        <label className="field">
          Damage on a hit <span className="hint">(a number, or dice such as 1d8+3)</span>
          <input value={damage} onChange={(e) => setDamage(e.target.value)} />
        </label>
      </CheckForm>
    </details>
  );
}

/** The party's keys and wax impressions. The GM also sees every key in the lock and where it is. */
function KeyRing({ view, gm, canAct, ruleset, hacker, onCut }: { view: View; gm: boolean; canAct: boolean; ruleset: Ruleset; hacker?: HackerState; onCut(nodeId: string): (c: CheckInput) => void }) {
  const ring = view.keyring ?? [];
  const imps = view.impressions ?? [];
  const all = gm ? (view.keys ?? []) : [];
  if (!ring.length && !imps.length && !all.length) return null;
  const nameOf = (id: string) => view.nodes.find((n) => n.id === id)?.name ?? '?';
  return (
    <details className="panel keyring" open>
      <summary>Key ring ({ring.length})</summary>
      {ring.length ? (
        <ul className="keys">
          {ring.map((k) => (
            <li key={k.id}>
              🗝 {k.name}
              {gm && <span className="hint"> fits {k.fits.map(nameOf).join(', ') || 'nothing'}</span>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="hint">No keys yet.</p>
      )}
      <p className="hint">Select a part and use "Try a key". A key that fits opens it without a sound.</p>
      {imps.map((i) => (
        <details key={i.id}>
          <summary>Wax impression of {i.name}: cut a key</summary>
          <p className="hint">An hour with a file and a blank. Failing by 5 or more ruins the impression.</p>
          {canAct && <CheckForm ruleset={ruleset} title={`Cut a key for ${i.name}`} check="Dexterity with tinker's tools or thieves' tools" dc={view.showDcs ? i.dc : undefined} onSubmit={onCut(i.id)} suggestedBonus={pickBonus(hacker)} />}
        </details>
      ))}
      {gm && all.length > 0 && (
        <details>
          <summary className="badge-gm">GM: every key</summary>
          {all.map((k) => (
            <p key={k.id} className="hint">
              {k.name}: fits {k.fits.map(nameOf).join(', ') || 'nothing'}
              {k.held ? ' · the party starts with it' : k.foundIn ? ` · found in ${nameOf(k.foundIn)}` : ''}
              {k.note ? ` · ${k.note}` : ''}
            </p>
          ))}
        </details>
      )}
    </details>
  );
}
