import { describe, expect, it } from 'vitest';
import type { FieldCipher } from '../src/server/envelope.js';
import {
  FINANCIAL_CONTEXT_SCHEMA_SQL,
  InMemoryFinancialContextStore,
  createFinancialContextStore,
  type FinancialContextPatch,
} from '../src/server/financial-context.js';
import {
  GoalNotFoundError,
  InMemorySavingsGoalStore,
  PostgresSavingsGoalStore,
  SAVINGS_GOALS_SCHEMA_SQL,
  createSavingsGoalStore,
} from '../src/server/goals.js';

const ACCOUNT = '00000000-0000-4000-8000-000000000001';
const OTHER = '00000000-0000-4000-8000-000000000002';

describe('savings goals store', () => {
  it('creates, updates, archives, and deletes a goal', async () => {
    const store = new InMemorySavingsGoalStore();
    const created = await store.create(ACCOUNT, {
      title: '  Japan Trip  ',
      category: 'travel',
      targetMinor: 150_000,
      savedMinor: 20_000,
      monthlyContributionMinor: 10_000,
      targetDate: '2027-06-01',
      priority: 2,
    }, new Date('2026-12-01T00:00:00Z'));

    expect(created.title).toBe('Japan Trip');
    expect(created.archived).toBe(false);
    created.archived = true;

    const listed = await store.list(ACCOUNT);
    expect(listed).toHaveLength(1);
    expect(listed[0]?.archived).toBe(false);
    expect(listed[0]?.targetDate).toBe('2027-06-01');

    const updated = await store.update(ACCOUNT, created.id, {
      savedMinor: 25_000,
      targetDate: null,
      priority: 0,
    }, new Date('2026-12-02T00:00:00Z'));
    expect(updated.savedMinor).toBe(25_000);
    expect(updated.targetDate).toBeNull();
    expect(updated.title).toBe('Japan Trip');

    const archived = await store.archive(ACCOUNT, created.id, new Date('2026-12-03T00:00:00Z'));
    expect(archived.archived).toBe(true);
    expect(await store.list(ACCOUNT)).toEqual([]);
    expect((await store.list(ACCOUNT, { includeArchived: true })).map((goal) => goal.id)).toEqual([created.id]);

    expect(await store.delete(ACCOUNT, created.id)).toBe(true);
    expect(await store.delete(ACCOUNT, created.id)).toBe(false);
    expect(await store.get(ACCOUNT, created.id)).toBeNull();
  });

  it('sorts open goals by priority and keeps accounts apart', async () => {
    const store = new InMemorySavingsGoalStore();
    await store.create(ACCOUNT, { title: 'Later', category: 'custom', targetMinor: 100, priority: 1 }, new Date('2026-02-01T00:00:00Z'));
    await store.create(ACCOUNT, { title: 'Earlier', category: 'custom', targetMinor: 100, priority: 1 }, new Date('2026-01-01T00:00:00Z'));
    await store.create(ACCOUNT, { title: 'Top', category: 'travel', targetMinor: 100, priority: 0 }, new Date('2026-03-01T00:00:00Z'));
    await store.create(OTHER, { title: 'Other', category: 'emergency', targetMinor: 100 }, new Date('2026-01-01T00:00:00Z'));

    expect((await store.list(ACCOUNT)).map((goal) => goal.title)).toEqual(['Top', 'Earlier', 'Later']);
    expect((await store.list(OTHER)).map((goal) => goal.title)).toEqual(['Other']);

    const later = (await store.list(ACCOUNT)).find((goal) => goal.title === 'Later');
    expect(later).toBeDefined();
    await store.archive(ACCOUNT, later?.id ?? '');
    expect((await store.list(ACCOUNT)).map((goal) => goal.title)).toEqual(['Top', 'Earlier']);
    expect((await store.list(ACCOUNT, { includeArchived: true })).map((goal) => goal.title)).toEqual(['Top', 'Earlier', 'Later']);
    await store.deleteAll(ACCOUNT);
    expect(await store.list(ACCOUNT, { includeArchived: true })).toEqual([]);
    expect(await store.list(OTHER)).toHaveLength(1);
  });

  it('rejects bad input and a missing goal without dropping the saved row', async () => {
    const store = new InMemorySavingsGoalStore();
    const goal = await store.create(ACCOUNT, { title: 'Rainy day', category: 'emergency', targetMinor: 5_000 });
    await expect(store.update(ACCOUNT, goal.id, { title: '   ' })).rejects.toThrow(/title/);
    await expect(store.create(ACCOUNT, { title: 'Nope', category: 'emergency', targetMinor: 0 })).rejects.toThrow(/targetMinor/);
    await expect(store.create(ACCOUNT, { title: 'Nope', category: 'emergency', targetMinor: 100, targetDate: '2026-02-31' })).rejects.toThrow(/targetDate/);
    await expect(store.update(ACCOUNT, 'missing', { savedMinor: 1 })).rejects.toBeInstanceOf(GoalNotFoundError);
    expect((await store.get(ACCOUNT, goal.id))?.title).toBe('Rainy day');
  });

  it('encrypts the title at rest and returns the plaintext', async () => {
    const seen: string[] = [];
    const cipher: FieldCipher = {
      async encryptField(_accountId: string, plain: string) {
        const blob = `v1:${plain}`;
        seen.push(blob);
        return blob;
      },
      async decryptField(_accountId: string, blob: string) {
        expect(blob.startsWith('v1:')).toBe(true);
        return blob.slice(3);
      },
    };
    const store = new InMemorySavingsGoalStore(cipher);
    await store.create(ACCOUNT, { title: 'Japan Trip', category: 'travel', targetMinor: 100 });
    expect(seen).toEqual(['v1:Japan Trip']);
    expect((await store.list(ACCOUNT))[0]?.title).toBe('Japan Trip');
  });

  it('keeps postgres RLS in the goal schema and uses memory without a database url', () => {
    expect(SAVINGS_GOALS_SCHEMA_SQL).toContain('savings_goals');
    expect(SAVINGS_GOALS_SCHEMA_SQL).toContain('force row level security');
    expect(SAVINGS_GOALS_SCHEMA_SQL).toContain("current_setting('app.user_id', true)");
    expect(createSavingsGoalStore({})).toBeInstanceOf(InMemorySavingsGoalStore);
    expect(PostgresSavingsGoalStore).toBeTypeOf('function');
  });
});

describe('financial context store', () => {
  it('starts from a plain default and merges caps', async () => {
    const store = new InMemoryFinancialContextStore();
    const initial = await store.get(ACCOUNT, new Date('2026-12-01T00:00:00Z'));
    expect(initial.payCadence).toBe('monthly');
    expect(initial.nextPayday).toBeNull();
    expect(initial.habitStrictness).toBe('balanced');
    expect(initial.financeComfort).toBe('plain');
    expect(initial.primaryFocus).toBe('save_goal');
    expect(initial.emergencyTargetMonths).toBe(3);
    expect(initial.categoryCaps).toEqual({});

    initial.categoryCaps.dining = 1;
    expect((await store.get(ACCOUNT)).categoryCaps.dining).toBeUndefined();

    const updated = await store.update(ACCOUNT, {
      payCadence: 'biweekly',
      nextPayday: '2026-12-18',
      monthlyFixedBillsMinor: 120_000,
      emergencyTargetMonths: 6,
      habitStrictness: 'strict',
      financeComfort: 'detailed',
      primaryFocus: 'build_runway',
      categoryCaps: { dining: 8_000, groceries: 20_000 },
    });
    expect(updated.payCadence).toBe('biweekly');
    expect(updated.nextPayday).toBe('2026-12-18');
    expect(updated.habitStrictness).toBe('strict');
    expect(updated.categoryCaps).toEqual({ dining: 8_000, groceries: 20_000 });

    const cleared = await store.update(ACCOUNT, {
      nextPayday: null,
      categoryCaps: { dining: null },
    });
    expect(cleared.nextPayday).toBeNull();
    expect(cleared.categoryCaps).toEqual({ groceries: 20_000 });
    expect(cleared.monthlyFixedBillsMinor).toBe(120_000);
  });

  it('drops unknown cap keys and rejects bad values without saving them', async () => {
    const store = new InMemoryFinancialContextStore();
    await store.update(ACCOUNT, { monthlyFixedBillsMinor: 500 });
    const patch = { categoryCaps: { dining: 400, rent: 10 } } as FinancialContextPatch;
    const saved = await store.update(ACCOUNT, patch);
    expect(saved.categoryCaps).toEqual({ dining: 400 });

    await expect(store.update(ACCOUNT, { categoryCaps: { dining: 10.5 } })).rejects.toThrow(/dining cap/);
    await expect(store.update(ACCOUNT, { payCadence: 'yearly' as 'monthly' })).rejects.toThrow(/payCadence/);
    await expect(store.update(ACCOUNT, { nextPayday: '2026-02-31' })).rejects.toThrow(/nextPayday/);
    await expect(store.update(ACCOUNT, { emergencyTargetMonths: 37 })).rejects.toThrow(/emergencyTargetMonths/);
    const current = await store.get(ACCOUNT);
    expect(current.monthlyFixedBillsMinor).toBe(500);
    expect(current.categoryCaps.dining).toBe(400);
    expect(current.payCadence).toBe('monthly');
  });

  it('keeps accounts apart and can forget one', async () => {
    const store = new InMemoryFinancialContextStore();
    await store.update(ACCOUNT, { habitStrictness: 'strict' });
    await store.update(OTHER, { habitStrictness: 'gentle' });
    await store.deleteAll(ACCOUNT);
    expect((await store.get(ACCOUNT)).habitStrictness).toBe('balanced');
    expect((await store.get(OTHER)).habitStrictness).toBe('gentle');
  });

  it('declares RLS for financial_context and uses memory without a database url', () => {
    expect(FINANCIAL_CONTEXT_SCHEMA_SQL).toContain('financial_context');
    expect(FINANCIAL_CONTEXT_SCHEMA_SQL).toContain('category_caps_json');
    expect(FINANCIAL_CONTEXT_SCHEMA_SQL).toContain('force row level security');
    expect(FINANCIAL_CONTEXT_SCHEMA_SQL).toContain("current_setting('app.user_id', true)");
    expect(createFinancialContextStore({})).toBeInstanceOf(InMemoryFinancialContextStore);
  });
});
