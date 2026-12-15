import { describe, expect, it } from 'vitest';
import { defaultFinancialContext, type FinancialContext } from '../src/server/financial-context.js';
import {
  buildFinancialIntelligence,
  choosePromotedCard,
  recurringFromSubscriptions,
  type RecurringOutflow,
} from '../src/server/financial-intelligence.js';
import { type SavingsGoal } from '../src/server/goals.js';
import { defaultMoneyProfile, type MoneyProfile } from '../src/server/personal-finance.js';
import type { SpendCategory, SpendLogEntry } from '../src/server/spend-log.js';

const ACCOUNT = '00000000-0000-4000-8000-000000000001';
const NOW = new Date('2026-12-10T15:00:00Z');

function profile(patch: Partial<MoneyProfile> = {}): MoneyProfile {
  return {
    ...defaultMoneyProfile(ACCOUNT, 'USD', new Date('2026-12-01T00:00:00Z')),
    periodStart: '2026-12-01T00:00:00.000Z',
    walletCashMinor: 30_000,
    creditOwedMinor: 0,
    weeklyBudgetMinor: null,
    spendLogsAffectWallet: true,
    ...patch,
  };
}

function context(patch: Partial<FinancialContext> = {}): FinancialContext {
  return {
    ...defaultFinancialContext(ACCOUNT, NOW),
    nextPayday: '2026-12-17',
    ...patch,
  };
}

function spend(amountMinor: number, category: SpendCategory, occurredAt: string): SpendLogEntry {
  return {
    id: `${category}-${occurredAt}-${amountMinor}`,
    accountId: ACCOUNT,
    amountMinor,
    currency: 'USD',
    category,
    note: null,
    occurredAt,
    source: 'manual',
    createdAt: occurredAt,
  };
}

function goal(patch: Partial<SavingsGoal> & Pick<SavingsGoal, 'title' | 'category' | 'targetMinor'>): SavingsGoal {
  return {
    id: patch.id ?? patch.title,
    accountId: ACCOUNT,
    savedMinor: 0,
    monthlyContributionMinor: 0,
    targetDate: null,
    priority: 0,
    archived: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...patch,
  };
}

function report(input: {
  profile?: MoneyProfile;
  context?: FinancialContext;
  spends?: SpendLogEntry[];
  incomes?: { id: string; accountId: string; amountMinor: number; currency: string; source: 'salary'; note: null; occurredAt: string; createdAt: string }[];
  goals?: SavingsGoal[];
  recurring?: RecurringOutflow[];
  now?: Date;
}) {
  return buildFinancialIntelligence({
    profile: input.profile ?? profile(),
    spends: input.spends ?? [],
    incomes: input.incomes ?? [],
    goals: input.goals ?? [],
    context: input.context ?? context(),
    now: input.now ?? NOW,
    recurring: input.recurring,
  });
}

describe('financial intelligence', () => {
  it('divides leftover cash across the days until payday and floors the cents', () => {
    const result = report({});
    expect(result.breakdown.daysUntilPayday).toBe(7);
    expect(result.breakdown.cardBufferMinor).toBe(1_500);
    expect(result.breakdown.billsBeforePaydayMinor).toBe(0);
    expect(result.breakdown.reservedGoalAllocationMinor).toBe(0);
    expect(result.breakdown.poolMinor).toBe(28_500);
    expect(result.breakdown.dividedAcrossDays).toBe(true);
    expect(result.safeToSpendTodayMinor).toBe(4_071);
  });

  it('holds back prorated bills, the next subscription charge, and goal contributions', () => {
    const result = report({
      context: context({ nextPayday: '2026-12-20', monthlyFixedBillsMinor: 3_000 }),
      goals: [goal({ title: 'Japan Trip', category: 'travel', targetMinor: 200_000, monthlyContributionMinor: 30_000 })],
      recurring: [
        { label: 'Netflix', amountMinor: 500, nextAt: '2026-12-20T15:00:00Z', monthlyMinor: 500 },
        { label: 'Later', amountMinor: 9_999, nextAt: '2026-12-21T00:00:00Z', monthlyMinor: 0 },
      ],
    });
    expect(result.breakdown.daysUntilPayday).toBe(10);
    expect(result.breakdown.billsBeforePaydayMinor).toBe(1_500);
    expect(result.breakdown.reservedGoalAllocationMinor).toBe(10_000);
    expect(result.breakdown.poolMinor).toBe(30_000 - 1_500 - 10_000 - 1_500);
    expect(result.safeToSpendTodayMinor).toBe(1_700);
    expect(result.monthlyBurnMinor).toBe(3_500);
    expect(result.emergencyRunwayMonths).toBe(8.6);
  });

  it('uses the whole remaining pool when payday is today', () => {
    const result = report({
      profile: profile({ walletCashMinor: 10_000 }),
      context: context({ nextPayday: '2026-12-10' }),
      goals: [goal({ title: 'Trip', category: 'travel', targetMinor: 50_000, monthlyContributionMinor: 20_000 })],
      recurring: [{ label: 'Phone', amountMinor: 500, nextAt: '2026-12-10T12:00:00Z', monthlyMinor: 500 }],
    });
    expect(result.breakdown.daysUntilPayday).toBe(0);
    expect(result.breakdown.paydayStatus).toBe('today');
    expect(result.breakdown.dividedAcrossDays).toBe(false);
    expect(result.breakdown.reservedGoalAllocationMinor).toBe(0);
    expect(result.breakdown.billsBeforePaydayMinor).toBe(500);
    expect(result.safeToSpendTodayMinor).toBe(8_000);
  });

  it('returns null when cash is unknown and never treats logged spend as the cash balance', () => {
    const result = report({
      profile: profile({ walletCashMinor: null }),
      spends: [spend(99_999, 'shopping', '2026-12-08T12:00:00Z')],
    });
    expect(result.safeToSpendTodayMinor).toBeNull();
    expect(result.breakdown.spendableCashMinor).toBeNull();
    expect(result.emergencyRunwayMonths).toBeNull();
    expect(result.pointers.some((line) => line.includes('P2P ledger'))).toBe(true);
  });

  it('returns null when payday is missing, invalid, or already past', () => {
    expect(report({ context: context({ nextPayday: null }) }).safeToSpendTodayMinor).toBeNull();
    expect(report({ context: context({ nextPayday: 'soon' }) }).breakdown.paydayStatus).toBe('missing');
    const past = report({ context: context({ nextPayday: '2026-12-01' }) });
    expect(past.breakdown.paydayStatus).toBe('past');
    expect(past.safeToSpendTodayMinor).toBeNull();
    expect(past.breakdown.poolMinor).toBeNull();
    expect(past.pointers.some((line) => line.includes('already passed'))).toBe(true);
  });

  it('returns zero instead of a negative daily amount when cash is already short', () => {
    const result = report({
      profile: profile({ walletCashMinor: 1_000 }),
      spends: [spend(5_000, 'groceries', '2026-12-05T12:00:00Z')],
    });
    expect(result.breakdown.spendableCashMinor).toBe(-4_000);
    expect(result.safeToSpendTodayMinor).toBe(0);
    expect(result.emergencyRunwayMonths).toBe(0);
  });

  it('follows wallet rules: income in, spend only when the profile says so', () => {
    const incomes = [{
      id: 'in',
      accountId: ACCOUNT,
      amountMinor: 2_000,
      currency: 'USD',
      source: 'salary' as const,
      note: null,
      occurredAt: '2026-12-05T12:00:00Z',
      createdAt: '2026-12-05T12:00:00Z',
    }, {
      id: 'old',
      accountId: ACCOUNT,
      amountMinor: 9_000,
      currency: 'USD',
      source: 'salary' as const,
      note: null,
      occurredAt: '2026-11-01T12:00:00Z',
      createdAt: '2026-11-01T12:00:00Z',
    }];
    const spends = [spend(4_000, 'groceries', '2026-12-06T12:00:00Z')];
    const subtracting = report({
      profile: profile({ walletCashMinor: 10_000 }),
      spends,
      incomes,
    });
    const historical = report({
      profile: profile({ walletCashMinor: 10_000, spendLogsAffectWallet: false }),
      spends,
      incomes,
    });
    expect(subtracting.breakdown.spendableCashMinor).toBe(8_000);
    expect(historical.breakdown.spendableCashMinor).toBe(12_000);
  });

  it('caps the card buffer and keeps a small balance from being spent', () => {
    const large = report({
      profile: profile({ walletCashMinor: 1_000_000 }),
      context: context({ nextPayday: '2026-12-11' }),
    });
    expect(large.breakdown.cardBufferMinor).toBe(10_000);
    expect(large.safeToSpendTodayMinor).toBe(990_000);

    const tiny = report({
      profile: profile({ walletCashMinor: 1_000 }),
      context: context({ nextPayday: '2026-12-14' }),
    });
    expect(tiny.breakdown.cardBufferMinor).toBe(1_000);
    expect(tiny.safeToSpendTodayMinor).toBe(0);
  });

  it('estimates a goal pace and a dining trim without inventing an interest rate', () => {
    const result = report({
      profile: profile({ creditOwedMinor: 40_000 }),
      goals: [
        goal({ title: 'Japan Trip', category: 'travel', targetMinor: 55_000, monthlyContributionMinor: 10_000 }),
        goal({ title: 'Cards', category: 'debt_freedom', targetMinor: 40_000, monthlyContributionMinor: 10_000, priority: 1 }),
      ],
      spends: [spend(12_000, 'dining', '2026-12-08T12:00:00Z')],
    });
    const text = result.pointers.join(' ');
    expect(text).toContain("you'll hit Japan Trip in 5.5 months");
    expect(text).toContain('about 12 weeks closer');
    expect(text).toContain('about 4 months to clear');
    expect(text).toContain("APR isn't on file");
    expect(text).not.toMatch(/\d+(\.\d+)?%/);
    expect(result.goalPaces[0]?.days).toBe(165);
    expect(result.promotedCard).toBe('debt_paydown');
  });

  it('measures emergency runway from bills, then from recent spend, and counts days to a funded goal', () => {
    const funded = report({
      profile: profile({ walletCashMinor: 300_000 }),
      context: context({ monthlyFixedBillsMinor: 100_000, emergencyTargetMonths: 3 }),
      goals: [goal({
        title: 'Emergency fund',
        category: 'emergency',
        targetMinor: 90_000,
        savedMinor: 0,
        monthlyContributionMinor: 30_000,
      })],
    });
    expect(funded.emergencyRunwayMonths).toBe(3);
    expect(funded.daysToEmergencyMilestone).toBe(90);
    expect(funded.pointers.some((line) => line.includes('3-month safety target'))).toBe(true);

    const observed = report({
      profile: profile({ walletCashMinor: 100_000, spendLogsAffectWallet: false }),
      context: context({ monthlyFixedBillsMinor: 0 }),
      spends: [spend(50_000, 'groceries', '2026-12-08T12:00:00Z')],
    });
    expect(observed.monthlyBurnMinor).toBe(50_000);
    expect(observed.emergencyRunwayMonths).toBe(2);

    const unknown = report({
      profile: profile({ walletCashMinor: 10_000 }),
      context: context({ monthlyFixedBillsMinor: 0 }),
    });
    expect(unknown.emergencyRunwayMonths).toBeNull();
    expect(unknown.daysToEmergencyMilestone).toBeNull();
  });

  it('promotes one card from debt, overspend, irregular pay, or an open goal', () => {
    expect(choosePromotedCard({
      creditOwedMinor: 20_000,
      spendableCashMinor: 30_000,
      primaryFocus: 'save_goal',
      payCadence: 'monthly',
      overspent: false,
      hasActiveGoal: true,
    })).toBe('debt_paydown');

    expect(choosePromotedCard({
      creditOwedMinor: 5_000,
      spendableCashMinor: 100_000,
      primaryFocus: 'pay_debt',
      payCadence: 'monthly',
      overspent: false,
      hasActiveGoal: true,
    })).toBe('debt_paydown');

    expect(choosePromotedCard({
      creditOwedMinor: 25_000,
      spendableCashMinor: 100_000,
      primaryFocus: 'save_goal',
      payCadence: 'monthly',
      overspent: false,
      hasActiveGoal: false,
    })).toBe('debt_paydown');

    expect(choosePromotedCard({
      creditOwedMinor: 5_000,
      spendableCashMinor: 100_001,
      primaryFocus: 'save_goal',
      payCadence: 'irregular',
      overspent: true,
      hasActiveGoal: true,
    })).toBe('overspend_trim');

    expect(choosePromotedCard({
      creditOwedMinor: 0,
      spendableCashMinor: 100_000,
      primaryFocus: 'save_goal',
      payCadence: 'irregular',
      overspent: false,
      hasActiveGoal: true,
    })).toBe('buffer_builder');

    expect(choosePromotedCard({
      creditOwedMinor: 5_000,
      spendableCashMinor: 100_000,
      primaryFocus: 'save_goal',
      payCadence: 'monthly',
      overspent: false,
      hasActiveGoal: true,
    })).toBe('goal_momentum');

    const steady = report({});
    expect(steady.promotedCard).toBe('steady');

    const over = report({
      context: context({ payCadence: 'irregular', categoryCaps: { dining: 1_000 } }),
      goals: [goal({ title: 'Trip', category: 'travel', targetMinor: 10_000, monthlyContributionMinor: 1_000 })],
      spends: [spend(2_000, 'dining', '2026-12-08T12:00:00Z')],
    });
    expect(over.promotedCard).toBe('overspend_trim');
    expect(over.pointers.some((line) => line.includes('Dining is $10.00 over its weekly cap'))).toBe(true);

    const saved = report({
      goals: [goal({ title: 'Done', category: 'travel', targetMinor: 100, savedMinor: 100 })],
    });
    expect(saved.promotedCard).toBe('steady');
    expect(saved.goalPaces[0]?.remainingMinor).toBe(0);

    const archived = report({
      goals: [goal({ title: 'Old', category: 'travel', targetMinor: 100, archived: true })],
    });
    expect(archived.goalPaces).toEqual([]);
    expect(archived.promotedCard).toBe('steady');
  });

  it('maps subscription streams onto recurring outflows', () => {
    const rows = recurringFromSubscriptions({
      streams: [{
        id: 's',
        merchant: 'NETFLIX.COM',
        serviceKey: 'netflix',
        serviceName: 'Netflix',
        category: 'entertainment',
        cadence: 'monthly',
        amountMinor: 1599,
        monthlyMinor: 1599,
        annualMinor: 19188,
        lastChargeAt: '2026-12-01T00:00:00Z',
        nextChargeAt: '2027-01-01T00:00:00Z',
        charges: [],
        priceHistory: [],
        priceChange: null,
        priceCreep: false,
        confidence: 1,
        trialToPaid: false,
        trialChargeMinor: null,
        markedToCancel: false,
        markedAt: null,
      }],
    });
    expect(rows).toEqual([{
      label: 'Netflix',
      amountMinor: 1599,
      nextAt: '2027-01-01T00:00:00Z',
      monthlyMinor: 1599,
    }]);
  });

  it('rejects an invalid clock', () => {
    expect(() => report({ now: new Date('not-a-date') })).toThrow(/now is invalid/);
  });
});
