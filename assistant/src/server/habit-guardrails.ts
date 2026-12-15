import type { HabitStrictness } from './financial-context.js';
import { formatMoney, MAX_MINOR_UI } from './money.js';
import { SPEND_CATEGORIES, type SpendCategory } from './spend-log.js';

export const HABIT_STATUSES = ['on_track', 'watch', 'cap_exceeded'] as const;
export type HabitStatus = (typeof HABIT_STATUSES)[number];

/**
 * A category is "watch" once this week's spend reaches 80% of its cap,
 * and "cap_exceeded" only once it goes past the cap.
 */
export const WATCH_RATIO_NUMERATOR = 4;
export const WATCH_RATIO_DENOMINATOR = 5;

/**
 * In strict mode, a single discretionary spend at least this large still
 * estimates a goal delay when it fits under every cap. $50.
 */
export const STRICT_SINGLE_SPEND_MINOR = 5_000;

export interface ProposedSpend {
  amountMinor: number;
  category: SpendCategory;
}

export interface HabitGuardrailInput {
  strictness: HabitStrictness;
  /** Weekly caps in minor units. A missing category has no cap. */
  weeklyCaps: Partial<Record<SpendCategory, number>>;
  /** Spend already logged this week, by category, in minor units. */
  spentThisWeekByCategory: Partial<Record<SpendCategory, number>>;
  proposed: ProposedSpend;
  weeklyBudgetMinor?: number | null;
  /** Monthly amount going to the goal. Null or 0 means the delay cannot be estimated. */
  monthlyContributionMinor?: number | null;
  goalTitle?: string | null;
  currency?: string;
}

export interface HabitGuardrailResult {
  status: HabitStatus;
  category: SpendCategory;
  capMinor: number | null;
  spentBeforeMinor: number;
  spentAfterMinor: number;
  /** Portion of this spend that lands above the category cap. */
  categoryOverMinor: number;
  weeklySpentBeforeMinor: number;
  weeklySpentAfterMinor: number;
  weeklyBudgetMinor: number | null;
  /** Portion of this spend that lands above the weekly budget. */
  weeklyOverMinor: number;
  /**
   * Days the goal moves back, using a 30-day month.
   * Null unless strict mode is on, the spend has an impact, and a contribution rate is known.
   */
  goalDelayDays: number | null;
  goalTitle: string | null;
  /** Strict mode wants a confirmation pause. This function never blocks the write. */
  needsConfirmation: boolean;
  message: string;
}

function assertMinor(value: number, label: string): void {
  if (!Number.isInteger(value) || value < 0 || value > MAX_MINOR_UI) {
    throw new Error(`${label} must be an integer from 0 to ${MAX_MINOR_UI}`);
  }
}

export function isSpendCategory(value: string): value is SpendCategory {
  return (SPEND_CATEGORIES as readonly string[]).includes(value);
}

/** Status of spend already logged against one weekly cap. */
export function weeklyCapStatus(spentMinor: number, capMinor: number): HabitStatus {
  if (spentMinor > capMinor) return 'cap_exceeded';
  if (capMinor > 0 && spentMinor * WATCH_RATIO_DENOMINATOR >= capMinor * WATCH_RATIO_NUMERATOR) return 'watch';
  return 'on_track';
}

function worseStatus(left: HabitStatus, right: HabitStatus): HabitStatus {
  const rank: Record<HabitStatus, number> = { on_track: 0, watch: 1, cap_exceeded: 2 };
  return rank[left] >= rank[right] ? left : right;
}

function sumSpent(spent: Partial<Record<SpendCategory, number>>): number {
  let total = 0;
  for (const value of Object.values(spent)) {
    if (typeof value === 'number') total += value;
  }
  return total;
}

function crossedBy(proposed: number, after: number, limit: number): number {
  const over = after - limit;
  if (over <= 0) return 0;
  return Math.min(proposed, over);
}

function goalDelayDays(impactMinor: number, monthlyContributionMinor: number): number {
  return Math.ceil((impactMinor * 30) / monthlyContributionMinor);
}

function categoryLabel(category: SpendCategory): string {
  return category.charAt(0).toUpperCase() + category.slice(1);
}

function delaySentence(days: number, title: string | null): string {
  const name = title?.trim() || 'your goal';
  const unit = days === 1 ? 'day' : 'days';
  return `This pushes ${name} back by ${days} ${unit}.`;
}

/**
 * Describes the impact of one proposed spend. Callers save the spend only after
 * the person confirms when `needsConfirmation` is true.
 *
 * Delay uses the larger of the category-cap overage and the weekly-budget overage
 * (the same dollars can trip both, so they are not added). When the spend fits
 * under every cap but strict mode is on and the amount is at least
 * `STRICT_SINGLE_SPEND_MINOR`, the whole amount is the impact.
 * Days = ceil(impactMinor * 30 / monthlyContributionMinor).
 */
export function assessHabitGuardrail(input: HabitGuardrailInput): HabitGuardrailResult {
  if (!isSpendCategory(input.proposed.category)) throw new Error('category is not a spend category');
  assertMinor(input.proposed.amountMinor, 'proposed amount');
  const category = input.proposed.category;
  const proposed = input.proposed.amountMinor;

  for (const [key, value] of Object.entries(input.spentThisWeekByCategory)) {
    if (!isSpendCategory(key)) throw new Error('spent category is not a spend category');
    if (value === undefined) continue;
    assertMinor(value, `${key} spent this week`);
  }
  for (const [key, value] of Object.entries(input.weeklyCaps)) {
    if (!isSpendCategory(key)) throw new Error('cap category is not a spend category');
    if (value === undefined) continue;
    assertMinor(value, `${key} cap`);
  }

  const capMinor = input.weeklyCaps[category];
  const cap = capMinor === undefined ? null : capMinor;
  const spentBeforeMinor = input.spentThisWeekByCategory[category] ?? 0;
  const spentAfterMinor = spentBeforeMinor + proposed;
  const weeklyBudgetMinor = input.weeklyBudgetMinor ?? null;
  if (weeklyBudgetMinor !== null) assertMinor(weeklyBudgetMinor, 'weeklyBudgetMinor');
  const weeklySpentBeforeMinor = sumSpent(input.spentThisWeekByCategory);
  const weeklySpentAfterMinor = weeklySpentBeforeMinor + proposed;

  let status: HabitStatus = 'on_track';
  let categoryOverMinor = 0;
  if (cap !== null) {
    status = weeklyCapStatus(spentAfterMinor, cap);
    categoryOverMinor = crossedBy(proposed, spentAfterMinor, cap);
  }

  let weeklyOverMinor = 0;
  if (weeklyBudgetMinor !== null) {
    weeklyOverMinor = crossedBy(proposed, weeklySpentAfterMinor, weeklyBudgetMinor);
    status = worseStatus(status, weeklyCapStatus(weeklySpentAfterMinor, weeklyBudgetMinor));
  }

  const contribution = input.monthlyContributionMinor ?? null;
  if (contribution !== null) assertMinor(contribution, 'monthlyContributionMinor');
  const goalTitle = input.goalTitle?.trim() ? input.goalTitle.trim() : null;

  let impactMinor = Math.max(categoryOverMinor, weeklyOverMinor);
  if (impactMinor === 0 && proposed >= STRICT_SINGLE_SPEND_MINOR) impactMinor = proposed;
  const strict = input.strictness === 'strict';
  const delay = strict && impactMinor > 0 && contribution !== null && contribution > 0
    ? goalDelayDays(impactMinor, contribution)
    : null;

  const currency = input.currency ?? 'USD';
  const message = describe({
    status,
    category,
    cap,
    spentAfterMinor,
    weeklySpentAfterMinor,
    categoryOverMinor,
    weeklyOverMinor,
    weeklyBudgetMinor,
    delay,
    goalTitle,
    strict,
    currency,
    hasLimit: cap !== null || weeklyBudgetMinor !== null,
  });

  return {
    status,
    category,
    capMinor: cap,
    spentBeforeMinor,
    spentAfterMinor,
    categoryOverMinor,
    weeklySpentBeforeMinor,
    weeklySpentAfterMinor,
    weeklyBudgetMinor,
    weeklyOverMinor,
    goalDelayDays: delay,
    goalTitle,
    needsConfirmation: strict && (status === 'cap_exceeded' || (delay !== null && delay > 0)),
    message,
  };
}

function describe(input: {
  status: HabitStatus;
  category: SpendCategory;
  cap: number | null;
  spentAfterMinor: number;
  weeklySpentAfterMinor: number;
  categoryOverMinor: number;
  weeklyOverMinor: number;
  weeklyBudgetMinor: number | null;
  delay: number | null;
  goalTitle: string | null;
  strict: boolean;
  currency: string;
  hasLimit: boolean;
}): string {
  const name = categoryLabel(input.category);
  const delayText = input.delay !== null && input.delay > 0 ? delaySentence(input.delay, input.goalTitle) : null;
  const unknownDelay = input.strict && (input.categoryOverMinor > 0 || input.weeklyOverMinor > 0) && input.delay === null
    ? 'No monthly goal amount is set, so the delay is unknown.'
    : null;

  if (input.status === 'cap_exceeded') {
    const over = input.categoryOverMinor > 0
      ? `${name} would go ${formatMoney(input.categoryOverMinor, input.currency)} over its weekly cap.`
      : `This would go ${formatMoney(input.weeklyOverMinor, input.currency)} over the weekly budget.`;
    return [over, delayText, unknownDelay].filter((part) => part !== null).join(' ');
  }

  if (input.status === 'watch') {
    const parts: string[] = [];
    if (input.cap !== null && input.cap > 0) {
      const pct = Math.floor((input.spentAfterMinor * 100) / input.cap);
      if (pct >= 80) parts.push(`${name} would reach ${pct}% of its weekly cap.`);
    }
    if (input.weeklyBudgetMinor !== null && input.weeklyBudgetMinor > 0) {
      const pct = Math.floor((input.weeklySpentAfterMinor * 100) / input.weeklyBudgetMinor);
      if (pct >= 80 && pct <= 100) parts.push(`The week would reach ${pct}% of the weekly budget.`);
    }
    const watch = parts.length > 0
      ? `${parts.join(' ')} Still under the cap.`
      : 'This is close to a weekly cap.';
    return delayText ? `${watch} ${delayText}` : watch;
  }

  if (delayText) {
    const prefix = input.hasLimit ? 'This stays inside the weekly caps.' : 'No weekly cap applies.';
    return `${prefix} ${delayText}`;
  }

  if (!input.hasLimit) return `No weekly cap applies to ${name.toLowerCase()}.`;
  return 'This stays inside the weekly caps.';
}
