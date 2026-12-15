import type { MoneyPlan } from '../money-plan.js';
import type { HomeActions } from '../Home.js';
import { money } from '../format.js';
import { weekBars, weekLine } from './overview-math.js';

/**
 * "This week": a spend-vs-plan ring plus the last seven days of real spend as day bars,
 * with plain words that say where the week stands.
 */
export function WeekPanel({
  plan,
  actions,
  currency,
}: {
  plan: MoneyPlan;
  actions: HomeActions;
  currency: string;
}) {
  const budget = plan.budgetMinor;
  const weekSpent = plan.weekSpentMinor;
  const pct = Math.round(plan.weekProgress * 100);
  const clamped = Math.max(0, Math.min(1, plan.weekProgress));
  const tone = plan.overBudget ? 'is-over' : plan.weekProgress >= 0.85 ? 'is-near' : budget === null ? 'is-idle' : 'is-good';
  const days = weekBars(plan.patterns?.days ?? []);
  const lastWeek = plan.patterns?.week.lastWeekSpentMinor ?? 0;
  const diff = weekSpent - lastWeek;
  const comparison = lastWeek > 0
    ? diff === 0
      ? 'Same as last week'
      : `${money(Math.abs(diff), currency)} ${diff < 0 ? 'less' : 'more'} than last week`
    : null;

  return (
    <aside className="ov-week" aria-labelledby="ov-week-title">
      <header className="ov-card-head">
        <div>
          <p className="ov-card-kicker">Spend vs plan</p>
          <h2 id="ov-week-title">This week</h2>
        </div>
      </header>

      <div className="ov-week-main">
        <div className={`ov-ring ${tone}`}>
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle className="ov-ring-track" cx="60" cy="60" r="50" />
            <circle
              className="ov-ring-value"
              cx="60"
              cy="60"
              r="50"
              pathLength={100}
              strokeDasharray={100}
              strokeDashoffset={100 - clamped * 100}
              transform="rotate(-90 60 60)"
            />
          </svg>
          <div className="ov-ring-center">
            <span className="ov-ring-pct num">{budget === null ? '—' : `${pct}%`}</span>
            <span className="ov-ring-cap">{budget === null ? 'no plan' : 'of plan'}</span>
          </div>
        </div>
        <div className="ov-week-copy">
          <p className="ov-week-line">{weekLine(plan, currency)}</p>
          {budget !== null ? (
            <p className="ov-week-fact">
              <span className="num">{money(weekSpent, currency)}</span> spent of{' '}
              <span className="num">{money(budget, currency)}</span>
            </p>
          ) : null}
        </div>
      </div>

      {budget === null ? (
        <div className="ov-week-setup">
          <button type="button" className="ov-chip-btn" onClick={() => actions.setup(2)}>Set a plan</button>
        </div>
      ) : null}

      {days.length > 0 ? (
        <div className="ov-week-days">
          <p className="ov-kicker">Last 7 days</p>
          <ul className="ov-days">
            {days.map((day) => (
              <li className="ov-day" key={day.key} data-today={day.isToday ? 'true' : undefined}>
                <span className="ov-day-track" aria-hidden="true">
                  <span className="ov-day-fill" style={{ height: `${day.heightPct}%` }} />
                </span>
                <span className="ov-day-label" aria-hidden="true">{day.shortLabel}</span>
                <span className="sr-only">{day.shortLabel}: {money(day.amountMinor, currency)} spent</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {comparison ? <p className="ov-week-foot">{comparison}</p> : null}
    </aside>
  );
}
