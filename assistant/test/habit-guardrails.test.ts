import { describe, expect, it } from 'vitest';
import { assessHabitGuardrail } from '../src/server/habit-guardrails.js';

const base = {
  weeklyCaps: { dining: 10_000 },
  spentThisWeekByCategory: { dining: 8_000 },
  monthlyContributionMinor: 30_000,
  goalTitle: 'Emergency Fund',
};

describe('habit guardrails', () => {
  it('estimates a 4 day goal delay in strict mode and does not block the spend', () => {
    const result = assessHabitGuardrail({
      ...base,
      strictness: 'strict',
      proposed: { amountMinor: 6_000, category: 'dining' },
    });
    expect(result.status).toBe('cap_exceeded');
    expect(result.categoryOverMinor).toBe(4_000);
    expect(result.goalDelayDays).toBe(4);
    expect(result.needsConfirmation).toBe(true);
    expect(result.message).toBe(
      'Dining would go $40.00 over its weekly cap. This pushes Emergency Fund back by 4 days.',
    );
  });

  it('warns without a delay outside strict mode', () => {
    const balanced = assessHabitGuardrail({
      ...base,
      strictness: 'balanced',
      proposed: { amountMinor: 6_000, category: 'dining' },
    });
    expect(balanced.status).toBe('cap_exceeded');
    expect(balanced.goalDelayDays).toBeNull();
    expect(balanced.needsConfirmation).toBe(false);
    expect(balanced.message).toBe('Dining would go $40.00 over its weekly cap.');

    const gentle = assessHabitGuardrail({
      ...base,
      strictness: 'gentle',
      proposed: { amountMinor: 6_000, category: 'dining' },
    });
    expect(gentle.needsConfirmation).toBe(false);
    expect(gentle.goalDelayDays).toBeNull();
  });

  it('marks 80% as watch and 100% as still under the cap', () => {
    const watch = assessHabitGuardrail({
      strictness: 'balanced',
      weeklyCaps: { dining: 10_000 },
      spentThisWeekByCategory: { dining: 7_000 },
      proposed: { amountMinor: 1_000, category: 'dining' },
    });
    expect(watch.status).toBe('watch');
    expect(watch.message).toBe('Dining would reach 80% of its weekly cap. Still under the cap.');

    const atCap = assessHabitGuardrail({
      strictness: 'balanced',
      weeklyCaps: { dining: 10_000 },
      spentThisWeekByCategory: { dining: 8_000 },
      proposed: { amountMinor: 2_000, category: 'dining' },
    });
    expect(atCap.status).toBe('watch');
    expect(atCap.categoryOverMinor).toBe(0);

    const under = assessHabitGuardrail({
      strictness: 'balanced',
      weeklyCaps: { dining: 10_000 },
      spentThisWeekByCategory: {},
      proposed: { amountMinor: 7_999, category: 'dining' },
    });
    expect(under.status).toBe('on_track');
  });

  it('uses the larger overage when a spend trips both the category cap and the weekly budget', () => {
    const result = assessHabitGuardrail({
      strictness: 'strict',
      weeklyCaps: { dining: 10_000 },
      weeklyBudgetMinor: 20_000,
      spentThisWeekByCategory: { dining: 8_000, groceries: 6_000 },
      proposed: { amountMinor: 7_000, category: 'dining' },
      monthlyContributionMinor: 30_000,
      goalTitle: 'Emergency Fund',
    });
    expect(result.categoryOverMinor).toBe(5_000);
    expect(result.weeklyOverMinor).toBe(1_000);
    expect(result.goalDelayDays).toBe(5);
  });

  it('counts a weekly budget miss even when the category is fine', () => {
    const result = assessHabitGuardrail({
      strictness: 'strict',
      weeklyCaps: { dining: 50_000 },
      weeklyBudgetMinor: 10_000,
      spentThisWeekByCategory: { groceries: 9_000 },
      proposed: { amountMinor: 2_000, category: 'dining' },
      monthlyContributionMinor: 30_000,
      goalTitle: 'Emergency Fund',
    });
    expect(result.status).toBe('cap_exceeded');
    expect(result.categoryOverMinor).toBe(0);
    expect(result.weeklyOverMinor).toBe(1_000);
    expect(result.goalDelayDays).toBe(1);
    expect(result.message).toContain('over the weekly budget');
    expect(result.message).toContain('back by 1 day');
  });

  it('estimates a delay for a large strict-mode spend that still fits under the caps', () => {
    const hit = assessHabitGuardrail({
      strictness: 'strict',
      weeklyCaps: { dining: 20_000 },
      spentThisWeekByCategory: {},
      proposed: { amountMinor: 6_000, category: 'dining' },
      monthlyContributionMinor: 30_000,
      goalTitle: 'Emergency Fund',
    });
    expect(hit.status).toBe('on_track');
    expect(hit.goalDelayDays).toBe(6);
    expect(hit.needsConfirmation).toBe(true);
    expect(hit.message).toBe(
      'This stays inside the weekly caps. This pushes Emergency Fund back by 6 days.',
    );

    const small = assessHabitGuardrail({
      strictness: 'strict',
      weeklyCaps: { dining: 20_000 },
      spentThisWeekByCategory: {},
      proposed: { amountMinor: 4_000, category: 'dining' },
      monthlyContributionMinor: 30_000,
      goalTitle: 'Emergency Fund',
    });
    expect(small.goalDelayDays).toBeNull();
    expect(small.needsConfirmation).toBe(false);
  });

  it('leaves the delay unknown when no contribution rate is on file', () => {
    const result = assessHabitGuardrail({
      strictness: 'strict',
      weeklyCaps: { dining: 10_000 },
      spentThisWeekByCategory: { dining: 8_000 },
      proposed: { amountMinor: 6_000, category: 'dining' },
      monthlyContributionMinor: null,
    });
    expect(result.goalDelayDays).toBeNull();
    expect(result.needsConfirmation).toBe(true);
    expect(result.message).toContain('delay is unknown');
  });

  it('treats a zero cap as already exceeded and a missing cap as open', () => {
    const zero = assessHabitGuardrail({
      strictness: 'gentle',
      weeklyCaps: { dining: 0 },
      spentThisWeekByCategory: {},
      proposed: { amountMinor: 1, category: 'dining' },
    });
    expect(zero.status).toBe('cap_exceeded');

    const open = assessHabitGuardrail({
      strictness: 'balanced',
      weeklyCaps: {},
      spentThisWeekByCategory: {},
      proposed: { amountMinor: 1_000, category: 'dining' },
    });
    expect(open.status).toBe('on_track');
    expect(open.capMinor).toBeNull();
    expect(open.message).toBe('No weekly cap applies to dining.');
  });

  it('rejects a spend that is not a whole number of minor units', () => {
    expect(() => assessHabitGuardrail({
      strictness: 'balanced',
      weeklyCaps: {},
      spentThisWeekByCategory: {},
      proposed: { amountMinor: -1, category: 'dining' },
    })).toThrow(/proposed amount/);
    expect(() => assessHabitGuardrail({
      strictness: 'balanced',
      weeklyCaps: {},
      spentThisWeekByCategory: {},
      proposed: { amountMinor: 10.5, category: 'dining' },
    })).toThrow(/proposed amount/);
  });
});
