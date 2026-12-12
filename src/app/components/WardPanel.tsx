import { useState } from 'react';
import { arcanaOf } from '../../engine';
import type { ArcanaRules, CheckInput, Ruleset, SituationModifier, WardPurpose, WardView } from '../../engine';
import { CheckForm } from './HackPanel';

/**
 * Wards on a part during play: what players know of it, and the arcane ways
 * past it (find, identify, unravel, a command word, dispel). Shared in shape
 * with Genesis Terminal, where the same panel speaks of esper powers.
 */
export interface WardActions {
  check(purpose: WardPurpose): (c: CheckInput) => void;
  word(text: string): void;
  dispel(slot: number, check?: CheckInput): void;
  gm(patch: { sensed?: boolean; found?: boolean; identified?: boolean; ended?: boolean; suppressRounds?: number }): void;
}

/** One line on what is known of the ward, for players and the GM. */
export function wardSummary(w: WardView, A: ArcanaRules): string {
  const kind = w.kind ? A.kindNames[w.kind] : 'aura';
  const what = w.name ? `${w.name} (${A.level} ${w.level ?? 1} ${kind})` : w.kind ? `A ${kind}` : `An aura of ${A.magic}`;
  const school = w.school && !w.name?.toLowerCase().includes(w.school) ? `, ${w.school}` : '';
  const state = w.fired ? 'spent' : w.ended ? 'gone' : w.suppressed ? `quiet for ${w.suppressedFor} more round${w.suppressedFor === 1 ? '' : 's'}` : 'active';
  return `${what}${school}: ${state}.`;
}

export function WardPanel({
  ward,
  ruleset,
  canAct,
  gm,
  nodeName,
  unravelModifiers,
  unravelPreset,
  act,
}: {
  /** What this viewer knows of the ward here, if anything. */
  ward?: WardView;
  ruleset: Ruleset;
  canAct: boolean;
  gm: boolean;
  nodeName: string;
  /** Extra situation boxes for unravelling by hand (Genesis Terminal: "Without Black Hat"). */
  unravelModifiers?: SituationModifier[];
  unravelPreset?: string[];
  act: WardActions;
}) {
  const A = arcanaOf(ruleset);
  const [slot, setSlot] = useState(3);
  const known = !!ward && (gm ? true : ward.sensed || ward.found || ward.identified || ward.fired);
  const live = !!ward && !ward.ended;
  const needsCheck = !!ward?.level && ward.level > slot;
  return (
    <div className="ward">
      {ward && known && (
        <p className={`ward__line ${ward.active ? 'ward__line--live' : ''}`}>
          <span className="chip chip--arcane">WARD</span> {wardSummary(ward, A)}
          {ward.hasWord && !ward.ended ? ' It answers to a command word.' : ''}
          {ward.note && ward.identified ? ` ${ward.note}` : ''}
        </p>
      )}
      {gm && ward?.gm && (
        <div className="ward__gm">
          <p className="hint">
            GM: {ward.gm.name}, {A.level} {ward.gm.level}, DC {ward.gm.dc}
            {ward.gm.kind === 'seal' ? (ward.gm.barrier ? ', barrier' : ward.gm.replaceDc ? `, DC becomes ${ward.gm.dc}` : `, DC +${ward.gm.bonus ?? 0}`) : ''}
            {ward.gm.kind === 'glyph' ? `, ${ward.gm.effect === 'alarm' ? 'raises the alarm' : ward.gm.damage ? `${ward.gm.damage} ${ward.gm.damageType ?? ''}` : 'no damage'}` : ''}
            {ward.gm.password ? `, word "${ward.gm.password}"` : ''}. Players {ward.identified ? 'have identified it' : ward.found ? 'have found it' : ward.sensed ? 'sense its aura' : 'know nothing of it'}.
          </p>
          <div className="btn-row">
            {!ward.found && <button className="btn btn--small" onClick={() => act.gm({ found: true, sensed: true })}>Show players</button>}
            {!ward.identified && <button className="btn btn--small" onClick={() => act.gm({ identified: true, found: true })}>Identify for them</button>}
            {live && <button className="btn btn--small" onClick={() => act.gm({ suppressRounds: 10 })}>Quiet 10 rounds</button>}
            {ward.suppressed && <button className="btn btn--small" onClick={() => act.gm({ suppressRounds: 0 })}>Wake it</button>}
            {live ? (
              <button className="btn btn--small" onClick={() => act.gm({ ended: true })}>End it</button>
            ) : (
              <button className="btn btn--small" onClick={() => act.gm({ ended: false })}>Restore it</button>
            )}
          </div>
        </div>
      )}
      {canAct && (
        <div className="lockcraft lockcraft--arcane">
          <p className="lockcraft__title">Arcane</p>
          <details>
            <summary>Study for wards</summary>
            <p className="hint">Look for a glyph on {nodeName}, or an illusion hiding something just past it. The DC is the caster's, so you won't know if there was nothing to find.</p>
            <CheckForm ruleset={ruleset} title={`Study ${nodeName}`} check={A.findCheck} onSubmit={act.check('find')} />
          </details>
          {known && live && (
            <>
              <details>
                <summary>Identify the ward</summary>
                <CheckForm ruleset={ruleset} title="Identify it" check={A.identifyCheck} onSubmit={act.check('identify')} />
              </details>
              {ward.active && (
                <details>
                  <summary>Unravel it by hand</summary>
                  <p className="hint">Against the caster's DC. A seal falls quiet for a while; a glyph or illusion is gone. Botch a glyph by 5 and it goes off.</p>
                  <CheckForm ruleset={ruleset} title="Unravel it" check={A.unravelCheck} onSubmit={act.check('unravel')} modifiers={unravelModifiers} preset={unravelPreset} />
                </details>
              )}
              {ward.active && ward.altCheck && (
                <details>
                  <summary>Work it as a machine</summary>
                  <p className="hint">Part machine, part {A.magic}: the same unravel, made with {ward.altCheck} instead.</p>
                  <CheckForm ruleset={ruleset} title="Jam the mechanism" check={ward.altCheck} onSubmit={act.check('unravel')} />
                </details>
              )}
            </>
          )}
          <details>
            <summary>Use a key, password or command word</summary>
            <form
              className="inline-form"
              onSubmit={(e) => {
                e.preventDefault();
                const text = new FormData(e.currentTarget).get('word') as string;
                if (text.trim()) act.word(text);
                e.currentTarget.reset();
              }}
            >
              <input name="word" placeholder="Key, password or word" aria-label="Command word" autoComplete="off" />
              <button className="btn">Speak</button>
            </form>
          </details>
          <details>
            <summary>{A.dispel}</summary>
            <label className="field field--inline">
              Cast at {A.level}
              <select value={slot} onChange={(e) => setSlot(Number(e.target.value))}>
                {[3, 4, 5, 6, 7, 8, 9].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <div className="btn-row">
              <button className="btn" title={`Ends a ward of ${A.level} ${slot} or lower on ${nodeName}`} onClick={() => act.dispel(slot)}>
                Cast {A.dispel}
              </button>
            </div>
            <details open={needsCheck}>
              <summary className="hint">Stronger ward? Add a {A.dispelAbility} check (DC 10 + its {A.level})</summary>
              <CheckForm ruleset={ruleset} title={`${A.dispel} with a check`} check={`${A.dispelAbility} check`} onSubmit={(c) => act.dispel(slot, c)} />
            </details>
          </details>
        </div>
      )}
    </div>
  );
}
