import { useEffect, useState } from 'react';
import { m, useReducedMotion } from 'motion/react';
import {
  api,
  isApiError,
  type FinancialIntelligenceReport,
  type SavingsGoal,
} from '../api.js';
import { money } from './format.js';
import {
  contributionForPace,
  emergencyMilestoneLine,
  formatPace,
  goalPaceSentence,
  goalWhatIf,
  hasUsableIntelligence,
  momentumCopy,
  realPointers,
  runwayLine,
  runwaySentence,
  safeToSpendLine,
} from './intelligence-view.js';
import { enter } from './motion-presets.js';

type Status = 'loading' | 'ready' | 'missing' | 'error';

function useAccountIntelligence(accountId: string, refreshKey: string) {
  const [report, setReport] = useState<FinancialIntelligenceReport | null>(null);
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [status, setStatus] = useState<Status>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setStatus('loading');
    api.intelligence(accountId).then((next) => {
      if (!live) return;
      setReport(next);
      setStatus('ready');
    }).catch((error: unknown) => {
      if (!live) return;
      setReport(null);
      setStatus(isApiError(error) && error.status === 404 ? 'missing' : 'error');
    });
    api.goals(accountId).then((next) => {
      if (live) setGoals(next.goals);
    }).catch(() => {
      if (live) setGoals([]);
    });
    return () => { live = false; };
  }, [accountId, refreshKey, attempt]);

  return { report, goals, status, reload: () => setAttempt((current) => current + 1) };
}

function GoalBlock({
  paces,
  goals,
  currency,
  whatIf,
}: {
  paces: FinancialIntelligenceReport['goalPaces'];
  goals: readonly SavingsGoal[];
  currency: string;
  whatIf: boolean;
}) {
  const [extraText, setExtraText] = useState('');
  if (paces.length === 0) return null;
  const extraMinor = extraText.trim() === '' ? 0 : Math.round(Number(extraText) * 100);
  const extra = Number.isFinite(extraMinor) && extraMinor > 0 ? extraMinor : 0;
  const paced = paces.find((pace) => {
    const contribution = contributionForPace(pace, goals);
    return contribution !== null && contribution > 0 && pace.remainingMinor > 0;
  });

  return (
    <div className="intel-goals">
      <h3 id="goals-title" className="intel-subhead">Goals</h3>
      <ul className="goal-list">
        {paces.slice(0, 3).map((pace) => {
          const goal = goals.find((item) => item.id === pace.goalId);
          const ratio = goal && goal.targetMinor > 0 ? Math.min(1, Math.max(0, goal.savedMinor / goal.targetMinor)) : null;
          return (
            <li key={pace.goalId} className="goal-row">
              <div className="goal-row-top">
                <span>{pace.title}</span>
                <span className="num">{pace.remainingMinor <= 0 ? 'Funded' : `${money(pace.remainingMinor, currency)} left`}</span>
              </div>
              <p className="hint">{goalPaceSentence(pace)}</p>
              {ratio !== null ? (
                <div
                  className="goal-track"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={goal?.targetMinor ?? 0}
                  aria-valuenow={goal?.savedMinor ?? 0}
                  aria-label={`${pace.title} saved`}
                >
                  <span style={{ width: `${Math.round(ratio * 100)}%` }} />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {whatIf && paced ? (
        <form className="what-if" onSubmit={(event) => event.preventDefault()}>
          <label htmlFor={`what-if-${paced.goalId}`}>
            Add this much more each month toward {paced.title}
          </label>
          <input
            id={`what-if-${paced.goalId}`}
            inputMode="decimal"
            value={extraText}
            placeholder="0"
            onChange={(event) => setExtraText(event.target.value)}
          />
          <WhatIfLine pace={paced} goals={goals} extra={extra} />
        </form>
      ) : null}
    </div>
  );
}

function WhatIfLine({
  pace,
  goals,
  extra,
}: {
  pace: FinancialIntelligenceReport['goalPaces'][number];
  goals: readonly SavingsGoal[];
  extra: number;
}) {
  const contribution = contributionForPace(pace, goals);
  if (contribution === null) return null;
  const next = goalWhatIf({
    remainingMinor: pace.remainingMinor,
    monthlyContributionMinor: contribution,
    extraMonthlyMinor: extra,
  });
  const label = formatPace(next.months, next.days);
  if (!label) return <p className="hint">Set a monthly amount before trying a different pace.</p>;
  if (extra <= 0) return <p className="hint">Leave this blank to keep the current pace, about {label}.</p>;
  return <p className="hint">At that amount, {pace.title} is about {label} away. This does not add interest.</p>;
}

/** Runway, goal pace, and the sentences the intelligence report already computed. */
export function IntelligenceNotes({
  accountId,
  refreshKey = '',
  currency = 'USD',
  variant,
}: {
  accountId: string;
  refreshKey?: string;
  currency?: string;
  variant: 'home' | 'detail';
  onSetup?: () => void;
}) {
  const reduce = useReducedMotion();
  const { report, goals, status, reload } = useAccountIntelligence(accountId, refreshKey);

  if (status === 'loading' || status === 'missing') {
    return null;
  }
  if (status === 'error') {
    return (
      <section className="v-panel glass intel-setup" aria-labelledby="safe-title">
        <h2 id="safe-title">Safe to spend today</h2>
        <p className="home-prompt">Today's number didn't load.</p>
        <button type="button" className="btn btn-primary btn-44" onClick={reload}>Try again</button>
      </section>
    );
  }
  if (!report || !hasUsableIntelligence(report, goals)) {
    return null;
  }

  const safe = safeToSpendLine(report.safeToSpendTodayMinor);
  const runway = runwayLine(report.emergencyRunwayMonths);
  const milestone = emergencyMilestoneLine(report.daysToEmergencyMilestone);
  const paces = Array.isArray(report.goalPaces) ? report.goalPaces : [];
  const pacedGoals = paces.filter((pace) => goals.some((goal) => goal.id === pace.goalId));
  const pointers = realPointers(report);
  const showMomentum = safe.kind === 'amount' || pointers.length > 0;

  if (variant === 'home') {
    return (
      <m.div className="home-intel" {...enter(reduce)}>
        {safe.kind === 'amount' ? (
          <section className="v-fig glass home-safe" aria-labelledby="safe-title">
            <h2 id="safe-title" className="v-fig-label">Safe to spend today</h2>
            <p className={`v-fig-value num${safe.minor < 0 ? ' is-neg' : ''}`}>{money(safe.minor, currency)}</p>
          </section>
        ) : null}
        {(showMomentum || pacedGoals.length > 0) ? (
          <div className="home-intel-side">
            {showMomentum ? (
              <section className="v-panel glass" aria-labelledby="momentum-title">
                <h2 id="momentum-title">Your momentum</h2>
                <p>{momentumCopy(report)}</p>
              </section>
            ) : null}
            {pacedGoals.length > 0 ? (
              <section className="v-panel glass" aria-labelledby="goals-title">
                <GoalBlock paces={pacedGoals} goals={goals} currency={currency} whatIf={false} />
              </section>
            ) : null}
          </div>
        ) : null}
      </m.div>
    );
  }

  return (
    <m.section className="intel-detail" aria-labelledby="runway-title" {...enter(reduce)}>
      <div className="intel-detail-copy">
        <h2 id="runway-title">Runway</h2>
        <p>{runway.kind === 'amount' ? runwaySentence(runway.minor) : runway.text}</p>
        {milestone ? <p className="hint">{milestone}</p> : null}
      </div>
      {pointers.length > 0 ? (
        <ul className="intel-pointers">
          {pointers.map((line) => <li key={line}>{line}</li>)}
        </ul>
      ) : safe.kind === 'amount' ? (
        <p className="hint">{money(safe.minor, currency)} safe to spend today.</p>
      ) : null}
      <GoalBlock paces={pacedGoals} goals={goals} currency={currency} whatIf />
    </m.section>
  );
}