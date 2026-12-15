import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/server/app.js';
import { InMemoryAuthStore } from '../src/server/auth.js';
import { CompositeLedger, PracticeLedger } from '../src/server/practice-ledger.js';
import { InMemorySpendLogStore } from '../src/server/spend-log.js';
import { LedgerError, type LedgerAuditor, type LedgerReader, type LedgerWriter } from '../src/server/ledger.js';

function app(liveUp = false, enforceWalletAuth = false) {
  const practice = new PracticeLedger();
  const reject = () => Promise.reject(new LedgerError(503, 'live ledger is down'));
  const live: LedgerReader & LedgerWriter & LedgerAuditor = {
    getAccount: reject,
    accountsByOwner: reject,
    getTransfer: reject,
    transfersForAccount: reject,
    entries: reject,
    openAccount: reject,
    deposit: reject,
    transfer: reject,
    trail: reject,
    integrity: reject,
    tamperChecks: reject,
    postTransfer: reject,
    postDeposit: reject,
  };
  return createApp({
    ledger: new CompositeLedger(live, practice, async () => false),
    practice,
    spendLogs: new InMemorySpendLogStore(),
    auth: new InMemoryAuthStore(),
    enforceWalletAuth,
    isLiveLedgerUp: async () => liveUp,
  });
}

const json = { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.10' };

function cookieFrom(res: Response): string {
  const raw = res.headers.get('set-cookie') ?? '';
  const pair = raw.split(';')[0] ?? '';
  if (!pair.startsWith('__Host-settle_session=')) throw new Error(`missing session cookie: ${raw}`);
  return pair;
}

describe('account sign-in', () => {
  it('creates an account, keeps the session, and rejects a bad password', async () => {
    const api = app();
    const created = await api.request('/api/auth/register', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ email: 'Sam@Example.com', password: 'correct-horse', displayName: 'Sam Lee' }),
    });
    expect(created.status).toBe(201);
    const body = await created.json() as { user: { email: string; displayName: string }; account: { id: string; owner: string } };
    expect(body.user).toEqual({ email: 'sam@example.com', displayName: 'Sam Lee', avatarConfig: null });
    expect(body.account.owner.startsWith('sam-lee-')).toBe(true);
    expect('funded' in body).toBe(false);
    const cookie = cookieFrom(created);

    // A new account starts empty: no welcome funding, no corridor, no history.
    const own = await api.request(`/api/accounts/${body.account.id}`, { headers: { cookie } });
    expect(own.status).toBe(200);
    const view = await own.json() as { balance: string; summary: { deposited: string; received: string }; transfers: unknown[] };
    expect(view.balance).toBe('$0.00');
    expect(view.summary.deposited).toBe('$0.00');
    expect(view.summary.received).toBe('$0.00');
    expect(view.transfers).toHaveLength(0);

    const session = await api.request('/api/auth/session', { headers: { cookie } });
    expect(session.status).toBe(200);
    const restored = await session.json() as { user: { email: string }; account: { id: string } };
    expect(restored.user.email).toBe('sam@example.com');
    expect(restored.account.id).toBe(body.account.id);

    const wrong = await api.request('/api/auth/login', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ email: 'sam@example.com', password: 'nope-nope' }),
    });
    expect(wrong.status).toBe(401);

    const again = await api.request('/api/auth/register', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ email: 'sam@example.com', password: 'correct-horse', displayName: 'Sam Lee' }),
    });
    expect(again.status).toBe(409);

    const loggedOut = await api.request('/api/auth/logout', { method: 'POST', headers: { cookie, origin: 'http://localhost' } });
    expect(loggedOut.status).toBe(200);
    const after = await api.request('/api/auth/session', { headers: { cookie } });
    expect(await after.json()).toEqual({ user: null });

    const back = await api.request('/api/auth/login', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ email: 'sam@example.com', password: 'correct-horse' }),
    });
    expect(back.status).toBe(200);
    const signedIn = await back.json() as { account: { id: string } };
    expect(signedIn.account.id).toBe(body.account.id);
  });

  it('requires the owning session to access a registered wallet', async () => {
    const api = app();
    const register = async (email: string, displayName: string) => api.request('/api/auth/register', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ email, password: 'correct-horse', displayName }),
    });
    const first = await register('one@example.com', 'One Person');
    const firstBody = await first.json() as { account: { id: string } };
    const firstCookie = cookieFrom(first);

    const anonymous = await api.request(`/api/accounts/${firstBody.account.id}`);
    expect(anonymous.status).toBe(401);

    const queryRead = await api.request(`/api/accounts?id=${firstBody.account.id}`);
    expect(queryRead.status).toBe(401);

    const unauthenticatedRequests = await api.request(`/api/requests?accountId=${firstBody.account.id}`);
    expect(unauthenticatedRequests.status).toBe(401);

    const unauthenticatedBankAction = await api.request('/api/bank/inbound', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ accountId: firstBody.account.id }),
    });
    expect(unauthenticatedBankAction.status).toBe(401);

    const unauthenticatedTransfer = await api.request('/api/transfers', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({
        sourceAccountId: firstBody.account.id,
        destinationAccountId: '01111111-1111-7111-8111-111111111101',
        amountMinor: 100,
        currency: 'USD',
      }),
    });
    expect(unauthenticatedTransfer.status).toBe(401);

    const own = await api.request(`/api/accounts/${firstBody.account.id}`, { headers: { cookie: firstCookie } });
    expect(own.status).toBe(200);
    const ownQuery = await api.request(`/api/accounts?id=${firstBody.account.id}`, { headers: { cookie: firstCookie } });
    expect(ownQuery.status).toBe(200);

    const second = await register('two@example.com', 'Two Person');
    const secondBody = await second.json() as { account: { id: string } };
    const foreign = await api.request(`/api/accounts/${secondBody.account.id}`, { headers: { cookie: firstCookie } });
    expect(foreign.status).toBe(403);
    const foreignQuery = await api.request(`/api/accounts?id=${secondBody.account.id}`, { headers: { cookie: firstCookie } });
    expect(foreignQuery.status).toBe(403);

    const sample = await api.request('/api/accounts/01111111-1111-7111-8111-111111111101');
    expect(sample.status).toBe(200);
  });

  it('does not open an unowned wallet against the live ledger', async () => {
    const api = app(true);
    const response = await api.request('/api/accounts', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ ownerId: 'unowned', currency: 'USD' }),
    });
    expect(response.status).toBe(403);
  });

  it('refuses a short password and a missing email the same way', async () => {
    const api = app();
    const short = await api.request('/api/auth/register', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ email: 'a@b.co', password: 'short', displayName: 'Ada' }),
    });
    expect(short.status).toBe(400);
    expect((await short.json() as { error: string }).error).toMatch(/8 characters/);

    const unknown = await api.request('/api/auth/login', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ email: 'nobody@example.com', password: 'correct-horse' }),
    });
    expect(unknown.status).toBe(401);
    expect((await unknown.json() as { error: string }).error).toBe('Email or password is incorrect.');
  });

  it('accepts a display name with digits and still refuses a handle', async () => {
    const api = app();
    // Regression (live check 2026-11-01): "Verify Check 25" was rejected at
    // signup because the name rule allowed letters only, so a verification
    // account had to be created under a letters-only name instead.
    const created = await api.request('/api/auth/register', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ email: 'verify25@example.com', password: 'correct-horse', displayName: 'Verify Check 25' }),
    });
    expect(created.status).toBe(201);
    const body = await created.json() as { user: { email: string; displayName: string }; account: { id: string; owner: string } };
    expect(body.user).toEqual({ email: 'verify25@example.com', displayName: 'Verify Check 25', avatarConfig: null });
    expect(body.account.owner.startsWith('verify-check-25-')).toBe(true);

    const handle = await api.request('/api/auth/register', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ email: 'handle@example.com', password: 'correct-horse', displayName: 'sam_lee99' }),
    });
    expect(handle.status).toBe(400);
    expect((await handle.json() as { error: string }).error).toBe('Use your name, not a handle.');
  });
});

it('rejects cross-site signup before creating an account', async () => {
  const response = await app().request('/api/auth/register', { method: 'POST',
    headers: { ...json, origin: 'https://untrusted.example', 'sec-fetch-site': 'cross-site' },
    body: JSON.stringify({ email: 'cross@example.com', password: 'correct-horse', displayName: 'Sam' }) });
  expect(response.status).toBe(403);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
});

it('rebases cash without deducting previously recorded expenses again', async () => {
  const api = app();
  const created = await api.request('/api/auth/register', { method: 'POST', headers: json,
    body: JSON.stringify({ email: 'baseline@example.com', password: 'correct-horse', displayName: 'Sam' }) });
  const { account } = await created.json() as { account: { id: string } };
  const headers = { ...json, cookie: cookieFrom(created), origin: 'http://localhost' };
  const spend = await api.request(`/api/accounts/${account.id}/spends`, { method: 'POST', headers,
    body: JSON.stringify({ amountMinor: 2500, category: 'groceries', occurredAt: '2020-01-01T00:00:00Z' }) });
  expect(spend.status).toBe(201);
  const updated = await api.request(`/api/accounts/${account.id}/finance`, { method: 'PATCH', headers,
    body: JSON.stringify({ walletCashMinor: 10000, rebaseCash: true }) });
  expect(updated.status).toBe(200);
  expect((await updated.json() as { finance: { projectedCash: string } }).finance.projectedCash).toBe('$100.00');
});

it('publishes unavailable signup and sign-in when production identity storage is missing', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  try {
    const response = await app().request('/api/bootstrap');
    const { identity } = await response.json() as { identity: { signupAvailable: boolean; signinAvailable: boolean; unavailableReason: string } };
    expect(identity.signupAvailable).toBe(false);
    expect(identity.signinAvailable).toBe(false);
    expect(identity.unavailableReason).toContain('not connected');
  } finally { vi.unstubAllEnvs(); }
});
