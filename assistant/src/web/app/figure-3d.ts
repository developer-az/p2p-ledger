/* Pure maths behind Figure3D and the WebGL backdrop. No DOM, no React, so it is unit-tested
   (test/figures-3d.test.ts). */

export type FigureSize = 'hero' | 'lg' | 'md';
export type FigureTone = 'gold' | 'ink' | 'signal' | 'pos' | 'neg';

export interface SizePreset {
  /** Decorative extrusion slices behind the real text. */
  layers: number;
  /** px between two slices along the z axis. */
  step: number;
  /** Largest pointer-driven rotation, in degrees. */
  maxTilt: number;
  /** Count-up length in ms. */
  countMs: number;
}

export const SIZE_PRESETS: Record<FigureSize, SizePreset> = {
  hero: { layers: 12, step: 2.6, maxTilt: 11, countMs: 1100 },
  lg: { layers: 9, step: 2.0, maxTilt: 9, countMs: 900 },
  md: { layers: 6, step: 1.4, maxTilt: 7, countMs: 700 },
};

/** Resting pose: a slight turn so the extrusion reads before any pointer arrives. */
export const REST_TILT = { rx: 9, ry: -13 } as const;

export function clamp(value: number, lo: number, hi: number): number {
  if (Number.isNaN(value)) return lo;
  return Math.min(hi, Math.max(lo, value));
}

export interface Slice {
  /** translateZ in px, behind the face (always negative). */
  z: number;
  /** 0 at the face, 1 at the back; the stylesheet darkens slices with it. */
  depth: number;
}

/** Offsets for the extrusion slices, nearest the face first. */
export function sliceOffsets(count: number, step: number): Slice[] {
  const n = Math.max(0, Math.floor(count));
  const out: Slice[] = [];
  for (let i = 0; i < n; i += 1) {
    out.push({ z: -round2((i + 1) * step), depth: n === 1 ? 1 : round2((i + 1) / n) });
  }
  return out;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100 || 0;
}

/**
 * Rotation for a pointer offset from the figure's centre. `reach` is how many px away the pointer
 * is when the figure hits `maxTilt`; further than that it stays clamped. The pointer to the right
 * turns the figure to the right (positive rotateY), a pointer below tips the top away (negative rotateX).
 */
export function pointerTilt(dx: number, dy: number, reach: number, maxTilt: number): { rx: number; ry: number } {
  const r = reach > 0 ? reach : 1;
  const nx = clamp(dx / r, -1, 1);
  const ny = clamp(dy / r, -1, 1);
  return { rx: round2(-ny * maxTilt), ry: round2(nx * maxTilt) };
}

/** Parallax shift in px for the floor shadow, opposite to the tilt so the figure seems to hover. */
export function shadowShift(ry: number, maxTilt: number, maxPx = 14): number {
  if (maxTilt <= 0) return 0;
  return round2(clamp(-ry / maxTilt, -1, 1) * maxPx);
}

export function easeOutCubic(t: number): number {
  const c = clamp(t, 0, 1);
  return 1 - (1 - c) ** 3;
}

export interface ParsedFigure {
  prefix: string;
  suffix: string;
  /** The number the count-up ends on (always >= 0; the sign lives in the prefix). */
  target: number;
  /** Digits after the decimal point. */
  decimals: number;
  /** True when the original string groups thousands with commas. */
  grouped: boolean;
}

/** Splits "-$4,210.50 left" into prefix "-$", 4210.5, suffix " left". Returns null when there is no digit to count. */
export function parseFigure(value: string): ParsedFigure | null {
  const match = /^(\D*?)(\d[\d,]*)(?:\.(\d+))?(.*)$/s.exec(value);
  if (!match) return null;
  const [, prefix = '', whole = '', fraction = '', suffix = ''] = match;
  const target = Number(`${whole.replace(/,/g, '')}${fraction ? `.${fraction}` : ''}`);
  if (!Number.isFinite(target)) return null;
  return { prefix, suffix, target, decimals: fraction.length, grouped: whole.includes(',') };
}

/** The text to show `progress` (0..1) of the way through the count. At 1 it returns `original` untouched. */
export function formatFigureAt(parsed: ParsedFigure, original: string, progress: number): string {
  if (progress >= 1) return original;
  const eased = easeOutCubic(progress);
  const n = parsed.target * eased;
  const body = parsed.decimals > 0
    ? n.toLocaleString('en-US', { minimumFractionDigits: parsed.decimals, maximumFractionDigits: parsed.decimals, useGrouping: parsed.grouped })
    : Math.round(n).toLocaleString('en-US', { useGrouping: parsed.grouped });
  return `${parsed.prefix}${body}${parsed.suffix}`;
}

/* ---------- WebGL backdrop settings (pure so they are testable without a GPU) ---------- */

export type BackdropVariant = 'hero' | 'quiet';

export interface BackdropSettings {
  /** Share of the device resolution the shader renders at; the field is smooth, so less is fine. */
  scale: number;
  /** Cap on devicePixelRatio before scaling. */
  maxDpr: number;
  /** Seconds of shader time per real second. */
  speed: number;
  /** Frames per second ceiling for the ambient loop. */
  fps: number;
  /** 0..1 strength of the gold highlights. */
  gloss: number;
  /** Time the single reduced-motion frame is rendered at. */
  stillTime: number;
}

export const BACKDROP: Record<BackdropVariant, BackdropSettings> = {
  hero: { scale: 0.6, maxDpr: 1.5, speed: 0.55, fps: 40, gloss: 1, stillTime: 17 },
  quiet: { scale: 0.45, maxDpr: 1.25, speed: 0.32, fps: 30, gloss: 0.55, stillTime: 9 },
};

/** Pixel ratio the renderer should use: device ratio capped, then scaled. */
export function backdropDpr(devicePixelRatio: number, variant: BackdropVariant): number {
  const s = BACKDROP[variant];
  const dpr = clamp(Number.isFinite(devicePixelRatio) ? devicePixelRatio : 1, 1, s.maxDpr);
  return round2(dpr * s.scale);
}

/** True when enough time has passed since the last drawn frame for the fps ceiling. */
export function shouldDraw(nowMs: number, lastMs: number, fps: number): boolean {
  return nowMs - lastMs >= 1000 / Math.max(1, fps) - 1;
}

/** Pointer position (px in the host) to the -1..1 range the shader uses for parallax; y is up. */
export function pointerUniform(x: number, y: number, width: number, height: number): { x: number; y: number } {
  if (width <= 0 || height <= 0) return { x: 0, y: 0 };
  return {
    x: round2(clamp((x / width) * 2 - 1, -1, 1)),
    y: round2(clamp(1 - (y / height) * 2, -1, 1)),
  };
}
