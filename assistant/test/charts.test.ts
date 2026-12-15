import { describe, expect, it } from 'vitest';
import {
  FALLBACK_CHART_WIDTH,
  bandIndex,
  compactMoney,
  dayTicks,
  divergingExtent,
  firstNegative,
  histogramBins,
  longDate,
  monthTicks,
  nextIndex,
  pointIndex,
  projectionAt,
  quantile,
  resolveChartWidth,
  roundedTopRect,
  shortDate,
  signedLabel,
  tickIndexes,
  tooltipSide,
} from '../src/web/app/charts/chart-math.js';
import { asOfLabel } from '../src/web/app/charts/Charts.js';

describe('resolveChartWidth', () => {
  it('falls back for zero, negative and non-finite widths', () => {
    expect(resolveChartWidth(0)).toBe(FALLBACK_CHART_WIDTH);
    expect(resolveChartWidth(-5)).toBe(FALLBACK_CHART_WIDTH);
    expect(resolveChartWidth(Number.NaN, 500)).toBe(500);
  });

  it('rounds and clamps measured widths', () => {
    expect(resolveChartWidth(412.6)).toBe(413);
    expect(resolveChartWidth(90)).toBe(160);
    expect(resolveChartWidth(5000)).toBe(1200);
  });
});

describe('compactMoney', () => {
  it('writes whole dollars under a thousand', () => {
    expect(compactMoney(0)).toBe('$0');
    expect(compactMoney(-30_000)).toBe('-$300');
    expect(compactMoney(12_345)).toBe('$123');
  });

  it('compacts thousands and up', () => {
    expect(compactMoney(150_000)).toBe('$1.5K');
    expect(compactMoney(1_200_000)).toBe('$12K');
    expect(compactMoney(-250_000)).toBe('-$2.5K');
  });

  it('never prints negative zero or NaN', () => {
    expect(compactMoney(-0)).toBe('$0');
    expect(compactMoney(Number.NaN)).toBe('$0');
  });
});

describe('dates', () => {
  it('reads ISO dates as calendar days without shifting zone', () => {
    expect(shortDate('2026-12-14')).toBe('Dec 14');
    expect(shortDate('2026-12-14T23:59:00.000Z')).toBe('Dec 14');
    expect(longDate('2026-12-14')).toBe('Mon, Dec 14');
  });

  it('returns unparseable input unchanged', () => {
    expect(shortDate('soon')).toBe('soon');
  });

  it('labels freshness stamps', () => {
    expect(asOfLabel('2026-12-14')).toBe('as of Dec 14');
    expect(asOfLabel('')).toBe('');
    expect(asOfLabel(undefined)).toBe('');
    expect(asOfLabel('2026-12-14T15:20:00')).toMatch(/^as of Dec 14, 3:20\sPM$/);
  });
});

describe('pointer and keyboard indexes', () => {
  it('maps a pointer offset to a band and clamps to the ends', () => {
    expect(bandIndex(0, 300, 30)).toBe(0);
    expect(bandIndex(149, 300, 30)).toBe(14);
    expect(bandIndex(-20, 300, 30)).toBe(0);
    expect(bandIndex(900, 300, 30)).toBe(29);
    expect(bandIndex(10, 0, 30)).toBe(0);
  });

  it('maps a pointer offset to the nearest point', () => {
    expect(pointIndex(0, 300, 31)).toBe(0);
    expect(pointIndex(150, 300, 31)).toBe(15);
    expect(pointIndex(300, 300, 31)).toBe(30);
    expect(pointIndex(1000, 300, 31)).toBe(30);
    expect(pointIndex(10, 300, 1)).toBe(0);
  });

  it('steps with arrows, pages with Page keys, jumps with Home and End', () => {
    expect(nextIndex('ArrowRight', 4, 10)).toBe(5);
    expect(nextIndex('ArrowUp', 4, 10)).toBe(5);
    expect(nextIndex('ArrowLeft', 4, 10)).toBe(3);
    expect(nextIndex('ArrowDown', 0, 10)).toBe(0);
    expect(nextIndex('ArrowRight', 9, 10)).toBe(9);
    expect(nextIndex('PageUp', 5, 10)).toBe(9);
    expect(nextIndex('PageDown', 5, 10, 3)).toBe(2);
    expect(nextIndex('Home', 5, 10)).toBe(0);
    expect(nextIndex('End', 5, 10)).toBe(9);
  });

  it('ignores other keys and empty charts', () => {
    expect(nextIndex('a', 3, 10)).toBeNull();
    expect(nextIndex('Enter', 3, 10)).toBeNull();
    expect(nextIndex('ArrowRight', 0, 0)).toBeNull();
  });

  it('flips the tooltip to the left near the right edge', () => {
    expect(tooltipSide(100, 600)).toBe('right');
    expect(tooltipSide(500, 600)).toBe('left');
    expect(tooltipSide(10, 0)).toBe('right');
  });
});

describe('tick helpers', () => {
  it('spreads category ticks and keeps the last one clear of the previous', () => {
    expect(tickIndexes(0)).toEqual([]);
    expect(tickIndexes(3, 5)).toEqual([0, 1, 2]);
    expect(tickIndexes(30, 5)).toEqual([0, 8, 16, 24, 29]);
    expect(tickIndexes(26, 5)).toEqual([0, 7, 14, 21]);
    expect(tickIndexes(30, 5).every((i) => i >= 0 && i < 30)).toBe(true);
  });

  it('marks forecast horizons on round days ending at the horizon', () => {
    expect(dayTicks(30)).toEqual([0, 10, 20, 30]);
    expect(dayTicks(60)).toEqual([0, 15, 30, 45, 60]);
    expect(dayTicks(90)).toEqual([0, 30, 60, 90]);
    expect(dayTicks(0)).toEqual([0]);
  });

  it('marks month days weekly and ends on the last day', () => {
    expect(monthTicks(31)).toEqual([1, 8, 15, 22, 31]);
    expect(monthTicks(28)).toEqual([1, 8, 15, 22, 28]);
    expect(monthTicks(1)).toEqual([1]);
  });
});

describe('quantile and histogramBins', () => {
  it('interpolates quantiles of an ascending list', () => {
    expect(quantile([], 0.5)).toBe(0);
    expect(quantile([5], 0.9)).toBe(5);
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(quantile([10, 20, 30], 1)).toBe(30);
    expect(quantile([10, 20, 30], -1)).toBe(10);
  });

  it('bins from zero on round edges and counts every value once', () => {
    const values = [500, 1500, 1800, 2500, 9000, 9900];
    const bins = histogramBins(values, 5);
    expect(bins[0]!.from).toBe(0);
    expect(bins.reduce((total, b) => total + b.count, 0)).toBe(values.length);
    const step = bins[0]!.to - bins[0]!.from;
    expect([1000, 2000, 2500, 5000].includes(step)).toBe(true);
    for (let i = 1; i < bins.length; i += 1) expect(bins[i]!.from).toBe(bins[i - 1]!.to);
    expect(bins[bins.length - 1]!.to).toBeGreaterThan(9900);
  });

  it('handles empty, zero and exact-edge values', () => {
    expect(histogramBins([])).toEqual([]);
    expect(histogramBins([0, 0])).toEqual([{ from: 0, to: 1, count: 2 }]);
    const edge = histogramBins([1000, 2000, 3000], 3);
    expect(edge.reduce((total, b) => total + b.count, 0)).toBe(3);
  });
});

describe('divergingExtent', () => {
  it('rounds the largest swing up to a round number', () => {
    expect(divergingExtent([4_200, -9_100])).toBe(10_000);
    expect(divergingExtent([-1_800])).toBe(2_000);
    expect(divergingExtent([])).toBe(100);
    expect(divergingExtent([0, 0])).toBe(100);
  });
});

describe('roundedTopRect', () => {
  it('draws only the top corners round', () => {
    const d = roundedTopRect(10, 20, 30, 40, 5);
    expect(d.startsWith('M10 60')).toBe(true);
    expect(d).toContain('A5 5 0 0 1 15 20');
    expect(d).toContain('A5 5 0 0 1 40 25');
    expect(d.endsWith('Z')).toBe(true);
  });

  it('shrinks the radius to fit and returns nothing for empty bars', () => {
    expect(roundedTopRect(0, 0, 6, 2, 10)).toContain('A2 2');
    expect(roundedTopRect(0, 0, 0, 10, 4)).toBe('');
    expect(roundedTopRect(0, 0, 10, 0, 4)).toBe('');
    expect(roundedTopRect(0, 0, 10, 10, 0)).toBe('M0 10V0H10V10Z');
  });
});

describe('forecast and month helpers', () => {
  it('finds the first day a balance goes below zero', () => {
    const points = [
      { day: 0, balanceMinor: 500 },
      { day: 1, balanceMinor: 0 },
      { day: 2, balanceMinor: -1 },
      { day: 3, balanceMinor: -50 },
    ];
    expect(firstNegative(points)?.day).toBe(2);
    expect(firstNegative(points.slice(0, 2))).toBeNull();
  });

  it('projects along the dashed line from the last logged day', () => {
    expect(projectionAt(5, 10, 1000, 30, 3000)).toBe(1000);
    expect(projectionAt(10, 10, 1000, 30, 3000)).toBe(1000);
    expect(projectionAt(20, 10, 1000, 30, 3000)).toBe(2000);
    expect(projectionAt(30, 10, 1000, 30, 3000)).toBe(3000);
    expect(projectionAt(31, 30, 1000, 30, 3000)).toBe(3000);
  });

  it('puts a sign on non-zero deltas only', () => {
    expect(signedLabel(5, '$5.00')).toBe('+$5.00');
    expect(signedLabel(-5, '$5.00')).toBe('−$5.00');
    expect(signedLabel(0, '$0.00')).toBe('$0.00');
  });
});
