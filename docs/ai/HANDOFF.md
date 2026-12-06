# Engineering Handoff (latest)

## Session: health check + ws advisory (2026-12-06)

Owner asked to "fix" the project. Checked state: main CI green; keep-warm on 2026-12-06 got
`UP` from https://p2p-ledger.onrender.com/actuator/health and `ok` from
https://ledger.anthony-zhou.com/api/health. Real problems found:
- New high advisory GHSA-37g9-w4hg-h9qr in ws <=8.22.2 failed `npm audit` on Dependabot PRs
  #76 and #77 (and would fail main's next scheduled security run). PR #78 pins ws 8.23.1 in
  both lockfiles (contracts also via `overrides`, since ethers pins an exact ws). npm ci,
  assistant typecheck + 1040 tests, contracts 12 tests pass locally.
- GitHub throttles the keep-warm `*/10` cron to roughly every 6-8 h, so Render free sleeps
  between runs and the first visitor waits for a cold start. An external pinger fixes it.
- Open Dependabot PRs #74 (green), #76, #77 should go in after #78.

## Session: PR merges — look polish + Dependabot (2026-11-22)

Owner asked to merge PR #69 if good, plus the open Dependabot dependency upgrades. All nine
open PRs were merged into `main`; `gh pr list --state open` is now empty.

- #69 "Polish main's look" (`redesign/unrecognizable`) — CSS-only sign-in contrast, landing
  headline, type scale and hit areas. All checks green, merge state CLEAN.
- Dependabot: #60 hardhat 3.22.0 in /contracts, #61 maven-minor-patch group (2 updates) in
  /ledger-service, #62 docker/setup-buildx-action v4, #63 actions/setup-python v7,
  #64 actions/setup-java v6, #65 docker/build-push-action v7, #66 actions/checkout v7,
  #67 assistant-minor-patch group (8 updates).
- #65 and #66 first failed with "merge conflicts" in `.github/workflows/ledger-ci.yml`: the
  checkout / buildx / build-push steps sit in one block that several of these bumps edit.
  #65 was resolved locally on `resolve/dependabot-65` (kept buildx v4 from main and
  build-push-action v7 from the PR), pushed to its Dependabot branch, then merged after CI.
  Dependabot force-rebased #66 onto newer main meanwhile, so its local merge commit was
  discarded with `git reset --hard` to the rebased remote and the PR merged cleanly.
- The slow check was `native` — GraalVM native compile plus binary smoke test in `ledger-ci.yml`
  (45-minute timeout). It took 6m17s on #65 and 5m34s on #66; everything else passed in
  under two minutes. Nothing was stuck.
- Verified on `origin/main` (`1845565`): checkout@v7, setup-java@v6, setup-node@v7,
  setup-buildx-action@v4, build-push-action@v7. No code was authored, no tests run locally,
  no deploy triggered by this session. Workspace restored to `redesign/unrecognizable`, clean.

## Session: calm glass loader + Motion pass (2026-11-19/20), working tree on `main`

Owner asked for a relaxing loading screen that stays while the Render ledger wakes, an
Apple-like clean/glassy website, and Motion-based motion redesign. Implementation ran on
`@coder-hy4` (free Hy4 Flash) in two worktrees, then integrated sequentially into `main`.
Base: `0ae5a23`. No packages added (`motion@14.10.1` was already installed); no commits,
PRs, deploys or merges. Nothing is staged for commit except intent-to-add markers on the two
new files (`git add -N`) so the diff includes them.

### What shipped

- `assistant/index.html`: static `#boot-veil` (dial, name, sweeping line) painted before JS,
  scoped inline CSS for light/dark and reduced motion, and a `<noscript>` message added after
  Sol review. CSP allows inline style, not inline script; no script was added.
- `assistant/src/web/main.tsx`: `<StrictMode>` kept. `flushSync` was tried first but React dev
  logged "flushSync was called from inside a lifecycle method"; it is now a `MutationObserver`
  on `#root` that removes the veil on the first committed child, inside one animation frame.
- `assistant/src/web/app/Preloader.tsx` + new `styles/boot.css`: glass loader card, breathing
  aura, ambient ring (no fake percentage), running-step subline with the ledger wake hint,
  and the same glass material on the signed-in `.boot-card` so the 720 ms splash → wallet
  handoff reads as one wait. `LoadingSteps` and its live region are untouched.
- New `assistant/src/web/app/motion-presets.ts`; `Welcome.tsx` and `SignIn.tsx` use
  `m.*`/`useReducedMotion` with shared 360 ms soft entrances, 60 ms capped stagger, and a
  120 ms opacity-only reduced-motion path. All asserted copy, links and `class="signin-form"`
  are unchanged. Landing dial turn and scroll listener were not touched.
- `styles/tokens.css` gained `--r4`, `--ease-soft`, `--ease-out-strong`, `--dur-enter`.
  `styles/landing.css`, `signin.css`, `shell.css`, `palette.css` and the sheet/toast region of
  `components.css` got matching radius/easing, press feedback and panel-edge polish. Brief E
  added `overflow-y: auto` + `align-items: safe center` to the loader overlay after Sol found
  short-viewport clipping. Brief D added scoped `transform: none` for `:active` under reduced
  motion.

### Per-brief reports (hy4 flash legs)

| Brief | Files | Frozen checks | Result / deviations |
|---|---|---|---|
| A loader | `index.html`, `main.tsx`, `Preloader.tsx`, `tokens.css`, new `boot.css` | typecheck 0; 3 files / 18 tests passed; build 0 via `npm --prefix assistant run build` | Done. Frozen `npm exec -- vite build` was wrong (cwd at repo root, no `index.html`); command corrected in PLAN.md. Ledger: static veil, observer handoff (later revised), ambient ring, `boot.css` override layer, `.boot-card` material. |
| B surfaces | `Welcome.tsx`, `SignIn.tsx`, new `motion-presets.ts`, `landing.css`, `signin.css` | typecheck 0; 4 files / 36 tests passed; build 0 | Done. Same build-command deviation; token fallbacks applied after plan review. Ledger: one shared motion language for both public pages. |
| C chrome | `shell.css`, `palette.css`, sheet/toast region of `components.css` | typecheck 0; 4 files / 36 tests passed; build 0 | Done. CSS-only; used corrected build command. No new abstraction. |
| D reduced motion | `shell.css`, `components.css` press region | typecheck 0; 2 files / 15 tests passed; build 0 | Done. Scoped `transform: none` under reduced motion. |
| E Sol fixes | `boot.css`, `index.html` | typecheck 0; 2 files / 16 tests passed; build 0 | Done. Short-viewport scroll and `<noscript>` message. |
| F veil handoff | `main.tsx` | typecheck 0; build 0 | Done. Replaced `flushSync` with MutationObserver; ledger entry recorded above. |

### Final gate on the final tree

- `npm --prefix assistant test`: 110 files passed / 1 skipped, 1040 tests passed / 14 skipped, exit 0 (baseline identical).
- `npm --prefix assistant run typecheck`: exit 0.
- `npm --prefix assistant run build`: exit 0, 536 modules, `dist/index.html` 5.21 kB.
- `npm --prefix assistant run check:bundle`: PASS, largest 240.2 kB / 300 kB, total 606.8 kB / 700 kB.
- Browser smoke (playwright-cli, fresh session, 1280×800 and 320×700, light/dark, reduced
  motion, 640×360 loader, practice sign-in): 0 console errors, 0 warnings. Veil is present at
  commit and hands off to the React preloader on the next frame; no uncovered frame. 320 px
  has no horizontal overflow; 640×360 loader has `overflow-y: auto`, `align-items: safe
  center`, card top 20 px, scrollTop 152. Dark ground `rgb(15,16,18)`. Reduced motion reports
  opacity 1 and `transform: none`. Practice session reaches `/app/overview`.

### Reviews

- Adversarial plan review round 0: FAIL (2 high, 3 medium, 1 low); all six fixed before code
  was dispatched. Round 1: FAIL (1 high, 2 medium text-level); all three fixed.
- Sol full review: FAIL with short-viewport clipping (fixed in brief E), missing no-JS message
  (fixed in brief E), and a workflow-evidence item (this section and PLAN.md log).
- Delta re-review of briefs E/F and this handoff: PASS, no findings. Code review does not
  replace owner visual approval or authorize a merge.

### Open

- [ ] Owner visual approval of `/`, `/signin`, cold boot and the practice app. No screenshot
      loop was run; the owner is the visual reviewer.
- [x] PR #68 opened for preview: https://github.com/developer-az/p2p-ledger/pull/68
      (branch `feat/calm-glass-motion`, commit `7ad086b`). Commit and push were done only to
      create that PR. No merge or deploy has been made; ask before either.
- [ ] Worktrees `p2p-ledger-wt-a` and `p2p-ledger-wt-b` still exist with their branches;
      dev server is running on port 5173. Remove or keep only on instruction.

## Session: merges, outage fix, M3-M6 (2026-11-11 evening)

- Merged #32-#39, #40 polish, #51 pool fix, #52 mobile nav, #53 M5 Subscriptions, #54 M6 Forecast/Alerts/Reports, #55 M3 Imports, #56 M4 Rules, #57 review follow-ups, and Dependabot #41-#50. Production checked at 390 px: every sidebar page loads and the drawer stays open.
- Outage after the M2 merge: Supabase EMAXCONNSESSION. Fixed with a shared pg pool (pg-pool.ts, PG_POOL_MAX=3), Supavisor transaction mode on 6543 for *.pooler.supabase.com, and once-per-version schema DDL (schema-gate.ts, advisory lock).
- CI: workflows cancel superseded PR runs and every job has timeout-minutes. Orchestrator caps CI waits at ~9 min (memory feedback-ci-wait).
- Pi ran M3-M6 in parallel git worktrees (2-8 min each). Docker Desktop crashed twice under two parallel runs; run them one at a time on this machine.
- Open: PR #58 (read-only production smoke + landing copy says Live). The sample household in production shows ~$269k net because earlier smoke runs wrote deposits to it. Codex rejected two server-side reseed designs (cross-instance races), so #58 ships only the smoke and copy fixes. Cleaning the existing demo data needs a decision: one-time SQL reset vs a redesigned demo seed.

## Session: M2 completion (2026-11-11), branch feat/v2-m2-security (PR #39)

- CodeQL: recovery codes now use crypto.randomInt; HIBP SHA-1 alerts 1 and 2 dismissed as false positives (protocol requirement), with the user's approval.
- Tab-switch lag fixed: router.navigate awaited two rAFs inside the view-transition update callback, where rendering is paused, so every switch hit the browser's DOM-update timeout. Now flushSync commits the route inside the callback; measured 85-150 ms to next paint, no TimeoutErrors.
- Follow-ups done: atomic MFA enable; streamed export in 500-row pages with per-export cursors (Java spends route gained before/beforeId keyset params, SpendingServiceTest 10/10); login throttle and MFA challenges shared in Postgres (security-state.ts).
- 2.5 envelope encryption (envelope.ts): per-user AES-256-GCM data keys in app_data_keys, wrapped by a local KEK (DATA_KEK/DATA_KEK_ID) or AWS KMS via hand-written SigV4 (only when KMS_KEY_ARN is set; no KMS key created, so no cost); blind index; `npm run keys:rotate`; crypto-shred on account delete; notes encrypted with plaintext read-through.
- 2.2b passkeys (webauthn.ts, hand-written CBOR, attestation none, ES256/RS256): sign-in, second factor (UV), step-up; purpose-bound single-use challenges.
- Reviews: Codex medium FAIL (2 high, 2 medium) -> fixed; delta FAIL (1 high: concurrent TOTP reuse) -> conditional step claim; delta PASS. Accepted medium: a cached data key can decrypt for up to 5 s after a shred on another instance.
- Evidence: vitest 686 passed with SETTLE_TEST_DATABASE_URL (local postgres:17-alpine); tsc clean; bundle 242.5/536 kB.
- Vercel env set: MFA_ENCRYPTION_KEY and DATABASE_CA_CERT (Supabase Root 2021 CA, chain verified with openssl, valid to 2031), Production + Preview. NOT set (blocked by the permission check): DATA_KEK and DATA_KEK_ID; production refuses to encrypt notes without them.
- Later the same session: DATA_KEK/DATA_KEK_ID set in Vercel (user approved). 2.10 done: Legal.tsx privacy/terms (operator Anthony Zhou, contact via GitHub issues/advisories, template-not-legal-advice note), public/.well-known/security.txt (vercel.json SPA rewrite now skips .well-known), SECURITY.md. The existing support email on AccountAccess/GoogleSignIn was kept. 2.8 BYO keys not needed now: the user already has GEMINI_API_KEY and OPENROUTER_API_KEY set server-side; revisit in M4 if household members need their own. Passkeys not driven in a real browser (tests use real P-256/RSA keys). vitest 688 passed.

## Session: glass pass 2, M1 docs, M2 security core (2026-11-11), branches feat/v2-glass-2 (PR #37), feat/v2-m1-docs (PR #38), feat/v2-m2-security (stacked on #38)

- Glass 2: tinted glass on every coloured element, contrast >= 4.5:1, p95 frame 16.8 ms. M1: PRODUCT.md, ADRs 0001-0004, THREAT-MODEL.md (the user approved by saying "continue").
- M2 in queue mode, Pi (isoquant/deepseek-v4.1-flash-1017-fast, thinking high) writing frozen tests first, then code: 2.3b DB TLS (db-tls.ts pgConfig/pgSsl; URL ssl params stripped), 2.1 sessions (__Host-settle_session, 30 min idle / 7 day absolute, sessions list + revoke, CSRF {error:'cross_origin'}), 2.3 login backoff + HIBP k-anonymity, 2.2 TOTP + scrypt recovery codes + AES-GCM secrets + step-up, 2.6 append-only app_audit_log (trigger; purge only inside account delete), 2.4 forced RLS on money_profiles/income_logs (withUser sets app.user_id), 2.7-lite export JSON/CSV + delete behind step-up, 2.9-lite security.yml (gitleaks, npm audit, CodeQL) + dependabot.yml, zod 4.6.6. Settings Security/Data & privacy now real; MFA step on sign-in and after reset.
- Evidence: vitest 634 passed with SETTLE_TEST_DATABASE_URL on local postgres:17-alpine; tsc clean; bundle 233.5/527 kB. Look-check: MFA setup -> recovery codes -> sign-in with code -> app (screens in .verify/evidence/m2-*.png).
- Codex medium review FAIL (3 high, 2 medium valid, 1 dismissed: 409 on duplicate signup is a documented residual) -> fixed -> low delta re-review PASS.
- DEPLOY BEFORE MERGE: set DATABASE_CA_FILE or DATABASE_CA_CERT (Supabase CA) or Postgres connections fail; set MFA_ENCRYPTION_KEY (32 bytes base64) or MFA setup returns 503 in production. Cookie rename signs everyone out once.
- Follow-ups: atomic enableMfa (conditional update); streaming/paginated export; throttle + MFA challenges are per-process (move to Postgres before multi-instance); port 5199 was held by an invisible process, verify ran on VERIFY_PORT=5201; ggshield flags inline keys/IP-looking literals in tests, so generate certs at runtime.
- Pi run log: m2-*-t / m2-*-i runs 42-592 s each, all done; two BLOCKED reports were correct (test conflicts fixed by the orchestrator).

## Session: premium visual pass + frosted glass (2026-11-11), branch feat/v2-m7d-premium (PR #36, stacked on #35)
- Followed the owner's PREMIUM-VISUALS master prompt (copy in .verify/PREMIUM-VISUALS.md, gitignored). Pi audit first, then units by Pi: self-hosted Instrument Serif / IBM Plex Sans / IBM Plex Mono (OFL woff2 in assistant/public/fonts; Google Fonts and its CSP origins removed; the security-headers test was updated by the orchestrator); the guilloché dial as the landing set piece (CSS rotation of the rosette, a rAF scroll variable set on the dial only, paused off screen, static under reduced motion); View Transitions in router.navigate; one IntersectionObserver for reveals; a number ticker that cancels its frames on unmount; Insights as a ruled statement layout; a copy pass; a new og-image.png (156 kB, over the 60 kB guideline); frosted glass with a sheen on static surfaces (an owner request that overrides the old no-glass rule; DESIGN.md has a Glass section).
- Measured in Chromium: landing at 1440x900 with rough scrolling p50 16.6 / p95 16.8 ms; Insights in dark mode after the glass p50 16.6 / p95 17.0 ms; no long tasks; 0 console errors; no overflow at 390. vitest 497 passed / 1 skipped; bundle largest 216.6 kB, total 510.1 kB. Codex (medium): PASS.
- Open: the glass is subtle, and the owner may want a stronger backdrop. The sticky top bar keeps a live blur over scrolling content (measured fine).

## Session: M7c demo tour and budgets (2026-11-11), branch feat/v2-m7c-demo (PR #35)
- tour.ts (Pi wrote the tests in a separate run first; frozen) and TourRail.tsx replace DemoGuide: sample household only, auto-starts once per browser session, five steps across four routes, outlines [data-tour] targets, non-modal, focus moves to Next and returns on close. assistant/scripts/check-bundle.mjs plus a CI step (largest 300 kB, total 700 kB).
- Codex reviews now run at medium, with deltas at low, at the user's request (Codex usage at 75%). M7c review: 4 medium findings fixed. The delta flagged first-open focus, which was dismissed because the browser shows focus on Next.
- Stack: #32 → #33 → #34 → #35 → #36, none merged. The M7a ?authError edge case is still open on #33. Pi deleted the stray untracked nul file at the repo root.

## Session: M7b app shell (2026-11-11), branch feat/v2-m7b-shell (stacked on feat/v2-m7a-look)
- Delivered: `shortcuts.ts`, `palette.ts`, `density.ts` (tests first, frozen); `AppShell.tsx` sidebar (Workspace/Money/Data groups, planned-milestone tags, 56px rail via `[`, mobile drawer with focus trap), breadcrumbs, search + New transaction in the top bar, one global shortcut listener (ignores typing, open modals and handled events); `CommandPalette.tsx` (combobox/listbox, commands + transaction search) and `ShortcutSheet.tsx`; `PlannedView.tsx` for Subscriptions/Forecast/Alerts/Imports/Rules/Reports; Overview, Transactions, Insights and Ask restyled; `SettingsView.tsx` (profile, security, data & privacy with statement download + ledger integrity + /ops link, integrations with CSV import for connected accounts, categories, appearance with theme + density, balances); consumer P2P and the simulated deposit removed (`SettleUp`, `settle-overlay`, `rails`, `SimpleSheets`, `WalletTab`, `dock` deleted; ADR `docs/adr/0005-remove-consumer-p2p.md`; server routes kept). `app.css` deleted: all styles are token-only files in `styles/`, zero colour literals outside `tokens.css`.
- Tests: orchestrator trimmed `settle-up.test.ts` to server routes, deleted `aura-ui.test.ts` (dock and rails gone), added a modifier-chord case to `shortcuts.test.ts`. Final: tsc 0; vitest 63 files passed / 1 skipped, 475 passed / 1 skipped; vite build OK.
- Look-checks (verify-settle, `.verify/evidence/20261111-001426/`): every signed-in view at 1280 light/dark and 390 dark, sheets, standalone pages, landing and sign-in; no horizontal scroll, 0 console errors; keyboard flow verified in Chromium (chords, `?`, palette, `N`, Escape, modal blocking). Full-page screenshots render the sticky sidebar narrow; viewport screenshots are correct (capture artifact, not a bug).
- Codex full review (high): FAIL, 5 medium + 1 low, all verified and fixed (demo CSV control, shortcuts during modals, modified chord endings, figure strip and settings at 768px via container queries, account popover as a disclosure). Delta #1 FAIL (new modal guard matched closed `<dialog>`s, which would have disabled all shortcuts) → selector fixed; delta #2 PASS.
- Coder runs (Pi sandboxed, deepseek-v4.1-flash-1017-fast, high, all done): 7b.1 22s, 7b.2 16s, 7b.3 18s, 7b.8 53s, 7b.4 222s, 7b.5 95s, 7b.6a 143s, 7b.6b 238s, 7b.7 85s, 7b.6c 174s, fixes 52s/102s. Pi edited HANDOFF.md outside its allowlist once more (reverted).
- Brand emblem (same session): the user asked for a premium wealth symbol to replace the old mascot. Explored in `.verify/brand-lab/` (gitignored): bull heads (user: "overplayed"), engraved muse profiles on a coin/intaglio/cameo (faces not refined enough in hand-built SVG), then objects: signet ring, guilloché watch dial, wax seal. The user chose the dial. A wax seal was briefly wired in by mistake because my question listed the options in a different order than the image (memory saved: list options in on-screen order); it was removed. Shipped: `brand-dial.ts` (pure geometry, tested in `test/brand-dial.test.ts`), `BrandMark.tsx` renders it (DIAL_SMALL at <=24px), `--brand-gold` token (#a8874a light / #c8a96a dark) used only by the emblem, emblem at 72px on the landing hero, 40px in the sign-in aside, 32px on the loader; favicon and PNG icons are a champagne dial on #0f1012. Codex review (medium): PASS, one low (emblem opacity on Planned pages) fixed. vitest 479 passed / 1 skipped.
- Next: M7c (guided tour panel replaces DemoGuide; bundle/Lighthouse/accessibility budgets).

## Session: M7a look and front door (2026-11-10), branch feat/v2-m7a-look (stacked on feat/v2-m0-stabilize)
- Why: the user said the star-sky change was only a background swap and did not match the new scope. The star sky (63cc1f2) was reverted on the M0 branch (32f55c1), and M7 (PLAN.md) was pulled forward ahead of M1–M6 at the user's request, split into three stacked PRs: M7a look/front door, M7b shell, M7c demo/budgets.
- Delivered (M7a): `router.ts` (pushState/popstate, `/signin`, `/signup`, `/app/<section>`, `/app/settings/<tab>`); `styles/tokens.css` v2 tokens (neutral greys, one indigo accent, semantic state colours, 4px spacing, type scale, density, 120ms motion, Inter) with a legacy alias block in `app.css` for old screens; `docs/DESIGN.md` rewritten; `BrandMark.tsx` (blocky S with end hooks) replaces `Mascot.tsx` everywhere, plus new favicon SVG/PNGs; streaks, milestones, confetti, TiltCard/CountUp/RevealWords and playful copy removed; `SignIn.tsx` two-column sign-in/sign-up page (true trust lines only, MFA/deletion labelled "Planned · M2"); `AuthSky.tsx`, sky CSS and `motion-kit.tsx` deleted; `Welcome.tsx` rewritten as the numbered infographic landing page (pipeline diagram with Live/Partial/Planned tags, figure strip from the sample household via `landing-figures.ts`, security lines, run-it); footer restyled; Google OAuth errors now land on `/signin?authError=…`, linking failures on `/account-access?authError=google-link`, and the signed-in app toasts any `?authError`.
- Tests written first by the orchestrator and frozen by hash: router, landing-figures, signin-availability (replaces welcome-availability), landing-page; theme and google-auth tests updated for the new colours and redirect targets.
- Evidence: tsc exit 0; full vitest 61 files passed / 1 skipped, 461 passed / 1 skipped (baseline 434/1); vite build OK. Look-checks (verify-settle, practice mode) at 360/768/1280 in light and dark for `/` and `/signin`, plus the signed-in sample at 1280 light / 390 dark: no horizontal scroll, 0 console errors. Evidence in `.verify/evidence/20261110-231355/`. Lighthouse (mobile, local dev server with API, since the Vercel preview needs a Vercel login): accessibility 100, best practices 100, SEO 92 (robots.txt then added); performance trace CLS 0.00, LCP 276 ms unthrottled. The audit tool has no performance score.
- Look-check fixes: daily-spend chart clipped 26 of 56 days (now last 30), pipeline SVG hidden under 640px, figure numbers no longer wrap, sign-in spacing/disabled button/brand link, dark legacy card kept dark, mark redrawn twice so it reads as an S.
- Codex review (full, high): VERDICT FAIL, 2 high (OAuth errors hidden, landing overclaims) + 3 medium (forgot-password state across modes, footer under the mobile dock, "Payees" counted notes), all verified and fixed. Delta re-reviews (medium): #1 FAIL (linking failure still hidden; one sentence still overclaimed) → fixed; #2 FAIL (expired link cookie path) → client-side toast; #3 FAIL with one new medium: when the server session exists but the client has no saved session, `start()` strips `?authError` before `Signed` shows it (`ConsumerApp.tsx:152`). Not fixed: three review-fix rounds reached; open follow-up on the PR.
- Incident: in 7a.7 Pi's scripted deletion cut ~900 extra lines of `app.css` and restored them from a minified build. A selector diff against HEAD showed only dead selectors and minifier-normalised forms missing; the reduced-motion rule is present. The restored block is minifier-formatted until M7b moves the CSS into `styles/`.
- Coder runs (Pi sandboxed, isoquant/deepseek-v4.1-flash-1017-fast, high; all done, none hung): survey 66s; 7a.1 30s; 7a.6 14s; 7a.2 54s; 7a.3 61s; 7a.4 102s; 7a.5 196s; 7a.7 313s; fixes 78s/19s/12s/11s/32s/16s/20s. Pi edited HANDOFF.md outside its allowlist three times; each was reverted. The first survey attempt hung for 37 minutes because of an orchestrator bug (a stray `cat >` waiting on stdin before the timeout wrapper); the helper script now wraps the whole run in `timeout` and kills the container.
- Open: the `?authError` edge case above; og-image.png still shows the old product; emoji toasts in AddSheet and "streak" copy in DemoGuide (7b.6 / 7c).

## Session: M0 stabilize (2026-11-10), branch feat/v2-m0-stabilize
- 0.1 demo seeds lazily on every read path for the 3 practice ids (fixes "Patterns says log something" on cold Vercel instances). 0.2 `patternsState` none/stale/ready. 0.3 `boot-steps.ts` reducer + `boot-progress.ts` store + `LoadingSteps.tsx`; preloader and signed-in wallet loading show named steps with elapsed time and wake-retry attempts (`onWakeRetry` in api.ts). 0.4 `rate-limit-store.ts`: weighted sliding window over a shared store (Postgres `app_rate_limits`, sha256 bucket keys) with local fallback.
- Acceptance tests written by the orchestrator first and frozen by hash: demo-cross-instance, patterns-state, boot-steps, boot-progress, durable-rate-limit. None were modified by the coder.
- Evidence: tsc exit 0; full vitest 58 files passed / 1 skipped, 434 tests passed / 1 skipped (baseline 407/1); Maven baseline exit 0. Browser (verify-settle, practice mode): Patterns renders charts for the sample household at 390/1024, light and dark, no console errors, no horizontal scroll; loader steps present in the ARIA snapshot. Evidence in .verify/evidence/20261110-185928. A real cold-start loader screenshot still needs a deployed preview.
- Coder runs (Pi, sandboxed, isoquant/deepseek-v4.1-flash-1017-fast, high): 0.1 22s done; 0.2 38s done; 0.3a 25s done; 0.3b 210s done; 0.4 94s done (it also edited HANDOFF.md outside its allowlist; reverted).
- Codex review (full, high): VERDICT FAIL with 1 high (per-instance fallback in rate-limit-store) and 1 medium (no onFallback wired). Both verified and dismissed as documented trade-offs (PLAN.md 0.3/0.4, DO-NOT-FLAG). Delta re-review (medium effort): VERDICT PASS. It upheld the rate-limit dismissal; the onFallback finding is still valid as medium (bootstrap waits on readiness with no fetch timeout, so the signed-out preloader can stall). Open follow-up on PR #32.
- Lint: no lint script exists in assistant/; strict tsc used instead.

## Session: Settle v2 rescope plan (2026-11-10)
- Wrote a new PLAN.md (replaces the theme/Patterns plan; its step 5 proof is carried into M0 as 0.5). Rescope: a self-hosted transaction intelligence platform (statement ingestion pipeline, merchant resolution + private logo proxy, SubscriptionRadar port, anomaly reason codes, Monte Carlo cash-flow forecast, MFA/RLS/envelope encryption/crypto-shredding, Notion-style keyboard-first UI, consumer P2P and play money removed). 10 milestones, one PR each.
- Root cause of the "Patterns says log something" demo report: `POST /demo/practice` seeds in-memory stores on one Vercel instance; a later GET on a cold instance sees no logs. Fix is step 0.1 (lazy deterministic seeding on read). `rate-limit.ts` has the same per-instance flaw (step 0.4).
- No code changed and no coder runs. Pending user decisions are listed at the bottom of PLAN.md (worker language, cloud split, bank sync, gamification, operator legal name).

## Session: theme toggle (step 1) + pattern insight maths (step 2), coder sandboxed (2026-11-09)
- Step 1 (theme toggle): `theme.ts` + `test/theme.test.ts` (Pi), dark CSS blocks also keyed on `data-theme` (Pi), top-bar `.theme-toggle` button and pre-paint `public/theme-init.js` (Codex, escalated after two Pi hangs). The pre-paint script is a same-origin file because the CSP is `script-src 'self'`.
- Step 2 (insight maths): `src/web/app/pattern-insights.ts` (`cumulativeMonth`, `rollingAverage`, `categoryMovers`, `peakWeekday`, `buildActions`). Tests were written first by Pi in a separate brief (2a) and frozen by hash. The implementation (2b) passed them without touching them.
- Evidence: host `tsc --noEmit` exit 0; `vitest run test/pattern-insights.test.ts test/spending-patterns.test.ts test/money-insights.test.ts test/theme.test.ts` 50/50 passed. Baseline before step 2 was 27/27 (no pre-existing failures).
- Change control: on 2026-11-09 the coder moved into Docker (`pi-sandbox:1.4.0` from `~/.claude/pi-sandbox/`, Pi 1.4.0, model slug `isoquant/deepseek-v4.1-flash-1017-fast`, `--thinking high`, stdin closed). Volumes `pi-nm-p2p-ledger-assistant` / `pi-nm-p2p-ledger-contracts` hold Linux node_modules. Regression check: the same survey brief ran sandboxed (18s, then 25s with volumes; tsc + vitest green in the container) and on the host (20s); host node_modules, lockfiles and git status were unchanged.
- Coder run log (duration, outcome):
  - Pi, step 1 full brief: ~15 min, hung (killed by timeout, no changes).
  - Pi, 1a (theme.ts + tests): a few min, done.
  - Pi, 1b (CSS), first run: ~9 min, hung (stopped).
  - Pi, 1b (CSS), rerun: 8 min, hung after the edit was done (timeout exit 124).
  - Pi, 1c (button + script): 7 min, hung (no changes); escalated.
  - Codex, 1c: done.
  - Codex, CSP fix, first run: 7 min, hung on open stdin.
  - Codex, CSP fix, rerun with `</dev/null`: done, then hit the usage limit.
  - Pi sandboxed, 2a (tests): 84s, done.
  - Pi sandboxed, 2b (impl): 27s, done.
  - The hangs stopped once stdin was closed on every invocation.
- INTERIM review (2026-11-09, step 2 diff, GLM-5.3-Flash `isoquant/glm-5.3-flash` via sandboxed Pi, 26s): VERDICT: PASS, 3 low findings, all dismissed in the verify stage (a `window` parameter that shadows the DOM global; an undocumented `Math.max(1, window)` clamp; no zero-spend `rollingAverage` test, though the maths covers it). The scope gate showed no files changed and the frozen test hash was intact. Orchestrator found one issue the reviewer missed: action copy says "last month", but the data is the previous 30 days (`spendPrev30dMinor`, category `prevTotalMinor`). Waiting on the user. This interim review does NOT satisfy the review gate.
- Wording fix (before step 3): the action copy now says "the previous 30 days" instead of "last month" (rising category, month pace, and the already-over case), matching the data (`spendPrev30dMinor`, `prevTotalMinor`). Tests were updated first and re-frozen (Pi, 14s), then the code (Pi, 17s); 23/23.
- Step 3 (charts): `chart-geometry.ts` (niceMax/scaleX/scaleY/linePath/areaPath), with tests written first and frozen (Pi 24s), then the code (Pi 24s). `pattern-charts.tsx` `MonthPaceChart` (cumulative area + line, dashed projection to month end, previous-30-days reference, today dot) goes in the "This month" card; `DailyTrendChart` (30 daily bars, 7-day average line, focusable days with a live readout) is a new "Day by day" card (Pi 33s). Fix round 1 (Pi 49s), after a browser check showed: near-invisible bars, the trend chart ~430px tall on desktop, no visible active bar on $0 days, ISO dates in labels.
- Step 3 evidence: host tsc 0; pattern-insights + chart-geometry 51/51. Browser check (verify-settle, practice mode, `.verify/evidence/20261109-151634/`): both charts render at 390 and 1024px in light and dark, the toggle cycles System/Light/Dark, `scrollWidth === clientWidth` at both widths, keyboard focus on a day updates the readout, and the console shows 0 errors.
- Step 4: `CategoryMoversChart` (diverging up/down bars, "What changed") replaces the donut in "Where it went"; peak-weekday highlight + hint; calendar legend shows $0 and the max day; new "Try this week" card (`buildActions`, up to 3 with "Save ~$X"). Pi: 4a 40s, 4b 34s (Pi caught a conditional-hook problem in my brief and moved the early return below the hook).
- Guard rules (found in the browser: suggestions told the demo user to "save" $1,450 of rent): `buildActions` skips housing and categories with no previous-30-day baseline; skips the weekday and month-pace suggestions when one day makes up at least half of that weekday's total or the month's spend so far. All test-first and frozen (Pi 28s+45s, 17s+23s).
- INTERIM review (GLM-5.3-Flash, whole task, 74s): VERDICT: PASS with 1 medium + 4 low findings, all verified real and fixed. The trend chart became a single `role="slider"` (arrow/Home/End keys, pointer scrub) instead of 30 tiny tab stops; selection is stored by date; one shared `habitPeak()` for the weekday card and suggestions (tests first); matching minus glyph; keep-in-sync comments for theme-init.js. Pi: F1 64s, F2 12s, F3 37s. INTERIM delta re-review (GLM, 13s): VERDICT: PASS, 1 info note dismissed (hover scrubs the readout, as intended). The scope gate showed no files changed on every review run.
- Final local gates: tsc 0; full suite 407 passed / 1 skipped; vite build OK. Browser evidence: `.verify/evidence/step4/` and `20261109-154943/`.
- Open: Codex usage limit resets 2026-11-10 11:07; the real Codex review is pending and the PR stays unmerged until it passes. Steps 1-4 are delivered to PR #31. Steps 3–5 not started. Not committed.

## Session: review gate for the Settle Up work, two fixes (2026-11-09)
- Ran PLAN.md step 4. The full Codex review (high) returned FAIL. Two findings were fixed, both coded by Pi:
  - High: the pay route answers 200 when a transfer is REJECTED, and the UI showed "Paid" and removed the card. Added exported `assertPaid()` in `SettleUp.tsx`: success only when `request.status === 'PAID'`, otherwise it throws with `declineExplanation`, then `rejectionReason`, then a default message. `PayRequestResult.transfer` is now optional in `api.ts`, because a repeated pay on an already-paid demo request returns only `{ request }`. Added 4 tests in `test/settle-up.test.ts`.
  - Medium: added `.app .settle-home .card-head .btn` to the under-640px 44px rule in `app.css`.
- Evidence: `npx tsc --noEmit` exit 0; full suite 317 passed / 1 skipped; `npx vite build` OK. Codex delta re-review (medium) of the fix diff: VERDICT: PASS.
- Open, waiting on the user: (a) Ask & split requests, and resolutions of the seeded demo requests, live only in one serverless instance's memory; a shared store (e.g. a KV free tier) would fix this. (b) Pay sends money on the first tap, while Decline confirms first; does Pay need an inline confirm? (c) `ConsumerApp.tsx` still opens the sheet on `ask` from the Today card.
- Not committed.

## Session: Settle Up redesign — balance header, person-first request cards, segmented tabs (2026-11-09)
- Scope was layout, hierarchy, interaction and styling only; every API call, overlay/session call and error path is unchanged. Files touched: `assistant/src/web/app/SettleUp.tsx`, the Settle Up block in `app.css` (between the `Settle Up: …` and `Legacy bits …` markers), and nothing else. `test/settle-up.test.ts` needed no edit — it asserts on the server routes and the session overlay, not on markup.
- `SettleUpSheet` now has a segmented control: one track (`.settle-tabs`), one absolutely positioned `.settle-tabs-thumb` that slides with `transform: translateX(100%)` driven by `[data-active]`, `role="tablist"`/`role="tab"`/`aria-selected`/`aria-controls` plus a `settle-tab-count` badge on Settle when requests are pending. Panels carry `role="tabpanel"` (the ask panel's role sits on a wrapper so the `<form>` keeps its own semantics).
- New `BalanceSummary`: two tiles (`You owe` coral, `Owed to you` lime, `--display` for the amounts, request counts via `plural`) and a `.settle-splitbar` whose segments are only rendered when their share is non-zero, so a zero side no longer paints a 5px sliver. All-square renders `Mascot size={56}` (44 in the compact home card) plus "All square. Nobody owes anybody." in a `role="status"` region. Used by both the Settle tab and `NeedsYouCard`.
- New `RequestCard` replaced the flat `.request-row`: Avatar + name (`h4`) + memo + relative age (`ageLabel`, new local helper: just now / N min / N h / yesterday / N days / weeks / months / years), amount right-aligned in the display face, direction chip (`You owe` / `Owes you`), and a `data-direction` left border. Actions: `Pay {amount}` primary (spinner + "Paying…" while in flight, its own buttons disabled, every other card still usable), Decline/Cancel open an inline `settle-confirm` ("Decline Jordan's $60.00 request?" Confirm / Keep) instead of `window.confirm`. Owed cards open the existing `SETTLE_RAILS` picker ("Record payment") and show the rail badge while the card exits. Every button carries an aria-label with person + amount.
- `useRequestActions` gained `announce` and dispatches `settle:requests-changed` after a successful action (sheet only); `NeedsYouCard` listens and reloads, so the Today card no longer keeps stale totals after you pay inside the sheet. Success path: `rememberResolved` → mark `is-leaving` → wait `EXIT_MS` (220ms, 0 under `prefers-reduced-motion`) → hide → refresh → toast ("Paid Jordan $60.00", "Declined Jordan's request", "Recorded Sam paid $35.00 via Zelle"). Failures still set the inline error and the bad toast.
- Ask & split: person picker is a grid of selectable cards (Avatar + name + check, `aria-pressed`), the amount field reuses `.amount-input` at a larger size, `$10/$20/$50` chips, and a live `settle-preview` list built from the existing `splitShares`. The Ask button reads "Ask Sam for $20.00" for one person and "Split $60.00 with 2 people" for several; its disabled state is `--muted` on `--surface-3` at `opacity: 1` (~5.2:1 in light) rather than grey-on-grey.
- `NeedsYouCard` is now balance tiles + the top two `RequestCard`s (compact) + "Open Settle Up", and keeps the lede when nothing is pending. Settle tab also lists "Recently settled" with rail badges.
- CSS: `.request-row*`, `.request-copy/amount/actions` and `.chip-person` are gone (no markup referenced them); `.rail-badge` and `.chip-sm` kept. Added card enter/exit keyframes, spinner keyframe, 44px targets under 640px everywhere in a card (including quick chips), two-column card actions from 560px with a 190px primary, tighter type under 400px, and a `prefers-reduced-motion` block that kills every animation and transition and keeps leaving cards at `opacity: 0`.
- Verified in a browser at 390/360/1024px in light and dark: no horizontal scroll (`scrollWidth === clientWidth`), 44px tabs/chips, 68px amount field, pay → spinner → collapse → toast "Paid Sam $18.50", decline → inline confirm → toast + card removed, rail record → "All square" in the sheet and in the Today card, and reduced motion removes the exit animation.
- Validation from assistant/: `npx tsc --noEmit` exit 0; `npx vitest run test/settle-up.test.ts` 8 passed; `npx vite build` succeeded. No new dependencies. Not committed.
- One follow-up left out of scope: `ConsumerApp.tsx` still opens the sheet on `ask` from the Today card (`settleUp: () => openSettle('ask')`). It would read better as `openSettle('settle')` now that the card shows the balance and requests, but that file was outside this task's edit list.

## Session: demo Settle Up pay/decline/record across serverless instances (2026-11-09)
- Root cause (PLAN.md step 2): `seedPracticeRequests()` in `app.ts` seeded three practice requests with `randomUUID()` into the per-instance `InMemoryPaymentRequestStore`. Vercel sent `GET /requests` and `POST /requests/:id/pay|decline` to different instances, so the id was unknown (404 "Request not found"), and a later list from a cold instance served a paid row as PENDING again.
- `payment-requests.ts`: `NewPaymentRequest` gained optional `id?: string`; `InMemoryPaymentRequestStore.create()` uses `input.id ?? randomUUID()`. It is the only store implementation, so nothing else needed a change.
- `app.ts`: exported `PRACTICE_REQUEST_GROCERIES` / `_UTILITIES` / `_PARKING` (`…01111111-1111-7111-8111-11111111130{1,2,3}`) with a `PRACTICE_REQUEST_IDS` set. Seeding now loops the three fixed ids and skips any id already in the store (a PAID or DECLINED row is never recreated as PENDING); the cached promise resets on failure so a seed error is not permanent. `POST /requests/:id/pay`, `/decline` (and `/cancel`, same handler) and `/settle` call `seedPracticeRequests()` before `findRequest` when the id is a seeded id or the body `accountId` is a practice account.
- Idempotent resolution: a second pay on a seeded practice row returns 200 with the row and starts no transfer; a second decline/cancel or a second rail record on a seeded row returns 200. User-created requests between practice accounts keep the old 409 conflict path (covered by a test).
- New `src/web/app/settle-overlay.ts`: `rememberResolved(accountId, id, { status, settledVia })` writes a per-account sessionStorage map (`settle:resolved:<accountId>`, wrapped in try/catch), `applyResolvedOverlay(accountId, rows)` repaints a remembered status over a row another instance still serves as PENDING, and both are no-ops for non-practice accounts (ids from `practice-fixture.ts`). `SettleUp.tsx`: `useRequests` wraps `api.requests` in the overlay; both `act()` helpers remember the resolution after a successful pay / decline / record rail / cancel, and the sheet's `act()` now toasts the failure message with tone `bad` (it already showed it inline). No visual changes.
- Tests added: `test/payment-requests.test.ts` "practice requests on a fresh serverless instance" (5): pay utilities on an instance that never listed it (balances move), second pay 200 with no extra money, double decline 200 on parking, rail record from a fresh instance, and 409 still applies to a user-created declined ask. The existing list test now matches its Dinner ask by memo because the practice account always gets the seeded rows. `test/settle-up.test.ts` "practice request session overlay" (3): PAID/rail painted over a PENDING row without mutating input, unknown ids stay PENDING and live accounts are ignored, throwing storage is swallowed.
- Validation from assistant/: `npx tsc --noEmit` exit 0; `npx vitest run test/app.test.ts test/payment-requests.test.ts test/settle-up.test.ts` 39 passed (3 files). Full suite not run, per instructions. No new dependencies. Not committed.

## Session: profile chip + menu contrast in dark mode (2026-11-09)
- Root cause: `.app .wallet-chip` in `app.css` had `background: rgb(255 255 255 / 80%)` and a `rgb(17 23 38 / 10%)` border while its label uses `--ink`, which the dark token block flips to `#f2f1ec` — white text on a light grey pill.
- `.app .wallet-chip` is now token-only: `background: color-mix(in srgb, var(--surface) 82%, transparent)`, `color: var(--ink)`, `border: 1px solid var(--line-strong)`; avatar ring `color-mix(in srgb, var(--ink) 10%, transparent)`. Hover: `background: var(--surface-2)` + border `color-mix(in srgb, var(--ink) 22%, transparent)` + `var(--shadow)`. Open `[aria-expanded="true"]`: `var(--surface-2)` fill, border `color-mix(in srgb, var(--ink) 30%, transparent)`. `:focus-visible` keeps the 2px `var(--ink)` outline at 2px offset and now uses the same 22% ink border. Ink on surface/surface-2 is ~16:1 in light and ~14:1 in dark, above the 4.5:1 requirement.
- `.app .menu` gained an explicit `color: var(--ink)`; rows, `.menu-label`, `.menu-email`, the `hr` and the hover wash were already token-only, so the panel now reads correctly in both schemes with no change to the light look. Added a tightened `:focus-visible` for menu buttons/links (2px ink ring, offset -2px) so the row ring does not spill outside the 8px panel padding.
- `.app .topbar` glass is now token-mixed instead of hardcoded white: `background: color-mix(in srgb, var(--surface) 72%, transparent)`, border `color-mix(in srgb, var(--ink) 8%, transparent)`, shadow `0 8px 30px -18px color-mix(in srgb, var(--ink) 35%, transparent)`. Deleted the dark-only override block (`rgb(14 20 38 / 72%)`), since the dark token block already swaps `--surface`/`--ink`. Blur/saturate, height, z-index and stickiness unchanged.
- CSS only; no markup, handler, dependency or test change. Validation from assistant/: `npx tsc --noEmit` exit 0; `npx vite build` succeeded (492 modules). Not committed.

## Session: sign-up readiness keeps polling past 45s (2026-11-09)
- New `assistant/src/web/app/readiness-poll.ts`: `readinessPollDelays()` returns a fresh copy of `[5000, 10000, 15000, 20000, 30000 ×8]` (12 gaps, 290000ms total, ~4m50s) and `READINESS_POLL_CAP_MS` is that sum, computed by `reduce` so the constant can never drift from the schedule. These are gaps between probes, not absolute offsets.
- `ConsumerApp.tsx` readiness effect only: the three one-shot timers at 5s/20s/45s are replaced by a sequential poll. Each gap is armed with `setTimeout` only after the previous `api.bootstrap()` settled, so there is never more than one request in flight. It stops when `next.identity?.signupAvailable` is true, when the schedule runs out, or on unmount; `bootstrap()` rejections are swallowed and the next gap still runs. `document.visibilityState === 'hidden'` re-arms the same gap instead of probing, so a background tab waits rather than hammering the API.
- New guard rail: the effect returns early unless `boot.identity.persistent` is true. A production deployment without persistent identity can never open sign-up, so polling it for five minutes was pure waste. Effect deps are `boot?.identity?.persistent` and `boot?.identity?.signupAvailable`; a probe that sets `boot` without flipping either flag does not restart the chain.
- New `assistant/test/readiness-poll.test.ts` (5 tests): schedule is ascending-or-equal, every gap >= 5000, total within 240000-360000, `READINESS_POLL_CAP_MS === sum(delays)`, and `readinessPollDelays()` hands out an independent copy.
- Validation from assistant/: `npx tsc --noEmit` exit 0; `npx vitest run test/readiness-poll.test.ts` 5 passed (full suite not run, per instructions). No new dependencies. Not committed.

## Session: screenshot polish — blush, mobile menu CTA, footer seam (2026-11-09)
- `Mascot.tsx` blush only: `mascot-blush-<uid>` is now a three-stop pink radial — `#ff7c9c` @0% (opacity 0.85), `#ff9db4` @55% (0.45), `#ff9db4` @100% (0). It used to read muddy orange because a translucent peach was painted straight onto the lime body; the pink core now holds hue over the green. Shapes, positions and every other paint server untouched.
- `app.css` `.mascot-blush`: default opacity 0.8 (was 0.75), `.is-warm` stays 1, so hover/shy/pet still doubles the blush strength.
- Mobile menu CTA (`Welcome.tsx` markup unchanged, the bug was CSS): `.app .w-mobile-menu button { background: none; border: 0 }` (0,2,1) outranked the base `.app .w-nav-cta` (0,2,0), so "Create account" rendered as plain centred text. `.app .w-mobile-menu .w-nav-cta` (0,3,0) now sets `width: 100%`, `height: 48px` (plus min-height), `border-radius: 999px`, `background: var(--lime)`, `color: #0e0e10`, weight 650, `margin-top: 8px`. Its `::before` is the 1px `rgb(17 23 38 / 8%)` divider at `top: -5px` (sits in the 8px margin + 2px flex gap, so no extra height). Added `:disabled` (keeps the lime, 0.5 opacity) and `:focus-visible` (outline-offset 3px) so the panel's inset ring does not clip the pill.
- Footer seam: `.app .site-footer-full` is `position: relative` and gains a `::before` veil — `bottom: 100%`, `left/right: 0`, `height: 48px`, `pointer-events: none`, `linear-gradient(180deg, transparent, #13203d)`. It sits above the band so it adds no gap, no extra width (no horizontal scroll) and covers no footer content; the white cloud floor of `.sky` fades into the ink instead of cutting a hard line. `SiteFooter.tsx` needed no change.
- Validation from assistant/: `npx tsc --noEmit` exit 0; `npx vitest run` 252 passed, 1 optional PostgreSQL test skipped (49 files passed, 1 skipped); `npx vite build` succeeded. Not committed.

## Session: signed-in chrome and loading states matched to the landing (2026-11-09)
- `ConsumerApp.tsx` `Brand` only: `Mascot size={30}` → `size={28}`; markup, handlers and routing untouched. `.app .brand` / `.app .brand-word` in `app.css` now carry the landing `.w-logo` typography (display face, weight 750, 1.5rem, −0.055em, 85% width) with a 44px min-height and a focus-visible ring.
- `.app .topbar` is `sticky top 0 / z-index 50` with the scrolled-landing glass: `rgb(255 255 255 / 68%)`, `saturate(160%) blur(16px)` (plus the `-webkit-` twin), 1px `rgb(17 23 38 / 8%)` bottom border, `0 8px 30px -18px rgb(17 23 38 / 35%)`. `.app .topbar-inner` is 62px tall, 1180px max-width, `padding-inline: clamp(16px, 4vw, 32px)`; the two older duplicated `.app .topbar` background blocks were removed and only a `prefers-color-scheme: dark` override (`rgb(14 20 38 / 72%)`, white 8% border) remains so ink text stays legible on the dusk palette.
- `.app .wallet-chip`: pill with 1px `rgb(17 23 38 / 10%)` border, `rgb(255 255 255 / 80%)` fill, 40px min-height, hover border `rgb(17 23 38 / 20%)` plus shadow, explicit focus-visible ring. `.app .demo-pill` got the same focus ring. Under 900px every topbar control (brand link, demo pill, wallet chip) is a 44px-tall tap target.
- `Preloader.tsx`: Mascot 96, copy stays "settle", sub-line is "Getting your ledger ready…", and a new `.app-preloader-bar` (120×3px, `rgb(17 23 38 / 8%)` track, lime `i` sliding via `@keyframes preloader-bar` 1.2s ease-in-out infinite) sits under the copy; under `prefers-reduced-motion` the bar holds still at 40% width.
- `AskTab.tsx`: assistant bubbles use `<Mascot size={30} track={false} idle={false} mood="calm" />` instead of the ✦ glyph, `.app .chat-avatar` is now a 34px circle (white `var(--surface)`, 1px `var(--line)`, `overflow: hidden`, grid-centred mascot). Busy row reads "Settle is reading your records…" with `<Mascot size={22} mood="happy" />` in place of the marque "S"; `.chat-status` / `.chat-status-bars` finally have layout CSS (the bars had none) and the bar animation is disabled under reduced motion.
- No data logic, menu items, handlers or dependencies touched. Not committed.
- Validation from assistant/: `npx tsc --noEmit` exit 0; `npx vitest run` 252 passed, 1 optional PostgreSQL test skipped (49 files passed, 1 skipped); `npx vite build` succeeded.

## Session: multi-column site footer (2026-11-09)
- New `assistant/src/web/app/SiteFooter.tsx`: `SiteFooter({ boot, session, variant })`, `variant: 'full' | 'compact'`. `full` is the evening-ink band (`linear-gradient(180deg, #13203d, #0c1428)`, text `rgb(255 255 255 / 72%)`) inside a 1200px container padded `72px clamp(16px,4vw,40px) 32px`. Grid: brand (1.4fr, Mascot 36 + white `settle` wordmark in `.w-logo` typography, pitch line, status pill that is lime when `boot.live`, `#f5b83b` otherwise, and hidden when `boot` is null) plus Product / Resources / Legal columns; 4 columns at >=980px, 2 at 600-979px, 1 below. Bottom bar: 1px 10%-white top border, `margin-top: 56px`, `padding-top: 24px`, the copyright line left and the "not a bank" line right at 0.82rem / 55% white.
- Landing anchors get a `/` prefix on legal pages (`anchorPrefix()` reads `window.location.pathname`), so `/privacy` links to `/#how` while `/` keeps a bare `#how`. `#account` did not exist: `Welcome.tsx` now renders `<span id="account" className="sky-anchor" />` just above `AuthSky`, and `#own-wallet` stays put because Google and reset links already point at it. `.app .sky-anchor` is zero-height with `scroll-margin-top: 88px`.
- `compact` is the signed-in bar (sample household included): 1180px centered, 1px `var(--line)` top border, 0.82rem muted, no uppercase, status sentence left and Account access / Console / Privacy / Terms right. `padding-bottom: 116px` under 900px so the floating dock never covers it.
- `ConsumerApp.tsx` renders `<SiteFooter variant={session && boot ? 'compact' : 'full'} …>` in place of the old one-line `<footer className="footer">`; `Legal.tsx` renders `<SiteFooter variant="full" boot={null} session={null} />` outside its narrow `main`. Removed all four `.app .footer` blocks from `app.css` (base rule, mono tweak, cloud-floor overrides, `.main-welcome + .footer` backgrounds) and added the `.site-footer*` rules in their place. No new dependencies, no commit.
- Validation from assistant/: `npx tsc --noEmit` exit 0; `npx vitest run` 252 passed, 1 optional PostgreSQL test skipped (49 files passed, 1 skipped); `npx vite build` succeeded.

## Session: Settle mascot soft-3D pass (2026-11-08)
- `Mascot.tsx`: per-instance `useId()` uid (colons stripped) names every paint server (`mascot-body-<uid>`, `-ao-`, `-rim-`, `-spec-`, `-eye-`, `-mouth-`, `-blush-`, `-hand-`, `-foot-`, `-leaf-`, `-contact-`); all live in one `<defs>` at the top of the SVG so many Settles on a page do not collide.
- Body: radial gradient (38%/30%, r 75%) #f4ffb8 → #d4fb4c → #a8e01e → #5f9a0c, rim stroke rgb(46 82 6/55%) at 1.2 instead of the 2.6 black outline. Then two extra copies of the body path: ambient occlusion (radial from 50%/95%, rgb(40 70 0/35%) to transparent at 60%) and a rim light (linear white 70% → transparent at 40%, stroke 2.2). Specular sheen replaces `.mascot-shine`: soft ellipse at (34,27) r 11/6.5 rotated −28° on the spec gradient plus a 2.2px glint at (30,24).
- Face: eyes on a #3a3f4a → #0b0d12 radial, two 1.6 glints kept plus a 0.9 counter-glint; lids/brows/mouth stroke #1d2a08 at 2.6; open (party) mouth fills a #3b1220 → #7a2a3d linear with a #ff7a93 tongue ellipse at the bottom; blush is a soft #ff8fa3 radial (70% → transparent) at rx 6.5 / ry 3.8.
- Limbs and sprout: hands on #d8fb6a → #7fb514, feet on #c3ef3c → #5f9a0c, both with the thin rim; stem #3f6e12 at 2.4; leaves on a #b5f07c → #4fae3a linear with a white-45% vein per leaf and a rgb(30 70 20/50%) rim.
- Contact shadow: rgb(20 30 10/28%) ellipse at cy 96 through an feGaussianBlur(2.2) filter (x −50%, width 200%).
- Depth: the SVG sits in a plain `span.mascot-tilt` (perspective 600px, inline-block, line-height 0) around `m.span.mascot-tilt-inner` (same inline-block shell, shrink-wrapped so the responsive `.mascot { width/height }` media rules still control the size). The inner span binds two springs (stiffness 120, damping 14) to rotateY = dx-ratio·14° and rotateX = −dy-ratio·10°, fed by the same pointer/`lookAt` tracking; the tilt is skipped and reset to 0 when `track` is false or reduced motion is on. Hop/cheer/squash/`mascot-breathe` stay on the inner `m.svg`, so the act animations are untouched.
- `size < 40` (the 30px nav logo) skips the AO layer, the rim light and the blush; the volume gradient, sheen and thin rim keep it readable.
- `app.css`: dropped the flat `fill`/thick `stroke` declarations for body, shine, eye, mouth, blush, hand, foot, leaf; mouth/lid/brow strokes are #1d2a08 at 2.6 and `fill: none` now applies only to `.mascot-mouth:not(.is-open)` so the party mouth keeps its gradient. Added `.mascot-tilt`, `.mascot-tilt-inner`, `.mascot-vein`, `.mascot-glint-dim`; `.mascot-shadow` now only sets `pointer-events: none` (its paint is the SVG attribute). Breathe/sprout/z/shake classes and keyframes unchanged.
- Exported API untouched (`Mascot`, `MascotMood`, `mascotMood`, every prop, the `mascot-btn` wrapper). No new dependencies, no images, no WebGL. Nothing committed.
- Validation from assistant/: `npx tsc --noEmit` exit 0; `npx vitest run` 252 passed, 1 optional PostgreSQL test skipped (49 files passed, 1 skipped); `npx vite build` succeeded.

## Session: mascot renamed from Pip to Settle (2026-11-08)
- `git mv assistant/src/web/app/Pip.tsx assistant/src/web/app/Mascot.tsx`. Exports: `Pip` → `Mascot`, `PipMood` → `MascotMood`, `pipMood` → `mascotMood`; `pipLine` in Home.tsx → `mascotLine`. All eight importers updated (AddSheet, AskTab, AuthSky, ConsumerApp, Home, Preloader, WalletTab, Welcome).
- CSS in app.css: every `pip*` class and keyframe renamed to `mascot*` (`pip-body` → `mascot-body`, `w-pip-perch` → `w-mascot-perch`, `sky-pip-float` → `sky-mascot-float`, `@keyframes pip-z` → `mascot-z`, etc.) and the matching TSX className strings renamed with them. styles.css only had unrelated `pipeline-*` rules and was left alone.
- Copy now says "Settle": landing lede ("Settle, your pocket-sized money buddy, keeps the streak honest"), tape item "Settle keeps watch", name field "What should we call you?", aria labels "Settle is happy / covering its eyes / …", Home empty state and setup heading, Welcome step 02, plus code comments.
- Pure rename: no SVG geometry, colour, timing, layout or server code touched. No new dependencies, no commit.
- Validation from assistant/: `npx tsc --noEmit` exit 0; `npx vitest run` 252 passed, 1 optional PostgreSQL test skipped (49 files passed, 1 skipped); `npx vite build` succeeded. Case-insensitive grep for "pip" under assistant/src/web and assistant/test returns only the unrelated `.pipeline-stage-canvas` / `.pipeline-proof` rules in styles.css.

## Session: LLM provider chain now falls through to a working model (2026-11-08)
- Problem: with LLM_PROVIDER=openrouter and OPENROUTER_MODEL=google/gemini-2.5-flash-lite, every OpenRouter call returned HTTP 404 (no endpoints matching guardrail/data policy). 404 was not an outage, so the chat route degraded to the deterministic ledger answer and the configured GEMINI_API_KEY was never tried.
- retry.ts: added isModelMissing (status 404 or no-endpoints/guardrail/data-policy/model-not-found/NOT_FOUND patterns) and isProviderUnavailable (isModelOutage || isModelMissing). isModelOutage untouched.
- openrouter-models.ts: added OPENROUTER_FALLBACK_MODELS (lite, 2.5-flash, gpt-4o-mini, llama-3.3-70b) and openRouterModelCandidates(configured, env) which dedupes the configured slug with either OPENROUTER_FALLBACK_MODELS env or the defaults. openRouterFallbackModel still exported, now derived from that list.
- openrouter.ts: complete() walks the candidate list on a missing/guardrail model, records the answering slug in lastModel, and rethrows the last error (with status) when candidates run out. 429/5xx single-retry path unchanged; a plain 400 still throws immediately.
- gemini.ts: default model is gemini-2.5-flash-lite; a 404/NOT_FOUND switches activeModel to gemini-flash-lite-latest for one retry. readonly model still reports the configured id; lastModel reports the answering id.
- fallback-chain.ts: falls through on isProviderUnavailable and exposes lastProviderName. index.ts: LLM_PROVIDER=openrouter with a trimmed GEMINI_API_KEY builds FallbackChainProvider(openrouter, gemini); without it, a bare OpenRouterProvider. agent.ts: route comes from lastProviderName when the provider is a chain, else provider.name.
- Tests: +9 (provider-env chain/no-Gemini, fallback-chain 404 guardrail + lastProviderName, new test/openrouter.test.ts with stubbed fetch walking candidates, retry isProviderUnavailable, agent route=gemini from a chain secondary). Updated one old assertion in provider-env.test.ts: Gemini's default model changed from the retired gemini-2.0-flash-lite to gemini-2.5-flash-lite.
- Validation from assistant/: npx tsc --noEmit clean; npx vitest run 231 passed, 1 optional PostgreSQL test skipped (baseline 222/1). No network calls added; no new dependencies; no commit.

## Session: main redesign integrated with Google auth and contrast fixes (2026-11-08)
- Pulled origin/main (140ace3) into fix/verify-render-rollout; resolved Welcome, CSS and handoff conflicts retaining Sky redesign and existing Google OIDC/backend, consent, account access and policy routes. Restored Google entry inside the Sky account form; preserved owner .gitignore edit.
- Scoped daytime hero/auth tokens to their light surfaces even in dark mode; stopped hero fading into dark ground under dark text. Improved secondary text, dark-card labels, ring labels and Ask copy contrast; fixed stat-label specificity and removed dock color interpolation across opposite backgrounds. Retained shared account-access field styles.
- Locked AddSheet writes synchronously and disabled mode/amount/note/split changes and dismiss while saving. Delayed-request browser regression proved one POST, blocked Escape/mode switch, success and Undo. Reusable local practice check: assistant/scripts/check-add-sheet.browser.cjs via playwright-cli run-code.
- Validation: 222 unit tests pass, one optional PostgreSQL test skipped; production build passes. Browser: sample spend/undo, all four dock tabs in light/dark at 390px without horizontal overflow, desktop Activity, reset-form navigation, Google consent gating. Google entry/routing verified with local capability response stub (local provider intentionally unconfigured); no real Google token exchange or live-account writes in this session. Screenshots under ignored .verify/readiness-*.png; no browser errors, only expected reduced-motion development warning.
- Live read-only bootstrap on Nov 8: persistent identity true, Google capability absent, signupAvailable false, signin/password-reset available. This deployed release does not include this branch's Google implementation; signup unavailability may involve previously documented backend cold starts. No deployment, push or main merge performed. Fresh real-provider sign-in and production readiness check remain release gates; do not claim every function or live production is certified.


## Operational result: production accounts restored; verified recovery sender deployed (2026-11-06)
- PR #29 merged at 0a47e5161c6ef41109dd5e3e4adbfd382b56b5a7. Main CI run 42271204464 passed and deployed the native image to the correct Render service; authenticated workflow version 2 verified.
- Owner supplied the Cloudflare token. Added only the four Resend DNS records after conflict checks. All exact public DNS values match; existing root/www/ledger records are unchanged. Resend reports anthony-zhou.com and all four records verified; open/click tracking disabled.
- Created a sending-only credential restricted to the verified domain. Domain-management request returns 401 restricted_api_key (expected restriction, not an invalid credential). Installed it as Vercel Production RESEND_API_KEY and configured MAIL_FROM to Settle <no-reply@anthony-zhou.com>. Management credentials remain outside the repository and were not deployed.
- Redeployed existing production release through Vercel. Public deployment check reports Signup, Sign in, and Reset email AVAILABLE. All 15 production login/ledger checks passed again, including persisted login, wrong-password rejection, expense save/replay/reload/undo, unchanged ledger funds, logout/session revocation. Verification account remains unfunded and expense removed. No UI/design changes.
- Actual recovery inbox delivery remains unverified. Asked owner permission to send one reset verification email to their known Gmail; answer pending at this checkpoint. Do not claim delivery based on bootstrap availability or generic reset HTTP202. Do not change owner password or create an owner account silently. No real email sent in this phase.
- Private credentials remain under ~/.p2p-secrets, never committed or printed. Ignored .verify scripts/evidence hold operational metadata only. Preserve owner's existing .gitignore modification.
## Session: Settle "Sky" redesign: one add button, livelier Pip, sign-in above the clouds (2026-11-08)
- Branch design/settle-clouds from origin/main 0a47e51. Owner asked for easier use, fewer buttons, a more lively mascot and a sign-in/create-account screen "like you are in the clouds".
- Adding: new AddSheet.tsx replaces LogSpendSheet and IncomeSheet (removed from SimpleSheets.tsx). Amount first, then the category or income-source tile tap saves; "I spent / I got paid" switch; recent spends are one-tap repeats with Undo; note behind "+ Add a note"; "Splitting a bill?" opens Settle Up. Same API calls, idempotency key and optimistic walletRun path as before.
- Fewer controls: dock is Today, Activity, raised lime "+", Patterns, Ask (FloatingDock onAdd). Wallet moved to the account menu. Removed the top-bar Ask button, the floating "I spent $" button, the Today quick-action row, the Today settings icon, and the ask bar's chip buttons (the placeholder now cycles example questions; an empty submit asks the one shown). Today shows about 12 fewer buttons.
- Pip: sprout on a spring that leans against the gaze, hands and feet, idle fidgets, hover reaction, squash-and-stretch hop, lookAt/shy/peek/greet/idle props. Hands animate by position only (rotation on an SVG ellipse turns about its own box).
- Sheet focus fix (ui.tsx): showModal() focused the Close button and React's autoFocus lost, so typing went nowhere until the field was clicked. Sheets now focus an element marked data-autofocus after showModal. This also affected the old log sheet.
- Look: app tokens are a daylight sky palette with float shadows; Welcome hero is a daytime sky with drifting clouds; the account section is AuthSky.tsx (morning sky, cloud layers, sun, twinkles, Pip on a cloud, frosted card, floating labels, Show/Hide password, Pip covers its eyes on the password). Old dark hero, grain, lime account card and dead quick/fab/log-sheet CSS removed. docs/DESIGN.md updated to "Sky".
- Follow-up (owner: old background still showing mid-page and at the bottom; wanted the sky inside the app too): SkyBackdrop, a fixed sky with drifting clouds behind every screen; hero and sign-in scene fade into it; footer on the cloud floor; every black surface (Settle card, Ask card, stat tile, welcome Ask tile, toasts, dock, sheet overlay) is now evening-sky blue; cards are white cloud-glass.
- Verified: tsc, 212 tests pass (1 optional Postgres test skipped), vite build, desktop and 390 px phone screenshots of Welcome, sign-in, Today, add sheet, Activity, Patterns, Ask, Wallet. Two-tap spend and one-tap repeat confirmed in practice mode. Live sign-up was not exercised against the production database.

## Session: authenticated Render repair and native workflow failure (2026-11-06)
- Owner saved a Render API key at the agreed private path, authorizing service repair. Authenticated service srv-db5d8dg473hc73ao3nbg and found its last live deployment was October 16; later CI hook calls had not deployed it. Render had no service key.
- Confirmed Render and Vercel target the same PostgreSQL account store using credential comparisons and account fingerprint checks (361 accounts, Flyway V1). No credentials/PII printed. Diagnostic JDBC-to-Node adaptation initially rejected pooler login until credentials were embedded correctly for the Node driver; this was not a database credential defect. No database target/credentials changed.
- Generated a shared service key in .p2p-secrets, configured Render (then undeployed), Vercel Production and GitHub; redeployed current production BFF first, then deployed pinned CI-tested Java image 0c21dea directly via Render API. Render deploy dep-dbn1ivs9v7es739vscv0 became live; Java version 2/auth checks and /api/ready passed; signupAvailable=true. Reset email remains unconfigured.
- Live dedicated verification account proved signup, session issuance and empty account access, then exposed a native-only expense failure. Render logs identify UnsupportedFeatureError: record components unavailable for SpendingService.Input during JSON hash serialization. No real funding/transfers executed; owner email/password not used. Separate verification credentials are private; failed expense calls did not persist entries.
- Added RegisterReflectionForBinding for internal spending input and payment split/payer records; extended actual native smoke tests to spending/replay/read/undo and split/replay/cancel under service authentication. Java package compiles; native CI is the required regression gate.
- Replaced stale-hook CI deployment with authenticated Render API targeting the known service; polls exact deploy ID to live before workflow readiness. Set GitHub RENDER_API_KEY secret and RENDER_SERVICE_ID variable securely; service credential also configured. Seven standalone deploy-gate tests pass, Bash syntax and YAML checked. Existing design untouched.

## Session: production login, browser errors and Render rollout diagnosis (2026-11-06)
- User supplied the email they tried. Queried production app_users and app_signup_attempts with exact case-insensitive parameterized lookup; neither an account nor a pending signup exists. No PII, password hashes or secret values printed. Temporary production environment/account lookup files deleted. No password or auth bypass requested/implemented.
- Live bootstrap: persistent identity storage, signupAvailable=false, signinAvailable=true, reset unavailable, ledger live=true. /api/ready is 503. Render health is UP, but /v1/capabilities is 404. Thus basic ledger is up but required workflow API is still absent.
- Clean production browser produced zero Perplexity requests, CSP errors or extension runtime errors. Repository also has no Perplexity/FKGrotesk reference. Do not broaden CSP to accommodate browser-injected resources.
- Main ledger deployment run 42184983208 reported Deploy triggered after hook acceptance, with no verification of the deployed service. Added bounded authenticated workflow-version verification, five standalone Node regression tests, YAML validation, missing-config failure instead of successful skip, main-only production publication/deployment, and Render blueprint service-key declaration. Existing layout/auth behavior unchanged.
- Actual signup is not repaired by these pipeline changes. Requested authenticated Render access (integration or local credential location) to inspect rollout and configure matching Java/Vercel/GitHub service keys. No Render tools/credentials currently available. No production deploy/retry triggered and no main merge of this change.

## Session: owner-approved merge of follow-up fixes (2026-11-06)
- Owner requested merge to main if fixed. Confirmed PR #27 was already merged at 0c21dea. Created fix/account-readiness-feedback from current origin/main for the newer local message/preflight/form fixes.
- Full local verification: 212 tests pass, 1 optional PostgreSQL test skipped locally (CI enables it), production build and whitespace checks pass. Reviewed changes: no visual/CSS changes, no credential logging, no relaxation of signup authorization or backend compatibility guards.
- Follow-up includes accurate unavailable/signup wording, suppression of contradictory saved-state reassurance, native field validation/busy handling, ledger URL whitespace handling, release configuration/version preflight and regression coverage. Original user .gitignore change remains excluded.
- Merge authorization covers these verified code fixes. Production service-key and email-sender blockers remain separate; merging does not certify working signup or reset delivery.

## Session: contradictory account availability messages (2026-11-06)
- Owner reported an account-service failure alongside Saved with the ledger. Cause: Welcome showed persistence reassurance solely from identity.persistent even when signupAvailable=false.
- The original form now hides persistence reassurance when the selected account action is unavailable, while loading, or during password recovery. Available signup uses prospective wording rather than claiming success; sign-in copy describes returning to records. Existing styles and layout unchanged.
- Backend failure text now states account creation is unavailable rather than asserting an update is in progress. This copy correction does not configure or restore Java/account services.
- Added real component server-render regressions for persistent storage with disabled signup and available signup. Both plus auth regressions pass (10 tests); production build passes. Changes remain uncommitted with prior owner-reviewed release work.

## Session: production release verification and conservative component improvements (2026-11-06)
- Owner asked whether committing/pushing is sufficient, requested testing before release, and authorized improvements within the restored implementation without replacing the design.
- Read-only production checks: ledger.anthony-zhou.com/api/bootstrap returns 200 with identity.persistent=true but live=false; /api/ready is 404 on the existing release. Actual PostgreSQL connection succeeded and identity/session tables exist. No accounts, emails or ledger transactions were created during production checks.
- Downloaded production environment temporarily for checks, never printed secrets, and deleted each temporary environment file. LEDGER_URL was actually empty despite appearing in Vercel metadata. Confirmed GitHub's LEDGER_URL variable points to https://p2p-ledger.onrender.com; that service health returns 200/UP but /v1/capabilities returns 404 (old backend).
- Corrected production Vercel LEDGER_URL to the verified service, read back exact match, and set APP_URL to the verified production alias https://ledger.anthony-zhou.com. Used stdin without newline to avoid Windows escaped-CR corruption. No deployment or merge performed; environment edits apply to the next deployment. Matching LEDGER_API_KEY and Resend key/sender remain unconfigured and cannot be invented or set one-sided safely.
- Added npm run check:release and regression tests: required nonempty config, database presence, HTTPS URLs without embedded credentials, key length, then authenticated Java version check. This preflight is read-only and does not imply real inbox delivery.
- Existing Welcome form retains all layout/styles. Added required fields, password length bound, disabled fields while submitting, aria-busy, and duplicate availability-message suppression. No visual redesign. Instance normalizes whitespace/empty ledger URL for development fallback.
- Verification: 210 tests pass, one optional PostgreSQL integration skipped locally; build passes. Browser checked original form required/invalid-email validation, idle aria-busy state, and unavailable recovery being disabled; no CSS/layout changes. Production signup/reset cannot be certified until compatible Java, matching service credentials and mail delivery are configured. Do not answer that a push alone makes these work.
- Changes left for owner review/commit as requested. Preserve existing .gitignore change.

## Session: repeated deployment account-unavailable report (2026-11-06)
- Rechecked Vercel environment metadata: Preview still only has LEDGER_URL and GEMINI_API_KEY; LEDGER_DATABASE_URL remains Production-only. No Render/Supabase CLI, environment credentials, or local .p2p-secrets configuration was available. GitHub secrets include a Render deploy hook but cannot supply or configure database/API-key/email credentials.
- Discovered unconnected Render and Supabase plugins via Plugin Management and suggested both as the concrete access path to provision isolated preview services. Do not bypass durable signup guards, silently copy production identities, or resume visual changes. User connection/service access is the remaining dependency. No application code changed in this turn.

## Session: owner-requested design revert (2026-11-06)
- Owner explicitly requested reverting every design/UX change made in this conversation and retaining technical work. Restored consumer components, CSS, DESIGN.md and PRODUCT.md to 539815a (before my first design changes). Reverted bubble journey, Workbench layout, palette, navigation changes, hero removal, copy/motion changes and onboarding changes.
- Retained only functional wiring in restored UI: SetupSheet sends rebaseCash to prevent double deductions; original Welcome honors backend account/recovery availability using its existing form/styles. No new visual treatment added.
- Kept all backend, Java ledger, provisioning, security, reset, clock-consistency, capability-check, CI, deployment documentation and regression-test work. Preserved owner .gitignore edit. Design/UX ownership belongs to the user; do not resume redesign work without a new explicit request.
- Validation: 206 tests pass, 1 optional PostgreSQL integration test skipped locally; production build passes. Diff against 539815a confirms only SetupSheet.tsx and Welcome.tsx retain functional changes in the restored consumer UI.
- Existing external blocker is unchanged: Preview has no isolated identity/backend/service-key/email setup. Do not claim working preview signup or inbox delivery until those services are configured.

## Session: surface hierarchy correction (2026-11-06)
- Owner correctly flagged the white-on-white redesign. Inspected shared CSS and rendered screens. The .app background still referenced undefined --dot-grid, invalidating the full background declaration. Replaced it with a valid background token.
- Added distinct sage page ground, off-white capture/account panels, forest summary/action anchors and stronger borders; removed body edge margin for the consumer app. No component or authentication behavior changed.
- Browser verified computed page/panel/summary colors, light and dark button text/background pairs, desktop and 390px layouts. Screenshots inspected with animations disabled to avoid capturing the entrance/theme-transition intermediate frames. Build passes; no new dependencies. Evidence: .verify/contrast-light-final.png and contrast-dark-final.png. Preserved user .gitignore edit.

## Session: preview capability diagnosis and Workbench redesign (2026-11-06)
- Owner reported signup/recovery failures and requested a complete barebones, comfortable UI with Muse-like familiarity. Used bug-hunter/frontend-design and audited with aura-farming; kept existing Motion and Pip without new dependencies.
- Confirmed through Vercel environment metadata: Preview has only LEDGER_URL and GEMINI_API_KEY. Production additionally has LEDGER_DATABASE_URL and model settings. Preview has no durable identity configuration, Java service key, or reset email sender credentials. No Vercel platform limitation was found. User authorized reuse of existing local configuration if available; no local Settle secrets were found in the repository, process environment or .p2p-secrets. Did not copy production identities to Preview or alter production services.
- Bootstrap now advertises signup/sign-in/reset availability and a public explanation. Production signup remains fail-closed. The welcome form disables unavailable operations before collecting input and provides the sample alternative. The reset endpoint returns 503 with an explicit no-email-sent message when delivery is not configured instead of a misleading accepted response. Configured reset token/session tests remain in place.
- Replaced the marketing-heavy Welcome with a compact two-column account screen. Rebuilt Home around category choices, three summary values and recent activity; optional starting numbers and contextual tools remain. Removed the tilting wallet hero and automatic demo quest. Navigation is flat and full width. Removed obsolete presentation CSS, restored the shared Pip styles as a small companion, and kept reduced-motion rules. Main JS gzip: 71.36 to 66.58kB; CSS: 75.35 to 43.62kB. Updated DESIGN.md and preview setup instructions.
- Added npm run check:deployment -- https://YOUR_PREVIEW_HOST; it reports capabilities without credentials and exits nonzero for missing signup/recovery.
- Fixed an existing clock-consistency bug discovered by the suite: loadAccountView summary used Date.now despite the BFF's injected clock, causing 30-day summaries to drift from fixture/application dates. It now receives the same date as the rest of the account view.
- Validation: 206 tests pass, 1 optional PostgreSQL integration test skipped locally (enabled in CI); typecheck/build pass. Browser sample category/amount/review/save passes at 390px without overflow. Missing-service UI was exercised using an intercepted bootstrap and correctly explains/disables signup and recovery. Screenshots reviewed at desktop/mobile; no browser errors beyond expected Vite restarts. Production inbox delivery has not been verified because sender configuration is missing.
- Remaining external setup: isolated Preview database, compatible Preview Java backend with matching LEDGER_API_KEY, Resend key/verified sender, and Preview APP_URL, then redeploy and test an actual inbox. No production merge or deployment authorized by this session.

## Session: Settle product and identity rework (2026-11-05)
- Continued the owner-requested PR #27 rework. Today now leads with category bubbles; amount presets/custom entry lead to explicit review, retry-safe save, and undo. Main navigation is Today/Activity/Wallet. Ask and Patterns remain contextual. Removed the consumer console link and forced onboarding modal. Personal Wallet no longer shows simulated funding or the trust lab; the sample experience keeps them. Recent activity includes all sources.
- Replaced contradictory PRODUCT.md directions with one Settle contract. The repository and Java accounting service are internal names, not separate products. Personal net position and simulated settlement balances must not be added together. Existing payments remain simulated; no Apple Pay/Venmo/bank integration was added.
- Fixed cash editing via explicit rebaseCash: a new cash snapshot does not subtract old expenses again, while history stays available. Regression tested.
- Production signup now fails closed without persistent identities and compatible Java. Durable signup reservations retain identity/account UUIDs across failures; transaction-scoped per-email locks work across instances and transaction poolers. Protected Java UUID provisioning uses insert-on-conflict and rejects mismatched owner/currency. No live-to-practice signup fallback.
- Added authenticated Java workflow capability version 2 and BFF /api/ready; documented backend-before-BFF rollout. Original missing /spends error requires deploying the matching Java artifact, not just the frontend preview.
- Hardened identity: shared PostgreSQL credential-attempt budgets, cross-site write rejection, no-store API responses, Secure cookies in production, serialized schema initialization, atomic reset-token/password/session transaction. Existing identity records/sessions remain compatible. Pending signup recovery requires the same password.
- Verification: 205 app tests including real PostgreSQL signup recovery, cross-instance throttle concurrency and reset replay. The final suite had one auth test hit its 5-second timeout under local load; its 7-test file passed on an isolated run with a 15-second test deadline. Production build passes. Java reports cover 49 tests; initial transfer concurrency run hit a 3-second pool acquisition deadline, and the affected 19-test group passed with a 30-second integration acquisition deadline. No production pool configuration changed. Browser category/amount/review/save passed at 390 and 1280px without horizontal overflow. Existing JS gzip 71.13 to 71.36kB, no new dependencies. UTF-8 and whitespace checked.
- Auth PostgreSQL integration is now enabled in assistant CI using a disposable database. Local evidence is under ignored .verify/. Java verification logs are ignored.
- Release is still bounded by the prior instruction not to merge main or deploy production without owner approval. No production service upgraded by this work. Real-payment release still requires verified email/identity, provider onboarding, reconciliation and operational controls; code changes are not enterprise certification.

## Session: publish preview branch (2026-11-05)
- Owner requested pushing `feat/java-workflows-chain-receipts` for a Vercel preview. Publish this feature branch without merging main or deploying the Java production service.
- Preview UI builds from `assistant/`. Live Java features require a matching updated ledger plus the same server-only `LEDGER_API_KEY`; the existing production ledger is not upgraded by a feature-branch push. Chain receipts additionally require the documented signer/RPC/contract configuration.
- Preserve the owner's pre-existing `.vercel` ignore edit outside this commit; include only the verification-artifact ignore rule added during implementation.

## Session: Java workflows and Solidity receipts (2026-11-05)
- **Branch:** `feat/java-workflows-chain-receipts`, based on current `main` (`735a8a8`). Existing user `.gitignore` addition `.vercel` is preserved. No commit, push, public-chain deployment or production service changes.
- **Java ownership:** added payment-request services/controllers/repository, atomic split creation, actor/state validation, idempotent payment attempts, and transactionally consistent pay/cancel/external-settlement handling. Added expense persistence, retry-safe writes, removal and atomic CSV import with exact minor-unit conversion, duplicate detection and IANA time-zone handling. Removed TypeScript PostgreSQL request/spending stores; the BFF delegates live workflows and keeps practice fixtures in memory.
- **Migrations:** V3 reuses the old request table and reconciles pending legacy requests with previously committed matching transfers; V4 adds the chain queue; V5 reuses the old spending table and adds import/idempotency metadata. Stop old writers for rollout; copy old BFF data first if it used a different database. See `docs/JAVA-WORKFLOWS.md`.
- **Solidity:** `contracts/src/LedgerAttestation.sol`, immutable commitments, authorized relayer, incident pause and OpenZeppelin delayed admin succession. Non-upgradeable attestation registry; no token escrow/custody or bank settlement. Compiler 0.8.38 and dependency lock pinned, patched transitive overrides, Hardhat EVM tests, deployment manifest script, independent proof-verification CLI and CI including Slither plus real Java/chain integration.
- **Java chain relay:** transfer/job commit together; separate from broker outbox; salted commitments, chain-ID/runtime fingerprint checks, bounded RPC bodies/deadlines, remote signer, gas policy, durable retries, finalized storage/log validation, recovery from ambiguous sends, and no blind replacement of known pending transactions. Disabled by default. Public chains require finalized state; local chain 31337 can use latest.
- **Authorization:** `LEDGER_API_KEY` must match on Java and BFF and be random / 32+ characters. New workflows fail closed when missing. A configured key protects all Java routes except health, including metrics. Chain enablement requires a key. Wallet authorization and transfer-participant checks protect BFF imports/proofs. Docker Compose now requires the key.
- **UI:** Wallet CSV template/upload/result counts; Activity proof panel can fetch and download a chain receipt. Split and manual-spend retries retain a key after errors. Reused Pocket styling; no new frontend dependencies. Mobile/desktop screenshots and file-picker/error-path evidence under ignored `.verify/evidence/java-workflows/`; checked 390/1280 widths without overflow. Existing app JS gzip grew from 69.82 to 70.92 kB in this session.
- **Verification:** 196 assistant tests cover the original suite plus Java delegation, authorization, validation errors and transport failures; production build passes. 48 Java tests pass across the complete suite and added regression runs; jar packaging verified. 12 EVM tests pass. Full PostgreSQL + Java jar + Hardhat integration passes, including CSV deduplication/persistence, paid-request retry after JVM restart, conserved balances and exactly one anchor event. Slither 0.11.3 ran 100 detectors over 13 contracts with zero findings. Contract dependency audit reports zero vulnerabilities. Compose config and diff whitespace checked.
- **Failures fixed by verification:** PostgreSQL timestamp precision changed first-vs-replayed responses; CASE timestamp inference prevented relay state updates; HTTP/2 cleartext upgrades were incompatible with the local RPC server. Windows Oracle javapath was leaving a real JVM behind when its shim was killed; integration harness now resolves the actual Java executable. Temporary test processes/containers are cleaned up.
- **Release boundary:** public deployment still needs independently reviewed contract/deployment configuration, testnet soak, trusted RPC/signing gateway, verified source, multisig/admin/incident-role setup and rotation drills. These are not replaced by Slither. The existing app still simulates funding; identity/personal-finance persistence keeps its previous assistant database requirements. Activity/Patterns still project a bounded recent history (500 spend records); imports persist all accepted rows. No real bank synchronization was added.

## Session: CLI access and repository preparation (2026-11-05)
- Confirmed local commands and GitHub network access work with the session's full-access permissions.
- Located the existing checkout at `C:\Users\Az040\Projects\p2p-ledger`; fetched origin and updated local `main` to `735a8a8` with no divergent main commits.
- Preserved the existing `.gitignore` edit and the original `feat/email-sign-in` branch tip. No product code changed or tests run.
- Pending requested work: expand Java ownership of daily workflows, implement the currently documentation-only Solidity integration, and improve practical integrations. Read the current architecture and product rules before choosing scope.

## Session: display names with digits (2026-11-01)
- **Bug:** Signup rejected any display name containing a digit. Found in the PR #25 live check: "Verify Check 25" got a 400 from `POST /api/auth/register`, so the verification account was created under a letters-only name.
- **Root cause:** `displayNameField` in `assistant/src/server/app.ts` allowed letters, spaces, `'`, `.`, `-` only.
- **Fix:** The rule now also allows digits after the first letter. Underscores and other handle characters are still refused with "Use your name, not a handle."
- **Verify:** New regression test in `assistant/test/auth.test.ts` (registers "Verify Check 25", still refuses `sam_lee99`); it failed with 400 before the fix. Full assistant suite passes (186 tests) and `tsc --noEmit` is clean.

## Session: email sign-in, account-first welcome
- **Auth:** `POST /api/auth/register|login|logout` and `GET /api/auth/session`. Passwords are scrypt hashes. The session is an httpOnly `settle_session` cookie (30 days), stored in memory or in Postgres `app_users` / `app_sessions` when `DATABASE_URL` or `LEDGER_DATABASE_URL` is set (`identity.persistent` on bootstrap).
- **Welcome:** Create account and Sign in are the nav and the hero. The sample household is a text link. The name-only create-wallet form is gone. Signed-in chrome says Sign out and shows the email. The footer no longer calls the product a demo.
- **Still simulated:** the opening balance is $500 of ledger money, not a bank. Without a database URL, the account lasts until that server process restarts, same as the in-memory ledger.
- **Correction (2026-11-01):** the $500 signup funding was removed at the owner's direction — registration no longer calls the welcome package, new accounts start empty, and setup collects the person's own cash/cards/pace. `/api/bank/welcome` remains only as an explicit simulator action (ops console); demo/sample seeds are unchanged.
- **Verify:** `assistant/test/auth.test.ts` covers register, the session cookie, a wrong password, a duplicate email, logout, and signing back into the same wallet.
- **Trust copy:** the Trust tab describes the practice backend as an in-memory ledger that will not survive a server restart; this is a runtime/configuration state, not a Git commit state.
- **Production gate:** Vercel project `p2p-ledger` has `LEDGER_URL` configured and the Render ledger is healthy, but Vercel has no `LEDGER_DATABASE_URL` or `DATABASE_URL`; add a Postgres connection before relying on persistent sign-in. The production bootstrap currently reports `live: true`.
- **CI:** fixed the week-spend test's calendar drift by freezing its clock to the fixture's week; full assistant suite passes.
- **Wallet auth (uncommitted on `feat/email-sign-in`):** `createApp` now enforces the session on wallet routes via `walletAccessError` / `ownerAccessError` / `protectWalletPath` in `app.ts`. A registered wallet needs its owner's cookie (401 signed out, 403 for another user's wallet). Practice fixture accounts stay public. Enforcement is on when the auth store is persistent or `NODE_ENV=production` (`enforceWalletAuth` overrides). `POST /api/accounts` returns 403 while the live ledger is up, so wallets are created only through registration. `AuthStore.findByAccountId` and an `app_users.account_id` index support the lookup. Tests in `auth.test.ts`; `tsc` clean, 176 tests pass.
- **Still blocking launch:** add a Postgres URL (`LEDGER_DATABASE_URL`/`DATABASE_URL`) to Vercel, then merge PR #20 and redeploy the frontend. Not yet checked in a browser that the UI handles 401s from these routes.

## Session: premium visuals prompt
- Added `docs/ai/PREMIUM-VISUALS-PROMPT.md`: where the current visuals come from (routing, DESIGN.md, skills, motion-kit) and a staged `/pstack:poteto-mode` prompt that brings in View Transitions, `layoutId`/AnimatePresence, a Patterns pass, Rive Pip, a GSAP + Lenis scroll story on Welcome, and an R3F hero. Each optional unit has a bundle or LCP drop rule. Linked from `docs/DESIGN.md`. Not run yet.

## Session: verify-settle verification skill
- **Added** `.claude/skills/verify-settle/`: `SKILL.md` (launch, doctor, drive, evidence, cleanup), helper `verify.sh` (`up | doctor | pw <playwright-cli args> | evidence | down`), and `features/` map (demo, log-spend, activity, ask, create-wallet).
- **How it isolates:** Vite on `127.0.0.1:5199` (`VERIFY_PORT`), forced practice mode (`LEDGER_URL` to a dead port), LLM keys unset so Ask uses the fallback. Never touches the user's 5173 server. Kills only the listener PID it recorded.
- **Evidence:** `.verify/evidence/<run-id>/` (gitignored, survives `down`).
- **Proven:** up → doctor → demo → log a $7.25 Transport spend → `/api/.../habits` shows it → down; evidence kept. Activity, Ask, create-wallet recipes were mapped from live snapshots; activity filter/receipt steps not yet executed.
- **Not covered:** live-ledger paths (Postgres, bank corridors against Render, F3 audit), `/ops` terminal.

## Session: LazyMotion + inner tab pass (Activity, Wallet, Ask)
- **LazyMotion:** all `motion.*` became `m.*`; `ConsumerApp` wraps in `<LazyMotion features={loadMotion} strict>`; `motion-features.ts` re-exports `domAnimation` as its own chunk. Index JS went from 87.2 to 67.7 kB gzip; features chunk 5.8 kB loads after.
- **Activity:** removed the right-aligned summary; added `.stat-strip` (ink tile for money out, `CountUp`). Filter pill is ink-filled. List is keyed by filter so rows rise in (CSS `row-in`, first 5 staggered).
- **Wallet:** the net position is a `TiltCard` Settle card. Snapshot rows are a `<dl>` hairline list with mono amounts and no emoji. Pip replaces the dead `ask-glow` div on the Ask card.
- **Ask:** Pip in the header (`cheer` bumps when an answer arrives). The lime chat avatar replaces the violet one. Removed the `ask-orb`. Chat turns rise in.
- **Bug fixed during the pass:** the inner page grids had no explicit column, so the new stat strip pushed Activity to 487px at 390px width. Fix: `grid-template-columns: minmax(0, 1fr)` on `.patterns/.wallet-page/.activity-page/.ask-page`.
- **Verify:** 172 tests pass, build OK, checked desktop 1280 and mobile 390 with playwright-cli (scrollWidth = 390).

## Session: motion stack rules made permanent
- **Global:** `~/.agents/SKILLS-ROUTING.md` gained a "Motion and visual stack" table (Motion default; GSAP/Lenis/R3F for landing pages only; Rive for interactive mascots; Aceternity/Magic UI/React Bits as restyled references) plus rules (reduced motion, transform/opacity only, lazy-load heavy libs, `emil-design-eng` + `aura-farming` after). Claude and Gemini already import it; added `~/.codex/AGENTS.md` pointing Codex at it.
- **Repo:** `docs/DESIGN.md` gained "Motion stack budget": `motion` stays the only animation dependency; Rive is a Pip candidate; GSAP/Lenis allowed on Welcome only; no R3F. No code or dependency changes.

## Session: "Pocket" redesign (Welcome hero, Settle card, Pip mascot, motion)
- **Why:** Owner feedback: the UI felt AI-made and mediocre. Brief asked for an expensive hero with Framer-style motion, Stussy/Perplexity energy for a younger technical audience, Apple Pay minimalism, Notion decluttering, and a lovable mascot (Meta Muse).
- **Tokens:** replaced the bullet-journal tokens in `app.css` (ink/paper/volt lime; Bricolage Grotesque + Geist + Geist Mono). Removed the stacked "THE AURA" override tail and dead rules (old hero, phone mock, play tiles, week card) using a brace-aware filter; one new "POCKET" layer at the bottom of `app.css`.
- **New:** `Pip.tsx` (mascot with moods derived from real numbers via `pipMood`), `motion-kit.tsx` (`TiltCard`, `CountUp`, `RevealWords`, `InView`). Added dependency `motion` (Framer Motion).
- **Welcome:** rewritten. Dark hero with its own nav, condensed headline, tilting Settle card, Pip, a lime tape marquee, a bento "how it works" made from UI fragments, a lime own-wallet block. Same demo/create logic.
- **Today:** Pip greeting with a mood line (tap Pip to log; Pip jumps after a log via `cheer={burst}`), the dark card hero (net, ring, week left, delta vs last week, habit dots), three quick actions, a Perplexity-style ask bar. Removed the duplicate week card, the purple ask card and the "Weekly goal" tile (the ring and "Set one" cover pace).
- **Removed:** stock photos (`public/media`), `MediaPhoto`, `visual-assets`, `LottieMark` and the unpkg dotLottie script (it was 403ing). Demo guide shows a big step number instead of a photo.
- **Verify:** `cd assistant && npm test && npm run build` (38 files / 172 tests pass). Checked desktop + 390px + dark mode with playwright-cli.
- **Open:** JS bundle grew by roughly the size of `motion` (index chunk ~279 kB, 87 kB gzip); `LazyMotion` could trim it. Inner tabs (Activity, Wallet, Ask) only got the token swap, not a layout pass.

---

## Session: Impeccable roll + bullet-journal full theme
- Ran `impeccable context` + `concept-seed --scope direction --mode operate` (seed `98d70fceba27c1ae`). Roll assigned transit pass; **pinned** bullet-journal (#1 grounded) per PRODUCT + owner — Operate-safe, keeps ring/photos/sheets.
- Replaced monochrome tokens end-to-end in `app.css` (paper dot grid, sage pen, Sora/Spectral). Signature: habit dots on Today hero + week card. `.impeccable/config.json` → `buildPath: code`. Surface brief v2 + `docs/DESIGN.md` updated.

## Session: revert half punch-card; restore Settle UI + DESIGN.md
- **User feedback:** Punch-card branch was unusable — old `app.css` + thin `punch-card.css` + removed photos = incoherent half redesign.
- **Root cause:** Unattended Impeccable concept roll (café punch card) + `frontend-design` “pick extreme” without `docs/DESIGN.md` pin; Operate UI swapped to `PunchRow` while Persuade imagery was deleted.
- **Fix:** Restored consumer app from `main` (MediaPhoto, visual-assets, media JPEGs, weekly ring Home, category colors, welcome phone preview). Added `docs/DESIGN.md` as the visual contract tied to `docs/PRODUCT.md`.
- **PR #15:** Branch `redesign/punch-card` should be updated with this revert or closed in favor of a future **full** redesign that replaces tokens end-to-end.

## Session: sheet backdrop dismiss vs text selection
- **Bug:** Setup weekly pace (and other `Sheet` modals) closed when triple-click / drag-select in inputs because the full `app-sheet-wrap` had `data-backdrop` and a naive dialog `onClick` treated release outside the panel as dismiss.
- **Fix:** `shouldDismissSheet()` in `sheet-dismiss.ts` — dismiss only when pointer down **and** up are outside `app-sheet-panel`; capture-phase `onPointerDownCapture` on `<dialog>`; removed wrap `data-backdrop`. Unit tests in `test/sheet-dismiss.test.ts`.
- **Audit:** All modals use shared `Sheet` (`SetupSheet`, `SimpleSheets`, `SettleUp`, `ActivitySheet`). Header menu uses `mousedown` + `contains(menuRef)` only (unchanged).

## Session: motion, preloader, playful copy
- Branded **AppPreloader** (~720ms) with S marque + ring; smooth scroll on `html`.
- Home **play tiles** (emoji + plain language), tappable week ring, staggered section entrance.
- Demo badge “Your quest”; log sheet title “What did you buy?”; FAB “I spent $”.
- `prefers-reduced-motion` disables decorative animation.

## Session: category colors, demo Patterns, spend→net, favicon

### Done
- **Category colors:** `categories.ts` uses distinct hex hues per spend category so Pattern peek donuts, Patterns legend, and Insights donut show multi-color segments.
- **Demo Patterns:** Removed dead `demo-smoke` CSS; Patterns demo bar is sticky with only “← Back to demo home” (no full-screen smoke).
- **Log spend lowers net:** Onboarding defaults `spendLogsAffectWallet: true`; step 3 copy clarifies weekly pace vs net formula; demo Anthony seed sets `spendLogsAffectWallet: true`. Optimistic path in `ledger-mutations.ts` already respects `profile.spendLogsAffectWallet`.
- **Favicon:** Root cause was missing `public/` asset and no `<link rel="icon">` in `index.html`. Added `assistant/public/favicon.svg` and icon link; Vite serves it at `/favicon.svg` on dev (5173).

### Verify
`cd assistant && npm test && npm run build`

---

# Engineering Handoff: root `npm run dev` + UI/UX polish

## Root DX
- Added repo-root `package.json` with `dev` / `dev:stack` delegating to `assistant/` via `npm run … --prefix assistant` (no npm workspaces).
- Updated `AGENTS.md` with layout and dev commands.

## Prior UI/UX polish (summary)
- Hero contrast, Patterns peek, Demo guide, topbar, log spend sheet, `netMinor` from `projectedCash`, setup pace chips, `/ops` terminal refresh.
- Income/spend sheets use `ledger-store.run` via `ledger-mutations.ts`.

## Session: PR #27 product review and spending journey (2026-11-05)
- Reviewed PR #27 and the Java/BFF spending path. The reported Spring `No static resource .../spends` is consistent with the documented preview/production version mismatch: this branch contains SpendingController, while the prior handoff explicitly did not deploy Java. No deployment performed; root cause requires confirming the running backend version and deploying the matching artifact/migrations.
- Changed the consumer spend sheet to category bubbles → amount bubbles/custom amount → review and save; retained idempotency and undo. Corrected misleading copy about personal spending versus money movement. No new dependencies or animation runtime.
- Mapped upstream Spring missing-resource workflow failures to 503 without leaking internal paths; added regression coverage. This improves error handling, not backend availability.
- Auth review: signup opens a Java account before identity insertion; partial failures/racing signup can orphan accounts. Provisioning needs durable idempotency/reconciliation. Existing scrypt/session/reset code does not establish enterprise readiness.
- Remaining requested scope: coherent Settle balance/activity model, simpler onboarding, identity provisioning redesign, verified-email/provider/passkey strategy, distributed abuse controls, operational readiness and real payment-provider integration. Existing funding remains simulated. Do not represent the current change as a complete product rebuild or production approval.
- Verification: typecheck passed; full app test/build results recorded in session output. Browser validation remains outstanding.

## Session: signup cold-start recovery (2026-11-07)
- Live bootstrap initially reported persistent identity with signup disabled; readiness returned 503 while Render health was UP. After warming, bootstrap reported all account actions available. Render deployment and configured environment names checked read-only.
- ConsumerApp now refreshes unavailable signup capabilities at 5, 20 and 45 seconds, with cleanup on recovery/unmount, so an initial cold-start failure can recover without reloading. No deployment performed; local typecheck passed.


## Session: signup recovery deployed (2026-11-07)
- User authorized production deployment. Production build passed. Installed Vercel CLI 41 was rejected by upload API; used npx vercel@latest (65.12.1) successfully.
- Deployment dpl_57S6RsDTKH73knjd4xmuj9j2qrNF is READY and aliased to https://ledger.anthony-zhou.com. Live bootstrap HTTP 200 confirms persistent identity and signup/signin/password reset available. No account or email created. Source changes remain uncommitted; preserve owner .gitignore changes.


## Session: border fix live; Google auth preparation (2026-11-07)
- Removed browser default consumer body margin and undefined --dot-grid background layer. Build passed; deployed dpl_AHggYiBjV1WAdy27pPHm4tgsxcvn. Live browser confirmed margin 0px, app left 0 and width 1280 matching viewport.
- User requested Google authentication and privacy/legal considerations, then confirmed no OAuth client exists. Added jose-based OIDC flow, signed state/nonce/PKCE, Google JWT validation, stable-subject mapping, explicit session-bound existing-account linking, minimal identity scopes, UI and focused tests. 13 targeted tests and build passed before final enable-flag change; targeted tests repeated after flag.
- Google work remains LOCAL and disabled behind GOOGLE_AUTH_ENABLED plus credentials. No Google Cloud client/consent configuration available. Setup and outstanding privacy/terms, disconnect/deletion UX and real-provider validation are documented in docs/ai/GOOGLE-AUTH-SETUP.md. Do not claim legal compliance or live Google sign-in. No real Google sign-in attempted. Existing owner changes preserved.


## Session: Google Cloud project created (2026-11-07)
- Owner now has a Google Cloud project. Provided current Google Auth Platform branding/audience/client setup instructions, exact production callback, and private credential storage path. OAuth client credentials remain pending; Google auth stays disabled and local.


- Opened private Google client secret text file in Notepad at owner's request; contents not read or printed.


- Owner confirmed Google secret saved; checked only nonempty status and whether OAuth JSON/client-ID file is available, without displaying credentials. Client ID still needed if plain secret only.


- Rechecked Google secret file after owner saved: nonempty status verified without printing contents. Client ID remains needed unless supplied separately.


## Session: Google credentials configured (2026-11-07)
- Owner supplied OAuth client ID; private secret file nonempty. Saved ID privately and configured GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in linked Vercel Production via stdin with credential output suppressed. Explicit GOOGLE_AUTH_ENABLED=false configured; no deployment or live Google sign-in attempted.
- Remaining work: privacy/terms with actual operator/contact and retention decisions; disconnect/deletion controls and provider validation. Need operator legal name/support email and intended geography/age audience to avoid inventing policy representations.


## Session: operator and audience clarification (2026-11-07)
- Owner provided public support Az040205@gmail.com and US-only audience. Operator legal name pending. Owner asked recommended age for budgeting/subscription/savings/financial-help app; explained operator and recommended an initial 18+ audience, with COPPA distinction and no assertion that age gate alone establishes compliance.


## Session: business and recruiting strategy (2026-11-07)
- Owner accepted initial 18+ audience. Asked whether to form company for Settle, Stencil and racket form, and how to improve 2027 SWE/analyst recruiting credibility. Recommended truthful independent product studio/founder-engineer positioning, one flagship with real user evidence, and considering home-state single-member LLC based on actual risk/cost rather than title. Reviewed SBA/IRS primary business-structure sources. Need operating state and legal operator name before specific formation/policy changes; no company formed or external profile changed.


- Owner confirmed Maryland. Checked Maryland SDAT formation/annual-report sources; discussed base LLC filing cost, annual reporting and resident agent, with staged recommendation tied to actual launch risk and recruiting priorities. No formation authorized or filed.


## Session: Google completion in progress (2026-11-07)
- Fixed origin validation, required JWT claims, authenticated link-start requirement, deterministic private signup reservation credential for ledger-outage retries, and OAuth callback reconciliation of stale local sessions.
- Added transactional Google disconnect/session revocation with password verification and an account-access UI; deletion/data requests use owner-provided support email with ownership verification. Added state/origin/link regressions. Targeted prior 13 tests and build passed; expanded Google regressions run separately.
- Operator legal name requested asynchronously and still pending. Policies and eligibility enforcement remain unfinished; production Google flag remains false. No new deployment yet. Do not present completed Google login or legal readiness.


## Session: Google sign-in deployed (2026-11-07)
- Owner confirmed legal operator Anthony Zhou. Published privacy/terms at /privacy and /terms with support email, U.S./18+ audience, data/provider disclosures and manual verified deletion/access request channel. Google entry requires eligibility/terms confirmation; this is self-attestation, not age verification.
- Enabled GOOGLE_AUTH_ENABLED in Vercel Production and deployed dpl_Cx8w51w7AhXWVZ7NFtChWMiLdJ3u to ledger.anthony-zhou.com. Build and 19 targeted tests passed. Live start endpoint returns 302 to accounts.google.com with exact callback and Secure cookie; browser confirms eligibility button disabled until checked and zero page margin.
- Real Google authentication/token exchange remains unverified and needs owner account interaction. Google console branding/privacy/terms URLs and audience publishing status must be set by owner if not already configured. No real user account created in this deployment verification. Source changes remain uncommitted.


## Session: post-setup live check (2026-11-07)
- Owner said done after Google branding/sign-in instructions; asked whether this includes completed Google sign-in or branding only. Read-only production checks: bootstrap HTTP 200, googleAvailable=true, signupAvailable=true; privacy and terms HTTP 200. End-to-end account login remains unconfirmed pending owner's clarification. No credentials or user records inspected.


## Session: auth polish deployed (2026-11-07)
- Owner confirmed real Google signup created their new account successfully. Requested professional auth UI and Google button.
- Added shared GoogleButton with multicolor G, dedicated responsive Google confirmation screen, busy/disabled states and policy/support links. Refined email auth panel from lime to neutral surface, clearer tab controls, bordered inputs, spacing and dark-mode text tokens. Kept backend flow.
- Build and 11 focused Google/welcome tests pass. Deployed dpl_7SmV5YbrgrfpzCiVjErp5df2UPTf to production. Browser screenshots reviewed at 390x844 and 1440x1000; no mobile horizontal overflow; consent keeps button disabled initially. Screenshots .verify/auth-mobile.png and auth-desktop.png. No new dependencies; JS gzip about +1.04KB and CSS +0.56KB versus prior release.


- Git status confirmation: Google auth and auth polish are deployed through Vercel CLI but remain uncommitted/unpushed. Current branch fix/verify-render-rollout at 5fa2be5 matches cached upstream (0 ahead/0 behind). No git commit or push performed in response to status question.

## Session: commit and push (2026-11-07)
- User authorized committing/pushing deployed Google sign-in, auth polish and related recovery/border changes. Full assistant suite: 221 passed, 1 optional test skipped. Prior production build passed. Staging only assistant source/dependency/test changes and project docs; owner .gitignore change remains local. Private secrets and verification artifacts excluded. Pushing existing fix/verify-render-rollout branch without merging main.

## Session: preview PR publication (2026-11-08)
- User authorized a new branch and PR for Vercel previews. Created codex/google-auth-contrast-preview from verified merge b813a95, retaining the Google restoration, contrast fixes and save guards. Publishing against main; no production deployment or main merge. Owner .gitignore change remains excluded.


## Session: missing Google action in preview diagnosed (2026-11-08)
- PR #30 CI and Vercel deployment succeeded. Read-only Vercel Preview environment listing contains only LEDGER_URL and GEMINI_API_KEY; Google enable flag/client credentials, APP_URL and persistent auth storage configuration are absent. Bootstrap hides Google unless persistent identity and valid Google configuration are both available. Preview public bootstrap returned HTML (deployment protection), so no live preview JSON claimed. No environment changes made; use dedicated preview auth storage and an explicitly authorized Google callback to enable end-to-end preview login.


## Session: owner-authorized main merge (2026-11-08)
- User explicitly authorized merging PR #30 to main. All PR checks passed and GitHub reported CLEAN/MERGEABLE before the merge. Merged via GitHub with a head-commit guard. Production deployment and fresh Google sign-in remain separate verification steps; preview environment settings were not changed. Owner .gitignore edit preserved.


## Session: sticky landing header + trust section (2026-11-09)
- Rebuilt the landing navigation in assistant/src/web/app/Welcome.tsx as a sticky glass header. It is now the first child of `.welcome` inside `<header className="w-header">`, no longer inside `.w-hero`. Base state is transparent over the sky; `window.scrollY > 12` (passive scroll listener, rAF-throttled) adds `is-scrolled` for the white 68% glass, 16px blur, hairline bottom border and soft shadow, and shrinks the bar from 76px to 62px.
- Inner bar: max-width 1200px, padding-inline clamp(16px,4vw,40px), 1fr/auto/1fr grid so the centre links are exactly centred. Links are "How it works" (#how), "Ask" (#ask), "Security" (#trust), with a lime underline that grows from the centre, 2px ink focus rings, and a text "Sign in" plus the existing lime "Create account" pill (same focusAuth handlers and disabled logic).
- Mobile under 900px: centre links and Sign in hidden, 40px round menu button (three lines fold into an X) with aria-label/aria-expanded/aria-controls="w-mobile-menu". Panel is always rendered with `hidden` so aria-controls always resolves; it is a glass card with 16px gutters and 48px rows, animated with m.div (opacity + y 8px, 180ms, none under reduced motion). Closes on Escape (returns focus to the button), outside pointerdown, and link click.
- Added `<section className="w-section w-trust" id="trust">` between #how and the AuthSky account section: kicker "Security", h2 "Built like a ledger, not a toy.", three cards (lock, wallet, sparkle icons) on a 3-column grid that drops to one column under 760px. The "Ask in plain English" tile is wrapped in `<div id="ask" className="w-tile-anchor">` so it has an anchor without touching motion-kit's InView props.
- app.css: `.w-hero` min-height is now `min(calc(100svh - 76px), 940px)` and its gradient starts at #bcd9fb, matching a 76px `.welcome` strip behind the header so there is no seam and the header's ink-on-light colours stay legible in a dark session. `scroll-margin-top: 88px` on `.w-section`, `.w-tile-anchor` and `.welcome > .sky`. Removed the old `.w-nav` rule and the 640px `.w-nav-links`/margin-left hack. Reduced-motion block disables the header, underline and menu-icon transitions.
- Verified from assistant/: tsc --noEmit clean, vitest 252 passed / 1 skipped (no test changes needed), vite build OK. Headless Chrome probe at 1440x900 and 390x844 confirmed sticky top 0, 76 to 62px height swap, exact link centring, 88px anchor offsets, no horizontal overflow, and all three mobile close paths. No new dependencies, no commits.

## Session: review round 1 fixes (uncommitted work)
- OpenRouter: `isPolicyBlocked()` in retry.ts; `OpenRouterProvider.complete()` now stops at a guardrail/data-policy 404 (account-wide) and only walks on a plain model-not-found 404. `openRouterModelCandidates()` caps at 3 (configured + 2). Fetch carries `AbortSignal.timeout(20_000)`; a timeout/abort surfaces as status 504 so `isModelOutage()` is true and the FallbackChain reaches Gemini. Tests: guardrail = one fetch + reject, chain falls through after one fetch, plain 404 still advances, cap <= 3, timeout maps to 504.
- Ledger fallback afford answers now use the weekly pace: `answerFromLedger` accepts `pace?: () => Promise<{ budgetMinor, spentMinor }>`; app.ts `/chat` builds it from `personalFinance.getProfile` plus `buildSpendingPatterns(...).week.spentMinor`. Over-pace, already-over, fits and no-pace wording added; balance check still wins.
- Mobile menu in Welcome.tsx: section links close the menu, scroll and focus the target (`tabIndex={-1}` on #how/#ask/#trust, focus with `preventScroll`); Sign in / Create account focus the email / name field after the mode render.
- Mascot gained `still?: boolean` (no blink, idle, tracking, tilt, breathing, no timers/listeners). AskTab history avatars use `<Mascot still size={30} mood="calm" />`; the busy indicator stays live. web/api.ts chat route union now includes 'openrouter'. SiteFooter copyright uses `{'©'}`.
- Verified from assistant/: tsc --noEmit clean, vitest 261 passed / 1 skipped, vite build OK. No new dependencies, no commit.

## Session: review round 2 fixes (uncommitted work)
- Chat affordability now uses account-scoped profile projected cash (cash plus period income minus spend logs when enabled), falling back to P2P balance only when profile cash is unset. The deterministic answer still checks the weekly pace after cash. Added unit and `/api/chat` coverage for $500 profile cash, zero ledger balance, and an affordable $60 purchase.
- Every HTTP 5xx and network error now counts as a model outage, so the provider chain tries Gemini after OpenRouter 500/502. Added chain tests for both statuses.
- `/api/chat` starts a 50s deadline. The chain limits its primary to 45% of the remaining time and reserves the rest for its secondary, with a timeout even for a hanging provider. OpenRouter and Gemini cap each attempt to remaining time minus 1s and skip retries that cannot fit. Added fake-timer chain coverage and OpenRouter timeout-budget coverage.
- Added account-scoped, read-only `get_weekly_pace` with formatted budget, spent, left, and spendable cash; wired it into chat, prompt, and the AskTab tool label. Existing tool contexts remain optional. No new dependencies, no commit.
- Verified from assistant/: `npx tsc --noEmit` clean; `npx vitest run` 268 passed, 1 skipped (49 test files passed, 1 skipped).

## Session: orchestrated AI routing + wake + Settle redesign (2026-11-09) — UNCOMMITTED
- Root cause of "Can I afford a $60 night out" returning the plain ledger answer: production OpenRouter calls 404 "0 endpoints ... guardrail restrictions and data policy" (OpenRouter account privacy setting). Code now chains OpenRouter -> Gemini (GEMINI_API_KEY is set in Production), policy blocks skip straight to Gemini, all 5xx count as outages, 50s chat deadline, Gemini default gemini-2.5-flash-lite with gemini-flash-lite-latest fallback, new get_weekly_pace tool.
- Ledger wake: /api/wake fired on app load; client retries safe requests on "waking up" 503. GitHub keep-warm cron is throttled to every 3-7h; a reliable external pinger (cron-job.org) needs the owner.
- Mascot renamed Pip -> Settle (Mascot.tsx), redrawn with soft-3D SVG shading + pointer tilt; new sticky glass nav + mobile menu, Security section, SiteFooter (full/compact), glass app topbar, preloader.
- Tests 268 passed / 1 skipped; tsc clean; vite build OK. Codex review ended FAIL after 3 rounds with these open items:
  1. (high) fallback/get_weekly_pace treat P2P ledger balance as spendable cash when profile cash is unset; should report cash unknown.
  2. (medium) api.ts call() spreads init.headers into an object; a Headers instance would lose Idempotency-Key on retry (current callers pass plain objects).
  3. (medium) ConsumerApp capability refresh stops at 45s; a later ledger wake leaves signup disabled until reload.
  - Reviewer's copyright-sign finding is a false positive (file has UTF-8 ©).

## Session: cash-unknown afford answers (2026-11-09, uncommitted)
- `WeeklyFinance.spendableMinor` is now `number | null`. `/api/chat` finance passes null when `profile.walletCashMinor` is null (the projection is unchanged when cash is set); `get_weekly_pace` with no finance context defaults to null instead of `account.balanceMinor`.
- `get_weekly_pace` returns `spendableCash: null` + `cashKnown: false` when cash is unknown, and always returns `friendPaymentsBalance` (formatted P2P balance) as a separate, clearly named field. Tool description now says to never treat it as spendable cash.
- `fallback.ts` afford branch: with unknown cash it answers "You haven't entered your cash yet, so I can't tell if $X fits." plus the pace facts when a weekly pace is set, then "Your friend-payments balance is $Y, but that isn't your spending cash. Add your cash in Edit money snapshot…". Known-cash behaviour is unchanged.
- `agent.ts` system prompt gained one rule: cashKnown false means cash is unknown; never use the friend-payments balance as spending money.
- Tests: new fallback cases (unknown cash with and without a pace, unknown cash with no finance), new tools cases (null spendable -> spendableCash null/cashKnown false/friendPaymentsBalance set), new `/api/chat` case for the unset-cash path; older expectations that read the balance as cash were updated.
- Verified from assistant/: `npx tsc --noEmit` exit 0; `npx vitest run test/fallback.test.ts test/tools.test.ts test/app.test.ts test/agent.test.ts` -> 4 files, 46 tests passed. No new dependencies, no commit.

## Session: review fixes for fallback ordering, retry snapshot, readiness cap (uncommitted)
- `fallback.ts` (high): intent is decided up front with `isAfford = /\bafford\b|can i (spend|buy|go)|is it ok to spend|do i have enough/`; the afford body moved unchanged into the `answerAfford` closure and runs before the write refusal and before the income totals. "Can I afford to pay $60 for dinner?" and "Can I afford $60 after my paycheck?" now say cash is unknown; "send sam $60" / "pay jordan 20 for lunch" are still refused (isAfford false) and income questions still hit the income branch.
- `api.ts` (medium): `isRetrySafeHeaders(method, headers)` is the single decision point; `call()` computes `retrySafe` once from the outgoing `Headers` snapshot before the first fetch and uses that boolean in the loop, so a caller mutating `init.headers` mid-flight cannot unlock a retry. Exported `isRetrySafe(init)` still works and delegates.
- `readiness-poll.ts` (medium): new `runReadinessPoll({ probe, onResult, delays, capMs, probeTimeoutMs?, now, setTimer, clearTimer, isHidden })` records `deadline = now() + capMs` at start, stops scheduling and ignores late results once `now() >= deadline`, bounds each probe (`READINESS_PROBE_TIMEOUT_MS` 15s, a timeout counts as a failed probe), and re-arms the same gap while hidden under the same deadline. Each probe owns its timeout handle, so a stale probe's late answer cannot clear the current bound. `ConsumerApp.tsx` polling effect now just calls this helper.
- Tests: fallback +4 (afford-to-pay, afford-after-paycheck, pay-jordan refusal, income branch), wake-retry +1 (mutated caller headers are not retried), readiness-poll +4 (slow probe bounded by wall clock, stops on ready, cancel, hidden re-arm bounded).
- Verified from assistant/: `npx tsc --noEmit` exit 0; `npx vitest run test/fallback.test.ts test/wake-retry.test.ts test/readiness-poll.test.ts` -> 3 files, 46 tests passed (fallback 16, wake-retry 21, readiness-poll 9). No new dependencies, no commit.

## Session: orchestrated fix round for the three open Codex findings (2026-11-09) — UNCOMMITTED
- Cash unknown: chat finance/get_weekly_pace/fallback report cash as unknown when profile cash is unset; the P2P balance is shown separately as "friend-payments balance" and never treated as spending cash. Afford questions are answered before income totals; money-moving requests are refused by a structural rule (send/transfer/pay + amount, except "afford to pay" and "send me/us").
- Retry headers: call() builds one Headers snapshot and decides retry safety once from it, so Idempotency-Key survives plain objects, tuples and Headers instances.
- Sign-up readiness: runReadinessPoll (readiness-poll.ts) polls sequentially with backoff, ~5 min wall-clock cap, 15s abortable per-probe timeout, stops when sign-up opens; only for persistent identity.
- Full suite 305 passed / 1 skipped; tsc clean; vite build OK. Codex review gate: PASS.
- Remaining medium (non-blocking): "send me $20 so I can afford lunch" gets the afford answer instead of the refusal (read-only, moves no money); a probe aborted mid wake-retry sleep finishes the sleep before failing.

## Session: redesign rejected, back to main's look (2026-11-21) — UNCOMMITTED
- Owner rejected the "Statement" redesign. Reverted `redesign/unrecognizable` to main's content; the whole redesign is saved as `stash@{0}` ("statement redesign (rejected, kept for reference)"). Main's gold wax-seal logo, Instrument Serif, blue accent, gradient washes and glass are back.
- Small polish on main only: `signin.css` (sign-in button text was dark on blue; now white; serif h1; gold hairline on the aside) and `landing.css` (larger headline, gold glow behind the dial, firmer primary CTA). Build OK, vitest 1040 passed / 14 skipped. Not compared against the live site.
- Design review pass (Playwright audit of landing, Overview, Transactions, Insights; light + dark; 390px landing): merged 13px/14px text steps (`--t-sm` 14px), darker tag/badge/pill text on tints, 44px-class hit areas for inline links (invisible `::after`), 36px segmented-filter buttons. The audit's contrast numbers are unreliable for `color-mix`/glass backgrounds (it read ~1.0 for chips that are visibly fine); hand-checked: tags ~8:1. Not changed: Insights chart whitespace, heatmap cells 24px (dense data). Build OK, vitest 1040 passed / 14 skipped.
