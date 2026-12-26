import { DIAL_LARGE, DIAL_SMALL, dialParts } from './brand-dial.js';

const round = (n: number) => n.toFixed(2);

const ticksPath = (ticks: { x1: number; y1: number; x2: number; y2: number }[]) =>
  ticks.map((t) => `M ${round(t.x1)} ${round(t.y1)} L ${round(t.x2)} ${round(t.y2)}`).join(' ');

/** Parts plus their tick paths, computed once per variant. */
function drawing(spec: typeof DIAL_LARGE) {
  const parts = dialParts(spec);
  return {
    ...parts,
    minorPath: ticksPath(parts.minorTicks),
    majorPath: ticksPath(parts.majorTicks),
  };
}

const LARGE = drawing(DIAL_LARGE);
const SMALL = drawing(DIAL_SMALL);

const circle = (c: { cx: number; cy: number }, r: number, key: number) => (
  <circle key={key} cx={c.cx} cy={c.cy} r={r} />
);

/**
 * Engine-turned (guilloché) watch dial: the decorative plate behind the preloader blob.
 * Geometry lives in brand-dial.ts (pure, tested). Drawn in currentColor.
 */
export function BrandDial({ size = 150, className }: { size?: number; className?: string }) {
  const small = size <= 24;
  const spec = small ? DIAL_SMALL : DIAL_LARGE;
  const d = small ? SMALL : LARGE;
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      className={['brand-dial', className].filter(Boolean).join(' ')}
      aria-hidden="true"
    >
      <circle cx="32" cy="32" r={spec.bezelR} strokeWidth={spec.bezelWidth} />
      <path d={d.minorPath} strokeWidth={spec.tickWidth} />
      {d.majorPath ? <path d={d.majorPath} strokeWidth={spec.majorWidth} /> : null}
      <g strokeWidth={spec.roseWidth}>
        {d.rosette.map((c, i) => circle(c, spec.roseR, i))}
      </g>
      {d.bossRing ? <circle cx="32" cy="32" r={d.bossRing.r} strokeWidth={d.bossRing.width} /> : null}
      <circle cx="32" cy="32" r={spec.bossR} fill="currentColor" stroke="none" />
    </svg>
  );
}
