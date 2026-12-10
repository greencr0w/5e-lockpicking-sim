import { createContext, useContext, useState } from 'react';
import { rollDice } from '../../engine';
import type { CheckInput, Ruleset, RollMode, SituationModifier } from '../../engine';

/** True when the GM uses secret rolls: players send their bonus and the server rolls. */
export const SecretRolls = createContext(false);

/** Advantage and disadvantage cancel out, as in 5e. */
export function combineModes(modes: RollMode[]): RollMode {
  const adv = modes.includes('advantage');
  const dis = modes.includes('disadvantage');
  return adv && !dis ? 'advantage' : dis && !adv ? 'disadvantage' : 'normal';
}

/**
 * Make a check: the app rolls 1d20 or 2d20 plus a bonus, or the player types
 * their own total. Optional situation modifiers change the DC or the roll mode.
 */
export function CheckForm({
  ruleset,
  title,
  check,
  dc,
  onSubmit,
  actor,
  modifiers,
  feedback,
  submitLabel,
  children,
}: {
  ruleset: Ruleset;
  title: string;
  /** Ability and skill text, such as "Intelligence (Computers)". */
  check: string;
  dc?: number;
  onSubmit(check: CheckInput): void;
  actor?: string;
  modifiers?: SituationModifier[];
  /** The acting hacker has Feedback (disadvantage on Computers checks). */
  feedback?: boolean;
  submitLabel?: string;
  children?: React.ReactNode;
}) {
  const [manual, setManual] = useState<RollMode>('normal');
  const [how, setHow] = useState<'roll' | 'total'>('roll');
  const [bonus, setBonus] = useState('0');
  const [typed, setTyped] = useState('');
  const [ticked, setTicked] = useState<string[]>(feedback && modifiers?.some((m) => m.id === 'feedback') ? ['feedback'] : []);
  const [last, setLast] = useState<string | null>(null);
  const secret = useContext(SecretRolls);

  const activeMods = (modifiers ?? []).filter((m) => ticked.includes(m.id));
  const mode = combineModes([manual, ...activeMods.map((m) => m.mode ?? 'normal')]);
  const dcShift = activeMods.reduce((a, m) => a + m.dc, 0);

  const submit = () => {
    const mods = activeMods.map((m) => m.id);
    if (secret) {
      const b = Number.parseInt(bonus, 10) || 0;
      setLast('Sent. The result is in the log.');
      onSubmit({ total: 0, bonus: b, mode, actor, modifiers: mods, request: true });
      return;
    }
    if (how === 'roll') {
      const b = Number.parseInt(bonus, 10) || 0;
      const dice = rollDice(ruleset.diceForMode(mode), 20);
      const total = ruleset.totalFromDice(dice, b, mode);
      setLast(`Rolled ${dice.join(' & ')}${mode !== 'normal' ? ` (${mode})` : ''} ${b >= 0 ? '+' : '-'} ${Math.abs(b)} = ${total}`);
      onSubmit({ total, dice, bonus: b, mode, actor, modifiers: mods });
    } else {
      const total = Number.parseInt(typed, 10);
      if (!Number.isFinite(total)) return;
      setLast(`Entered total ${total}`);
      onSubmit({ total, mode, actor, modifiers: mods });
      setTyped('');
    }
  };

  return (
    <form
      className="hack-panel"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <h3>
        {title}
        {dc !== undefined && <span className="dc"> DC {dc + dcShift}</span>}
      </h3>
      <p className="hint">{check} check</p>
      {children}
      {modifiers && modifiers.length > 0 && (
        <details>
          <summary className="hint">Situation ({activeMods.length} ticked)</summary>
          <div className="mods">
            {modifiers.map((m) => (
              <label key={m.id} className="check">
                <input
                  type="checkbox"
                  checked={ticked.includes(m.id)}
                  onChange={(e) => setTicked((t) => (e.target.checked ? [...t, m.id] : t.filter((x) => x !== m.id)))}
                />
                {m.label}{' '}
                <span className="hint">
                  ({[m.dc ? `DC ${m.dc > 0 ? '+' : ''}${m.dc}` : '', m.mode ?? ''].filter(Boolean).join(', ')})
                </span>
              </label>
            ))}
          </div>
        </details>
      )}
      <fieldset className="seg" aria-label="Roll mode">
        {(['disadvantage', 'normal', 'advantage'] as const).map((m) => (
          <label key={m} className={manual === m ? 'on' : ''}>
            <input type="radio" checked={manual === m} onChange={() => setManual(m)} />
            {m === 'normal' ? 'Normal' : m === 'advantage' ? 'Adv.' : 'Disadv.'}
          </label>
        ))}
      </fieldset>
      {!secret && <fieldset className="seg" aria-label="How to roll">
        <label className={how === 'roll' ? 'on' : ''}>
          <input type="radio" checked={how === 'roll'} onChange={() => setHow('roll')} />
          Roll for me
        </label>
        <label className={how === 'total' ? 'on' : ''}>
          <input type="radio" checked={how === 'total'} onChange={() => setHow('total')} />
          I rolled
        </label>
      </fieldset>}
      {secret ? (
        <label className="field">
          Bonus (the GM's table rolls in secret)
          <input type="number" inputMode="numeric" value={bonus} onChange={(e) => setBonus(e.target.value)} />
        </label>
      ) : how === 'roll' ? (
        <label className="field">
          Bonus
          <input type="number" inputMode="numeric" value={bonus} onChange={(e) => setBonus(e.target.value)} />
        </label>
      ) : (
        <label className="field">
          Total (with {mode === 'normal' ? 'no advantage' : mode} applied)
          <input type="number" inputMode="numeric" value={typed} onChange={(e) => setTyped(e.target.value)} required />
        </label>
      )}
      <button type="submit" className="btn btn--primary">
        {secret ? 'Attempt' : submitLabel ?? (how === 'roll' ? (mode === 'normal' ? 'Roll 1d20' : `Roll 2d20 (${mode})`) : 'Submit')}
      </button>
      {last && <p className="hint">{last}</p>}
    </form>
  );
}

/** Stage 1 name, kept for callers. */
export function HackPanel(props: { ruleset: Ruleset; nodeName: string; dc?: number; onSubmit(check: CheckInput): void; actor?: string }) {
  return <CheckForm ruleset={props.ruleset} title={`Hack ${props.nodeName}`} check={props.ruleset.defaultCheck} dc={props.dc} onSubmit={props.onSubmit} actor={props.actor} />;
}
