import { curveMonotoneX } from '@visx/curve';
import { scaleLinear } from '@visx/scale';
import { AreaClosed, LinePath } from '@visx/shape';
import { useId } from 'react';
import './charts.css';

export interface SparklineProps {
  /** Ordered values; at least two to draw a line. */
  values: number[];
  /** Spoken name, e.g. "Cash balance, last 30 days". The range is appended automatically. */
  label: string;
  /** Format for the spoken first/last values; defaults to plain numbers. */
  format?: (value: number) => string;
  /** Drawing box. The SVG scales to its container width, keeping this aspect ratio. */
  width?: number;
  height?: number;
  /** Fill the area under the line with a fading gradient. */
  area?: boolean;
  /** Dot on the final value. */
  endDot?: boolean;
  /** Colour override (any CSS colour); defaults to the gold series. */
  color?: string;
  className?: string;
}

/** Tiny accessible trend line (role="img"), themed from tokens. For cards, table rows and the landing page. */
export function Sparkline({
  values,
  label,
  format = (v) => String(Math.round(v * 100) / 100),
  width = 120,
  height = 32,
  area = true,
  endDot = true,
  color,
  className,
}: SparklineProps) {
  const gradientId = useId().replace(/:/g, '');
  const clean = values.filter((v) => Number.isFinite(v));
  if (clean.length < 2) return null;

  const pad = 3;
  const lo = Math.min(...clean);
  const hi = Math.max(...clean);
  const span = hi - lo || 1;
  const x = scaleLinear({ domain: [0, clean.length - 1], range: [pad, width - pad] });
  const y = scaleLinear({ domain: [lo - span * 0.08, hi + span * 0.08], range: [height - pad, pad] });
  const pts = clean.map((v, i) => ({ i, v }));
  const last = pts[pts.length - 1]!;
  const first = pts[0]!;
  const spoken = `${label}: from ${format(first.v)} to ${format(last.v)}, low ${format(lo)}, high ${format(hi)}.`;

  return (
    <svg
      className={`cx-spark${className ? ` ${className}` : ''}`}
      style={color ? ({ '--cx-series': color } as React.CSSProperties) : undefined}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={spoken}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="var(--cx-series)" stopOpacity="0.34" />
          <stop offset="100%" stopColor="var(--cx-series)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {area ? (
        <AreaClosed
          data={pts}
          x={(d) => x(d.i)}
          y={(d) => y(d.v)}
          yScale={y}
          curve={curveMonotoneX}
          fill={`url(#${gradientId})`}
        />
      ) : null}
      <LinePath
        data={pts}
        x={(d) => x(d.i)}
        y={(d) => y(d.v)}
        curve={curveMonotoneX}
        className="cx-spark-line"
      />
      {endDot ? <circle className="cx-spark-dot" cx={x(last.i)} cy={y(last.v)} r={2.4} /> : null}
    </svg>
  );
}
