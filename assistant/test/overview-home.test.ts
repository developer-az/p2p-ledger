import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { AccountView } from '../src/web/api.js';
import { Home, type HomeActions } from '../src/web/app/Home.js';

const actions: HomeActions = {
  logSpend: () => {},
  logIncome: () => {},
  ask: () => {},
  openItem: () => {},
  seeAll: () => {},
  seeInsights: () => {},
  seeWallet: () => {},
  setup: () => {},
};

function sampleView(overrides: { creditOwedMinor?: number; walletCashMinor?: number | null; weeklyBudgetMinor?: number | null } = {}): AccountView {
  const days = Array.from({ length: 7 }, (_, index) => ({
    date: `2026-12-${String(8 + index).padStart(2, '0')}`,
    spendMinor: index === 5 ? 4_000 : 1_000,
    incomeMinor: 0,
    count: 1,
  }));
  return {
    id: '01111111-1111-7111-8111-111111111101',
    owner: 'anthony',
    balance: '$2,900.00',
    currency: 'USD',
    openedAt: '2026-11-01T00:00:00.000Z',
    summary: { sent: '$0.00', received: '$0.00', deposited: '$0.00', stopped: '$0.00', declinedCount: 0 },
    transfers: [],
    activityFeed: [
      {
        id: 'spend-1',
        kind: 'logged',
        label: 'Dining',
        detail: 'Dining · Lunch',
        amount: '$12.00',
        occurredAt: '2026-12-14T10:00:00.000Z',
        spendId: 's1',
        category: 'dining',
      },
    ],
    moneyProfile: {
      accountId: '01111111-1111-7111-8111-111111111101',
      currency: 'USD',
      periodLabel: 'December',
      periodStart: '2026-12-01T00:00:00.000Z',
      walletCashMinor: overrides.walletCashMinor === undefined ? 320_000 : overrides.walletCashMinor,
      creditOwedMinor: overrides.creditOwedMinor ?? 25_000,
      weeklyBudgetMinor: overrides.weeklyBudgetMinor === undefined ? 45_000 : overrides.weeklyBudgetMinor,
      spendLogsAffectWallet: true,
      updatedAt: '2026-12-14T00:00:00.000Z',
    },
    patterns: {
      generatedAt: '2026-12-14T00:00:00.000Z',
      days,
      categories: [
        { category: 'dining', totalMinor: 12_000, count: 4, prevTotalMinor: 9_000, changePct: 33, sharePct: 40 },
        { category: 'groceries', totalMinor: 9_000, count: 2, prevTotalMinor: 8_000, changePct: 12, sharePct: 30 },
      ],
      weekdays: [{ weekday: 1, label: 'Monday', totalMinor: 12_000, count: 4, averageMinor: 1_500 }],
      week: { start: '2026-12-08', end: '2026-12-14', spentMinor: 12_000, lastWeekSpentMinor: 14_000, budgetMinor: 45_000, remainingMinor: 33_000 },
      month: { label: 'December', start: '2026-12-01', spentMinor: 30_000, incomeMinor: 0, projectedSpendMinor: 42_000, dayOfMonth: 14, daysInMonth: 31 },
      streak: { currentDays: 3, longestDays: 5, loggedDays30d: 12, lastLoggedAt: '2026-12-14T10:00:00.000Z' },
      totals: {
        spend30dMinor: 30_000,
        spendPrev30dMinor: 28_000,
        income30dMinor: 0,
        topCategory: { category: 'dining', totalMinor: 12_000, count: 4, prevTotalMinor: 9_000, changePct: 33, sharePct: 40 },
      },
    },
  } as unknown as AccountView;
}

function renderHome(options: { demo?: boolean; view?: AccountView } = {}): string {
  return renderToStaticMarkup(
    createElement(Home, {
      me: { id: '01111111-1111-7111-8111-111111111101', owner: 'anthony' },
      name: 'Anthony',
      data: { view: options.view ?? sampleView() },
      actions,
      demo: options.demo ?? false,
    }),
  );
}

function textCount(html: string, value: string): number {
  return html.split(`>${value}<`).length - 1;
}

describe('Overview wallet markup', () => {
  it('renders the pass fan, all four real figures once each and the tour anchor', () => {
    const html = renderHome({ demo: true });
    expect(html).toContain('data-tour="overview-figures"');
    expect(html).toContain('role="tablist"');
    expect((html.match(/role="tab"/g) ?? []).length).toBe(4);
    expect((html.match(/aria-selected="true"/g) ?? []).length).toBe(1);
    expect(html).toContain('Left this week');
    expect(html).toContain('On cards');
    expect(html).toContain('Net position');
    // Every figure is real DOM text exactly once (Figure3D extrusion layers are aria-hidden).
    expect(textCount(html, '$330.00')).toBe(1);
    expect(textCount(html, '$3,200.00')).toBe(1);
    expect(textCount(html, '$250.00')).toBe(1);
    expect(textCount(html, '$2,950.00')).toBe(1);
    expect(html).toContain('of $450.00');
  });

  it('carries the play-money stamp only for the sample household', () => {
    const sample = renderHome({ demo: true });
    expect(sample).toContain('Practice wallet');
    expect(sample).toContain('Sample household · play money');

    const real = renderHome({ demo: false });
    expect(real).not.toContain('Practice wallet');
    expect(real).not.toContain('Sample household · play money');
  });

  it('hides the cards pass when nothing is owed on cards', () => {
    const html = renderHome({ view: sampleView({ creditOwedMinor: 0 }) });
    expect((html.match(/role="tab"/g) ?? []).length).toBe(3);
    expect(html).not.toContain('On cards');
    expect(html).not.toContain('Card balance you track');
  });

  it('includes the what-if preview, week gauge, ask bar and activity list with its actions', () => {
    const html = renderHome({ demo: true });
    expect(html).toContain('What if I spend…');
    expect(html).toContain('A preview only — nothing is logged or saved.');
    expect(html).toContain('What if I spend this much?');
    expect(html).toContain('Reset');
    expect(html).toContain('This week');
    expect(html).toContain('27%'); // 12000 / 45000 = 26.7%, rounded
    expect(html).toContain('Last 7 days');
    expect(html).toContain('Recent moments');
    expect(html).toContain('View all');
    expect(html).toContain('Open Insights');
    expect(html).toContain('Where did most of my money go this month?');
    expect(html).toContain('Lunch');
  });

  it('shows the starting point card when there is no baseline yet', () => {
    const html = renderHome({ view: sampleView({ walletCashMinor: null }) });
    expect(html).toContain('Set your starting point');
    expect(html).toContain('Set up your baseline');
    expect(html).not.toContain('data-tour="overview-figures"');
    expect(html).not.toContain('What if I spend');
  });
});
