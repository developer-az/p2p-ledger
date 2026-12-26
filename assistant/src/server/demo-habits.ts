import type { PersonalFinanceStore } from './personal-finance.js';
import type { SpendCategory, SpendLogStore } from './spend-log.js';

const MS_DAY = 86_400_000;
const MS_HOUR = 3_600_000;

export type DemoPersona = 'anthony' | 'sam' | 'jordan';

interface DemoSpend {
  daysAgo: number;
  hoursAgo?: number;
  amountMinor: number;
  category: SpendCategory;
  note: string;
}

interface DemoProfile {
  cashMinor: number;
  creditMinor: number;
  weeklyBudgetMinor: number;
  incomeMinor: number;
  incomeSource: 'salary' | 'freelance';
  /** Paydays before today: the current month plus enough prior months to see a rhythm. */
  incomeDaysAgo: number[];
  spends: DemoSpend[];
}

const ANTHONY: DemoProfile = {
  cashMinor: 320_000,
  creditMinor: 45_000,
  weeklyBudgetMinor: 45_000,
  incomeMinor: 420_000,
  incomeSource: 'salary',
  incomeDaysAgo: [17, 47, 77],
  spends: [
    { daysAgo: 0, hoursAgo: 2, amountMinor: 450, category: 'dining', note: 'Coffee' },
    { daysAgo: 0, hoursAgo: 5, amountMinor: 1_650, category: 'dining', note: 'Lunch with Sam' },
    { daysAgo: 1, hoursAgo: 3, amountMinor: 4_210, category: 'groceries', note: 'Weekly shop' },
    { daysAgo: 1, hoursAgo: 8, amountMinor: 350, category: 'dining', note: 'Coffee' },
    { daysAgo: 2, hoursAgo: 4, amountMinor: 280, category: 'transport', note: 'Bus pass' },
    { daysAgo: 2, hoursAgo: 9, amountMinor: 3_200, category: 'dining', note: 'Dinner out' },
    { daysAgo: 3, hoursAgo: 6, amountMinor: 5_400, category: 'entertainment', note: 'Concert' },
    { daysAgo: 4, hoursAgo: 5, amountMinor: 8_900, category: 'shopping', note: 'Running shoes' },
    { daysAgo: 5, hoursAgo: 4, amountMinor: 6_120, category: 'groceries', note: 'Market run' },
    { daysAgo: 6, hoursAgo: 7, amountMinor: 2_200, category: 'health', note: 'Pharmacy' },
    { daysAgo: 7, hoursAgo: 5, amountMinor: 1_450, category: 'dining', note: 'Lunch' },
    { daysAgo: 8, hoursAgo: 6, amountMinor: 7_800, category: 'entertainment', note: 'Tickets' },
    { daysAgo: 9, hoursAgo: 4, amountMinor: 5_400, category: 'groceries', note: 'Groceries' },
    { daysAgo: 10, hoursAgo: 8, amountMinor: 2_600, category: 'dining', note: 'Pizza night' },
    { daysAgo: 11, hoursAgo: 3, amountMinor: 450, category: 'dining', note: 'Coffee' },
    { daysAgo: 14, hoursAgo: 4, amountMinor: 4_300, category: 'groceries', note: 'Corner store' },
    { daysAgo: 16, hoursAgo: 7, amountMinor: 3_100, category: 'dining', note: 'Dinner' },
    { daysAgo: 18, hoursAgo: 5, amountMinor: 1_200, category: 'transport', note: 'Train' },
    { daysAgo: 20, hoursAgo: 6, amountMinor: 145_000, category: 'housing', note: 'Rent share' },
    { daysAgo: 20, hoursAgo: 6, amountMinor: 8_800, category: 'shopping', note: 'Jacket' },
    { daysAgo: 22, hoursAgo: 4, amountMinor: 1_800, category: 'dining', note: 'Lunch' },
    { daysAgo: 24, hoursAgo: 8, amountMinor: 6_000, category: 'groceries', note: 'Costco' },
    { daysAgo: 27, hoursAgo: 5, amountMinor: 4_200, category: 'entertainment', note: 'Movie night' },
    { daysAgo: 30, hoursAgo: 7, amountMinor: 2_200, category: 'dining', note: 'Takeout' },
    { daysAgo: 33, hoursAgo: 4, amountMinor: 900, category: 'transport', note: 'Transit' },
    { daysAgo: 36, hoursAgo: 6, amountMinor: 1_500, category: 'health', note: 'Vitamins' },
    { daysAgo: 40, hoursAgo: 5, amountMinor: 3_500, category: 'shopping', note: 'Home supplies' },
    // Previous 30 days, so comparison charts and the monthly close have a real baseline.
    { daysAgo: 31, hoursAgo: 5, amountMinor: 6_820, category: 'groceries', note: 'Whole Foods' },
    { daysAgo: 34, hoursAgo: 6, amountMinor: 4_200, category: 'dining', note: 'Dinner' },
    { daysAgo: 35, hoursAgo: 6, amountMinor: 7_240, category: 'groceries', note: 'Greenmarket' },
    { daysAgo: 38, hoursAgo: 4, amountMinor: 450, category: 'dining', note: 'Coffee' },
    { daysAgo: 40, hoursAgo: 5, amountMinor: 1_200, category: 'transport', note: 'Train' },
    { daysAgo: 43, hoursAgo: 4, amountMinor: 6_100, category: 'groceries', note: 'Market run' },
    { daysAgo: 44, hoursAgo: 5, amountMinor: 4_200, category: 'entertainment', note: 'Movie night' },
    { daysAgo: 44, hoursAgo: 6, amountMinor: 2_200, category: 'health', note: 'Pharmacy' },
    { daysAgo: 45, hoursAgo: 5, amountMinor: 8_800, category: 'shopping', note: 'Coat' },
    { daysAgo: 46, hoursAgo: 5, amountMinor: 2_200, category: 'dining', note: 'Lunch' },
    { daysAgo: 49, hoursAgo: 4, amountMinor: 5_200, category: 'health', note: 'Dentist' },
    { daysAgo: 50, hoursAgo: 6, amountMinor: 145_000, category: 'housing', note: 'Rent share' },
    { daysAgo: 52, hoursAgo: 4, amountMinor: 7_800, category: 'entertainment', note: 'Concert' },
    { daysAgo: 53, hoursAgo: 7, amountMinor: 525, category: 'dining', note: 'Coffee' },
    { daysAgo: 54, hoursAgo: 6, amountMinor: 6_200, category: 'entertainment', note: 'Tickets' },
    { daysAgo: 55, hoursAgo: 5, amountMinor: 7_460, category: 'groceries', note: 'Warehouse run' },
    { daysAgo: 56, hoursAgo: 7, amountMinor: 1_800, category: 'transport', note: 'Rideshare' },
    { daysAgo: 57, hoursAgo: 6, amountMinor: 2_800, category: 'dining', note: 'Pizza night' },
    // Older history gives the 90-day windows and the previous month a normal shape.
    { daysAgo: 63, hoursAgo: 5, amountMinor: 6_400, category: 'groceries', note: 'Groceries' },
    { daysAgo: 68, hoursAgo: 6, amountMinor: 3_200, category: 'dining', note: 'Dinner' },
    { daysAgo: 72, hoursAgo: 5, amountMinor: 1_200, category: 'transport', note: 'Train' },
    { daysAgo: 76, hoursAgo: 6, amountMinor: 4_500, category: 'shopping', note: 'Kitchen' },
    { daysAgo: 82, hoursAgo: 5, amountMinor: 7_800, category: 'groceries', note: 'Bulk groceries' },
    { daysAgo: 86, hoursAgo: 4, amountMinor: 5_400, category: 'entertainment', note: 'Concert' },
    { daysAgo: 89, hoursAgo: 5, amountMinor: 2_100, category: 'dining', note: 'Lunch' },
    // Recurring streams for PLAN 5. A little history, one price rise, and two
    // candidates (a finished trial and a single charge) so SUBSCRIPTIONS is populated.
    { daysAgo: 6, hoursAgo: 6, amountMinor: 1_799, category: 'entertainment', note: 'Netflix' },
    { daysAgo: 36, hoursAgo: 6, amountMinor: 1_799, category: 'entertainment', note: 'Netflix' },
    { daysAgo: 66, hoursAgo: 6, amountMinor: 1_799, category: 'entertainment', note: 'Netflix' },
    { daysAgo: 96, hoursAgo: 6, amountMinor: 1_549, category: 'entertainment', note: 'Netflix' },
    { daysAgo: 2, hoursAgo: 7, amountMinor: 1_199, category: 'entertainment', note: 'Spotify' },
    { daysAgo: 32, hoursAgo: 7, amountMinor: 1_199, category: 'entertainment', note: 'Spotify' },
    { daysAgo: 62, hoursAgo: 7, amountMinor: 1_199, category: 'entertainment', note: 'Spotify' },
    { daysAgo: 9, hoursAgo: 5, amountMinor: 299, category: 'other', note: 'iCloud+' },
    { daysAgo: 39, hoursAgo: 5, amountMinor: 299, category: 'other', note: 'iCloud+' },
    { daysAgo: 69, hoursAgo: 5, amountMinor: 299, category: 'other', note: 'iCloud+' },
    { daysAgo: 26, hoursAgo: 4, amountMinor: 6_000, category: 'health', note: 'Equinox Gym' },
    { daysAgo: 117, hoursAgo: 4, amountMinor: 6_000, category: 'health', note: 'Equinox Gym' },
    { daysAgo: 208, hoursAgo: 4, amountMinor: 6_000, category: 'health', note: 'Equinox Gym' },
    { daysAgo: 344, hoursAgo: 3, amountMinor: 15_588, category: 'other', note: 'Adobe Creative Cloud' },
    { daysAgo: 709, hoursAgo: 3, amountMinor: 15_588, category: 'other', note: 'Adobe Creative Cloud' },
    { daysAgo: 44, hoursAgo: 5, amountMinor: 100, category: 'entertainment', note: 'Hulu' },
    { daysAgo: 21, hoursAgo: 5, amountMinor: 1_799, category: 'entertainment', note: 'Hulu' },
    { daysAgo: 5, hoursAgo: 8, amountMinor: 1_495, category: 'entertainment', note: 'Audible' },
  ],
};

const SAM: DemoProfile = {
  cashMinor: 185_000,
  creditMinor: 0,
  weeklyBudgetMinor: 28_000,
  incomeMinor: 320_000,
  incomeSource: 'salary',
  incomeDaysAgo: [17],
  spends: [
    { daysAgo: 0, hoursAgo: 4, amountMinor: 1_200, category: 'dining', note: 'Team lunch' },
    { daysAgo: 1, hoursAgo: 5, amountMinor: 2_800, category: 'transport', note: 'Rideshare' },
    { daysAgo: 2, hoursAgo: 7, amountMinor: 5_100, category: 'groceries', note: 'Groceries' },
    { daysAgo: 4, hoursAgo: 3, amountMinor: 3_600, category: 'entertainment', note: 'Climbing gym' },
    { daysAgo: 6, hoursAgo: 6, amountMinor: 1_800, category: 'dining', note: 'Coffee + pastry' },
    { daysAgo: 8, hoursAgo: 4, amountMinor: 4_400, category: 'health', note: 'Physio' },
    { daysAgo: 11, hoursAgo: 5, amountMinor: 6_200, category: 'shopping', note: 'Desk lamp' },
    { daysAgo: 14, hoursAgo: 7, amountMinor: 2_100, category: 'dining', note: 'Dinner' },
    { daysAgo: 17, hoursAgo: 4, amountMinor: 5_800, category: 'groceries', note: 'Weekly shop' },
    { daysAgo: 21, hoursAgo: 6, amountMinor: 1_500, category: 'transport', note: 'Train' },
    { daysAgo: 25, hoursAgo: 5, amountMinor: 3_200, category: 'entertainment', note: 'Concert' },
    { daysAgo: 30, hoursAgo: 4, amountMinor: 2_400, category: 'dining', note: 'Brunch' },
  ],
};

const JORDAN: DemoProfile = {
  cashMinor: 90_000,
  creditMinor: 120_000,
  weeklyBudgetMinor: 20_000,
  incomeMinor: 260_000,
  incomeSource: 'freelance',
  incomeDaysAgo: [17],
  spends: [
    { daysAgo: 0, hoursAgo: 3, amountMinor: 3_400, category: 'groceries', note: 'Groceries' },
    { daysAgo: 2, hoursAgo: 6, amountMinor: 1_100, category: 'transport', note: 'Fuel' },
    { daysAgo: 4, hoursAgo: 5, amountMinor: 2_600, category: 'dining', note: 'Dinner' },
    { daysAgo: 7, hoursAgo: 7, amountMinor: 8_500, category: 'housing', note: 'Utilities' },
    { daysAgo: 10, hoursAgo: 4, amountMinor: 1_800, category: 'health', note: 'Pharmacy' },
    { daysAgo: 14, hoursAgo: 6, amountMinor: 4_200, category: 'shopping', note: 'Household' },
    { daysAgo: 19, hoursAgo: 5, amountMinor: 2_900, category: 'dining', note: 'Takeout' },
    { daysAgo: 26, hoursAgo: 4, amountMinor: 3_100, category: 'groceries', note: 'Market' },
  ],
};

const PROFILES: Record<DemoPersona, DemoProfile> = { anthony: ANTHONY, sam: SAM, jordan: JORDAN };

function at(now: Date, daysAgo: number, hoursAgo = 0): string {
  return new Date(now.getTime() - daysAgo * MS_DAY - hoursAgo * MS_HOUR).toISOString();
}

/**
 * Gives a demo wallet a believable personal history so the product has something
 * to teach with on first open. Idempotent: a wallet with any spend log is left alone.
 */
export async function seedDemoHabits(
  spendLogs: SpendLogStore,
  finance: PersonalFinanceStore,
  accountId: string,
  persona: DemoPersona,
  now = new Date(),
): Promise<boolean> {
  const existing = await spendLogs.list(accountId, { limit: 1 });
  if (existing.length > 0) return false;
  const profile = PROFILES[persona];
  await finance.updateProfile(accountId, 'USD', {
    walletCashMinor: profile.cashMinor,
    creditOwedMinor: profile.creditMinor,
    weeklyBudgetMinor: profile.weeklyBudgetMinor,
    spendLogsAffectWallet: true,
  }, now);
  // Income lives in the shared database while spend logs can be per-instance
  // memory, so check income separately: a cold instance must not add it again.
  const incomeSoFar = await finance.listIncome(accountId, { limit: 1 });
  if (incomeSoFar.length === 0) {
    for (const daysAgo of profile.incomeDaysAgo) {
      await finance.recordIncome(accountId, {
        amountMinor: profile.incomeMinor,
        source: profile.incomeSource,
        note: profile.incomeSource === 'salary' ? 'Salary' : 'Demo income',
        occurredAt: at(now, daysAgo, 3),
      }, now);
    }
  }
  for (const spend of profile.spends) {
    await spendLogs.record(accountId, {
      amountMinor: spend.amountMinor,
      category: spend.category,
      note: spend.note,
      occurredAt: at(now, spend.daysAgo, spend.hoursAgo ?? 0),
      source: 'import',
    }, now);
  }
  return true;
}
