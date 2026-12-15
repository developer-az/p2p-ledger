import { useEffect, useRef, useState } from 'react';
import { api, type AccountRef, type AccountView, type BootstrapResponse, type CashForecast } from '../api.js';
import { PRACTICE_ANTHONY_ID } from '../practice-fixture.js';
import { BrandMark } from './BrandMark.js';
import { categoryLabel } from './categories.js';
import { Figure3D } from './Figure3D.js';
import { HeroBackdrop } from './HeroBackdrop.js';
import { InkBlob, type InkMood } from './InkBlob.js';
import { money } from './format.js';
import { landingFigures, type LandingFigures } from './landing-figures.js';
import { navigate, routeHref } from './router.js';
import type { Session } from './session.js';
import { ChapterRail } from './landing/ChapterRail.js';
import { HeroPass } from './landing/HeroPass.js';
import { Lab } from './landing/Lab.js';
import { PipelineStory } from './landing/PipelineStory.js';
import { Quickstart } from './landing/Quickstart.js';
import { Tape } from './landing/Tape.js';
import { SQUISH_MS, pointerOffset } from './landing/motion.js';
import { heroPassData } from './landing/story-data.js';
import './styles/landing.css';
import './landing/story.css';

const REPO = 'https://github.com/developer-az/p2p-ledger';
const DASH = '—';
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

/** True when the visitor asked for less motion. Safe without a window. */
function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia(REDUCED_MOTION).matches;
}

/** Real repository facts, each as a short label and a few words. */
const VAULT = [
  { title: 'Hashed passwords', body: 'Salted scrypt. Never stored plain.' },
  { title: 'Append-only books', body: 'Double-entry, checked for balance.' },
  { title: '2FA and passkeys', body: 'Row-level security in Postgres.' },
  { title: 'Encrypted notes', body: 'Sealed per user before storage.' },
];

export function Welcome({
  boot,
  bootError,
  onStart,
}: {
  boot: BootstrapResponse | null;
  bootError: string | null;
  onStart: (session: Session) => void;
}) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const squishTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [busy, setBusy] = useState<'demo' | null>(null);
  const [demoError, setDemoError] = useState<string | null>(null);
  const [view, setView] = useState<AccountView | null>(null);
  const [forecast, setForecast] = useState<CashForecast | null>(null);
  const [figures, setFigures] = useState<LandingFigures | null>(null);
  const [hoverMood, setHoverMood] = useState<InkMood | null>(null);
  const [squish, setSquish] = useState(false);

  const signinHref = routeHref({ kind: 'signin' });
  const practiceId = boot?.practice.focusAccountId ?? PRACTICE_ANTHONY_ID;

  /** Plain left clicks change the route in place; modified clicks keep the href. */
  const openSignin = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    navigate({ kind: 'signin' });
  };

  // Old links sent OAuth failures to the landing page with ?authError=…; the
  // sign-in page now owns that message, so forward the query and replace history.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const { search } = window.location;
    if (!new URLSearchParams(search).get('authError')) return;
    navigate({ kind: 'signin' }, { replace: true, search });
  }, []);

  useEffect(() => () => {
    if (squishTimer.current) clearTimeout(squishTimer.current);
  }, []);

  // The figures, the 90-day forecast and the ledger view all come from the sample
  // household, which the server seeds on read. Reading them here keeps the page
  // static in markup: cells hold their height and show an em dash until data arrives.
  useEffect(() => {
    let cancelled = false;
    setView(null);
    setForecast(null);
    setFigures(null);
    api.account(practiceId)
      .then((next) => {
        if (cancelled) return;
        setView(next);
        setFigures(landingFigures(next));
      })
      .catch(() => {
        if (cancelled) return;
        setFigures(null);
      });
    api.forecast(practiceId)
      .then((next) => {
        if (!cancelled) setForecast(next);
      })
      .catch(() => {
        if (!cancelled) setForecast(null);
      });
    return () => {
      cancelled = true;
    };
  }, [practiceId]);

  // Pointer parallax on the hero stage: only two custom properties change, and the
  // children turn them into transforms. Touch and reduced motion never write them.
  const onStageMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const el = stageRef.current;
    if (!el || event.pointerType === 'touch' || prefersReducedMotion()) return;
    const o = pointerOffset(el.getBoundingClientRect(), event.clientX, event.clientY);
    el.style.setProperty('--sx', String(o.x));
    el.style.setProperty('--sy', String(o.y));
  };
  const onStageLeave = () => {
    const el = stageRef.current;
    if (!el) return;
    el.style.setProperty('--sx', '0');
    el.style.setProperty('--sy', '0');
  };
  // A press squishes the blob and cheers it up for a moment.
  const onStageDown = () => {
    if (prefersReducedMotion()) return;
    setSquish(true);
    if (squishTimer.current) clearTimeout(squishTimer.current);
    squishTimer.current = setTimeout(() => setSquish(false), SQUISH_MS);
  };

  async function tryDemo() {
    if (!boot) return;
    setBusy('demo');
    setDemoError(null);
    try {
      // The sample household is always the practice household, even when the
      // live ledger is up. Seeding it through POST /api/demo used to create
      // real accounts in PostgreSQL, and since wallet routes started requiring
      // the owning sign-in session (commit 9709d6e), those unsigned demo
      // accounts were then rejected with 401 on every wallet read — the demo
      // opened, then immediately failed to load. Practice accounts are
      // explicitly exempt from that check, and they never touch the real
      // ledger. POST /api/demo stays for the /ops console only.
      let accounts: AccountRef[];
      let focusId: string;
      try {
        const seeded = await api.seedPracticeDemo();
        accounts = seeded.accounts;
        focusId = seeded.focusAccountId;
      } catch {
        accounts = boot.practice.accounts.map(({ id, owner }) => ({ id, owner }));
        focusId = boot.practice.focusAccountId;
      }
      const account = accounts.find((a) => a.id === focusId) ?? accounts[0];
      if (!account) throw new Error('No practice wallets are available.');
      onStart({ account, household: accounts, demo: true });
    } catch (e) {
      setDemoError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const exploreLabel = busy === 'demo' ? 'Opening the sample…' : 'Explore the sample household';
  const exploreDisabled = !boot || busy !== null;
  const mood: InkMood = busy ? 'thinking' : demoError || bootError ? 'alert' : squish ? 'happy' : hoverMood ?? 'idle';
  const pass = heroPassData(view, forecast);

  const hoverOn = (next: InkMood) => ({
    onPointerEnter: () => setHoverMood(next),
    onPointerLeave: () => setHoverMood(null),
    onFocus: () => setHoverMood(next),
    onBlur: () => setHoverMood(null),
  });

  const exploreButton = (
    <button
      type="button"
      className="lp-btn lp-btn-primary"
      onClick={() => void tryDemo()}
      disabled={exploreDisabled}
      {...hoverOn('happy')}
    >
      {exploreLabel}
    </button>
  );
  const actions = (
    <div className="lp-actions">
      {exploreButton}
      <a className="lp-btn lp-btn-secondary" href={signinHref} onClick={openSignin} {...hoverOn('pointing')}>
        Sign in
      </a>
      <a className="lp-link" href={REPO} target="_blank" rel="noopener noreferrer">View the source</a>
    </div>
  );

  return (
    <div className="lp">
      <div className="lp-dark lp-band">
        <HeroBackdrop variant="hero" />
        <div className="lp-band-veil" aria-hidden="true" />

        <header className="lp-header lp-wrap">
          <a className="lp-brand" href="/" aria-label="P2P Ledger home">
            <BrandMark size={22} />
            <span className="lp-wordmark" aria-hidden="true">
              <span className="lp-wordmark-a">P2P</span>
              <span className="lp-goth">Ledger</span>
            </span>
          </a>
          <nav className="lp-nav" aria-label="P2P Ledger">
            <a href="#pipeline">Demo</a>
            <a href="#figures">What-if</a>
            <a href="#security">Security</a>
            <a href="#run">Run it</a>
            <a href={REPO} target="_blank" rel="noopener noreferrer">Source</a>
            <a className="lp-btn lp-btn-secondary lp-nav-signin" href={signinHref} onClick={openSignin}>Sign in</a>
          </nav>
        </header>

        <section className="lp-hero lp-wrap" id="overview" aria-labelledby="lp-title">
          <div className="lp-hero-grid">
            <div className="lp-hero-copy">
              <p className="lp-sticker">Sample household · no signup</p>
              <h1 className="lp-h1" id="lp-title">
                Know what’s <em className="lp-chrome-text">safe</em> to spend.
              </h1>
              <p className="lp-lede">Your private ledger. Nothing hidden.</p>
              {actions}
              <p className="lp-fine">Sample data only. Nothing here is real money.</p>
              {demoError ? <p className="lp-error" role="alert">{demoError}</p> : null}
              {bootError ? <p className="lp-error" role="alert">{bootError}</p> : null}
            </div>

            <div
              className="lp-stage"
              ref={stageRef}
              onPointerMove={onStageMove}
              onPointerLeave={onStageLeave}
              onPointerDown={onStageDown}
            >
              <div className="lp-stage-blob" aria-hidden="true">
                <span className={`lp-squish${squish ? ' is-squish' : ''}`}>
                  <InkBlob size={236} mood={mood} gaze className="ink-blob--float" />
                </span>
              </div>
              <div className="lp-stage-pass">
                <HeroPass pass={pass} />
              </div>
              <div className="lp-stage-fig">
                <Figure3D
                  size="md"
                  tone="gold"
                  label="Spent, last 30 days"
                  value={figures ? money(figures.spend30dMinor) : DASH}
                  caption={figures?.topCategory && figures.topCategorySharePct != null
                    ? `${categoryLabel(figures.topCategory)}: ${figures.topCategorySharePct}%`
                    : 'Sample household'}
                />
              </div>
            </div>
          </div>
        </section>
      </div>

      <Tape />

      <section className="lp-zone lp-paper" id="pipeline" aria-labelledby="lp-pipeline-title">
        <div className="lp-wrap">
          <header className="lp-sec-head">
            <h2 className="lp-h2" id="lp-pipeline-title">Follow one <em className="lp-mark">purchase.</em></h2>
            <p className="lp-sub">Pick one. Watch it become a forecast.</p>
          </header>
          <PipelineStory forecast={forecast} />
        </div>
      </section>

      <section className="lp-zone lp-inkzone lp-dark" id="figures" aria-labelledby="lp-figures-title">
        <div className="lp-wrap">
          <header className="lp-sec-head">
            <h2 className="lp-h2" id="lp-figures-title">What <em className="lp-chrome-text">if?</em></h2>
            <p className="lp-sub">Drag a slider. The forecast moves.</p>
          </header>
          <Lab view={view} forecast={forecast} />
        </div>
      </section>

      <section className="lp-zone lp-chrome" id="security" aria-labelledby="lp-security-title">
        <div className="lp-wrap">
          <header className="lp-sec-head">
            <h2 className="lp-h2" id="lp-security-title">Locked <em className="lp-mark lp-mark--ink">down.</em></h2>
            <p className="lp-sub">We never ask for your bank password.</p>
          </header>
          <ul className="lp-vault">
            {VAULT.map((item) => (
              <li className="lp-vault-item" key={item.title}>
                <p className="lp-vault-title">{item.title}</p>
                <p className="lp-vault-body">{item.body}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="lp-zone lp-paper" id="run" aria-labelledby="lp-run-title">
        <div className="lp-wrap lp-run-grid">
          <header className="lp-sec-head">
            <h2 className="lp-h2" id="lp-run-title">Run it <em className="lp-mark">yourself.</em></h2>
            <p className="lp-sub">Docker Compose. Sample data included.</p>
            <p className="lp-sub">
              One-command self-host <span className="lp-tag is-planned">Planned · M8</span>
            </p>
          </header>
          <div className="lp-run-terminal">
            <Quickstart />
          </div>
        </div>
      </section>

      <section className="lp-dark lp-closer" aria-labelledby="lp-closer-title">
        <div className="lp-wrap lp-closer-inner">
          <div className="lp-closer-copy">
            <h2 className="lp-closer-line" id="lp-closer-title">
              Make it <span className="lp-goth lp-chrome-text">yours.</span>
            </h2>
            <p className="lp-lede">Open the sample. No signup.</p>
            {actions}
          </div>
          <div className="lp-closer-blob" aria-hidden="true">
            <InkBlob size={220} mood={hoverMood ?? 'happy'} gaze />
          </div>
        </div>
      </section>

      <ChapterRail />
    </div>
  );
}
