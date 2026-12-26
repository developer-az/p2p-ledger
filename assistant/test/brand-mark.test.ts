import { readFileSync, statSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BrandMark, BrandWordmark } from '../src/web/app/BrandMark.js';

describe('brand mark', () => {
  it('draws the mascot on a pearl coin', () => {
    const html = renderToStaticMarkup(createElement(BrandMark, { size: 26, title: 'P2P Ledger' }));
    expect(html).toContain('class="brand-mark"');
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="P2P Ledger"');
    expect(html).toContain('#fbf8f0');
    expect(html).toContain('#f5eedf');
    expect(html).not.toContain('<text');
    expect(html.match(/<svg/g)).toHaveLength(1);
  });

  it('keeps the P2P Ledger wordmark lockup', () => {
    const html = renderToStaticMarkup(createElement(BrandWordmark, { className: 'x' }));
    expect(html).toContain('brand-wordmark x');
    expect(html).toContain('>P2P<');
    expect(html).toContain('>Ledger<');
  });

  it('ships mascot icons and social card instead of the old dial', () => {
    const root = new URL('../public/', import.meta.url);
    const favicon = readFileSync(new URL('favicon.svg', root), 'utf8');
    expect(favicon).toContain('linearGradient id="tile"');
    expect(favicon).toContain('#fbf8f0');
    expect(favicon).not.toContain('#c8a96a');
    for (const name of ['favicon.svg', 'favicon-32.png', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'og-image.png']) {
      expect(statSync(new URL(name, root)).size, name).toBeGreaterThan(100);
    }
  });
});
