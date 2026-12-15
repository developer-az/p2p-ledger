import type { FinancialContext, PayCadence, PrimaryFocus } from './financial-context.js';
import type { GoalCategory, SavingsGoal } from './goals.js';
import { formatMoney } from './money.js';
import { sumSince, type IncomeLogEntry, type MoneyProfile } from './personal-finance.js';
import { SPEND_CATEGORIES, type SpendCategory, type SpendLogEntry } from './spend-log.js';
import type { SubscriptionReport } from './subscriptions.js';

/** Days used to spread a monthly amount across the days until payday. */
export const MONTH_DAYS = 30;
/** Lookback when fixed bills are blank and runway needs a burn rate. */
export const SPEND_LOOKBACK_DAYS = 30;
export const MS_DAY = 86_400_000;

/** Small hold so the daily number does not drain the account to zero. */
export const CARD_BUFFER_FLOOR_MINOR = 1_500;
export const CARD_BUFFER_RATE_BPS = 200;
export const CARD_BUFFER_CAP_MINOR = 10_000;

/** Example trim used in a dining pointer. $25 a week. */
export const DINING_TRIM_WEEKLY_MINOR = 2_500;

/**
 * Debt is "high" when it is at least a quarter of spendable cash,
 * when cash is unknown or not positive, or when the person chose pay-debt as their focus.
 */
export const DEBT_RATIO_NUMERATOR = 1;
export const DEBT_RATIO_DENOMINATOR = 4;

export const PROMOTED_CARDS = [
  'debt_paydown',
  'overspend_trim',
  'buffer_builder',
  'goal_momentum',
  'steady',
] as const;

export type PromotedCardKind = (typeof PROMOTED_CARDS)[number];

export type PaydayStatus = 'missing' | 'past' | 'today' | 'upcoming';

/**
 * A bill or subscription already normalized to a monthly run-rate.
 * `amountMinor` is the next charge, not the monthly figure.
 */
export interface RecurringOutflow {
  label: string;
  amountMinor: number;
  nextAt: string | null;
  monthlyMinor: number;
}

export interface FinancialIntelligenceInput {
  profile: MoneyProfile;
  spends: readonly SpendLogEntry[];
  incomes: readonly IncomeLogEntry[];
  goals: readonly SavingsGoal[];
  context: FinancialContext;
  now: Date;
  /** Detected subscriptions or other recurring outflows. Omit when none are loaded. */
  recurring?: readonly RecurringOutflow[];
}

export interface SafeToSpendBreakdown {
  /**
   * Checking / wallet cash after this period's income and, when the profile says so,
   * logged spend. Never a P2P ledger balance. Null when wallet cash has not been set.
   */
  spendableCashMinor: number | null;
  billsBeforePaydayMinor: number;
  reservedGoalAllocationMinor: number;
  cardBufferMinor: number;
  /** 0 when payday is today. Null when the date is missing, invalid, or already past. */
  daysUntilPayday: number | null;
  paydayStatus: PaydayStatus;
  /** Cash minus bills, goal reserve, and the card buffer. Null when the daily number cannot be built. */
  poolMinor: number | null;
  /** True when the daily figure is the pool divided by days. False on payday itself. */
  dividedAcrossDays: boolean;
}

export interface GoalPace {
  goalId: string;
  title: string;
  category: GoalCategory;
  remainingMinor: number;
  /** One decimal. Null when there is no monthly contribution. */
  months: number | null;
  days: number | null;
}

export interface FinancialIntelligenceReport {
  generatedAt: string;
  safeToSpendTodayMinor: number | null;
  breakdown: SafeToSpendBreakdown;
  /** One decimal. Null when cash is unknown or there is no burn rate. 0 when cash is below zero. */
  emergencyRunwayMonths: number | null;
  /** Null when the remaining distance has no contribution rate to divide by. */
  daysToEmergencyMilestone: number | null;
  /** Declared fixed bills plus subscription run-rate, or the last 30 days of spend when both are zero. */
  monthlyBurnMinor: number | null;
  pointers: string[];
  promotedCard: PromotedCardKind;
  goalPaces: GoalPace[];
}

export interface PaydayHorizon {
  days: number | null;
  status: PaydayStatus;
}

export interface PromotedCardInput {
  creditOwedMinor: number;
  spendableCashMinor: number | null;
  primaryFocus: PrimaryFocus;
  payCadence: PayCadence;
  overspent: boolean;
  hasActiveGoal: boolean;
}

function finiteMinor(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.trunc(value);
}

function eventTime(iso: string): number | null {
  const time = Date.parse(iso);
  return Number.isFinite(time) ? time : null;
}

function utcMidnight(date: Date): number {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

function parseCalendarDate(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  const yearText = match?.[1];
  const monthText = match?.[2];
  const dayText = match?.[3];
  if (yearText === undefined || monthText === undefined || dayText === undefined) return null;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (utc.getUTCFullYear() !== year || utc.getUTCMonth() !== month - 1 || utc.getUTCDate() !== day) return null;
  return utc.getTime();
}

/**
 * Calendar days from `now` (UTC date) until `nextPayday`.
 * A payday of today is 0. A missing, invalid, or past date does not guess a horizon.
 * Pay cadence is not used to invent the next payday.
 */
export function calendarDaysUntilPayday(now: Date, nextPayday: string | null): PaydayHorizon {
  if (nextPayday == null || nextPayday.trim() === '') return { days: null, status: 'missing' };
  const payday = parseCalendarDate(nextPayday);
  if (payday === null) return { days: null, status: 'missing' };
  const today = utcMidnight(now);
  const days = Math.round((payday - today) / MS_DAY);
  if (days < 0) return { days: null, status: 'past' };
  if (days === 0) return { days: 0, status: 'today' };
  return { days, status: 'upcoming' };
}

/**
 * Spendable cash is the declared wallet, plus income since the period started,
 * minus logged spend when `spendLogsAffectWallet` is set. The P2P ledger balance
 * is not an input and is never added.
 */
export function spendableCashMinor(
  profile: Pick<MoneyProfile, 'walletCashMinor' | 'periodStart' | 'spendLogsAffectWallet'>,
  spends: readonly { amountMinor: number; occurredAt: string }[],
  incomes: readonly { amountMinor: number; occurredAt: string }[],
): number | null {
  if (profile.walletCashMinor === null) return null;
  let cash = profile.walletCashMinor + sumSince([...incomes], profile.periodStart);
  if (profile.spendLogsAffectWallet) cash -= sumSince([...spends], profile.periodStart);
  return cash;
}

/** 2% of cash, at least $15, at most $100, and never more than the cash itself. */
export function cardBufferMinor(spendable: number): number {
  if (spendable <= 0) return 0;
  const percent = Math.floor((spendable * CARD_BUFFER_RATE_BPS) / 10_000);
  const sized = Math.min(CARD_BUFFER_CAP_MINOR, Math.max(CARD_BUFFER_FLOOR_MINOR, percent));
  return Math.min(spendable, sized);
}

function prorateMonth(monthlyMinor: number, days: number): number {
  if (monthlyMinor <= 0 || days <= 0) return 0;
  return Math.floor((monthlyMinor * days) / MONTH_DAYS);
}

function activeGoals(goals: readonly SavingsGoal[]): SavingsGoal[] {
  return goals
    .filter((goal) => !goal.archived)
    .sort((a, b) => a.priority - b.priority || a.createdAt.localeCompare(b.createdAt));
}

function reservedGoalAllocation(goals: readonly SavingsGoal[], days: number | null): number {
  if (days === null || days <= 0) return 0;
  let total = 0;
  for (const goal of activeGoals(goals)) {
    if (goal.monthlyContributionMinor <= 0) continue;
    const remaining = Math.max(0, goal.targetMinor - goal.savedMinor);
    if (remaining === 0) continue;
    total += Math.min(remaining, prorateMonth(goal.monthlyContributionMinor, days));
  }
  return total;
}

function chargesBeforePayday(
  recurring: readonly RecurringOutflow[],
  now: Date,
  paydayStatus: PaydayStatus,
  nextPayday: string | null,
): number {
  if (paydayStatus === 'missing' || paydayStatus === 'past' || nextPayday == null) return 0;
  const start = utcMidnight(now);
  const payday = parseCalendarDate(nextPayday);
  if (payday === null) return 0;
  const end = payday + MS_DAY;
  let total = 0;
  for (const item of recurring) {
    if (item.nextAt == null) continue;
    const when = eventTime(item.nextAt);
    if (when === null || when < start || when >= end) continue;
    total += Math.max(0, finiteMinor(item.amountMinor));
  }
  return total;
}

function startOfUtcWeek(now: Date): number {
  const day = utcMidnight(now);
  const weekday = new Date(day).getUTCDay();
  const offset = (weekday + 6) % 7;
  return day - offset * MS_DAY;
}

function spendSince(spends: readonly SpendLogEntry[], from: number, to: number, category?: SpendCategory): number {
  let total = 0;
  for (const spend of spends) {
    if (category !== undefined && spend.category !== category) continue;
    const when = eventTime(spend.occurredAt);
    if (when === null || when < from || when >= to) continue;
    total += Math.max(0, finiteMinor(spend.amountMinor));
  }
  return total;
}

function weekSpendByCategory(spends: readonly SpendLogEntry[], now: Date): Partial<Record<SpendCategory, number>> {
  const start = startOfUtcWeek(now);
  const totals: Partial<Record<SpendCategory, number>> = {};
  for (const category of SPEND_CATEGORIES) {
    const spent = spendSince(spends, start, start + 7 * MS_DAY, category);
    if (spent > 0) totals[category] = spent;
  }
  return totals;
}

function isOverspent(
  byCategory: Partial<Record<SpendCategory, number>>,
  caps: FinancialContext['categoryCaps'],
  weeklyBudgetMinor: number | null,
): boolean {
  for (const category of SPEND_CATEGORIES) {
    const cap = caps[category];
    const spent = byCategory[category] ?? 0;
    if (cap !== undefined && spent > cap) return true;
  }
  if (weeklyBudgetMinor === null) return false;
  let total = 0;
  for (const category of SPEND_CATEGORIES) total += byCategory[category] ?? 0;
  return total > weeklyBudgetMinor;
}

function weeklyOverAmount(
  byCategory: Partial<Record<SpendCategory, number>>,
  weeklyBudgetMinor: number | null,
): number {
  if (weeklyBudgetMinor === null) return 0;
  let total = 0;
  for (const category of SPEND_CATEGORIES) total += byCategory[category] ?? 0;
  return Math.max(0, total - weeklyBudgetMinor);
}

function worstOverCap(
  byCategory: Partial<Record<SpendCategory, number>>,
  caps: FinancialContext['categoryCaps'],
): { category: SpendCategory; overMinor: number } | null {
  let worst: { category: SpendCategory; overMinor: number } | null = null;
  for (const category of SPEND_CATEGORIES) {
    const cap = caps[category];
    if (cap === undefined) continue;
    const over = (byCategory[category] ?? 0) - cap;
    if (over <= 0) continue;
    if (!worst || over > worst.overMinor) worst = { category, overMinor: over };
  }
  return worst;
}

/**
 * First match wins: high card debt, then a blown weekly cap, then irregular pay,
 * then an open savings goal, otherwise a steady week.
 */
export function choosePromotedCard(input: PromotedCardInput): PromotedCardKind {
  const credit = finiteMinor(input.creditOwedMinor);
  const cash = input.spendableCashMinor;
  const debtProminent = credit > 0 && (
    input.primaryFocus === 'pay_debt'
    || cash === null
    || cash <= 0
    || credit * DEBT_RATIO_DENOMINATOR >= cash * DEBT_RATIO_NUMERATOR
  );
  if (debtProminent) return 'debt_paydown';
  if (input.overspent) return 'overspend_trim';
  if (input.payCadence === 'irregular') return 'buffer_builder';
  if (input.hasActiveGoal) return 'goal_momentum';
  return 'steady';
}

function recurringFromList(recurring: readonly RecurringOutflow[] | undefined): RecurringOutflow[] {
  if (!recurring) return [];
  return recurring.map((item) => ({
    label: item.label,
    amountMinor: Math.max(0, finiteMinor(item.amountMinor)),
    nextAt: item.nextAt,
    monthlyMinor: Math.max(0, finiteMinor(item.monthlyMinor)),
  }));
}

export function recurringFromSubscriptions(report: Pick<SubscriptionReport, 'streams'>): RecurringOutflow[] {
  return report.streams.map((stream) => ({
    label: stream.serviceName ?? stream.merchant,
    amountMinor: stream.amountMinor,
    nextAt: stream.nextChargeAt,
    monthlyMinor: stream.monthlyMinor,
  }));
}

function paceMonths(remaining: number, monthly: number): number | null {
  if (monthly <= 0) return null;
  if (remaining <= 0) return 0;
  return Math.round((remaining * 10) / monthly) / 10;
}

function paceDays(remaining: number, monthly: number): number | null {
  if (monthly <= 0) return null;
  if (remaining <= 0) return 0;
  return Math.ceil((remaining * MONTH_DAYS) / monthly);
}

function goalPaces(goals: readonly SavingsGoal[]): GoalPace[] {
  return activeGoals(goals).map((goal) => {
    const remaining = Math.max(0, goal.targetMinor - goal.savedMinor);
    return {
      goalId: goal.id,
      title: goal.title,
      category: goal.category,
      remainingMinor: remaining,
      months: paceMonths(remaining, goal.monthlyContributionMinor),
      days: paceDays(remaining, goal.monthlyContributionMinor),
    };
  });
}

function formatMonthCount(months: number): string {
  const rounded = Math.round(months * 10) / 10;
  if (rounded === 1) return '1 month';
  const label = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  return `${label} months`;
}

function pacePhrase(remaining: number, monthly: number): string {
  const days = paceDays(remaining, monthly) ?? 0;
  if (days < MONTH_DAYS) return days === 1 ? '1 day' : `${days} days`;
  return formatMonthCount(remaining / monthly);
}

function categoryLabel(category: SpendCategory): string {
  return category.charAt(0).toUpperCase() + category.slice(1);
}

function emergencyMilestoneDays(
  goals: readonly SavingsGoal[],
  spendable: number | null,
  burn: number | null,
  targetMonths: number,
): number | null {
  const emergency = activeGoals(goals).filter((goal) => goal.category === 'emergency');
  const open = emergency.find((goal) => goal.savedMinor < goal.targetMinor);
  if (open && open.monthlyContributionMinor > 0) {
    return paceDays(open.targetMinor - open.savedMinor, open.monthlyContributionMinor);
  }
  if (emergency.length > 0 && !open) return 0;
  if (spendable !== null && burn !== null && burn > 0 && spendable >= targetMonths * burn) return 0;
  return null;
}

function debtPointer(profile: MoneyProfile, goals: readonly SavingsGoal[]): string | null {
  if (profile.creditOwedMinor <= 0) return null;
  const owed = formatMoney(profile.creditOwedMinor, profile.currency);
  const debtGoal = activeGoals(goals).find((goal) => (
    goal.category === 'debt_freedom' && goal.monthlyContributionMinor > 0
  ));
  if (!debtGoal) {
    return `Card balance is ${owed}. Extra payments shrink it. Your APR isn't on file, so this isn't an interest estimate.`;
  }
  const months = Math.ceil(profile.creditOwedMinor / debtGoal.monthlyContributionMinor);
  const pace = months === 1 ? '1 month' : `${months} months`;
  const payment = formatMoney(debtGoal.monthlyContributionMinor, profile.currency);
  return `Card balance is ${owed}. At ${payment} a month, that balance would take about ${pace} to clear, not counting interest. Your APR isn't on file.`;
}

function goalPointer(goals: readonly SavingsGoal[], spends: readonly SpendLogEntry[], now: Date): string | null {
  const open = activeGoals(goals).filter((goal) => goal.targetMinor > goal.savedMinor);
  const paced = open.find((goal) => goal.monthlyContributionMinor > 0);
  if (paced) {
    const remaining = paced.targetMinor - paced.savedMinor;
    let text = `At your current pace, you'll hit ${paced.title} in ${pacePhrase(remaining, paced.monthlyContributionMinor)}.`;
    const dining = spendSince(spends, now.getTime() - SPEND_LOOKBACK_DAYS * MS_DAY, now.getTime() + 1, 'dining');
    if (dining >= DINING_TRIM_WEEKLY_MINOR * 4) {
      const extraMonthly = Math.round((DINING_TRIM_WEEKLY_MINOR * MONTH_DAYS) / 7);
      const oldDays = paceDays(remaining, paced.monthlyContributionMinor) ?? 0;
      const newDays = paceDays(remaining, paced.monthlyContributionMinor + extraMonthly) ?? oldDays;
      const closer = oldDays - newDays;
      if (closer >= 7) {
        const weeks = Math.round(closer / 7);
        const unit = weeks === 1 ? 'week' : 'weeks';
        text += ` Trimming dining by $25 a week brings it about ${weeks} ${unit} closer.`;
      } else if (closer > 0) {
        const unit = closer === 1 ? 'day' : 'days';
        text += ` Trimming dining by $25 a week brings it about ${closer} ${unit} closer.`;
      }
    }
    return text;
  }
  const named = open[0];
  if (!named) return null;
  return `${named.title} has no monthly amount yet, so there isn't a pace to estimate.`;
}

function runwayPointer(runway: number | null, targetMonths: number): string | null {
  if (runway === null) return null;
  if (runway <= 0) {
    const target = targetMonths === 1 ? '1 month' : `${targetMonths} months`;
    return `Bills aren't covered by the cash on hand. Your safety target is ${target}.`;
  }
  const covered = `About ${formatMonthCount(runway)} of bills are covered.`;
  if (runway + 1e-9 >= targetMonths) {
    const target = targetMonths === 1 ? '1-month' : `${targetMonths}-month`;
    return `${covered.replace(/\.$/, '')}, which meets your ${target} safety target.`;
  }
  const target = targetMonths === 1 ? '1 month' : `${targetMonths} months`;
  return `${covered} Your safety target is ${target}.`;
}

function buildPointers(input: {
  profile: MoneyProfile;
  spends: readonly SpendLogEntry[];
  goals: readonly SavingsGoal[];
  now: Date;
  spendable: number | null;
  payday: PaydayHorizon;
  runway: number | null;
  targetMonths: number;
  over: { category: SpendCategory; overMinor: number } | null;
  weeklyOverMinor: number;
}): string[] {
  const pointers: string[] = [];
  const currency = input.profile.currency;
  if (input.spendable === null) {
    pointers.push("Cash isn't set yet, so there's no safe-to-spend number. The P2P ledger balance is only for settling with friends.");
  } else if (input.spendable < 0) {
    pointers.push(`Logged cash is below zero, so safe-to-spend today is ${formatMoney(0, currency)}.`);
  }

  const goal = goalPointer(input.goals, input.spends, input.now);
  if (goal) pointers.push(goal);

  const debt = debtPointer(input.profile, input.goals);
  if (debt) pointers.push(debt);

  if (input.spendable !== null && input.payday.status === 'missing') {
    pointers.push("Add your next payday to spread what's left across the days until you're paid.");
  } else if (input.spendable !== null && input.payday.status === 'past') {
    pointers.push('That payday date has already passed. Pick the next one to bring back a daily number.');
  }

  if (input.over) {
    pointers.push(`${categoryLabel(input.over.category)} is ${formatMoney(input.over.overMinor, currency)} over its weekly cap.`);
  } else if (input.weeklyOverMinor > 0) {
    pointers.push(`This week is ${formatMoney(input.weeklyOverMinor, currency)} over the weekly budget.`);
  }

  const runway = runwayPointer(input.runway, input.targetMonths);
  if (runway) pointers.push(runway);

  return pointers.slice(0, 5);
}

/**
 * Safe-to-spend, runway, and plain-language pointers from data the caller already loaded.
 *
 * safeToSpendTodayMinor =
 *   floor((spendableCash - billsBeforePayday - reservedGoalAllocation - cardBuffer) / daysUntilPayday)
 * when payday is in the future. Leftover cents stay unallocated.
 * When payday is today, the figure is the whole remaining pool (there is no zero to divide by).
 * The figure is 0 when that pool is negative, and null when cash or a usable payday is missing.
 *
 * Bills before payday are the declared monthly bills times days/30, plus recurring charges
 * whose next date falls on today through payday. Goal reserve uses the same days/30 slice
 * of each active goal's monthly contribution, capped at what is left to save.
 * Neither slice is taken on payday itself.
 */
export function buildFinancialIntelligence(input: FinancialIntelligenceInput): FinancialIntelligenceReport {
  if (Number.isNaN(input.now.getTime())) throw new Error('now is invalid');
  const recurring = recurringFromList(input.recurring);
  const payday = calendarDaysUntilPayday(input.now, input.context.nextPayday);
  const spendable = spendableCashMinor(input.profile, input.spends, input.incomes);
  const days = payday.days;

  const fixedSlice = days !== null && days > 0
    ? prorateMonth(Math.max(0, finiteMinor(input.context.monthlyFixedBillsMinor)), days)
    : 0;
  const chargeSlice = chargesBeforePayday(recurring, input.now, payday.status, input.context.nextPayday);
  const bills = fixedSlice + chargeSlice;
  const reserve = reservedGoalAllocation(input.goals, days);
  const canDivide = spendable !== null && days !== null && days > 0;
  const paydayToday = spendable !== null && payday.status === 'today';
  const buffer = spendable !== null && (canDivide || paydayToday) ? cardBufferMinor(spendable) : 0;
  const pool = spendable === null || (!canDivide && !paydayToday) ? null : spendable - bills - reserve - buffer;

  let safe: number | null = null;
  if (pool !== null && canDivide && days !== null && days > 0) {
    safe = pool <= 0 ? 0 : Math.floor(pool / days);
  } else if (pool !== null && paydayToday) {
    safe = Math.max(0, pool);
  }

  const recurringMonthly = recurring.reduce((sum, item) => sum + item.monthlyMinor, 0);
  const declaredBurn = Math.max(0, finiteMinor(input.context.monthlyFixedBillsMinor)) + recurringMonthly;
  const observedBurn = spendSince(
    input.spends,
    input.now.getTime() - SPEND_LOOKBACK_DAYS * MS_DAY,
    input.now.getTime() + 1,
  );
  const monthlyBurnMinor = declaredBurn > 0 ? declaredBurn : observedBurn > 0 ? observedBurn : null;

  let emergencyRunwayMonths: number | null = null;
  if (spendable === null) emergencyRunwayMonths = null;
  else if (spendable < 0) emergencyRunwayMonths = 0;
  else if (monthlyBurnMinor === null || monthlyBurnMinor <= 0) emergencyRunwayMonths = null;
  else emergencyRunwayMonths = Math.round((spendable * 10) / monthlyBurnMinor) / 10;

  const week = weekSpendByCategory(input.spends, input.now);
  const overspent = isOverspent(week, input.context.categoryCaps, input.profile.weeklyBudgetMinor);
  const hasActiveGoal = activeGoals(input.goals).some((goal) => goal.targetMinor > goal.savedMinor);

  return {
    generatedAt: input.now.toISOString(),
    safeToSpendTodayMinor: safe,
    breakdown: {
      spendableCashMinor: spendable,
      billsBeforePaydayMinor: bills,
      reservedGoalAllocationMinor: reserve,
      cardBufferMinor: buffer,
      daysUntilPayday: days,
      paydayStatus: payday.status,
      poolMinor: pool,
      dividedAcrossDays: canDivide,
    },
    emergencyRunwayMonths,
    daysToEmergencyMilestone: emergencyMilestoneDays(
      input.goals,
      spendable,
      monthlyBurnMinor,
      input.context.emergencyTargetMonths,
    ),
    monthlyBurnMinor,
    pointers: buildPointers({
      profile: input.profile,
      spends: input.spends,
      goals: input.goals,
      now: input.now,
      spendable,
      payday,
      runway: emergencyRunwayMonths,
      targetMonths: input.context.emergencyTargetMonths,
      over: worstOverCap(week, input.context.categoryCaps),
      weeklyOverMinor: weeklyOverAmount(week, input.profile.weeklyBudgetMinor),
    }),
    promotedCard: choosePromotedCard({
      creditOwedMinor: input.profile.creditOwedMinor,
      spendableCashMinor: spendable,
      primaryFocus: input.context.primaryFocus,
      payCadence: input.context.payCadence,
      overspent,
      hasActiveGoal,
    }),
    goalPaces: goalPaces(input.goals),
  };
}
