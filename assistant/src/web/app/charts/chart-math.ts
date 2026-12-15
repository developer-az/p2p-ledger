/** Pure helpers shared by the chart primitives. No React, no DOM: unit-tested in test/charts.test.ts. */

/** Width used until the first measurement lands, and in environments without ResizeObserver. */
export const FALLBACK_CHART_WIDTH = 640;

/** Clamp a measured container width to something a chart can draw in; zero or NaN fall back. */
export function resolveChartWidth(measured: number, fallback = FALLBACK_CHART_WIDTH, min = 160, max = 1200): number {
  if (!Number.isFinite(measured) || measured <= 0) return fallback;
  return Math.min(max, Math.max(min, Math.round(measured)));
}

/** "$1.5K", "$12K", "-$300", "$0": whole-dollar axis labels from minor units. */
export function compactMoney(minor: number, currency = 'USD'): string {
  if (!Number.isFinite(minor)) return '$0';
  const dollars = Math.round(minor) / 100;
  const abs = Math.abs(dollars);
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      notation: abs >= 1000 ? 'compact' : 'standard',
      maximumFractionDigits: abs >= 1000 ? (abs >= 10_000 ? 0 : 1) : 0,
    }).format(Object.is(dollars, -0) ? 0 : dollars);
  } catch {
    return `${dollars < 0 ? '-' : ''}$${Math.round(abs)}`;
  }
}

/** "Dec 14" from an ISO date or timestamp, read as a calendar date so the zone never shifts it. */
export function shortDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** "Mon, Dec 14" from an ISO date. */
export function longDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

/** Index of the column under a pointer, for charts whose points are bands of equal width. */
export function bandIndex(offset: number, width: number, count: number): number {
  if (count <= 0 || width <= 0) return 0;
  return Math.min(count - 1, Math.max(0, Math.floor((offset / width) * count)));
}

/** Index of the nearest point, for charts whose points sit on both plot edges. */
export function pointIndex(offset: number, width: number, count: number): number {
  if (count <= 1 || width <= 0) return 0;
  return Math.min(count - 1, Math.max(0, Math.round((offset / width) * (count - 1))));
}

/** Slider keys: arrows step by one, Page keys by `page`, Home/End jump. Returns null for any other key. */
export function nextIndex(key: string, active: number, count: number, page = 7): number | null {
  if (count <= 0) return null;
  const last = count - 1;
  const clamp = (n: number) => Math.min(last, Math.max(0, n));
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowDown':
      return clamp(active - 1);
    case 'ArrowRight':
    case 'ArrowUp':
      return clamp(active + 1);
    case 'PageDown':
      return clamp(active - page);
    case 'PageUp':
      return clamp(active + page);
    case 'Home':
      return 0;
    case 'End':
      return last;
    default:
      return null;
  }
}

/** Which side of the cursor a tooltip opens on so it never runs off the plot. */
export function tooltipSide(x: number, width: number): 'left' | 'right' {
  return width > 0 && x > width * 0.58 ? 'left' : 'right';
}

/** Evenly spread tick indexes for `count` categories, never crowding the last one. */
export function tickIndexes(count: number, target = 5): number[] {
  if (count <= 0) return [];
  if (count <= target) return Array.from({ length: count }, (_, i) => i);
  const step = Math.ceil((count - 1) / Math.max(1, target - 1));
  const out: number[] = [];
  for (let i = 0; i < count; i += step) out.push(i);
  const last = out[out.length - 1]!;
  if (count - 1 - last >= step * 0.6) out.push(count - 1);
  return out;
}

/** Day marks along a forecast axis: every 10 days to 30, 15 to 60, 30 beyond, always ending on the horizon. */
export function dayTicks(horizon: number): number[] {
  if (!Number.isFinite(horizon) || horizon <= 0) return [0];
  const step = horizon <= 30 ? 10 : horizon <= 60 ? 15 : 30;
  const out: number[] = [];
  for (let d = 0; d < horizon; d += step) out.push(d);
  out.push(horizon);
  return out;
}

/** Day-of-month marks for a month axis: 1, then weekly, then the last day when it is not crowded. */
export function monthTicks(daysInMonth: number): number[] {
  if (daysInMonth <= 1) return [1];
  const out = [1, 8, 15, 22].filter((d) => d < daysInMonth - 2);
  out.push(daysInMonth);
  return out;
}

/** Linear-interpolated quantile of an ascending list. Empty input gives 0. */
export function quantile(sortedAsc: number[], q: number): number {
  if (sortedAsc.length === 0) return 0;
  const clamped = Math.min(1, Math.max(0, q));
  const pos = clamped * (sortedAsc.length - 1);
  const lower = Math.floor(pos);
  const upper = Math.ceil(pos);
  const a = sortedAsc[lower]!;
  const b = sortedAsc[upper]!;
  return a + (b - a) * (pos - lower);
}

export interface HistogramBin {
  from: number;
  to: number;
  count: number;
}

/** Equal-width bins from zero on a 1/2/2.5/5 step, so edges read as round money. Empty input gives no bins. */
export function histogramBins(values: number[], target = 8): HistogramBin[] {
  const clean = values.filter((v) => Number.isFinite(v) && v >= 0);
  if (clean.length === 0) return [];
  const hi = Math.max(...clean);
  if (hi <= 0) return [{ from: 0, to: 1, count: clean.length }];
  const raw = hi / Math.max(1, target);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => s >= raw) ?? 10 * mag);
  const bins = Math.floor(hi / step) + 1;
  const out: HistogramBin[] = Array.from({ length: bins }, (_, i) => ({ from: i * step, to: (i + 1) * step, count: 0 }));
  for (const v of clean) out[Math.min(bins - 1, Math.floor(v / step))]!.count += 1;
  return out;
}

/** Symmetric domain around zero that fits every value, rounded up to a round number. */
export function divergingExtent(values: number[]): number {
  const peak = Math.max(0, ...values.map((v) => Math.abs(v)).filter(Number.isFinite));
  if (peak <= 0) return 100;
  const mag = 10 ** Math.floor(Math.log10(peak));
  return ([1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => s >= peak) ?? 10 * mag);
}

/** SVG path for a bar with rounded top corners only; empty when there is nothing to draw. */
export function roundedTopRect(x: number, y: number, w: number, h: number, r: number): string {
  if (!(w > 0) || !(h > 0)) return '';
  const radius = Math.max(0, Math.min(r, w / 2, h));
  const f = (n: number) => String(Math.round(n * 10) / 10);
  if (radius === 0) return `M${f(x)} ${f(y + h)}V${f(y)}H${f(x + w)}V${f(y + h)}Z`;
  return [
    `M${f(x)} ${f(y + h)}`,
    `V${f(y + radius)}`,
    `A${f(radius)} ${f(radius)} 0 0 1 ${f(x + radius)} ${f(y)}`,
    `H${f(x + w - radius)}`,
    `A${f(radius)} ${f(radius)} 0 0 1 ${f(x + w)} ${f(y + radius)}`,
    `V${f(y + h)}`,
    'Z',
  ].join('');
}

/** First point where a balance series dips below zero, or null if it never does. */
export function firstNegative<T extends { balanceMinor: number }>(points: T[]): T | null {
  return points.find((p) => p.balanceMinor < 0) ?? null;
}

/** Value on the dashed line from the last logged day to the month-end projection, by day of month. */
export function projectionAt(day: number, lastDay: number, lastValue: number, monthDays: number, projected: number): number {
  if (day <= lastDay) return lastValue;
  if (monthDays <= lastDay) return projected;
  const t = (day - lastDay) / (monthDays - lastDay);
  return Math.round(lastValue + (projected - lastValue) * Math.min(1, Math.max(0, t)));
}

/** "+$12.00" / "-$12.00" / "$0.00" style delta from already-formatted magnitude. */
export function signedLabel(delta: number, formattedAbs: string): string {
  if (delta === 0) return formattedAbs;
  return `${delta > 0 ? '+' : '−'}${formattedAbs}`;
}
