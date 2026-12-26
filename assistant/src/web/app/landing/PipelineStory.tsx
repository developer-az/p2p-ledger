import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { CashForecast } from '../../api.js';
import { InkBlob, type InkMood } from '../InkBlob.js';
import { money } from '../format.js';
import { DEMO_PURCHASES, pipelineStages, purchaseById, runNext, type DemoPurchase } from './story-data.js';

/** How long the demo rests on a stage before it moves on. */
const STEP_MS = 1150;

const STAGE_MOOD: InkMood[] = ['scanning', 'thinking', 'pointing', 'alert', 'happy'];

function reducedMotion(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Pick a purchase and watch it run through five stages: Import, Reconcile, Resolve, Detect,
 * Forecast. A small blob rides the rail to the active stage. The demo plays once when it
 * first scrolls into view and again on a pick or Replay; any click or arrow key stops it and
 * hands control back. Tabs are keyboard operable (arrows, Home/End). Every panel is readable
 * the moment it shows, and nothing moves under reduced motion except what the visitor clicks.
 */
export function PipelineStory({ forecast }: { forecast: CashForecast | null }) {
  const [pick, setPick] = useState<DemoPurchase['id']>('netflix');
  const [active, setActive] = useState(0);
  const [running, setRunning] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const played = useRef(false);

  const purchase = purchaseById(pick);
  const stages = pipelineStages(forecast ? {
    start: forecast.startingBalanceMinor,
    low: forecast.lowestBalanceMinor,
    lowDate: forecast.lowestDate,
    short: forecast.shortfall,
  } : null, purchase);
  const N = stages.length;
  const stage = stages[active] ?? stages[0]!;
  const resolving = stage.id === 'resolve';

  // The demo steps itself while `running`; every step re-arms one timer.
  useEffect(() => {
    if (!running) return undefined;
    const timer = setTimeout(() => {
      const next = runNext(active, N);
      if (next === null) setRunning(false);
      else setActive(next);
    }, STEP_MS);
    return () => clearTimeout(timer);
  }, [running, active, N]);

  // Play once, the first time the demo is mostly on screen.
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === 'undefined' || reducedMotion()) return undefined;
    const io = new IntersectionObserver((entries) => {
      if (played.current || !entries.some((e) => e.isIntersecting)) return;
      played.current = true;
      setActive(0);
      setRunning(true);
      io.disconnect();
    }, { threshold: 0.5 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const select = (index: number, focus = false) => {
    const next = ((index % N) + N) % N;
    played.current = true;
    setRunning(false);
    setActive(next);
    if (focus) tabs.current[next]?.focus();
  };

  const choose = (id: DemoPurchase['id']) => {
    played.current = true;
    setPick(id);
    setActive(0);
    setRunning(!reducedMotion());
  };

  const replay = () => {
    played.current = true;
    setActive(0);
    setRunning(!reducedMotion());
  };

  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const key = event.key;
    const next = key === 'ArrowRight' || key === 'ArrowDown' ? active + 1
      : key === 'ArrowLeft' || key === 'ArrowUp' ? active - 1
      : key === 'Home' ? 0 : key === 'End' ? N - 1 : null;
    if (next === null) return;
    event.preventDefault();
    select(next, true);
  };

  return (
    <div className="pipe-story" ref={rootRef}>
      <div className="pipe-picks" role="group" aria-label="Pick a purchase">
        {DEMO_PURCHASES.map((p) => (
          <button
            key={p.id}
            type="button"
            className="pipe-pick"
            aria-pressed={p.id === pick}
            onClick={() => choose(p.id)}
          >
            <span className="pipe-pick-name">{p.label}</span>
            <span className="pipe-pick-amt fig">{money(p.amountMinor)}</span>
          </button>
        ))}
      </div>

      <div className="pipe-rail">
        <div
          className={`pipe-rider${resolving ? ' is-resolve' : ''}`}
          style={{ ['--stage' as string]: active }}
          aria-hidden="true"
        >
          <span className="pipe-rider-spin" key={stage.id}>
            <span className="pipe-rider-blob">
              <InkBlob size={54} mood={running || resolving ? STAGE_MOOD[active] : 'idle'} className="ink-blob--flat" />
            </span>
          </span>
          {resolving ? (
            <span className="pipe-rider-fx">
              <i className="pipe-ring" />
              <svg className="pipe-spark pipe-spark-a" viewBox="0 0 24 24" focusable="false">
                <path d="M12 0C13.2 7.2 16.8 10.8 24 12C16.8 13.2 13.2 16.8 12 24C10.8 16.8 7.2 13.2 0 12C7.2 10.8 10.8 7.2 12 0Z" />
              </svg>
              <svg className="pipe-spark pipe-spark-b" viewBox="0 0 24 24" focusable="false">
                <path d="M12 0C13.2 7.2 16.8 10.8 24 12C16.8 13.2 13.2 16.8 12 24C10.8 16.8 7.2 13.2 0 12C7.2 10.8 10.8 7.2 12 0Z" />
              </svg>
              <svg className="pipe-spark pipe-spark-c" viewBox="0 0 24 24" focusable="false">
                <path d="M12 0C13.2 7.2 16.8 10.8 24 12C16.8 13.2 13.2 16.8 12 24C10.8 16.8 7.2 13.2 0 12C7.2 10.8 10.8 7.2 12 0Z" />
              </svg>
            </span>
          ) : null}
        </div>
        <div className="pipe-tabs" role="tablist" aria-label="Five stages" onKeyDown={onKey}>
          {stages.map((s, i) => (
            <button
              key={s.id}
              ref={(el) => { tabs.current[i] = el; }}
              type="button"
              role="tab"
              id={`pipe-tab-${s.id}`}
              aria-selected={i === active}
              aria-controls="pipe-panel"
              tabIndex={i === active ? 0 : -1}
              className={`pipe-tab${i < active ? ' is-done' : ''}`}
              onClick={() => select(i)}
            >
              <span className="pipe-tab-name">{s.name}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="pipe-panel" role="tabpanel" id="pipe-panel" aria-labelledby={`pipe-tab-${stage.id}`} tabIndex={0}>
        <div className="pipe-panel-in" key={`${purchase.id}-${stage.id}`}>
          <div className="pipe-head">
            <h3 className="pipe-title">{stage.title}</h3>
            <p className="pipe-body">{stage.body}</p>
          </div>
          <div className="pipe-specimen">
            <div className="pipe-pane pipe-pane-before">
              <p className="pipe-pane-label">Before</p>
              <dl className="pipe-fields">
                {stage.before.map((f) => (
                  <div className={`pipe-field is-${f.tone ?? 'plain'}`} key={f.label}>
                    <dt>{f.label}</dt>
                    <dd>{f.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <span className="pipe-arrow" aria-hidden="true">→</span>
            <div className="pipe-pane pipe-pane-after">
              <p className="pipe-pane-label">After</p>
              <dl className="pipe-fields">
                {stage.after.map((f) => (
                  <div className={`pipe-field is-${f.tone ?? 'plain'}`} key={f.label}>
                    <dt>{f.label}</dt>
                    <dd>{f.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
          <div className="pipe-foot">
            <button type="button" className="pipe-ctl" onClick={() => select(active - 1)} aria-label="Previous stage">←</button>
            <button type="button" className="pipe-ctl" onClick={() => select(active + 1)} aria-label="Next stage">→</button>
            <button type="button" className="pipe-replay" onClick={replay}>Replay</button>
          </div>
          <span className="sr-only" aria-live="polite">Stage {stage.n} of {N}: {stage.name}</span>
        </div>
      </div>
    </div>
  );
}
