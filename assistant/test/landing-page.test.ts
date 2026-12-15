import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Welcome } from '../src/web/app/Welcome.js';
import { PracticeLedger } from '../src/server/practice-ledger.js';
import type { BootstrapResponse } from '../src/web/api.js';

function render() {
  const boot: BootstrapResponse = { live: false, practice: new PracticeLedger().bootstrap(), identity: {
    persistent: true, googleAvailable: false, signupAvailable: true, signinAvailable: true, passwordResetAvailable: false,
  } };
  return renderToStaticMarkup(createElement(Welcome, { boot, bootError: null, onStart: () => {} }));
}

describe('landing page', () => {
  it('renders without motion providers or a window', () => {
    expect(() => render()).not.toThrow();
  });

  it('has five sections in order, with short headlines and no numbered chapters', () => {
    const html = render();
    const ids = ['overview', 'pipeline', 'figures', 'security', 'run'];
    const positions = ids.map((id) => html.indexOf(`id="${id}"`));
    for (const p of positions) expect(p).toBeGreaterThan(-1);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    // No "01 / 02 / 03" chapter numerals, ghost numerals or editorial kickers.
    expect(html).not.toMatch(/ghost-num|lp-kicker|lp-num|>0[1-5]</);
    const heads = [...html.matchAll(/<h2[^>]*>(.*?)<\/h2>/g)].map((m) => m[1]!.replace(/<[^>]+>/g, ''));
    expect(heads.length).toBeGreaterThanOrEqual(5);
    for (const head of heads) expect(head.trim().split(/\s+/).length).toBeLessThanOrEqual(6);
  });

  it('has exactly one h1, and it says what the product does', () => {
    const html = render();
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html).toMatch(/<h1[^>]*>Know what’s <em[^>]*>safe<\/em> to spend\.<\/h1>/);
  });

  it('is short: well under the old essay length', () => {
    const text = render().replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(text.split(' ').length).toBeLessThan(520);
    // The old storytelling and spec-sheet phrases are gone.
    expect(text).not.toMatch(/five stages deeper|forecast think|what the repository enforces|story\. Follow|end to end/i);
  });

  it('offers the five pipeline stages as tabs, plus a purchase picker', () => {
    const html = render();
    for (const stage of ['Import', 'Reconcile', 'Resolve', 'Detect', 'Forecast']) expect(html).toContain(stage);
    expect(html).toContain('role="tablist"');
    expect(html.match(/role="tab"/g)).toHaveLength(5);
    expect(html.match(/role="tabpanel"/g)).toHaveLength(1);
    expect(html.match(/role="tab"[^>]*aria-selected="true"/g)).toHaveLength(1);
    for (const pick of ['Coffee', 'Apple', 'Netflix', 'Rent']) expect(html).toContain(`>${pick}<`);
    expect(html).toContain('aria-label="Pick a purchase"');
    expect(html).toContain('Replay');
    /* Self-hosting is the one piece still ahead of us. */
    expect(html).toContain('Planned · M8');
    expect(html).not.toMatch(/Partial · M[0-9]/);
  });

  it('labels the sample household and keeps the disclaimer', () => {
    const html = render();
    expect(html).toContain('Sample household');
    expect(html).toContain('Sample data only. Nothing here is real money.');
    expect(html).toContain('Synthetic household');
  });

  it('links to sign in, the sample household and the source', () => {
    const html = render();
    expect(html).toContain('href="/signin"');
    expect(html).toContain('Explore the sample household');
    expect(html).toContain('https://github.com/developer-az/p2p-ledger');
  });

  it('has no sky, cloud, confetti or old editorial type', () => {
    const html = render();
    expect(html).not.toMatch(/sky-|cloud|w-tape|confetti/i);
    expect(html).not.toMatch(/hl-italic|hl-pull|hl-gold-text|hl-sub|fig-serif lp-evidence|lp-evidence/);
  });

  it('draws the InkBlob mascot and the floating sample figure, decorative only', () => {
    const html = render();
    expect(html).toContain('ink-blob');
    expect(html).toContain('class="f3d-slice"');
    expect(html).toContain('Spent, last 30 days');
    expect(html).toContain('lp-stage');
    expect(html).toContain('lp-squish');
  });

  it('runs a tape strip of everyday places that assistive tech skips', () => {
    const html = render();
    const tape = html.match(/<div class="lp-tape"[^>]*>/);
    expect(tape?.[0]).toContain('aria-hidden="true"');
    for (const place of ['Coffee', 'Rent', 'Netflix', 'Paycheck']) expect(html.slice(html.indexOf('lp-tape'))).toContain(place);
  });

  it('keeps the section anchors the header links to', () => {
    const html = render();
    for (const id of ['overview', 'pipeline', 'figures', 'security', 'run']) {
      expect(html).toContain(`id="${id}"`);
    }
    for (const href of ['#pipeline', '#figures', '#security', '#run']) expect(html).toContain(`href="${href}"`);
  });

  it('uses no banned words', () => {
    expect(render()).not.toMatch(/spearheaded|innovative|dynamic|passionate|leveraged|synergized/i);
  });

  it('ships the interactive pieces: what-if lab, ask chips, pass, scroll dots, quickstart', () => {
    const html = render();
    expect(html).toContain('Ask the ledger');
    expect(html).toContain('aria-label="Suggested questions"');
    expect(html.match(/class="ask-chip"/g)).toHaveLength(4);
    expect(html.match(/type="range"/g)).toHaveLength(2);
    expect(html).toContain('Spend less');
    expect(html).toContain('New bill');
    expect(html).toContain('aria-label="Forecast horizon"');
    for (const d of ['30d', '60d', '90d']) expect(html).toContain(`>${d}<`);
    expect(html).toContain('Sample household wallet pass');
    expect(html).toContain('aria-label="Page sections"');
    expect(html.match(/class="lp-dot"/g)).toHaveLength(5);
    expect(html).toContain('Copy commands');
    expect(html).not.toContain('Vault ·');
  });

  it('keeps the security copy short and true to the repository', () => {
    const html = render();
    for (const title of ['Hashed passwords', 'Append-only books', '2FA and passkeys', 'Encrypted notes']) expect(html).toContain(title);
    expect(html).toContain('We never ask for your bank password.');
  });

  it('uses Archivo Black and the blackletter accent, never the old serif', () => {
    const root = new URL('../src/web/app/', import.meta.url);
    const css = readFileSync(new URL('styles/landing.css', root), 'utf8') + readFileSync(new URL('landing/story.css', root), 'utf8');
    expect(css).toContain('var(--font-display)');
    expect(css).toContain('var(--font-goth)');
    expect(css).not.toMatch(/Instrument|serif-legacy|italic/i);
    const html = render();
    expect(html).toContain('lp-goth');
    // The blackletter accent is a word or two: the wordmark and the closing word.
    expect(html.match(/class="[^"]*lp-goth[^"]*"/g)!.length).toBeLessThanOrEqual(3);
  });
  it('keeps content visible: no scroll-reveal opacity gate in markup or stylesheet', () => {
    const html = render();
    expect(html).not.toContain('js-reveal');
    expect(html).not.toMatch(/style="[^"]*opacity:\s*0/);
    const css = readFileSync(new URL('../src/web/app/styles/landing.css', import.meta.url), 'utf8');
    const source = readFileSync(new URL('../src/web/app/Welcome.tsx', import.meta.url), 'utf8');
    expect(css).not.toContain('js-reveal');
    expect(source).not.toContain('js-reveal');
    expect(css).not.toMatch(/\.lp-(section|rise)[^{]*\{[^}]*opacity:\s*0\b/);
  });

  it('never shows the live-ledger status chip on the landing page, while signed sessions keep it outside the demo', () => {
    expect(render()).not.toContain('ledger-chip');
    const source = readFileSync(new URL('../src/web/app/ConsumerApp.tsx', import.meta.url), 'utf8');
    const welcomeStart = source.indexOf('className="main main-welcome"');
    expect(welcomeStart).toBeGreaterThan(-1);
    const welcomeBranch = source.slice(welcomeStart, source.indexOf('</main>', welcomeStart));
    expect(welcomeBranch).not.toContain('LedgerConnecting');
    expect(welcomeBranch).not.toContain('ledger-chip');
    // Signed keeps its own chip, hidden for the practice demo; sign-in still shows it.
    expect(source).toContain('<LedgerConnecting show={ledgerConnecting && !demo} />');
    expect(source).toContain('<LedgerConnecting show={ledgerConnecting} />');
    expect(source.match(/<LedgerConnecting show=/g)).toHaveLength(2);
  });
});
