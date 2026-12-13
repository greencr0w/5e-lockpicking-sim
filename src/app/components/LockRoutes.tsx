import { CONTROL_EFFECT_KINDS, getNode, isAncestor, isCountermeasure, parentsOf } from '../../engine';
import type { ControlEffect, ControlEffectKind, Encounter, NetNode, NodePatch } from '../../engine';

export type RouteOp = 'add' | 'remove' | 'main' | 'secret' | 'unsecret' | 'free' | 'unfree';

/** Ways in to a part: its parents. Any one open way in reaches it. */
export function RoutesIn({ node, encounter, onRoute }: { node: NetNode; encounter: Encounter; onRoute(op: RouteOp, parentId: string): void }) {
  const parents = parentsOf(node);
  const name = (id: string) => getNode(encounter, id)?.name ?? '(missing)';
  const candidates = encounter.nodes.filter((n) => n.id !== node.id && !parents.includes(n.id) && !isAncestor(encounter, node.id, n.id) && !isCountermeasure(n.type));
  return (
    <div className="field">
      Ways in <span className="hint">(any one open way reaches this part; Shift-drag on the map also adds one)</span>
      <ul className="routes">
        {parents.map((p, i) => (
          <li key={p}>
            {name(p)} {i === 0 && parents.length > 1 && <span className="tag">MAIN</span>}
            <span className="routes__actions">
              {i > 0 && (
                <label className="check" title="A hidden way in: it doesn't count, and players don't see it, until Inspect, a search or the GM finds it">
                  <input type="checkbox" checked={!!node.hiddenRoutes?.includes(p)} onChange={(e) => onRoute(e.target.checked ? 'secret' : 'unsecret', p)} />
                  Secret
                </label>
              )}
              {node.type !== 'entry' && (
                <label className="check" title={`A one-way latch: once ${name(p)} is open, this opens by hand with no check. From any other side it is a normal lock.`}>
                  <input type="checkbox" checked={!!node.freeFrom?.includes(p)} onChange={(e) => onRoute(e.target.checked ? 'free' : 'unfree', p)} />
                  Latch from this side
                </label>
              )}
              {i > 0 && (
                <button className="btn" onClick={() => onRoute('main', p)} title="Make this the main parent">
                  Make main
                </button>
              )}
              {parents.length > 1 && (
                <button className="btn" onClick={() => onRoute('remove', p)} title={`Remove the way in from ${name(p)}`}>
                  Remove
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
      {candidates.length > 0 && (
        <select aria-label="Add a way in from" value="" onChange={(e) => e.target.value && onRoute('add', e.target.value)}>
          <option value="">Add a way in from...</option>
          {candidates.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

/** How many of the "Needs open first" parts must be open: all, or any N. */
export function RequiresCountField({ node, onChange }: { node: NetNode; onChange(patch: NodePatch): void }) {
  const total = node.requires?.length ?? 0;
  if (total < 2) return null;
  const n = node.requiresCount && node.requiresCount < total ? node.requiresCount : total;
  return (
    <label className="field">
      How many of them <span className="hint">(any {n} of {total}; set it to {total} for all of them)</span>
      <input type="number" min={1} max={total} value={n} onChange={(e) => {
        const v = Math.max(1, Math.min(total, Number(e.target.value) || total));
        onChange({ requiresCount: v >= total ? undefined : v });
      }} />
    </label>
  );
}

const EFFECT_LABEL: Record<ControlEffectKind, string> = { open: 'Opens', disarm: 'Disarms', reveal: 'Reveals', lock: 'Locks again' };

/** What working a mechanism does to other parts. */
export function EffectsField({ node, encounter, onChange }: { node: NetNode; encounter: Encounter; onChange(patch: NodePatch): void }) {
  const list = node.effects ?? [];
  const targets = encounter.nodes.filter((n) => n.id !== node.id && n.type !== 'entry');
  const set = (next: ControlEffect[]) => onChange({ effects: next.length ? next : undefined });
  return (
    <div className="field">
      What it moves <span className="hint">(when worked, as well as its own text)</span>
      {list.map((e, i) => (
        <div key={i} className="effects__row">
          <select aria-label="Effect" value={e.kind} onChange={(ev) => set(list.map((x, j) => (j === i ? { ...x, kind: ev.target.value as ControlEffectKind } : x)))}>
            {CONTROL_EFFECT_KINDS.map((k) => (
              <option key={k} value={k}>
                {EFFECT_LABEL[k]}
              </option>
            ))}
          </select>
          <select aria-label="Target part" value={e.nodeId} onChange={(ev) => set(list.map((x, j) => (j === i ? { ...x, nodeId: ev.target.value } : x)))}>
            {targets.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <button className="btn" onClick={() => set(list.filter((_, j) => j !== i))}>
            Remove
          </button>
        </div>
      ))}
      {targets.length > 0 && (
        <button className="btn" onClick={() => set([...list, { kind: 'open', nodeId: targets[0]!.id }])}>
          Add an effect
        </button>
      )}
      <span className="hint">Opens: no check. Disarms: a trap. Reveals: shows a part and any secret way into it. Locks again: shuts it.</span>
    </div>
  );
}
