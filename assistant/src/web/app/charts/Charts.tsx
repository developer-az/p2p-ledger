import type { ReactNode } from 'react';
import './charts.css';
import { tooltipSide } from './chart-math.js';

/* Chart primitives for the "Ink & Bullion" research-terminal look.
   Frame, tooltip, legend, readout and data table are plain React + CSS tokens. Grid and axes
   (ChartAxes.tsx) read ticks from any visx/d3 scale; Sparkline.tsx uses @visx/scale, shape and curve.
   The re-exports at the bottom make this file the one import for a screen. */

export type SwatchKind = 'line' | 'dash' | 'area' | 'band' | 'bar' | 'dot' | 'up' | 'down';

/** "as of Dec 14, 3:20 PM" from an ISO timestamp, or "as of Dec 14" from a date. Unparseable input gives ''. */
export function asOfLabel(iso: string | null | undefined): string {
  if (!iso) return '';
  const hasTime = iso.includes('T');
  const date = hasTime ? new Date(iso) : new Date(`${iso.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return '';
  const day = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  if (!hasTime) return `as of ${day}`;
  const time = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `as of ${day}, ${time}`;
}

export interface ChartFrameProps {
  /** Mono all-caps label above the title, e.g. "Cash projection". */
  eyebrow: string;
  /** Serif title. Omit when the surrounding row already names the chart. */
  title?: string;
  /** Big tabular headline figure (use .fig / .fig-serif inside). */
  headline?: ReactNode;
  /** One line under the headline. */
  subtitle?: ReactNode;
  /** Freshness stamp, usually `asOfLabel(...)`. */
  asOf?: string;
  /** A <ChartLegend /> or any inline legend. */
  legend?: ReactNode;
  /** Buttons / segmented control shown top right. */
  actions?: ReactNode;
  /** Small print under the plot, rendered as the figure caption. */
  footnote?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** Card shell shared by every chart: header, plot slot, legend slot and footnote. */
export function ChartFrame({
  eyebrow,
  title,
  headline,
  subtitle,
  asOf,
  legend,
  actions,
  footnote,
  className,
  children,
}: ChartFrameProps) {
  return (
    <figure className={`cx-frame glass${className ? ` ${className}` : ''}`}>
      <header className="cx-head">
        <div className="cx-head-main">
          <p className="cx-eyebrow eyebrow-mono">
            <span>{eyebrow}</span>
            {asOf ? <span className="cx-asof">{asOf}</span> : null}
          </p>
          {title ? <h3 className="cx-title">{title}</h3> : null}
          {headline ? <div className="cx-headline">{headline}</div> : null}
          {subtitle ? <p className="cx-subtitle">{subtitle}</p> : null}
        </div>
        {actions ? <div className="cx-actions">{actions}</div> : null}
      </header>
      {legend ? <div className="cx-legend-row">{legend}</div> : null}
      <div className="cx-plot">{children}</div>
      {footnote ? <figcaption className="cx-foot">{footnote}</figcaption> : null}
    </figure>
  );
}

export interface TooltipRow {
  label: string;
  value: string;
  tone?: 'pos' | 'neg' | 'muted';
  swatch?: SwatchKind;
  /** Any CSS colour; defaults to the gold series colour. */
  color?: string;
}

export interface ChartTooltipProps {
  /** Cursor x/y in the chart wrapper's own pixel space. */
  x: number;
  y: number;
  /** Wrapper width, used to flip the panel to the left near the right edge. */
  width: number;
  title: string;
  rows: TooltipRow[];
  note?: string;
}

/** Glassy obsidian panel with a gold hairline. Decorative twin of the keyboard readout, so it is aria-hidden. */
export function ChartTooltip({ x, y, width, title, rows, note }: ChartTooltipProps) {
  const side = tooltipSide(x, width);
  return (
    <div
      className={`cx-tip is-${side}`}
      style={{ left: x, top: Math.max(0, y) }}
      aria-hidden="true"
    >
      <p className="cx-tip-title eyebrow-mono">{title}</p>
      <dl className="cx-tip-rows">
        {rows.map((row) => (
          <div key={row.label} className={`cx-tip-row${row.tone ? ` is-${row.tone}` : ''}`}>
            <dt>
              {row.swatch ? <Swatch kind={row.swatch} color={row.color} /> : null}
              {row.label}
            </dt>
            <dd className="fig">{row.value}</dd>
          </div>
        ))}
      </dl>
      {note ? <p className="cx-tip-note">{note}</p> : null}
    </div>
  );
}

function Swatch({ kind, color }: { kind: SwatchKind; color?: string }) {
  return (
    <span
      className="cx-swatch"
      data-kind={kind}
      style={color ? ({ '--sw': color } as React.CSSProperties) : undefined}
      aria-hidden="true"
    />
  );
}

export interface LegendItem {
  id: string;
  label: string;
  kind: SwatchKind;
  /** Any CSS colour; defaults to the gold series colour. */
  color?: string;
  /** Series currently switched off (toggle legends only). */
  hidden?: boolean;
}

/**
 * Swatch + label list. Pass `onToggle` to make each entry a real <button aria-pressed>
 * so series can be switched off from the keyboard; without it the legend is plain text.
 */
export function ChartLegend({
  items,
  onToggle,
  label = 'Legend',
}: {
  items: LegendItem[];
  onToggle?: (id: string) => void;
  label?: string;
}) {
  return (
    <ul className="cx-legend" aria-label={label}>
      {items.map((item) => (
        <li key={item.id}>
          {onToggle ? (
            <button
              type="button"
              className="cx-legend-item"
              aria-pressed={!item.hidden}
              onClick={() => onToggle(item.id)}
            >
              <Swatch kind={item.kind} color={item.color} />
              {item.label}
            </button>
          ) : (
            <span className="cx-legend-item">
              <Swatch kind={item.kind} color={item.color} />
              {item.label}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Screen-reader twin of a plot: the same numbers as a real table. Visually hidden. */
export function ChartDataTable({
  caption,
  columns,
  rows,
}: {
  caption: string;
  columns: string[];
  rows: (string | number)[][];
}) {
  // The table sits inside the visually-hidden box: a table ignores the 1px width, so the class on
  // the table itself still widened the page (horizontal scroll at 390px).
  return (
    <div className="sr-only">
    <table>
      <caption>{caption}</caption>
      <thead>
        <tr>
          {columns.map((c) => (
            <th key={c} scope="col">{c}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={i}>
            {row.map((cell, j) => (j === 0 ? <th key={j} scope="row">{cell}</th> : <td key={j}>{cell}</td>))}
          </tr>
        ))}
      </tbody>
    </table>
    </div>
  );
}

export interface ReadoutPart {
  label: string;
  value: string;
  tone?: 'pos' | 'neg' | 'muted';
}

/** Selected-point panel in mono figures. Live region, so keyboard scrubbing is announced. */
export function ChartReadout({
  eyebrow,
  figure,
  parts,
  live = true,
}: {
  eyebrow: string;
  figure: string;
  parts: ReadoutPart[];
  live?: boolean;
}) {
  return (
    <p className="cx-readout" aria-live={live ? 'polite' : undefined}>
      <span className="cx-readout-date eyebrow-mono">{eyebrow}</span>
      <span className="cx-readout-figure fig">{figure}</span>
      {parts.map((part) => (
        <span key={part.label} className={`cx-readout-part${part.tone ? ` is-${part.tone}` : ''}`}>
          <span className="cx-readout-label">{part.label}</span>
          <span className="fig">{part.value}</span>
        </span>
      ))}
    </p>
  );
}

export { ChartGrid, ChartXAxis, ChartYAxis } from './ChartAxes.js';
export { Sparkline } from './Sparkline.js';
export { useChartWidth } from './useChartWidth.js';
