import { useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import type { AccountView, CashForecast } from '../../api.js';
import { InkBlob } from '../InkBlob.js';
import { compactMoney, shortDate } from '../charts/chart-math.js';
import { money } from '../format.js';
import {
  ASK_QUESTIONS,
  DASH,
  askAnswers,
  forecastBase,
  niceAxis,
  runwayText,
  scaleSeries,
  scenarioSummary,
  smoothLinePath,
  type AskId,
} from './story-data.js';

const H = 236;
const FALLBACK_W = 560;

/** What-if on the sample's real 90-day forecast, plus a few questions answered inline. */
export function Lab({ view, forecast }: { view: AccountView | null; forecast: CashForecast | null }) {
  const [cut, setCut] = useState(20);
  const [extra, setExtra] = useState(0);
  const [horizon, setHorizon] = useState(90);
  const [askId, setAskId] = useState<AskId>('spend');
  const [hover, setHover] = useState<number | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [width, setWidth] = useState(FALLBACK_W);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');

  // Measure the chart well so labels stay 11px on every screen width.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const read = () => {
      const next = Math.min(860, Math.max(250, Math.round(el.clientWidth - 32)));
      setWidth((prev) => (prev === next ? prev : next));
    };
    read();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', read);
      return () => window.removeEventListener('resize', read);
    }
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const base = forecast ? forecastBase(forecast) : null;
  const result = base ? scenarioSummary(base, { cutPct: cut, extraMonthlyMinor: extra * 100, horizon }) : null;
  const answers = askAnswers({ patterns: view?.patterns, subscriptions: view?.subscriptions, forecast });
  const answer = answers[askId];
  const currency = base?.currency ?? 'USD';

  const W = width;
  const left = W < 360 ? 44 : 52;
  const plot = { x: left, y: 14, w: Math.max(80, W - left - 14), h: H - 14 - 32 };

  let chart: {
    base: string;
    sim: string;
    area: string;
    ticks: Array<{ value: number; y: number; label: string }>;
    xTicks: Array<{ x: number; label: string; anchor: 'start' | 'middle' | 'end' }>;
    zero: number | null;
    low: { x: number; y: number };
    end: { x: number; y: number };
    points: Array<{ day: number; date: string; x: number; ySim: number; yBase: number; sim: number; base: number }>;
  } | null = null;

  if (result) {
    const axis = niceAxis(result.points.flatMap((p) => [p.balanceMinor, p.baseMinor]), 4);
    const simPts = scaleSeries(
      result.points.map((p) => ({ day: p.day, value: p.balanceMinor })),
      plot, axis.min, axis.max, result.horizon,
    );
    const basePts = scaleSeries(
      result.points.map((p) => ({ day: p.day, value: p.baseMinor })),
      plot, axis.min, axis.max, result.horizon,
    );
    const simPath = smoothLinePath(simPts);
    const last = simPts[simPts.length - 1] ?? { x: plot.x + plot.w, y: plot.y + plot.h };
    const first = simPts[0] ?? { x: plot.x, y: plot.y };
    const bottom = plot.y + plot.h;
    const range = axis.max > axis.min ? axis.max - axis.min : 1;
    const lowIndex = Math.max(0, result.points.findIndex((p) => p.day === result.lowDay));
    const lowPt = simPts[lowIndex] ?? last;
    const days = result.horizon >= 60
      ? (W < 380 ? [0, result.horizon / 2, result.horizon] : [0, Math.round(result.horizon / 3), Math.round((result.horizon * 2) / 3), result.horizon])
      : [0, Math.round(result.horizon / 2), result.horizon];
    const xTicks = days.map((day, i) => {
      const idx = Math.max(0, result.points.findIndex((p) => p.day >= Math.round(day)));
      return {
        x: simPts[idx]?.x ?? plot.x,
        label: i === 0 ? 'Today' : shortDate(result.points[idx]?.date ?? ''),
        anchor: (i === 0 ? 'start' : i === days.length - 1 ? 'end' : 'middle') as 'start' | 'middle' | 'end',
      };
    });
    chart = {
      base: smoothLinePath(basePts),
      sim: simPath,
      area: `${simPath} L${last.x.toFixed(1)} ${bottom.toFixed(1)} L${first.x.toFixed(1)} ${bottom.toFixed(1)} Z`,
      ticks: axis.ticks.map((value) => ({
        value,
        y: plot.y + (1 - (value - axis.min) / range) * plot.h,
        label: compactMoney(value, currency),
      })),
      xTicks,
      zero: axis.min <= 0 && axis.max >= 0 ? plot.y + (1 - (0 - axis.min) / range) * plot.h : null,
      low: lowPt,
      end: last,
      points: result.points.map((p, i) => ({
        day: p.day,
        date: p.date,
        x: simPts[i]?.x ?? plot.x,
        ySim: simPts[i]?.y ?? plot.y,
        yBase: basePts[i]?.y ?? plot.y,
        sim: p.balanceMinor,
        base: p.baseMinor,
      })),
    };
  }

  const hoverIndex = chart && hover != null ? Math.min(chart.points.length - 1, Math.max(0, hover)) : null;
  const hp = chart && hoverIndex != null ? chart.points[hoverIndex] : null;
  const delta = hp ? hp.sim - hp.base : 0;
  const deltaText = hp ? `${delta >= 0 ? '+' : '-'}${money(Math.abs(delta), currency)}` : '';

  const pickHover = (event: PointerEvent<HTMLDivElement>) => {
    const svg = svgRef.current;
    if (!svg || !chart) return;
    const r = svg.getBoundingClientRect();
    if (!r.width) return;
    const x = ((event.clientX - r.left) / r.width) * W;
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < chart.points.length; i += 1) {
      const dist = Math.abs((chart.points[i]?.x ?? 0) - x);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    }
    setHover(best);
  };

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
  const chartAria = chart && result
    ? `Cash projection over ${result.horizon} days. Baseline low ${money(result.baseLowMinor)}, what-if low ${money(result.lowMinor)}, ends ${money(result.endMinor)}. ${runway}.`
    : 'Cash projection loading.';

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
        <div className="lab-chart-wrap" ref={wrapRef}>
          <div className="lab-chart-head">
            <span className="lab-chart-title">Cash projection</span>
            <ul className="lab-legend">
              <li><i className="lab-swatch is-sim" aria-hidden="true" />What-if</li>
              <li><i className="lab-swatch is-base" aria-hidden="true" />Baseline</li>
            </ul>
          </div>
          <div
            className="lab-chart-stage"
            onPointerMove={pickHover}
            onPointerDown={pickHover}
            onPointerLeave={(e) => {
              if (e.pointerType !== 'touch') setHover(null);
            }}
            onPointerCancel={() => setHover(null)}
          >
            {chart && result ? (
              <>
                <svg
                  ref={svgRef}
                  className="lab-chart"
                  viewBox={`0 0 ${W} ${H}`}
                  width={W}
                  height={H}
                  role="img"
                  aria-label={chartAria}
                >
                  <defs>
                    <linearGradient id={`lab-area-${uid}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--gold-hi)" stopOpacity="0.30" />
                      <stop offset="68%" stopColor="var(--brand-gold)" stopOpacity="0.07" />
                      <stop offset="100%" stopColor="var(--brand-gold)" stopOpacity="0" />
                    </linearGradient>
                    <linearGradient id={`lab-line-${uid}`} x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="var(--gold-hi)" />
                      <stop offset="100%" stopColor="var(--metal-hi, var(--gold-hi))" />
                    </linearGradient>
                  </defs>
                  <g aria-hidden="true">
                    {chart.ticks.map((t) => (
                      <g key={t.value}>
                        <line className="lab-grid-line" x1={plot.x} x2={plot.x + plot.w} y1={t.y} y2={t.y} />
                        <text className="lab-axis-text" x={plot.x - 9} y={t.y + 3.6} textAnchor="end">{t.label}</text>
                      </g>
                    ))}
                    {chart.xTicks.map((t, i) => (
                      <text key={i} className="lab-axis-text" x={t.x} y={H - 9} textAnchor={t.anchor}>{t.label}</text>
                    ))}
                  </g>
                  {chart.zero != null ? (
                    <line className="lab-zero" x1={plot.x} x2={plot.x + plot.w} y1={chart.zero} y2={chart.zero} />
                  ) : null}
                  <path className="lab-area" d={chart.area} fill={`url(#lab-area-${uid})`} />
                  <path className="lab-base-line" d={chart.base} />
                  <path className="lab-sim-line" d={chart.sim} stroke={`url(#lab-line-${uid})`} pathLength={1} />
                  <g aria-hidden="true">
                    <circle className="lab-low-halo" cx={chart.low.x} cy={chart.low.y} r={9} />
                    <circle className="lab-low-dot" cx={chart.low.x} cy={chart.low.y} r={4.4} />
                    {Math.hypot(chart.end.x - chart.low.x, chart.end.y - chart.low.y) > 6 ? (
                      <circle className="lab-end-dot" cx={chart.end.x} cy={chart.end.y} r={3.4} />
                    ) : null}
                  </g>
                  {hp ? (
                    <g aria-hidden="true">
                      <line className="lab-crosshair" x1={hp.x} x2={hp.x} y1={plot.y} y2={plot.y + plot.h} />
                      <circle className="lab-hover-base" cx={hp.x} cy={hp.yBase} r={3.2} />
                      <circle className="lab-hover-sim" cx={hp.x} cy={hp.ySim} r={4.4} />
                    </g>
                  ) : null}
                </svg>
                {hp ? (
                  <div
                    className="lab-tip"
                    data-side={W < 420 ? 'none' : hp.x > W * 0.58 ? 'left' : 'right'}
                    style={{ left: W < 420 ? '0%' : `${(hp.x / W) * 100}%` }}
                    role="status"
                  >
                    <p className="lab-tip-date">{hp.day === 0 ? 'Today' : shortDate(hp.date)} · Day {hp.day}</p>
                    <dl className="lab-tip-rows">
                      <div><dt><i className="lab-swatch is-sim" aria-hidden="true" />What-if</dt><dd>{money(hp.sim, currency)}</dd></div>
                      <div><dt><i className="lab-swatch is-base" aria-hidden="true" />Baseline</dt><dd>{money(hp.base, currency)}</dd></div>
                      <div><dt>Difference</dt><dd className={delta > 0 ? 'is-pos' : delta < 0 ? 'is-neg' : undefined}>{deltaText}</dd></div>
                    </dl>
                  </div>
                ) : null}
              </>
            ) : (
              <p className="lab-loading" role="status">Loading the sample…</p>
            )}
          </div>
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
