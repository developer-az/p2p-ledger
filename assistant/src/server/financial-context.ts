import { databaseUrlFromEnv } from './integrity-postgres.js';
import { MAX_MINOR_UI } from './money.js';
import { sharedPool } from './pg-pool.js';
import { withUser } from './rls.js';
import { ensureSchemaOnce } from './schema-gate.js';
import { parseDateOnly } from './goals.js';
import { SPEND_CATEGORIES, type SpendCategory } from './spend-log.js';

export const PAY_CADENCES = ['weekly', 'biweekly', 'semimonthly', 'monthly', 'irregular'] as const;
export type PayCadence = (typeof PAY_CADENCES)[number];

export const HABIT_STRICTNESS = ['gentle', 'balanced', 'strict'] as const;
export type HabitStrictness = (typeof HABIT_STRICTNESS)[number];

export const FINANCE_COMFORT = ['plain', 'detailed'] as const;
export type FinanceComfort = (typeof FINANCE_COMFORT)[number];

export const PRIMARY_FOCUSES = ['save_goal', 'pay_debt', 'stop_overspending', 'build_runway'] as const;
export type PrimaryFocus = (typeof PRIMARY_FOCUSES)[number];

/** Weekly spend caps in minor units, keyed by spend category. */
export type CategoryCaps = Partial<Record<SpendCategory, number>>;

export interface FinancialContext {
  accountId: string;
  payCadence: PayCadence;
  /** UTC calendar date, YYYY-MM-DD, or null until the person sets one. */
  nextPayday: string | null;
  monthlyFixedBillsMinor: number;
  /** How many months of bills they want covered. 0 means they have not chosen a target. */
  emergencyTargetMonths: number;
  habitStrictness: HabitStrictness;
  financeComfort: FinanceComfort;
  primaryFocus: PrimaryFocus;
  categoryCaps: CategoryCaps;
  updatedAt: string;
}

export interface FinancialContextPatch {
  payCadence?: PayCadence;
  nextPayday?: string | null;
  monthlyFixedBillsMinor?: number;
  emergencyTargetMonths?: number;
  habitStrictness?: HabitStrictness;
  financeComfort?: FinanceComfort;
  primaryFocus?: PrimaryFocus;
  /**
   * Merged onto the current caps. A null value clears that category.
   * Keys that are omitted stay as they are.
   */
  categoryCaps?: Partial<Record<SpendCategory, number | null>>;
}

export interface FinancialContextStore {
  get(accountId: string, now?: Date): Promise<FinancialContext>;
  update(accountId: string, patch: FinancialContextPatch, now?: Date): Promise<FinancialContext>;
  deleteAll(accountId: string): Promise<void>;
}

const PAY_CADENCE_SET: ReadonlySet<string> = new Set(PAY_CADENCES);
const HABIT_STRICTNESS_SET: ReadonlySet<string> = new Set(HABIT_STRICTNESS);
const FINANCE_COMFORT_SET: ReadonlySet<string> = new Set(FINANCE_COMFORT);
const PRIMARY_FOCUS_SET: ReadonlySet<string> = new Set(PRIMARY_FOCUSES);

export const MAX_EMERGENCY_TARGET_MONTHS = 36;

export function isPayCadence(value: string): value is PayCadence {
  return PAY_CADENCE_SET.has(value);
}

export function isHabitStrictness(value: string): value is HabitStrictness {
  return HABIT_STRICTNESS_SET.has(value);
}

export function isFinanceComfort(value: string): value is FinanceComfort {
  return FINANCE_COMFORT_SET.has(value);
}

export function isPrimaryFocus(value: string): value is PrimaryFocus {
  return PRIMARY_FOCUS_SET.has(value);
}

function assertMoney(value: number, label: string): number {
  if (!Number.isInteger(value) || value < 0 || value > MAX_MINOR_UI) {
    throw new Error(`${label} must be an integer from 0 to ${MAX_MINOR_UI}`);
  }
  return value;
}

function assertMonths(value: number): number {
  if (!Number.isInteger(value) || value < 0 || value > MAX_EMERGENCY_TARGET_MONTHS) {
    throw new Error(`emergencyTargetMonths must be an integer from 0 to ${MAX_EMERGENCY_TARGET_MONTHS}`);
  }
  return value;
}

function requirePayCadence(value: string): PayCadence {
  if (!isPayCadence(value)) throw new Error('payCadence must be weekly, biweekly, semimonthly, monthly, or irregular');
  return value;
}

function requireStrictness(value: string): HabitStrictness {
  if (!isHabitStrictness(value)) throw new Error('habitStrictness must be gentle, balanced, or strict');
  return value;
}

function requireComfort(value: string): FinanceComfort {
  if (!isFinanceComfort(value)) throw new Error('financeComfort must be plain or detailed');
  return value;
}

function requireFocus(value: string): PrimaryFocus {
  if (!isPrimaryFocus(value)) throw new Error('primaryFocus must be save_goal, pay_debt, stop_overspending, or build_runway');
  return value;
}

export function defaultFinancialContext(accountId: string, now = new Date()): FinancialContext {
  return {
    accountId,
    payCadence: 'monthly',
    nextPayday: null,
    monthlyFixedBillsMinor: 0,
    emergencyTargetMonths: 3,
    habitStrictness: 'balanced',
    financeComfort: 'plain',
    primaryFocus: 'save_goal',
    categoryCaps: {},
    updatedAt: now.toISOString(),
  };
}

function nextCaps(current: CategoryCaps, patch: FinancialContextPatch['categoryCaps']): CategoryCaps {
  if (patch === undefined) return { ...current };
  const next: CategoryCaps = { ...current };
  for (const category of SPEND_CATEGORIES) {
    if (!Object.prototype.hasOwnProperty.call(patch, category)) continue;
    const value = patch[category];
    if (value === undefined) continue;
    if (value === null) {
      delete next[category];
      continue;
    }
    next[category] = assertMoney(value, `${category} cap`);
  }
  return next;
}

export function applyContextUpdate(
  existing: FinancialContext,
  patch: FinancialContextPatch,
  now: Date,
): FinancialContext {
  const nextPayday = patch.nextPayday === undefined
    ? existing.nextPayday
    : patch.nextPayday === null
      ? null
      : parseDateOnly(patch.nextPayday, 'nextPayday');
  return {
    ...existing,
    payCadence: patch.payCadence !== undefined ? requirePayCadence(patch.payCadence) : existing.payCadence,
    nextPayday,
    monthlyFixedBillsMinor: patch.monthlyFixedBillsMinor !== undefined
      ? assertMoney(patch.monthlyFixedBillsMinor, 'monthlyFixedBillsMinor')
      : existing.monthlyFixedBillsMinor,
    emergencyTargetMonths: patch.emergencyTargetMonths !== undefined
      ? assertMonths(patch.emergencyTargetMonths)
      : existing.emergencyTargetMonths,
    habitStrictness: patch.habitStrictness !== undefined
      ? requireStrictness(patch.habitStrictness)
      : existing.habitStrictness,
    financeComfort: patch.financeComfort !== undefined
      ? requireComfort(patch.financeComfort)
      : existing.financeComfort,
    primaryFocus: patch.primaryFocus !== undefined ? requireFocus(patch.primaryFocus) : existing.primaryFocus,
    categoryCaps: nextCaps(existing.categoryCaps, patch.categoryCaps),
    updatedAt: now.toISOString(),
  };
}

function copyContext(context: FinancialContext): FinancialContext {
  return { ...context, categoryCaps: { ...context.categoryCaps } };
}

/**
 * Category caps are minor-unit numbers, not free text, so nothing here is field-encrypted.
 * Goal titles live in the savings-goal store, which does use the field cipher.
 */
export class InMemoryFinancialContextStore implements FinancialContextStore {
  private rows = new Map<string, FinancialContext>();

  async get(accountId: string, now = new Date()): Promise<FinancialContext> {
    const existing = this.rows.get(accountId);
    if (existing) return copyContext(existing);
    const created = defaultFinancialContext(accountId, now);
    this.rows.set(accountId, created);
    return copyContext(created);
  }

  async update(accountId: string, patch: FinancialContextPatch, now = new Date()): Promise<FinancialContext> {
    const base = await this.get(accountId, now);
    const next = applyContextUpdate(base, patch, now);
    this.rows.set(accountId, next);
    return copyContext(next);
  }

  async deleteAll(accountId: string): Promise<void> {
    this.rows.delete(accountId);
  }
}

function ownerPolicy(table: string): string {
  return `
alter table ${table} enable row level security;
alter table ${table} force row level security;
drop policy if exists ${table}_owner on ${table};
create policy ${table}_owner on ${table}
    using (account_id::text = current_setting('app.user_id', true))
    with check (account_id::text = current_setting('app.user_id', true));
do $$
begin
    if not exists (select 1 from pg_roles where rolname = 'settle_app') then
        create role settle_app nologin;
    end if;
    grant select, insert, update, delete on ${table} to settle_app;
exception
    when insufficient_privilege then
        raise notice 'settle_app role setup skipped: %', sqlerrm;
end
$$;
`;
}

export const FINANCIAL_CONTEXT_SCHEMA_SQL = `
create table if not exists financial_context (
    account_id                  uuid primary key,
    pay_cadence                 text        not null check (pay_cadence in ('weekly', 'biweekly', 'semimonthly', 'monthly', 'irregular')),
    next_payday                 date,
    monthly_fixed_bills_minor   bigint      not null default 0 check (monthly_fixed_bills_minor >= 0),
    emergency_target_months     int         not null default 3 check (emergency_target_months >= 0 and emergency_target_months <= 36),
    habit_strictness            text        not null check (habit_strictness in ('gentle', 'balanced', 'strict')),
    finance_comfort             text        not null check (finance_comfort in ('plain', 'detailed')),
    primary_focus               text        not null check (primary_focus in ('save_goal', 'pay_debt', 'stop_overspending', 'build_runway')),
    category_caps_json          jsonb       not null default '{}'::jsonb,
    updated_at                  timestamptz not null default now()
);
${ownerPolicy('financial_context')}
`;

function dateOnly(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(String(value));
  return match?.[1] ?? null;
}

function readCaps(value: unknown): CategoryCaps {
  let raw: unknown = value;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw) as unknown;
    } catch {
      return {};
    }
  }
  if (raw === null || typeof raw !== 'object') return {};
  const record = raw as Record<string, unknown>;
  const caps: CategoryCaps = {};
  for (const category of SPEND_CATEGORIES) {
    const amount = record[category];
    if (typeof amount === 'number' && Number.isInteger(amount) && amount >= 0 && amount <= MAX_MINOR_UI) {
      caps[category] = amount;
    }
  }
  return caps;
}

function rowToContext(row: Record<string, unknown>): FinancialContext {
  const payCadence = String(row.pay_cadence);
  const habitStrictness = String(row.habit_strictness);
  const financeComfort = String(row.finance_comfort);
  const primaryFocus = String(row.primary_focus);
  if (!isPayCadence(payCadence)) throw new Error('stored pay cadence is invalid');
  if (!isHabitStrictness(habitStrictness)) throw new Error('stored habit strictness is invalid');
  if (!isFinanceComfort(financeComfort)) throw new Error('stored finance comfort is invalid');
  if (!isPrimaryFocus(primaryFocus)) throw new Error('stored primary focus is invalid');
  return {
    accountId: String(row.account_id),
    payCadence,
    nextPayday: dateOnly(row.next_payday),
    monthlyFixedBillsMinor: Number(row.monthly_fixed_bills_minor),
    emergencyTargetMonths: Number(row.emergency_target_months),
    habitStrictness,
    financeComfort,
    primaryFocus,
    categoryCaps: readCaps(row.category_caps_json),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
  };
}

export class PostgresFinancialContextStore implements FinancialContextStore {
  constructor(private readonly connectionString: string) {}

  private async client() {
    return sharedPool(this.connectionString).connect();
  }

  private async ensureSchema(c: import('pg').PoolClient) {
    await ensureSchemaOnce(c, this.connectionString, 'financial-context', 1, async () => {
      await c.query(FINANCIAL_CONTEXT_SCHEMA_SQL);
    });
  }

  async get(accountId: string, now = new Date()): Promise<FinancialContext> {
    const c = await this.client();
    try {
      await this.ensureSchema(c);
      return await withUser(c, accountId, async () => {
        const res = await c.query(
          `select account_id, pay_cadence, to_char(next_payday, 'YYYY-MM-DD') as next_payday,
                  monthly_fixed_bills_minor, emergency_target_months, habit_strictness, finance_comfort,
                  primary_focus, category_caps_json, updated_at
             from financial_context where account_id = $1`,
          [accountId],
        );
        const existing = res.rows[0] as Record<string, unknown> | undefined;
        if (existing) return rowToContext(existing);
        const created = defaultFinancialContext(accountId, now);
        await c.query(
          `insert into financial_context (
             account_id, pay_cadence, next_payday, monthly_fixed_bills_minor, emergency_target_months,
             habit_strictness, finance_comfort, primary_focus, category_caps_json, updated_at
           ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10)`,
          [
            accountId,
            created.payCadence,
            created.nextPayday,
            created.monthlyFixedBillsMinor,
            created.emergencyTargetMonths,
            created.habitStrictness,
            created.financeComfort,
            created.primaryFocus,
            JSON.stringify(created.categoryCaps),
            created.updatedAt,
          ],
        );
        return created;
      });
    } finally {
      c.release();
    }
  }

  async update(accountId: string, patch: FinancialContextPatch, now = new Date()): Promise<FinancialContext> {
    const current = await this.get(accountId, now);
    const next = applyContextUpdate(current, patch, now);
    const c = await this.client();
    try {
      await this.ensureSchema(c);
      return await withUser(c, accountId, async () => {
        await c.query(
          `update financial_context set
             pay_cadence = $2,
             next_payday = $3,
             monthly_fixed_bills_minor = $4,
             emergency_target_months = $5,
             habit_strictness = $6,
             finance_comfort = $7,
             primary_focus = $8,
             category_caps_json = $9::jsonb,
             updated_at = $10
           where account_id = $1`,
          [
            accountId,
            next.payCadence,
            next.nextPayday,
            next.monthlyFixedBillsMinor,
            next.emergencyTargetMonths,
            next.habitStrictness,
            next.financeComfort,
            next.primaryFocus,
            JSON.stringify(next.categoryCaps),
            next.updatedAt,
          ],
        );
        const res = await c.query(
          `select account_id, pay_cadence, to_char(next_payday, 'YYYY-MM-DD') as next_payday,
                  monthly_fixed_bills_minor, emergency_target_months, habit_strictness, finance_comfort,
                  primary_focus, category_caps_json, updated_at
             from financial_context where account_id = $1`,
          [accountId],
        );
        const row = res.rows[0] as Record<string, unknown> | undefined;
        if (!row) return next;
        return rowToContext(row);
      });
    } finally {
      c.release();
    }
  }

  async deleteAll(accountId: string): Promise<void> {
    const c = await this.client();
    try {
      await this.ensureSchema(c);
      await withUser(c, accountId, async () => {
        await c.query(`delete from financial_context where account_id = $1`, [accountId]);
      });
    } finally {
      c.release();
    }
  }
}

export function createFinancialContextStore(env: NodeJS.ProcessEnv = process.env): FinancialContextStore {
  const url = databaseUrlFromEnv(env);
  if (url) return new PostgresFinancialContextStore(url);
  return new InMemoryFinancialContextStore();
}
