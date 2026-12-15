import { describe, expect, it } from 'vitest';
import { ctaPupilOffset } from '../src/web/app/ink-cta-geometry.js';

describe('InkCTA pupil gaze', () => {
  it('rests centred with no pointer', () => {
    expect(ctaPupilOffset({ x: 0, y: 0 }, null)).toEqual({ x: 0, y: 0 });
  });

  it('looks toward the pointer and clamps to the eye radius', () => {
    const far = ctaPupilOffset({ x: 0, y: 0 }, { x: 500, y: 0 }, 1.7);
    expect(far.x).toBeCloseTo(1.7, 5);
    expect(far.y).toBeCloseTo(0, 5);

    const diag = ctaPupilOffset({ x: 10, y: 20 }, { x: 40, y: 60 }, 1.7);
    expect(diag.x).toBeGreaterThan(0);
    expect(diag.y).toBeGreaterThan(0);
    expect(Math.hypot(diag.x, diag.y)).toBeLessThanOrEqual(1.7 + 1e-9);
  });

  it('moves gently for a nearby pointer and ignores a pointer on the eye', () => {
    const near = ctaPupilOffset({ x: 100, y: 100 }, { x: 110, y: 100 }, 1.7);
    expect(near.x).toBeGreaterThan(0);
    expect(near.x).toBeLessThan(1.7);
    expect(near.y).toBeCloseTo(0, 5);
    expect(ctaPupilOffset({ x: 100, y: 100 }, { x: 100, y: 100 }, 1.7)).toEqual({ x: 0, y: 0 });
  });
});
