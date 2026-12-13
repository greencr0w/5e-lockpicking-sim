import { useMemo, useState } from 'react';
import { NODE_CATEGORY, addNode, deleteNode, exportEncounter, getNode, isCountermeasure, moveNode, addRoute, makeMainRoute, removeRoute, setParent, setRouteFree, setRouteSecret, updateNode, validateGraph } from '../../engine';
import type { Encounter, NodeType, Ruleset } from '../../engine';
import { EncounterSettings, NodeInspector } from '../components/Inspector';
import { NetworkMap } from '../components/NetworkMap';
import type { MapItem } from '../components/NetworkMap';
import { go } from '../hooks';
import { Icon, NODE_ICON, iconFor } from '../icons';
import { CATEGORY_LABEL, TYPE_LABEL } from '../labels';
import { download, loadVersions, markExported, saveEncounter, slug } from '../storage';

export function Editor({ encounter, ruleset }: { encounter: Encounter; ruleset: Ruleset }) {
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [snap, setSnap] = useState(true);
  const [showVersions, setShowVersions] = useState(false);

  const apply = (fn: (e: Encounter) => Encounter) => {
    try {
      saveEncounter(fn(encounter));
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const items: MapItem[] = useMemo(
    () =>
      encounter.nodes.map((n) => ({
        id: n.id,
        type: n.type,
        name: n.name,
        tier: n.tier,
        parentId: n.parentId,
        extraParentIds: n.extraParentIds,
        secretRouteIds: n.hiddenRoutes,
        freeRouteIds: n.freeFrom,
        position: n.position,
        dc: n.type === 'entry' ? undefined : ruleset.nodeDc(n, { encounter }),
        open: !n.locked || n.type === 'entry',
        hiddenFromPlayers: n.hidden || n.type === 'fake-shell',
        icon: iconFor(n, (id) => ruleset.skills.find((s) => s.id === id)?.icon ?? ruleset.tools.find((t) => t.id === id)?.icon),
        tone: isCountermeasure(n.type) ? ('countermeasure' as const) : undefined,
        tags: [
          ...(n.membersOnly ? ['ARCANE'] : []),
          ...(n.password ? ['KEY'] : []),
          ...(n.magical ? ['MAGIC'] : []),
          ...(n.ward ? [n.ward.kind.toUpperCase()] : []),
          ...(n.requires?.length ? [`NEEDS ${n.requiresCount && n.requiresCount < n.requires.length ? `${n.requiresCount}/` : ''}${n.requires.length}`] : []),
          ...(n.partner ? ['TWO HANDS'] : []),
          ...(n.effects?.length ? ['MOVES PARTS'] : []),
          ...(n.type === 'lockout' && n.lockoutScope === 'section' ? ['SECTION'] : []),
          ...(n.freeFrom?.length ? ['LATCH'] : []),
          ...(isCountermeasure(n.type) && !n.armed ? ['OFF'] : []),
        ],
      })),
    [encounter, ruleset],
  );

  const node = selected ? getNode(encounter, selected) : undefined;
  const problems = validateGraph(encounter, ruleset);
  const addable = ruleset.nodeTypes.filter((t) => t !== 'entry');

  const add = (type: NodeType) => {
    const parent = node ?? encounter.nodes[0]!;
    const r = addNode(encounter, type, { parentId: parent.id });
    saveEncounter(r.encounter);
    setSelected(r.node.id);
  };

  return (
    <div className="screen screen--editor">
      <div className="toolbar">
        <span className="toolbar__label">Add behind {node?.name ?? encounter.nodes[0]!.name}:</span>
        {(['directory', 'root', 'feedback'] as const).map((t) => (
          <button key={t} className="btn" onClick={() => add(t)}>
            <Icon name={NODE_ICON[t]} /> {TYPE_LABEL[t]}
          </button>
        ))}
        <select
          aria-label="Add another part type"
          value=""
          onChange={(e) => {
            if (e.target.value) add(e.target.value as NodeType);
          }}
        >
          <option value="">More…</option>
          {(['network', 'module', 'countermeasure', 'special'] as const).map((cat) => (
            <optgroup key={cat} label={CATEGORY_LABEL[cat] ?? cat}>
              {addable
                .filter((t) => NODE_CATEGORY[t] === cat)
                .map((t) => (
                  <option key={t} value={t}>
                    {TYPE_LABEL[t] ?? t}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
        <span className="spacer" />
        <label className="check">
          <input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} /> Snap to grid
        </label>
        <button className="btn" onClick={() => setShowVersions((v) => !v)}>
          Versions
        </button>
        <button
          className="btn"
          onClick={() => {
            download(`${slug(encounter.name)}.eghs.json`, exportEncounter(encounter));
            markExported();
          }}
        >
          Export
        </button>
        <button
          className="btn btn--primary"
          disabled={problems.length > 0}
          title={problems.join('\n')}
          onClick={() => {
            saveEncounter(encounter, { snapshot: true });
            go(`run/${encounter.id}`);
          }}
        >
          Run ▶
        </button>
      </div>
      {error && (
        <div className="banner banner--error" role="alert">
          {error} <button onClick={() => setError(null)}>×</button>
        </div>
      )}
      {problems.length > 0 && <div className="banner banner--warn">{problems.join(' · ')}</div>}
      <div className="split">
        <NetworkMap
          items={items}
          selectedId={selected}
          onSelect={setSelected}
          editable
          snap={snap}
          onMove={(id, pos) => apply((e) => moveNode(e, id, pos))}
          onLink={(child, parent, extra) => apply((e) => (extra ? addRoute(e, child, parent) : setParent(e, child, parent)))}
          onDelete={(id) => {
            apply((e) => deleteNode(e, id));
            setSelected(null);
          }}
        />
        <aside className="side">
          {showVersions ? (
            <Versions encounter={encounter} onClose={() => setShowVersions(false)} />
          ) : node ? (
            <NodeInspector
              key={node.id}
              node={node}
              encounter={encounter}
              ruleset={ruleset}
              onChange={(patch) => apply((e) => updateNode(e, node.id, patch))}
              onRoute={(op, parent) =>
                apply((e) =>
                  op === 'add'
                    ? addRoute(e, node.id, parent)
                    : op === 'remove'
                      ? removeRoute(e, node.id, parent)
                      : op === 'main'
                        ? makeMainRoute(e, node.id, parent)
                        : op === 'secret' || op === 'unsecret'
                          ? setRouteSecret(e, node.id, parent, op === 'secret')
                          : setRouteFree(e, node.id, parent, op === 'free'),
                )
              }
              onEncounterChange={(patch) => apply((e) => ({ ...e, ...patch, updatedAt: new Date().toISOString() }))}
              onDelete={() => {
                apply((e) => deleteNode(e, node.id));
                setSelected(null);
              }}
            />
          ) : (
            <EncounterSettings encounter={encounter} ruleset={ruleset} onChange={(patch) => apply((e) => ({ ...e, ...patch, updatedAt: new Date().toISOString() }))} />
          )}
        </aside>
      </div>
    </div>
  );
}

function Versions({ encounter, onClose }: { encounter: Encounter; onClose(): void }) {
  const versions = loadVersions(encounter.id);
  return (
    <div className="inspector">
      <h2>Saved versions</h2>
      <p className="hint">The last 10 versions are kept on this device, at most one every 5 minutes, plus one each time you press Run.</p>
      {versions.length === 0 && <p>No earlier versions yet.</p>}
      <ul className="list">
        {versions.map((v) => (
          <li key={v.savedAt}>
            {new Date(v.savedAt).toLocaleString()} · {v.encounter.nodes.length} nodes
            <button
              className="btn"
              onClick={() => {
                saveEncounter({ ...v.encounter, updatedAt: new Date().toISOString() }, { snapshot: true });
                onClose();
              }}
            >
              Restore
            </button>
          </li>
        ))}
      </ul>
      <button className="btn" onClick={onClose}>
        Back
      </button>
    </div>
  );
}
