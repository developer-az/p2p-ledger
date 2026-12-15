import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { AppearancePanel } from '../src/web/app/AppearancePanel.js';
import {
  DEFAULT_APPEARANCE,
  DEFAULT_PALETTE,
  DEFAULT_SHAPE,
  DEFAULT_SURFACE,
  PALETTES,
  PALETTE_KEY,
  SHAPES,
  SHAPE_KEY,
  SURFACES,
  SURFACE_KEY,
  applyAppearance,
  applyPalette,
  applyShape,
  applySurface,
  readAppearance,
  readPalette,
  readShape,
  readSurface,
  savePalette,
  saveShape,
  saveSurface,
  type AppearanceDocument,
  type AppearanceStorage,
} from '../src/web/app/appearance.js';

function fakeStorage(initial: Record<string, string> = {}): AppearanceStorage & { data: Record<string, string> } {
  const data: Record<string, string> = { ...initial };
  return {
    data,
    getItem: (key) => (Object.hasOwn(data, key) ? (data[key] as string) : null),
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

const throwingStorage: AppearanceStorage = {
  getItem() {
    throw new Error('storage blocked');
  },
  setItem() {
    throw new Error('storage blocked');
  },
};

function fakeDoc(): AppearanceDocument & { documentElement: { dataset: Record<string, string> } } {
  return { documentElement: { dataset: {} as Record<string, string> } };
}

const CASES = [
  ['palette', PALETTE_KEY, PALETTES, DEFAULT_PALETTE, readPalette, savePalette, applyPalette],
  ['shape', SHAPE_KEY, SHAPES, DEFAULT_SHAPE, readShape, saveShape, applyShape],
  ['surface', SURFACE_KEY, SURFACES, DEFAULT_SURFACE, readSurface, saveSurface, applySurface],
] as const;

describe.each(CASES)('%s preference', (name, key, values, fallback, read, save, apply) => {
  it('uses the settle-<name> key and the documented default', () => {
    expect(key).toBe(`settle-${name}`);
    expect(values).toContain(fallback);
    expect(read(fakeStorage())).toBe(fallback);
  });

  it.each([...values])('reads and round-trips %s', (value) => {
    expect(read(fakeStorage({ [key]: value }))).toBe(value);
    const store = fakeStorage();
    (save as (v: string, s: AppearanceStorage) => void)(value, store);
    expect(store.data[key]).toBe(value);
    expect(read(store)).toBe(value);
  });

  it('falls back on invalid, empty or unreadable values', () => {
    expect(read(fakeStorage({ [key]: 'neon' }))).toBe(fallback);
    expect(read(fakeStorage({ [key]: '' }))).toBe(fallback);
    expect(read(throwingStorage)).toBe(fallback);
    expect(read(null)).toBe(fallback);
  });

  it('never throws when saving to a blocked or missing store', () => {
    expect(() => (save as (v: string, s: AppearanceStorage | null) => void)(values[0] as string, throwingStorage)).not.toThrow();
    expect(() => (save as (v: string, s: AppearanceStorage | null) => void)(values[0] as string, null)).not.toThrow();
  });

  it(`mirrors onto data-${name} and tolerates a missing document`, () => {
    const doc = fakeDoc();
    (apply as (v: string, d: AppearanceDocument | null) => void)(values[values.length - 1] as string, doc);
    expect(doc.documentElement.dataset[name]).toBe(values[values.length - 1]);
    expect(() => (apply as (v: string, d: AppearanceDocument | null) => void)(values[0] as string, null)).not.toThrow();
  });

  it('is safe on the server: no window, no document, no localStorage', () => {
    vi.stubGlobal('localStorage', undefined);
    vi.stubGlobal('document', undefined);
    try {
      expect(read()).toBe(fallback);
      expect(() => (save as (v: string) => void)(values[0] as string)).not.toThrow();
      expect(() => (apply as (v: string) => void)(values[0] as string)).not.toThrow();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('appearance as a set', () => {
  it('defaults are Chrome, Soft and Matte', () => {
    expect(DEFAULT_APPEARANCE).toEqual({ palette: 'chrome', shape: 'soft', surface: 'matte' });
    expect(readAppearance(fakeStorage())).toEqual(DEFAULT_APPEARANCE);
  });

  it('reads and applies all three', () => {
    const prefs = readAppearance(fakeStorage({ [PALETTE_KEY]: 'acid', [SHAPE_KEY]: 'sharp', [SURFACE_KEY]: 'outline' }));
    expect(prefs).toEqual({ palette: 'acid', shape: 'sharp', surface: 'outline' });
    const doc = fakeDoc();
    applyAppearance(prefs, doc);
    expect(doc.documentElement.dataset).toEqual({ palette: 'acid', shape: 'sharp', surface: 'outline' });
  });
});

describe('theme-init.js stays in sync with appearance.ts', () => {
  const script = readFileSync(new URL('../public/theme-init.js', import.meta.url), 'utf8');

  it('knows every key, value and default', () => {
    for (const key of [PALETTE_KEY, SHAPE_KEY, SURFACE_KEY]) expect(script).toContain(`'${key}'`);
    for (const value of [...PALETTES, ...SHAPES, ...SURFACES]) expect(script).toContain(`'${value}'`);
    expect(script).toContain(`'${DEFAULT_PALETTE}'`);
    expect(script).toContain(`'${DEFAULT_SHAPE}'`);
    expect(script).toContain(`'${DEFAULT_SURFACE}'`);
  });

  it('runs against a stub DOM: valid values apply, invalid ones fall back, nothing throws', () => {
    const run = (stored: Record<string, string>) => {
      const dataset: Record<string, string> = {};
      const metas: { content: string }[] = [];
      const doc = {
        documentElement: { dataset },
        querySelectorAll: () => ({ forEach: (fn: (m: unknown) => void) => metas.forEach(fn) }),
      };
      const ls = { getItem: (k: string) => stored[k] ?? null };
      new Function('document', 'localStorage', script)(doc, ls);
      return dataset;
    };
    expect(run({})).toMatchObject({ density: 'comfortable', palette: 'chrome', shape: 'soft', surface: 'matte' });
    expect(run({ 'settle-palette': 'blood', 'settle-shape': 'round', 'settle-surface': 'glass', 'settle-theme': 'dark' })).toMatchObject({
      theme: 'dark',
      palette: 'blood',
      shape: 'round',
      surface: 'glass',
    });
    expect(run({ 'settle-palette': 'gold', 'settle-shape': '??', 'settle-surface': '' })).toMatchObject({
      palette: 'chrome',
      shape: 'soft',
      surface: 'matte',
    });
  });
});

describe('tokens.css palettes', () => {
  const css = readFileSync(new URL('../src/web/app/styles/tokens.css', import.meta.url), 'utf8');
  const KEYS = ['accent', 'accent-ink', 'brand-gold', 'gold-hi', 'gold-lo', 'gold-ink', 'grad-gold', 'metal-hi', 'metal-mid', 'on-metal', 'hi-rgb', 'mid-rgb'];

  it.each(['acid', 'blood', 'bullion'])('%s defines the same keys for light and dark', (name) => {
    const blocks = [...css.matchAll(new RegExp(`\\[data-palette="${name}"\\][^{]*\\{([^}]*)\\}`, 'g'))].map((m) => m[1] as string);
    expect(blocks.length).toBe(3);
    for (const block of blocks) for (const key of KEYS) expect(block).toContain(`--${key}:`);
  });

  it('defines shape and surface overrides for every option', () => {
    for (const shape of SHAPES) expect(css).toContain(`[data-shape="${shape}"]`);
    // Glass is the material in the bases; Matte and Outline restyle it.
    for (const surface of ['matte', 'outline']) expect(css).toContain(`[data-surface="${surface}"]`);
    expect(SURFACES).toContain('glass');
  });
});

describe('Settings > Appearance panel', () => {
  const noop = () => undefined;
  const render = (overrides: Record<string, unknown> = {}) =>
    renderToStaticMarkup(
      createElement(AppearancePanel, {
        theme: 'system',
        density: 'comfortable',
        palette: 'chrome',
        shape: 'soft',
        surface: 'matte',
        onTheme: noop,
        onDensity: noop,
        onPalette: noop,
        onShape: noop,
        onSurface: noop,
        onReset: noop,
        ...overrides,
      }),
    );

  it('keeps the heading id and tour hook', () => {
    const html = render();
    expect(html).toContain('id="set-appearance"');
    expect(html).toContain('data-tour="settings-appearance"');
    expect(html).toContain('>Appearance</h2>');
  });

  it('renders five native radio groups with legends', () => {
    const html = render();
    for (const name of ['settle-theme', 'settle-palette', 'settle-shape', 'settle-surface', 'settle-density']) {
      expect(html).toContain(`name="${name}"`);
    }
    expect((html.match(/<fieldset/g) ?? []).length).toBe(5);
    for (const legend of ['Theme', 'Colour scheme', 'Shape', 'Surface', 'Density']) expect(html).toContain(`>${legend}</legend>`);
    expect((html.match(/type="radio"/g) ?? []).length).toBe(3 + 4 + 3 + 3 + 2);
  });

  it('checks exactly the current value in each group', () => {
    const html = render({ theme: 'dark', palette: 'blood', shape: 'round', surface: 'outline', density: 'compact' });
    expect((html.match(/checked=""/g) ?? []).length).toBe(5);
    expect(html).toMatch(/value="blood"[^>]*checked=""|checked=""[^>]*value="blood"/);
  });

  it('offers a live preview and a reset button', () => {
    const html = render();
    expect(html).toContain('Reset appearance');
    expect(html).toContain('Preview');
  });
});
