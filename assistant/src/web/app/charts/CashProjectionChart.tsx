import { curveMonotoneX } from '@visx/curve';
import { scaleLinear } from '@visx/scale';
import { Area, LinePath } from '@visx/shape';
import { memo, useId, useMemo, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import type { CashForecast } from '../../api.js';
import { money } from '../format.js';
import { ChartDataTable, ChartLegend, ChartTooltip } from './Charts.js';
import type { LegendItem, TooltipRow } from './Charts.js';
import { ChartGrid, ChartXAxis, ChartYAxis } from './ChartAxes.js';
import {
  compactMoney,
  dayTicks,
  firstNegative,
  longDate,
  nextIndex,
  pointIndex,
  shortDate,
  signedLabel,
} from './chart-math.js';
import { useChartWidth } from './useChartWidth.js';

/* Cash projection. The ledger forecast returns ONE scenario (daily balance points plus the
   planned income and recurring charges it was built from), not a distribution. So this draws
   a single projected line with runway markers and does not fake confidence bands. */

interface Plot {
  width: number;
  height: number;
  left: number;
  top: number;
  innerW: number;
  innerH: number;
}

interface CashEvent {
  day: number;
  kind: 'in' | 'out';
  who: string;
  amountMinor: number;
}

function usePlot(width: number): Plot {
  return useMemo(() => {
    const compact = width < 520;
    const height = compact ? 250 : 300;
    const left = compact ? 44 : 56;
    const right = compact ? 22 : 30;
    const top = 26;
    const bottom = 52;
    return { width, height, left, top, innerW: Math.max(40, width - left - right), innerH: height - top - bottom };
  }, [width]);
}

const StaticLayer = memo(function StaticLayer({
  plot,
  shown,
  xScale,
  yScale,
  currency,
  events,
  runway,
  labelFor,
  ids,
}: {
  plot: Plot;
  shown: CashForecast['points'];
  xScale: ReturnType<typeof scaleLinear<number>>;
  yScale: ReturnType<typeof scaleLinear<number>>;
  currency: string;
  events: CashEvent[];
  runway: CashForecast['points'][number] | null;
  labelFor: (day: number) => string;
  ids: { up: string; down: string; hatch: string; clipAbove: string; clipBelow: string };
}) {
  const { innerW, innerH } = plot;
  const first = shown[0]!;
  const last = shown[shown.length - 1]!;
  const zeroY = yScale(0);
  const x = (d: { day: number }) => xScale(d.day);
  const y = (d: { balanceMinor: number }) => yScale(d.balanceMinor);
  const hasNegative = shown.some((p) => p.balanceMinor < 0);

  let low = shown[0]!;
  for (const p of shown) if (p.balanceMinor < low.balanceMinor) low = p;
  const showLow = low.day !== first.day && low.day !== last.day;

  const endY = y(last);
  const endAbove = endY > 34;
  const startY = y(first);
  // Sits under the point: a balance that falls from today would run through a label placed above it.
  const startAbove = startY > innerH - 22;
  const lowY = y(low);
  const lowBelow = lowY < innerH - 26;

  return (
    <g transform={`translate(${plot.left} ${plot.top})`}>
      <defs>
        <linearGradient id={ids.up} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2={zeroY}>
          <stop offset="0%" stopColor="var(--cx-series)" stopOpacity="0.34" />
          <stop offset="100%" stopColor="var(--cx-series)" stopOpacity="0.02" />
        </linearGradient>
        <linearGradient id={ids.down} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={zeroY} y2={innerH}>
          <stop offset="0%" stopColor="var(--neg)" stopOpacity="0.02" />
          <stop offset="100%" stopColor="var(--neg)" stopOpacity="0.3" />
        </linearGradient>
        <pattern id={ids.hatch} patternUnits="userSpaceOnUse" width="7" height="7" patternTransform="rotate(45)">
          <line className="cx-hatch-line" x1="0" y1="0" x2="0" y2="7" />
        </pattern>
        <clipPath id={ids.clipAbove}>
          <rect x={0} y={-4} width={innerW} height={Math.max(0, zeroY + 4)} />
        </clipPath>
        <clipPath id={ids.clipBelow}>
          <rect x={0} y={zeroY} width={innerW} height={Math.max(0, innerH - zeroY + 4)} />
        </clipPath>
      </defs>

      <ChartGrid yScale={yScale} width={innerW} height={innerH} numTicks={5} />

      {hasNegative ? (
        <g aria-hidden="true">
          <rect x={0} y={zeroY} width={innerW} height={Math.max(0, innerH - zeroY)} fill={`url(#${ids.hatch})`} />
          <text className="cx-label-neg" x={6} y={Math.min(innerH - 6, zeroY + 14)}>
            Below {compactMoney(0, currency)}
          </text>
        </g>
      ) : null}

      <line className="cx-zero" x1={0} x2={innerW} y1={zeroY} y2={zeroY} />

      <g className="cx-fade">
        <Area
          data={shown}
          x={x}
          y0={() => zeroY}
          y1={y}
          curve={curveMonotoneX}
          fill={`url(#${ids.up})`}
          clipPath={`url(#${ids.clipAbove})`}
        />
        {hasNegative ? (
          <Area
            data={shown}
            x={x}
            y0={() => zeroY}
            y1={y}
            curve={curveMonotoneX}
            fill={`url(#${ids.down})`}
            clipPath={`url(#${ids.clipBelow})`}
          />
        ) : null}
      </g>

      {runway ? (
        <g aria-hidden="true">
          <line className="cx-runway" x1={xScale(runway.day)} x2={xScale(runway.day)} y1={0} y2={innerH} />
          <text
            className="cx-label-neg"
            x={xScale(runway.day) + (xScale(runway.day) > innerW * 0.6 ? -6 : 6)}
            y={10}
            textAnchor={xScale(runway.day) > innerW * 0.6 ? 'end' : 'start'}
          >
            Below {compactMoney(0, currency)} {shortDate(runway.date)}
          </text>
        </g>
      ) : null}

      <LinePath
        data={shown}
        x={x}
        y={y}
        curve={curveMonotoneX}
        className="cx-line cx-draw"
        pathLength={1}
      />

      <ChartYAxis scale={yScale} tickFormat={((v: number) => compactMoney(v, currency))} numTicks={5} />
      <ChartXAxis
        scale={xScale}
        top={innerH}
        tickValues={dayTicks(last.day).filter((d) => d >= first.day && d <= last.day)}
        tickFormat={((d: number) => labelFor(d))}
      />

      {events.length > 0 ? (
        <g aria-hidden="true" transform={`translate(0 ${innerH + 38})`}>
          {events.map((ev, i) =>
            ev.kind === 'in' ? (
              <path
                key={`i${i}`}
                className="cx-mark-up"
                d={`M${xScale(ev.day)} 0L${xScale(ev.day) + 4.5} 8H${xScale(ev.day) - 4.5}Z`}
              />
            ) : (
              <path
                key={`o${i}`}
                className="cx-mark-down"
                d={`M${xScale(ev.day) - 4.5} 0H${xScale(ev.day) + 4.5}L${xScale(ev.day)} 8Z`}
              />
            ),
          )}
        </g>
      ) : null}

      {showLow ? (
        <g aria-hidden="true">
          <circle className={low.balanceMinor < 0 ? 'cx-pt-neg' : 'cx-pt'} cx={x(low)} cy={lowY} r={4} />
          <text
            className={low.balanceMinor < 0 ? 'cx-label-neg' : 'cx-label-muted'}
            x={Math.min(innerW - 4, Math.max(4, x(low)))}
            y={lowBelow ? lowY + 17 : lowY - 10}
            textAnchor={x(low) < 40 ? 'start' : x(low) > innerW - 40 ? 'end' : 'middle'}
          >
            Low {money(low.balanceMinor, currency)}
          </text>
        </g>
      ) : null}

      <g aria-hidden="true">
        <circle className="cx-pt-solid" cx={x(first)} cy={startY} r={4} />
        <text className="cx-label-muted" x={x(first) + 2} y={startAbove ? startY - 10 : startY + 18} textAnchor="start">
          Today {money(first.balanceMinor, currency)}
        </text>
        <line className="cx-cap" x1={x(last)} x2={x(last)} y1={endY - 9} y2={endY + 9} />
        <circle className="cx-pt-solid" cx={x(last)} cy={endY} r={4.5} />
        <circle className="cx-pt-ring cx-pulse" cx={x(last)} cy={endY} r={5} />
        <text
          className={last.balanceMinor < 0 ? 'cx-label-neg' : 'cx-label'}
          x={x(last) - 8}
          y={endAbove ? endY - 12 : endY + 20}
          textAnchor="end"
        >
          {money(last.balanceMinor, currency)}
        </text>
      </g>
    </g>
  );
});

export function CashProjectionChart({
  forecast,
  horizon,
  asOf,
}: {
  forecast: CashForecast;
  horizon: number;
  /** Freshness stamp is rendered by the frame; kept here only for the spoken summary. */
  asOf?: string;
}) {
  const { currency } = forecast;
  const uid = useId().replace(/:/g, '');
  const ids = useMemo(
    () => ({
      up: `cx-up-${uid}`,
      down: `cx-down-${uid}`,
      hatch: `cx-hatch-${uid}`,
      clipAbove: `cx-ca-${uid}`,
      clipBelow: `cx-cb-${uid}`,
    }),
    [uid],
  );
  const shown = useMemo(() => forecast.points.filter((p) => p.day <= horizon), [forecast.points, horizon]);
  const [ref, width] = useChartWidth<HTMLDivElement>();
  const plot = usePlot(width);
  const [active, setActive] = useState<number | null>(null);

  const geo = useMemo(() => {
    if (shown.length < 2) return null;
    const balances = shown.map((p) => p.balanceMinor);
    const lo = Math.min(0, ...balances);
    const hi = Math.max(0, ...balances);
    const span = hi - lo || 10_000;
    const xScale = scaleLinear<number>({ domain: [shown[0]!.day, shown[shown.length - 1]!.day], range: [0, plot.innerW] });
    const yScale = scaleLinear<number>({
      domain: [lo < 0 ? lo - span * 0.06 : 0, hi + span * 0.1],
      range: [plot.innerH, 0],
      nice: true,
    });
    const dayByDate = new Map(shown.map((p) => [p.date.slice(0, 10), p.day] as const));
    const events: CashEvent[] = [];
    for (const inc of forecast.plannedIncome) {
      const day = dayByDate.get(inc.date.slice(0, 10));
      if (day !== undefined && day > 0) events.push({ day, kind: 'in', who: inc.merchant, amountMinor: inc.amountMinor });
    }
    for (const out of forecast.recurringOutflows) {
      const day = dayByDate.get(out.nextDate.slice(0, 10));
      if (day !== undefined && day > 0) events.push({ day, kind: 'out', who: out.merchant, amountMinor: out.amountMinor });
    }
    const dateByDay = new Map(shown.map((p) => [p.day, p.date] as const));
    const labelFor = (d: number) => (d === 0 ? 'Today' : shortDate(dateByDay.get(d) ?? ''));
    return { xScale, yScale, events, labelFor, runway: firstNegative(shown) };
  }, [shown, plot.innerW, plot.innerH, forecast.plannedIncome, forecast.recurringOutflows]);

  if (!geo) return <p className="hint">Not enough projected days to draw a line yet.</p>;

  const first = shown[0]!;
  const last = shown[shown.length - 1]!;
  let low = first;
  for (const p of shown) if (p.balanceMinor < low.balanceMinor) low = p;
  const change = last.balanceMinor - first.balanceMinor;

  const idx = active === null ? null : Math.min(shown.length - 1, Math.max(0, active));
  const point = idx === null ? null : shown[idx]!;
  const dayEvents = point ? geo.events.filter((e) => e.day === point.day) : [];

  const summary =
    `Cash projection for the next ${horizon} days${asOf ? `, ${asOf}` : ''}: ` +
    `${money(first.balanceMinor, currency)} today, ${money(last.balanceMinor, currency)} on ${longDate(last.date)}. ` +
    `Lowest ${money(low.balanceMinor, currency)} on ${longDate(low.date)}. ` +
    (geo.runway ? `Balance goes below zero on ${longDate(geo.runway.date)}.` : 'Balance stays above zero.') +
    ' Use the arrow keys to read each day.';

  const valueText = point
    ? `${longDate(point.date)}, day ${point.day}: ${money(point.balanceMinor, currency)}`
    : `Today ${money(first.balanceMinor, currency)}; day ${last.day} ${money(last.balanceMinor, currency)}`;

  function pick(e: ReactPointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    setActive(pointIndex(e.clientX - rect.left - plot.left, plot.innerW, shown.length));
  }

  function onKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    const next = nextIndex(e.key, active ?? 0, shown.length);
    if (next === null) {
      if (e.key === 'Escape') setActive(null);
      return;
    }
    e.preventDefault();
    setActive(next);
  }

  const rows: TooltipRow[] = point
    ? [
        {
          label: 'Projected balance',
          value: money(point.balanceMinor, currency),
          swatch: 'line',
          tone: point.balanceMinor < 0 ? 'neg' : undefined,
        },
        {
          label: 'Change vs today',
          value: signedLabel(point.balanceMinor - first.balanceMinor, money(Math.abs(point.balanceMinor - first.balanceMinor), currency)),
          tone: point.balanceMinor - first.balanceMinor < 0 ? 'neg' : point.balanceMinor - first.balanceMinor > 0 ? 'pos' : 'muted',
        },
        ...dayEvents.map<TooltipRow>((ev) => ({
          label: ev.kind === 'in' ? `In · ${ev.who}` : `Bill · ${ev.who}`,
          value: money(ev.amountMinor, currency),
          swatch: ev.kind === 'in' ? 'up' : 'down',
          color: ev.kind === 'in' ? 'var(--pos)' : 'var(--neg)',
        })),
      ]
    : [];

  const legend: LegendItem[] = [
    { id: 'line', label: 'Projected balance', kind: 'line' },
    ...(shown.some((p) => p.balanceMinor < 0) ? [{ id: 'neg', label: `Below ${compactMoney(0, currency)}`, kind: 'band' as const, color: 'var(--neg)' }] : []),
    ...(geo.events.some((e) => e.kind === 'in') ? [{ id: 'in', label: 'Planned income', kind: 'up' as const, color: 'var(--pos)' }] : []),
    ...(geo.events.some((e) => e.kind === 'out') ? [{ id: 'out', label: 'Recurring bill', kind: 'down' as const, color: 'var(--neg)' }] : []),
  ];

  const tableRows = shown
    .filter((p) => p.day % 7 === 0 || p.day === last.day)
    .map((p) => [`Day ${p.day} · ${shortDate(p.date)}`, money(p.balanceMinor, currency)]);

  return (
    <>
      <ChartLegend items={legend} label="Chart legend" />
      <div
        ref={ref}
        className="cx-stage"
        role="slider"
        tabIndex={0}
        aria-label="Cash projection: choose a day"
        aria-valuemin={0}
        aria-valuemax={shown.length - 1}
        aria-valuenow={idx ?? 0}
        aria-valuetext={valueText}
        aria-describedby={`${ids.up}-summary`}
        style={{ height: plot.height }}
        onPointerMove={pick}
        onPointerDown={pick}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse') setActive(null);
        }}
        onBlur={() => setActive(null)}
        onKeyDown={onKeyDown}
      >
        <svg width={plot.width} height={plot.height} role="presentation" aria-hidden="true">
          <StaticLayer
            plot={plot}
            shown={shown}
            xScale={geo.xScale}
            yScale={geo.yScale}
            currency={currency}
            events={geo.events}
            runway={geo.runway}
            labelFor={geo.labelFor}
            ids={ids}
          />
          {point ? (
            <g transform={`translate(${plot.left} ${plot.top})`} aria-hidden="true">
              <line
                className="cx-crosshair"
                x1={geo.xScale(point.day)}
                x2={geo.xScale(point.day)}
                y1={0}
                y2={plot.innerH}
              />
              <circle
                className={point.balanceMinor < 0 ? 'cx-pt-neg' : 'cx-pt'}
                cx={geo.xScale(point.day)}
                cy={geo.yScale(point.balanceMinor)}
                r={5}
              />
            </g>
          ) : null}
        </svg>
        {point ? (
          <ChartTooltip
            x={plot.left + geo.xScale(point.day)}
            y={plot.top}
            width={plot.width}
            title={`${longDate(point.date)} · ${point.day === 0 ? 'today' : `day ${point.day}`}`}
            rows={rows}
          />
        ) : null}
      </div>
      <p className="sr-only" id={`${ids.up}-summary`}>{summary}</p>
      <ChartDataTable
        caption={`Projected cash balance, ${horizon} days`}
        columns={['Day', 'Balance']}
        rows={tableRows}
      />
      <ul className="cx-fc-meta" aria-label="Projection summary">
        <li>
          <span>Change over {last.day} days</span>
          <strong className={`fig ${change < 0 ? 'is-neg' : change > 0 ? 'is-pos' : ''}`}>
            {signedLabel(change, money(Math.abs(change), currency))}
          </strong>
        </li>
        <li>
          <span>Low point</span>
          <strong className={`fig ${low.balanceMinor < 0 ? 'is-neg' : ''}`}>
            {money(low.balanceMinor, currency)} · {shortDate(low.date)}
          </strong>
        </li>
        <li>
          <span>Runway</span>
          <strong className={`fig ${geo.runway ? 'is-neg' : 'is-pos'}`}>
            {geo.runway ? `Below $0 on ${shortDate(geo.runway.date)}` : `Above $0 through day ${last.day}`}
          </strong>
        </li>
      </ul>
    </>
  );
}
