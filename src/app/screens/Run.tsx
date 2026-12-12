import type { Encounter, Ruleset, Session } from '../../engine';
import { Tutorial } from '../components/Tutorial';
import { useLocalController } from '../controller';
import { go } from '../hooks';
import type { Prefs } from '../storage';
import { Console } from './Console';
import { GoOnline } from './Online';

/** GM screen for running a session at the table. */
export function Run({ encounter, ruleset, session, prefs }: { encounter: Encounter; ruleset: Ruleset; session: Session | null; prefs: Prefs }) {
  const ctl = useLocalController(encounter, ruleset, session, true);
  return (
    <Console
      ctl={ctl}
      ruleset={ruleset}
      prefs={prefs}
      coach={encounter.tutorial ? (view, selected) => <Tutorial view={view} selected={selected} /> : undefined}
      toolbarExtra={
        <>
          <button className="btn" onClick={() => window.open(`#/play/${encounter.id}`, `eghs-play-${encounter.id}`, 'popup,width=1100,height=800')}>
            Player window
          </button>
          <GoOnline encounter={encounter} />
          <button className="btn" onClick={() => go(`edit/${encounter.id}`)}>
            Edit
          </button>
        </>
      }
    />
  );
}
