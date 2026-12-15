import { randomUUID } from 'node:crypto';

import type { FieldCipher } from './envelope.js';
import { databaseUrlFromEnv } from './integrity-postgres.js';
import { MAX_MINOR_UI } from './money.js';
import { sharedPool } from './pg-pool.js';
import { withUser } from './rls.js';
import { ensureSchemaOnce } from './schema-gate.js';

export const GOAL_CATEGORIES = [
  'emergency',
  'travel',
  'purchase',
  'debt_freedom',
  'investing',
  'custom',
] as const;

export type GoalCategory = (typeof GOAL_CATEGORIES)[number];

export const MAX_GOAL_TITLE_LENGTH = 100;
export const MAX_GOAL_PRIORITY = 99;

export interface SavingsGoal {
  id: string;
  accountId: string;
  /** Free text. Stored with the field cipher when one is configured. */
  title: string;
  category: GoalCategory;
  targetMinor: number;
  savedMinor: number;
  monthlyContributionMinor: number;
  /** UTC calendar date, YYYY-MM-DD, or null when the person has not picked one. */
  targetDate: string | null;
  /** Lower numbers sort first. */
  priority: number;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateGoalInput {
  title: string;
  category: GoalCategory;
  targetMinor: number;
  savedMinor?: number;
  monthlyContributionMinor?: number;
  targetDate?: string | null;
  priority?: number;
}

export interface UpdateGoalInput {
  title?: string;
  category?: GoalCategory;
  targetMinor?: number;
  savedMinor?: number;
  monthlyContributionMinor?: number;
  targetDate?: string | null;
  priority?: number;
  archived?: boolean;
}

export interface SavingsGoalStore {
  list(accountId: string, opts?: { includeArchived?: boolean }): Promise<SavingsGoal[]>;
  get(accountId: string, goalId: string): Promise<SavingsGoal | null>;
  create(accountId: string, input: CreateGoalInput, now?: Date): Promise<SavingsGoal>;
  update(accountId: string, goalId: string, patch: UpdateGoalInput, now?: Date): Promise<SavingsGoal>;
  archive(accountId: string, goalId: string, now?: Date): Promise<SavingsGoal>;
  /** Removes the row. Returns false when it was already gone. */
  delete(accountId: string, goalId: string): Promise<boolean>;
  /** Account deletion: removes every goal for this account. */
  deleteAll(accountId: string): Promise<void>;
}

export class GoalNotFoundError extends Error {
  readonly goalId: string;

  constructor(goalId: string) {
    super(`Savings goal not found: ${goalId}`);
    this.name = 'GoalNotFoundError';
    this.goalId = goalId;
  }
}

const GOAL_CATEGORY_SET: ReadonlySet<string> = new Set(GOAL_CATEGORIES);

export function isGoalCategory(value: string): value is GoalCategory {
  return GOAL_CATEGORY_SET.has(value);
}

function assertMoney(value: number, label: string, min: number): number {
  if (!Number.isInteger(value) || value < min || value > MAX_MINOR_UI) {
    const bound = min === 1 ? 'a positive integer' : 'an integer from 0';
    throw new Error(`${label} must be ${bound} up to ${MAX_MINOR_UI}`);
  }
  return value;
}

export function parseDateOnly(value: string, label: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const yearText = match?.[1];
  const monthText = match?.[2];
  const dayText = match?.[3];
  if (yearText === undefined || monthText === undefined || dayText === undefined) {
    throw new Error(`${label} must be YYYY-MM-DD`);
  }
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (utc.getUTCFullYear() !== year || utc.getUTCMonth() !== month - 1 || utc.getUTCDate() !== day) {
    throw new Error(`${label} is not a real calendar date`);
  }
  return value;
}

function normalizeTitle(value: string): string {
  const title = value.trim();
  if (!title) throw new Error('title is required');
  if (title.length > MAX_GOAL_TITLE_LENGTH) {
    throw new Error(`title must be ${MAX_GOAL_TITLE_LENGTH} characters or fewer`);
  }
  return title;
}

function requireCategory(value: string): GoalCategory {
  if (!isGoalCategory(value)) throw new Error('category is not a savings goal category');
  return value;
}

function requirePriority(value: number): number {
  if (!Number.isInteger(value) || value < 0 || value > MAX_GOAL_PRIORITY) {
    throw new Error(`priority must be an integer from 0 to ${MAX_GOAL_PRIORITY}`);
  }
  return value;
}

export function buildSavingsGoal(
  accountId: string,
  input: CreateGoalInput,
  now: Date,
  id: string = randomUUID(),
): SavingsGoal {
  const targetDate = input.targetDate == null ? null : parseDateOnly(input.targetDate, 'targetDate');
  return {
    id,
    accountId,
    title: normalizeTitle(input.title),
    category: requireCategory(input.category),
    targetMinor: assertMoney(input.targetMinor, 'targetMinor', 1),
    savedMinor: assertMoney(input.savedMinor ?? 0, 'savedMinor', 0),
    monthlyContributionMinor: assertMoney(input.monthlyContributionMinor ?? 0, 'monthlyContributionMinor', 0),
    targetDate,
    priority: requirePriority(input.priority ?? 0),
    archived: false,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
}

export function applyGoalUpdate(existing: SavingsGoal, patch: UpdateGoalInput, now: Date): SavingsGoal {
  if (patch.archived !== undefined && typeof patch.archived !== 'boolean') {
    throw new Error('archived must be a boolean');
  }
  const targetDate = patch.targetDate === undefined
    ? existing.targetDate
    : patch.targetDate === null
      ? null
      : parseDateOnly(patch.targetDate, 'targetDate');
  return {
    ...existing,
    title: patch.title !== undefined ? normalizeTitle(patch.title) : existing.title,
    category: patch.category !== undefined ? requireCategory(patch.category) : existing.category,
    targetMinor: patch.targetMinor !== undefined ? assertMoney(patch.targetMinor, 'targetMinor', 1) : existing.targetMinor,
    savedMinor: patch.savedMinor !== undefined ? assertMoney(patch.savedMinor, 'savedMinor', 0) : existing.savedMinor,
    monthlyContributionMinor: patch.monthlyContributionMinor !== undefined
      ? assertMoney(patch.monthlyContributionMinor, 'monthlyContributionMinor', 0)
      : existing.monthlyContributionMinor,
    targetDate,
    priority: patch.priority !== undefined ? requirePriority(patch.priority) : existing.priority,
    archived: patch.archived !== undefined ? patch.archived : existing.archived,
    updatedAt: now.toISOString(),
  };
}

function sortGoals(goals: readonly SavingsGoal[]): SavingsGoal[] {
  return [...goals].sort((a, b) => {
    if (a.archived !== b.archived) return a.archived ? 1 : -1;
    if (a.priority !== b.priority) return a.priority - b.priority;
    return a.createdAt.localeCompare(b.createdAt);
  });
}

function copyGoal(goal: SavingsGoal): SavingsGoal {
  return { ...goal };
}

async function encodeTitle(cipher: FieldCipher | undefined, accountId: string, title: string): Promise<string> {
  return cipher ? cipher.encryptField(accountId, title) : title;
}

async function decodeTitle(cipher: FieldCipher | undefined, accountId: string, title: string): Promise<string> {
  return cipher ? cipher.decryptField(accountId, title) : title;
}

export class InMemorySavingsGoalStore implements SavingsGoalStore {
  private goals: SavingsGoal[] = [];

  constructor(private readonly cipher?: FieldCipher) {}

  private async reveal(goal: SavingsGoal): Promise<SavingsGoal> {
    return { ...goal, title: await decodeTitle(this.cipher, goal.accountId, goal.title) };
  }

  async list(accountId: string, opts?: { includeArchived?: boolean }): Promise<SavingsGoal[]> {
    const includeArchived = opts?.includeArchived ?? false;
    const rows = sortGoals(this.goals.filter((goal) => {
      if (goal.accountId !== accountId) return false;
      return includeArchived || !goal.archived;
    }));
    return Promise.all(rows.map((goal) => this.reveal(goal)));
  }

  async get(accountId: string, goalId: string): Promise<SavingsGoal | null> {
    const goal = this.goals.find((row) => row.accountId === accountId && row.id === goalId);
    return goal ? this.reveal(goal) : null;
  }

  async create(accountId: string, input: CreateGoalInput, now = new Date()): Promise<SavingsGoal> {
    const goal = buildSavingsGoal(accountId, input, now);
    const stored = { ...goal, title: await encodeTitle(this.cipher, accountId, goal.title) };
    this.goals.push(stored);
    return copyGoal(goal);
  }

  async update(accountId: string, goalId: string, patch: UpdateGoalInput, now = new Date()): Promise<SavingsGoal> {
    const index = this.goals.findIndex((row) => row.accountId === accountId && row.id === goalId);
    const current = index >= 0 ? this.goals[index] : undefined;
    if (!current) throw new GoalNotFoundError(goalId);
    const plain = await this.reveal(current);
    const next = applyGoalUpdate(plain, patch, now);
    this.goals[index] = { ...next, title: await encodeTitle(this.cipher, accountId, next.title) };
    return copyGoal(next);
  }

  async archive(accountId: string, goalId: string, now = new Date()): Promise<SavingsGoal> {
    return this.update(accountId, goalId, { archived: true }, now);
  }

  async delete(accountId: string, goalId: string): Promise<boolean> {
    const before = this.goals.length;
    this.goals = this.goals.filter((goal) => !(goal.accountId === accountId && goal.id === goalId));
    return this.goals.length !== before;
  }

  async deleteAll(accountId: string): Promise<void> {
    this.goals = this.goals.filter((goal) => goal.accountId !== accountId);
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

export const SAVINGS_GOALS_SCHEMA_SQL = `
create table if not exists savings_goals (
    id                          uuid primary key,
    account_id                  uuid        not null,
    title                       text        not null,
    category                    text        not null check (category in ('emergency', 'travel', 'purchase', 'debt_freedom', 'investing', 'custom')),
    target_minor                bigint      not null check (target_minor > 0),
    saved_minor                 bigint      not null default 0 check (saved_minor >= 0),
    monthly_contribution_minor  bigint      not null default 0 check (monthly_contribution_minor >= 0),
    target_date                 date,
    priority                    int         not null default 0 check (priority >= 0 and priority <= 99),
    archived                    boolean     not null default false,
    created_at                  timestamptz not null default now(),
    updated_at                  timestamptz not null default now()
);
create index if not exists savings_goals_account_idx on savings_goals (account_id, archived, priority, created_at);
${ownerPolicy('savings_goals')}
`;

const GOAL_COLUMNS = `id, account_id, title, category, target_minor, saved_minor, monthly_contribution_minor,
  to_char(target_date, 'YYYY-MM-DD') as target_date, priority, archived, created_at, updated_at`;

function dateOnly(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(String(value));
  return match?.[1] ?? null;
}

function rowToGoal(row: Record<string, unknown>): SavingsGoal {
  const category = String(row.category);
  if (!isGoalCategory(category)) throw new Error('stored goal category is invalid');
  return {
    id: String(row.id),
    accountId: String(row.account_id),
    title: String(row.title ?? ''),
    category,
    targetMinor: Number(row.target_minor),
    savedMinor: Number(row.saved_minor),
    monthlyContributionMinor: Number(row.monthly_contribution_minor),
    targetDate: dateOnly(row.target_date),
    priority: Number(row.priority),
    archived: Boolean(row.archived),
    createdAt: new Date(String(row.created_at)).toISOString(),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
  };
}

export class PostgresSavingsGoalStore implements SavingsGoalStore {
  constructor(
    private readonly connectionString: string,
    private readonly cipher?: FieldCipher,
  ) {}

  private async client() {
    return sharedPool(this.connectionString).connect();
  }

  private async ensureSchema(c: import('pg').PoolClient) {
    await ensureSchemaOnce(c, this.connectionString, 'savings-goals', 1, async () => {
      await c.query(SAVINGS_GOALS_SCHEMA_SQL);
    });
  }

  private async reveal(goal: SavingsGoal): Promise<SavingsGoal> {
    return { ...goal, title: await decodeTitle(this.cipher, goal.accountId, goal.title) };
  }

  private async selectOne(accountId: string, goalId: string): Promise<SavingsGoal | null> {
    const c = await this.client();
    let row: Record<string, unknown> | undefined;
    try {
      await this.ensureSchema(c);
      row = await withUser(c, accountId, async () => {
        const res = await c.query(
          `select ${GOAL_COLUMNS} from savings_goals where account_id = $1 and id = $2`,
          [accountId, goalId],
        );
        return res.rows[0] as Record<string, unknown> | undefined;
      });
    } finally {
      c.release();
    }
    if (!row) return null;
    return this.reveal(rowToGoal(row));
  }

  async list(accountId: string, opts?: { includeArchived?: boolean }): Promise<SavingsGoal[]> {
    const includeArchived = opts?.includeArchived ?? false;
    const c = await this.client();
    let rows: Record<string, unknown>[];
    try {
      await this.ensureSchema(c);
      rows = await withUser(c, accountId, async () => {
        const res = await c.query(
          `select ${GOAL_COLUMNS} from savings_goals
           where account_id = $1 and ($2::boolean or archived = false)
           order by archived asc, priority asc, created_at asc`,
          [accountId, includeArchived],
        );
        return res.rows as Record<string, unknown>[];
      });
    } finally {
      c.release();
    }
    return Promise.all(rows.map((row) => this.reveal(rowToGoal(row))));
  }

  async get(accountId: string, goalId: string): Promise<SavingsGoal | null> {
    return this.selectOne(accountId, goalId);
  }

  async create(accountId: string, input: CreateGoalInput, now = new Date()): Promise<SavingsGoal> {
    const goal = buildSavingsGoal(accountId, input, now);
    const title = await encodeTitle(this.cipher, accountId, goal.title);
    const c = await this.client();
    try {
      await this.ensureSchema(c);
      await withUser(c, accountId, async () => {
        await c.query(
          `insert into savings_goals (
             id, account_id, title, category, target_minor, saved_minor, monthly_contribution_minor,
             target_date, priority, archived, created_at, updated_at
           ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
          [
            goal.id,
            accountId,
            title,
            goal.category,
            goal.targetMinor,
            goal.savedMinor,
            goal.monthlyContributionMinor,
            goal.targetDate,
            goal.priority,
            goal.archived,
            goal.createdAt,
            goal.updatedAt,
          ],
        );
      });
    } finally {
      c.release();
    }
    return copyGoal(goal);
  }

  async update(accountId: string, goalId: string, patch: UpdateGoalInput, now = new Date()): Promise<SavingsGoal> {
    const current = await this.selectOne(accountId, goalId);
    if (!current) throw new GoalNotFoundError(goalId);
    const next = applyGoalUpdate(current, patch, now);
    const title = await encodeTitle(this.cipher, accountId, next.title);
    const c = await this.client();
    try {
      await this.ensureSchema(c);
      const updated = await withUser(c, accountId, async () => {
        const res = await c.query(
          `update savings_goals set
             title = $3,
             category = $4,
             target_minor = $5,
             saved_minor = $6,
             monthly_contribution_minor = $7,
             target_date = $8,
             priority = $9,
             archived = $10,
             updated_at = $11
           where account_id = $1 and id = $2`,
          [
            accountId,
            goalId,
            title,
            next.category,
            next.targetMinor,
            next.savedMinor,
            next.monthlyContributionMinor,
            next.targetDate,
            next.priority,
            next.archived,
            next.updatedAt,
          ],
        );
        return res.rowCount ?? 0;
      });
      if (updated === 0) throw new GoalNotFoundError(goalId);
    } finally {
      c.release();
    }
    return copyGoal(next);
  }

  async archive(accountId: string, goalId: string, now = new Date()): Promise<SavingsGoal> {
    return this.update(accountId, goalId, { archived: true }, now);
  }

  async delete(accountId: string, goalId: string): Promise<boolean> {
    const c = await this.client();
    try {
      await this.ensureSchema(c);
      return await withUser(c, accountId, async () => {
        const res = await c.query(
          `delete from savings_goals where account_id = $1 and id = $2`,
          [accountId, goalId],
        );
        return (res.rowCount ?? 0) > 0;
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
        await c.query(`delete from savings_goals where account_id = $1`, [accountId]);
      });
    } finally {
      c.release();
    }
  }
}

export function createSavingsGoalStore(env: NodeJS.ProcessEnv = process.env, cipher?: FieldCipher): SavingsGoalStore {
  const url = databaseUrlFromEnv(env);
  if (url) return new PostgresSavingsGoalStore(url, cipher);
  return new InMemorySavingsGoalStore(cipher);
}
