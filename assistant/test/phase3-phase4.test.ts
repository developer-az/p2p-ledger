import { describe, expect, it } from 'vitest';
import { createApp } from '../src/server/app.js';
import { runAssistant, systemPrompt } from '../src/server/agent.js';
import { InMemoryAuthStore } from '../src/server/auth.js';
import { InMemoryFinancialContextStore } from '../src/server/financial-context.js';
import { InMemorySavingsGoalStore } from '../src/server/goals.js';
import { MemoryMailer } from '../src/server/mailer.js';
import { redactToolPayload } from '../src/server/pii-redact.js';
import { LedgerError, type LedgerAuditor, type LedgerReader, type LedgerWriter } from '../src/server/ledger.js';
import { CompositeLedger, PracticeLedger, PRACTICE_ANTHONY, PRACTICE_SAM } from '../src/server/practice-ledger.js';
import { ScriptedProvider } from '../src/server/providers/scripted.js';
import { InMemorySpendLogStore } from '../src/server/spend-log.js';
import { TOOL_SPECS } from '../src/server/tools.js';
import { FixtureLedger, ME, NOW } from '../evals/fixture.js';
import { fixtureSpendLogStore } from '../evals/spend-fixture.js';

const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

function makeApp(mailer = new MemoryMailer()) {
  const practice = new PracticeLedger();
  const reject = () => Promise.reject(new LedgerError(503, 'live ledger is down'));
  const live = new Proxy({}, { get: () => reject }) as LedgerReader & LedgerWriter & LedgerAuditor;
  const api = createApp({
    ledger: new CompositeLedger(live, practice, async () => false),
    practice,
    spendLogs: new InMemorySpendLogStore(),
    auth: new InMemoryAuthStore(),
    mailer,
    now: () => new Date('2026-12-10T15:00:00Z'),
  });
  return { api, mailer };
}

function cookieFrom(res: Response): string {
  const pair = (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  if (!pair.includes('=')) throw new Error('missing session cookie');
  return pair;
}

const json = (ip: string, extra: Record<string, string> = {}) => ({
  'content-type': 'application/json',
  'x-forwarded-for': ip,
  ...extra,
});

async function register(api: ReturnType<typeof makeApp>['api'], email: string, headers: Record<string, string>) {
  const res = await api.request('/api/auth/register', {
    method: 'POST',
    headers,
    body: JSON.stringify({ email, password: 'correct-horse', displayName: 'Sam Lee' }),
  });
  expect(res.status).toBe(201);
  const body = await res.json() as { user: { email: string; displayName: string; avatarConfig: unknown }; account: { id: string } };
  return { cookie: cookieFrom(res), body };
}

describe('financial context, goals, habits, and intelligence', () => {
  it('reads and patches context, then round-trips a goal', async () => {
    const { api } = makeApp();
    const created = await api.request(`/api/accounts/${PRACTICE_ANTHONY}/context`);
    expect(created.status).toBe(200);
    const context = await created.json() as {
      payCadence: string; nextPayday: string | null; monthlyFixedBillsMinor: number;
      categoryCaps: Record<string, number>; updatedAt: string; habitStrictness: string;
    };
    expect(context).toMatchObject({
      accountId: PRACTICE_ANTHONY,
      payCadence: 'monthly',
      nextPayday: null,
      monthlyFixedBillsMinor: 0,
      categoryCaps: {},
    });
    expect(context.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);

    const patched = await api.request(`/api/accounts/${PRACTICE_ANTHONY}/context`, {
      method: 'PATCH',
      headers: json('203.0.113.10'),
      body: JSON.stringify({
        payCadence: 'biweekly',
        nextPayday: '2026-12-24',
        monthlyFixedBillsMinor: 120000,
        habitStrictness: 'strict',
        financeComfort: 'plain',
        primaryFocus: 'save_goal',
        categoryCaps: { dining: 5000 },
      }),
    });
    expect(patched.status).toBe(200);
    expect(await patched.json()).toMatchObject({
      payCadence: 'biweekly',
      nextPayday: '2026-12-24',
      monthlyFixedBillsMinor: 120000,
      habitStrictness: 'strict',
      categoryCaps: { dining: 5000 },
    });

    const negative = await api.request(`/api/accounts/${PRACTICE_ANTHONY}/context`, {
      method: 'PATCH',
      headers: json('203.0.113.11'),
      body: JSON.stringify({ monthlyFixedBillsMinor: -1 }),
    });
    expect(negative.status).toBe(400);
    const badEnum = await api.request(`/api/accounts/${PRACTICE_ANTHONY}/context`, {
      method: 'PATCH',
      headers: json('203.0.113.12'),
      body: JSON.stringify({ payCadence: 'yearly' }),
    });
    expect(badEnum.status).toBe(400);

    const empty = await api.request(`/api/accounts/${PRACTICE_ANTHONY}/goals`);
    expect(await empty.json()).toEqual({ goals: [] });
    const goalRes = await api.request(`/api/accounts/${PRACTICE_ANTHONY}/goals`, {
      method: 'POST',
      headers: json('203.0.113.13'),
      body: JSON.stringify({
        title: 'Japan trip',
        category: 'travel',
        targetMinor: 200000,
        savedMinor: 20000,
        monthlyContributionMinor: 3000,
        priority: 1,
      }),
    });
    expect(goalRes.status).toBe(201);
    const goal = await goalRes.json() as { id: string; title: string; targetMinor: number; archived: boolean };
    expect(goal).toMatchObject({ title: 'Japan trip', targetMinor: 200000, savedMinor: 20000, archived: false });

    const updated = await api.request(`/api/accounts/${PRACTICE_ANTHONY}/goals/${goal.id}`, {
      method: 'PATCH',
      headers: json('203.0.113.14'),
      body: JSON.stringify({ savedMinor: 25000 }),
    });
    expect(updated.status).toBe(200);
    expect(await updated.json()).toMatchObject({ id: goal.id, savedMinor: 25000, title: 'Japan trip' });

    const removed = await api.request(`/api/accounts/${PRACTICE_ANTHONY}/goals/${goal.id}`, {
      method: 'DELETE',
      headers: json('203.0.113.15'),
    });
    expect(removed.status).toBe(200);
    expect(await removed.json()).toEqual({ ok: true });
    expect(await (await api.request(`/api/accounts/${PRACTICE_ANTHONY}/goals`)).json()).toEqual({ goals: [] });
    const sam = await api.request(`/api/accounts/${PRACTICE_SAM}/goals`);
    expect(await sam.json()).toEqual({ goals: [] });
  });

  it('returns a null-safe intelligence report and a habit impact without blocking', async () => {
    const { api } = makeApp();
    const { cookie, body } = await register(api, 'intel@example.com', json('203.0.113.40', { origin: 'http://localhost', 'user-agent': CHROME }));
    const reportRes = await api.request(`/api/accounts/${body.account.id}/intelligence`, { headers: { cookie } });
    expect(reportRes.status).toBe(200);
    const report = await reportRes.json() as {
      generatedAt: string;
      safeToSpendTodayMinor: number | null;
      breakdown: { spendableCashMinor: number | null; paydayStatus: string };
      pointers: string[];
      goalPaces: unknown[];
      promotedCard: string;
    };
    expect(report.generatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(report.safeToSpendTodayMinor).toBeNull();
    expect(report.breakdown.spendableCashMinor).toBeNull();
    expect(report.breakdown.paydayStatus).toBe('missing');
    expect(Array.isArray(report.pointers)).toBe(true);
    expect(Array.isArray(report.goalPaces)).toBe(true);
    expect(typeof report.promotedCard).toBe('string');

    await api.request(`/api/accounts/${PRACTICE_ANTHONY}/context`, {
      method: 'PATCH',
      headers: json('203.0.113.41'),
      body: JSON.stringify({ habitStrictness: 'strict', categoryCaps: { dining: 1000 } }),
    });
    await api.request(`/api/accounts/${PRACTICE_ANTHONY}/goals`, {
      method: 'POST',
      headers: json('203.0.113.42'),
      body: JSON.stringify({ title: 'Emergency fund', category: 'emergency', targetMinor: 100000, monthlyContributionMinor: 3000 }),
    });
    const check = await api.request(`/api/accounts/${PRACTICE_ANTHONY}/habits/check`, {
      method: 'POST',
      headers: json('203.0.113.43'),
      body: JSON.stringify({ amountMinor: 2000, category: 'dining' }),
    });
    expect(check.status).toBe(200);
    const impact = await check.json() as { habitImpact: { status: string; goalDelayDays: number | null; needsConfirmation: boolean; category: string } };
    expect(impact.habitImpact).toMatchObject({
      status: 'cap_exceeded',
      category: 'dining',
      goalDelayDays: 10,
      needsConfirmation: true,
      goalTitle: 'Emergency fund',
    });

    const spend = await api.request(`/api/accounts/${body.account.id}/spends`, {
      method: 'POST',
      headers: json('203.0.113.44', { cookie, origin: 'http://localhost' }),
      body: JSON.stringify({ amountMinor: 500, category: 'groceries' }),
    });
    expect(spend.status).toBe(201);
    expect(await spend.json()).not.toHaveProperty('habitImpact');
  });
});

describe('profile, step-up, and session avatar', () => {
  it('stores a strict avatar and requires step-up for profile, large transfers, and sign-out-all', async () => {
    const { api } = makeApp();
    const { cookie, body } = await register(api, 'ada@example.com', json('203.0.113.50', { origin: 'http://localhost', 'user-agent': CHROME }));
    expect(body.user.avatarConfig).toBeNull();
    const session = await api.request('/api/auth/session', { headers: { cookie } });
    expect(await session.json()).toMatchObject({ user: { email: 'ada@example.com', displayName: 'Sam Lee', avatarConfig: null } });

    const early = await api.request('/api/auth/profile', {
      method: 'PATCH',
      headers: json('203.0.113.51', { cookie, origin: 'http://localhost' }),
      body: JSON.stringify({ displayName: 'Ada Lovelace' }),
    });
    expect(early.status).toBe(403);
    expect(await early.json()).toEqual({ error: 'step_up_required' });

    const big = await api.request('/api/transfers', {
      method: 'POST',
      headers: json('203.0.113.57', { cookie, origin: 'http://localhost' }),
      body: JSON.stringify({
        sourceAccountId: body.account.id,
        destinationAccountId: PRACTICE_SAM,
        amountMinor: 25000,
        currency: 'USD',
      }),
    });
    expect(big.status).toBe(403);
    expect(await big.json()).toEqual({ error: 'step_up_required' });

    const small = await api.request('/api/transfers', {
      method: 'POST',
      headers: json('203.0.113.58', { cookie, origin: 'http://localhost' }),
      body: JSON.stringify({
        sourceAccountId: body.account.id,
        destinationAccountId: PRACTICE_SAM,
        amountMinor: 100,
        currency: 'USD',
      }),
    });
    expect(small.status).not.toBe(403);

    const stepped = await api.request('/api/auth/step-up', {
      method: 'POST',
      headers: json('203.0.113.52', { cookie, origin: 'http://localhost' }),
      body: JSON.stringify({ password: 'correct-horse' }),
    });
    expect(stepped.status).toBe(200);

    const badAvatar = await api.request('/api/auth/profile', {
      method: 'PATCH',
      headers: json('203.0.113.53', { cookie, origin: 'http://localhost' }),
      body: JSON.stringify({ avatarConfig: { mode: 'preset', presetId: 'https://evil.example/a.svg', paletteId: 'cobalt', frameStyle: 'ring', statusBadge: null, svg: '<svg>' } }),
    });
    expect(badAvatar.status).toBe(400);

    const handle = await api.request('/api/auth/profile', {
      method: 'PATCH',
      headers: json('203.0.113.54', { cookie, origin: 'http://localhost' }),
      body: JSON.stringify({ displayName: 'sam_lee99' }),
    });
    expect(handle.status).toBe(400);

    const saved = await api.request('/api/auth/profile', {
      method: 'PATCH',
      headers: json('203.0.113.55', { cookie, origin: 'http://localhost' }),
      body: JSON.stringify({
        displayName: 'Ada Lovelace',
        avatarConfig: { mode: 'monogram', presetId: 'ada', paletteId: 'cobalt', frameStyle: 'ring', statusBadge: null },
      }),
    });
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual({
      displayName: 'Ada Lovelace',
      avatarConfig: { mode: 'monogram', presetId: 'ada', paletteId: 'cobalt', frameStyle: 'ring', statusBadge: null },
    });
    const after = await api.request('/api/auth/session', { headers: { cookie } });
    expect(await after.json()).toMatchObject({
      user: { displayName: 'Ada Lovelace', avatarConfig: { mode: 'monogram', presetId: 'ada', statusBadge: null } },
    });

    const other = await register(api, 'other@example.com', json('203.0.113.56', { origin: 'http://localhost', 'user-agent': CHROME }));
    const foreign = await api.request(`/api/accounts/${other.body.account.id}/context`, { headers: { cookie } });
    expect(foreign.status).toBe(403);

    const allowed = await api.request('/api/transfers', {
      method: 'POST',
      headers: json('203.0.113.60', { cookie, origin: 'http://localhost' }),
      body: JSON.stringify({
        sourceAccountId: body.account.id,
        destinationAccountId: PRACTICE_SAM,
        amountMinor: 25000,
        currency: 'USD',
      }),
    });
    expect(allowed.status).not.toBe(403);

    const all = await api.request('/api/auth/logout-all', {
      method: 'POST',
      headers: json('203.0.113.61', { cookie, origin: 'http://localhost' }),
    });
    expect(all.status).toBe(200);
    expect(await all.json()).toEqual({ ok: true });
    const gone = await api.request('/api/auth/session', { headers: { cookie } });
    expect(await gone.json()).toMatchObject({ user: null });
  });
});

describe('phase 4 request guards', () => {
  it('rejects a cookie write with a missing or foreign origin', async () => {
    const { api } = makeApp();
    const { cookie } = await register(api, 'csrf@example.com', json('203.0.113.70', { origin: 'http://localhost' }));
    const missing = await api.request('/api/auth/logout', { method: 'POST', headers: { cookie } });
    expect(missing.status).toBe(403);
    expect(await missing.json()).toEqual({ error: 'cross_origin' });
    const foreign = await api.request('/api/auth/logout', {
      method: 'POST',
      headers: { cookie, origin: 'https://evil.example' },
    });
    expect(foreign.status).toBe(403);
    const headerless = await api.request('/api/auth/logout', { method: 'POST' });
    expect(headerless.status).toBe(200);
  });

  it('trusts the platform ip and records a new device without blocking login', async () => {
    const { api, mailer } = makeApp();
    const { cookie } = await register(api, 'device@example.com', json('198.51.100.10', {
      origin: 'http://localhost',
      'user-agent': CHROME,
    }));
    const login = await api.request('/api/auth/login', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie,
        origin: 'http://localhost',
        'user-agent': SAFARI,
        'x-forwarded-for': '1.2.3.4',
        'x-vercel-forwarded-for': '203.0.113.20',
      },
      body: JSON.stringify({ email: 'device@example.com', password: 'correct-horse' }),
    });
    expect(login.status).toBe(200);
    const next = cookieFrom(login);
    const audit = await api.request('/api/auth/audit', { headers: { cookie: next } });
    const events = (await audit.json() as { events: { type: string; ipPrefix: string | null }[] }).events;
    const signedIn = events.find((event) => event.type === 'login');
    expect(signedIn?.ipPrefix).toBe('203.0.113.0/24');
    expect(events.some((event) => event.type === 'new_device_login')).toBe(true);
    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0]?.subject).toBe('New sign-in to your P2P Ledger account');
    expect(mailer.sent[0]?.text).not.toContain('correct-horse');
  });
});

describe('assistant tools and redaction', () => {
  it('describes context and goals as already computed, and scrubs tool text', async () => {
    const contextTool = TOOL_SPECS.find((spec) => spec.name === 'get_financial_context');
    const goalsTool = TOOL_SPECS.find((spec) => spec.name === 'get_savings_goals');
    expect(contextTool?.description).toMatch(/already computed/i);
    expect(contextTool?.description).toMatch(/not spendable cash/i);
    expect(goalsTool?.description).toMatch(/already computed/i);
    expect(goalsTool?.description).toMatch(/not spendable cash/i);
    expect(contextTool?.parameters).not.toHaveProperty('$schema');

    const prompt = systemPrompt(ME, NOW, [], { habitStrictness: 'strict', financeComfort: 'detailed' });
    expect(prompt).toContain('Habit mode is strict');
    expect(prompt).toContain('Finance comfort is detailed');
    expect(prompt).toMatch(/Never invent an APR/i);
    expect(prompt).toMatch(/not spendable cash|not cash the person can spend/i);

    expect(redactToolPayload({ note: 'card 4111111111111111 for a@b.co' })).toEqual({
      note: 'card [card] for [email]',
    });

    const goals = new InMemorySavingsGoalStore();
    await goals.create(ME, { title: 'Fund for a@b.co', category: 'travel', targetMinor: 10000, monthlyContributionMinor: 1000 });
    const provider = new ScriptedProvider([
      { calls: [{ tool: 'get_savings_goals', args: {} }] },
      { answer: 'Noted.' },
    ]);
    const reply = await runAssistant({
      provider,
      ledger: new FixtureLedger(),
      spendLogs: fixtureSpendLogStore(),
      accountId: ME,
      now: () => NOW,
      messages: [{ role: 'user', text: 'What are my goals?' }],
      goals,
      financialContext: new InMemoryFinancialContextStore(),
      coaching: { habitStrictness: 'gentle', financeComfort: 'plain' },
    });
    expect(reply.toolCalls[0]?.result).toMatchObject({
      goals: [expect.objectContaining({ title: 'Fund for [email]' })],
      amountsAlreadyComputed: true,
      p2pBalanceIsSpendableCash: false,
    });
    expect(provider.lastRequest?.system).toContain('Habit mode is gentle');
  });
});
