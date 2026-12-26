import './styles/fonts.css';
import { useState } from 'react';
import { BrandMark, BrandWordmark } from './BrandMark.js';
import { GoogleButton } from './GoogleButton.js';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';

export function GoogleSignIn() {
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  return <div className="app auth-page">
    <header className="auth-header"><a className="brand" href="/" aria-label="P2P Ledger home"><BrandMark size={24} /><BrandWordmark className="brand-word" /></a><a href="/signin">Use email instead</a></header>
    <main className="auth-main" id="main">
      <section className="auth-panel" aria-labelledby="auth-title">
        <span className="auth-eyebrow">Your P2P Ledger account</span>
        <h1 id="auth-title">Sign in to P2P Ledger with Google</h1>
        <p className="auth-intro">Sign in or create an account to keep your budget and logged spending together.</p>
        <div className="auth-permissions"><span aria-hidden="true">↗</span><div><strong>You choose what to share.</strong><p>Google shares your name, email and account ID. P2P Ledger doesn’t request access to your Gmail, Drive or contacts.</p></div></div>
        <label className="auth-consent"><input type="checkbox" checked={accepted} disabled={busy} onChange={e => setAccepted(e.target.checked)} /><span>I’m 18 or older and live in the United States. I agree to the <a href="/terms" target="_blank" rel="noopener">Terms</a> and have read the <a href="/privacy" target="_blank" rel="noopener">Privacy notice</a>.</span></label>
        <GoogleButton disabled={!accepted} busy={busy} onClick={() => { setBusy(true); window.location.assign('/api/auth/google/start?accepted=1'); }} />
        <p className="auth-footnote">Google then asks which account to use.</p>
      </section>
      <p className="auth-help">Need help? <a href="mailto:Az040205@gmail.com">Contact support</a></p>
    </main>
    <footer className="auth-footer"><span>P2P Ledger · Personal spending ledger</span><nav aria-label="Legal"><a href="/privacy">Privacy</a><a href="/terms">Terms</a></nav></footer>
  </div>;
}
