import { createContext, useContext, useEffect, useState } from 'react';
import { rollDice } from '../../engine';
import type { Boost, CheckInput, Ruleset, RollMode, SituationModifier } from '../../engine';
import { TimingBar } from './TimingBar';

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
  preset,
  submitLabel,
  children,
  suggestedBonus,
  boost,
  timing,
  edge,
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
  /** Modifier ids that always apply here (a rusted or oiled lock), ticked to start with. */
  preset?: string[];
  submitLabel?: string;
  children?: React.ReactNode;
  /** The picker's bonus from their sheet (Dex + proficiency). Fills the bonus box; it can still be changed. */
  suggestedBonus?: { value: number; note: string } | null;
  /** Edges waiting for this check (puzzles, tells, intel, complications). The server adds them to secret rolls. */
  boost?: Boost | null;
  /** Show the timing bar: stopping it in the sweet spot gives advantage. Harder DCs make the spot smaller. */
  timing?: { dc?: number } | null;
  /** Advantage won on this screen by a minigame (the click rhythm): always added here. */
  edge?: string | null;
}) {
  const [manual, setManual] = useState<RollMode>('normal');
  const [how, setHow] = useState<'roll' | 'total'>('roll');
  // Remember each picker's bonus per kind of check, so players type it once.
  const bonusKey = `lps.bonus.${actor ?? 'me'}.${check}`;
  const [bonus, setBonusRaw] = useState(() => {
    try {
      return localStorage.getItem(bonusKey) ?? '0';
    } catch {
      return '0';
    }
  });
  const setBonus = (v: string) => {
    setBonusRaw(v);
    try {
      localStorage.setItem(bonusKey, v);
    } catch {
      /* private mode: just don't remember */
    }
  };
  const suggested = suggestedBonus?.value;
  useEffect(() => {
    if (suggested !== undefined) setBonusRaw(String(suggested));
  }, [suggested]);
  const [typed, setTyped] = useState('');
  const [ticked, setTicked] = useState<string[]>(() => [
    ...(feedback && modifiers?.some((m) => m.id === 'feedback') ? ['feedback'] : []),
    ...(preset ?? []).filter((id) => modifiers?.some((m) => m.id === id)),
  ]);
  const [last, setLast] = useState<string | null>(null);
  const secret = useContext(SecretRolls);

  const [timed, setTimed] = useState<'hit' | 'miss' | null>(null);
  const activeMods = (modifiers ?? []).filter((m) => ticked.includes(m.id));
  // Secret rolls: the server adds the edges it knows about; the timing bar and the click rhythm are the player's own.
  const edgeModes: RollMode[] = [
    ...(boost && !secret ? ([boost.advantage ? 'advantage' : 'normal', boost.disadvantage ? 'disadvantage' : 'normal'] as RollMode[]) : []),
    ...(timed === 'hit' || edge ? ['advantage' as RollMode] : []),
  ];
  const edgeBonus = boost && !secret ? (boost.bonus ?? 0) : 0;
  const mode = combineModes([manual, ...activeMods.map((m) => m.mode ?? 'normal'), ...edgeModes]);
  const dcShift = activeMods.reduce((a, m) => a + m.dc, 0);

  const submit = () => {
    const mods = activeMods.map((m) => m.id);
    setTimed(null);
    if (secret) {
      const b = Number.parseInt(bonus, 10) || 0;
      setLast('Sent. The result is in the log.');
      onSubmit({ total: 0, bonus: b, mode, actor, modifiers: mods, request: true });
      return;
    }
    if (how === 'roll') {
      const b = (Number.parseInt(bonus, 10) || 0) + edgeBonus;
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
      {boost && (
        <p className="edge-note">
          Edge: {[boost.advantage && !boost.disadvantage ? 'advantage' : '', boost.disadvantage && !boost.advantage ? 'disadvantage' : '', boost.bonus ? (boost.bonus > 0 ? `+${boost.bonus}` : String(boost.bonus)) : ''].filter(Boolean).join(' and ') || 'cancels out'}{' '}
          <span className="hint">
            ({boost.from}){secret ? ' The GM\'s dice add it.' : how === 'total' && boost.bonus ? ' Add the bonus to your total.' : ''}
          </span>
        </p>
      )}
      {edge && <p className="edge-note">Edge: advantage <span className="hint">({edge})</span></p>}
      {timing && <TimingBar dc={timing.dc} result={timed} onResult={setTimed} label="Feel for the set" help="Stop the pick inside the sweet spot for advantage on this pick. One try." />}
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
      <fieldset className="seg seg--small" aria-label="Roll mode">
        {(['disadvantage', 'normal', 'advantage'] as const).map((m) => (
          <label key={m} className={manual === m ? 'on' : ''}>
            <input type="radio" checked={manual === m} onChange={() => setManual(m)} />
            {m === 'normal' ? 'Normal' : m === 'advantage' ? 'Adv.' : 'Disadv.'}
          </label>
        ))}
      </fieldset>
      {!secret && <fieldset className="seg seg--small" aria-label="How to roll">
        <label className={how === 'roll' ? 'on' : ''}>
          <input type="radio" checked={how === 'roll'} onChange={() => setHow('roll')} />
          App rolls
        </label>
        <label className={how === 'total' ? 'on' : ''}>
          <input type="radio" checked={how === 'total'} onChange={() => setHow('total')} />
          I rolled at the table
        </label>
      </fieldset>}
      {secret ? (
        <label className="field">
          Bonus (the GM's table rolls in secret)
          <input type="number" inputMode="numeric" value={bonus} onChange={(e) => setBonus(e.target.value)} />
        </label>
      ) : null}
      <div className="roll-row">
        {!secret && how === 'roll' && (
          <label className="field field--inline">
            Bonus
            <input className="num" type="number" inputMode="numeric" value={bonus} onChange={(e) => setBonus(e.target.value)} />
          </label>
        )}
        {!secret && how === 'total' && (
          <label className="field field--inline">
            Total
            <input className="num" type="number" inputMode="numeric" value={typed} onChange={(e) => setTyped(e.target.value)} required title={`With ${mode === 'normal' ? 'no advantage' : mode} applied`} />
          </label>
        )}
        <button type="submit" className="btn btn--primary">
          {secret ? 'Attempt' : submitLabel ?? (how === 'roll' ? (mode === 'normal' ? 'Roll 1d20' : `Roll 2d20 (${mode})`) : 'Submit')}
        </button>
      </div>
      {suggestedBonus && (secret || how === 'roll') && (
        <p className="hint">
          Bonus from the sheet: {suggestedBonus.note}
          {String(suggestedBonus.value) !== bonus && (
            <>
              {' '}
              <button type="button" className="link" onClick={() => setBonusRaw(String(suggestedBonus.value))}>
                use {suggestedBonus.value >= 0 ? '+' : ''}
                {suggestedBonus.value}
              </button>
            </>
          )}
        </p>
      )}
      {last && <p className="hint">{last}</p>}
    </form>
  );
}

/** Stage 1 name, kept for callers. */
export function HackPanel(props: { ruleset: Ruleset; nodeName: string; dc?: number; onSubmit(check: CheckInput): void; actor?: string }) {
  return <CheckForm ruleset={props.ruleset} title={`Hack ${props.nodeName}`} check={props.ruleset.defaultCheck} dc={props.dc} onSubmit={props.onSubmit} actor={props.actor} />;
}
