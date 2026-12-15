import type { CelebrationKind } from './bus.js';

/**
 * How long each celebration runs, in ms. The CSS durations in styles/celebrate.css match these; the
 * layer removes the scene `CLEANUP_PAD_MS` after the longest keyframe ends, so a missed animationend
 * can never leave a node behind.
 */
export const DURATION_MS: Record<CelebrationKind, number> = {
  income: 3200,
  milestone: 2800,
  spend: 1300,
};

export const CLEANUP_PAD_MS = 300;

export function lifetimeMs(kind: CelebrationKind): number {
  return DURATION_MS[kind] + CLEANUP_PAD_MS;
}

/** No celebration under reduced motion: the toast still confirms the save. */
export function shouldCelebrate(reduceMotion: boolean): boolean {
  return !reduceMotion;
}

/** "+$45" or "+$45.50" for the bird's ribbon. Nothing for a missing or non-positive amount. */
export function ribbonLabel(amountMinor: number | undefined): string | null {
  if (amountMinor === undefined || !Number.isFinite(amountMinor) || amountMinor <= 0) return null;
  const dollars = amountMinor / 100;
  const text = amountMinor % 100 === 0
    ? dollars.toLocaleString('en-US')
    : dollars.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `+$${text}`;
}

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface TrailPiece {
  /** Seconds after the bird launches that this piece starts flying the same path. */
  delay: number;
  /** vh the piece drifts down by the end, so the trail falls away from the bird. */
  drop: number;
  /** Seconds per full coin spin. */
  spin: number;
  scale: number;
  /** vh above/below the bird's line. */
  lift: number;
  kind: 'coin' | 'spark';
}

/**
 * The coins and sparkles the bird sheds. Seeded so a given celebration always looks the same and the
 * tests can assert it: coins every ~0.1 s along the path, a spark between each pair.
 */
export function trailPieces(coins: number, seed: number): TrailPiece[] {
  const rand = mulberry(seed);
  const pieces: TrailPiece[] = [];
  for (let i = 0; i < coins; i += 1) {
    pieces.push({
      delay: 0.16 + i * 0.1 + rand() * 0.03,
      drop: 7 + rand() * 9,
      spin: 0.7 + rand() * 0.5,
      scale: 0.72 + rand() * 0.34,
      lift: (rand() - 0.5) * 3.2,
      kind: 'coin',
    });
    pieces.push({
      delay: 0.1 + i * 0.1 + rand() * 0.04,
      drop: 2 + rand() * 5,
      spin: 1,
      scale: 0.5 + rand() * 0.5,
      lift: (rand() - 0.5) * 6,
      kind: 'spark',
    });
  }
  return pieces;
}

/** Seconds the bird itself takes to cross the screen. */
export const BIRD_FLIGHT_S = 2.6;

/** The moment the last trail piece finishes, in seconds: each flies the full path after its delay. */
export function trailEnd(pieces: readonly TrailPiece[], flightSeconds = BIRD_FLIGHT_S): number {
  return pieces.reduce((end, piece) => Math.max(end, piece.delay + flightSeconds), 0);
}
