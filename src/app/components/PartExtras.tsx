import { OBJECT_AC, OBJECT_HP, isCountermeasure } from '../../engine';
import type { Encounter, KeyDef, NetNode, NodePatch, Ruleset } from '../../engine';

const MAKERS: [string, string][] = [
  ['none', 'No mark'],
  ['dwarven', 'Dwarven (DC +5 to force)'],
  ['elven', 'Elven (quiet; feel the pins from further off)'],
  ['gnomish', 'Gnomish (a hidden spring)'],
  ['guild', "Guild (a thieves' cant mark)"],
];
const CONDITIONS: [string, string][] = [
  ['sound', 'Sound'],
  ['rusted', 'Rusted (disadvantage to pick, DC -5 to force)'],
  ['oiled', 'Oiled (advantage to pick)'],
  ['frozen', 'Frozen (thaw it first)'],
  ['flooded', 'Flooded (drain it first)'],
];
const CURSES: [string, string][] = [
  ['none', 'None'],
  ['mimic', 'Mimic'],
  ['soulbound', 'Soulbound'],
  ['spiteful', 'Spiteful'],
];

/** True for rulesets with lock rules (they have a noise meter). */
export const isLockRuleset = (rs: Ruleset) => rs.settings.some((d) => d.key === 'noiseLimit');

/**
 * Lock-only fields on a part: its own maker, condition and curse; how hard a concealed part
 * is to find; smashing it (DMG object stats); patrol and vial timers; the keys that fit it.
 */
export function PartExtras({ node, encounter, ruleset, onChange, onEncounterChange }: { node: NetNode; encounter: Encounter; ruleset: Ruleset; onChange(p: NodePatch): void; onEncounterChange?(p: Partial<Encounter>): void }) {
  if (!isLockRuleset(ruleset) || node.type === 'entry') return null;
  const cm = isCountermeasure(node.type);
  const lockPart = !cm && node.type !== 'threat' && node.type !== 'skill';
  const keys = encounter.keys ?? [];
  const setKeys = (next: KeyDef[]) => onEncounterChange?.({ keys: next.length ? next : undefined });
  const obj = node.object;
  const contents = encounter.nodes.filter((n) => n.type === 'data');
  const trait = (key: 'maker' | 'condition' | 'curse', label: string, options: [string, string][]) => (
    <label className="field">
      {label}
      <select value={node[key] ?? ''} onChange={(e) => onChange({ [key]: e.target.value || undefined })}>
        <option value="">Same as the lock</option>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <>
      {lockPart && (
        <details className="panel">
          <summary>This part's own make{node.maker || node.condition || node.curse ? ' (set)' : ''}</summary>
          <p className="hint">For a lock with mixed parts: a rusted outer gate with an oiled strongbox behind it, or one cursed coffer.</p>
          {trait('maker', "Maker's mark", MAKERS)}
          {trait('condition', 'Condition', CONDITIONS)}
          {trait('curse', 'Curse', CURSES)}
        </details>
      )}
      {node.hidden && (
        <label className="field">
          Search DC to find it <span className="hint">(a search of the part it sits in, once that part is open; default 15)</span>
          <input type="number" min={1} max={40} value={node.searchDc ?? ''} placeholder="15" onChange={(e) => onChange({ searchDc: e.target.value === '' ? undefined : Number(e.target.value) })} />
        </label>
      )}
      {lockPart && (
        <details className="panel" open={!!obj}>
          <summary>Can be smashed{obj ? ` (AC ${obj.ac}, ${obj.hp} HP)` : ''}</summary>
          <label className="check">
            <input type="checkbox" checked={!!obj} onChange={(e) => onChange({ object: e.target.checked ? { ac: 15, hp: 10 } : undefined })} />
            Players can attack it (DMG object rules). Loud.
          </label>
          {obj && (
            <>
              <label className="field">
                Material
                <select value={OBJECT_AC.find((m) => m.ac === obj.ac)?.id ?? ''} onChange={(e) => onChange({ object: { ...obj, ac: OBJECT_AC.find((m) => m.id === e.target.value)?.ac ?? obj.ac } })}>
                  <option value="">Custom AC</option>
                  {OBJECT_AC.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} (AC {m.ac})
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Size and toughness
                <select
                  value=""
                  onChange={(e) => {
                    const [size, kind] = e.target.value.split(':');
                    const row = OBJECT_HP.find((r) => r.id === size);
                    if (row) onChange({ object: { ...obj, hp: kind === 'fragile' ? row.fragile : row.resilient } });
                  }}
                >
                  <option value="">Pick to fill in HP…</option>
                  {OBJECT_HP.flatMap((r) => [
                    <option key={`${r.id}f`} value={`${r.id}:fragile`}>
                      {r.label}, fragile ({r.fragile} HP)
                    </option>,
                    <option key={`${r.id}r`} value={`${r.id}:resilient`}>
                      {r.label}, resilient ({r.resilient} HP)
                    </option>,
                  ])}
                </select>
              </label>
              <div className="inline-form">
                <label className="field field--inline">
                  AC
                  <input className="num" type="number" value={obj.ac} onChange={(e) => onChange({ object: { ...obj, ac: Math.max(1, Number(e.target.value) || 1) } })} />
                </label>
                <label className="field field--inline">
                  HP
                  <input className="num" type="number" value={obj.hp} onChange={(e) => onChange({ object: { ...obj, hp: Math.max(1, Number(e.target.value) || 1) } })} />
                </label>
                <label className="field field--inline" title="Damage below this from one blow does nothing (doors, vault walls)">
                  Threshold
                  <input className="num" type="number" value={obj.threshold ?? ''} onChange={(e) => onChange({ object: { ...obj, threshold: e.target.value === '' ? undefined : Math.max(1, Number(e.target.value)) } })} />
                </label>
              </div>
              <label className="check">
                <input type="checkbox" checked={!!obj.fragile} onChange={(e) => onChange({ object: { ...obj, fragile: e.target.checked || undefined } })} />
                Smashing it ruins the contents inside
              </label>
            </>
          )}
        </details>
      )}
      {(node.type === 'trace' || node.type === 'wipe') && (
        <label className="field">
          {node.type === 'trace' ? 'Arrives in (rounds)' : 'Eats through in (rounds)'} <span className="hint">(blank = the lock setting; each patrol or vial keeps its own clock)</span>
          <input type="number" min={1} value={node.rounds ?? ''} onChange={(e) => onChange({ rounds: e.target.value === '' ? undefined : Math.max(1, Number(e.target.value)) })} />
        </label>
      )}
      {node.type === 'wipe' && contents.length > 0 && (
        <div className="field">
          Ruins <span className="hint">(none ticked = every Contents part)</span>
          <div className="guards">
            {contents.map((c) => (
              <label key={c.id} className="check">
                <input
                  type="checkbox"
                  checked={(node.ruins ?? []).includes(c.id)}
                  onChange={(e) => {
                    const cur = node.ruins ?? [];
                    const next = e.target.checked ? [...cur, c.id] : cur.filter((x) => x !== c.id);
                    onChange({ ruins: next.length ? next : undefined });
                  }}
                />
                {c.name}
              </label>
            ))}
          </div>
        </div>
      )}
      {lockPart && onEncounterChange && (
        <div className="field">
          Keys that fit <span className="hint">(add keys under Lock settings)</span>
          {keys.length ? (
            <div className="guards">
              {keys.map((k) => (
                <label key={k.id} className="check">
                  <input
                    type="checkbox"
                    checked={k.fits.includes(node.id)}
                    onChange={(e) => setKeys(keys.map((x) => (x === k ? { ...x, fits: e.target.checked ? [...x.fits, node.id] : x.fits.filter((f) => f !== node.id) } : x)))}
                  />
                  {k.name}
                </label>
              ))}
            </div>
          ) : (
            <p className="hint">No keys yet.</p>
          )}
        </div>
      )}
    </>
  );
}

/** Lock settings: the keys in this encounter, where each is found, and whether the party starts with it. */
export function KeysEditor({ encounter, onChange }: { encounter: Encounter; onChange(p: Partial<Encounter>): void }) {
  const keys = encounter.keys ?? [];
  const set = (next: KeyDef[]) => onChange({ keys: next.length ? next : undefined });
  const parts = encounter.nodes.filter((n) => n.type !== 'entry' && !isCountermeasure(n.type) && n.type !== 'threat');
  const name = (id: string) => encounter.nodes.find((n) => n.id === id)?.name ?? '?';
  return (
    <details className="panel" open={keys.length > 0}>
      <summary>Keys ({keys.length})</summary>
      <p className="hint">
        A key opens every part it fits without a check or a sound, setting the pins in front of it as it turns. A master key fits several parts. Put a key in a part (a
        strongbox, a desk) and the party picks it up when that part opens. Players never see which parts a key fits until they try it.
      </p>
      {keys.map((k, i) => (
        <div key={k.id} className="goal-box">
          <div className="inline-form">
            <input aria-label="Key name" value={k.name} maxLength={80} onChange={(e) => set(keys.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
            <button type="button" className="btn" aria-label="Remove key" onClick={() => set(keys.filter((_, j) => j !== i))}>
              ×
            </button>
          </div>
          <label className="check">
            <input type="checkbox" checked={!!k.held} onChange={(e) => set(keys.map((x, j) => (j === i ? { ...x, held: e.target.checked || undefined } : x)))} />
            The party starts with it
          </label>
          <label className="field">
            Found in
            <select value={k.foundIn ?? ''} onChange={(e) => set(keys.map((x, j) => (j === i ? { ...x, foundIn: e.target.value || null } : x)))}>
              <option value="">Nowhere in this lock</option>
              {parts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <p className="readout">Fits: {k.fits.map(name).join(', ') || 'nothing yet (tick "Keys that fit" on a part)'}</p>
          <label className="field">
            GM note
            <input value={k.note ?? ''} placeholder="The steward wears it on a chain" maxLength={500} onChange={(e) => set(keys.map((x, j) => (j === i ? { ...x, note: e.target.value || undefined } : x)))} />
          </label>
        </div>
      ))}
      <button type="button" className="btn" onClick={() => set([...keys, { id: `key-${Date.now().toString(36)}`, name: `Key ${keys.length + 1}`, fits: [] }])}>
        Add a key
      </button>
    </details>
  );
}
