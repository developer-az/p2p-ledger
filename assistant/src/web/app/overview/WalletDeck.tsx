import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useReducedMotion } from 'motion/react';
import type { MoneyPlan } from '../money-plan.js';
import type { HomeActions } from '../Home.js';
import { money } from '../format.js';
import { Figure3D } from '../Figure3D.js';
import { InkBlob } from '../InkBlob.js';
import { Icon, Sparkline } from '../ui.js';
import {
  nextPassIndex,
  passPosition,
  walletMood,
  walletMoodLabel,
  type WalletMood,
} from './overview-math.js';

type PassKind = 'week' | 'cash' | 'cards' | 'net';

const PASS_META: Record<PassKind, { label: string; tag: string }> = {
  week: { label: 'Left this week', tag: 'Week plan' },
  cash: { label: 'Cash', tag: 'On hand' },
  cards: { label: 'On cards', tag: 'Owed' },
  net: { label: 'Net position', tag: 'All together' },
};

const MOOD_DOT: Record<WalletMood, string> = {
  alert: 'is-alert',
  thinking: 'is-thinking',
  happy: 'is-happy',
  idle: 'is-idle',
};

/**
 * The wallet: a tactile stack of glossy passes with real 3D depth. The front pass is the
 * weekly spending power; Cash, On cards and Net position fan out behind it. Click or use
 * the arrow keys to bring any pass forward. Pointer movement tilts the stack and moves the
 * sheen; reduced motion keeps a still, clean stack.
 */
export function WalletDeck({
  plan,
  actions,
  demo,
  currency,
  cashTrend,
}: {
  plan: MoneyPlan;
  actions: HomeActions;
  demo: boolean;
  currency: string;
  cashTrend: number[];
}) {
  const reduce = useReducedMotion();
  const passes: PassKind[] = plan.creditMinor > 0 ? ['week', 'cash', 'cards', 'net'] : ['week', 'cash', 'net'];
  const [activeKind, setActiveKind] = useState<PassKind>('week');
  const found = passes.indexOf(activeKind);
  const activeIndex = found >= 0 ? found : 0;
  const mood = walletMood(plan);
  const net = plan.netMinor ?? plan.ledgerMinor;
  const netTrend = cashTrend.map((value) => value - plan.creditMinor);
  const budget = plan.budgetMinor;

  const stageRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef(0);
  const pointRef = useRef<{ x: number; y: number } | null>(null);
  const tabRefs = useRef<Partial<Record<PassKind, HTMLDivElement | null>>>({});

  useEffect(() => () => {
    if (frameRef.current !== 0) cancelAnimationFrame(frameRef.current);
  }, []);

  const applyTilt = (): void => {
    frameRef.current = 0;
    const stage = stageRef.current;
    const point = pointRef.current;
    if (!stage || !point) return;
    const rect = stage.getBoundingClientRect();
    const halfW = Math.max(1, rect.width / 2);
    const halfH = Math.max(1, rect.height / 2);
    const nx = Math.max(-1, Math.min(1, (point.x - (rect.left + halfW)) / halfW));
    const ny = Math.max(-1, Math.min(1, (point.y - (rect.top + halfH)) / halfH));
    stage.style.setProperty('--ov-rx', `${(-ny * 4.5).toFixed(2)}deg`);
    stage.style.setProperty('--ov-ry', `${(nx * 6).toFixed(2)}deg`);
    stage.style.setProperty('--ov-gx', `${((nx + 1) * 50).toFixed(1)}%`);
    stage.style.setProperty('--ov-gy', `${((ny + 1) * 40).toFixed(1)}%`);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (reduce) return;
    pointRef.current = { x: event.clientX, y: event.clientY };
    if (frameRef.current === 0) frameRef.current = requestAnimationFrame(applyTilt);
  };

  const onPointerLeave = (): void => {
    pointRef.current = null;
    if (frameRef.current !== 0) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = 0;
    }
    const stage = stageRef.current;
    if (!stage) return;
    stage.style.setProperty('--ov-rx', '0deg');
    stage.style.setProperty('--ov-ry', '0deg');
    stage.style.setProperty('--ov-gx', '50%');
    stage.style.setProperty('--ov-gy', '0%');
  };

  const focusPass = (kind: PassKind): void => {
    requestAnimationFrame(() => tabRefs.current[kind]?.focus());
  };

  const onPassKeyDown = (event: KeyboardEvent<HTMLDivElement>, index: number): void => {
    const total = passes.length;
    let target: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') target = (index + 1) % total;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') target = (index - 1 + total) % total;
    else if (event.key === 'Home') target = 0;
    else if (event.key === 'End') target = total - 1;
    else if (event.key === 'Enter' || event.key === ' ') target = index;
    if (target === null) return;
    event.preventDefault();
    const nextKind = passes[target];
    if (!nextKind) return;
    setActiveKind(nextKind);
    focusPass(nextKind);
  };

  const cycle = (): void => {
    const nextKind = passes[nextPassIndex(activeIndex, passes.length)];
    if (nextKind) setActiveKind(nextKind);
  };

  const renderPassBody = (kind: PassKind) => {
    if (kind === 'week') {
      return (
        <>
          <div className="ov-pass-body">
            {budget === null ? (
              <>
                <p className="ov-pass-empty fig-serif">No weekly plan yet</p>
                <p className="ov-pass-note">Set a weekly pace and this pass shows what is still yours to spend.</p>
              </>
            ) : plan.overBudget ? (
              <Figure3D
                value={money(plan.weekSpentMinor - budget, currency)}
                size="lg"
                tone="neg"
                caption={`over ${money(budget, currency)}`}
              />
            ) : (
              <Figure3D
                value={money(plan.weekLeftMinor ?? 0, currency)}
                size="lg"
                tone="gold"
                caption={`of ${money(budget, currency)}`}
              />
            )}
          </div>
          <div className="ov-pass-foot">
            {budget !== null ? (
              <>
                <div
                  className="ov-meter"
                  role="img"
                  aria-label={`${money(plan.weekSpentMinor, currency)} spent of ${money(budget, currency)} weekly plan`}
                >
                  <span
                    className="ov-meter-fill"
                    style={{ width: `${Math.min(100, Math.round(plan.weekProgress * 100))}%` }}
                  />
                </div>
                <div className="ov-meter-row">
                  <span>{money(plan.weekSpentMinor, currency)} spent</span>
                  <span>{Math.round(plan.weekProgress * 100)}% of plan</span>
                </div>
              </>
            ) : (
              <span className="ov-pass-hint">Give the week a gentle plan</span>
            )}
          </div>
        </>
      );
    }
    if (kind === 'cash') {
      return (
        <>
          <div className="ov-pass-body">
            {plan.cashMinor === null ? (
              <>
                <p className="ov-pass-empty fig-serif">Not set</p>
                <p className="ov-pass-note">Add cash on hand to see your true position.</p>
              </>
            ) : (
              <Figure3D value={money(plan.cashMinor, currency)} size="md" tone="ink" caption="Cash on hand" />
            )}
          </div>
          <div className="ov-pass-foot">
            {cashTrend.length >= 2 ? (
              <Sparkline values={cashTrend} label="Cash movement over the last 30 days" />
            ) : (
              <span className="ov-pass-hint">Cash you track yourself</span>
            )}
          </div>
        </>
      );
    }
    if (kind === 'cards') {
      return (
        <>
          <div className="ov-pass-body">
            <Figure3D
              value={money(plan.creditMinor, currency)}
              size="md"
              tone="neg"
              caption="Card balance you track"
            />
          </div>
          <div className="ov-pass-foot">
            <span className="ov-pass-hint">Owed on cards · not linked to a bank</span>
          </div>
        </>
      );
    }
    return (
      <>
        <div className="ov-pass-body">
          <Figure3D
            value={money(net, currency)}
            size="md"
            tone={net < 0 ? 'neg' : 'gold'}
            caption="Cash minus cards"
          />
        </div>
        <div className="ov-pass-foot">
          {netTrend.length >= 2 ? (
            <Sparkline values={netTrend} label="Net position movement over the last 30 days" />
          ) : (
            <span className="ov-pass-hint">Cash and card balance together</span>
          )}
        </div>
      </>
    );
  };

  return (
    <section className="ov-wallet" aria-label="Your wallet" data-tour="overview-figures">
      <div className="ov-deck-head">
        <p className="ov-kicker">Your wallet</p>
        {demo ? (
          <p className="ov-demo-stamp">
            <span className="ov-demo-pill">Practice wallet</span>
            <span className="ov-demo-note">Sample household · play money</span>
          </p>
        ) : null}
      </div>

      <div
        className="ov-stage"
        ref={stageRef}
        onPointerMove={onPointerMove}
        onPointerLeave={onPointerLeave}
      >
        <div className="ov-stack" role="tablist" aria-label="Wallet passes">
          {passes.map((kind, index) => {
            const pos = passPosition(index, activeIndex, passes.length);
            const selected = pos === 0;
            const meta = PASS_META[kind];
            return (
              <div
                key={kind}
                ref={(node) => { tabRefs.current[kind] = node; }}
                className={`ov-pass ov-pass--${kind}`}
                data-kind={kind}
                data-pos={pos}
                role="tab"
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                style={{ '--pos': pos } as CSSProperties}
                onClick={() => setActiveKind(kind)}
                onKeyDown={(event) => onPassKeyDown(event, index)}
              >
                <span className="ov-pass-sheen" aria-hidden="true" />
                <span className="ov-pass-art" aria-hidden="true" />
                <div className="ov-pass-head">
                  <span className="ov-pass-name">{meta.label}</span>
                  <span className="ov-pass-tag">{meta.tag}</span>
                </div>
                {renderPassBody(kind)}
              </div>
            );
          })}
        </div>

        <div className="ov-blob" aria-hidden="true">
          <InkBlob size={78} mood={mood} gaze />
        </div>
      </div>

      <div className="ov-deck-foot">
        <p className={`ov-mood ${MOOD_DOT[mood]}`}>
          <span className="ov-mood-dot" aria-hidden="true" />
          {walletMoodLabel(mood)}
        </p>
        <div className="ov-deck-actions">
          {budget === null ? (
            <button type="button" className="ov-chip-btn" onClick={() => actions.setup(2)}>
              Set a plan
            </button>
          ) : null}
          <button type="button" className="ov-chip-btn ov-cycle" onClick={cycle}>
            Next pass
            <Icon name="chevron" size={14} />
          </button>
        </div>
      </div>
    </section>
  );
}
