import type {
  AccountView,
  CashForecast,
  ForecastPoint,
  SpendingPatterns,
  SubscriptionReport,
} from '../../api.js';
import { shortDate } from '../charts/chart-math.js';
import { categoryLabel } from '../categories.js';
import { money } from '../format.js';

/** Shown in place of a figure while the sample household is still loading. */
export const DASH = '—';

/* ---------- Pipeline story ---------- */

export type StageTone = 'raw' | 'plain' | 'gold' | 'cool' | 'rose';

export interface StageField {
  label: string;
  value: string;
  tone?: StageTone;
}

export interface PipelineStage {
  id: string;
  n: number;
  name: string;
  /** Two to five words. */
  title: string;
  /** One short sentence. */
  body: string;
  before: StageField[];
  after: StageField[];
}

export interface PipelineFeed {
  start?: number;
  low?: number;
  lowDate?: string;
  short?: boolean;
}

/** An everyday purchase the visitor can send through the five stages. */
export interface DemoPurchase {
  id: 'coffee' | 'apple' | 'netflix' | 'rent';
  label: string;
  /** The raw text a bank puts on the statement line. */
  descriptor: string;
  merchant: string;
  category: string;
  amountMinor: number;
  recurring: boolean;
}

export const DEMO_PURCHASES: readonly DemoPurchase[] = [
  { id: 'coffee', label: 'Coffee', descriptor: 'SQ *BLUE BOTTLE 0412 SAN FRAN', merchant: 'Blue Bottle', category: 'Dining', amountMinor: 675, recurring: false },
  { id: 'apple', label: 'Apple', descriptor: 'APPLE.COM/BILL 866-712-7753 CA', merchant: 'Apple iCloud+', category: 'Shopping', amountMinor: 999, recurring: true },
  { id: 'netflix', label: 'Netflix', descriptor: 'NETFLIX.COM 866-579-7172 CA', merchant: 'Netflix', category: 'Fun', amountMinor: 1799, recurring: true },
  { id: 'rent', label: 'Rent', descriptor: 'ACH PMT LANDLORD LLC RENT 1ST', merchant: 'Landlord LLC', category: 'Housing', amountMinor: 145_000, recurring: true },
];

export function purchaseById(id: string | null | undefined): DemoPurchase {
  return DEMO_PURCHASES.find((p) => p.id === id) ?? DEMO_PURCHASES[2]!;
}

/** The stage a purchase moves to next while the demo plays, or null at the end. */
export function runNext(active: number, count: number): number | null {
  return active + 1 < count ? active + 1 : null;
}

/**
 * One purchase through five stages. The raw descriptor and the statement closing are
 * illustrative; the rules are the app's, and the last stage reads the live sample forecast.
 */
export function pipelineStages(feed?: PipelineFeed | null, purchase: DemoPurchase = purchaseById('netflix')): PipelineStage[] {
  const low = feed?.low;
  const lowValue = low == null ? DASH : `${money(low)}${feed?.lowDate ? ` · ${shortDate(feed.lowDate)}` : ''}`;
  const short = feed?.short ?? (low != null && low < 0);
  const amount = money(purchase.amountMinor);
  const netflix = purchase.id === 'netflix';
  return [
    {
      id: 'import',
      n: 1,
      name: 'Import',
      title: 'Row in. Entry out.',
      body: 'Every row keeps its file and fingerprint, so nothing counts twice.',
      before: [
        { label: 'Bank line', value: `"14 Dec","${purchase.descriptor}","-${(purchase.amountMinor / 100).toFixed(2)}"`, tone: 'raw' },
      ],
      after: [
        { label: 'Ledger entry', value: `-${amount}`, tone: 'gold' },
        { label: 'Source', value: 'statement.ofx', tone: 'cool' },
      ],
    },
    {
      id: 'reconcile',
      n: 2,
      name: 'Reconcile',
      title: 'Checked against the bank.',
      body: 'The closing balance is matched to your statement. Any gap is shown.',
      before: [
        { label: 'Statement', value: '$1,204.31', tone: 'raw' },
        { label: 'Ledger', value: '$1,204.31', tone: 'plain' },
      ],
      after: [
        { label: 'Difference', value: '$0.00', tone: 'gold' },
        { label: 'Status', value: 'Matched', tone: 'cool' },
      ],
    },
    {
      id: 'resolve',
      n: 3,
      name: 'Resolve',
      title: 'Messy text, one merchant.',
      body: 'Rules fix repeat miscategorizations before they skew a pattern.',
      before: [
        { label: 'Descriptor', value: purchase.descriptor, tone: 'raw' },
        { label: 'Category', value: 'Unresolved', tone: 'raw' },
      ],
      after: [
        { label: 'Merchant', value: purchase.merchant, tone: 'gold' },
        { label: 'Category', value: purchase.category, tone: 'cool' },
      ],
    },
    {
      id: 'detect',
      n: 4,
      name: 'Detect',
      title: purchase.recurring ? 'Spotted a repeat.' : 'Just a one-off.',
      body: purchase.recurring
        ? 'Same merchant, steady rhythm: grouped into one stream.'
        : 'No steady rhythm, so it stays a single entry.',
      before: [
        { label: 'History', value: purchase.recurring ? '3 charges · about 30 days apart' : 'Different days, no rhythm', tone: 'raw' },
      ],
      after: purchase.recurring
        ? [
          { label: 'Stream', value: `${purchase.merchant} · ${amount}/mo`, tone: 'gold' },
          ...(netflix ? [{ label: 'Price rise', value: '$15.49 → $17.99', tone: 'rose' as const }] : []),
        ]
        : [{ label: 'Pattern', value: 'One-off', tone: 'gold' }],
    },
    {
      id: 'forecast',
      n: 5,
      name: 'Forecast',
      title: 'Now it moves the line.',
      body: short
        ? 'The sample dips below zero within 90 days, since no income is detected.'
        : 'Every detected stream and logged habit is already in the line.',
      before: [{ label: 'Horizon', value: '90 days', tone: 'plain' }],
      after: [
        { label: 'On the line', value: purchase.recurring ? `${amount}/mo` : `${amount} in the daily average`, tone: 'gold' },
        { label: 'Starting cash', value: feed?.start == null ? DASH : money(feed.start), tone: 'cool' },
        { label: 'Lowest point', value: lowValue, tone: low != null && low < 0 ? 'rose' : 'gold' },
      ],
    },
  ];
}
/* ---------- What-if forecast scenario ---------- */

export interface LabBase {
  currency: string;
  startingBalanceMinor: number;
  horizonDays: number;
  points: ForecastPoint[];
  discPerDayMinor: number;
  monthlyRecurringMinor: number;
  monthlyIncomeMinor: number;
}

export interface ScenarioInput {
  cutPct: number;
  extraMonthlyMinor: number;
  horizon: number;
}

export interface ScenarioPoint {
  day: number;
  date: string;
  balanceMinor: number;
  baseMinor: number;
}

export interface ScenarioResult {
  horizon: number;
  points: ScenarioPoint[];
  lowMinor: number;
  lowDay: number;
  lowDate: string;
  endMinor: number;
  baseLowMinor: number;
  shortfallDay: number | null;
  shortfallDate: string | null;
  monthlyRoomMinor: number;
}

/** The real inputs of the app's 90-day forecast, ready to adjust. */
export function forecastBase(forecast: CashForecast): LabBase {
  return {
    currency: forecast.currency,
    startingBalanceMinor: forecast.startingBalanceMinor,
    horizonDays: forecast.horizonDays,
    points: forecast.points,
    discPerDayMinor: forecast.averageDiscretionaryMinorPerDay,
    monthlyRecurringMinor: forecast.monthlyRecurringOutflowMinor,
    monthlyIncomeMinor: forecast.monthlyIncomeMinor,
  };
}

/**
 * Adjusts the real base forecast points: cutting discretionary spend adds
 * `disc * cut% * day`, and an extra monthly bill removes `extra * day / 30`.
 * Integer minor units, rounded at each day.
 */
export function scenarioSummary(base: LabBase, input: ScenarioInput): ScenarioResult {
  const last = base.points[base.points.length - 1];
  const maxDay = last ? last.day : 0;
  const horizon = Math.max(1, Math.min(Number.isFinite(input.horizon) ? Math.trunc(input.horizon) : maxDay, maxDay || 1));
  const cut = Math.min(100, Math.max(0, Number.isFinite(input.cutPct) ? input.cutPct : 0));
  const extra = Math.max(0, Number.isFinite(input.extraMonthlyMinor) ? input.extraMonthlyMinor : 0);
  const points: ScenarioPoint[] = [];
  for (const p of base.points) {
    if (p.day > horizon) continue;
    points.push({
      day: p.day,
      date: p.date,
      baseMinor: p.balanceMinor,
      balanceMinor: p.balanceMinor
        + Math.round((base.discPerDayMinor * cut * p.day) / 100)
        - Math.round((extra * p.day) / 30),
    });
  }
  if (points.length === 0) {
    const start = base.startingBalanceMinor;
    points.push({ day: 0, date: base.points[0]?.date ?? '', baseMinor: start, balanceMinor: start });
  }
  let low = points[0]!;
  let baseLow = points[0]!;
  let shortfall: ScenarioPoint | null = null;
  for (const p of points) {
    if (p.balanceMinor < low.balanceMinor) low = p;
    if (p.baseMinor < baseLow.baseMinor) baseLow = p;
    if (shortfall === null && p.balanceMinor < 0) shortfall = p;
  }
  return {
    horizon,
    points,
    lowMinor: low.balanceMinor,
    lowDay: low.day,
    lowDate: low.date,
    endMinor: points[points.length - 1]!.balanceMinor,
    baseLowMinor: baseLow.balanceMinor,
    shortfallDay: shortfall ? shortfall.day : null,
    shortfallDate: shortfall ? shortfall.date : null,
    monthlyRoomMinor: Math.round((base.discPerDayMinor * cut * 30) / 100) - extra,
  };
}

/** Plain sentence for the runway cell. */
export function runwayText(result: ScenarioResult): string {
  return result.shortfallDate
    ? `Below $0 from ${shortDate(result.shortfallDate)}`
    : `Above $0 for all ${result.horizon} days`;
}

/* ---------- Chart scaling for the scenario line ---------- */

export interface ChartPoint {
  x: number;
  y: number;
}

export function chartY(value: number, min: number, max: number, height: number, pad: number): number {
  const t = max > min ? (value - min) / (max - min) : 0.5;
  return pad + (1 - t) * (height - pad * 2);
}

export function scalePoints(
  points: Array<{ day: number; value: number }>,
  width: number,
  height: number,
  min: number,
  max: number,
  horizon: number,
  pad = 12,
): ChartPoint[] {
  const span = Math.max(1, horizon);
  return points.map((p) => ({
    x: pad + (p.day / span) * (width - pad * 2),
    y: chartY(p.value, min, max, height, pad),
  }));
}

export function linePath(points: ChartPoint[]): string {
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
}

/** Same series as a soft curve through every point (Catmull-Rom as cubic Béziers). */
export function smoothLinePath(points: ChartPoint[]): string {
  if (points.length === 0) return '';
  if (points.length < 3) return linePath(points);
  const pt = (i: number) => points[Math.max(0, Math.min(points.length - 1, i))]!;
  let d = `M${pt(0).x.toFixed(1)} ${pt(0).y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = pt(i - 1);
    const p1 = pt(i);
    const p2 = pt(i + 1);
    const p3 = pt(i + 2);
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

export interface ChartBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Map daily series values into an explicit plot box with y growing downward. */
export function scaleSeries(
  values: Array<{ day: number; value: number }>,
  box: ChartBox,
  min: number,
  max: number,
  horizon: number,
): ChartPoint[] {
  const span = Math.max(1, horizon);
  const range = max > min ? max - min : 1;
  return values.map((p) => ({
    x: box.x + (p.day / span) * box.w,
    y: box.y + (1 - (p.value - min) / range) * box.h,
  }));
}

export interface AxisScale {
  min: number;
  max: number;
  ticks: number[];
}

/** Round chart bounds to readable steps; zero is only pulled in when the line comes near it. */
export function niceAxis(values: number[], target = 4): AxisScale {
  const finite = values.filter((v) => Number.isFinite(v));
  if (finite.length === 0) return { min: 0, max: 1, ticks: [0, 1] };
  let lo = Math.min(...finite);
  let hi = Math.max(...finite);
  if (lo === hi) {
    const pad = Math.max(1, Math.abs(lo) * 0.1);
    lo -= pad;
    hi += pad;
  }
  if (lo > 0 && lo < hi * 0.12) lo = 0;
  if (hi < 0 && hi > lo * 0.12) hi = 0;
  const raw = (hi - lo) / Math.max(1, target);
  const mag = 10 ** Math.floor(Math.log10(Math.max(1, raw)));
  const norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  const min = Math.floor(lo / step) * step;
  const max = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let v = min; v <= max + step * 1e-6; v += step) ticks.push(Math.round(v));
  return { min, max, ticks };
}

/* ---------- Ask the ledger ---------- */

export const ASK_QUESTIONS = [
  { id: 'spend', question: 'Where did it go?' },
  { id: 'bills', question: 'What repeats?' },
  { id: 'cash', question: 'When am I short?' },
  { id: 'weekday', question: 'Priciest weekday?' },
] as const;

export type AskId = (typeof ASK_QUESTIONS)[number]['id'];

export interface AskRow {
  label: string;
  value: string;
  sharePct?: number;
}

export interface AskAnswer {
  eyebrow: string;
  headline: string;
  rows: AskRow[];
}

export interface AskInput {
  patterns?: SpendingPatterns | null;
  subscriptions?: SubscriptionReport | null;
  forecast?: CashForecast | null;
}

/** Precomputed answers over the sample household's real patterns, subscriptions and forecast. */
export function askAnswers(input: AskInput): Partial<Record<AskId, AskAnswer>> {
  const out: Partial<Record<AskId, AskAnswer>> = {};
  const { patterns, subscriptions, forecast } = input;

  if (patterns?.totals && patterns.categories.length > 0) {
    const totals = patterns.totals;
    out.spend = {
      eyebrow: `Last 30 days · ${totals.activeDays30d} active days`,
      headline: money(totals.spend30dMinor),
      rows: patterns.categories.slice(0, 4).map((c) => ({
        label: categoryLabel(c.category),
        value: money(c.totalMinor),
        sharePct: c.sharePct,
      })),
    };
  }

  if (subscriptions?.totals && subscriptions.totals.activeCount > 0) {
    const totals = subscriptions.totals;
    out.bills = {
      eyebrow: `${totals.activeCount} recurring charges detected`,
      headline: `${money(totals.monthlyRunRateMinor)} / mo`,
      rows: subscriptions.streams
        .filter((s) => !/cloud/i.test(s.serviceName ?? s.merchant))
        .slice()
        .sort((a, b) => b.monthlyMinor - a.monthlyMinor)
        .slice(0, 3)
        .map((s) => ({
          label: s.serviceName ?? s.merchant,
          value: `${money(s.monthlyMinor)}/mo`,
          sharePct: totals.monthlyRunRateMinor > 0 ? Math.round((s.monthlyMinor / totals.monthlyRunRateMinor) * 100) : 0,
        })),
    };
  }

  if (forecast) {
    out.cash = {
      eyebrow: `Lowest projected balance · ${shortDate(forecast.lowestDate)}`,
      headline: money(forecast.lowestBalanceMinor),
      rows: forecast.milestones.map((m) => ({
        label: `Day ${m.day}`,
        value: money(m.balanceMinor),
        sharePct: forecast.startingBalanceMinor > 0
          ? Math.max(0, Math.min(100, Math.round((Math.abs(m.balanceMinor) / forecast.startingBalanceMinor) * 100)))
          : 0,
      })),
    };
  }

  if (patterns?.weekdays && patterns.weekdays.length > 0) {
    const sorted = patterns.weekdays.slice().sort((a, b) => b.averageMinor - a.averageMinor);
    const top = sorted[0]!;
    out.weekday = {
      eyebrow: `${top.label} is the heaviest weekday`,
      headline: `${money(top.averageMinor)} avg`,
      rows: sorted.slice(0, 3).map((w) => ({
        label: w.label,
        value: money(w.averageMinor),
        sharePct: top.averageMinor > 0 ? Math.round((w.averageMinor / top.averageMinor) * 100) : 0,
      })),
    };
  }

  return out;
}

/* ---------- Hero pass ---------- */

export interface HeroPassData {
  cashMinor: number | null;
  creditMinor: number | null;
  weekLeftMinor: number | null;
  lowMinor: number | null;
  lowDate: string | null;
}

export function heroPassData(
  view: AccountView | null | undefined,
  forecast: CashForecast | null | undefined,
): HeroPassData | null {
  const profile = view?.moneyProfile;
  if (!profile) return null;
  return {
    cashMinor: profile.walletCashMinor,
    creditMinor: profile.creditOwedMinor,
    weekLeftMinor: view?.patterns?.week.remainingMinor ?? profile.weeklyBudgetMinor,
    lowMinor: forecast ? forecast.lowestBalanceMinor : null,
    lowDate: forecast ? forecast.lowestDate : null,
  };
}
