import { curveMonotoneX } from '@visx/curve';
import { scaleBand, scaleLinear } from '@visx/scale';
import { Area, LinePath } from '@visx/shape';
import { useId, useMemo, useState } from 'react';
import './styles/insights.css';
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import type { PatternCategory, PatternDay, SpendingPatterns } from '../api.js';
import { categoryMeta } from './categories.js';
import { ChartGrid, ChartXAxis, ChartYAxis } from './charts/ChartAxes.js';
import {
  ChartDataTable,
  ChartFrame,
  ChartLegend,
  ChartReadout,
  ChartTooltip,
} from './charts/Charts.js';
import type { LegendItem, TooltipRow } from './charts/Charts.js';
import {
  bandIndex,
  compactMoney,
  divergingExtent,
  histogramBins,
  longDate,
  monthTicks,
  nextIndex,
  pointIndex,
  projectionAt,
  quantile,
  roundedTopRect,
  shortDate,
  signedLabel,
  tickIndexes,
} from './charts/chart-math.js';
import { useChartWidth } from './charts/useChartWidth.js';
import { money } from './format.js';
import { categoryMovers, cumulativeMonth, rollingAverage } from './pattern-insights.js';

/** Stagger index for the CSS entrance (--i), read by .cx-rise. */
const stagger = (i: number) => ({ '--i': i }) as CSSProperties;

function dayLabel(date: string): string {
  return new Date(`${date}T00:00:00`).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

function compactBox(width: number, tall: number, short: number) {
  const compact = width < 520;
  return {
    height: compact ? short : tall,
    left: compact ? 42 : 52,
    right: compact ? 14 : 22,
    top: 20,
    bottom: 30,
  };
}

/* ------------------------------------------------------------------------------------------
   Month to date: cumulative spend, dashed projection to month end, previous-30-day reference.
   ------------------------------------------------------------------------------------------ */

/** Month-to-date cumulative spend with the straight-line projection to month end. */
export function MonthPaceChart({
  days,
  month,
  previous30Minor,
  asOf,
}: {
  days: PatternDay[];
  month: SpendingPatterns['month'];
  previous30Minor: number;
  /** Freshness stamp, e.g. asOfLabel(patterns.generatedAt). Defaults to the last logged day. */
  asOf?: string;
}) {
  const m = cumulativeMonth(days, month);
  if (m.points.length === 0) return null;
  return <MonthPaceInner m={m} month={month} previous30Minor={previous30Minor} asOf={asOf} />;
}

function MonthPaceInner({
  m,
  month,
  previous30Minor,
  asOf,
}: {
  m: ReturnType<typeof cumulativeMonth>;
  month: SpendingPatterns['month'];
  previous30Minor: number;
  asOf?: string;
}) {
  const uid = useId().replace(/:/g, '');
  const [ref, width] = useChartWidth<HTMLDivElement>();
  const [activeDay, setActiveDay] = useState<number | null>(null);

  const count = month.daysInMonth;
  const lastPoint = m.points[m.points.length - 1]!;
  const lastDay = lastPoint.day;
  const box = compactBox(width, 270, 230);
  const innerW = Math.max(40, width - box.left - box.right);
  const innerH = box.height - box.top - box.bottom;

  const series = useMemo(() => {
    const out: { day: number; value: number }[] = [];
    let running = 0;
    for (let day = 1; day <= lastDay; day += 1) {
      const point = m.points.find((p) => p.day === day);
      if (point) running = point.cumulativeMinor;
      out.push({ day, value: running });
    }
    return out;
  }, [m.points, lastDay]);

  const xScale = useMemo(
    () => scaleLinear<number>({ domain: [1, Math.max(2, count)], range: [0, innerW] }),
    [count, innerW],
  );
  const yScale = useMemo(
    () =>
      scaleLinear<number>({
        domain: [0, Math.max(m.projectedMinor, previous30Minor, lastPoint.cumulativeMinor, 100) * 1.06],
        range: [innerH, 0],
        nice: true,
      }),
    [m.projectedMinor, previous30Minor, lastPoint.cumulativeMinor, innerH],
  );

  const showsRef = previous30Minor > 0;
  const lastX = xScale(lastDay);
  const lastY = yScale(lastPoint.cumulativeMinor);
  const projX = xScale(count);
  const projY = yScale(m.projectedMinor);
  const refY = yScale(previous30Minor);
  const gradient = `cx-mp-${uid}`;

  const valueAt = (day: number) =>
    day <= lastDay ? series[day - 1]!.value : projectionAt(day, lastDay, lastPoint.cumulativeMinor, count, m.projectedMinor);
  const dateOf = (day: number) => `${month.start.slice(0, 8)}${String(day).padStart(2, '0')}`;

  const staticLayer = useMemo(
    () => (
      <g transform={`translate(${box.left} ${box.top})`}>
        <defs>
          <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--cx-series)" stopOpacity="0.34" />
            <stop offset="100%" stopColor="var(--cx-series)" stopOpacity="0.01" />
          </linearGradient>
        </defs>
        <ChartGrid yScale={yScale} width={innerW} height={innerH} numTicks={4} />
        <ChartYAxis scale={yScale} numTicks={4} tickFormat={((v: number) => compactMoney(v))} />
        <ChartXAxis
          scale={xScale}
          top={innerH}
          tickValues={monthTicks(count)}
          tickFormat={((d: number) => String(d))}
        />
        <g className="cx-fade">
          <Area
            data={series}
            x={(d) => xScale(d.day)}
            y0={() => innerH}
            y1={(d) => yScale(d.value)}
            curve={curveMonotoneX}
            fill={`url(#${gradient})`}
          />
        </g>
        {showsRef ? (
          <g aria-hidden="true">
            <line className="cx-line-ref" x1={0} x2={innerW} y1={refY} y2={refY} />
            <text
              className="cx-label-muted"
              x={innerW}
              y={refY < 14 ? refY + 15 : refY - 7}
              textAnchor="end"
            >
              Previous 30 days {money(previous30Minor)}
            </text>
          </g>
        ) : null}
        <LinePath
          data={series}
          x={(d) => xScale(d.day)}
          y={(d) => yScale(d.value)}
          curve={curveMonotoneX}
          className="cx-line cx-draw"
          pathLength={1}
        />
        {lastDay < count ? (
          <line className="cx-line-dash" x1={lastX} y1={lastY} x2={projX} y2={projY} />
        ) : null}
        <g aria-hidden="true">
          <line className="cx-today" x1={lastX} x2={lastX} y1={lastY + 6} y2={innerH} />
          {width >= 520 ? (
            <text className="cx-label-muted" x={lastX} y={innerH - 6} textAnchor={lastX > innerW - 36 ? 'end' : 'middle'} dx={lastX > innerW - 36 ? -5 : 0}>
              Today
            </text>
          ) : null}
          <circle className="cx-pt-solid" cx={lastX} cy={lastY} r={4.5} />
          <circle className="cx-pt-ring cx-pulse" cx={lastX} cy={lastY} r={5} />
          <text
            className="cx-label"
            x={lastX - 10}
            y={lastY > 30 ? lastY - 10 : lastY + 18}
            textAnchor="end"
          >
            {money(lastPoint.cumulativeMinor)}
          </text>
          {lastDay < count ? (
            <>
              <circle className="cx-pt" cx={projX} cy={projY} r={4} />
              <text
                className="cx-label-series"
                x={projX}
                y={projY < 16 ? projY + 18 : projY - 10}
                textAnchor="end"
              >
                {money(m.projectedMinor)} projected
              </text>
            </>
          ) : null}
        </g>
      </g>
    ),
    [width, box.left, box.top, gradient, yScale, xScale, innerW, innerH, count, series, showsRef, refY, previous30Minor, lastX, lastY, projX, projY, lastDay, lastPoint.cumulativeMinor, m.projectedMinor],
  );

  const day = activeDay === null ? null : Math.min(count, Math.max(1, activeDay));
  const valueText =
    day === null
      ? `Day ${lastDay}: ${money(lastPoint.cumulativeMinor)} so far; ${money(m.projectedMinor)} projected by day ${count}`
      : day <= lastDay
        ? `${longDate(dateOf(day))}: ${money(valueAt(day))} so far`
        : `${longDate(dateOf(day))}: ${money(valueAt(day))} projected`;

  function pick(e: ReactPointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    setActiveDay(pointIndex(e.clientX - rect.left - box.left, innerW, count) + 1);
  }

  function onKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    const next = nextIndex(e.key, (activeDay ?? lastDay) - 1, count);
    if (next === null) {
      if (e.key === 'Escape') setActiveDay(null);
      return;
    }
    e.preventDefault();
    setActiveDay(next + 1);
  }

  const rows: TooltipRow[] =
    day === null
      ? []
      : day <= lastDay
        ? [
            { label: 'Spent so far', value: money(valueAt(day)), swatch: 'line' },
            { label: 'That day', value: money(valueAt(day) - (day > 1 ? valueAt(day - 1) : 0)), tone: 'muted' },
            { label: `Projected by day ${count}`, value: money(m.projectedMinor), swatch: 'dash' },
          ]
        : [
            { label: 'Projected', value: money(valueAt(day)), swatch: 'dash' },
            ...(day < count
              ? [{ label: `By day ${count}`, value: money(m.projectedMinor), tone: 'muted' as const }]
              : []),
          ];

  const legend: LegendItem[] = [
    { id: 'spend', label: 'Spent so far', kind: 'area' },
    { id: 'proj', label: 'Projected to month end', kind: 'dash' },
    ...(showsRef ? [{ id: 'ref', label: 'Previous 30 days', kind: 'dash' as const, color: 'var(--muted)' }] : []),
  ];

  return (
    <ChartFrame
      eyebrow={`${month.label} · cumulative spend`}
      asOf={asOf ?? `through ${shortDate(lastPoint.date)}`}
      headline={
        <>
          <span className="fig-serif">{money(m.projectedMinor)}</span>
          <small>on pace · {money(m.paceMinorPerDay)} a day so far</small>
        </>
      }
      legend={<ChartLegend items={legend} label="Chart legend" />}
      footnote={
        <>
          <strong>On pace for {money(m.projectedMinor)}</strong>
          {` · ${money(m.paceMinorPerDay)} a day so far. Day ${lastDay} of ${count}; the dashed line is a straight-line projection at the current pace.`}
        </>
      }
    >
      <div
        ref={ref}
        className="cx-stage"
        role="slider"
        tabIndex={0}
        aria-label={`Spending so far in ${month.label}: choose a day`}
        aria-valuemin={1}
        aria-valuemax={count}
        aria-valuenow={day ?? lastDay}
        aria-valuetext={valueText}
        style={{ height: box.height }}
        onPointerMove={pick}
        onPointerDown={pick}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse') setActiveDay(null);
        }}
        onBlur={() => setActiveDay(null)}
        onKeyDown={onKeyDown}
      >
        <svg width={width} height={box.height} role="presentation" aria-hidden="true">
          {staticLayer}
          {day !== null ? (
            <g transform={`translate(${box.left} ${box.top})`}>
              <line className="cx-crosshair" x1={xScale(day)} x2={xScale(day)} y1={0} y2={innerH} />
              <circle className={day <= lastDay ? 'cx-pt' : 'cx-pt cx-pt-proj'} cx={xScale(day)} cy={yScale(valueAt(day))} r={5} />
            </g>
          ) : null}
        </svg>
        {day !== null ? (
          <ChartTooltip x={box.left + xScale(day)} y={box.top} width={width} title={longDate(dateOf(day))} rows={rows} />
        ) : null}
      </div>
      <p className="sr-only">
        {`Spending so far in ${month.label}: ${money(lastPoint.cumulativeMinor)}. On pace for ${money(m.projectedMinor)} by day ${count}.`}
      </p>
      <ChartDataTable
        caption={`Cumulative spending in ${month.label}`}
        columns={['Day', 'Spent so far']}
        rows={series.filter((s) => s.day === 1 || s.day % 5 === 0 || s.day === lastDay).map((s) => [`Day ${s.day}`, money(s.value)])}
      />
    </ChartFrame>
  );
}

/* ------------------------------------------------------------------------------------------
   Category movers: diverging bars, change in spend against the previous 30 days.
   ------------------------------------------------------------------------------------------ */

/** The six biggest category swings over the last 30 days as diverging bars. */
export function CategoryMoversChart({ categories }: { categories: PatternCategory[] }) {
  const movers = categoryMovers(categories).slice(0, 6);
  if (movers.length === 0) {
    return <p className="hint">No changes from the previous 30 days yet.</p>;
  }

  const extent = divergingExtent(movers.map((m) => m.changeMinor));
  const legend: LegendItem[] = [
    { id: 'up', label: 'Spending up', kind: 'up', color: 'var(--neg)' },
    { id: 'down', label: 'Spending down', kind: 'down', color: 'var(--pos)' },
  ];

  return (
    <ChartFrame
      eyebrow="Category movers · vs previous 30 days"
      legend={<ChartLegend items={legend} label="Chart legend" />}
      className="cx-movers-frame"
    >
      <ul className="movers" aria-label="Biggest changes from the previous 30 days">
        {movers.map((m) => {
          const meta = categoryMeta(m.category);
          const up = m.changeMinor > 0;
          const width = Math.max(1.5, (Math.abs(m.changeMinor) / extent) * 50);
          return (
            <li
              key={m.category}
              className={`mover ${up ? 'is-up' : 'is-down'}`}
              aria-label={`${meta.label}: ${up ? 'up' : 'down'} ${money(Math.abs(m.changeMinor))} from the previous 30 days`}
            >
              <span className="mover-name">
                <span className="cat-dot" style={{ background: meta.color }} />
                {meta.label}
              </span>
              <span className="mover-track">
                <span className="mover-bar cx-grow" style={{ width: `${width}%` }} />
              </span>
              <span className="mover-value fig">
                <span aria-hidden="true" className="mover-glyph">{up ? '▲' : '▼'}</span>
                {`${up ? '+' : '−'}${money(Math.abs(m.changeMinor))}`}
                {m.changePct !== null ? (
                  <span className="mover-pct">
                    {` ${m.changePct > 0 ? '+' : m.changePct < 0 ? '−' : ''}${Math.abs(m.changePct)}%`}
                  </span>
                ) : null}
              </span>
            </li>
          );
        })}
      </ul>
      <div className="movers-axis fig" aria-hidden="true">
        <span />
        <span className="movers-axis-scale">
          <span>{`−${compactMoney(extent)}`}</span>
          <span>{compactMoney(0)}</span>
          <span>{`+${compactMoney(extent)}`}</span>
        </span>
        <span />
      </div>
    </ChartFrame>
  );
}

/* ------------------------------------------------------------------------------------------
   Daily spend: columns, a smooth 7-day average, and a keyboard-scrubbable readout.
   ------------------------------------------------------------------------------------------ */

/** Last 30 days of spend as columns with the 7-day average drawn across them. */
export function DailyTrendChart({ days, asOf }: { days: PatternDay[]; asOf?: string }) {
  const rows = useMemo(() => rollingAverage(days, 7).slice(-30), [days]);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [ref, width] = useChartWidth<HTMLDivElement>();
  const uid = useId().replace(/:/g, '');
  if (rows.length === 0) return null;

  const found = selectedDate === null ? -1 : rows.findIndex((r) => r.date === selectedDate);
  const active = found === -1 ? rows.length - 1 : found;
  const row = rows[active]!;
  const label = dayLabel(row.date);

  const first = rows[0]!;
  const latest = rows[rows.length - 1]!;
  const diff = latest.averageMinor - first.averageMinor;
  const direction = diff > 0 ? 'up' : diff < 0 ? 'down' : 'steady';
  const takeaway =
    direction === 'steady'
      ? 'Your 7-day average is steady.'
      : `Your 7-day average is ${direction} ${money(Math.abs(diff))} over ${rows.length} days.`;
  const chartLabel = `Daily spending for the last ${rows.length} days with a 7-day average line.`;
  const readout = `${label} · ${money(row.spendMinor)} · 7-day avg ${money(row.averageMinor)}`;

  const box = { ...compactBox(width, 250, 210), left: width < 520 ? 40 : 50, right: 8, top: 24 };
  const innerW = Math.max(40, width - box.left - box.right);
  const innerH = box.height - box.top - box.bottom;
  const top = Math.max(...rows.map((r) => Math.max(r.spendMinor, r.averageMinor)), 100);
  const xScale = scaleBand<string>({ domain: rows.map((r) => r.date), range: [0, innerW], padding: 0.22 });
  const yScale = scaleLinear<number>({ domain: [0, top * 1.08], range: [innerH, 0], nice: true });
  const bw = xScale.bandwidth();
  const radius = Math.min(5, bw / 2);
  const maxRow = rows.reduce((best, r) => (r.spendMinor > best.spendMinor ? r : best), rows[0]!);
  const center = (date: string) => (xScale(date) ?? 0) + bw / 2;
  const delta = row.spendMinor - row.averageMinor;

  function pick(index: number) {
    setSelectedDate(rows[index]!.date);
  }

  function handleKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    const next = nextIndex(e.key, active, rows.length);
    if (next === null) return;
    e.preventDefault();
    pick(next);
  }

  function handlePointer(e: ReactPointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    pick(bandIndex(e.clientX - rect.left - box.left, innerW, rows.length));
  }

  const legend: LegendItem[] = [
    { id: 'day', label: 'Daily spend', kind: 'bar', color: 'color-mix(in srgb, var(--ink) 45%, transparent)' },
    { id: 'avg', label: '7-day average', kind: 'line' },
    { id: 'pk', label: 'Selected day', kind: 'bar', color: 'var(--gold-hi)' },
  ];

  const activeX = xScale(row.date) ?? 0;
  const tickDates = tickIndexes(rows.length, width < 520 ? 4 : 6).map((i) => rows[i]!.date);

  return (
    <ChartFrame
      eyebrow={`Daily spend · last ${rows.length} days`}
      asOf={asOf ?? `through ${shortDate(latest.date)}`}
      legend={<ChartLegend items={legend} label="Chart legend" />}
      footnote={
        <>
          <span className="sr-only">{chartLabel} </span>
          {takeaway}
        </>
      }
    >
      <ChartReadout
        eyebrow={label}
        figure={money(row.spendMinor)}
        parts={[
          { label: '7-day avg', value: money(row.averageMinor) },
          {
            label: 'vs avg',
            value: signedLabel(delta, money(Math.abs(delta))),
            tone: delta > 0 ? 'neg' : delta < 0 ? 'pos' : 'muted',
          },
        ]}
      />
      <div
        ref={ref}
        className="cx-stage pchart-scrub"
        role="slider"
        tabIndex={0}
        aria-label="Day by day: choose a day"
        aria-valuemin={1}
        aria-valuemax={rows.length}
        aria-valuenow={active + 1}
        aria-valuetext={readout}
        style={{ height: box.height }}
        onKeyDown={handleKeyDown}
        onPointerDown={handlePointer}
        onPointerMove={handlePointer}
      >
        <svg width={width} height={box.height} role="presentation" aria-hidden="true">
          <defs>
            <linearGradient id={`cx-bar-${uid}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--ink)" stopOpacity="0.46" />
              <stop offset="100%" stopColor="var(--ink)" stopOpacity="0.1" />
            </linearGradient>
            <linearGradient id={`cx-barhi-${uid}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--gold-hi)" />
              <stop offset="100%" stopColor="var(--gold-lo)" />
            </linearGradient>
          </defs>
          <g transform={`translate(${box.left} ${box.top})`}>
            <ChartGrid yScale={yScale} width={innerW} height={innerH} numTicks={4} />
            <ChartYAxis scale={yScale} numTicks={4} tickFormat={((v: number) => compactMoney(v))} />
            <ChartXAxis
              scale={xScale}
              top={innerH}
              tickValues={tickDates}
              tickFormat={((d: string) => shortDate(d))}
            />
            <rect className="cx-col-hi" x={activeX - (xScale.step() - bw) / 2} y={0} width={xScale.step()} height={innerH} />
            {rows.map((r, i) => {
              const x = xScale(r.date) ?? 0;
              const y = yScale(r.spendMinor);
              const h = innerH - y;
              const isActive = i === active;
              if (r.spendMinor <= 0) {
                return <rect key={r.date} className={isActive ? 'cx-bar-zero is-active' : 'cx-bar-zero'} x={x} y={innerH - 2} width={bw} height={2} rx={1} />;
              }
              return (
                <path
                  key={r.date}
                  className={`cx-bar cx-rise${isActive ? ' is-active' : ''}${r === maxRow ? ' is-peak' : ''}`}
                  style={stagger(i)}
                  d={roundedTopRect(x, y, bw, h, radius)}
                  fill={isActive ? `url(#cx-barhi-${uid})` : `url(#cx-bar-${uid})`}
                />
              );
            })}
            <LinePath
              data={rows}
              x={(r) => center(r.date)}
              y={(r) => yScale(r.averageMinor)}
              curve={curveMonotoneX}
              className="cx-line-halo"
            />
            <LinePath
              data={rows}
              x={(r) => center(r.date)}
              y={(r) => yScale(r.averageMinor)}
              curve={curveMonotoneX}
              className="cx-line cx-draw"
              pathLength={1}
            />
            <circle className="cx-pt" cx={center(row.date)} cy={yScale(row.averageMinor)} r={4} />
            {maxRow !== row && maxRow.spendMinor > 0 ? (
              <text
                className="cx-label-series"
                x={Math.min(innerW - 4, Math.max(4, center(maxRow.date)))}
                y={yScale(maxRow.spendMinor) - 7}
                textAnchor={center(maxRow.date) > innerW - 40 ? 'end' : center(maxRow.date) < 40 ? 'start' : 'middle'}
              >
                Peak {compactMoney(maxRow.spendMinor)}
              </text>
            ) : null}
          </g>
        </svg>
      </div>
      <ChartDataTable
        caption={chartLabel}
        columns={['Day', 'Spent', '7-day average']}
        rows={rows.map((r) => [dayLabel(r.date), money(r.spendMinor), money(r.averageMinor)])}
      />
    </ChartFrame>
  );
}

/* ------------------------------------------------------------------------------------------
   Spend distribution: how big a logged day usually runs.
   ------------------------------------------------------------------------------------------ */

/** Histogram of daily spend over the days that had spending, with median and mean marked. */
export function SpendDistributionChart({ days, asOf }: { days: PatternDay[]; asOf?: string }) {
  const spends = useMemo(() => days.filter((d) => d.spendMinor > 0).map((d) => d.spendMinor), [days]);
  const [ref, width] = useChartWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  if (spends.length < 5) return null;

  const sorted = [...spends].sort((a, b) => a - b);
  const bins = histogramBins(spends, 8);
  const median = quantile(sorted, 0.5);
  const mean = Math.round(spends.reduce((t, v) => t + v, 0) / spends.length);
  const p90 = quantile(sorted, 0.9);
  const zeroDays = days.filter((d) => d.spendMinor === 0).length;
  const end = bins[bins.length - 1]!.to;

  const box = { ...compactBox(width, 230, 200), left: width < 520 ? 30 : 36, top: 26 };
  const innerW = Math.max(40, width - box.left - box.right);
  const innerH = box.height - box.top - box.bottom;
  const peak = Math.max(...bins.map((b) => b.count));
  const xScale = scaleLinear<number>({ domain: [0, end], range: [0, innerW] });
  const yScale = scaleLinear<number>({ domain: [0, peak + 0.6], range: [innerH, 0], nice: true });
  const idx = active === null ? null : Math.min(bins.length - 1, Math.max(0, active));
  const bin = idx === null ? null : bins[idx]!;
  const edgeTicks = tickIndexes(bins.length + 1, width < 520 ? 4 : 6).map((i) => (i < bins.length ? bins[i]!.from : end));
  const tieMedian = Math.abs(xScale(median) - xScale(mean)) < 44;

  function pick(e: ReactPointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    setActive(bandIndex(e.clientX - rect.left - box.left, innerW, bins.length));
  }

  function onKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    const next = nextIndex(e.key, active ?? 0, bins.length, 3);
    if (next === null) {
      if (e.key === 'Escape') setActive(null);
      return;
    }
    e.preventDefault();
    setActive(next);
  }

  const range = (b: { from: number; to: number }) => `${money(b.from)} to ${money(b.to)}`;
  const valueText = bin
    ? `${range(bin)}: ${bin.count} ${bin.count === 1 ? 'day' : 'days'}`
    : `${spends.length} days with spending; median ${money(median)}, mean ${money(mean)}`;

  const legend: LegendItem[] = [
    { id: 'days', label: 'Days in range', kind: 'bar', color: 'var(--cx-series)' },
    { id: 'med', label: 'Median', kind: 'dash', color: 'var(--ink)' },
    { id: 'mean', label: 'Mean', kind: 'line', color: 'var(--ink)' },
  ];

  return (
    <ChartFrame
      eyebrow={`Distribution · ${spends.length} days with spending`}
      asOf={asOf}
      headline={
        <>
          <span className="fig-serif">{money(Math.round(median))}</span>
          <small>typical day (median) · mean {money(mean)} · 90% of days under {money(Math.round(p90))}</small>
        </>
      }
      legend={<ChartLegend items={legend} label="Chart legend" />}
      footnote={
        <>
          Each bar counts logged days whose total landed in that range.
          {zeroDays > 0 ? ` ${zeroDays} ${zeroDays === 1 ? 'day' : 'days'} with nothing logged are left out.` : ''}
          {mean > median * 1.25 ? ' A few big days pull the mean above the median.' : ''}
        </>
      }
    >
      <div
        ref={ref}
        className="cx-stage"
        role="slider"
        tabIndex={0}
        aria-label="Spend distribution: choose a range"
        aria-valuemin={0}
        aria-valuemax={bins.length - 1}
        aria-valuenow={idx ?? 0}
        aria-valuetext={valueText}
        style={{ height: box.height }}
        onPointerMove={pick}
        onPointerDown={pick}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse') setActive(null);
        }}
        onBlur={() => setActive(null)}
        onKeyDown={onKeyDown}
      >
        <svg width={width} height={box.height} role="presentation" aria-hidden="true">
          <g transform={`translate(${box.left} ${box.top})`}>
            <ChartGrid yScale={yScale} width={innerW} height={innerH} numTicks={3} />
            <ChartYAxis scale={yScale} numTicks={3} tickFormat={((v: number) => (Number.isInteger(v) ? String(v) : ''))} />
            <ChartXAxis
              scale={xScale}
              top={innerH}
              tickValues={edgeTicks}
              tickFormat={((v: number) => compactMoney(v))}
            />
            {bins.map((b, i) => {
              const x = xScale(b.from) + 1.5;
              const w = Math.max(1, xScale(b.to) - xScale(b.from) - 3);
              const y = yScale(b.count);
              return b.count > 0 ? (
                <path
                  key={b.from}
                  className={`cx-bin cx-rise${i === idx ? ' is-active' : ''}`}
                  style={stagger(i)}
                  d={roundedTopRect(x, y, w, innerH - y, Math.min(5, w / 2))}
                />
              ) : null;
            })}
            <line className="cx-stat-line is-median" x1={xScale(median)} x2={xScale(median)} y1={-6} y2={innerH} />
            <line className="cx-stat-line is-mean" x1={xScale(mean)} x2={xScale(mean)} y1={-6} y2={innerH} />
            {tieMedian ? (
              <text className="cx-label" x={Math.max(0, Math.min(xScale(median), xScale(mean)) - 2)} y={-10} textAnchor="start">
                Median {compactMoney(median)} · Mean {compactMoney(mean)}
              </text>
            ) : (
              <>
                <text className="cx-label" x={xScale(median)} y={-10} textAnchor={xScale(median) < 36 ? 'start' : 'middle'}>
                  Median {compactMoney(median)}
                </text>
                <text className="cx-label-series" x={xScale(mean)} y={-10} textAnchor={xScale(mean) > innerW - 36 ? 'end' : 'middle'}>
                  Mean {compactMoney(mean)}
                </text>
              </>
            )}
          </g>
        </svg>
        {bin ? (
          <ChartTooltip
            x={box.left + (xScale(bin.from) + xScale(bin.to)) / 2}
            y={box.top}
            width={width}
            title={range(bin)}
            rows={[
              { label: 'Days', value: String(bin.count), swatch: 'bar' },
              { label: 'Share of days', value: `${Math.round((bin.count / spends.length) * 100)}%`, tone: 'muted' },
            ]}
          />
        ) : null}
      </div>
      <ChartDataTable
        caption="Number of days by daily spend range"
        columns={['Spend range', 'Days']}
        rows={bins.map((b) => [range(b), b.count])}
      />
    </ChartFrame>
  );
}

/* ------------------------------------------------------------------------------------------
   Category share strip: one bar, the 30-day total split by category.
   ------------------------------------------------------------------------------------------ */

/** A single 100% bar of the last 30 days by category. Direct labels on the big slices. */
export function CategoryShareStrip({ categories }: { categories: PatternCategory[] }) {
  const parts = categories.filter((c) => c.totalMinor > 0);
  const total = parts.reduce((t, c) => t + c.totalMinor, 0);
  if (parts.length < 2 || total <= 0) return null;
  const summary = parts.map((c) => `${categoryMeta(c.category).label} ${c.sharePct}%`).join(', ');

  return (
    <div className="share-strip">
      <p className="share-title eyebrow-mono">Share of the last 30 days · {money(total)}</p>
      <div className="share-bar" role="img" aria-label={`Share of spending by category: ${summary}`}>
        {parts.map((c, i) => (
          <span
            key={c.category}
            className={`share-seg${i % 2 === 1 ? ' is-alt' : ''}`}
            style={{ flexGrow: c.totalMinor, background: categoryMeta(c.category).color }}
            title={`${categoryMeta(c.category).label}: ${money(c.totalMinor)} (${c.sharePct}%)`}
          />
        ))}
      </div>
      <div className="share-labels fig" aria-hidden="true">
        {parts.map((c) => {
          const wide = (c.totalMinor / total) * 100 >= 11;
          return (
            <span key={c.category} style={{ flexGrow: c.totalMinor }} className={wide ? 'is-wide' : undefined}>
              {wide ? `${categoryMeta(c.category).label} ${c.sharePct}%` : ''}
            </span>
          );
        })}
      </div>
    </div>
  );
}
