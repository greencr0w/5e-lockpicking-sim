import type { Encounter } from '../../engine';
import { findRuleset } from '../../rulesets';
import { go } from '../hooks';
import { saveEncounter } from '../storage';
import { TEMPLATES, buildTemplate } from '../templates';

/**
 * The tutorial and the sample locks, under the library. The tutorial goes
 * straight to the run screen (and reopens the copy you already have); the
 * samples open in the editor as fresh copies you can change.
 */
export function Samples({ rulesetId, encounters }: { rulesetId: string; encounters: Encounter[] }) {
  const rs = findRuleset(rulesetId)!;
  return (
    <section className="templates">
      <h2>Sample locks</h2>
      <p className="hint">Each makes a new copy you can change, using the rules picked above ({rs.name}). New here? Start with the tutorial.</p>
      <ul className="list list--cards">
        {TEMPLATES.map((t) => (
          <li key={t.id}>
            <div className="templates__text">
              <strong>{t.name}</strong>
              {t.tutorial && <span className="chip chip--good">START HERE</span>}
              <div className="hint">{t.description}</div>
              <div className="templates__tags">
                {t.shows.map((s) => (
                  <span key={s} className="feature-tag">
                    {s}
                  </span>
                ))}
              </div>
            </div>
            <button
              className={`btn ${t.tutorial ? 'btn--primary' : ''}`}
              onClick={() => {
                const existing = t.tutorial ? encounters.find((e) => e.tutorial && e.ruleset.id === rulesetId) : undefined;
                if (existing) return go(`run/${existing.id}`);
                const enc = buildTemplate(rs, t);
                saveEncounter(enc);
                go(`${t.tutorial ? 'run' : 'edit'}/${enc.id}`);
              }}
            >
              {t.tutorial ? 'Start tutorial' : 'Use'}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
