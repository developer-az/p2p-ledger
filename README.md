# p2p-ledger

[![Latest release: none](https://img.shields.io/badge/latest%20release-none-6b7280)](https://github.com/developer-az/p2p-ledger/releases/latest) [![GitHub stars](https://img.shields.io/github/stars/developer-az/p2p-ledger?label=stars)](https://github.com/developer-az/p2p-ledger/stargazers) [![License: all rights reserved](https://img.shields.io/badge/license-all%20rights%20reserved-6b7280)](README.md#license)

**A private spending workspace on top of a double-entry ledger where every figure comes from records you can inspect** — open the public sample household, log a spend in two taps, or run the React, Hono, Java and Postgres stack yourself.

🚀 **[Live demo](https://ledger.anthony-zhou.com)** · 🧭 **[What it is](#what-it-is)**

## Demo

_TODO: record docs/images/demo.gif at 640px wide and replace this line._

<p align="center"><img src="docs/images/settle-landing.png" width="820" alt="Settle landing page with the Explore the sample household, Sign in and View the source actions above the five-stage Import to Forecast pipeline"></p>

## What it is

| Component | What it gives you |
|---|---|
| **Settle app** | A React 19 and Vite 8 workspace where you log spends, import statements and read patterns, subscriptions and a 90-day forecast built from your own records. |
| **Assistant API** | A Hono server under `/api` that keeps sessions, serves the UI and delegates money and spending workflows to the Java service. |
| **ledger-service** | A Spring Boot 4.2 service on Java 21 and PostgreSQL that stores double-entry accounts, idempotent transfers, fraud checks and outbox events in one transaction. |
| **Attestation registry** | A Solidity 0.8.39 contract built with Hardhat 3.23.0 that lets a relayer anchor salted SHA-256 receipts for completed Java transfers. |
| **Practice demo** | A fixed sample household seeded in memory so visitors can explore every view without signing in or touching persistent wallets. |

## Landing page

The public page opens with **Know what's safe to spend.**, the actions **Explore the sample household**, **Sign in** and **View the source**, and the note **Sample data only. Nothing here is real money.** The sample is practice data, so signing in is optional for the tour.

- **Five-stage story** — **Follow one purchase.** walks Coffee, Apple, Netflix or Rent through **Import**, **Reconcile**, **Resolve**, **Detect** and **Forecast**, with before and after cards and a **Replay** button.
- **What-if lab** — **What if?** has **Spend less** and **New bill** sliders, a **30d / 60d / 90d** horizon switch, **Low point**, **Day N** and **Runway** readouts, plus **Ask the ledger** chips answered from the sample forecast.
- **Security and run panels** — **Locked down.** lists **Hashed passwords**, **Append-only books**, **2FA and passkeys** and **Encrypted notes**; **Run it yourself.** shows Docker Compose commands and marks one-command self-host as **Planned · M8**.

## Overview

Signed-in home shows **Your wallet** as a stack of passes for **Left this week**, **Cash**, **On cards** and **Net position**, a mood line, **Next pass**, and a **Practice wallet** stamp on the sample household.

<p align="center"><img src="docs/images/settle-overview.png" width="280" alt="Overview with the Net position, Cash, On cards and Left this week figures, a recent transactions list and This month top categories"></p>

- **Wallet passes** — Click or use the arrow keys to bring a pass forward; **Cash** and **Net position** show a 30-day sparkline once two points exist, and cards are marked **Owed on cards · not linked to a bank**.
- **Recent and monthly** — **Recent moments** previews eight rows with **View all**; **This month** compares the last 30 days; **Top categories** lists up to five categories with bars and **Open Insights**.
- **Ask from home** — The search bar uses the example question **Where did most of my money go this month?** and sends it to **Ask**; quick chips include **What stands out about my spending this month?** and **Can I afford $50 this week?**.
- **Starting point** — A new wallet shows **Set your starting point** to add cash on hand, a weekly spending pace and optional card debt stored as a typed amount, not a bank link.

## Transactions

**Transactions** shows **Logged spending, income and ledger entries.** with filters **Everything**, **Spending**, **Money in**, **Ledger** and **Declined**, a **Search a name or note** field, day totals and row detail sheets.

_TODO: capture docs/images/transactions.png at 1440x900 (shown at 280px wide)._

### Add a spend

**New transaction** opens a sheet titled **Add a spend** or **Add money in** with **Spent** and **Got paid** modes, a large amount field, **+$5**, **+$10** and **+$20** quick chips, a **Where?** type-ahead, **Frequent for you** and **Popular places** tiles, category tiles for all eight categories, **+ Add a note**, and a sticky **Add spend · $X** or **Add income · $X** button.

- **60 places** — The browser catalogue in `assistant/src/web/app/merchants/catalog.ts` has 60 entries across dining, groceries, shopping, transport, entertainment, health, housing and other; search matches names, aliases and typos and returns at most six suggestions in the sheet.
- **Two taps** — A tap on a place or category with an amount saves at once; without an amount it selects the place and focuses the amount field. **Again** repeats a recent spend in one tap, and saving shows a toast with **Undo**.
- **Habit hold** — When the server habit check asks for confirmation, the sheet pauses with **Not now** or **Log this spend** before recording the entry.
- **Privacy line** — The sheet states **Only you see this. It never moves money.**; logged spends are separate from ledger transfers.

## Insights

**Insights** is **Patterns · last 30 days** and **Built only from what you log, with no bank feed.** It stacks **Weekly pace**, **Month to date**, **Spending calendar**, **Daily spending**, **How big a day runs**, **Where it went**, **Spending by weekday**, **Try this week**, **What stands out** and **Payoff plan** when cards carry a balance.

<p align="center"><img src="docs/images/settle-insights.png" width="280" alt="Insights with the Weekly pace ring, Month to date totals and the eight-week spending calendar"> <img src="docs/images/settle-insights-phone.png" width="215" alt="Insights on a phone with the Weekly pace ring and Month to date totals"></p>

- **Weekly pace** — A progress ring shows money **left** against **of $X this week** and compares with the same point last week; **Edit plan** opens the weekly plan step.
- **Month to date** — **Logged out**, **Income logged this month** and **Heading toward** sit above the cumulative spend chart with a dashed projection to month end, **Day N of M** and active days.
- **Spending calendar** — An eight-week heatmap with five intensity levels, **Biggest day**, **Active days** and **On an active day**; click a day to read its count and total.
- **Charts and categories** — Daily bars with a 7-day average line, a spend distribution histogram once at least five days have spending, a category share strip, category movers against the previous 30 days, weekday bars over eight weeks and up to six categories in the list.
- **Payoff plan** — A weekly payment slider starts at $10 in $5 steps and reports weeks to a zero balance with the note **Interest is not modeled.**

## Subscriptions

**Subscriptions** is **Recurring charges** found in what you log, with figures for **Monthly run-rate**, **A year of this**, **Active streams** and **Needs a look**.

<p align="center"><img src="docs/images/settle-subscriptions.png" width="280" alt="Subscriptions with monthly run-rate figures, Active streams rows carrying price-rise flags and Possible subscriptions"></p>

- **Active streams** — Rows show cadence, amount, **Last** and **Next** dates, a price-history sparkline, annual cost and **Mark to cancel** or **Keep it**; marked rows show **Cancel before <date> to avoid the next charge.**
- **Flags** — **Price up N%**, **Trial → paid** and **Marked to cancel** labels call out changes; cadence reads **Every week**, **Every month**, **Every quarter** or **Every year**.
- **Possible subscriptions** — Unconfirmed candidates are tagged **Not counted** with reasons **One charge so far**, **Trial charge followed by a full-price charge** or **A pattern that is not confirmed yet**; duplicates raise **Two streams look like one service** or **Some services appear twice**.

## Forecast

**Forecast** is **Outlook · 90 days** — **Cash out to 90 days, built from your logs and recurring charges.** A **30d / 60d / 90d** switch changes the horizon, with figures for **Cash today** and **In 30/60/90 days**.

_TODO: capture docs/images/forecast.png at 1440x900 (shown at 280px wide)._

- **Cash line** — A single projected balance line marks **Today**, the end value, **Low point**, dashed runway date, planned income markers and recurring bill markers; a **Low point** pill sits beside the chart title.
- **Summary strip** — **Change over N days**, **Low point** and **Runway** show either **Below $0 on <date>** or **Above $0 through day N**; the footnote states one scenario is drawn and no confidence range is estimated.
- **Assumptions** — **Monthly pace** lists **Planned income**, **Recurring outflows** and **Other spend**; **Recurring outflows** shows up to five streams with **Every N days · next <date>**.

## Alerts

**Alerts** is **Watchlist · server rules** — **Rules evaluated on the server from your logs, plan and recurring charges.** Counts show **Open**, **High** and **Medium**, with **Refresh** and **Dismiss** actions.

_TODO: capture docs/images/alerts.png at 1440x900 (shown at 280px wide)._

- **Four server rules** — Alerts cover **Low projected balance**, **Unusual large spend**, **Weekly plan overspend** and **Upcoming large charge**; the empty state reads **Nothing needs attention**.
- **Dismissals persist** — **Dismiss** posts to `POST /api/accounts/:id/alerts/:alertId/dismiss` and the dismissed alert leaves the list.

## Ask

**Ask** is **Conversation · read-only** with **What do you want to know?** and four suggested prompts: **Why was my payment declined?**, **How much did I spend this week?**, **Where did most of my money go this month?** and **Can I afford a $60 night out this week?**

_TODO: capture docs/images/ask.png at 1440x900 (shown at 280px wide)._

- **Read-only tools** — Replies list the checked sources such as **your balance**, **your recent payments**, **what you logged**, **your spending summary** and **your weekly pace**; the assistant has no tool that moves money.
- **Fallbacks and cache** — Without model credentials the server answers from deterministic ledger tools and labels it **The AI model was unavailable, so this answer came straight from your records.**; a repeated question can show **Repeated question — served from the guard cache, no model call.**
- **Debounce and limits** — The client folds a double send into one request and swallows an identical repeat inside 600ms; the server applies a 20-per-minute chat limiter plus **LlmGuard** cache and daily budget.

## Imports

**Imports** is **Statements · CSV & OFX** with steps **Choose a file**, **Map the columns**, a **Saved column mapping**, and **Check and import** or **Import this statement**. The drop zone accepts CSV, OFX and QFX up to 2 MB and keeps the file in the request.

_TODO: capture docs/images/imports.png at 1440x900 (shown at 280px wide)._

- **Preview and history** — CSV files get column mapping, saved presets, a preview before commit, a result record with **Quality gates**, **Previous imports** history and **Recent imported transactions**.
- **Java expense CSV** — `POST /api/accounts/:id/spends/import` accepts `date,amount` headers with optional `category,note,transactionId`, up to 1 MB and 2,000 rows, rejects the entire file on a bad row, and deduplicates on a stable `transactionId` or file content plus row number.
- **No money movement** — Imported rows and expense logs never change ledger balances; full rows stay in Postgres through Java and Flyway.

## Rules

**Rules** is **Merchant cascade** — **Clean the statement text, resolve the merchant, then apply one visible category source.** Figures show **Active rules**, **Merchants matched**, **Auto-categorized** and **Needs a merchant**; **New rule** previews impact before saving.

_TODO: capture docs/images/rules.png at 1440x900 (shown at 280px wide)._

- **Five-step cascade** — **Your correction**, **Your active rule**, **Merchant default**, **Keyword fallback** and **Unresolved**; rules are versioned and the newest active version wins over defaults and keywords.
- **Preview counts** — The preview sheet is titled **Preview rule** or **Apply rule to past spends** and reports **Matching spends**, **Categories touched** and **Left alone (already corrected)**.
- **Merchant catalogue** — The account catalogue learns aliases from corrections and the page lists the first eight known merchants; the browser spend sheet uses its own 60-place catalogue.

## Reports

**Reports** is **Monthly close** — **A monthly close from your logged income and spending.** Month arrows switch **Previous month** and **Next month**, and **Download CSV** exports the selected month.

_TODO: capture docs/images/reports.png at 1440x900 (shown at 280px wide)._

- **Monthly totals** — **Income**, **Spend**, **Net** and **Logged rows** for the month, followed by **Month over month** comparisons **Against <previous month>**.
- **Breakdowns** — **By category** and **Top merchants** tables, backed by `GET /api/accounts/:id/reports/monthly` and `GET /api/accounts/:id/reports/monthly.csv`.

## Settings

**Settings** has seven tabs: **Profile**, **Security**, **Data & privacy**, **Integrations**, **Categories & rules**, **Appearance** and **Balances & budget**.

_TODO: capture docs/images/settings.png at 1440x900 (shown at 280px wide)._

- **Appearance** — **Theme** offers **System**, **Light** and **Dark**; **Colour scheme** offers four palettes **Chrome**, **Acid**, **Blood** and **Bullion**; **Shape** offers **Sharp**, **Soft** and **Round**; **Surface** offers **Matte**, **Glass** and **Outline**; **Density** offers **Comfortable** and **Compact**; all with a live preview and **Reset appearance**.
- **Security and privacy** — **Two-factor** TOTP setup and recovery codes, passkeys, signed-in sessions with revoke, the audit log, step-up confirmation, account export and account deletion.
- **Pre-paint preferences** — Palette, shape and surface are stored in localStorage keys `settle-palette`, `settle-shape` and `settle-surface` and applied by `public/theme-init.js` before first paint.

## Quick start

```bash
# Hosted option — no setup, no account needed for the sample
# Open https://ledger.anthony-zhou.com and choose "Explore the sample household"
```

Local run prerequisites: **Node.js 22 or newer** for `assistant/` (`engines` in `assistant/package.json`), **Node.js 24 or newer** for `contracts/`, **Java 21** and the bundled Maven wrapper `./mvnw` for `ledger-service/`, and **Docker Desktop** for the live stack and Testcontainers tests.

1. Install the assistant dependencies and create a local env file: `cd assistant && cp .env.example .env.local && npm install`.
2. From the repo root, start the practice UI with `npm run dev`; open **http://localhost:5173**. Practice mode uses the in-memory ledger and needs no Docker or LLM key.
3. For the full stack with PostgreSQL, Kafka and the Java ledger, run `npm run dev:stack` from the repo root and open **http://localhost:5173** after the ledger becomes healthy.

Building from source:

```bash
# assistant: typecheck, tests, production bundle
cd assistant && npm install && npm run build

# contracts: compile Solidity 0.8.39 artifacts (Node 24+)
cd contracts && npm ci --ignore-scripts && npm run build

# ledger-service: unit and Testcontainers integration tests (Java 21, Docker)
cd ledger-service && ./mvnw verify
```

Release and update mechanics run through GitHub Actions. `ledger-ci.yml` tests and packages `ledger-service`, compiles the GraalVM native image, pushes to GHCR and requests a Render deploy using secrets `RENDER_API_KEY` and `LEDGER_API_KEY` (with variables `RENDER_SERVICE_ID` and `LEDGER_URL`). `assistant-ci.yml` runs typecheck, Vitest, Vite build, the bundle budget check and an optional production smoke using `SMOKE_EMAIL` and `SMOKE_PASSWORD`, while `contracts-ci.yml` runs contract tests, Java chain integration and Slither, `security.yml` runs gitleaks, npm audit and CodeQL, `keep-warm.yml` pings health every 10 minutes, and `assistant-eval.yml` is manual and uses `GEMINI_API_KEY`. No GitHub release or tagged version is published; updates ship by pushing `main`.

## Visualizations

Charts in `assistant/src/web/app/charts/` and Insights follow one rule: tokens only with no hex literals, one honest scenario with no fake confidence bands, motion limited to transform, opacity and stroke-dashoffset only under `prefers-reduced-motion: no-preference`, and every interactive plot pairs a keyboard/pointer readout with an aria-hidden tooltip and a visually hidden data table.

- **CashProjectionChart** — Forecast's **Cash line** draws one projected balance line for the chosen 30, 60 or 90 day horizon with a zero line, hatched below-zero region, runway marker, planned income triangles, recurring bill markers, **Today** and end labels and the low point.
- **MonthPaceChart** — Month-to-date cumulative spend with a dashed straight-line projection to month end and the previous-30-day reference, scrubbable by day.
- **CategoryMoversChart** — Diverging bars for the biggest category changes against the previous 30 days.
- **DailyTrendChart** — Daily spend bars for thirty days with a 7-day average line, peak label, selected-day readout and keyboard scrubbing.
- **SpendDistributionChart** — Histogram of daily spend ranges across days with spending, shown once at least five days have spending, with median and mean markers.
- **CategoryShareStrip** — Horizontal share bar of spending by category with per-category totals on hover.
- **Sparkline** — Small accessible trend line (`role="img"` with first, last, low and high in its label) used on wallet passes, transaction figures and subscription price history.
- **Insights calendar and weekday bars** — An eight-week heatmap with five intensity levels and selectable days, plus eight-week average bars by weekday that highlight the peak day.

## API

```bash
# Health check against the local dev server
curl -s http://127.0.0.1:5173/api/health

# Seed and open the guided practice household
curl -s -X POST http://127.0.0.1:5173/api/demo/practice

# Read an account view (use focusAccountId from the response above)
curl -s "http://127.0.0.1:5173/api/accounts?id=YOUR_ACCOUNT_ID"
```

By default the assistant runs on the in-memory practice ledger; with `LEDGER_URL` set and the Java service healthy it forwards live reads and writes through `ledger-service` using the server-only `X-Ledger-Key` header.

All API responses set `Cache-Control: no-store`; writes (`POST`, `PUT`, `PATCH`, `DELETE`) return `403 cross_origin` when `Sec-Fetch-Site: cross-site`, the `Origin` does not match, or a cookie-authenticated write omits `Origin`, sessions use the httpOnly `__Host-settle_session` cookie, and per-IP sliding windows return `429` at **20 chat requests/min**, **40 writes/min**, **3 seed requests/min**, **12 proof requests/min** and **5 password-reset attempts/min** (with `Retry-After` on chat, login and MFA routes).

| Endpoint | Description |
|---|---|
| **GET** `/api/health` | Liveness probe returning `{"status":"ok"}`. |
| **GET** `/api/ready` | Readiness check: returns **200** only when identity storage is persistent and Java workflows report ready, otherwise **503**. |
| **GET** `/api/bootstrap` | Live ledger reachability, practice fixture metadata and chat configuration. |
| **POST** `/api/auth/register` | Create an account with `email`, `password` and `displayName`; sets the session cookie. |
| **POST** `/api/auth/login` | Sign in with `email` and `password`; sets the session cookie, or returns an MFA challenge. |
| **GET** `/api/auth/session` | Current signed-in account, or `{ "user": null }`. |
| **POST** `/api/auth/logout` | Clear the current session cookie. |
| **PATCH** `/api/auth/profile` | Update **displayName** or **avatarConfig** after step-up confirmation. |
| **GET** `/api/accounts?id=` | Wallet view with balance, recent activity and spending profiles for an authorized account. |
| **GET** `/api/accounts?owner=` | Resolve account IDs by owner handle. |
| **POST** `/api/accounts` | Create a user wallet. |
| **GET** `/api/accounts/:id/forecast` | 90-day cash forecast built from logs and recurring charges, with 30/60/90-day milestones. |
| **GET** `/api/accounts/:id/alerts` | Server-evaluated risk alerts for the account. |
| **POST** `/api/accounts/:id/alerts/:alertId/dismiss` | Dismiss one alert for the account. |
| **GET** `/api/accounts/:id/reports/monthly` | Monthly income, spend, net, category and merchant report. |
| **GET** `/api/accounts/:id/reports/monthly.csv` | Download the monthly report as CSV. |
| **GET** `/api/peers?accountId=` | Counterparties from transfer history for the send UI. |
| **GET** `/api/peer-ledger?accountId=&peerAccountId=` | Bilateral transfer activity with one peer. |
| **POST** `/api/accounts/:id/deposits` | Deposit funds through the ledger or practice ledger; honors `Idempotency-Key`. |
| **POST** `/api/transfers` | Send money; honors `Idempotency-Key` and returns the stored result on replay. |
| **POST** `/api/requests` | Create an atomic split or payment request; honors `Idempotency-Key`. |
| **GET** `/api/requests` | List incoming and outgoing payment requests. |
| **POST** `/api/requests/:id/pay` | Pay a request as the payer; honors `Idempotency-Key`. |
| **POST** `/api/requests/:id/decline` or `/cancel` | Decline as payer or cancel as requester. |
| **POST** `/api/requests/:id/settle` | Record an external settlement as the requester without sending a second in-app payment. |
| **GET** `/api/transfers/:id/receipt?accountId=` | Chain receipt status and proof for a transfer participant. |
| **POST** `/api/accounts/:id/imports/preview` | Preview a statement import with column mapping before commit. |
| **POST** `/api/accounts/:id/imports` | Commit a statement import with deduplication. |
| **GET** `/api/accounts/:id/imports` | List previous statement imports. |
| **GET** `/api/accounts/:id/imports/presets` | List saved column-mapping presets. |
| **POST** `/api/accounts/:id/imports/presets` | Save a column-mapping preset. |
| **POST** `/api/accounts/:id/spends` | Log a spend with amount, category and optional note; never moves ledger money. |
| **DELETE** `/api/accounts/:id/spends/:spendId` | Remove a logged spend. |
| **POST** `/api/accounts/:id/spends/import` | All-or-nothing CSV expense import with `date,amount` headers and optional `category,note,transactionId`. |
| **GET** `/api/accounts/:id/rules` | List rules, recent spends and account merchant catalogue. |
| **POST** `/api/accounts/:id/rules/preview` | Preview how many past spends a rule would change. |
| **POST** `/api/accounts/:id/rules` | Create a rule. |
| **PATCH** `/api/accounts/:id/rules/:ruleId` | Edit a rule as a new version. |
| **DELETE** `/api/accounts/:id/rules/:ruleId` | Delete a rule. |
| **POST** `/api/accounts/:id/rules/:ruleId/apply` | Apply an active rule to matching past spends. |
| **POST** `/api/accounts/:id/merchants/corrections` | Record a merchant correction and learn an alias. |
| **GET** `/api/accounts/:id/habits` | Habit check data for the account. |
| **POST** `/api/accounts/:id/habits/check` | Ask whether a spend should pause for confirmation. |
| **GET** `/api/accounts/:id/goals` | List savings goals. |
| **POST** `/api/accounts/:id/goals` | Create a savings goal. |
| **GET** `/api/accounts/:id/intelligence` | Server-generated spending notes for the account. |
| **GET** `/api/accounts/:id/entries` | Ledger entries for the account. |
| **GET** `/api/accounts/:id/statement.txt` | Downloadable plain-text account statement. |
| **POST** `/api/demo/practice` | Seed the guided in-memory practice household and return accounts and `focusAccountId`. |
| **POST** `/api/demo` | Seed the live demo household; returns **503** when no live ledger is running. |
| **GET** `/api/bank/status` | Simulated bank corridor metadata. |
| **POST** `/api/bank/welcome` | Simulated opening deposit and inbound corridor for an account. |
| **POST** `/api/bank/inbound` or `/outbound` | Simulated corridor transfer with a new counterparty peer. |
| **GET** `/api/integrity` | Balance audit snapshot or honest partial result. |
| **GET** `/api/trail` | Recent ledger trail for the ops surface. |
| **POST** `/api/chat` | Read-only assistant reply with ledger tools bound to an authorized `accountId`. |

## Development

```bash
cd assistant
npm install
npm test                # Vitest: 1370 passed, 14 skipped; 131 passed files and 1 skipped file
npm run build           # tsc --noEmit && vite build
npm run dev             # http://localhost:5173

cd ../contracts
npm test                # node --test: 12 passed

cd ../ledger-service
./mvnw verify           # Java 21; Docker required for Testcontainers
```

Assistant tests never call a live LLM; `test/setup.ts` clears provider keys.

- `assistant/` — **React 19 + Vite 8 + Hono** UI and `/api` BFF, Vitest suite, `assistant/openapi.yaml` and `assistant/vercel.json`.
- `ledger-service/` — **Spring Boot 4.2 / Java 21** double-entry ledger with Flyway migrations, Maven wrapper and native-image profile.
- `contracts/` — **Solidity 0.8.39 / Hardhat 3.23.0** attestation registry, verification CLI and Java chain integration test.
- `docs/` — deep dives in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/API.md](docs/API.md), [docs/JAVA-WORKFLOWS.md](docs/JAVA-WORKFLOWS.md), [docs/DESIGN.md](docs/DESIGN.md), [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md), [docs/GITHUB.md](docs/GITHUB.md) and [docs/SECURITY.md](docs/SECURITY.md); contract runbook in [contracts/README.md](contracts/README.md).
- `infra/aws/` and `loadtest/` — Terraform for the SQS event sink and k6 load scripts.
- `.github/workflows/` — CI, security, keep-warm and manual eval workflows.

## Privacy

- **Data needed** — Email, password and display name create an account; passwords are stored as salted **scrypt** hashes, MFA secrets are AES-GCM encrypted, and per-user data keys use envelope encryption with AES-256-GCM. The sample household is memory-only practice data and needs no account.
- **Secrets stay server-side** — `LEDGER_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `ANTHROPIC_API_KEY`, `MFA_ENCRYPTION_KEY` and `DATA_KEK` live in server environment variables or gitignored `.env.local` files, never in `VITE_` variables; `.env.example` contains local defaults and empty placeholders only, and the session cookie is httpOnly with `SameSite=Lax`.
- **Caching and rate limits** — API responses send `Cache-Control: no-store`; per-IP limits reject bursts with **429** (`20` chat/min, `40` writes/min, `3` seeds/min), repeated Ask questions can be served from the **LlmGuard** cache with no model call, and cross-origin or mismatched `Origin` writes return **403**.

## License

All rights reserved — built by Anthony Zhou (https://github.com/developer-az).

<!--
README capture TODO list:
- docs/images/demo.gif — 640px wide (record about 1280x800, 8-12s loop) — landing hero with "Know what's safe to spend." and "Explore the sample household", then Overview wallet passes, Add a spend sheet and Insights charts.
- docs/images/transactions.png — 1440x900 capture, shown at 280px wide — Transactions view with the Everything, Spending, Money in, Ledger and Declined filters, search field, rows and day totals.
- docs/images/forecast.png — 1440x900 capture, shown at 280px wide — Forecast view with 30d/60d/90d switch, Cash today and In 30/60/90 days figures, Cash line chart, Monthly pace and Recurring outflows.
- docs/images/alerts.png — 1440x900 capture, shown at 280px wide — Alerts view with Open, High and Medium counts, alert rows with rule labels and Dismiss buttons.
- docs/images/ask.png — 1440x900 capture, shown at 280px wide — Ask view with Conversation read-only heading, four suggested prompts and a reply listing checked sources.
- docs/images/imports.png — 1440x900 capture, shown at 280px wide — Imports view with Choose a file, Map the columns, Check and import and Previous imports.
- docs/images/rules.png — 1440x900 capture, shown at 280px wide — Rules view with Active rules, Merchants matched, Auto-categorized, Needs a merchant figures and the merchant cascade panel.
- docs/images/reports.png — 1440x900 capture, shown at 280px wide — Reports view with month navigation, Download CSV, Income/Spend/Net/Logged rows figures, By category and Top merchants.
- docs/images/settings.png — 1440x900 capture, shown at 280px wide — Settings Appearance tab with Theme, Colour scheme showing four palettes, Shape, Surface, Density tiles and Reset appearance.
-->
