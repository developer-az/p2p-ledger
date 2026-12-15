import { describe, expect, it } from 'vitest';
import { cleanBadge, monogramFromName, parseAvatarConfig } from '../src/web/app/avatar-config.js';
import { loadSession, saveSession } from '../src/web/app/session.js';
import { money } from '../src/web/app/format.js';
import {
  goalWhatIf,
  habitConfirmCopy,
  hasUsableIntelligence,
  runwayLine,
  SAFE_TO_SPEND_PROMPT,
  safeToSpendLine,
  spendFollowsHabitCheck,
} from '../src/web/app/intelligence-view.js';

function memoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value); },
    removeItem: (key: string) => { store.delete(key); },
  };
}

describe('hasUsableIntelligence', () => {
  it('is false for empty reports and setup-only pointers', () => {
    expect(hasUsableIntelligence({
      safeToSpendTodayMinor: null,
      emergencyRunwayMonths: null,
      goalPaces: [],
      pointers: ['Add your cash and next payday to see what is safe to spend today.'],
    })).toBe(false);
  });

  it('is true when safe to spend, runway, goals, or real pointers exist', () => {
    expect(hasUsableIntelligence({
      safeToSpendTodayMinor: 1_200,
      emergencyRunwayMonths: null,
      goalPaces: [],
      pointers: [],
    })).toBe(true);
    expect(hasUsableIntelligence({
      safeToSpendTodayMinor: null,
      emergencyRunwayMonths: 2.5,
      goalPaces: [],
      pointers: [],
    })).toBe(true);
    expect(hasUsableIntelligence({
      safeToSpendTodayMinor: null,
      emergencyRunwayMonths: null,
      goalPaces: [{ goalId: 'g1', title: 'Rainy day', category: 'emergency', remainingMinor: 500, months: 2, days: 60 }],
      pointers: [],
    }, [{ id: 'g1', title: 'Rainy day' } as never])).toBe(true);
    expect(hasUsableIntelligence({
      safeToSpendTodayMinor: null,
      emergencyRunwayMonths: null,
      goalPaces: [],
      pointers: ['Groceries ran 18% above the weekly pace.'],
    })).toBe(true);
  });
});

describe('safe to spend and runway', () => {
  it('treats a missing number as a setup prompt, not zero dollars', () => {
    const line = safeToSpendLine(null);
    expect(line).toEqual({ kind: 'prompt', text: SAFE_TO_SPEND_PROMPT });
    expect(line.kind === 'prompt' && line.text.includes('$0')).toBe(false);
    expect(line.kind === 'prompt' && line.text === money(0)).toBe(false);
    expect(safeToSpendLine(undefined).kind).toBe('prompt');
  });

  it('keeps a real zero', () => {
    expect(safeToSpendLine(0)).toEqual({ kind: 'amount', minor: 0 });
    expect(runwayLine(null).kind).toBe('prompt');
    expect(runwayLine(0)).toEqual({ kind: 'amount', minor: 0 });
  });
});

describe('goal what-if', () => {
  it('shortens the pace from the contribution and the remaining amount', () => {
    expect(goalWhatIf({
      remainingMinor: 30_000,
      monthlyContributionMinor: 10_000,
      extraMonthlyMinor: 0,
    })).toEqual({ months: 3, days: 90 });
    expect(goalWhatIf({
      remainingMinor: 30_000,
      monthlyContributionMinor: 10_000,
      extraMonthlyMinor: 5_000,
    })).toEqual({ months: 2, days: 60 });
  });

  it('does not invent a pace when nothing is contributed', () => {
    expect(goalWhatIf({
      remainingMinor: 30_000,
      monthlyContributionMinor: 0,
      extraMonthlyMinor: 0,
    })).toEqual({ months: null, days: null });
  });
});

describe('habit confirmation', () => {
  it('logs when the check route is missing and pauses when the check asks', () => {
    expect(spendFollowsHabitCheck({ missing: true, needsConfirmation: true })).toBe('log');
    expect(spendFollowsHabitCheck({ missing: false, needsConfirmation: true })).toBe('confirm');
    expect(spendFollowsHabitCheck({ missing: false, needsConfirmation: false })).toBe('log');
  });

  it('shows the delay sentence the check already wrote', () => {
    expect(habitConfirmCopy({
      message: 'This pushes Rainy day back by 12 days.',
      goalDelayDays: 12,
      goalTitle: 'Rainy day',
    })).toBe('This pushes Rainy day back by 12 days.');
  });
});

describe('avatar config', () => {
  it('keeps a plain badge and drops markup', () => {
    expect(monogramFromName('Ada Lovelace')).toBe('AL');
    expect(cleanBadge('<b>Goal</b>')).toBe('Goal');
    expect(cleanBadge('Streak')).toBe('Streak');
    const parsed = parseAvatarConfig({
      mode: 'preset',
      presetId: 'twin',
      paletteId: 'gold',
      frameStyle: 'line',
      statusBadge: 'Goal',
    });
    expect(parsed?.statusBadge).toBe('Goal');
    expect(parseAvatarConfig({ mode: 'image', presetId: 'twin' })).toBeNull();
  });

  it('stores a valid portrait on the session and drops a broken one', () => {
    (globalThis as { localStorage?: unknown }).localStorage = memoryStorage();
    const account = { id: '123e4567-e89b-12d3-a456-426614174009', owner: 'ada' };
    saveSession({
      account,
      household: [],
      user: {
        email: 'ada@example.com',
        displayName: 'Ada Lovelace',
        avatarConfig: {
          mode: 'monogram',
          presetId: 'twin',
          paletteId: 'gold',
          frameStyle: 'double',
          statusBadge: 'Streak',
        },
      },
    });
    expect(loadSession()?.user?.avatarConfig?.mode).toBe('monogram');

    saveSession({
      account,
      household: [],
      user: {
        email: 'ada@example.com',
        displayName: 'Ada Lovelace',
        avatarConfig: {
          mode: 'preset',
          presetId: 'not-a-face',
          paletteId: 'gold',
          frameStyle: 'line',
          statusBadge: null,
        },
      },
    });
    expect(loadSession()?.user?.email).toBe('ada@example.com');
    expect(loadSession()?.user?.avatarConfig).toBeUndefined();
  });
});
