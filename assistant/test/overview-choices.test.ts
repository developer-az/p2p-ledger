import { describe, expect, it } from 'vitest';
import type { PatternDay } from '../src/web/api.js';
import {
  WHAT_IF_CHIPS,
  nextPassIndex,
  passPosition,
  walletMood,
  walletMoodLabel,
  weekBars,
  weekLine,
  whatIfCashNote,
  whatIfLine,
  whatIfMaxMinor,
  whatIfSpend,
} from '../src/web/app/overview/overview-math.js';

const plan = { budgetMinor: 45_000, weekSpentMinor: 12_000, cashMinor: 200_000 };
const now = new Date(2026, 11, 14, 12, 0, 0);

function days(...spends: number[]): PatternDay[] {
  return spends.map((spendMinor, index) => ({
    date: `2026-12-${String(8 + index).padStart(2, '0')}`,
    spendMinor,
    incomeMinor: 0,
    count: spendMinor > 0 ? 1 : 0,
  }));
}

describe('what-if spend preview', () => {
  it('stays covered inside the weekly plan', () => {
    const result = whatIfSpend(plan, 2_500);
    expect(result.extraMinor).toBe(2_500);
    expect(result.weekSpentAfterMinor).toBe(14_500);
    expect(result.weekLeftAfterMinor).toBe(30_500);
    expect(result.overByMinor).toBe(0);
    expect(result.covered).toBe(true);
    expect(result.progressAfter).toBeCloseTo(14_500 / 45_000, 6);
    expect(result.cashAfterMinor).toBe(197_500);
    expect(result.cashCovered).toBe(true);
    expect(whatIfLine(result)).toBe('Still covered — $305.00 left this week.');
    expect(whatIfCashNote(result)).toBe('Cash buffer stays at $1,975.00.');
  });

  it('lands exactly on the plan as still covered', () => {
    const result = whatIfSpend({ ...plan, weekSpentMinor: 40_000 }, 5_000);
    expect(result.overByMinor).toBe(0);
    expect(result.weekLeftAfterMinor).toBe(0);
    expect(result.covered).toBe(true);
    expect(whatIfLine(result)).toBe('Still covered — $0.00 left this week.');
  });

  it('reports how far it dips into what is left when over the plan', () => {
    const result = whatIfSpend({ ...plan, weekSpentMinor: 40_000 }, 10_000);
    expect(result.covered).toBe(false);
    expect(result.overByMinor).toBe(5_000);
    expect(result.weekLeftAfterMinor).toBe(0);
    expect(result.progressAfter).toBeGreaterThan(1);
    expect(whatIfLine(result)).toBe("That dips $50.00 into what's left.");
    expect(whatIfCashNote(result)).toBe('Cash buffer stays at $1,900.00.');
  });

  it('tracks cash when no weekly plan exists and warns when cash dips below zero', () => {
    const covered = whatIfSpend({ budgetMinor: null, weekSpentMinor: 0, cashMinor: 5_000 }, 2_500);
    expect(covered.weekLeftAfterMinor).toBeNull();
    expect(covered.covered).toBe(true);
    expect(whatIfLine(covered)).toBe('Still covered — $25.00 left in cash.');
    expect(whatIfCashNote(covered)).toBeNull();

    const short = whatIfSpend({ budgetMinor: null, weekSpentMinor: 0, cashMinor: 1_000 }, 2_500);
    expect(short.cashAfterMinor).toBe(-1_500);
    expect(short.cashShortByMinor).toBe(1_500);
    expect(short.cashCovered).toBe(false);
    expect(whatIfLine(short)).toBe("That dips $15.00 into what's left in cash.");
  });

  it('names the cash buffer dip when a weekly plan already answered the week', () => {
    const result = whatIfSpend({ budgetMinor: 100_000, weekSpentMinor: 0, cashMinor: 1_000 }, 2_500);
    expect(result.covered).toBe(true);
    expect(whatIfCashNote(result)).toBe('Cash buffer dips $15.00 below zero.');
  });

  it('handles a zero choice, missing plans and odd inputs', () => {
    const zero = whatIfSpend(plan, 0);
    expect(whatIfLine(zero)).toBe('Pick an amount to preview it here. Nothing is spent or saved.');
    expect(whatIfCashNote(zero)).toBeNull();

    const nothing = whatIfSpend({ budgetMinor: null, weekSpentMinor: 0, cashMinor: null }, 2_500);
    expect(whatIfLine(nothing)).toBe('Add a weekly plan to see what this would do to your week.');

    expect(whatIfSpend(plan, -500).extraMinor).toBe(0);
    expect(whatIfSpend(plan, Number.NaN).extraMinor).toBe(0);
    expect(whatIfSpend(plan, 2_500.4).extraMinor).toBe(2_500);
    expect(WHAT_IF_CHIPS).toEqual([1_000, 2_500, 5_000]);
  });

  it('sizes the slider from the real plan with a sensible floor and cap', () => {
    expect(whatIfMaxMinor({ budgetMinor: 45_000, cashMinor: 0 })).toBe(68_000);
    expect(whatIfMaxMinor({ budgetMinor: null, cashMinor: 0 })).toBe(30_000);
    expect(whatIfMaxMinor({ budgetMinor: 500_000, cashMinor: 0 })).toBe(200_000);
  });
});

describe('wallet mood', () => {
  const base = {
    hasBaseline: true,
    budgetMinor: 45_000,
    weekProgress: 0.3,
    overBudget: false,
    cashMinor: 200_000,
    creditMinor: 25_000,
  };

  it('is happy on track, thinking when tight, alert when cards pass cash', () => {
    expect(walletMood(base)).toBe('happy');
    expect(walletMood({ ...base, weekProgress: 0.9 })).toBe('thinking');
    expect(walletMood({ ...base, overBudget: true, weekProgress: 1.1 })).toBe('thinking');
    expect(walletMood({ ...base, creditMinor: 250_000 })).toBe('alert');
    expect(walletMood({ ...base, creditMinor: 0, weekProgress: 0.5 })).toBe('happy');
    expect(walletMood({ ...base, hasBaseline: false })).toBe('idle');
  });

  it('gives every mood plain words', () => {
    for (const mood of ['happy', 'thinking', 'alert', 'idle'] as const) {
      expect(walletMoodLabel(mood).length).toBeGreaterThan(4);
    }
  });
});

describe('week bars and week words', () => {
  it('scales the last seven days against the biggest day and marks today', () => {
    const bars = weekBars(days(0, 1_000, 2_000, 0, 4_000, 0, 1_000), now);
    expect(bars).toHaveLength(7);
    expect(bars[0]).toMatchObject({ label: 'T', shortLabel: 'Tue', amountMinor: 0, heightPct: 4, isToday: false });
    expect(bars[1]).toMatchObject({ amountMinor: 1_000, heightPct: 25 });
    expect(bars[2]).toMatchObject({ amountMinor: 2_000, heightPct: 50 });
    expect(bars[4]).toMatchObject({ amountMinor: 4_000, heightPct: 100 });
    expect(bars[6]).toMatchObject({ shortLabel: 'Mon', isToday: true, amountMinor: 1_000 });
  });

  it('returns an empty list without days', () => {
    expect(weekBars([], now)).toEqual([]);
  });

  it('describes the week in friendly, accurate words', () => {
    const base = { budgetMinor: 45_000, weekSpentMinor: 12_000, weekLeftMinor: 33_000, weekProgress: 12_000 / 45_000, overBudget: false };
    expect(weekLine(base)).toBe('Plenty of room — $330.00 left this week.');
    expect(weekLine({ ...base, weekSpentMinor: 25_000, weekLeftMinor: 20_000, weekProgress: 0.55 })).toBe('On pace — $200.00 left this week.');
    expect(weekLine({ ...base, weekSpentMinor: 40_000, weekLeftMinor: 5_000, weekProgress: 0.9 })).toBe('Nearly there — $50.00 left this week.');
    expect(weekLine({ ...base, weekSpentMinor: 47_000, weekLeftMinor: 0, weekProgress: 1.04, overBudget: true })).toBe(
      'A little over by $20.00 — next week starts fresh.',
    );
    expect(weekLine({ ...base, budgetMinor: null, weekLeftMinor: null })).toBe(
      'No weekly plan yet. Set one to give this week a shape.',
    );
  });
});

describe('pass fan ordering', () => {
  it('puts the active pass at the front and cycles with wraparound', () => {
    expect([0, 1, 2, 3].map((i) => passPosition(i, 0, 4))).toEqual([0, 1, 2, 3]);
    expect([0, 1, 2, 3].map((i) => passPosition(i, 2, 4))).toEqual([2, 3, 0, 1]);
    expect(passPosition(0, 0, 0)).toBe(0);
    expect(nextPassIndex(0, 4)).toBe(1);
    expect(nextPassIndex(3, 4)).toBe(0);
    expect(nextPassIndex(0, 4, -1)).toBe(3);
    expect(nextPassIndex(0, 0)).toBe(0);
  });
});
