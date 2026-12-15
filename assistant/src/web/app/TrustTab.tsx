import { useEffect, useRef, useState } from 'react';
import './styles/trust.css';
import {
  api,
  isApiError,
  type AccountRef,
  type AuditEventRow,
  type AuthSessionRow,
  type Integrity,
  type MfaStatus,
  type PasskeySummary,
  type ReplayResult,
  type TamperReport,
} from '../api.js';
import type { WalletData } from './data.js';
import { isLedgerItem, buildFeed } from './feed.js';
import { dateTimeLabel, relativeTime } from './format.js';
import {
  credentialToJson,
  isPasskeyCancelled,
  passkeySupport,
  requestOptionsFromJson,
} from './passkeys.js';
import { navigate, routeHref } from './router.js';
import { loadSession } from './session.js';
import { Icon, Skeleton } from './ui.js';

type Run<T> = { state: 'idle' } | { state: 'running' } | { state: 'done'; value: T } | { state: 'error'; message: string };

type Loaded<T> = { ok: true; value: T } | { ok: false; message: string };

interface ShieldFacts {
  mfa: Loaded<MfaStatus>;
  passkeys: Loaded<PasskeySummary[]>;
  sessions: Loaded<AuthSessionRow[]>;
  events: Loaded<AuditEventRow[]>;
}

/** Events the shield is allowed to name. Anything else stays out of this list. */
const SHIELD_EVENT_LABELS: Record<string, string> = {
  new_device_login: 'New device signed in',
  password_changed: 'Password changed',
  password_reset_requested: 'Password reset requested',
  passkey_added: 'Passkey added',
  passkey_removed: 'Passkey removed',
  passkey_login: 'Signed in with a passkey',
};

const STEP_UP_RULE = 'Transfers of $250 or more, profile changes, and sign-out of other devices ask for a fresh code or passkey.';

function useRun<T>(fn: () => Promise<T>): [Run<T>, () => void] {
  const [run, setRun] = useState<Run<T>>({ state: 'idle' });
  const start = () => {
    setRun({ state: 'running' });
    fn().then((value) => setRun({ state: 'done', value })).catch((e: Error) => setRun({ state: 'error', message: e.message }));
  };
  return [run, start];
}

function Demo<T>({ title, plain, button, run, onRun, children }: {
  title: string;
  plain: string;
  button: string;
  run: Run<T>;
  onRun: () => void;
  children: (value: T) => React.ReactNode;
}) {
  return (
    <section className="card glass stack-sm">
      <h2>{title}</h2>
      <p className="muted">{plain}</p>
      <div><button type="button" className="btn btn-sm" onClick={onRun} disabled={run.state === 'running'}>{run.state === 'running' ? 'Running…' : button}</button></div>
      {run.state === 'error' ? <p className="error-text" role="alert">{run.message}</p> : null}
      {run.state === 'done' ? <div className="card-flat" aria-live="polite">{children(run.value)}</div> : null}
    </section>
  );
}

/** Sample household, a signed-in account, or a browser with no account session. */
function accountKind(): 'sample' | 'real' | 'unsigned' {
  const session = loadSession();
  if (session?.demo === true) return 'sample';
  if (session?.user) return 'real';
  return 'unsigned';
}

function failureMessage(reason: unknown): string {
  if (reason instanceof Error && reason.message.trim()) return reason.message;
  return 'Could not load this.';
}

function settle<T>(result: PromiseSettledResult<T>): Loaded<T> {
  if (result.status === 'fulfilled') return { ok: true, value: result.value };
  return { ok: false, message: failureMessage(result.reason) };
}

function countPhrase(count: number, singular: string, plural: string): string {
  if (count === 0) return 'None';
  const noun = count === 1 ? singular : plural;
  return `${count.toLocaleString()} ${noun}`;
}

function latestShieldEvents(events: AuditEventRow[]): AuditEventRow[] {
  return events
    .filter((event) => Object.prototype.hasOwnProperty.call(SHIELD_EVENT_LABELS, event.type))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, 5);
}

function problemLines(facts: ShieldFacts): string[] {
  const failed: { label: string; message: string }[] = [];
  if (!facts.mfa.ok) failed.push({ label: 'Two-factor', message: facts.mfa.message });
  if (!facts.passkeys.ok) failed.push({ label: 'Passkeys', message: facts.passkeys.message });
  if (!facts.sessions.ok) failed.push({ label: 'Active sessions', message: facts.sessions.message });
  if (!facts.events.ok) failed.push({ label: 'Security events', message: facts.events.message });
  const grouped = new Map<string, string[]>();
  for (const item of failed) {
    const labels = grouped.get(item.message) ?? [];
    labels.push(item.label);
    grouped.set(item.message, labels);
  }
  return [...grouped].map(([message, labels]) => `${labels.join(', ')}: ${message}`);
}

function needsStepUp(error: unknown): boolean {
  return isApiError(error) && error.code === 'step_up_required';
}

function stepUpFailureMessage(error: unknown, mfaOn: boolean): string {
  if (isPasskeyCancelled(error)) {
    return mfaOn
      ? 'Passkey prompt cancelled. Use your authenticator code instead.'
      : 'Passkey prompt cancelled. Use your password instead.';
  }
  if (needsStepUp(error)) return 'That confirmation did not open a sign-out window. Try again.';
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

/** Signed-in accounts only. The sample household has no sessions to end. */
function SignOutDevices({ onSignedOut }: { onSignedOut?: () => void }) {
  const [error, setError] = useState('');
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

  useEffect(() => { setPasskeysSupported(passkeySupport()); }, []);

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

  async function endSessions(): Promise<void> {
    await api.logoutAll();
    onSignedOut?.();
  }

  async function start() {
    if (stepUp || busy || stepUpBusy) return;
    setBusy(true);
    setError('');
    try {
      await endSessions();
    } catch (caught) {
      if (needsStepUp(caught)) {
        setStepUp(true);
        setCredential('');
        setStepUpError('');
        setError('');
      } else {
        setError(caught instanceof Error ? caught.message : 'Could not sign out other devices.');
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
      await endSessions();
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
      await endSessions();
    } catch (caught) {
      setStepUpError(stepUpFailureMessage(caught, mfaOn));
    } finally {
      setStepUpBusy(null);
    }
  }

  const noSecondFactor = factorsReady && factorsKnown && !mfaOn && passkeyCount === 0;
  const offerPasskey = factorsReady && passkeysSupported && passkeyCount > 0;

  return (
    <div className="trust-signout">
      <p className="trust-shield-copy">
        Ends every session on this account, including this browser.
      </p>
      <div>
        <button type="button" className="btn btn-sm" disabled={busy || stepUp || stepUpBusy !== null} onClick={() => void start()}>
          {busy ? 'Signing out…' : 'Sign out other devices'}
        </button>
      </div>
      {error ? <p className="error-text" role="alert">{error}</p> : null}
      {stepUp ? (
        <form
          className="set-stepup"
          onSubmit={(event) => {
            event.preventDefault();
            void submitCredential();
          }}
        >
          {!factorsReady ? (
            <p className="set-copy" role="status">Checking how to confirm this sign-out…</p>
          ) : (
            <>
              <p className="set-copy">
                {mfaOn
                  ? 'Enter the code from your authenticator app to sign out every device.'
                  : 'Enter your password to sign out every device.'}
              </p>
              {noSecondFactor ? (
                <p className="set-copy">
                  No authenticator or passkey is on. Turn one on under <SecuritySettingsLink />.
                  Until then, your password confirms this sign-out.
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
              <label htmlFor="shield-step-up">{mfaOn ? 'Authenticator code' : 'Password'}</label>
              <input
                id="shield-step-up"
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
    </div>
  );
}

function SecurityShield({ onSignedOut }: { onSignedOut?: () => void }) {
  const kind = accountKind();
  const [facts, setFacts] = useState<ShieldFacts | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (kind !== 'real') return;
    let cancelled = false;
    setFacts(null);
    Promise.allSettled([
      api.mfa(),
      api.passkeys(),
      api.sessions(),
      api.audit(),
    ]).then(([mfa, passkeys, sessions, audit]) => {
      if (cancelled) return;
      const passkeyResult = settle(passkeys);
      const sessionResult = settle(sessions);
      const auditResult = settle(audit);
      setFacts({
        mfa: settle(mfa),
        passkeys: passkeyResult.ok
          ? { ok: true, value: passkeyResult.value.passkeys }
          : passkeyResult,
        sessions: sessionResult.ok
          ? { ok: true, value: sessionResult.value.sessions }
          : sessionResult,
        events: auditResult.ok
          ? { ok: true, value: auditResult.value.events }
          : auditResult,
      });
    });
    return () => { cancelled = true; };
  }, [kind, attempt]);

  const problems = facts ? problemLines(facts) : [];
  const events = facts?.events.ok ? latestShieldEvents(facts.events.value) : [];

  return (
    <section className="card glass trust-shield" aria-labelledby="security-shield" aria-busy={kind === 'real' && facts === null}>
      <h2 id="security-shield">Security Shield</h2>

      {kind === 'sample' ? (
        <p className="trust-shield-copy">The sample household does not have sign-in security.</p>
      ) : null}

      {kind === 'unsigned' ? (
        <p className="trust-shield-copy">This browser is not signed in, so there is no sign-in security to show.</p>
      ) : null}

      {kind === 'real' && facts === null ? (
        <div className="trust-shield-loading" role="status" aria-live="polite">
          <p className="trust-shield-copy">Loading sign-in security…</p>
          <Skeleton height={18} />
          <Skeleton height={18} />
          <Skeleton height={18} />
        </div>
      ) : null}

      {kind === 'real' && facts ? (
        <>
          <dl className="trust-facts">
            <div>
              <dt>Two-factor</dt>
              <dd className={facts.mfa.ok ? (facts.mfa.value.enabled ? 'trust-on' : undefined) : 'trust-missing'}>
                {facts.mfa.ok ? (facts.mfa.value.enabled ? 'On' : 'Off') : 'Unavailable'}
              </dd>
            </div>
            <div>
              <dt>Passkeys</dt>
              <dd className={facts.passkeys.ok ? undefined : 'trust-missing'}>
                {facts.passkeys.ok ? countPhrase(facts.passkeys.value.length, 'passkey', 'passkeys') : 'Unavailable'}
              </dd>
            </div>
            <div>
              <dt>Active sessions</dt>
              <dd className={facts.sessions.ok ? undefined : 'trust-missing'}>
                {facts.sessions.ok
                  ? countPhrase(facts.sessions.value.length, 'session', 'sessions')
                  : 'Unavailable'}
              </dd>
            </div>
          </dl>

          <p className="trust-shield-rule">{STEP_UP_RULE}</p>

          <div className="trust-events-block">
            <h3>Latest security events</h3>
            {facts.events.ok && events.length === 0 ? (
              <p className="trust-shield-copy">No new-device, password, or passkey events yet.</p>
            ) : null}
            {facts.events.ok && events.length > 0 ? (
              <ul className="trust-events">
                {events.map((event) => (
                  <li key={event.id}>
                    <span className="trust-event-label">{SHIELD_EVENT_LABELS[event.type]}</span>
                    <span className="trust-event-when">
                      <time dateTime={event.at}>{relativeTime(event.at)}</time>
                      {event.device ? ` · ${event.device}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            {!facts.events.ok ? (
              <p className="trust-shield-copy">Security events could not be loaded.</p>
            ) : null}
          </div>

          <SignOutDevices onSignedOut={onSignedOut} />

          {problems.length > 0 ? (
            <div className="trust-shield-alert" role="alert">
              {problems.map((line) => <p key={line} className="error-text">{line}</p>)}
              <div>
                <button type="button" className="btn btn-sm" onClick={() => setAttempt((n) => n + 1)}>
                  Reload security status
                </button>
              </div>
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

export function TrustTab({
  me,
  data,
  embedded = false,
  onSignedOut,
}: {
  me: AccountRef;
  data: WalletData | null;
  embedded?: boolean;
  onSignedOut?: () => void;
}) {
  const [integrity, setIntegrity] = useState<Integrity | null>(null);
  const [integrityError, setIntegrityError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.integrity().then((i) => { if (!cancelled) setIntegrity(i); }).catch((e: Error) => { if (!cancelled) setIntegrityError(e.message); });
    return () => { cancelled = true; };
  }, []);

  // The demos need a real, completed ledger entry to act on.
  const completed = data ? buildFeed(data.view).find((i) => isLedgerItem(i) && i.transferId && i.kind !== 'declined') : undefined;
  const transferId = completed?.transferId ?? null;

  const [replay, runReplay] = useRun<ReplayResult>(() => api.replay(me.id, transferId!));
  const [tamper, runTamper] = useRun<TamperReport>(() => api.tamper(me.id, transferId!));

  return (
    <div className={embedded ? 'trust-embedded stack' : 'stack'}>
      {!embedded ? (
        <div>
          <h1 className="page-title">Trust</h1>
          <p className="page-sub">Sign-in protection on this account, and the checks that keep the ledger honest.</p>
        </div>
      ) : null}

      <SecurityShield onSignedOut={onSignedOut} />

      <section className="card glass" aria-labelledby="health">
        <h2 id="health">Ledger health</h2>
        {integrityError ? <p className="muted" style={{ marginTop: 8 }}>{integrityError}</p> : !integrity ? <Skeleton height={60} /> : (
          <div className={`notice ${integrity.balanced ? 'notice-good' : 'notice-bad'}`} style={{ marginTop: 10 }}>
            <div className="row">
              <Icon name={integrity.balanced ? 'shield' : 'alert'} />
              <strong>{integrity.balanced ? 'Every payment balances' : 'Something does not add up'}</strong>
            </div>
            <p style={{ marginTop: 6 }} className="muted">
              {integrity.entryCount.toLocaleString()} ledger lines across {integrity.transferCount.toLocaleString()} payments sum to {integrity.entriesSum}.
              {' '}{integrity.unbalancedTransfers} unbalanced, {integrity.accountsDrifted} wallets out of step. Checked {dateTimeLabel(integrity.checkedAt)}.
              {integrity.source === 'practice' ? ' This ledger is in memory on this server and will not survive a restart.' : ''}
            </p>
          </div>
        )}
      </section>

      {!transferId ? (
        <div className="notice">Integrity checks run against ledger entries in your history. This account has none yet.</div>
      ) : null}

      <div className="grid-2">
        <Demo title="Paying twice by accident" button="Retry the same payment" run={replay} onRun={runReplay} plain="Phones drop connections, so apps retry. Every payment carries a unique key, and sending it again returns the original result instead of charging again.">
          {(r) => <p>{r.replayed ? 'The ledger recognised the retry and returned the original payment.' : 'This was the first attempt.'} Ledger lines: {r.entriesBefore} before, {r.entriesAfter} after. Balance stayed {r.balanceAfter}.</p>}
        </Demo>
        <Demo title="Editing history" button="Try to rewrite a payment" run={tamper} onRun={runTamper} plain="Ledger lines are append-only. We attempt to change and delete a real payment using SQL, and the database itself refuses.">
          {(t) => <ul className="stack-sm" style={{ margin: 0, paddingLeft: 18 }}>{t.attempts.map((a) => <li key={a.attempt}><strong>{a.attempt}:</strong> {a.refused ? 'refused' : 'allowed'}. <span className="faint">{a.databaseSaid}</span></li>)}</ul>}
        </Demo>
      </div>

      <section className="card glass stack-sm">
        <h2>What the assistant can see</h2>
        <p className="muted">The Ask tab answers questions using read-only tools scoped to the wallet you are viewing. It can look things up and explain them. It cannot send money, change a balance or read another wallet.</p>
      </section>

      <section className="card glass stack-sm">
        <h2>What P2P Ledger is not</h2>
        <ul style={{ margin: 0, paddingLeft: 18 }} className="muted">
          <li>Not a bank. No real money moves and nothing here is regulated.</li>
          <li>The ledger still addresses a wallet by its id.</li>
          <li>The hosted version publishes events to a log, not to a message broker.</li>
        </ul>
        <div className="row-wrap">
          <a className="btn btn-sm" href="/ops">Engineering console</a>
          <a className="btn btn-sm" href="https://github.com/developer-az/p2p-ledger" target="_blank" rel="noreferrer">Source on GitHub</a>
        </div>
      </section>
    </div>
  );
}
