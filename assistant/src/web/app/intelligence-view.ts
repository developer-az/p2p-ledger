import type { FinancialIntelligenceReport, GoalPace, PromotedCardKind } from '../../server/financial-intelligence.js';
import type { HabitGuardrailResult } from '../../server/habit-guardrails.js';

/** Same 30-day month the intelligence report uses for pace. */
const MONTH_DAYS = 30;

export const SAFE_TO_SPEND_PROMPT =
  'Add your cash and next payday to see what is safe to spend today.';

export const RUNWAY_PROMPT =
  'Add cash and monthly bills to see how many months they cover.';

/** Pointers that only nudge setup are not intelligence the UI should surface. */
const SETUP_POINTER = /finish setup|add your cash|next payday|set your baseline|weekly plan/i;

const MOMENTUM_FALLBACK: Record<PromotedCardKind, string> = {
  debt_paydown: 'The card balance is the first thing this week is weighing.',
  overspend_trim: 'This week is running ahead of the pace you set.',
  buffer_builder: 'Pay comes unevenly, so a small cushion matters more than a perfect daily number.',
  goal_momentum: 'The savings goal is the thing moving this week.',
  steady: 'Nothing in the logs is pulling this week off course.',
};

export type AmountOrPrompt =
  | { kind: 'amount'; minor: number }
  | { kind: 'prompt'; text: string };

/** Null is unfinished setup. Zero is a real result and stays zero. */
export function safeToSpendLine(minor: number | null | undefined): AmountOrPrompt {
  if (typeof minor !== 'number' || !Number.isFinite(minor)) {
    return { kind: 'prompt', text: SAFE_TO_SPEND_PROMPT };
  }
  return { kind: 'amount', minor: Math.trunc(minor) };
}

export function runwayLine(months: number | null | undefined): AmountOrPrompt {
  if (typeof months !== 'number' || !Number.isFinite(months)) {
    return { kind: 'prompt', text: RUNWAY_PROMPT };
  }
  return { kind: 'amount', minor: months };
}

function isRealPointer(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.length > 0 && !SETUP_POINTER.test(trimmed);
}

/** True when at least one intelligence field was computed from numbers the person entered. */
export function hasUsableIntelligence(
  report: Pick<FinancialIntelligenceReport, 'safeToSpendTodayMinor' | 'emergencyRunwayMonths' | 'goalPaces' | 'pointers'>,
  goals: readonly { id: string }[] = [],
): boolean {
  if (typeof report.safeToSpendTodayMinor === 'number' && Number.isFinite(report.safeToSpendTodayMinor)) {
    return true;
  }
  if (typeof report.emergencyRunwayMonths === 'number' && Number.isFinite(report.emergencyRunwayMonths)) {
    return true;
  }
  const paces = Array.isArray(report.goalPaces) ? report.goalPaces : [];
  if (paces.length > 0 && paces.some((pace) => goals.some((goal) => goal.id === pace.goalId))) {
    return true;
  }
  const pointers = Array.isArray(report.pointers) ? report.pointers : [];
  return pointers.some(isRealPointer);
}

export function realPointers(report: Pick<FinancialIntelligenceReport, 'pointers'>): string[] {
  const pointers = Array.isArray(report.pointers) ? report.pointers : [];
  return pointers.map((line) => line.trim()).filter(isRealPointer);
}

export function runwaySentence(months: number): string {
  if (months <= 0) return 'Bills are not covered by the cash on hand.';
  if (months === 1) return 'About 1 month of bills is covered.';
  const label = Number.isInteger(months) ? String(months) : months.toFixed(1);
  return `About ${label} months of bills are covered.`;
}

export function emergencyMilestoneLine(days: number | null | undefined): string | null {
  if (typeof days !== 'number' || !Number.isFinite(days)) return null;
  if (days <= 0) return 'The safety target is already met.';
  if (days === 1) return 'About 1 day to the safety target at the current amount.';
  return `About ${days} days to the safety target at the current amount.`;
}

/** The card uses a sentence the report already wrote. */
export function momentumCopy(report: Pick<FinancialIntelligenceReport, 'pointers' | 'promotedCard'>): string {
  const pointer = report.pointers.find((line) => line.trim().length > 0);
  if (pointer) return pointer.trim();
  return MOMENTUM_FALLBACK[report.promotedCard] ?? MOMENTUM_FALLBACK.steady;
}

export function formatPace(months: number | null, days: number | null): string | null {
  if (days === null || months === null) return null;
  if (days <= 0) return 'already reached';
  if (days < MONTH_DAYS) return days === 1 ? '1 day' : `${days} days`;
  if (months === 1) return '1 month';
  const label = Number.isInteger(months) ? String(months) : months.toFixed(1);
  return `${label} months`;
}

export function goalPaceSentence(pace: Pick<GoalPace, 'title' | 'remainingMinor' | 'months' | 'days'>): string {
  if (pace.remainingMinor <= 0) return `${pace.title} is already funded.`;
  const paceLabel = formatPace(pace.months, pace.days);
  if (!paceLabel) return `${pace.title} has no monthly amount yet, so there isn't a pace to estimate.`;
  return `${pace.title} is about ${paceLabel} away at the current amount.`;
}

/**
 * Same rounding as the report's pace: months to one decimal, days via a 30-day month.
 * Extra is added to the contribution the goal already has. No interest is applied.
 */
export function goalWhatIf(input: {
  remainingMinor: number;
  monthlyContributionMinor: number;
  extraMonthlyMinor: number;
}): { months: number | null; days: number | null } {
  const remaining = Math.max(0, Math.trunc(input.remainingMinor));
  const extra = Math.max(0, Math.trunc(input.extraMonthlyMinor));
  const monthly = Math.trunc(input.monthlyContributionMinor) + extra;
  if (monthly <= 0) return { months: null, days: null };
  if (remaining <= 0) return { months: 0, days: 0 };
  return {
    months: Math.round((remaining * 10) / monthly) / 10,
    days: Math.ceil((remaining * MONTH_DAYS) / monthly),
  };
}

export function contributionForPace(
  pace: Pick<GoalPace, 'goalId'>,
  goals: readonly { id: string; monthlyContributionMinor: number }[],
): number | null {
  const goal = goals.find((item) => item.id === pace.goalId);
  if (!goal) return null;
  return goal.monthlyContributionMinor;
}

/** A missing check route logs the spend. A confirmation flag pauses it. */
export function spendFollowsHabitCheck(input: {
  missing: boolean;
  needsConfirmation?: boolean;
}): 'log' | 'confirm' {
  if (input.missing) return 'log';
  return input.needsConfirmation ? 'confirm' : 'log';
}

/** Prefer the sentence the check already wrote, including any goal delay. */
export function habitConfirmCopy(result: Pick<HabitGuardrailResult, 'message' | 'goalDelayDays' | 'goalTitle'>): string {
  const message = result.message.trim();
  if (message) return message;
  if (result.goalDelayDays !== null && result.goalDelayDays > 0) {
    const name = result.goalTitle?.trim() || 'your goal';
    const unit = result.goalDelayDays === 1 ? 'day' : 'days';
    return `This pushes ${name} back by ${result.goalDelayDays} ${unit}.`;
  }
  return 'This spend needs a confirmation before it is logged.';
}
