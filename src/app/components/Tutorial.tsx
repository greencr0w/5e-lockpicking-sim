import { useState } from 'react';
import type { View } from '../../engine';
import { TUTORIAL_STEPS, tutorialIndex } from '../tutorial';

/** Step-by-step coach on the run screen for the tutorial lock. */
export function Tutorial({ view, selected }: { view: View; selected: string | null }) {
  const [hidden, setHidden] = useState(false);
  const [skipped, setSkipped] = useState(0);
  if (hidden) return null;
  const idx = tutorialIndex(view, selected, skipped);
  const step = TUTORIAL_STEPS[idx]!;
  const last = idx >= TUTORIAL_STEPS.length - 1;
  return (
    <div className="coach" role="region" aria-label="Tutorial">
      <div className="row">
        <strong>
          Tutorial {idx + 1}/{TUTORIAL_STEPS.length}: {step.title}
        </strong>
        <span className="spacer" />
        <button className="btn btn--small" onClick={() => setHidden(true)} title="Hide the tutorial">
          Hide
        </button>
      </div>
      <p>{step.body}</p>
      {last ? (
        <p className="hint">
          That's the basics. Press Reset to try again, read <a href="#/help">How to play</a>, or go back to the <a href="#/">library</a> and try a sample lock.
        </p>
      ) : (
        <button className="btn btn--small" onClick={() => setSkipped(idx + 1)}>
          Skip this step
        </button>
      )}
    </div>
  );
}
