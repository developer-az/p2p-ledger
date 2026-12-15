import { useMemo, useState } from 'react';
import './styles/views.css';
import './styles/overview.css';
import type { AccountRef, AvatarConfig, SpendCategory } from '../api.js';
import { cashSeries, dailySeries } from '../chart-data.js';
import { Avatar } from './Avatar.js';
import { categoryLabel, categoryMeta } from './categories.js';
import { buildFeed, type FeedItem } from './feed.js';
import { FeedList } from './FeedList.js';
import { money } from './format.js';
import { IntelligenceNotes } from './IntelligenceNotes.js';
import { moneyPlan } from './money-plan.js';
import type { WalletData } from './data.js';
import { EmptyState, Icon, Skeleton, Sparkline } from './ui.js';
import { WalletDeck } from './overview/WalletDeck.js';
import { WhatIf } from './overview/WhatIf.js';
import { WeekPanel } from './overview/WeekPanel.js';

export interface HomeActions {
  logSpend: (preset?: { category?: SpendCategory; amountMinor?: number }) => void;
  logIncome: () => void;
  ask: (question?: string) => void;
  openItem: (item: FeedItem) => void;
  seeAll: () => void;
  seeInsights: () => void;
  seeWallet: () => void;
  setup: (step?: 0 | 1 | 2) => void;
}

export function Home({
  me,
  name,
  avatarConfig,
  data,
  actions,
  demo = false,
}: {
  me: AccountRef;
  name?: string;
  avatarConfig?: AvatarConfig | null;
  data: WalletData | null;
  actions: HomeActions;
  /** True only for the practice/sample household, so the wallet can carry a play-money stamp. */
  demo?: boolean;
}) {
  const feed = useMemo(() => (data ? buildFeed(data.view) : []), [data]);
  if (!data) return <HomeSkeleton />;

  const currency = data.view.currency;
  const plan = moneyPlan(data.view);
  const patterns = plan.patterns;
  const monthSpent = patterns?.month.spentMinor ?? 0;
  const previousSpent = patterns?.totals.spendPrev30dMinor ?? 0;
  const monthDelta = monthSpent - previousSpent;
  const categories = (patterns?.categories ?? []).slice(0, 5);
  const days = patterns?.days ?? [];
  const spendTrend = dailySeries(days, 'spendMinor');
  // The cash trend is only real when logged spends and income move the wallet;
  // the profile flag says whether they do.
  const walletMoves = data.view.moneyProfile?.spendLogsAffectWallet !== false;
  const cashTrend = walletMoves && plan.cashMinor !== null ? cashSeries(days, plan.cashMinor) : [];
  const dateLine = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  const trimmed = name?.trim();
  const refreshKey = `${data.view.spendEntries?.length ?? 0}:${data.view.moneyProfile?.updatedAt ?? ''}:${data.view.moneyProfile?.walletCashMinor ?? ''}`;

  return (
    <div className="v-view ov">
      <header className="ov-head">
        <div className="ov-hello">
          {trimmed ? <Avatar name={trimmed} config={avatarConfig} size={52} decorative /> : null}
          <div className="ov-hello-text">
            <p className="ov-kicker">Overview · {dateLine}</p>
            <h1 className="ov-title">
              {trimmed ? <>Hi, <em>{trimmed}</em>.</> : 'Your money, your choices'}
            </h1>
          </div>
        </div>
        <p className="ov-tagline">
          {trimmed ? 'Your money, your choices.' : 'A calmer view of what is yours.'}
        </p>
      </header>

      {plan.hasBaseline ? (
        <div className="ov-top">
          <div className="ov-wallet-col">
            <WalletDeck
              plan={plan}
              actions={actions}
              demo={demo}
              currency={currency}
              cashTrend={cashTrend}
            />
            <WhatIf plan={plan} currency={currency} />
          </div>
          <WeekPanel plan={plan} actions={actions} currency={currency} />
        </div>
      ) : (
        <StartingPoint actions={actions} />
      )}

      <AskBar onAsk={actions.ask} />

      <div className="ov-intel">
        <IntelligenceNotes
          accountId={me.id}
          refreshKey={refreshKey}
          currency={currency}
          variant="home"
        />
      </div>

      <div className="ov-grid">
        <section className="ov-card ov-recent" aria-labelledby="recent-title">
          <header className="ov-card-head">
            <div>
              <p className="ov-card-kicker">Latest activity</p>
              <h2 id="recent-title">Recent moments</h2>
            </div>
            <button type="button" className="ov-link" onClick={actions.seeAll}>View all</button>
          </header>
          {feed.length === 0 ? (
            <EmptyState icon="list" title="No transactions yet">
              Log a spend or some income to see it here.
            </EmptyState>
          ) : (
            <FeedList items={feed.slice(0, 8)} onOpen={actions.openItem} grouped={false} />
          )}
        </section>

        <div className="ov-side">
          <section className="ov-card ov-month" aria-labelledby="month-title">
            <header className="ov-card-head">
              <div>
                <p className="ov-card-kicker">Last 30 days</p>
                <h2 id="month-title">This month</h2>
              </div>
            </header>
            <p className="ov-month-value fig-serif num">{money(monthSpent, currency)}</p>
            <Sparkline values={spendTrend} tone="neg" label="Daily spend over the last 30 days" />
            <p className="ov-delta">
              {monthDelta === 0 ? (
                `No change against ${money(previousSpent, currency)} in the previous 30 days`
              ) : (
                <>
                  <span className={monthDelta < 0 ? 'is-pos' : 'is-neg'}>
                    {monthDelta < 0 ? '↓' : '↑'} {money(Math.abs(monthDelta), currency)}
                  </span>{' '}
                  {monthDelta < 0 ? 'less' : 'more'} than the previous 30 days
                </>
              )}
            </p>
          </section>

          <section className="ov-card ov-cats-card" aria-labelledby="categories-title">
            <header className="ov-card-head">
              <div>
                <p className="ov-card-kicker">Where it goes</p>
                <h2 id="categories-title">Top categories</h2>
              </div>
              <button type="button" className="ov-link" onClick={actions.seeInsights}>Open Insights</button>
            </header>
            {categories.length === 0 ? (
              <p className="ov-empty">No category spending in the last 30 days.</p>
            ) : (
              <ul className="ov-cats">
                {categories.map((category) => (
                  <li className="ov-cat" key={category.category}>
                    <span className="ov-cat-label">{categoryLabel(category.category)}</span>
                    <span className="ov-cat-share">{category.sharePct}%</span>
                    <span className="ov-cat-amount num">{money(category.totalMinor, currency)}</span>
                    <span className="ov-cat-track" aria-hidden="true">
                      <span
                        className="ov-cat-bar"
                        style={{
                          width: `${Math.min(100, category.sharePct)}%`,
                          background: categoryMeta(category.category).color,
                        }}
                      />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function StartingPoint({ actions }: { actions: HomeActions }) {
  return (
    <section className="ov-start" aria-labelledby="setup-title">
      <p className="ov-kicker">Your first pass</p>
      <h2 id="setup-title" className="ov-start-title">Set your starting point</h2>
      <p className="ov-start-copy">
        Add cash on hand and a weekly spending pace. Optionally type card debt as an amount—nothing is linked to a bank or card.
      </p>
      <button type="button" className="ov-primary" onClick={() => actions.setup(0)}>Set up your baseline</button>
    </section>
  );
}

/** One worked example, kept as the ask bar's placeholder. It does not cycle. */
const ASK_EXAMPLE = 'Where did most of my money go this month?';

const QUICK_ASKS = [
  'What stands out about my spending this month?',
  'Can I afford $50 this week?',
  'Where did most of my money go?',
] as const;

function AskBar({ onAsk }: { onAsk: (question?: string) => void }) {
  const [q, setQ] = useState('');
  return (
    <div className="ov-ask-wrap">
      <form className="ov-ask" role="search" onSubmit={(e) => { e.preventDefault(); onAsk(q.trim() || ASK_EXAMPLE); }}>
        <label htmlFor="ask-bar" className="sr-only">Ask about your money</label>
        <input id="ask-bar" placeholder={ASK_EXAMPLE} value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
        <button type="submit" className="ov-ask-go" aria-label="Ask">
          <Icon name="arrowUp" size={16} />
        </button>
      </form>
      <div className="ov-ask-chips" aria-label="Quick questions">
        {QUICK_ASKS.map((question) => (
          <button key={question} type="button" className="ov-ask-chip" onClick={() => onAsk(question)}>
            {question}
          </button>
        ))}
      </div>
    </div>
  );
}

function HomeSkeleton() {
  return (
    <div className="v-view ov ov-skel" aria-busy="true" aria-label="Loading your money">
      <div className="ov-head">
        <div className="ov-hello-text">
          <Skeleton height={14} width={180} />
          <Skeleton height={30} width={220} />
        </div>
      </div>
      <div className="ov-skel-top">
        <div className="ov-card"><Skeleton height={340} /></div>
        <div className="ov-card"><Skeleton height={300} /></div>
      </div>
      <Skeleton height={58} />
      <div className="ov-grid">
        <section className="ov-card"><Skeleton height={280} /></section>
        <div className="ov-side">
          <section className="ov-card"><Skeleton height={140} /></section>
          <section className="ov-card"><Skeleton height={180} /></section>
        </div>
      </div>
    </div>
  );
}
