import { useEffect, useState } from 'react';
import { m, useReducedMotion } from 'motion/react';
import { BrandDial } from './BrandDial.js';
import { bootMood } from './boot-mood.js';
import { useBootProgress } from './boot-progress.js';
import { InkBlob } from './InkBlob.js';
import { LoadingSteps } from './LoadingSteps.js';
import './styles/boot.css';

/** Keep in step with the `.is-out` transition in styles/boot.css. */
const EXIT_MS = 560;

export function AppPreloader({ visible }: { visible: boolean }) {
  const { state, now } = useBootProgress();
  const reduce = useReducedMotion();
  const [mounted, setMounted] = useState(visible);
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      setExiting(false);
      return;
    }
    if (!mounted) return;
    setExiting(true);
    const id = window.setTimeout(() => setMounted(false), EXIT_MS);
    return () => window.clearTimeout(id);
  }, [visible, mounted]);

  if (!mounted) return null;

  const runningStep = state.steps.find((s) => s.status === 'running');
  // Leaving the screen: the blob is pleased, whatever the last step said.
  const mood = exiting ? 'happy' : bootMood(state);
  const pointerGaze = mood === 'idle' || mood === 'happy' ? true : null;
  // No percent anywhere: boot can end before the steps do. The rings, the
  // orbit arc and the hairline are ambient motion, not progress.
  return (
    <div className={`app-preloader${exiting ? ' is-out' : ''}`} data-mood={mood}>
      <div className="loader-aura" aria-hidden="true" />
      <div className="loader-grain" aria-hidden="true" />
      <m.div
        className="loader-card glass rim-gold specular"
        initial={reduce ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.97 }}
        animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: reduce ? 0.12 : 0.5, ease: [0.16, 1, 0.3, 1] }}
      >
        <div className="loader-stage" aria-hidden="true">
          <span className="loader-rings">
            <i />
            <i />
            <i />
          </span>
          <BrandDial size={150} className="loader-dial" />
          <svg className="loader-orbit" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="47" className="loader-orbit-trail" />
            <circle cx="50" cy="50" r="47" className="loader-orbit-arc" pathLength="100" />
          </svg>
          <InkBlob className="loader-blob" size={132} mood={mood} gaze={pointerGaze} />
        </div>
        <div className="loader-head">
          <h1 className="loader-title">P2P Ledger is getting ready</h1>
          <p className="loader-subline">{runningStep?.label ?? 'Preparing your workspace'}</p>
          {runningStep?.id === 'ledger' && runningStep.hint ? (
            <p className="loader-hint">{runningStep.hint}</p>
          ) : null}
          <span className="loader-line" aria-hidden="true" />
        </div>
        <div className="loader-steps">
          <LoadingSteps state={state} now={now} />
        </div>
      </m.div>
    </div>
  );
}
