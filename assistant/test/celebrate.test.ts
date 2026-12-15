import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  addQuickAmount,
  blobMood,
  buildNote,
  ctaLabel,
  INCOME_TILES,
} from '../src/web/app/add/add-logic.js';
import { AddSheet } from '../src/web/app/AddSheet.js';
import { celebrate, subscribeCelebrations, type CelebrationEvent } from '../src/web/app/celebrate/bus.js';
import { CelebrationLayer } from '../src/web/app/celebrate/CelebrationLayer.js';
import CelebrationScene from '../src/web/app/celebrate/CelebrationScene.js';
import {
  BIRD_FLIGHT_S,
  CLEANUP_PAD_MS,
  DURATION_MS,
  lifetimeMs,
  ribbonLabel,
  shouldCelebrate,
  trailEnd,
  trailPieces,
} from '../src/web/app/celebrate/plan.js';
import { merchantById } from '../src/web/app/merchants/catalog.js';

describe('celebration bus', () => {
  it('delivers events with rising ids and stops after unsubscribe', () => {
    const seen: CelebrationEvent[] = [];
    const off = subscribeCelebrations((event) => seen.push(event));
    celebrate('income', { amountMinor: 4500, label: 'Paycheck' });
    celebrate('spend', { amountMinor: 1799 });
    off();
    celebrate('milestone');
    expect(seen.map((e) => e.kind)).toEqual(['income', 'spend']);
    expect(seen[1]!.id).toBeGreaterThan(seen[0]!.id);
    expect(seen[0]).toMatchObject({ amountMinor: 4500, label: 'Paycheck' });
  });

  it('survives a listener that unsubscribes while it is called', () => {
    const calls = vi.fn();
    const off = subscribeCelebrations(() => { off(); calls(); });
    celebrate('spend');
    celebrate('spend');
    expect(calls).toHaveBeenCalledTimes(1);
  });
});

describe('celebration plan', () => {
  it('runs the bird 2.6-3.2 s and the coin flourish about 1.3 s, and cleans up after both', () => {
    expect(BIRD_FLIGHT_S).toBeGreaterThanOrEqual(2.6);
    expect(DURATION_MS.income / 1000).toBeLessThanOrEqual(3.2);
    expect(DURATION_MS.spend).toBeGreaterThanOrEqual(1100);
    expect(DURATION_MS.spend).toBeLessThanOrEqual(1400);
    for (const kind of ['income', 'spend', 'milestone'] as const) {
      expect(lifetimeMs(kind)).toBe(DURATION_MS[kind] + CLEANUP_PAD_MS);
    }
    expect(lifetimeMs('income')).toBeLessThanOrEqual(3600);
  });

  it('draws nothing under reduced motion', () => {
    expect(shouldCelebrate(true)).toBe(false);
    expect(shouldCelebrate(false)).toBe(true);
  });

  it('formats the ribbon: whole dollars plain, cents with two places, nothing for zero or junk', () => {
    expect(ribbonLabel(4500)).toBe('+$45');
    expect(ribbonLabel(123456)).toBe('+$1,234.56');
    expect(ribbonLabel(1799)).toBe('+$17.99');
    expect(ribbonLabel(0)).toBeNull();
    expect(ribbonLabel(-5)).toBeNull();
    expect(ribbonLabel(undefined)).toBeNull();
    expect(ribbonLabel(Number.NaN)).toBeNull();
  });

  it('seeds the same trail every time and keeps every piece inside the bird run', () => {
    const a = trailPieces(5, 42);
    expect(a).toEqual(trailPieces(5, 42));
    expect(a).not.toEqual(trailPieces(5, 43));
    expect(a.filter((p) => p.kind === 'coin')).toHaveLength(5);
    expect(a.filter((p) => p.kind === 'spark')).toHaveLength(5);
    for (const piece of a) {
      expect(piece.delay).toBeGreaterThan(0);
      expect(piece.scale).toBeGreaterThan(0.4);
    }
    expect(trailEnd(a)).toBeLessThanOrEqual(DURATION_MS.income / 1000);
  });
});

describe('celebration scenes (SSR)', () => {
  it('draws the money bird, a coin trail and the +$ ribbon for income', () => {
    const html = renderToStaticMarkup(createElement(CelebrationScene, { event: { id: 3, kind: 'income', amountMinor: 4500 } }));
    expect(html).toContain('cb-bird-scene');
    expect(html).toContain('cb-wing-near');
    expect(html).toContain('cb-wing-far');
    expect(html).toContain('+$45');
    expect((html.match(/data-piece="coin"/g) ?? []).length).toBe(5);
    expect(html).not.toContain('<img');
  });

  it('draws one coin with a ripple for a spend, and no ribbon', () => {
    const html = renderToStaticMarkup(createElement(CelebrationScene, { event: { id: 4, kind: 'spend', amountMinor: 1799 } }));
    expect(html).toContain('cb-coin-scene');
    expect(html).toContain('cb-ripple');
    expect(html).not.toContain('cb-ribbon');
    expect(html).not.toContain('cb-bird');
  });

  it('mounts an empty, aria-hidden, full-screen layer before anything is celebrated', () => {
    const html = renderToStaticMarkup(createElement(CelebrationLayer));
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('pointer-events:none');
    expect(html).toContain('position:fixed');
    expect(html).not.toContain('cb-');
  });
});

describe('add sheet helpers', () => {
  it('writes the place name first and keeps the typed note after a dot', () => {
    const apple = merchantById('apple')!;
    expect(buildNote({ merchant: apple, written: null }, '')).toBe('Apple');
    expect(buildNote({ merchant: apple, written: null }, ' airpods ')).toBe('Apple · airpods');
    expect(buildNote({ merchant: null, written: ' Joe’s pizza ' }, '')).toBe('Joe’s pizza');
    expect(buildNote(null, 'Coffee with Sam')).toBe('Coffee with Sam');
    expect(buildNote(null, '  ')).toBeUndefined();
  });

  it('labels the gold button with the verb and the amount', () => {
    expect(ctaLabel('spent', null)).toBe('Add spend');
    expect(ctaLabel('spent', 1799)).toBe('Add spend · $17.99');
    expect(ctaLabel('got', 5000)).toBe('Add income · $50');
    expect(ctaLabel('got', 123400)).toBe('Add income · $1,234');
  });

  it('adds quick amounts to what is typed', () => {
    expect(addQuickAmount(null, 5)).toBe('5');
    expect(addQuickAmount(1250, 10)).toBe('22.50');
    expect(addQuickAmount(2000, 20)).toBe('40');
  });

  it('moves the blob with the person: happy for income, scanning while typing, pointing at results', () => {
    const base = { mode: 'spent' as const, typing: false, query: '', resultCount: 0, placed: false, error: false, held: false, busy: false };
    expect(blobMood(base)).toBe('idle');
    expect(blobMood({ ...base, mode: 'got' })).toBe('happy');
    expect(blobMood({ ...base, query: 'app', typing: true, resultCount: 2 })).toBe('scanning');
    expect(blobMood({ ...base, query: 'app', resultCount: 2 })).toBe('pointing');
    expect(blobMood({ ...base, query: 'zzzz', resultCount: 0 })).toBe('scanning');
    expect(blobMood({ ...base, placed: true })).toBe('happy');
    expect(blobMood({ ...base, held: true })).toBe('thinking');
    expect(blobMood({ ...base, error: true, mode: 'got' })).toBe('alert');
    expect(INCOME_TILES.map((t) => t.label)).toEqual(['Paycheck', 'Side work', 'Gift', 'Refund', 'Other']);
  });
});

describe('AddSheet (SSR)', () => {
  const props = {
    open: true,
    onClose: () => undefined,
    me: { id: 'acct_1', name: 'Test' } as never,
    recent: [],
    onChanged: async () => undefined,
  };

  it('renders without touching window, with the combobox, popular logos and the gold button', () => {
    const html = renderToStaticMarkup(createElement(AddSheet, props));
    expect(html).toContain('role="combobox"');
    expect(html).toContain('aria-autocomplete="list"');
    expect(html).toContain('role="radiogroup"');
    expect(html).toContain('>Spent<');
    expect(html).toContain('>Got paid<');
    expect(html).toContain('aria-label="Amount"');
    expect(html).toContain('Search a place');
    expect(html).toContain('Popular places');
    expect(html).toContain('Starbucks');
    expect(html).toContain('as-cta');
    expect(html).toContain('Add spend');
    expect((html.match(/class="mt /g) ?? []).length).toBeGreaterThanOrEqual(12);
    expect(html).not.toContain('Frequent for you');
  });

  it('shows the premium income tiles in Got paid mode', () => {
    const html = renderToStaticMarkup(createElement(AddSheet, { ...props, initialMode: 'got' as const }));
    expect(html).toContain('Paycheck');
    expect(html).toContain('Side work');
    expect(html).toContain('Add income');
    expect(html).not.toContain('role="combobox"');
  });

  it('lists frequent places from recent spends', () => {
    const recent = [
      { id: 's1', amount: '$5.00', amountMinor: 500, category: 'dining', note: 'Starbucks', occurredAt: '2026-12-01T00:00:00Z' },
    ];
    const html = renderToStaticMarkup(createElement(AddSheet, { ...props, recent: recent as never }));
    expect(html).toContain('Frequent for you');
    expect(html).toContain('Log a recent spend again');
  });

  it('renders nothing when closed', () => {
    expect(renderToStaticMarkup(createElement(AddSheet, { ...props, open: false }))).toBe('');
  });
});
