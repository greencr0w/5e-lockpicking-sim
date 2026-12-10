import { getSetting, tierDef } from '../../engine';
import type { Encounter, NetNode, NodePatch, Ruleset } from '../../engine';
import { Icon, NODE_ICON } from '../icons';

const TYPE_LABEL: Record<string, string> = {
  entry: 'Entry',
  directory: 'Directory',
  data: 'Data',
  firewall: 'Firewall',
};

const TYPE_HELP: Record<string, string> = {
  entry: 'Where the hacker starts. Always open.',
  directory: 'Holds other nodes. Opening it reveals what is inside.',
  data: 'A file the players can read once it is open.',
  firewall: 'Guards what is behind it. Its DC is the tier DC plus the firewall bonus.',
};

export function NodeInspector({
  node,
  encounter,
  ruleset,
  onChange,
  onDelete,
}: {
  node: NetNode;
  encounter: Encounter;
  ruleset: Ruleset;
  onChange(patch: NodePatch): void;
  onDelete(): void;
}) {
  const isEntry = node.type === 'entry';
  const dc = ruleset.nodeDc(node, { encounter });
  const tier = tierDef(ruleset, node.tier);
  return (
    <div className="inspector">
      <h2>
        <Icon name={NODE_ICON[node.type]} /> {TYPE_LABEL[node.type] ?? node.type}
      </h2>
      <p className="hint">{TYPE_HELP[node.type]}</p>
      <label className="field">
        Name
        <input value={node.name} onChange={(e) => onChange({ name: e.target.value })} />
      </label>
      {!isEntry && (
        <>
          <label className="field">
            Type
            <select value={node.type} onChange={(e) => onChange({ type: e.target.value as NetNode['type'] })}>
              {ruleset.nodeTypes
                .filter((t) => t !== 'entry')
                .map((t) => (
                  <option key={t} value={t}>
                    {TYPE_LABEL[t] ?? t}
                  </option>
                ))}
            </select>
          </label>
          <label className="field">
            Tier
            <select value={node.tier} onChange={(e) => onChange({ tier: Number(e.target.value) })}>
              {ruleset.tiers.map((t) => (
                <option key={t.tier} value={t.tier}>
                  {t.label}: DC {t.dc} ({t.example})
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Custom DC <span className="hint">(blank = tier DC)</span>
            <input
              type="number"
              value={node.customDc ?? ''}
              placeholder={String(tier.dc + (node.type === 'firewall' ? getSetting<number>(ruleset, encounter, 'firewallBonus') : 0))}
              onChange={(e) => onChange({ customDc: e.target.value === '' ? null : Number(e.target.value) })}
            />
          </label>
          <p className="readout">
            Check: {ruleset.defaultCheck} vs <strong>DC {dc}</strong>
          </p>
          <label className="check">
            <input type="checkbox" checked={node.locked} onChange={(e) => onChange({ locked: e.target.checked })} />
            Locked (needs a check to open)
          </label>
          <label className="check">
            <input type="checkbox" checked={node.visibleAtStart} onChange={(e) => onChange({ visibleAtStart: e.target.checked })} />
            Visible at start
          </label>
          <label className="check">
            <input type="checkbox" checked={node.hidden} onChange={(e) => onChange({ hidden: e.target.checked })} />
            Concealed (not found by opening its parent; GM reveals it)
          </label>
        </>
      )}
      <label className="field">
        {node.type === 'data' ? 'File contents (shown when open)' : 'Description (shown when open)'}
        <textarea rows={node.type === 'data' ? 8 : 3} value={node.content} onChange={(e) => onChange({ content: e.target.value })} />
      </label>
      {!isEntry && (
        <button className="btn btn--danger" onClick={onDelete}>
          Delete node (children move to Entry)
        </button>
      )}
    </div>
  );
}

export function EncounterSettings({
  encounter,
  ruleset,
  onChange,
}: {
  encounter: Encounter;
  ruleset: Ruleset;
  onChange(patch: Partial<Encounter>): void;
}) {
  return (
    <div className="inspector">
      <h2>Network settings</h2>
      <label className="field">
        Name
        <input value={encounter.name} onChange={(e) => onChange({ name: e.target.value })} />
      </label>
      <p className="readout">
        Rules: {ruleset.name} (v{ruleset.version})
      </p>
      <label className="field">
        Failures before {ruleset.terminology.countermeasure}s respond
        <input
          type="number"
          min={1}
          value={encounter.failureThreshold}
          onChange={(e) => onChange({ failureThreshold: Math.max(1, Number(e.target.value) || 1) })}
        />
      </label>
      <label className="check">
        <input type="checkbox" checked={encounter.showDcsToPlayers} onChange={(e) => onChange({ showDcsToPlayers: e.target.checked })} />
        Players see DCs
      </label>
      {ruleset.settings.map((s) => {
        const v = getSetting(ruleset, encounter, s.key);
        const set = (val: number | boolean | string) => onChange({ settings: { ...encounter.settings, [s.key]: val } });
        return s.type === 'boolean' ? (
          <label key={s.key} className="check" title={s.help}>
            <input type="checkbox" checked={Boolean(v)} onChange={(e) => set(e.target.checked)} />
            {s.label}
          </label>
        ) : (
          <label key={s.key} className="field" title={s.help}>
            {s.label}
            <input
              type={s.type === 'number' ? 'number' : 'text'}
              value={String(v)}
              onChange={(e) => set(s.type === 'number' ? Number(e.target.value) || 0 : e.target.value)}
            />
            {s.help && <span className="hint">{s.help}</span>}
          </label>
        );
      })}
      <p className="hint">Select a node to edit it. Drag from a node's bottom dot to another node's top dot to make it that node's parent.</p>
    </div>
  );
}
