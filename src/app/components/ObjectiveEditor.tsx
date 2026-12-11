import { REWARD_KINDS } from '../../engine';
import type { Encounter, Objective, Reward } from '../../engine';

/** Edits one victory objective: what players see, whether it's hidden, and its rewards. */
export function ObjectiveFields({ objective, placeholder, onChange }: { objective: Objective; placeholder: string; onChange(o: Objective): void }) {
  const rewards = objective.rewards ?? [];
  const setRewards = (r: Reward[]) => onChange({ ...objective, rewards: r });
  return (
    <div className="objective-fields">
      <label className="field">
        Goal as players see it
        <input value={objective.label ?? ''} placeholder={placeholder} maxLength={120} onChange={(e) => onChange({ ...objective, label: e.target.value || undefined })} />
      </label>
      <label className="check">
        <input type="checkbox" checked={objective.hidden === true} onChange={(e) => onChange({ ...objective, hidden: e.target.checked || undefined })} />
        Secret goal (players learn of it when it's done)
      </label>
      <p className="hint">Revealed when this goal is done (loot, lore, a note). Players never see these before then.</p>
      {rewards.map((r, i) => (
        <div key={i} className="reward-row">
          <div className="inline-form">
            <select aria-label="Kind" value={r.kind} onChange={(e) => setRewards(rewards.map((x, j) => (j === i ? { ...x, kind: e.target.value as Reward['kind'] } : x)))}>
              {REWARD_KINDS.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.label}
                </option>
              ))}
            </select>
            <input aria-label="Title" placeholder="Title (optional)" value={r.title ?? ''} maxLength={120} onChange={(e) => setRewards(rewards.map((x, j) => (j === i ? { ...x, title: e.target.value || undefined } : x)))} />
            <button type="button" className="btn" aria-label="Remove" onClick={() => setRewards(rewards.filter((_, j) => j !== i))}>
              ×
            </button>
          </div>
          <textarea aria-label="Text" rows={3} value={r.text} onChange={(e) => setRewards(rewards.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} />
        </div>
      ))}
      <button type="button" className="btn" onClick={() => setRewards([...rewards, { kind: 'loot', text: '' }])}>
        Add a reveal
      </button>
    </div>
  );
}

export const goalIdFor = (nodeId: string) => `goal-${nodeId}`;

/** The victory goal tick box on a part. Ticking adds an "open this part" objective. */
export function NodeGoal({ encounter, nodeId, nodeName, onEncounterChange }: { encounter: Encounter; nodeId: string; nodeName: string; onEncounterChange(patch: Partial<Encounter>): void }) {
  const list = encounter.objectives ?? [];
  const mine = list.find((o) => o.nodeId === nodeId && (o.kind === 'open' || o.kind === 'control'));
  const set = (next: Objective[]) => onEncounterChange({ objectives: next.length ? next : undefined });
  return (
    <div className="goal-box">
      <label className="check">
        <input
          type="checkbox"
          checked={!!mine}
          onChange={(e) => set(e.target.checked ? [...list, { id: goalIdFor(nodeId), kind: 'open', nodeId }] : list.filter((o) => o !== mine))}
        />
        <strong>Victory goal</strong> (the challenge is won when this is open)
      </label>
      {mine && <ObjectiveFields objective={mine} placeholder={`Open ${nodeName}`} onChange={(o) => set(list.map((x) => (x === mine ? o : x)))} />}
    </div>
  );
}

/** Lock-wide goal settings: all or any, and goals the GM judges by hand. */
export function GoalSettings({ encounter, onChange }: { encounter: Encounter; onChange(patch: Partial<Encounter>): void }) {
  const list = encounter.objectives ?? [];
  const set = (next: Objective[]) => onChange({ objectives: next.length ? next : undefined });
  const gm = list.filter((o) => o.kind === 'gm');
  return (
    <details className="panel" open={list.length > 0}>
      <summary>Victory goals ({list.length || 'the bolt'})</summary>
      <p className="hint">
        {list.length
          ? 'Tick "Victory goal" on any part to add it. The goals players can see are listed for them during the run.'
          : 'No goals set: drawing the bolt wins. Tick "Victory goal" on any part to choose what wins instead.'}
      </p>
      {list.length > 1 && (
        <label className="field">
          Win when
          <select value={encounter.objectiveMode ?? 'all'} onChange={(e) => onChange({ objectiveMode: e.target.value === 'any' ? 'any' : undefined })}>
            <option value="all">every goal is done</option>
            <option value="any">any one goal is done</option>
          </select>
        </label>
      )}
      {list
        .filter((o) => o.kind !== 'gm')
        .map((o) => (
          <p key={o.id} className="readout">
            Goal: {o.label || (o.kind === 'root' ? 'Draw the bolt' : `Open ${encounter.nodes.find((n) => n.id === o.nodeId)?.name ?? '?'}`)}
            {o.rewards?.length ? ` · ${o.rewards.length} reveal${o.rewards.length === 1 ? '' : 's'}` : ''}
            {o.hidden ? ' · secret' : ''}
          </p>
        ))}
      {gm.map((o) => (
        <div key={o.id} className="goal-box">
          <div className="inline-form">
            <strong>GM-judged goal</strong>
            <button type="button" className="btn" onClick={() => set(list.filter((x) => x !== o))}>
              Remove
            </button>
          </div>
          <ObjectiveFields objective={o} placeholder="Escape unseen" onChange={(n) => set(list.map((x) => (x === o ? n : x)))} />
        </div>
      ))}
      <button type="button" className="btn" onClick={() => set([...list, { id: `goal-gm-${Date.now().toString(36)}`, kind: 'gm', label: '' }])}>
        Add a goal the GM ticks off (escape unseen, keep the guard asleep)
      </button>
    </details>
  );
}
