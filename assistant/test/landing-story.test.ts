import { describe, expect, it } from 'vitest';
import {
  ASK_QUESTIONS,
  DEMO_PURCHASES,
  askAnswers,
  chartY,
  forecastBase,
  heroPassData,
  linePath,
  niceAxis,
  pipelineStages,
  purchaseById,
  runNext,
  runwayText,
  scalePoints,
  scaleSeries,
  scenarioSummary,
  smoothLinePath,
} from '../src/web/app/landing/story-data.js';
import { money } from '../src/web/app/format.js';
import type { CashForecast, SpendingPatterns, SubscriptionReport } from '../src/web/api.js';

function forecast(): CashForecast {
  const points = Array.from({ length: 91 }, (_, day) => ({
    day,
    date: `2027-01-${String(1 + (day % 28)).padStart(2, '0')}`,
    balanceMinor: 100_000 - day * 1_000,
  }));
  return {
    generatedAt: '2026-12-14T00:00:00.000Z',
    currency: 'USD',
    startingBalanceMinor: 100_000,
    horizonDays: 90,
    points,
    milestones: [
      { day: 30, date: '2027-01-14', balanceMinor: 70_000, incomeMinor: 0, outflowMinor: 30_000 },
      { day: 60, date: '2027-02-13', balanceMinor: 40_000, incomeMinor: 0, outflowMinor: 60_000 },
      { day: 90, date: '2027-03-15', balanceMinor: 10_000, incomeMinor: 0, outflowMinor: 90_000 },
    ],
    recurringOutflows: [
      { key: 'out:a', merchant: 'A', merchantKey: 'a', direction: 'out', category: null, amountMinor: 1000, intervalDays: 30, occurrences: 3, lastDate: '2026-12-01', nextDate: '2027-01-01', confidence: 'medium' },
      { key: 'out:b', merchant: 'B', merchantKey: 'b', direction: 'out', category: null, amountMinor: 500, intervalDays: 30, occurrences: 3, lastDate: '2026-12-02', nextDate: '2027-01-02', confidence: 'medium' },
    ],
    plannedIncome: [],
    averageDiscretionaryMinorPerDay: 2_000,
    monthlyIncomeMinor: 0,
    monthlyRecurringOutflowMinor: 1_500,
    lowestBalanceMinor: 10_000,
    lowestDate: '2027-03-15',
    shortfall: false,
    assumptions: [],
  };
}

function patterns(): SpendingPatterns {
  return {
    generatedAt: '2026-12-14T00:00:00.000Z',
    days: [],
    categories: [
      { category: 'housing', totalMinor: 145_000, count: 1, prevTotalMinor: 0, changePct: null, sharePct: 61 },
      { category: 'groceries', totalMinor: 26_030, count: 5, prevTotalMinor: 0, changePct: null, sharePct: 11 },
      { category: 'entertainment', totalMinor: 23_692, count: 7, prevTotalMinor: 3_098, changePct: 665, sharePct: 10 },
      { category: 'dining', totalMinor: 15_050, count: 9, prevTotalMinor: 2_200, changePct: 584, sharePct: 6 },
      { category: 'other', totalMinor: 299, count: 1, prevTotalMinor: 299, changePct: 0, sharePct: 0 },
    ],
    weekdays: [
      { weekday: 0, label: 'Sunday', totalMinor: 13_249, count: 5, averageMinor: 1_656 },
      { weekday: 2, label: 'Tuesday', totalMinor: 162_449, count: 6, averageMinor: 20_306 },
      { weekday: 1, label: 'Monday', totalMinor: 13_409, count: 5, averageMinor: 1_676 },
    ],
    week: { start: '2026-12-14', end: '2026-12-15', spentMinor: 6_310, lastWeekSpentMinor: 32_393, budgetMinor: 45_000, remainingMinor: 38_690 },
    month: { label: 'December 2026', start: '2026-12-01', spentMinor: 55_252, incomeMinor: 0, projectedSpendMinor: 114_187, dayOfMonth: 15, daysInMonth: 31 },
    streak: { currentDays: 3, longestDays: 5, loggedDays30d: 21, lastLoggedAt: '2026-12-14T00:00:00.000Z' },
    totals: {
      spend30dMinor: 237_451,
      spendPrev30dMinor: 11_497,
      income30dMinor: 420_000,
      averageActiveDayMinor: 11_307,
      averageCalendarDayMinor: 7_915,
      biggestDay: { date: '2026-11-24', spendMinor: 153_800, incomeMinor: 0, count: 2 },
      topCategory: { category: 'housing', totalMinor: 145_000, count: 1, prevTotalMinor: 0, changePct: null, sharePct: 61 },
      activeDays30d: 21,
    },
  };
}

function subscriptions(): SubscriptionReport {
  return {
    generatedAt: '2026-12-14T00:00:00.000Z',
    streams: [
      { id: 's1', merchant: 'Netflix', serviceKey: 'netflix', serviceName: 'Netflix', category: 'entertainment', cadence: 'monthly', amountMinor: 1_799, monthlyMinor: 1_799, annualMinor: 21_588, lastChargeAt: '', nextChargeAt: '', charges: [], priceHistory: [], priceChange: null, priceCreep: false, confidence: 0.92, trialToPaid: false, trialChargeMinor: null, markedToCancel: false, markedAt: null },
      { id: 's2', merchant: 'Spotify', serviceKey: 'spotify', serviceName: 'Spotify', category: 'entertainment', cadence: 'monthly', amountMinor: 1_199, monthlyMinor: 1_199, annualMinor: 14_388, lastChargeAt: '', nextChargeAt: '', charges: [], priceHistory: [], priceChange: null, priceCreep: false, confidence: 0.89, trialToPaid: false, trialChargeMinor: null, markedToCancel: false, markedAt: null },
      { id: 's3', merchant: 'Adobe Creative Cloud', serviceKey: 'adobe', serviceName: 'Adobe Creative Cloud', category: 'other', cadence: 'monthly', amountMinor: 9_000, monthlyMinor: 9_000, annualMinor: 108_000, lastChargeAt: '', nextChargeAt: '', charges: [], priceHistory: [], priceChange: null, priceCreep: false, confidence: 0.8, trialToPaid: false, trialChargeMinor: null, markedToCancel: false, markedAt: null },
    ],
    candidates: [],
    duplicates: [],
    totals: { activeCount: 3, monthlyRunRateMinor: 11_998, annualRunRateMinor: 143_976, candidateCount: 0, duplicateCount: 0 },
  } as SubscriptionReport;
}

describe('pipelineStages', () => {
  it('lists the five stages in order with before and after evidence', () => {
    const stages = pipelineStages();
    expect(stages.map((s) => s.name)).toEqual(['Import', 'Reconcile', 'Resolve', 'Detect', 'Forecast']);
    expect(stages.map((s) => s.n)).toEqual([1, 2, 3, 4, 5]);
    for (const stage of stages) {
      expect(stage.before.length).toBeGreaterThan(0);
      expect(stage.after.length).toBeGreaterThan(0);
      expect(stage.title.length).toBeGreaterThan(10);
      expect(stage.body.length).toBeGreaterThan(30);
      // Short copy: a punchy title and one sentence.
      expect(stage.title.split(/\s+/).length).toBeLessThanOrEqual(6);
      expect(stage.body.length).toBeLessThan(90);
    }
  });

  it('shows the live sample forecast in the last stage when given', () => {
    const stages = pipelineStages({
      start: 264_748,
      low: -49_923,
      lowDate: '2027-03-15',
      short: true,
    });
    const forecastStage = stages[4]!;
    const values = forecastStage.after.map((f) => f.value);
    expect(values).toContain('$2,647.48');
    expect(values.some((v) => v.includes('-$499.23'))).toBe(true);
    expect(forecastStage.body).toContain('below zero');
  });

  it('shows dashes for the forecast stage before data arrives', () => {
    const stages = pipelineStages(null);
    expect(stages[4]!.after.map((f) => f.value)).toContain('—');
  });

  it('carries the chosen purchase through every stage', () => {
    for (const purchase of DEMO_PURCHASES) {
      const stages = pipelineStages(null, purchase);
      const text = JSON.stringify(stages);
      expect(text).toContain(purchase.descriptor);
      expect(text).toContain(purchase.merchant);
      expect(text).toContain(money(purchase.amountMinor));
      expect(stages[3]!.title).toBe(purchase.recurring ? 'Spotted a repeat.' : 'Just a one-off.');
    }
  });

  it('keeps one-offs out of the streams and recurring bills on the line', () => {
    const coffee = pipelineStages(null, purchaseById('coffee'));
    expect(coffee[3]!.after.map((f) => f.value)).toEqual(['One-off']);
    expect(coffee[4]!.after[0]!.value).toContain('daily average');
    const rent = pipelineStages(null, purchaseById('rent'));
    expect(rent[3]!.after[0]!.value).toContain('$1,450.00/mo');
    expect(rent[4]!.after[0]!.value).toBe('$1,450.00/mo');
  });

  it('only the Netflix story shows a price rise', () => {
    const rises = DEMO_PURCHASES.filter((p) => JSON.stringify(pipelineStages(null, p)).includes('Price rise'));
    expect(rises.map((p) => p.id)).toEqual(['netflix']);
  });
});

describe('demo purchases', () => {
  it('offers coffee, Apple, Netflix and rent with unique ids', () => {
    expect(DEMO_PURCHASES.map((p) => p.id)).toEqual(['coffee', 'apple', 'netflix', 'rent']);
    expect(new Set(DEMO_PURCHASES.map((p) => p.id)).size).toBe(DEMO_PURCHASES.length);
    for (const p of DEMO_PURCHASES) expect(p.amountMinor).toBeGreaterThan(0);
  });

  it('falls back to Netflix for an unknown id', () => {
    expect(purchaseById('apple').merchant).toContain('Apple');
    expect(purchaseById('nope').id).toBe('netflix');
    expect(purchaseById(null).id).toBe('netflix');
  });

  it('steps through the stages and stops at the last one', () => {
    expect(runNext(0, 5)).toBe(1);
    expect(runNext(3, 5)).toBe(4);
    expect(runNext(4, 5)).toBeNull();
    expect(runNext(0, 0)).toBeNull();
  });
});
describe('what-if scenario', () => {
  const base = forecastBase(forecast());

  it('keeps the baseline when nothing changes', () => {
    const result = scenarioSummary(base, { cutPct: 0, extraMonthlyMinor: 0, horizon: 90 });
    expect(result.points[0]!.balanceMinor).toBe(100_000);
    expect(result.points[90]!.balanceMinor).toBe(10_000);
    expect(result.lowMinor).toBe(10_000);
    expect(result.shortfallDay).toBeNull();
    expect(runwayText(result)).toContain('Above $0');
  });

  it('adds the cut share of discretionary spend back every day', () => {
    const result = scenarioSummary(base, { cutPct: 50, extraMonthlyMinor: 0, horizon: 90 });
    expect(result.points[10]!.balanceMinor).toBe(100_000 - 10_000 + Math.round(2_000 * 50 * 10 / 100));
    expect(result.points[90]!.balanceMinor).toBe(10_000 + 90_000);
    expect(result.monthlyRoomMinor).toBe(30_000);
    expect(result.endMinor).toBe(100_000);
  });

  it('subtracts an added monthly bill spread across the horizon', () => {
    const result = scenarioSummary(base, { cutPct: 0, extraMonthlyMinor: 30_000, horizon: 90 });
    expect(result.points[30]!.balanceMinor).toBe(70_000 - 30_000);
    expect(result.points[90]!.balanceMinor).toBe(10_000 - 90_000);
    expect(result.shortfallDay).not.toBeNull();
    expect(result.monthlyRoomMinor).toBe(-30_000);
  });

  it('reports the first day below zero and its date', () => {
    const result = scenarioSummary(base, { cutPct: 0, extraMonthlyMinor: 150_000, horizon: 90 });
    // Baseline falls $1,000 a day, extra bill $5,000 a day: day 17 is the first negative day.
    expect(result.shortfallDay).toBe(17);
    expect(result.points.find((p) => p.day === 17)!.balanceMinor).toBeLessThan(0);
    expect(result.shortfallDate).toBe(result.points.find((p) => p.day === 17)!.date);
    expect(runwayText(result)).toMatch(/^Below \$0 from /);
  });

  it('slices to the chosen horizon and clamps bad inputs', () => {
    const result = scenarioSummary(base, { cutPct: -20, extraMonthlyMinor: -500, horizon: 30 });
    expect(result.horizon).toBe(30);
    expect(result.points).toHaveLength(31);
    expect(result.lowMinor).toBe(70_000);
    expect(result.points.every((p) => p.day <= 30)).toBe(true);
    const capped = scenarioSummary(base, { cutPct: 400, extraMonthlyMinor: 0, horizon: 999 });
    expect(capped.horizon).toBe(90);
    expect(capped.points[90]!.balanceMinor).toBe(10_000 + 180_000);
  });
});

describe('chart helpers', () => {
  it('scales values into the padded box with y growing downward', () => {
    expect(chartY(0, 0, 100, 220, 10)).toBe(210);
    expect(chartY(100, 0, 100, 220, 10)).toBe(10);
    expect(chartY(50, 50, 50, 220, 10)).toBe(110);
    const pts = scalePoints([{ day: 0, value: 0 }, { day: 10, value: 100 }], 120, 100, 0, 100, 10, 10);
    expect(pts[0]).toEqual({ x: 10, y: 90 });
    expect(pts[1]).toEqual({ x: 110, y: 10 });
  });

  it('writes a line path and survives an empty series', () => {
    expect(linePath([])).toBe('');
    expect(linePath([{ x: 1.234, y: 5 }, { x: 2, y: 6.789 }])).toBe('M1.2 5.0 L2.0 6.8');
  });

  it('smooths a series through its points and maps it into a plot box', () => {
    expect(smoothLinePath([])).toBe('');
    expect(smoothLinePath([{ x: 0, y: 0 }, { x: 10, y: 10 }])).toBe(linePath([{ x: 0, y: 0 }, { x: 10, y: 10 }]));
    const pts = scaleSeries([{ day: 0, value: 0 }, { day: 5, value: 80 }, { day: 10, value: 100 }], { x: 20, y: 10, w: 100, h: 50 }, 0, 100, 10);
    expect(pts[0]).toEqual({ x: 20, y: 60 });
    expect(pts[2]).toEqual({ x: 120, y: 10 });
    expect(smoothLinePath(pts)).toMatch(/^M20\.0 60\.0 C.* 120\.0 10\.0$/);
  });

  it('rounds the y axis to readable ticks and only includes zero when the line is near it', () => {
    const high = niceAxis([243_582, 320_000]);
    expect(high.min).toBe(240_000);
    expect(high.max).toBe(320_000);
    expect(high.ticks).toEqual([240_000, 260_000, 280_000, 300_000, 320_000]);
    const nearZero = niceAxis([10_000, 100_000]);
    expect(nearZero.min).toBe(0);
    expect(nearZero.ticks).toContain(0);
  });
});

describe('askAnswers', () => {
  const answers = askAnswers({ patterns: patterns(), subscriptions: subscriptions(), forecast: forecast() });

  it('answers all four suggested questions from real inputs', () => {
    for (const q of ASK_QUESTIONS) expect(answers[q.id]).toBeDefined();
    expect(answers.spend!.headline).toBe('$2,374.51');
    expect(answers.spend!.rows.map((r) => r.label)).toEqual(['Housing', 'Groceries', 'Fun', 'Dining']);
    expect(answers.spend!.rows[0]!.sharePct).toBe(61);
    expect(answers.spend!.eyebrow).toContain('21 active days');
    expect(answers.cash!.headline).toBe('$100.00');
    expect(answers.cash!.rows.map((r) => r.label)).toEqual(['Day 30', 'Day 60', 'Day 90']);
    expect(answers.weekday!.headline).toBe('$203.06 avg');
    expect(answers.weekday!.eyebrow).toContain('Tuesday');
  });

  it('keeps aggregated subscription names that render on the page free of excluded names', () => {
    expect(answers.bills!.headline).toBe('$119.98 / mo');
    expect(answers.bills!.rows.map((r) => r.label)).toEqual(['Netflix', 'Spotify']);
    expect(answers.bills!.eyebrow).toContain('3 recurring');
  });

  it('returns no answers without data', () => {
    expect(askAnswers({})).toEqual({});
    expect(askAnswers({ patterns: null, subscriptions: null, forecast: null })).toEqual({});
  });
});

describe('heroPassData', () => {
  it('reads cash, credit, week remaining and the forecast low', () => {
    const data = heroPassData(
      {
        moneyProfile: { walletCashMinor: 320_000, creditOwedMinor: 45_000, weeklyBudgetMinor: 45_000 },
        patterns: { week: { remainingMinor: 38_690 } },
      } as never,
      forecast(),
    );
    expect(data).toEqual({
      cashMinor: 320_000,
      creditMinor: 45_000,
      weekLeftMinor: 38_690,
      lowMinor: 10_000,
      lowDate: '2027-03-15',
    });
    expect(heroPassData(null, forecast())).toBeNull();
    const noPatterns = heroPassData(
      { moneyProfile: { walletCashMinor: 1, creditOwedMinor: 0, weeklyBudgetMinor: 500 } } as never,
      null,
    );
    expect(noPatterns).toEqual({ cashMinor: 1, creditMinor: 0, weekLeftMinor: 500, lowMinor: null, lowDate: null });
  });
});
