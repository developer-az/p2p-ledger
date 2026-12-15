import { useState, type CSSProperties } from 'react';
import type { AccountView, CashForecast } from '../../api.js';
import { InkBlob } from '../InkBlob.js';
import { money } from '../format.js';
import {
  ASK_QUESTIONS,
  DASH,
  askAnswers,
  chartY,
  forecastBase,
  linePath,
  runwayText,
  scalePoints,
  scenarioSummary,
  type AskId,
} from './story-data.js';

const W = 560;
const H = 184;
const P = 14;

/** What-if on the sample's real 90-day forecast, plus a few questions answered inline. */
export function Lab({ view, forecast }: { view: AccountView | null; forecast: CashForecast | null }) {
  const [cut, setCut] = useState(20);
  const [extra, setExtra] = useState(0);
  const [horizon, setHorizon] = useState(90);
  const [askId, setAskId] = useState<AskId>('spend');

  const base = forecast ? forecastBase(forecast) : null;
  const result = base ? scenarioSummary(base, { cutPct: cut, extraMonthlyMinor: extra * 100, horizon }) : null;
  const answers = askAnswers({ patterns: view?.patterns, subscriptions: view?.subscriptions, forecast });
  const answer = answers[askId];

  let chart: { base: string; sim: string; zero: number; lx: number; ly: number } | null = null;
  if (result) {
    const values = result.points.flatMap((p) => [p.balanceMinor, p.baseMinor]);
    const lo = Math.min(0, ...values);
    const hi = Math.max(0, ...values);
    const grow = (hi - lo || 1) * 0.08;
    const min = lo - grow;
    const max = hi + grow;
    const sim = scalePoints(result.points.map((p) => ({ day: p.day, value: p.balanceMinor })), W, H, min, max, result.horizon, P);
    const baseline = scalePoints(result.points.map((p) => ({ day: p.day, value: p.baseMinor })), W, H, min, max, result.horizon, P);
    const lowIndex = Math.max(0, result.points.findIndex((p) => p.day === result.lowDay));
    chart = {
      base: linePath(baseline),
      sim: linePath(sim),
      zero: chartY(0, min, max, H, P),
      lx: sim[lowIndex]?.x ?? P,
      ly: sim[lowIndex]?.y ?? H - P,
    };
  }

  const runway = result ? runwayText(result) : DASH;
  const short = Boolean(result && result.shortfallDay !== null);
  const sliders = [
    { id: 'cut', label: 'Spend less', out: `${cut}%`, value: cut, max: 50, set: setCut },
    { id: 'extra', label: 'New bill', out: `${money(extra * 100)}/mo`, value: extra, max: 150, set: setExtra },
  ];
  const cells: Array<[string, string, boolean?]> = [
    ['Low point', result ? money(result.lowMinor) : DASH, Boolean(result && result.lowMinor < 0)],
    [`Day ${horizon}`, result ? money(result.endMinor) : DASH, Boolean(result && result.endMinor < 0)],
  ];
  const fill = (v: string) => ({ '--lab-fill': v } as CSSProperties);

  return (
    <div className="lab">
      <section className="lab-card" aria-labelledby="lp-whatif-title">
        <header className="lab-card-head">
          <h3 className="lab-title" id="lp-whatif-title">Drag it</h3>
          <span className={`lab-blob${short ? ' is-short' : ''}`} aria-hidden="true">
            <InkBlob size={64} mood={short ? 'alert' : 'happy'} className="ink-blob--flat" />
          </span>
          <div className="lab-seg" role="group" aria-label="Forecast horizon">
            {[30, 60, 90].map((d) => (
              <button key={d} type="button" aria-pressed={horizon === d} onClick={() => setHorizon(d)}>{d}d</button>
            ))}
          </div>
        </header>
        <div className="lab-controls">
          {sliders.map((s) => (
            <label className="lab-control" key={s.id}>
              <span className="lab-control-head"><span>{s.label}</span><output className="fig">{s.out}</output></span>
              <input
                type="range" min={0} max={s.max} step={5} value={s.value} disabled={!base}
                style={fill(`${(s.value / s.max) * 100}%`)}
                aria-valuetext={s.id === 'cut' ? `${s.value}% less spend` : `${s.out} extra`}
                onChange={(e) => s.set(Number(e.target.value))}
              />
            </label>
          ))}
        </div>
        <div className="lab-chart-wrap">
          {chart && result ? (
            <svg
              className="lab-chart"
              viewBox={`0 0 ${W} ${H}`}
              role="img"
              aria-label={`Cash projection: baseline low ${money(result.baseLowMinor)}, what-if low ${money(result.lowMinor)}, ends ${money(result.endMinor)}. ${runway}.`}
            >
              <line className="lab-zero" x1={P} x2={W - P} y1={chart.zero} y2={chart.zero} />
              <path className="lab-base-line" d={chart.base} />
              <path className="lab-sim-line" d={chart.sim} />
              <circle className="lab-low-dot" cx={chart.lx} cy={chart.ly} r={5} />
            </svg>
          ) : (
            <p className="lab-loading" role="status">Loading the sample…</p>
          )}
        </div>
        <dl className="lab-out">
          {cells.map(([label, value, neg]) => (
            <div className="lab-out-cell" key={label}>
              <dt>{label}</dt>
              <dd className={`fig-serif${neg ? ' is-neg' : ''}`}>{value}</dd>
            </div>
          ))}
          <div className="lab-out-cell lab-out-run">
            <dt>Runway</dt>
            <dd className={`lab-runway${short ? ' is-neg' : ''}`}>{runway}</dd>
          </div>
        </dl>
      </section>

      <section className="lab-card lab-ask" aria-labelledby="lp-ask-title">
        <header className="lab-card-head">
          <h3 className="lab-title" id="lp-ask-title">Ask the ledger</h3>
        </header>
        <div className="ask-chips" role="group" aria-label="Suggested questions">
          {ASK_QUESTIONS.map((q) => (
            <button key={q.id} type="button" className="ask-chip" aria-pressed={askId === q.id} onClick={() => setAskId(q.id)}>
              {q.question}
            </button>
          ))}
        </div>
        <div className="ask-answer" aria-live="polite">
          {answer ? (
            <div className="ask-pop" key={askId}>
              <p className="ask-eyebrow">{answer.eyebrow}</p>
              <p className="ask-headline fig-serif">{answer.headline}</p>
              <ul className="ask-rows">
                {answer.rows.map((row) => (
                  <li className="ask-row" key={row.label}>
                    <span className="ask-row-label">{row.label}</span>
                    <span className="ask-row-value fig">{row.value}</span>
                    <span className="ask-row-bar" aria-hidden="true">
                      <span style={{ transform: `scaleX(${Math.max(0, Math.min(100, row.sharePct ?? 0)) / 100})` }} />
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="ask-empty">Loading the sample…</p>
          )}
        </div>
      </section>
    </div>
  );
}
