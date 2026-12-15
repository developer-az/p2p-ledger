import { isApiError, type IncomeSource } from '../../api.js';
import type { HabitGuardrailResult } from '../../../server/habit-guardrails.js';
import { habitConfirmCopy, spendFollowsHabitCheck } from '../intelligence-view.js';
import type { InkMood } from '../ink-blob-geometry.js';
import type { Merchant } from '../merchants/catalog.js';

export type AddMode = 'spent' | 'got';

export const INCOME_TILES: readonly { source: IncomeSource; label: string; glyph: string; hint: string }[] = [
  { source: 'salary', label: 'Paycheck', glyph: 'bank', hint: 'Salary or wages' },
  { source: 'freelance', label: 'Side work', glyph: 'briefcase', hint: 'Freelance or a gig' },
  { source: 'gift', label: 'Gift', glyph: 'gift', hint: 'From someone' },
  { source: 'refund', label: 'Refund', glyph: 'undo', hint: 'Money back' },
  { source: 'other', label: 'Other', glyph: 'sparkle', hint: 'Anything else' },
];

export const INCOME_LABELS: Record<IncomeSource, string> = {
  salary: 'Paycheck',
  freelance: 'Side work',
  gift: 'Gift',
  refund: 'Refund',
  other: 'Other',
};

/** The place a spend names: a catalogue match, or whatever the person typed ("as written"). */
export interface PlaceChoice {
  merchant: Merchant | null;
  /** Text typed with no match. Used as the note. */
  written: string | null;
}

/**
 * The note the API stores. The place name goes first so recent rows read "Apple", and anything the
 * person added follows after a dot: "Apple · AirPods for mum".
 */
export function buildNote(place: PlaceChoice | null, extra: string): string | undefined {
  const name = place?.merchant?.name ?? place?.written?.trim() ?? '';
  const more = extra.trim();
  if (name && more) return `${name} · ${more}`;
  return name || more || undefined;
}

export type HabitDecision = { kind: 'log' } | { kind: 'hold'; message: string };

/**
 * Ask the habit check whether this spend needs a confirmation first. A check route that is not there
 * (404) logs the spend; any other failure is rethrown so the sheet shows it and nothing is saved.
 */
export async function decideHabit(
  check: () => Promise<Pick<HabitGuardrailResult, 'needsConfirmation' | 'message' | 'goalDelayDays' | 'goalTitle'>>,
): Promise<HabitDecision> {
  try {
    const impact = await check();
    if (spendFollowsHabitCheck({ missing: false, needsConfirmation: impact.needsConfirmation }) === 'confirm') {
      return { kind: 'hold', message: habitConfirmCopy(impact) };
    }
    return { kind: 'log' };
  } catch (error) {
    if (isApiError(error) && error.status === 404) return { kind: 'log' };
    throw error;
  }
}

/** "Add spend · $17.99", "Add income · $50", or the bare verb until there is an amount. */
export function ctaLabel(mode: AddMode, amountMinor: number | null): string {
  const verb = mode === 'spent' ? 'Add spend' : 'Add income';
  if (amountMinor === null) return verb;
  const dollars = amountMinor / 100;
  const text = amountMinor % 100 === 0
    ? dollars.toLocaleString('en-US')
    : dollars.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${verb} · $${text}`;
}

/** Quick amount nudges add to what is typed, never replace it. */
export function addQuickAmount(currentMinor: number | null, addDollars: number): string {
  const total = (currentMinor ?? 0) + addDollars * 100;
  return total % 100 === 0 ? String(total / 100) : (total / 100).toFixed(2);
}

export interface MoodInput {
  mode: AddMode;
  typing: boolean;
  query: string;
  resultCount: number;
  placed: boolean;
  error: boolean;
  held: boolean;
  busy: boolean;
}

/** What the blob is doing: it reads what the person is doing. */
export function blobMood(input: MoodInput): InkMood {
  if (input.error) return 'alert';
  if (input.held || input.busy) return 'thinking';
  if (input.mode === 'got') return 'happy';
  if (input.placed) return 'happy';
  if (input.query.trim()) return input.typing || input.resultCount === 0 ? 'scanning' : 'pointing';
  return 'idle';
}
