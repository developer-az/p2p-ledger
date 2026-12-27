# Development setup

Everything you need to run, test, and ship **p2p-ledger** locally or against the hosted stack.

## Prerequisites

| Tool | Version | Used for |
|------|---------|----------|
| **Node.js** | **22+** (`assistant/package.json` `engines`) | Assistant UI, Hono BFF, Vitest |
| **npm** | 10+ (ships with Node) | `assistant` install, scripts |
| **Docker Desktop** | Current | `docker compose` — Postgres, Kafka, `ledger-service`, optional assistant image |
| **Java** | **21** | `ledger-service` (Spring Boot 4) |
| **Maven** | 3.9+ or `./mvnw` in `ledger-service/` | Ledger unit + integration tests |
| **Git** | Any recent | Clone, CI parity |

Optional:

| Tool | Purpose |
|------|---------|
| **GEMINI_API_KEY** | Primary chat ([Google AI Studio](https://aistudio.google.com/apikey)); free tier hits **429 / daily quota** quickly |
| **OPENROUTER_API_KEY** | [OpenRouter](https://openrouter.ai/keys) — set **with** `GEMINI_API_KEY` for automatic failover on 429; or `LLM_PROVIDER=openrouter` alone |
| **OPENROUTER_MODEL** | Slug from [openrouter.ai/models](https://openrouter.ai/models) — default `google/gemini-2.5-flash-lite` (older `google/gemini-2.0-flash-001` is auto-mapped) |
| **ANTHROPIC_API_KEY** | Set `LLM_PROVIDER=anthropic` instead of Gemini |
| **gh** | PRs, Actions, deployment hooks ([docs/GITHUB.md](GITHUB.md)) |
| **Terraform** | AWS SQS FIFO in `infra/aws/` (production events) |
| **k6** | Load tests in `loadtest/` |

Windows notes:

- Run Docker Desktop before `docker compose` or `npm run dev:stack`.
- Use `ledger-service\mvnw.cmd` if Maven is not on `PATH`.
- Line endings: repo uses LF; Git `core.autocrlf` as you prefer.

## Repository layout (dev focus)

```
p2p-ledger/
├── ledger-service/     # Java API (port 8080)
├── assistant/          # React terminal + Hono /api (Vite 5173 in dev)
├── docker-compose.yml  # Postgres + Kafka + ledger (+ assistant :8787)
└── docs/               # Architecture, API, screenshots
```

## Environment variables

Copy `assistant/.env.example` → `assistant/.env.local`:

```bash
cd assistant
cp .env.example .env.local
```

| Variable | Required | Description |
|----------|----------|-------------|
| `LEDGER_URL` | For live mode | Default `http://localhost:8080` when using Docker |
| `GEMINI_API_KEY` | Primary LLM | Optional if `OPENROUTER_API_KEY` is set |
| `OPENROUTER_API_KEY` | Backup / alternate LLM | Auto-failover when Gemini returns 429 |
| `LLM_PROVIDER` | No | `gemini` (default) or `anthropic` |
| `LLM_MODEL` | No | Default **`gemini-2.0-flash-lite`** (higher free-tier headroom than `flash-latest`) |
| `RESEND_API_KEY` | For password-reset email | [Resend](https://resend.com) API key. Without it (or `MAIL_FROM`), development prints the reset link to the server log and production sends nothing. |
| `MAIL_FROM` | For password-reset email | Sender on a domain verified in Resend, e.g. `Settle <no-reply@anthony-zhou.com>` |
| `APP_URL` | Recommended in production | Public origin used in emailed links, e.g. `https://ledger.anthony-zhou.com`. Falls back to the request's origin. |

Vercel production also needs `LEDGER_URL` pointing at your Render ledger URL, and `RESEND_API_KEY`, `MAIL_FROM` and `APP_URL` for password-reset emails.

### Password reset

Sign in → **Forgot password?** asks for an email and always answers the same way, whether or not an account uses it (no account enumeration; the response also takes a fixed minimum time). A known email gets a link to `/reset-password#token=…`. The token is 32 random bytes, stored only as a SHA-256 hash in `app_password_resets`, expires after 30 minutes, works once, and asking again cancels the previous link. A successful reset signs out every other session. The token lives in the URL fragment, so it never reaches server logs or `Referer` headers.

### Security headers

`src/server/security-headers.ts` is the single source: a page CSP (own scripts only, Google Fonts, no framing), HSTS, `nosniff`, `Referrer-Policy`, `X-Frame-Options: DENY`, `Permissions-Policy` and COOP. The API adds them to every response, the Node server adds them to the static site, and `vercel.json` repeats them for Vercel (a test keeps it in sync). The Vite dev server does not send the CSP.

## Run modes

### 1. Assistant only (practice ledger in memory)

No Docker. Good for UI and unit tests; **no** PostgreSQL persistence.

```bash
cd assistant && npm install
npm run dev          # from repo root, or from assistant/ — http://localhost:5173
```

### 2. Full stack (recommended for P2P + bank corridors)

PostgreSQL + Java ledger + terminal UI:

```bash
cd assistant && npm install
npm run dev:stack    # from repo root, or from assistant/ — docker compose up + Vite
```

Wait until `ledger` logs show the app healthy, then open **http://localhost:5173**.

### 3. Ledger only

```bash
docker compose up --build    # :8080 ledger, Postgres, Kafka
```

### 4. Production-like assistant image

```bash
docker compose up --build    # includes assistant on :8787 when enabled in compose
```

## Terminal workflow (local)

1. **F2 ONBOARD** — seeds Anthony/Sam/Jordan on live Postgres (`POST /api/demo`).
2. **Open wallet** — `open <handle>` or create handle; triggers **simulated bank welcome** (`POST /api/bank/welcome`: $500 deposit + inbound corridor peer).
3. **ACH IN / ACH OUT** or CMD `bank in` / `bank out` — each call spins up a **new** corridor counterparty (`payroll-*`, `vendor-*`, …), funds if needed, posts a real transfer, then they appear in **PEERS** (dormant history).
4. **F3** integrity — calls `GET /v1/ledger/integrity` on `ledger-service` (merge to `main` + Render deploy if production still shows the old banner).
5. **F4** race — parallel idempotency demo.
6. **AUDIT / MSG** — Gemini tools over your signed-in account (peers, balances, peer ledger).

## Tests & quality

```bash
# Assistant (74 tests — **no live LLM**; vitest clears API keys in test/setup.ts)
cd assistant && npm test && npm run build

# Ledger (needs Docker for integration tests)
cd ledger-service && ./mvnw verify
```

Smoke the BFF against a running ledger:

```bash
cd assistant && npm run smoke:api
```

Eval suite (**opt-in only** — consumes real API quota; never run in CI on push):

```bash
cd assistant && ALLOW_LIVE_LLM_EVAL=1 npm run eval
```

## Capturing README screenshots

The gallery in the root README comes from the app in practice mode: the landing
page signed out, then the sample household with the guided tour closed. Desktop
captures are 1440×900 at device scale factor 1, phone is 390×844 at 2×, and the
long **Imports** and **Reports** pages are full-page captures. Run an isolated
server on a free port (`cd assistant && npm run dev -- --port 5399` with
`LEDGER_URL` on a dead port and LLM keys unset) so practice data resets on
restart and Ask uses its deterministic ledger fallback.

Per-image capture steps, the file inventory and the refresh checklist live in
[`docs/images/README.md`](images/README.md).

`/ops` is signed in against a live wallet; with `npm run dev:stack`, use
**F2 ONBOARD** and capture SNAPSHOT / ACTIVITY when a terminal figure is needed.

## API references

- Assistant routes: [API.md](API.md), `assistant/openapi.yaml`
- Ledger HTTP: [ARCHITECTURE.md](ARCHITECTURE.md)
- Deploy: [GITHUB.md](GITHUB.md)


## Vercel preview accounts and email

A preview is a separate runtime configuration; it does not inherit production-only variables. Vercel previews support signup and password-reset email when configured. `NODE_ENV` is production for preview builds too, so the app correctly refuses temporary in-memory identities.

Configure an isolated preview PostgreSQL database via `DATABASE_URL` or `LEDGER_DATABASE_URL`, a preview Java deployment from this branch via `LEDGER_URL`, and matching `LEDGER_API_KEY` on both services. Add `RESEND_API_KEY` and a verified `MAIL_FROM` sender for recovery. Use the preview's HTTPS origin as `APP_URL` so emailed links do not send people into the production account store. Redeploy after changing environment variables. Do not copy production identities into a preview implicitly.

Run `npm run check:deployment -- https://YOUR_PREVIEW_HOST`. It prints availability of signup, sign-in and reset email, without using passwords or printing credentials. The command exits nonzero when signup or recovery is disconnected. Bootstrap advertises these states to the UI; a missing service disables its control and explains the sample alternative.

The configured reset path is covered with a capturing test mailer (token expiration, single use, old-session revocation, changed-password login). That is not proof of real email delivery: after configuring a sender, verify an inbox and the emailed preview origin end to end.


## Production release preflight

Before deploying the BFF, load the target environment securely and run `npm run check:release` from assistant/. The command checks nonempty database, service-key, mail and origin configuration, HTTPS URLs, service-key length, and authenticated Java workflow version 2. It prints variable names, never credentials. A variable listed in Vercel can still have an empty value; metadata alone is not proof that the service is configured. This check does not send email or create accounts.

Deploy Java first and require its authenticated capability endpoint to pass. Then deploy the BFF, check `/api/ready`, and verify a dedicated test account's signup/login, expense persistence, and a real inbox reset. A push to the feature branch only builds the preview; it does not upgrade Render. Environment edits only apply to new Vercel deployments.
