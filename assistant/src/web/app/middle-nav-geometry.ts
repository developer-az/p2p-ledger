/**
 * Pure maths for the rotating middle navigation ring. No DOM, no React.
 *
 * The ring is a prism of N flat faces. Face `i` is turned `i * 360 / N` degrees
 * about the vertical axis and pushed out by the apothem, so neighbouring faces
 * touch edge to edge: radius = (width / 2) / tan(pi / N). The whole ring is then
 * pulled back by that radius (the front face sits at z = 0) and turned by the
 * negative index to bring one face to the front.
 *
 * A ring position is an "unwrapped" number: 3, 4, 5, 11, 12 ... never reset to
 * 0 at the seam, so a spring from the last face to the first turns one step
 * forward instead of spinning back through every face.
 */

/** Degrees between neighbouring faces. */
export function ringStep(count: number): number {
  return count > 0 ? 360 / count : 0;
}

/** Positive modulo: -1 mod 5 is 4. */
export function wrapIndex(index: number, count: number): number {
  if (count <= 0) return 0;
  return ((index % count) + count) % count;
}

/**
 * Apothem of a regular N-gon with flat sides `faceWidth` wide. Below three
 * faces the polygon degenerates (two faces would be back to back), so the
 * radius is half a face there, and a runaway value is capped at
 * `faceWidth * maxFaces`.
 */
export function ringRadius(faceWidth: number, count: number, maxFaces = 12): number {
  if (count < 3) return faceWidth / 2;
  const exact = faceWidth / 2 / Math.tan(Math.PI / count);
  return Math.min(exact, faceWidth * maxFaces);
}

/** Transform of one face inside the ring. */
export function faceTransform(index: number, count: number, radius: number): string {
  return `rotateY(${round(index * ringStep(count))}deg) translateZ(${round(radius)}px)`;
}

/** Transform of the ring when `position` (unwrapped, may be fractional) is at the front. */
export function ringTransform(position: number, count: number, radius: number): string {
  return `translateZ(${round(-radius)}px) rotateY(${round(-position * ringStep(count))}deg)`;
}

/** Signed number of faces to turn from `from` to `to`, the short way round, in (-count/2, count/2]. */
export function shortestDelta(from: number, to: number, count: number): number {
  if (count <= 0) return 0;
  let delta = wrapIndex(to - from, count);
  if (delta > count / 2) delta -= count;
  return delta;
}

/**
 * The unwrapped position to animate to so that face `target` ends up in front,
 * reached by the shortest turn from the current (possibly fractional) position.
 */
export function unwrapTarget(current: number, target: number, count: number): number {
  const base = Math.round(current);
  return base + shortestDelta(base, target, count);
}

/** Signed face offset from the front face, in (-count/2, count/2]. 0 is the front. */
export function faceOffset(index: number, front: number, count: number): number {
  return shortestDelta(front, index, count);
}

/** True while a face at this offset still looks toward the viewer. */
export function facesViewer(offset: number, count: number): boolean {
  return Math.cos((offset * ringStep(count) * Math.PI) / 180) > 0.02;
}

/** Face spacing along the front of the ring, in px: how far a finger travels per face. */
export function dragPitch(radius: number, count: number): number {
  if (count <= 0) return 1;
  return Math.max(24, (radius * 2 * Math.PI) / count);
}

/** Ring position after dragging `dx` px from `start`. Dragging right brings earlier faces forward. */
export function dragPosition(start: number, dx: number, pitch: number): number {
  return start - dx / (pitch || 1);
}

/**
 * Where a released drag settles: the nearest face after coasting `velocity`
 * (faces per second) for a short glide, never more than `maxSteps` away.
 */
export function settlePosition(position: number, velocity: number, maxSteps = 3, glide = 0.22): number {
  const coast = clamp(velocity * glide, -maxSteps, maxSteps);
  return Math.round(position + coast);
}

export type NavKey = 'ArrowLeft' | 'ArrowRight' | 'Home' | 'End';

/** Face to select for a navigation key, wrapping at the seam. `null` for any other key. */
export function keyTarget(key: string, current: number, count: number): number | null {
  if (count <= 0) return null;
  switch (key) {
    case 'ArrowRight':
      return wrapIndex(current + 1, count);
    case 'ArrowLeft':
      return wrapIndex(current - 1, count);
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Two-digit mono index: 0 -> "01". */
export function faceIndexLabel(index: number): string {
  return String(index + 1).padStart(2, '0');
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
