/* Token-styled axes and grid for visx scales.
   These read ticks straight from the scale (scale.ticks, or explicit tickValues) and draw plain
   <line>/<text>, so they skip @visx/axis, @visx/text and @visx/grid (and the CSS-calc parser
   @visx/text drags in, about 20 kB). All colour and type live in charts.css
   (.cx-tick, .cx-axis-line, .cx-tick-line, .cx-grid), so light and dark follow the tokens. */

/** The slice of a d3/visx scale these helpers need: callable, with optional ticks() and bandwidth(). */
export interface AxisScaleLike<D = never> {
  (value: D): number | undefined;
  ticks?: (count?: number) => number[];
  bandwidth?: () => number;
}

function positionOf<D>(scale: AxisScaleLike<D>, value: D): number {
  const raw = scale(value);
  const base = typeof raw === 'number' && Number.isFinite(raw) ? raw : 0;
  return base + (scale.bandwidth ? scale.bandwidth() / 2 : 0);
}

function ticksOf<D>(scale: AxisScaleLike<D>, tickValues: D[] | undefined, count: number): D[] {
  if (tickValues) return tickValues;
  return (scale.ticks ? scale.ticks(count) : []) as unknown as D[];
}

/** Subtle horizontal rules behind the plot, and optional vertical ones. */
export function ChartGrid({
  yScale,
  xScale,
  width,
  height,
  numTicks = 4,
  yTickValues,
  xTickValues,
}: {
  yScale: AxisScaleLike<number>;
  xScale?: AxisScaleLike<never>;
  width: number;
  height: number;
  numTicks?: number;
  yTickValues?: number[];
  xTickValues?: (number | string)[];
}) {
  const rows = ticksOf(yScale, yTickValues, numTicks);
  const cols = xScale ? ticksOf(xScale as AxisScaleLike<number | string>, xTickValues, numTicks) : [];
  return (
    <g className="cx-grid" aria-hidden="true">
      {rows.map((v) => {
        const y = positionOf(yScale, v);
        return <line key={`r${v}`} x1={0} x2={width} y1={y} y2={y} />;
      })}
      {cols.map((v) => {
        const x = positionOf(xScale as AxisScaleLike<number | string>, v);
        return <line key={`c${v}`} x1={x} x2={x} y1={0} y2={height} />;
      })}
    </g>
  );
}

/** Bottom axis: hairline, short ticks, mono tabular labels. Works with linear and band scales. */
export function ChartXAxis<D extends number | string>({
  scale,
  top,
  tickValues,
  tickFormat,
  numTicks = 5,
  width,
}: {
  scale: AxisScaleLike<D>;
  top: number;
  tickValues?: D[];
  tickFormat?: (value: D) => string;
  numTicks?: number;
  /** Axis line length; defaults to the scale's range end. */
  width?: number;
}) {
  const ticks = ticksOf(scale, tickValues, numTicks);
  const range = (scale as unknown as { range?: () => number[] }).range?.() ?? [0, width ?? 0];
  const x1 = width === undefined ? Math.min(...range) : 0;
  const x2 = width ?? Math.max(...range);
  return (
    <g aria-hidden="true" transform={`translate(0 ${top})`}>
      <line className="cx-axis-line" x1={x1} x2={x2} y1={0} y2={0} />
      {ticks.map((v) => {
        const x = positionOf(scale, v);
        return (
          <g key={String(v)} transform={`translate(${x} 0)`}>
            <line className="cx-tick-line" y2={4} />
            <text className="cx-tick" y={17} textAnchor="middle">
              {tickFormat ? tickFormat(v) : String(v)}
            </text>
          </g>
        );
      })}
    </g>
  );
}

/** Left axis: labels only, hung off the grid rules. */
export function ChartYAxis({
  scale,
  left = 0,
  numTicks = 4,
  tickValues,
  tickFormat,
}: {
  scale: AxisScaleLike<number>;
  left?: number;
  numTicks?: number;
  tickValues?: number[];
  tickFormat?: (value: number) => string;
}) {
  const ticks = ticksOf(scale, tickValues, numTicks);
  return (
    <g aria-hidden="true" transform={`translate(${left} 0)`}>
      {ticks.map((v) => {
        const label = tickFormat ? tickFormat(v) : String(v);
        return label ? (
          <text key={String(v)} className="cx-tick" x={-10} y={positionOf(scale, v)} dy="0.32em" textAnchor="end">
            {label}
          </text>
        ) : null;
      })}
    </g>
  );
}
