/**
 * Pure helper for the living "New transaction" ink blob button: where the
 * pupils look, relative to each eye centre. No DOM, no React.
 */
import type { Pt } from './ink-blob-geometry.js';

/** Pupil offset in px toward a pointer relative to an eye centre, clamped to `max`. */
export function ctaPupilOffset(eye: Pt, pointer: Pt | null, max = 1.7): Pt {
  if (!pointer) return { x: 0, y: 0 };
  const dx = pointer.x - eye.x;
  const dy = pointer.y - eye.y;
  const d = Math.hypot(dx, dy);
  if (d < 0.5) return { x: 0, y: 0 };
  const k = Math.min(max, (d / 90) * max) / d;
  return { x: dx * k, y: dy * k };
}
