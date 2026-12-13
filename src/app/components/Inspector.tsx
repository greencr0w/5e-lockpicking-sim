import { ExtrasSettings } from './ExtrasSettings';
import { getSetting, isCountermeasure, NODE_CATEGORY } from '../../engine';
import type { Encounter, NetNode, NodePatch, Ruleset, TrapTrigger } from '../../engine';
import { KeysEditor, PartExtras, isLockRuleset } from './PartExtras';
import { EffectsField, RequiresCountField, RoutesIn } from './LockRoutes';
import type { RouteOp } from './LockRoutes';
import { Icon, iconFor } from '../icons';
import { PuzzleEditor } from './PuzzleEditor';
import { WardEditor } from './WardEditor';
import { ShareTemplate } from './SharedTemplates';
import { GoalSettings, NodeGoal } from './ObjectiveEditor';
import { CATEGORY_LABEL, TYPE_LABEL } from '../labels';

const TYPE_HELP: Record<string, string> = {
  entry: 'The keyhole the picker starts at. Always open.',
  directory: 'A pin or tumbler. Setting it (thieves\' tools at the tier DC) reveals the parts behind it.',
  firewall: 'A ward or spool pin. Its DC is the lock DC plus the ward bonus.',
  root: 'The bolt. Drawing it opens the lock: every pin and ward counts as open, but traps still need disarming. Use "Needs open first" to make it wait for every pin.',
  data: 'What the lock protects: coins, letters, a hidden drawer. Players read it once open.',
  control: 'Something the lock works: a door, portcullis, shutters. Write what happens when it is used.',
  security: 'Arcane Lock: every other DC is +10 while it is active. Suppressing it (Dispel Magic, Knock, or a check) removes the bonus. Detect Magic always finds it.',
  skill: 'Another way past: Athletics to force, Arcana for a glyph, Investigation for a hidden latch. Uses the tier DC.',
  threat: 'A guardian such as a mimic or animated lock. By default the GM runs the fight at the table.',
  alarm: 'Silent alarm (only the GM sees it, like the Alarm spell), a bell, or guards on their way.',
  feedback: 'Poison needle: 1 piercing + 2d10 poison, DC 15 Constitution save or poisoned for 1 hour.',
  shockgrid: 'Blades, darts or a glyph. Dexterity save for damage from the SRD trap table (save DC and dice by tier and character level).',
  lockout: 'Jams the lock. Nothing more can be picked until it is cleared with Strength or thieves\' tools.',
  wipe: 'Acid vial: after a warning, ruins every Contents part (or only the ones you tick). The picker gets one grab to save something. Several vials each keep their own clock.',
  'fake-shell': 'False set: a narrow success (beat by less than 5) on a guarded part only feels set. Players see the text below. Noticing it: Investigation at DC +3.',
  trace: 'A patrol walking its rounds, separate from the lock. Counts down from the start, then arrives. It cannot be picked: the lockpicker can distract it before starting, and the others once more than 2 parts are open (+2 rounds each time, DC +1 as they grow suspicious).',
  reveal: 'Once open, shows every concealed part.',
  diagnose: 'Once open, players see every DC.',
  search: 'Not used: Detect Magic is an action players take.',
};

const TRIGGER_LABEL: Record<TrapTrigger, string> = {
  fail: 'A failed check on a guarded node',
  fail5: 'Failing a guarded node by 5 or more',
  threshold: 'Failure threshold reached (anywhere)',
  manual: 'Only when the GM fires it',
  start: 'As soon as the party reaches the lock',
  open: 'When a guarded part opens, however it opens',
};

const VARIANTS: Partial<Record<NetNode['type'], { label: string; options: [string, string][] }>> = {
  control: {
    label: 'Controls',
    options: [
      ['generic', 'Mechanism'],
      ['door', 'Door or grille'],
      ['camera', 'Shutters or window'],
      ['turret', 'Ballista or arrow slit'],
      ['robot', 'Construct'],
      ['ship', 'Drawbridge or gate'],
    ],
  },
  alarm: {
    label: 'Alarm kind',
    options: [
      ['silent', 'Silent alarm (only the GM sees it)'],
      ['siren', 'Bell or gong'],
      ['drone', 'Guards on their way'],
    ],
  },
  trace: {
    label: 'When the patrol arrives',
    options: [
      ['located', 'They find the picker at the lock'],
      ['lockout', 'The picker must slip away and come back later'],
      ['custom', 'Custom text (below)'],
    ],
  },
};

function contentLabel(node: NetNode): string {
  switch (node.type) {
    case 'data':
      return 'What is inside (shown when open)';
    case 'control':
      return 'Effect when operated';
    case 'fake-shell':
      return 'What the picker sees in the false set';
    case 'trace':
      return 'Custom arrival text';
    default:
      return 'Description (shown when open)';
  }
}

export function NodeInspector({
  node,
  encounter,
  ruleset,
  onChange,
  onDelete,
  onEncounterChange,
  onRoute,
}: {
  node: NetNode;
  encounter: Encounter;
  ruleset: Ruleset;
  onChange(patch: NodePatch): void;
  onDelete(): void;
  /** Lock-wide changes from this part's panel (its victory goal). */
  onEncounterChange?(patch: Partial<Encounter>): void;
  /** Ways in: add another parent, drop one, make one the main parent, or mark one secret or a latch. */
  onRoute?(op: RouteOp, parentId: string): void;
}) {
  const isEntry = node.type === 'entry';
  const cm = isCountermeasure(node.type);
  const dc = ruleset.nodeDc(node, { encounter });
  const variants = VARIANTS[node.type];
  const others = encounter.nodes.filter((n) => n.id !== node.id && !isCountermeasure(n.type));
  const skillIcon = (id: string) => ruleset.skills.find((s) => s.id === id)?.icon ?? ruleset.tools.find((t) => t.id === id)?.icon;
  const threat = node.type === 'threat' ? ruleset.threatStats(node.tier) : null;

  return (
    <div className="inspector">
      <h2>
        <Icon name={iconFor(node, skillIcon)} /> {TYPE_LABEL[node.type] ?? node.type}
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
              {(['network', 'module', 'countermeasure', 'special'] as const).map((cat) => (
                <optgroup key={cat} label={CATEGORY_LABEL[cat] ?? cat}>
                  {ruleset.nodeTypes
                    .filter((t) => t !== 'entry' && NODE_CATEGORY[t] === cat)
                    .map((t) => (
                      <option key={t} value={t}>
                        {TYPE_LABEL[t] ?? t}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </label>
          {variants && (
            <label className="field">
              {variants.label}
              <select value={node.variant ?? variants.options[0]![0]} onChange={(e) => onChange({ variant: e.target.value })}>
                {variants.options.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
          )}
          {node.type === 'skill' && (
            <label className="field">
              Skill or tool
              <select value={node.skill ?? ''} onChange={(e) => onChange({ skill: e.target.value || null })}>
                <option value="">{ruleset.defaultCheck}</option>
                <optgroup label="Skills">
                  {ruleset.skills.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.ability})
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Tools">
                  {ruleset.tools.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </optgroup>
              </select>
            </label>
          )}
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
            Custom DC <span className="hint">(blank = from tier)</span>
            <input
              type="number"
              value={node.customDc ?? ''}
              placeholder={String(dc)}
              onChange={(e) => onChange({ customDc: e.target.value === '' ? null : Number(e.target.value) })}
            />
          </label>
          <p className="readout">
            DC <strong>{dc}</strong>
            {encounter.nodes.some((n) => n.type === 'security') && node.type !== 'security' ? ' (includes the Arcane Lock bonus while it is active)' : ''}
          </p>
          {threat && <p className="hint">Use the creature's own stat block. The app only tracks its HP.</p>}
          {cm && (
            <>
              <label className="check">
                <input type="checkbox" checked={node.armed} onChange={(e) => onChange({ armed: e.target.checked })} />
                Armed
              </label>
              {node.type !== 'fake-shell' && (
                <label className="field">
                  Fires on
                  <select value={node.trigger ?? ''} onChange={(e) => onChange({ trigger: (e.target.value || null) as TrapTrigger | null })}>
                    <option value="">Default: {TRIGGER_LABEL[ruleset.defaultTrigger[node.type] ?? 'fail']}</option>
                    {(Object.keys(TRIGGER_LABEL) as TrapTrigger[]).map((t) => (
                      <option key={t} value={t}>
                        {TRIGGER_LABEL[t]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="field">
                Guards <span className="hint">(none ticked = its parent and the parts beside it)</span>
                <div className="guards">
                  {others.map((o) => (
                    <label key={o.id} className="check">
                      <input
                        type="checkbox"
                        checked={node.guards.includes(o.id)}
                        onChange={(e) => onChange({ guards: e.target.checked ? [...node.guards, o.id] : node.guards.filter((g) => g !== o.id) })}
                      />
                      {o.name}
                    </label>
                  ))}
                </div>
              </div>
            </>
          )}
          {onRoute && <RoutesIn node={node} encounter={encounter} onRoute={onRoute} />}
          {!cm && node.type !== 'threat' && (
            <div className="field">
              Needs open first <span className="hint">(ticked parts must all be open before this one can be tried; use it for a bolt that needs every pin set)</span>
              <div className="guards">
                {others.map((o) => (
                  <label key={o.id} className="check">
                    <input
                      type="checkbox"
                      checked={(node.requires ?? []).includes(o.id)}
                      onChange={(e) => {
                        const cur = node.requires ?? [];
                        onChange({ requires: e.target.checked ? [...cur, o.id] : cur.filter((g) => g !== o.id) });
                      }}
                    />
                    {o.name}
                  </label>
                ))}
              </div>
              <RequiresCountField node={node} onChange={onChange} />
            </div>
          )}
          {!cm && node.type !== 'threat' && (
            <label className="check">
              <input type="checkbox" checked={!!node.partner} onChange={(e) => onChange({ partner: e.target.checked || undefined })} />
              Takes two pairs of hands (someone must hold it while another works it: a helper's edge or Help)
            </label>
          )}
          {node.type === 'lockout' && (
            <label className="check">
              <input type="checkbox" checked={node.lockoutScope === 'section'} onChange={(e) => onChange({ lockoutScope: e.target.checked ? 'section' : undefined })} />
              Only jams its own section (the parts beside and below it), not the whole lock
            </label>
          )}
          {node.type === 'control' && <EffectsField node={node} encounter={encounter} onChange={onChange} />}
          {node.type !== 'security' && (
            <label className="check">
              <input type="checkbox" checked={node.magical === true} onChange={(e) => onChange({ magical: e.target.checked })} />
              Magical (Detect Magic finds it)
            </label>
          )}
          {node.type !== 'threat' && node.type !== 'entry' && <WardEditor ward={node.ward} ruleset={ruleset} onChange={(ward) => onChange({ ward })} />}
          {!isCountermeasure(node.type) && node.type !== 'threat' && node.type !== 'entry' && (
            <PuzzleEditor puzzle={node.puzzle} arcane={node.type === 'security' || node.magical === true} onChange={(puzzle) => onChange({ puzzle })} />
          )}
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
            Concealed (found by searching the part it sits in, Inspect, Detect Magic or the GM)
          </label>
          <label className="check">
            <input type="checkbox" checked={node.membersOnly} onChange={(e) => onChange({ membersOnly: e.target.checked })} />
            Behind the Arcane Lock (found once it is suppressed)
          </label>
          {node.type !== 'threat' && (
            <label className="field">
              Key or command word <span className="hint">(optional; opens it without a check)</span>
              <input value={node.password ?? ''} autoComplete="off" onChange={(e) => onChange({ password: e.target.value || null })} />
            </label>
          )}
        </>
      )}
      <label className="field">
        {contentLabel(node)}
        <textarea rows={node.type === 'data' || node.type === 'fake-shell' ? 8 : 3} value={node.content} onChange={(e) => onChange({ content: e.target.value })} />
      </label>
      <PartExtras node={node} encounter={encounter} ruleset={ruleset} onChange={onChange} onEncounterChange={onEncounterChange} />
      {!isEntry && onEncounterChange && <NodeGoal encounter={encounter} nodeId={node.id} nodeName={node.name} onEncounterChange={onEncounterChange} />}
      {!isEntry && (
        <button className="btn btn--danger" onClick={onDelete}>
          Delete part (what hangs off it moves to the lock face)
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
      <h2>Lock settings</h2>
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
        if (s.type === 'boolean')
          return (
            <label key={s.key} className="check" title={s.help}>
              <input type="checkbox" checked={Boolean(v)} onChange={(e) => set(e.target.checked)} />
              {s.label}
            </label>
          );
        return (
          <label key={s.key} className="field" title={s.help}>
            {s.label}
            {s.options ? (
              <select value={String(v)} onChange={(e) => set(e.target.value)}>
                {s.options.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type={s.type === 'number' ? 'number' : 'text'}
                value={String(v)}
                onChange={(e) => set(s.type === 'number' ? Number(e.target.value) || 0 : e.target.value)}
              />
            )}
            {s.help && <span className="hint">{s.help}</span>}
          </label>
        );
      })}
      <label className="field">
        Behind the lock <span className="hint">(players see this on the victory card: loot, a room, a body)</span>
        <textarea rows={3} value={encounter.loot ?? ''} onChange={(e) => onChange({ loot: e.target.value || undefined })} />
      </label>
      {isLockRuleset(ruleset) && <KeysEditor encounter={encounter} onChange={onChange} />}
      {isLockRuleset(ruleset) && (
        <label className="check">
          <input type="checkbox" checked={!!encounter.resecure} onChange={(e) => onChange({ resecure: e.target.checked || undefined })} />
          Re-secure on alarm: when the watch is roused (or a patrol arrives), someone locks the last part the party opened again
        </label>
      )}
      <GoalSettings encounter={encounter} onChange={onChange} />
      <ExtrasSettings encounter={encounter} onChange={onChange} />
      <ShareTemplate encounter={encounter} noun="lock" />
      <p className="hint">Select a part to edit it. Drag from a part's bottom dot to another part's top dot to hang it behind that part. Hold Shift while you drag to add a second way in instead.</p>
    </div>
  );
}
