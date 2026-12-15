import type { PatternDay } from '../../api.js';
import type { MoneyPlan } from '../money-plan.js';
import { dayKey, money } from '../format.js';

/** Quick amounts offered in the "What if I spend…" preview, in minor units. */
export const WHAT_IF_CHIPS = [1_000, 2_500, 5_000] as const;
export const WHAT_IF_STEP = 500;

export function clampWhatIf(extraMinor: number): number {
  if (!Number.isFinite(extraMinor)) return 0;
  return Math.max(0, Math.round(extraMinor));
}

/** Upper end of the what-if slider, always at least $100 and at least $50 above the chosen chips. */
export function whatIfMaxMinor(plan: Pick<MoneyPlan, 'budgetMinor' | 'cashMinor'>): number {
  const budget = plan.budgetMinor ?? 0;
  const cash = plan.cashMinor ?? 0;
  const base = budget > 0 ? budget : cash > 0 ? cash : 20_000;
  return Math.min(200_000, Math.max(10_000, Math.ceil((base * 1.5) / 1_000) * 1_000));
}

export interface WhatIfResult {
  extraMinor: number;
  budgetMinor: number | null;
  weekSpentBeforeMinor: number;
  weekSpentAfterMinor: number;
  weekLeftAfterMinor: number | null;
  overByMinor: number;
  covered: boolean;
  progressAfter: number;
  cashBeforeMinor: number | null;
  cashAfterMinor: number | null;
  cashShortByMinor: number;
  cashCovered: boolean;
}

/**
 * Pure what-if maths. Never touches the ledger: it takes the current weekly plan and cash
 * and asks what one extra spend would do to them.
 */
export function whatIfSpend(
  plan: Pick<MoneyPlan, 'budgetMinor' | 'weekSpentMinor' | 'cashMinor'>,
  extraMinor: number,
): WhatIfResult {
  const extra = clampWhatIf(extraMinor);
  const spentAfter = plan.weekSpentMinor + extra;
  const budget = plan.budgetMinor;
  const leftAfter = budget === null ? null : Math.max(0, budget - spentAfter);
  const overBy = budget === null ? 0 : Math.max(0, spentAfter - budget);
  const cashBefore = plan.cashMinor;
  const cashAfter = cashBefore === null ? null : cashBefore - extra;
  const cashShort = cashAfter === null ? 0 : Math.max(0, -cashAfter);
  return {
    extraMinor: extra,
    budgetMinor: budget,
    weekSpentBeforeMinor: plan.weekSpentMinor,
    weekSpentAfterMinor: spentAfter,
    weekLeftAfterMinor: leftAfter,
    overByMinor: overBy,
    covered: budget === null ? true : overBy === 0,
    progressAfter: budget && budget > 0 ? spentAfter / budget : 0,
    cashBeforeMinor: cashBefore,
    cashAfterMinor: cashAfter,
    cashShortByMinor: cashShort,
    cashCovered: cashAfter === null ? true : cashAfter >= 0,
  };
}

/** The main sentence under the what-if slider, in plain encouraging words. */
export function whatIfLine(result: WhatIfResult, currency = 'USD'): string {
  if (result.extraMinor <= 0) {
    return 'Pick an amount to preview it here. Nothing is spent or saved.';
  }
  if (result.budgetMinor !== null) {
    if (result.covered) {
      return `Still covered — ${money(result.weekLeftAfterMinor ?? 0, currency)} left this week.`;
    }
    return `That dips ${money(result.overByMinor, currency)} into what's left.`;
  }
  if (result.cashBeforeMinor !== null) {
    if (result.cashCovered) {
      return `Still covered — ${money(result.cashAfterMinor ?? 0, currency)} left in cash.`;
    }
    return `That dips ${money(result.cashShortByMinor, currency)} into what's left in cash.`;
  }
  return 'Add a weekly plan to see what this would do to your week.';
}

/** A second line about the cash buffer when a weekly plan already answered the week. */
export function whatIfCashNote(result: WhatIfResult, currency = 'USD'): string | null {
  if (result.extraMinor <= 0) return null;
  if (result.budgetMinor === null) return null;
  if (result.cashBeforeMinor === null) return null;
  if (result.cashCovered) {
    return `Cash buffer stays at ${money(result.cashAfterMinor ?? 0, currency)}.`;
  }
  return `Cash buffer dips ${money(result.cashShortByMinor, currency)} below zero.`;
}

export type WalletMood = 'happy' | 'thinking' | 'alert' | 'idle';

/** What the wallet mascot should feel: alert when cards outrun cash, thinking when tight, happy on track. */
export function walletMood(
  plan: Pick<MoneyPlan, 'hasBaseline' | 'budgetMinor' | 'weekProgress' | 'overBudget' | 'cashMinor' | 'creditMinor'>,
): WalletMood {
  if (plan.creditMinor > 0 && plan.cashMinor !== null && plan.creditMinor > plan.cashMinor) return 'alert';
  if (!plan.hasBaseline) return 'idle';
  if (plan.overBudget || plan.budgetMinor === null || plan.weekProgress >= 0.85) return 'thinking';
  if (plan.cashMinor !== null && plan.cashMinor <= 0) return 'thinking';
  return 'happy';
}

/** Plain words for the mascot mood, always shown as text so the mood is never colour-only. */
export function walletMoodLabel(mood: WalletMood): string {
  switch (mood) {
    case 'alert':
      return 'Card balance is above your cash';
    case 'thinking':
      return 'A tight week — go gently';
    case 'happy':
      return 'On track this week';
    default:
      return 'Ready when you are';
  }
}

export interface WeekBar {
  key: string;
  label: string;
  shortLabel: string;
  amountMinor: number;
  heightPct: number;
  isToday: boolean;
}

/** The last seven days of real daily spend, scaled for a small bar chart. */
export function weekBars(days: readonly PatternDay[], now = new Date(), count = 7): WeekBar[] {
  const window = days.slice(-count);
  const max = Math.max(1, ...window.map((day) => day.spendMinor));
  const today = dayKey(now);
  return window.map((day, index) => {
    const date = new Date(`${day.date}T12:00:00`);
    const valid = !Number.isNaN(date.getTime());
    const shortLabel = valid ? date.toLocaleDateString('en-US', { weekday: 'short' }) : day.date;
    const label = valid ? date.toLocaleDateString('en-US', { weekday: 'narrow' }) : day.date.slice(0, 1);
    return {
      key: day.date || String(index),
      label,
      shortLabel,
      amountMinor: day.spendMinor,
      heightPct: day.spendMinor <= 0 ? 4 : Math.max(10, Math.round((day.spendMinor / max) * 100)),
      isToday: day.date === today,
    };
  });
}

/** Position in the pass fan: 0 is the front pass, 1 the next one behind it, and so on. */
export function passPosition(index: number, activeIndex: number, total: number): number {
  if (total <= 0) return 0;
  return ((index - activeIndex) % total + total) % total;
}

export function nextPassIndex(activeIndex: number, total: number, step = 1): number {
  if (total <= 0) return 0;
  return ((activeIndex + step) % total + total) % total;
}

/** Human status for the weekly plan gauge. */
export function weekLine(
  plan: Pick<MoneyPlan, 'budgetMinor' | 'weekSpentMinor' | 'weekLeftMinor' | 'weekProgress' | 'overBudget'>,
  currency = 'USD',
): string {
  const budget = plan.budgetMinor;
  if (budget === null) return 'No weekly plan yet. Set one to give this week a shape.';
  if (plan.overBudget) {
    return `A little over by ${money(plan.weekSpentMinor - budget, currency)} — next week starts fresh.`;
  }
  const left = money(plan.weekLeftMinor ?? 0, currency);
  if (plan.weekProgress >= 0.85) return `Nearly there — ${left} left this week.`;
  if (plan.weekProgress >= 0.5) return `On pace — ${left} left this week.`;
  return `Plenty of room — ${left} left this week.`;
}
