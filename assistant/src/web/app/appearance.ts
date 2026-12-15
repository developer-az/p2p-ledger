/**
 * Appearance preferences beyond theme and density: colour scheme (palette),
 * corner shape and surface finish. Each is persisted in localStorage and
 * mirrored onto `<html data-palette | data-shape | data-surface>`; tokens.css
 * turns those attributes into real CSS-variable overrides.
 *
 * Same defensive rules as theme.ts and density.ts: storage or DOM access may
 * throw or be absent (SSR, privacy mode), a stored value may be corrupt, and
 * none of that may break the app, so every read falls back to its default.
 * Nothing touches `window` or `document` at import time.
 *
 * Keep the keys, value lists and defaults in sync with public/theme-init.js.
 */

export type PalettePref = 'chrome' | 'acid' | 'blood' | 'bullion';
export type ShapePref = 'sharp' | 'soft' | 'round';
export type SurfacePref = 'matte' | 'glass' | 'outline';

export const PALETTE_KEY = 'settle-palette';
export const SHAPE_KEY = 'settle-shape';
export const SURFACE_KEY = 'settle-surface';

export const PALETTES: readonly PalettePref[] = ['chrome', 'acid', 'blood', 'bullion'];
export const SHAPES: readonly ShapePref[] = ['sharp', 'soft', 'round'];
export const SURFACES: readonly SurfacePref[] = ['matte', 'glass', 'outline'];

export const DEFAULT_PALETTE: PalettePref = 'chrome';
export const DEFAULT_SHAPE: ShapePref = 'soft';
export const DEFAULT_SURFACE: SurfacePref = 'matte';

export type AppearanceStorage = Pick<Storage, 'getItem' | 'setItem'> &
  Partial<Pick<Storage, 'removeItem'>>;

/** The slice of `Document` this module touches, so tests can pass a stub. */
export interface AppearanceDocument {
  documentElement: { dataset: { [key: string]: string | undefined } };
}

export interface AppearancePrefs {
  palette: PalettePref;
  shape: ShapePref;
  surface: SurfacePref;
}

export const DEFAULT_APPEARANCE: AppearancePrefs = {
  palette: DEFAULT_PALETTE,
  shape: DEFAULT_SHAPE,
  surface: DEFAULT_SURFACE,
};

function isOneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (list as readonly string[]).includes(value);
}

export const isPalettePref = (value: unknown): value is PalettePref => isOneOf(PALETTES, value);
export const isShapePref = (value: unknown): value is ShapePref => isOneOf(SHAPES, value);
export const isSurfacePref = (value: unknown): value is SurfacePref => isOneOf(SURFACES, value);

/** `localStorage` may itself throw (privacy mode, sandboxed frame). */
function defaultStorage(): AppearanceStorage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function resolveStorage(storage: AppearanceStorage | null | undefined): AppearanceStorage | null {
  return storage === undefined ? defaultStorage() : storage;
}

/** `document` is absent when the module is used outside a browser. */
function defaultDocument(): AppearanceDocument | null {
  try {
    return globalThis.document ?? null;
  } catch {
    return null;
  }
}

function readPref<T extends string>(
  key: string,
  list: readonly T[],
  fallback: T,
  storage: AppearanceStorage | null | undefined,
): T {
  try {
    const store = resolveStorage(storage);
    if (!store) return fallback;
    const raw = store.getItem(key);
    return isOneOf(list, raw) ? raw : fallback;
  } catch {
    return fallback;
  }
}

function savePref(key: string, value: string, storage: AppearanceStorage | null | undefined): void {
  try {
    const store = resolveStorage(storage);
    if (!store) return;
    store.setItem(key, value);
  } catch {
    // Storage full or blocked: the preference still applies for this session.
  }
}

function applyAttr(
  name: 'palette' | 'shape' | 'surface',
  value: string,
  doc: AppearanceDocument | null | undefined,
): void {
  const target = doc === undefined ? defaultDocument() : doc;
  if (!target) return;
  try {
    target.documentElement.dataset[name] = value;
  } catch {
    // A frozen or stub document must not break the caller.
  }
}

export function readPalette(storage?: AppearanceStorage | null): PalettePref {
  return readPref(PALETTE_KEY, PALETTES, DEFAULT_PALETTE, storage);
}
export function savePalette(pref: PalettePref, storage?: AppearanceStorage | null): void {
  savePref(PALETTE_KEY, pref, storage);
}
export function applyPalette(pref: PalettePref, doc?: AppearanceDocument | null): void {
  applyAttr('palette', pref, doc);
}

export function readShape(storage?: AppearanceStorage | null): ShapePref {
  return readPref(SHAPE_KEY, SHAPES, DEFAULT_SHAPE, storage);
}
export function saveShape(pref: ShapePref, storage?: AppearanceStorage | null): void {
  savePref(SHAPE_KEY, pref, storage);
}
export function applyShape(pref: ShapePref, doc?: AppearanceDocument | null): void {
  applyAttr('shape', pref, doc);
}

export function readSurface(storage?: AppearanceStorage | null): SurfacePref {
  return readPref(SURFACE_KEY, SURFACES, DEFAULT_SURFACE, storage);
}
export function saveSurface(pref: SurfacePref, storage?: AppearanceStorage | null): void {
  savePref(SURFACE_KEY, pref, storage);
}
export function applySurface(pref: SurfacePref, doc?: AppearanceDocument | null): void {
  applyAttr('surface', pref, doc);
}

/** All three stored preferences at once. */
export function readAppearance(storage?: AppearanceStorage | null): AppearancePrefs {
  return {
    palette: readPalette(storage),
    shape: readShape(storage),
    surface: readSurface(storage),
  };
}

/** Mirror all three onto the document. */
export function applyAppearance(prefs: AppearancePrefs, doc?: AppearanceDocument | null): void {
  applyPalette(prefs.palette, doc);
  applyShape(prefs.shape, doc);
  applySurface(prefs.surface, doc);
}

/** Labels for the settings pickers and the accessible names. */
export const PALETTE_LABELS: Record<PalettePref, { label: string; note: string }> = {
  chrome: { label: 'Chrome', note: 'Steel, silver, black' },
  acid: { label: 'Acid', note: 'Lime on black' },
  blood: { label: 'Blood', note: 'Crimson on black' },
  bullion: { label: 'Bullion', note: 'The old gold' },
};
export const SHAPE_LABELS: Record<ShapePref, { label: string; note: string }> = {
  sharp: { label: 'Sharp', note: 'Industrial corners' },
  soft: { label: 'Soft', note: 'Rounded, the default' },
  round: { label: 'Round', note: 'Pill controls' },
};
export const SURFACE_LABELS: Record<SurfacePref, { label: string; note: string }> = {
  matte: { label: 'Matte', note: 'Solid panels' },
  glass: { label: 'Glass', note: 'Frosted, translucent' },
  outline: { label: 'Outline', note: 'Hairline only' },
};
