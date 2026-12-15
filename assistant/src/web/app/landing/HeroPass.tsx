import { useRef, type PointerEvent } from 'react';
import { BrandMark } from '../BrandMark.js';
import { shortDate } from '../charts/chart-math.js';
import { money } from '../format.js';
import { DASH, type HeroPassData } from './story-data.js';

/** Sample wallet pass: real practice figures on a chrome card that leans toward a fine pointer. */
export function HeroPass({ pass }: { pass: HeroPassData | null }) {
  const ref = useRef<HTMLElement>(null);
  const still = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const set = (x: number, y: number) => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty('--px', x.toFixed(3));
    el.style.setProperty('--py', y.toFixed(3));
  };
  const onMove = (e: PointerEvent<HTMLElement>) => {
    const el = ref.current;
    if (!el || e.pointerType === 'touch' || still()) return;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    set(x - 0.5, y - 0.5);
    el.style.setProperty('--gx', `${Math.round(x * 100)}%`);
    el.style.setProperty('--gy', `${Math.round(y * 100)}%`);
  };
  const low = pass?.lowMinor ?? null;
  const rows: Array<[string, string, string?]> = [
    ['Left this week', pass?.weekLeftMinor != null ? money(pass.weekLeftMinor) : DASH],
    ['Credit owed', pass?.creditMinor != null ? money(pass.creditMinor) : DASH],
    ['90-day low', low != null ? `${money(low)}${pass?.lowDate ? ` · ${shortDate(pass.lowDate)}` : ''}` : DASH, low != null && low < 0 ? 'lp-pass-neg' : 'lp-pass-pos'],
  ];
  return (
    <figure
      className="lp-pass"
      ref={ref}
      onPointerMove={onMove}
      onPointerLeave={() => set(0, 0)}
      onPointerCancel={() => set(0, 0)}
      aria-label="Sample household wallet pass"
    >
      <div className="lp-pass-top">
        <span className="lp-pass-brand"><BrandMark size={16} /><span>P2P</span></span>
        <span className="lp-pass-live"><span className="signal-dot" aria-hidden="true" />Sample</span>
      </div>
      <div className="lp-pass-main">
        <span className="lp-pass-label">Cash on hand</span>
        <span className="lp-pass-cash fig-serif">{pass?.cashMinor != null ? money(pass.cashMinor) : DASH}</span>
      </div>
      <dl className="lp-pass-rows">
        {rows.map(([label, value, tone]) => (
          <div className="lp-pass-row" key={label}>
            <dt>{label}</dt>
            <dd className={`fig ${tone ?? ''}`}>{value}</dd>
          </div>
        ))}
      </dl>
      <figcaption className="lp-pass-foot">Synthetic household, new every visit</figcaption>
    </figure>
  );
}
