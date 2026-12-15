import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import './styles/settings.css';
import { api, isApiError, type AccountRef, type AvatarConfig } from '../api.js';
import { defaultAvatarConfig } from './avatar-config.js';
import {
  credentialToJson,
  isPasskeyCancelled,
  passkeySupport,
  requestOptionsFromJson,
} from './passkeys.js';
import { AvatarStudio } from './AvatarStudio.js';
import { settingsTabLabel } from './AppShell.js';
import type { WalletData } from './data.js';
import { AppearancePanel } from './AppearancePanel.js';
import type { PalettePref, ShapePref, SurfacePref } from './appearance.js';
import type { DensityPref } from './density.js';
import { money } from './format.js';
import { moneyPlan } from './money-plan.js';
import { navigate, routeHref, SETTINGS_TABS, type SettingsTab } from './router.js';
import type { ThemePref } from './theme.js';
import { TrustTab } from './TrustTab.js';
import { Skeleton } from './ui.js';

/**
 * The security panels pull in passkeys, TOTP, session and audit code that most
 * settings visits never open. They load as one chunk when the security or
 * privacy tab renders.
 */
const TwoFactorRow = lazy(() => import('./SecuritySettings.js').then((mod) => ({ default: mod.TwoFactorRow })));
const PasskeysRow = lazy(() => import('./SecuritySettings.js').then((mod) => ({ default: mod.PasskeysRow })));
const SessionsRow = lazy(() => import('./SecuritySettings.js').then((mod) => ({ default: mod.SessionsRow })));
const AuditRow = lazy(() => import('./SecuritySettings.js').then((mod) => ({ default: mod.AuditRow })));
const DataPrivacyPanel = lazy(() => import('./SecuritySettings.js').then((mod) => ({ default: mod.DataPrivacyPanel })));

function SecurityFallback() {
  return (
    <div className="set-rows" role="status" aria-live="polite">
      <p className="set-copy muted">Loading security settings…</p>
      <Skeleton height={44} />
      <Skeleton height={44} />
    </div>
  );
}

export interface SettingsViewProps {
  tab: SettingsTab;
  name: string;
  email?: string;
  demo: boolean;
  me: AccountRef;
  data: WalletData | null;
  statementHref: string;
  theme: ThemePref;
  density: DensityPref;
  onTheme: (pref: ThemePref) => void;
  onDensity: (pref: DensityPref) => void;
  palette: PalettePref;
  shape: ShapePref;
  surface: SurfacePref;
  onPalette: (pref: PalettePref) => void;
  onShape: (pref: ShapePref) => void;
  onSurface: (pref: SurfacePref) => void;
  onResetAppearance: () => void;
  onSignOut: () => void;
  onEditBalances: () => void;
  onReload: () => Promise<void>;
  avatarConfig?: AvatarConfig | null;
  onProfile?: (next: { displayName: string; avatarConfig: AvatarConfig }) => void;
}

/** `/app/settings/<tab>`: one tab list, one panel stack per tab. */
export function SettingsView({
  tab,
  name,
  email,
  demo,
  me,
  data,
  statementHref,
  theme,
  density,
  onTheme,
  onDensity,
  palette,
  shape,
  surface,
  onPalette,
  onShape,
  onSurface,
  onResetAppearance,
  onSignOut,
  onEditBalances,
  onReload,
  avatarConfig,
  onProfile,
}: SettingsViewProps) {
  const real = !demo;
  const tabListRef = useRef<HTMLDivElement | null>(null);

  // On narrow screens the tab row scrolls sideways. Bring the current tab fully
  // into view (horizontal only, so the page does not jump).
  useEffect(() => {
    const list = tabListRef.current;
    const current = list?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!list || !current) return;
    const listRect = list.getBoundingClientRect();
    const tabRect = current.getBoundingClientRect();
    if (tabRect.right > listRect.right) list.scrollLeft += tabRect.right - listRect.right + 8;
    else if (tabRect.left < listRect.left) list.scrollLeft -= listRect.left - tabRect.left + 8;
  }, [tab]);

  return (
    <div className="v-view">
      <header className="v-head">
        <p className="ph-kicker">Account · preferences</p>
        <h1 className="v-title"><em className="ph-accent">Settings</em></h1>
      </header>

      <div className="set-layout">
        <nav className="set-tabs" aria-label="Settings">
          <div className="set-tab-list" ref={tabListRef}>
            {SETTINGS_TABS.map((entry) => (
              <a
                key={entry}
                className="set-tab"
                href={routeHref({ kind: 'app', section: 'settings', tab: entry })}
                aria-current={entry === tab ? 'page' : undefined}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  navigate({ kind: 'app', section: 'settings', tab: entry });
                }}
              >
                {settingsTabLabel(entry)}
              </a>
            ))}
          </div>
        </nav>

        <div className="set-content">
          {tab === 'profile' ? (
            <>
              <section className="v-panel set-panel glass" aria-labelledby="set-profile">
                <h2 id="set-profile">Profile</h2>
                <dl className="set-facts">
                  <div><dt>Name</dt><dd>{name}</dd></div>
                  <div>
                    <dt>Email</dt>
                    <dd>{demo ? <span className="muted">Sample household</span> : email ?? <span className="muted">Not set</span>}</dd>
                  </div>
                  <div><dt>Account id</dt><dd className="set-mono">{me.id}</dd></div>
                </dl>
              </section>

              <ProfileEditor
                name={name}
                demo={demo}
                avatarConfig={avatarConfig}
                onProfile={onProfile}
              />
            </>
          ) : null}

          {tab === 'security' ? (
            <>
              <section className="v-panel set-panel glass" aria-labelledby="set-session">
                <h2 id="set-session">Current session</h2>
                <p className="set-copy">
                  {demo ? 'Exploring the sample household.' : email ? `Signed in as ${email}` : 'Signed in on this browser.'}
                </p>
                <div className="row-wrap">
                  <button type="button" className="btn btn-sm" onClick={onSignOut}>
                    {demo ? 'Exit sample' : 'Sign out'}
                  </button>
                </div>
              </section>

              <section className="v-panel set-panel glass" aria-labelledby="set-signin">
                <h2 id="set-signin">Sign-in protection</h2>
                {!real ? <p className="set-copy muted">Sign in to a real account to use this.</p> : null}
                <Suspense fallback={<SecurityFallback />}>
                  <ul className="set-rows">
                    <TwoFactorRow real={real} />
                    <PasskeysRow real={real} />
                    <SessionsRow real={real} />
                    <AuditRow real={real} />
                  </ul>
                </Suspense>
                {demo ? (
                  <p className="set-copy muted">Google sign-in connects to an account, so it starts after you create one.</p>
                ) : (
                  <p className="set-copy">
                    <a className="set-link" href="/account-access">Connect or disconnect Google</a>
                  </p>
                )}
              </section>
            </>
          ) : null}

          {tab === 'privacy' ? (
            <>
              <section className="v-panel set-panel glass" aria-labelledby="set-data">
                <h2 id="set-data">Your data</h2>
                <p className="set-copy">Every ledger entry on this account, in a text file you can keep.</p>
                <div className="row-wrap">
                  <a className="btn btn-sm" href={statementHref}>Download statement</a>
                </div>
              </section>

              <section className="v-panel set-panel glass" aria-labelledby="set-integrity">
                <h2 id="set-integrity">Ledger integrity</h2>
                <p className="set-copy">
                  Run the checks against a real payment in your history, or open the console to read the ledger yourself.
                </p>
                <p className="set-copy"><a className="set-link" href="/ops">Open the engine console</a></p>
                <div className="set-embed">
                  <TrustTab me={me} data={data} embedded onSignedOut={onSignOut} />
                </div>
              </section>

              <section className="v-panel set-panel glass" aria-labelledby="set-retention">
                <h2 id="set-retention">Control and removal</h2>
                {!real ? <p className="set-copy muted">Sign in to a real account to use this.</p> : null}
                <Suspense fallback={<SecurityFallback />}>
                  <DataPrivacyPanel real={real} onSignOut={onSignOut} />
                </Suspense>
                <ul className="set-rows">
                  <PlannedRow label="Retention settings" description="Choose how long logs and backups are kept." milestone="M3" />
                </ul>
              </section>
            </>
          ) : null}

          {tab === 'integrations' ? (
            <>
              <section className="v-panel set-panel glass" aria-labelledby="set-import">
                <h2 id="set-import">Import spend logs from CSV</h2>
                {demo ? (
                  <p className="set-copy muted">
                    CSV import works for connected accounts. Create an account to import your own spend logs.
                    {' '}<a className="set-link" href="/signup">Create an account</a>
                  </p>
                ) : (
                  <SpendImport accountId={me.id} onChanged={onReload} />
                )}
              </section>

              <section className="v-panel set-panel glass" aria-labelledby="set-integrations">
                <h2 id="set-integrations">Connections</h2>
                <ul className="set-rows">
                  <PlannedRow label="Bank statement import" description="Read a statement export without editing it first." milestone="M3" />
                  <PlannedRow label="Bring your own API keys" description="Point P2P Ledger at the model provider you already pay for." milestone="M4" />
                  <PlannedRow label="Bank connector" description="Read balances and transactions directly from a bank." milestone="M3" />
                </ul>
              </section>
            </>
          ) : null}

          {tab === 'categories' ? (
            <section className="v-panel set-panel glass" aria-labelledby="set-categories">
              <h2 id="set-categories">Categories &amp; rules</h2>
              <p className="set-copy">
                Rules set a category when the descriptor contains a merchant and, optionally, when the amount is under a cap.
              </p>
              <p className="set-copy">
                Preview the affected spends before saving, then apply the rule to past spends in one step. Earlier versions stay in history.
              </p>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => navigate({ kind: 'app', section: 'rules' })}
              >
                Open rules
              </button>
            </section>
          ) : null}

          {tab === 'appearance' ? (
            <AppearancePanel
              theme={theme}
              density={density}
              palette={palette}
              shape={shape}
              surface={surface}
              onTheme={onTheme}
              onDensity={onDensity}
              onPalette={onPalette}
              onShape={onShape}
              onSurface={onSurface}
              onReset={onResetAppearance}
            />
          ) : null}

          {tab === 'balances' ? (
            <section className="v-panel set-panel glass" aria-labelledby="set-balances">
              <h2 id="set-balances">Balances &amp; budget</h2>
              {data ? <BalanceFigures data={data} /> : <p className="v-empty">Loading your wallet…</p>}
              <div className="row-wrap">
                <button type="button" className="btn btn-primary btn-sm" onClick={onEditBalances}>Edit balances</button>
              </div>
              <p className="set-copy muted">
                Cash and card balance you set, plus the weekly pace the overview measures against.
              </p>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** Same branch the security screens use when a sensitive action needs a fresh confirmation. */
function needsStepUp(error: unknown): boolean {
  return isApiError(error) && error.code === 'step_up_required';
}

function sameAvatar(a: AvatarConfig, b: AvatarConfig): boolean {
  return a.mode === b.mode
    && a.presetId === b.presetId
    && a.paletteId === b.paletteId
    && a.frameStyle === b.frameStyle
    && a.statusBadge === b.statusBadge;
}

function stepUpFailureMessage(error: unknown, mfaOn: boolean): string {
  if (isPasskeyCancelled(error)) {
    return mfaOn
      ? 'Passkey prompt cancelled. Use your authenticator code instead.'
      : 'Passkey prompt cancelled. Use your password instead.';
  }
  if (needsStepUp(error)) return 'That confirmation did not open a save window. Try again.';
  if (error instanceof Error && error.message.trim()) return error.message;
  return 'Could not confirm it is you.';
}

function SecuritySettingsLink() {
  return (
    <a
      className="set-link"
      href={routeHref({ kind: 'app', section: 'settings', tab: 'security' })}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        navigate({ kind: 'app', section: 'settings', tab: 'security' });
      }}
    >
      Settings → Security
    </a>
  );
}

const SAMPLE_PREVIEW = 'Preview only. This portrait stays on this screen and is not saved for the sample household.';

function ProfileEditor({
  name,
  demo,
  avatarConfig,
  onProfile,
}: {
  name: string;
  demo: boolean;
  avatarConfig?: AvatarConfig | null;
  onProfile?: (next: { displayName: string; avatarConfig: AvatarConfig }) => void;
}) {
  const savedAvatar = avatarConfig ?? defaultAvatarConfig();
  const [draftName, setDraftName] = useState(name);
  const [draft, setDraft] = useState<AvatarConfig>(savedAvatar);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [stepUp, setStepUp] = useState(false);
  const [credential, setCredential] = useState('');
  const [stepUpError, setStepUpError] = useState('');
  const [stepUpBusy, setStepUpBusy] = useState<'credential' | 'passkey' | null>(null);
  const [mfaOn, setMfaOn] = useState(false);
  const [passkeyCount, setPasskeyCount] = useState(0);
  const [factorsReady, setFactorsReady] = useState(false);
  const [factorsKnown, setFactorsKnown] = useState(false);
  const [passkeysSupported, setPasskeysSupported] = useState(false);
  const credentialRef = useRef<HTMLInputElement>(null);
  const samplePreview = demo && (
    draftName.trim() !== name.trim() || !sameAvatar(draft, savedAvatar)
  );

  useEffect(() => { setPasskeysSupported(passkeySupport()); }, []);

  useEffect(() => {
    setDraftName(name);
    setDraft(avatarConfig ?? defaultAvatarConfig());
  }, [name, avatarConfig]);

  useEffect(() => {
    if (!stepUp) return;
    let live = true;
    setFactorsReady(false);
    Promise.allSettled([api.mfa(), api.passkeys()]).then(([mfaResult, passkeyResult]) => {
      if (!live) return;
      const mfaKnown = mfaResult.status === 'fulfilled';
      const passkeysKnown = passkeyResult.status === 'fulfilled';
      setMfaOn(mfaKnown && mfaResult.value.enabled);
      setPasskeyCount(passkeysKnown ? passkeyResult.value.passkeys.length : 0);
      setFactorsKnown(mfaKnown && passkeysKnown);
      setFactorsReady(true);
    });
    return () => { live = false; };
  }, [stepUp]);

  useEffect(() => {
    if (stepUp && factorsReady) credentialRef.current?.focus();
  }, [stepUp, factorsReady]);

  async function persistProfile(): Promise<void> {
    const displayName = draftName.trim();
    const saved = await api.updateProfile({ displayName, avatarConfig: draft });
    onProfile?.({
      displayName: saved.displayName || displayName,
      avatarConfig: saved.avatarConfig ?? draft,
    });
    setStatus('Name and portrait saved.');
    setError('');
    setStepUp(false);
    setCredential('');
    setStepUpError('');
  }

  async function save() {
    const displayName = draftName.trim();
    if (!displayName) {
      setError('Enter the name you want on this account.');
      setStatus('');
      return;
    }
    if (displayName.length > 80) {
      setError('Use 80 characters or fewer.');
      setStatus('');
      return;
    }
    if (demo) {
      setError('');
      setStepUp(false);
      setStatus(SAMPLE_PREVIEW);
      return;
    }
    if (stepUp || stepUpBusy) return;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      await persistProfile();
    } catch (caught) {
      if (needsStepUp(caught)) {
        setStepUp(true);
        setCredential('');
        setStepUpError('');
        setError('');
      } else {
        setError(caught instanceof Error ? caught.message : 'Could not save your profile.');
      }
    } finally {
      setBusy(false);
    }
  }

  async function confirmStepUp(body: Parameters<typeof api.stepUp>[0]) {
    if (stepUpBusy || busy) return;
    setStepUpBusy('credential');
    setStepUpError('');
    setError('');
    try {
      await api.stepUp(body);
      await persistProfile();
    } catch (caught) {
      setStepUpError(stepUpFailureMessage(caught, mfaOn));
    } finally {
      setStepUpBusy(null);
    }
  }

  async function submitCredential() {
    const value = credential.trim();
    if (!factorsReady) return;
    if (!value) {
      setStepUpError(mfaOn ? 'Enter the code from your authenticator app.' : 'Enter your password.');
      return;
    }
    await confirmStepUp(mfaOn ? { code: value } : { password: value });
  }

  async function stepUpWithPasskey() {
    if (!factorsReady || stepUpBusy || busy) return;
    setStepUpBusy('passkey');
    setStepUpError('');
    setError('');
    try {
      const options = await api.stepUpPasskeyOptions();
      const assertion = await navigator.credentials.get({
        publicKey: requestOptionsFromJson(options),
      }) as PublicKeyCredential | null;
      if (!assertion) {
        setStepUpError(mfaOn
          ? 'The passkey prompt did not return a credential. Use your authenticator code instead.'
          : 'The passkey prompt did not return a credential. Use your password instead.');
        return;
      }
      await api.stepUp({ passkey: credentialToJson(assertion) });
      await persistProfile();
    } catch (caught) {
      setStepUpError(stepUpFailureMessage(caught, mfaOn));
    } finally {
      setStepUpBusy(null);
    }
  }

  const noSecondFactor = factorsReady && factorsKnown && !mfaOn && passkeyCount === 0;
  const offerPasskey = factorsReady && passkeysSupported && passkeyCount > 0;

  return (
    <section className="v-panel set-panel glass" aria-labelledby="set-profile-edit">
      <h2 id="set-profile-edit">Your details</h2>
      {demo ? <p className="set-copy muted">Create an account to keep a name and portrait. The sample household stays as it is.</p> : null}
      <form
        className="profile-form"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <label htmlFor="profile-name">Name</label>
        <input
          id="profile-name"
          value={draftName}
          autoComplete="name"
          maxLength={80}
          disabled={demo || busy || stepUpBusy !== null}
          onChange={(event) => { setDraftName(event.target.value); setError(''); setStatus(''); }}
        />
        <AvatarStudio
          name={draftName}
          value={draft}
          onChange={(next) => {
            setDraft(next);
            setError('');
            if (!demo) setStatus('');
          }}
        />
        {error ? <p className="error-text" role="alert">{error}</p> : null}
        {samplePreview ? <p role="status">{SAMPLE_PREVIEW}</p> : null}
        {!samplePreview && status ? <p role="status">{status}</p> : null}
        <div className="row-wrap">
          <button type="submit" className="btn btn-primary btn-44" disabled={demo || busy || stepUp || stepUpBusy !== null}>
            {busy ? 'Saving…' : 'Save profile'}
          </button>
        </div>
      </form>
      {stepUp ? (
        <form
          className="set-stepup"
          onSubmit={(event) => {
            event.preventDefault();
            void submitCredential();
          }}
        >
          {!factorsReady ? (
            <p className="set-copy" role="status">Checking how to confirm this save…</p>
          ) : (
            <>
              <p className="set-copy">
                {mfaOn
                  ? 'Enter the code from your authenticator app to save your profile.'
                  : 'Enter your password to save your profile.'}
              </p>
              {noSecondFactor ? (
                <p className="set-copy">
                  No authenticator or passkey is on. Turn one on under <SecuritySettingsLink />.
                  Until then, your password confirms this save.
                </p>
              ) : null}
              {offerPasskey ? (
                <div className="row-wrap">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={stepUpBusy !== null}
                    onClick={() => void stepUpWithPasskey()}
                  >
                    {stepUpBusy === 'passkey' ? 'Waiting for browser…' : 'Use a passkey'}
                  </button>
                </div>
              ) : null}
              <label htmlFor="profile-step-up">{mfaOn ? 'Authenticator code' : 'Password'}</label>
              <input
                id="profile-step-up"
                ref={credentialRef}
                type={mfaOn ? 'text' : 'password'}
                inputMode={mfaOn ? 'numeric' : undefined}
                autoComplete={mfaOn ? 'one-time-code' : 'current-password'}
                maxLength={mfaOn ? 20 : 72}
                disabled={stepUpBusy !== null}
                value={credential}
                onChange={(event) => setCredential(event.target.value)}
              />
              <div className="row-wrap">
                <button type="submit" className="btn btn-primary btn-sm" disabled={stepUpBusy !== null || !credential.trim()}>
                  {stepUpBusy === 'credential' ? 'Checking…' : 'Confirm'}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={stepUpBusy !== null}
                  onClick={() => { setStepUp(false); setCredential(''); setStepUpError(''); }}
                >
                  Cancel
                </button>
              </div>
            </>
          )}
          {stepUpError ? <p className="error-text" role="alert">{stepUpError}</p> : null}
        </form>
      ) : null}
    </section>
  );
}

function PlannedRow({ label, description, milestone }: { label: string; description: string; milestone: string }) {
  return (
    <li className="set-row">
      <span className="set-row-label">{label}</span>
      <span className="set-row-desc">{description}</span>
      <span className="planned">Planned · {milestone}</span>
    </li>
  );
}

function BalanceFigures({ data }: { data: WalletData }) {
  const plan = moneyPlan(data.view);
  return (
    <div className={`v-figs${plan.creditMinor > 0 ? ' v-figs-3' : ' v-figs-2'}`}>
      <div className="v-fig glass">
        <p className="v-fig-label">Cash</p>
        <p className="v-fig-value num">{plan.cashMinor === null ? 'Not set' : money(plan.cashMinor)}</p>
      </div>
      {plan.creditMinor > 0 ? (
        <div className="v-fig glass">
          <p className="v-fig-label">On cards</p>
          <p className="v-fig-value num is-neg">{money(plan.creditMinor)}</p>
        </div>
      ) : null}
      <div className="v-fig glass">
        <p className="v-fig-label">Weekly plan</p>
        <p className="v-fig-value num">{plan.budgetMinor === null ? 'Not set' : money(plan.budgetMinor)}</p>
      </div>
    </div>
  );
}

function SpendImport({ accountId, onChanged }: { accountId: string; onChanged?: () => Promise<void> }) {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  async function importFile() {
    if (!file) return;
    setError(''); setMessage(''); setBusy(true);
    try {
      if (file.size > 1_000_000) throw new Error('Choose a CSV smaller than 1 MB.');
      const result = await api.importSpends(accountId, await file.text());
      setMessage(`Imported ${result.imported} expenses. Skipped ${result.duplicates} duplicates.`);
      await onChanged?.();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  return (
    <div className="set-import">
      <p className="set-copy">Bring spending into Transactions and Insights. These logs do not move money. Requires a live wallet.</p>
      <p className="set-copy muted">Use YYYY-MM-DD dates and positive amounts such as 12.50. Include transactionId to catch duplicates across statements.</p>
      <a className="link-btn" download="settle-expenses.csv" href={'data:text/csv;charset=utf-8,' + encodeURIComponent('date,amount,category,note,transactionId\n2026-01-01,12.50,groceries,Weekly groceries,EXAMPLE-1\n')}>Download CSV template</a>
      <label htmlFor="expense-csv">Expense CSV (up to 2,000 rows)</label>
      <input id="expense-csv" type="file" accept=".csv,text/csv" disabled={busy} onChange={e => {
        setFile(e.target.files?.[0] ?? null); setError(''); setMessage('');
      }} />
      <div className="row-wrap">
        <button className="btn btn-sm" type="button" disabled={!file || busy} onClick={() => void importFile()}>
          {busy ? 'Importing…' : 'Import expenses'}
        </button>
      </div>
      {message ? <p role="status">{message}</p> : null}
      {error ? <p className="error-text" role="alert">{error}</p> : null}
    </div>
  );
}
