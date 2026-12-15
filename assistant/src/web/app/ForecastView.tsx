import { useEffect, useMemo, useState } from 'react';
import './styles/views.css';
import './styles/risk.css';
import './charts/charts.css';
import { api, type CashForecast } from '../api.js';
import { asOfLabel, ChartFrame } from './charts/Charts.js';
import { CashProjectionChart } from './charts/CashProjectionChart.js';
import { signedLabel } from './charts/chart-math.js';
import { money } from './format.js';
import { IntelligenceNotes } from './IntelligenceNotes.js';
import { ErrorNotice, Skeleton } from './ui.js';

const HORIZONS = [30, 60, 90] as const;

export function ForecastView({ accountId }: { accountId: string }) {
  const [forecast, setForecast] = useState<CashForecast | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [horizon, setHorizon] = useState<number>(30);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setForecast(null);
    setError(null);
    api.forecast(accountId).then((next) => {
      if (alive) setForecast(next);
    }).catch((reason: Error) => {
      if (alive) setError(reason.message);
    });
    return () => { alive = false; };
  }, [accountId, attempt]);

  const selected = useMemo(() => {
    if (!forecast) return null;
    return forecast.milestones.find((milestone) => milestone.day === horizon)
      ?? forecast.milestones[forecast.milestones.length - 1]
      ?? null;
  }, [forecast, horizon]);

  return (
    <div className="v-view risk-page">
      <header className="risk-head">
        <div className="v-head">
          <p className="ph-kicker">Outlook · 90 days</p>
          <h1 className="v-title"><em className="ph-accent">Forecast</em></h1>
          <p className="v-sub">Cash out to 90 days, built from your logs and recurring charges.</p>
        </div>
        <div className="risk-seg" role="group" aria-label="Forecast horizon">
          {HORIZONS.map((day) => (
            <button
              key={day}
              type="button"
              aria-pressed={horizon === day}
              onClick={() => setHorizon(day)}
            >
              {day}d
            </button>
          ))}
        </div>
      </header>

      {error ? <ErrorNotice message={error} onRetry={() => setAttempt((current) => current + 1)} /> : null}
      {!error && !forecast ? <Skeleton height={420} /> : null}
      {forecast ? (
      <>
      <section className="v-figs v-figs-4" aria-label="Forecast figures">
        <div className="v-fig glass">
          <p className="v-fig-label">Cash today</p>
          <p className="v-fig-value num">{money(forecast.startingBalanceMinor, forecast.currency)}</p>
        </div>
        {forecast.milestones.map((milestone) => (
          <div className="v-fig glass" key={milestone.day}>
            <p className="v-fig-label">In {milestone.day} days</p>
            <p className={`v-fig-value num ${milestone.balanceMinor < 0 ? 'risk-neg' : ''}`}>
              {money(milestone.balanceMinor, forecast.currency)}
            </p>
          </div>
        ))}
      </section>

      <ChartFrame
        className="cx-forecast"
        eyebrow={`${horizon}-day cash projection`}
        title="Cash line"
        asOf={asOfLabel(forecast.generatedAt)}
        headline={
          selected ? (
            <>
              <span className={`fig-serif ${selected.balanceMinor < 0 ? 'risk-neg' : ''}`}>
                {money(selected.balanceMinor, forecast.currency)}
              </span>
              <small>
                in {selected.day} days · {signedLabel(selected.balanceMinor - forecast.startingBalanceMinor, money(Math.abs(selected.balanceMinor - forecast.startingBalanceMinor), forecast.currency))} vs today
              </small>
            </>
          ) : null
        }
        actions={
          <p className={`risk-pill ${forecast.shortfall ? 'risk-pill-bad' : 'risk-pill-ok'}`}>
            Low point {money(forecast.lowestBalanceMinor, forecast.currency)}
          </p>
        }
        footnote={
          <>
            One scenario, built from your logs and recurring charges. The ledger does not estimate a confidence range, so none is drawn.
            {' '}Lowest point {forecast.lowestDate}.
            {selected ? ` Outflow by day ${selected.day}: ${money(selected.outflowMinor, forecast.currency)}; income: ${money(selected.incomeMinor, forecast.currency)}.` : ''}
          </>
        }
      >
        <CashProjectionChart forecast={forecast} horizon={horizon} asOf={asOfLabel(forecast.generatedAt)} />
      </ChartFrame>

      <IntelligenceNotes accountId={accountId} currency={forecast.currency} variant="detail" />

      <div className="risk-grid">
        <section className="risk-panel glass" aria-labelledby="forecast-assumptions-title">
          <div className="risk-panel-head">
            <div>
              <p className="risk-kicker">What the line assumes</p>
              <h2 id="forecast-assumptions-title">Monthly pace</h2>
            </div>
          </div>
          <dl className="risk-stats">
            <div>
              <dt>Planned income</dt>
              <dd>{money(forecast.monthlyIncomeMinor, forecast.currency)}</dd>
            </div>
            <div>
              <dt>Recurring outflows</dt>
              <dd>{money(forecast.monthlyRecurringOutflowMinor, forecast.currency)}</dd>
            </div>
            <div>
              <dt>Other spend</dt>
              <dd>{money(forecast.averageDiscretionaryMinorPerDay * 30, forecast.currency)}</dd>
            </div>
          </dl>
          <ul className="risk-notes">
            {forecast.assumptions.map((assumption) => <li key={assumption}>{assumption}</li>)}
          </ul>
        </section>

        <section className="risk-panel glass" aria-labelledby="forecast-recurring-title">
          <div className="risk-panel-head">
            <div>
              <p className="risk-kicker">Detected from history</p>
              <h2 id="forecast-recurring-title">Recurring outflows</h2>
            </div>
          </div>
          {forecast.recurringOutflows.length === 0 ? (
            <p className="hint">No repeated merchant cadence yet. Log another month to surface subscriptions and bills.</p>
          ) : (
            <ul className="risk-list">
              {forecast.recurringOutflows.slice(0, 5).map((stream) => (
                <li key={stream.key}>
                  <span>
                    <strong>{stream.merchant}</strong>
                    <small>Every {stream.intervalDays} days · next {stream.nextDate}</small>
                  </span>
                  <b>{money(stream.amountMinor, forecast.currency)}</b>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      </>
      ) : null}
    </div>
  );
}
