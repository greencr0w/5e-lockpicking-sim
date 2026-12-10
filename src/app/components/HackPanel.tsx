import { useState } from 'react';
import { rollDice } from '../../engine';
import type { CheckInput, Ruleset, RollMode } from '../../engine';

/** Make a check: the app rolls 1d20 or 2d20 plus a bonus, or the player types their total. */
export function HackPanel({
  ruleset,
  nodeName,
  dc,
  onSubmit,
  actor,
}: {
  ruleset: Ruleset;
  nodeName: string;
  dc?: number;
  onSubmit(check: CheckInput): void;
  actor?: string;
}) {
  const [mode, setMode] = useState<RollMode>('normal');
  const [how, setHow] = useState<'roll' | 'total'>('roll');
  const [bonus, setBonus] = useState('0');
  const [typed, setTyped] = useState('');
  const [last, setLast] = useState<string | null>(null);

  const submit = () => {
    if (how === 'roll') {
      const b = Number.parseInt(bonus, 10) || 0;
      const dice = rollDice(ruleset.diceForMode(mode), 20);
      const total = ruleset.totalFromDice(dice, b, mode);
      setLast(`Rolled ${dice.join(' & ')}${mode !== 'normal' ? ` (${mode})` : ''} ${b >= 0 ? '+' : '-'} ${Math.abs(b)} = ${total}`);
      onSubmit({ total, dice, bonus: b, mode, actor });
    } else {
      const total = Number.parseInt(typed, 10);
      if (!Number.isFinite(total)) return;
      setLast(`Entered total ${total}`);
      onSubmit({ total, mode, actor });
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
        Hack {nodeName}
        {dc !== undefined && <span className="dc"> DC {dc}</span>}
      </h3>
      <p className="hint">{ruleset.defaultCheck} check</p>
      <fieldset className="seg" aria-label="Roll mode">
        {(['disadvantage', 'normal', 'advantage'] as const).map((m) => (
          <label key={m} className={mode === m ? 'on' : ''}>
            <input type="radio" name="mode" checked={mode === m} onChange={() => setMode(m)} />
            {m === 'normal' ? 'Normal' : m === 'advantage' ? 'Advantage' : 'Disadvantage'}
          </label>
        ))}
      </fieldset>
      <fieldset className="seg" aria-label="How to roll">
        <label className={how === 'roll' ? 'on' : ''}>
          <input type="radio" name="how" checked={how === 'roll'} onChange={() => setHow('roll')} />
          Roll for me
        </label>
        <label className={how === 'total' ? 'on' : ''}>
          <input type="radio" name="how" checked={how === 'total'} onChange={() => setHow('total')} />
          I rolled
        </label>
      </fieldset>
      {how === 'roll' ? (
        <label className="field">
          Bonus (Int + proficiency)
          <input type="number" inputMode="numeric" value={bonus} onChange={(e) => setBonus(e.target.value)} />
        </label>
      ) : (
        <label className="field">
          Total (with {mode === 'normal' ? 'no advantage' : mode} applied)
          <input type="number" inputMode="numeric" value={typed} onChange={(e) => setTyped(e.target.value)} required autoFocus />
        </label>
      )}
      <button type="submit" className="btn btn--primary">
        {how === 'roll' ? (mode === 'normal' ? 'Roll 1d20' : 'Roll 2d20') : 'Submit'}
      </button>
      {last && <p className="hint">{last}</p>}
    </form>
  );
}
