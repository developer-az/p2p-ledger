# P2P Ledger

[![assistant CI](https://github.com/developer-az/p2p-ledger/actions/workflows/assistant-ci.yml/badge.svg)](https://github.com/developer-az/p2p-ledger/actions/workflows/assistant-ci.yml)
[![ledger-service CI](https://github.com/developer-az/p2p-ledger/actions/workflows/ledger-ci.yml/badge.svg)](https://github.com/developer-az/p2p-ledger/actions/workflows/ledger-ci.yml)
[![Contract and Java chain integration](https://github.com/developer-az/p2p-ledger/actions/workflows/contracts-ci.yml/badge.svg)](https://github.com/developer-az/p2p-ledger/actions/workflows/contracts-ci.yml)
[![security](https://github.com/developer-az/p2p-ledger/actions/workflows/security.yml/badge.svg)](https://github.com/developer-az/p2p-ledger/actions/workflows/security.yml)
[![GitHub stars](https://img.shields.io/github/stars/developer-az/p2p-ledger?label=stars)](https://github.com/developer-az/p2p-ledger/stargazers)
[![License: all rights reserved](https://img.shields.io/badge/license-all%20rights%20reserved-6b7280)](#license)

**A private spending workspace built on a double-entry ledger, where every figure comes from records you can inspect.** Log a spend in two taps, import a statement, forecast the next 90 days, and ask read-only questions about your own money. The sample household opens without an account, and the whole stack runs on your own machine with Docker Compose.

[**Live demo**](https://ledger.anthony-zhou.com) · [**Quick start**](#quick-start) · [**How it works**](#how-it-works) · [**API**](#api) · [**Documentation**](#documentation)

![P2P Ledger landing page with the headline "Know what's safe to spend." and the Explore the sample household action](docs/images/landing.png)

## What it is

P2P Ledger pairs a consumer money workspace with a strict accounting backend. The React app in `assistant/` is one place to record spending, review patterns, manage recurring charges and plan ahead. Money movements, payment requests and live expense records are owned by the Java `ledger-service`, which writes double-entry accounts in PostgreSQL with idempotent writes, fraud checks and a transactional outbox. A fixed sample household runs in memory, so the hosted demo and local practice mode need no Docker, database or API key.

| Component | Stack | Responsibility |
|---|---|---|
| **P2P Ledger app** (`assistant/`) | React 19, Vite 8, TypeScript | Landing page, app shell, Overview, Transactions, Add spend, Insights, Subscriptions, Forecast, Alerts, Ask, Imports, Rules, Reports and Settings. |
| **Assistant API** (`assistant/src/server`) | Hono on Node 22+ | Serves the UI and `/api`: sessions, CSRF and rate limits, practice ledger, spending projections (rules, subscriptions, forecast, alerts, reports), and read-only assistant tools. Live money workflows delegate to Java. |
| **Ledger service** (`ledger-service/`) | Spring Boot 4.2, Java 21, PostgreSQL 17 | System of record: accounts, deposits, transfers, fraud policy, payment requests and splits, live expense persistence and CSV import, chain receipts, and the outbox relay. |
| **Attestation registry** (`contracts/`) | Solidity 0.8.39, Hardhat 3.23 | Optional, relayer-anchored salted SHA-256 receipts for completed transfers. Holds no funds and settles nothing. |
| **Practice mode** | In-memory ledger | Seeded sample household for the hosted demo and `npm run dev`; no account or external service required. |

## Product tour

### Landing page

The public page opens with **Know what's safe to spend.** and three actions: **Explore the sample household**, **Sign in** and **View the source**. The sample is practice data, so signing in is optional. An interactive purchase story and what-if lab run on figures derived from the sample household.

- **Follow one purchase** walks Coffee, Apple, Netflix or Rent through **Import**, **Reconcile**, **Resolve**, **Detect** and **Forecast**, with before-and-after cards and a replay control.
- **What if?** is a forecast lab with **Spend less** and **New bill** sliders, a **30d / 60d / 90d** horizon, **Low point**, **Day N** and **Runway** readouts, and **Ask the ledger** chips answered from sample data.
- **Locked down** lists hashed passwords, append-only books, 2FA and passkeys, and encrypted notes. **Run it yourself** shows the Docker Compose quickstart and marks one-command self-host as **Planned · M8**.

<p align="center">
  <img src="docs/images/landing-pipeline.png" width="49%" alt="Follow one purchase: Netflix selected at the Resolve stage with before and after cards">
  <img src="docs/images/landing-lab.png" width="49%" alt="What if? forecast lab with spend-less and new-bill sliders, projection chart and Ask the ledger chips">
</p>

### Overview

The signed-in home shows your wallet as a stack of passes: **Left this week**, **Cash**, **On cards** and **Net position**. Sample data carries a **Practice wallet** stamp.

![Overview with the weekly wallet pass, This week pace ring, What if I spend preview, and Recent moments](docs/images/overview.png)

- **Wallet passes** cycle by click, arrow keys or **Next pass**. Cash and net position show 30-day sparklines once two points exist, and card debt is tracked as an amount, never a bank link.
- **This week** pairs a weekly-pace ring with a seven-day bar strip. **What if I spend…** previews a hypothetical purchase without logging or saving anything.
- **Recent moments** previews eight rows and links to all transactions; **This month** compares the last 30 days; **Top categories** lists up to five categories.
- **Ask from home** uses the example question **Where did most of my money go this month?** and quick chips. A new wallet starts with **Set your starting point**, and a guided tour covers the main views.
- **App shell**: every view is a URL. Navigate with the section wheel, the **⌘K** search-and-jump palette, the **?** shortcut sheet or the mobile drawer; **New transaction** is one click (or **N**) away.

### Transactions and quick add

**Transactions** lists logged spending, income and ledger entries, with **Everything**, **Spending**, **Money in**, **Ledger** and **Declined** filters, search, day totals and a detail sheet for every row.

<p align="center">
  <img src="docs/images/transactions.png" width="49%" alt="Transactions view with monthly spend and income figures, filter tabs, search and day-grouped rows">
  <img src="docs/images/add-spend.png" width="49%" alt="Add a spend sheet with a 17.99 dollar amount, Apple selected and category tiles">
</p>

**New transaction** opens the **Add a spend** or **Add money in** sheet: a large amount field with **+$5**, **+$10** and **+$20** chips, a type-ahead for **Where was it?**, recent places under **Again**, a 60-place merchant catalogue with bundled logos, all eight category tiles, an optional note, and a sticky **Add spend · $X** button.

- **Two taps**: tapping a place or category with an amount saves immediately; without an amount it selects the place and focuses the amount field. **Again** repeats a recent spend in one tap.
- **Habit hold**: when the server habit check asks for confirmation, the sheet pauses on **Check this spend** with **Not now** or **Log this spend** before recording the entry.
- **Separate from the ledger**: the sheet says **Only you see this. It never moves money.** Logged spends are separate from ledger transfers, and saving shows an Undo toast with a small celebration.

### Insights

**Insights** is built only from what you log, with no bank feed: weekly pace, month-to-date projection, spending calendar, daily trend, day-size distribution, category share and movers, weekday rhythm, ideas, standout observations and an optional card payoff plan.

<p align="center">
  <img src="docs/images/insights.png" width="76%" alt="Insights with runway, Weekly pace ring, Month to date totals and cumulative spend chart">
  <img src="docs/images/insights-phone.png" width="17%" alt="Insights on a phone with the weekly pace ring and month to date totals">
</p>

- **Weekly pace** shows money left against the plan and compares with the same point last week; **Edit plan** opens the weekly plan step.
- **Month to date** shows logged out, income and heading-toward totals above a cumulative spend chart with a dashed straight-line projection, **Day N of M** and active days.
- **Spending calendar** is an eight-week heatmap with five intensity levels, **Biggest day**, **Active days** and **On an active day**; click a day to read its count and total.
- **Charts** include daily bars with a 7-day average line, a spend distribution histogram once at least five days have spending, a category share strip, category movers against the previous 30 days, and eight-week weekday bars.
- **Payoff plan** appears when cards carry a balance: a weekly payment slider in $5 steps reports weeks to zero and notes **Interest is not modeled.**

### Subscriptions

**Subscriptions** finds recurring charges in what you log. Four figures cover **Monthly run-rate**, **A year of this**, **Active streams** and **Needs a look**.

![Subscriptions with monthly run-rate figures, Active streams rows carrying price-rise flags and Possible subscriptions](docs/images/subscriptions.png)

- **Active streams** show cadence, amount, last and next charge dates, a price-history sparkline, annual cost and **Mark to cancel** or **Keep it**. Marked rows show **Cancel before <date> to avoid the next charge.**
- **Flags** call out **Price up N%**, **Trial → paid** and **Marked to cancel**; cadence reads every week, month, quarter or year.
- **Possible subscriptions** stay out of the run-rate, tagged **Not counted**, with a reason such as **One charge so far**, **Trial charge followed by a full-price charge** or **A pattern that is not confirmed yet**. Likely duplicates are called out separately.

### Forecast

**Forecast** is a 90-day cash outlook built from your logs and recurring charges, with a **30d / 60d / 90d** switch and figures for **Cash today**, **In 30 days**, **In 60 days** and **In 90 days**.

![Forecast with the 30/60/90-day switch, cash-line chart, low point, runway and monthly pace](docs/images/forecast.png)

- **Cash line** draws one projected balance line with the low point, planned income markers and recurring bill markers. The footnote states that one scenario is drawn and no confidence range is estimated.
- **Change over N days**, **Low point** and **Runway** summarize the horizon as **Below $0 on <date>** or **Above $0 through day N**.
- **Monthly pace** lists planned income, recurring outflows and other spend, alongside up to five recurring streams with their next dates.

### Alerts

**Alerts** evaluates server-side rules on your logs, plan and recurring charges. Counts show **Open**, **High** and **Medium**; alerts can be refreshed and dismissed.

![Alerts with Open, High and Medium counts and alert rows for an unusual large spend and an upcoming large charge](docs/images/alerts.png)

- **Four rules**: **Low projected balance**, **Unusual large spend**, **Weekly plan overspend** and **Upcoming large charge**. The empty state reads **Nothing needs attention**.
- **Dismissals persist** through `POST /api/accounts/:id/alerts/:alertId/dismiss`.

### Ask

**Ask** answers read-only questions about your wallet, habits and declines, and cannot move money. Four suggested prompts cover declines, weekly spending, top categories and affordability.

![Ask with the question "Can I afford a $60 night out this week?" and a grounded reply listing the checked sources](docs/images/ask.png)

- **Grounded replies** list the sources they checked, such as your balance, recent payments, logged spends, weekly pace and spending summary.
- **Works without a model**: with no provider key configured, replies come from deterministic read-only ledger tools and say so. Repeated questions can be served from the guard cache with no model call.
- **Guarded**: identical repeats inside 600ms are folded client-side; the server applies a 20-per-minute chat limiter plus the **LlmGuard** cache and daily budget.

### Imports

**Imports** takes CSV, OFX and QFX statements up to 2 MB through **Choose a file**, **Map the columns** and **Check and import** or **Import this statement**, keeping the file inside the request.

![Imports with a statement CSV uploaded, automatic column mapping, sample rows and previous imports](docs/images/imports.png)

- **CSV mapping** auto-detects columns, supports saved mapping presets, previews the first rows, and shows a result record with **Quality gates**, **Previous imports** history and **Recent imported transactions**.
- **Safe commit**: rows are validated, deduplicated and posted in one request. Imported rows and expense logs never change ledger balances.
- **Expense CSV** at `POST /api/accounts/:id/spends/import` accepts `date,amount` with optional `category,note,transactionId`, up to 2,000 rows and 1 MB, and rejects the entire file on a bad row.

### Rules

**Rules** cleans the statement text, resolves the merchant, then applies one visible category source. Figures show **Active rules**, **Merchants matched**, **Auto-categorized** and **Needs a merchant**.

![Rules with an applied COFFEE to Dining rule, recent spends showing what decided each category, and the new-rule form](docs/images/rules.png)

- **Five-step cascade**: **Your correction**, **Your active rule**, **Merchant default**, **Keyword fallback** and **Unresolved**. Rules are versioned, and the newest active version wins over defaults and keywords.
- **Preview before save**: the preview sheet reports **Matching spends**, **Categories touched** and **Left alone (already corrected)**, then saves the rule for new spends or applies it to past ones.
- **Learning catalogue**: correcting a merchant records an alias for the account; the 60-place browser catalogue powers places and logos in the add sheet.

### Reports

**Reports** builds a monthly close from logged income and spending. Month arrows move between months and **Download CSV** exports the selected month.

![Reports with Income, Spend, Net and Logged rows figures, month-over-month comparisons, By category bars and Top merchants](docs/images/reports.png)

- **Monthly totals** cover **Income**, **Spend**, **Net** and **Logged rows**, followed by **Month over month** comparisons against the previous month.
- **Breakdowns** list **By category** with per-category bars and **Top merchants** with charge count and share of spend, backed by `GET /api/accounts/:id/reports/monthly` and its `.csv` variant.

### Settings and appearance

**Settings** has seven tabs: **Profile**, **Security**, **Data & privacy**, **Integrations**, **Categories & rules**, **Appearance** and **Balances & budget**.

![Settings Appearance tab with Theme, Colour scheme, Shape, Surface and Density tiles beside a live preview](docs/images/settings.png)

- **Appearance**: **Theme** (System, Light, Dark), **Colour scheme** (Chrome, Acid, Blood, Bullion), **Shape** (Sharp, Soft, Round), **Surface** (Matte, Glass, Outline) and **Density** (Comfortable, Compact), with a live preview and **Reset appearance**.
- **Security and privacy**: two-factor TOTP setup and recovery codes, passkeys, signed-in sessions with revoke, audit log, step-up confirmation, account export and account deletion.
- **No flash**: theme, palette, shape, surface and density are saved per device in `localStorage` and applied by `public/theme-init.js` before first paint.

## How it works

The browser talks only to the assistant `/api` surface. Sessions, CSRF checks and rate limits live there, and the Hono server decides whether a request is served by the in-memory practice ledger or forwarded to the Java ledger with the server-only `X-Ledger-Key` header. Spending projections (merchant rules, subscriptions, forecast, alerts, monthly reports) are computed from the authorized account's own records, while live money movements, payment requests, split validation, expense persistence and chain receipts are owned by `ledger-service`.

```mermaid
flowchart LR
    APP["P2P Ledger app<br/>React 19 · Vite 8"]
    subgraph BFF["assistant · Hono /api"]
        API["Sessions, CSRF, rate limits"]
        VIEWS["Spending projections<br/>rules · subscriptions · forecast · alerts · reports"]
        CHAT["Read-only assistant<br/>LlmGuard cache + budget"]
        PRACTICE["PracticeLedger<br/>in-memory sample"]
    end
    subgraph LEDGER["ledger-service · Spring Boot 4.2 / Java 21"]
        REST["REST /v1<br/>X-Ledger-Key"]
        BOOKS["Double-entry ledger<br/>row locks · idempotency · fraud rules"]
        OUTBOX["Outbox relay"]
    end
    PG[("PostgreSQL 17")]
    BROKER["Kafka or SQS"]
    CHAIN["LedgerAttestation<br/>Solidity 0.8.39 · optional"]

    APP --> API
    API --> VIEWS
    API --> CHAT
    API --> PRACTICE
    API -->|"live reads and writes"| REST
    REST --> BOOKS
    BOOKS --> PG
    BOOKS --> OUTBOX --> BROKER
    BOOKS -. "completed transfers" .-> CHAIN
```

- **Double-entry by construction**: every transfer writes one debit and one credit. PostgreSQL triggers reject unbalanced transactions and edits or deletes to ledger entries, and a check keeps user balances non-negative.
- **Idempotent, locked writes**: an `Idempotency-Key` is a unique column on transfers; accounts are locked in primary-key order; replays return the stored result, and a reused key with a different body returns `422`.
- **Fraud checks in the same transaction**: single-transfer limit, new-account large transfer, velocity (5 transfers in 60 seconds) and daily outflow limit. Declined transfers are stored with a reason code, and replaying a decline returns the same decline.
- **Transactional outbox**: events commit atomically with the money movement, then a relay publishes at least once to Kafka or SQS with an event id for deduplication.
- **Integer money and ordered ids**: amounts are `bigint` minor units, never floats; UUIDv7 ids keep index inserts sequential.
- **Bounded load**: `InFlightLimitFilter` caps concurrent API requests and sheds excess traffic with `503` and `Retry-After` instead of queueing without bound. The GraalVM native image starts in seconds on a small instance.
- **Practice and live share one contract**: the browser calls the same `/api` routes in both modes; practice swaps in an in-memory ledger and sample household so nothing external is required.

## Quick start

**Hosted demo:** open [ledger.anthony-zhou.com](https://ledger.anthony-zhou.com) and choose **Explore the sample household**. No account or setup is required.

**Local practice UI** (in-memory sample household, no Docker and no LLM key):

```bash
git clone https://github.com/developer-az/p2p-ledger.git
cd p2p-ledger
cd assistant && cp .env.example .env.local && npm install
cd ..
npm run dev            # http://localhost:5173
```

**Full stack** (PostgreSQL 17, Kafka and the Java ledger through Docker Compose):

```bash
# One random 32+ character key; Compose and Vite's in-process /api both read it
export LEDGER_API_KEY="$(openssl rand -hex 32)"
npm run dev:stack      # Postgres, Kafka, ledger and Vite on http://localhost:5173
```

Prerequisites: **Node.js 22+** for `assistant/` (`engines` in `assistant/package.json`), **Node.js 24+** for `contracts/`, **Java 21** with the bundled Maven wrapper for `ledger-service/`, and **Docker Desktop** for the live stack and Testcontainers tests.

## API

The assistant serves `/api` from Hono in development and production. Live calls forward to `ledger-service` (`/v1`), which requires `X-Ledger-Key` on every route except `/actuator/health`. All `/api` responses send `Cache-Control: no-store`. Writes return `403 cross_origin` for cross-site requests, mismatched origins, or a cookie-authenticated write without an `Origin` header. Sessions use the httpOnly `__Host-settle_session` cookie with `SameSite=Lax`. Per-IP sliding windows return `429` at **20 chat requests/min**, **40 writes/min**, **3 seed requests/min**, **12 proof requests/min** and **5 password-reset attempts/min**, with `Retry-After` on chat, login and MFA routes.

```bash
curl -s http://127.0.0.1:5173/api/health
curl -s -X POST http://127.0.0.1:5173/api/demo/practice        # seed the practice household
curl -s "http://127.0.0.1:5173/api/accounts?id=YOUR_ACCOUNT_ID"  # use focusAccountId from above
```

| Area | Representative routes |
|---|---|
| Health and session | `GET /api/health`, `GET /api/ready`, `GET /api/bootstrap`, `GET /api/auth/session` |
| Accounts and money | `GET /api/accounts`, `POST /api/transfers`, `POST /api/accounts/:id/deposits`, `POST /api/requests`, `GET /api/transfers/:id/receipt` |
| Spending workflows | `POST /api/accounts/:id/spends`, `/imports`, `/rules`, `/merchants/corrections`, `/habits`, `/goals`, `/intelligence` |
| Outlook and reports | `GET /api/accounts/:id/forecast`, `/alerts`, `/reports/monthly`, `/reports/monthly.csv` |
| Assistant | `POST /api/chat` |
| Demo and integrity | `POST /api/demo/practice`, `POST /api/demo`, `/api/bank/*`, `GET /api/integrity`, `GET /api/trail` |

<details>
<summary><strong>Full endpoint reference</strong></summary>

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
| **POST** `/api/accounts` | Create a user wallet (non-production only). |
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

</details>

Machine-readable references live in [assistant/openapi.yaml](assistant/openapi.yaml) and [docs/API.md](docs/API.md); Java workflow details are in [docs/JAVA-WORKFLOWS.md](docs/JAVA-WORKFLOWS.md).

## Security and privacy

- **Data needed**: email, password and display name create an account. Passwords are stored as salted **scrypt** hashes, MFA secrets are AES-GCM encrypted, and per-user data keys use envelope encryption with AES-256-GCM. The sample household is memory-only practice data and needs no account.
- **Secrets stay server-side**: `LEDGER_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `ANTHROPIC_API_KEY`, `MFA_ENCRYPTION_KEY` and `DATA_KEK` live in server environment variables or gitignored `.env.local` files, never in `VITE_` variables. `.env.example` contains local defaults and empty placeholders only.
- **Transport and isolation**: HSTS, a Content-Security-Policy with `frame-ancestors 'none'`, `nosniff`, a strict Referrer-Policy and a locked Permissions-Policy. Sessions are httpOnly, Secure cookies with `SameSite=Lax`; writes require a same-origin request; Java stays internal behind `X-Ledger-Key`.
- **Assistant limits**: `/api/chat` binds read-only tools to the authorized account and has no money-moving tool. Repeated questions can be served from the **LlmGuard** cache, a daily budget applies, and per-IP request limits return `429`.
- **Reporting**: report vulnerabilities privately through [SECURITY.md](SECURITY.md) or the repository's GitHub security advisories. Never open a public issue for a vulnerability.

## Design and accessibility

- **Ink & Chrome design system**: self-hosted Archivo Black, Pirata One and IBM Plex Sans/Mono; light and dark themes; four colour schemes (Chrome, Acid, Blood, Bullion); three shapes, surfaces and densities. `tokens.css` is the only stylesheet with colour literals, and every preference is applied before first paint.
- **Brand**: the **P2P Ledger** wordmark with the InkBlob mascot on a pearl-champagne coin, shared by the app, favicon suite, social card, preloader and boot veil.
- **Charts**: one projected scenario with no estimated confidence band, motion limited to transform, opacity and stroke-dashoffset under `prefers-reduced-motion: no-preference`, and every interactive plot pairs a keyboard and pointer readout with an aria-hidden tooltip and a visually hidden data table.
- **Accessibility**: body text meets 4.5:1 contrast in both themes, focus rings are always visible, touch targets are at least 44px under 640px, tables collapse instead of overflowing at 360px, and state is never carried by colour alone.
- **Copy**: plain active voice, sentence case, and any unbuilt control is labelled **Planned · M#** with its milestone.

## Development

```bash
cd assistant
npm install
npm run typecheck       # tsc --noEmit
npm test                # Vitest (never calls a live LLM)
npm run build           # typecheck + production Vite bundle
npm run check:bundle    # bundle budget check

cd ../contracts
npm ci --ignore-scripts && npm run build && npm test    # Node 24+

cd ../ledger-service
./mvnw verify           # Java 21; Docker required for Testcontainers
```

`main` is the release channel; no GitHub release or tagged version is published. GitHub Actions covers:

- **`assistant-ci.yml`** runs typecheck, Vitest with Postgres, the Vite build, the bundle budget check and an optional production API smoke (`ASSISTANT_URL`, `SMOKE_EMAIL`, `SMOKE_PASSWORD`).
- **`ledger-ci.yml`** tests and packages `ledger-service`, compiles the GraalVM native image, smoke-tests the binary, pushes to GHCR and triggers a Render deploy using `RENDER_API_KEY`, `LEDGER_API_KEY`, `RENDER_SERVICE_ID` and `LEDGER_URL`.
- **`contracts-ci.yml`** runs contract tests, Java chain integration and Slither.
- **`security.yml`** runs gitleaks, `npm audit` and CodeQL on pushes, pull requests and a weekly schedule.
- **`keep-warm.yml`** pings production health every 10 minutes, and **`assistant-eval.yml`** is a manual, opt-in Gemini eval.

## Repository layout

| Path | Contents |
|---|---|
| `assistant/` | React 19 + Vite 8 app, Hono `/api` server, Vitest suite, `openapi.yaml` and `vite-plugin-api.ts` |
| `ledger-service/` | Spring Boot 4.2 / Java 21 double-entry ledger, Flyway migrations, Maven wrapper and native-image profile |
| `contracts/` | Solidity 0.8.39 / Hardhat 3.23 attestation registry, verification CLI and Java chain integration test |
| `docs/` | Architecture, API, design, workflows, product, security, ADRs and this gallery's screenshot guide |
| `infra/aws/`, `loadtest/`, `scripts/` | Terraform for the SQS event sink, k6 load scripts and repo maintenance helpers |
| `.github/workflows/` | CI, security, keep-warm and manual eval workflows |

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — ledger data flow, invariants, design decisions and k6 performance numbers
- [docs/API.md](docs/API.md), [assistant/openapi.yaml](assistant/openapi.yaml) — API layers and machine-readable spec
- [docs/JAVA-WORKFLOWS.md](docs/JAVA-WORKFLOWS.md), [contracts/README.md](contracts/README.md) — Java ownership, CSV format, rollout and chain receipts
- [docs/DESIGN.md](docs/DESIGN.md) — tokens, typography, components, motion and brand mark
- [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) — environment variables, run modes, tests and screenshot capture
- [docs/PRODUCT.md](docs/PRODUCT.md), [PLAN.md](PLAN.md) — product context and milestone plan
- [docs/SECURITY.md](docs/SECURITY.md), [docs/THREAT-MODEL.md](docs/THREAT-MODEL.md), [SECURITY.md](SECURITY.md) — controls, threat model and disclosure policy
- [docs/GITHUB.md](docs/GITHUB.md) — workflow setup and deployment configuration
- [docs/images/README.md](docs/images/README.md) — screenshot inventory and refresh steps

## License

All rights reserved. Built by Anthony Zhou (https://github.com/developer-az).
