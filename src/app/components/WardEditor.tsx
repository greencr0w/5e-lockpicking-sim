import { arcanaOf, readWard, wardFromPreset, WARD_KINDS } from '../../engine';
import type { Ruleset, Ward, WardEffect, WardKind } from '../../engine';

/** Editor for a ward on a part: pick a ready-made spell (or power), then adjust. */
export function WardEditor({ ward, ruleset, onChange }: { ward: Ward | undefined; ruleset: Ruleset; onChange(w: Ward | undefined): void }) {
  const A = arcanaOf(ruleset);
  if (!ward) {
    return (
      <label className="check" title={`A seal, glyph or illusion laid by ${A.magic}`}>
        <input type="checkbox" checked={false} onChange={() => onChange(wardFromPreset(A.presets[0]!, 13))} /> Add a ward ({A.presets.map((p) => p.name).slice(0, 3).join(', ')}, ...)
      </label>
    );
  }
  const set = (patch: Partial<Ward>) => onChange(readWard({ ...ward, ...patch }) ?? ward);
  const preset = A.presets.find((p) => p.power === ward.power);
  return (
    <fieldset className="puzzle-edit ward-edit">
      <legend>
        <label className="check">
          <input type="checkbox" checked onChange={() => onChange(undefined)} /> Ward
        </label>
      </legend>
      <label className="field">
        {A.magic === 'magic' ? 'Spell' : 'Power'}
        <select
          value={preset ? ward.power : 'custom'}
          onChange={(e) => {
            const p = A.presets.find((x) => x.power === e.target.value);
            if (p) onChange({ ...wardFromPreset(p, ward.dc), ...(ward.password ? { password: ward.password } : {}) });
            else set({ power: 'custom' });
          }}
        >
          {WARD_KINDS.map((k) => (
            <optgroup key={k.id} label={k.label}>
              {A.presets
                .filter((p) => p.kind === k.id)
                .map((p) => (
                  <option key={p.power} value={p.power}>
                    {p.name} ({A.level} {p.level})
                  </option>
                ))}
            </optgroup>
          ))}
          <option value="custom">Custom...</option>
        </select>
        <span className="hint">{preset?.help ?? WARD_KINDS.find((k) => k.id === ward.kind)?.help}</span>
      </label>
      {!preset && (
        <>
          <label className="field">
            Kind
            <select value={ward.kind} onChange={(e) => set({ kind: e.target.value as WardKind })}>
              {WARD_KINDS.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Name <span className="hint">(players learn it when they identify the ward)</span>
            <input value={ward.name} onChange={(e) => set({ name: e.target.value })} />
          </label>
        </>
      )}
      <div className="row">
        <label className="field field--inline">
          {A.level[0]!.toUpperCase() + A.level.slice(1)}
          <input className="num" type="number" min={0} max={9} value={ward.level} onChange={(e) => set({ level: Number(e.target.value) })} />
        </label>
        <label className="field field--inline" title={`The caster's save DC. Finding a glyph, seeing through an illusion and unravelling by hand are against this.`}>
          Caster DC
          <input className="num" type="number" min={1} max={40} value={ward.dc} onChange={(e) => set({ dc: Number(e.target.value) })} />
        </label>
      </div>
      <p className="hint">
        Identify DC {A.identifyBase + ward.level}. {A.dispel} at {A.level} {ward.level} or higher ends it; lower needs a check against DC {10 + ward.level}.
      </p>
      {ward.kind === 'seal' && (
        <>
          <label className="field field--inline">
            DC bonus while it holds
            <input className="num" type="number" value={ward.bonus ?? 0} onChange={(e) => set({ bonus: Number(e.target.value) })} />
          </label>
          <label className="check">
            <input type="checkbox" checked={!!ward.replaceDc} onChange={(e) => set({ replaceDc: e.target.checked })} /> The part's DC becomes the caster's DC
          </label>
          <label className="check">
            <input type="checkbox" checked={!!ward.barrier} onChange={(e) => set({ barrier: e.target.checked })} /> Barrier: no check opens it until the seal is quieted or ended
          </label>
        </>
      )}
      {ward.kind === 'glyph' && (
        <>
          <label className="field">
            When it goes off
            <select value={ward.effect ?? 'damage'} onChange={(e) => set({ effect: e.target.value as WardEffect })}>
              <option value="damage">Damage</option>
              <option value="alarm">Raise the alarm</option>
              <option value="none">Something else (write it in the note)</option>
            </select>
          </label>
          {(ward.effect ?? 'damage') === 'damage' && (
            <div className="row">
              <label className="field field--inline">
                Dice
                <input size={6} value={ward.damage ?? ''} placeholder="5d8" onChange={(e) => set({ damage: e.target.value })} />
              </label>
              <label className="field field--inline">
                Type
                <input size={9} value={ward.damageType ?? ''} placeholder="thunder" onChange={(e) => set({ damageType: e.target.value })} />
              </label>
              <label className="field field--inline">
                Save
                <input size={10} value={ward.save ?? ''} placeholder="Dexterity" onChange={(e) => set({ save: e.target.value })} />
              </label>
            </div>
          )}
        </>
      )}
      <label className="field">
        {A.magic === 'magic' ? 'School' : 'Domain'} <span className="hint">({A.detect} shows it)</span>
        <input value={ward.school ?? ''} onChange={(e) => set({ school: e.target.value })} />
      </label>
      <label className="field">
        Command word <span className="hint">(GM only; speaking it quiets the ward for {A.suppress.word} rounds)</span>
        <input value={ward.password ?? ''} autoComplete="off" onChange={(e) => set({ password: e.target.value })} />
      </label>
      <label className="field">
        Machine check <span className="hint">(optional techno-arcana: another check that unravels it, such as Intelligence with tinker's tools)</span>
        <input value={ward.altCheck ?? ''} onChange={(e) => set({ altCheck: e.target.value })} />
      </label>
      <label className="field">
        Note <span className="hint">(players read it once they identify the ward)</span>
        <input value={ward.note ?? ''} onChange={(e) => set({ note: e.target.value })} />
      </label>
    </fieldset>
  );
}
