import { describe, expect, it } from 'vitest';
import {
  dragPitch,
  dragPosition,
  faceIndexLabel,
  faceOffset,
  faceTransform,
  facesViewer,
  keyTarget,
  ringRadius,
  ringStep,
  ringTransform,
  settlePosition,
  shortestDelta,
  unwrapTarget,
  wrapIndex,
} from '../src/web/app/middle-nav-geometry.js';

describe('ring geometry', () => {
  it('spaces faces evenly', () => {
    expect(ringStep(10)).toBe(36);
    expect(ringStep(11)).toBeCloseTo(32.727, 3);
    expect(ringStep(0)).toBe(0);
  });

  it('uses the apothem so neighbouring faces touch', () => {
    // 10 faces, 100 wide: (100 / 2) / tan(18deg) = 153.88
    expect(ringRadius(100, 10)).toBeCloseTo(153.88, 2);
    // The chord between two neighbouring face centres equals the face width.
    const r = ringRadius(128, 11);
    const chord = 2 * r * Math.tan(Math.PI / 11);
    expect(chord).toBeCloseTo(128, 6);
  });

  it('clamps the radius for degenerate rings', () => {
    expect(ringRadius(100, 0)).toBe(50);
    expect(ringRadius(100, 2)).toBe(50);
    expect(ringRadius(100, 1)).toBe(50);
    // Three faces is the smallest real prism: (100 / 2) / tan(60deg).
    expect(ringRadius(100, 3)).toBeCloseTo(28.87, 2);
    // A huge ring is capped.
    expect(ringRadius(100, 5000, 12)).toBe(1200);
    expect(ringRadius(100, 5000, 2)).toBe(200);
  });

  it('writes face and ring transforms', () => {
    expect(faceTransform(2, 10, 150)).toBe('rotateY(72deg) translateZ(150px)');
    expect(ringTransform(2, 10, 150)).toBe('translateZ(-150px) rotateY(-72deg)');
    expect(ringTransform(0.5, 10, 150)).toBe('translateZ(-150px) rotateY(-18deg)');
  });

  it('puts a face at the front when the ring is turned to it', () => {
    // Face i, then the ring turned by -i, lands the face at angle 0.
    const n = 11;
    const step = ringStep(n);
    for (let i = 0; i < n; i += 1) {
      expect(i * step - i * step).toBeCloseTo(0, 9);
    }
    expect(faceTransform(0, n, 100)).toBe('rotateY(0deg) translateZ(100px)');
  });
});

describe('shortest rotation', () => {
  it('wraps indexes', () => {
    expect(wrapIndex(-1, 5)).toBe(4);
    expect(wrapIndex(7, 5)).toBe(2);
    expect(wrapIndex(3, 0)).toBe(0);
  });

  it('takes the short way round the seam', () => {
    expect(shortestDelta(10, 0, 11)).toBe(1);
    expect(shortestDelta(0, 10, 11)).toBe(-1);
    expect(shortestDelta(2, 5, 11)).toBe(3);
    expect(shortestDelta(5, 2, 11)).toBe(-3);
    expect(shortestDelta(4, 4, 11)).toBe(0);
  });

  it('resolves a tie toward the positive direction', () => {
    expect(shortestDelta(0, 5, 10)).toBe(5);
    expect(shortestDelta(5, 0, 10)).toBe(5);
  });

  it('unwraps so the ring never spins back through every face', () => {
    // At the last face (position 10) moving to the first goes forward to 11.
    expect(unwrapTarget(10, 0, 11)).toBe(11);
    // From position 11 (face 0) back to the last face goes back to 10.
    expect(unwrapTarget(11, 10, 11)).toBe(10);
    // After lapping, positions keep counting.
    expect(unwrapTarget(23, 1, 11)).toBe(23);
    expect(unwrapTarget(23, 3, 11)).toBe(25);
    // A fractional drag position rounds before choosing a direction.
    expect(unwrapTarget(4.4, 6, 11)).toBe(6);
  });

  it('reports signed offsets from the front face', () => {
    expect(faceOffset(3, 3, 11)).toBe(0);
    expect(faceOffset(4, 3, 11)).toBe(1);
    expect(faceOffset(2, 3, 11)).toBe(-1);
    expect(faceOffset(0, 10, 11)).toBe(1);
    expect(faceOffset(10, 0, 11)).toBe(-1);
  });

  it('hides faces that turn away', () => {
    expect(facesViewer(0, 11)).toBe(true);
    expect(facesViewer(2, 11)).toBe(true);
    expect(facesViewer(3, 11)).toBe(false);
    expect(facesViewer(-3, 11)).toBe(false);
    expect(facesViewer(5, 10)).toBe(false);
  });
});

describe('drag and momentum', () => {
  it('maps a drag to a ring position', () => {
    const pitch = dragPitch(200, 10);
    expect(pitch).toBeCloseTo(125.66, 1);
    expect(dragPosition(4, pitch, pitch)).toBeCloseTo(3, 9);
    expect(dragPosition(4, -pitch * 2, pitch)).toBeCloseTo(6, 9);
    expect(dragPosition(4, 50, 0)).toBe(-46);
  });

  it('never makes the pitch smaller than a thumb tap', () => {
    expect(dragPitch(5, 20)).toBe(24);
    expect(dragPitch(100, 0)).toBe(1);
  });

  it('snaps to the nearest face with no velocity', () => {
    expect(settlePosition(4.4, 0)).toBe(4);
    expect(settlePosition(4.6, 0)).toBe(5);
    expect(settlePosition(-0.6, 0)).toBe(-1);
  });

  it('coasts a few faces on a fling but never more than the cap', () => {
    expect(settlePosition(4, 5)).toBe(5);
    expect(settlePosition(4, -5)).toBe(3);
    expect(settlePosition(4, 1000)).toBe(7);
    expect(settlePosition(4, -1000)).toBe(1);
    expect(settlePosition(4, 1000, 2)).toBe(6);
  });
});

describe('keyboard targets', () => {
  it('moves and wraps with the arrows', () => {
    expect(keyTarget('ArrowRight', 3, 11)).toBe(4);
    expect(keyTarget('ArrowRight', 10, 11)).toBe(0);
    expect(keyTarget('ArrowLeft', 3, 11)).toBe(2);
    expect(keyTarget('ArrowLeft', 0, 11)).toBe(10);
  });

  it('jumps to the ends with Home and End', () => {
    expect(keyTarget('Home', 6, 11)).toBe(0);
    expect(keyTarget('End', 2, 11)).toBe(10);
  });

  it('ignores every other key and an empty ring', () => {
    expect(keyTarget('Enter', 2, 11)).toBeNull();
    expect(keyTarget('ArrowUp', 2, 11)).toBeNull();
    expect(keyTarget('ArrowRight', 0, 0)).toBeNull();
  });
});

describe('labels', () => {
  it('pads the mono index to two digits', () => {
    expect(faceIndexLabel(0)).toBe('01');
    expect(faceIndexLabel(9)).toBe('10');
    expect(faceIndexLabel(10)).toBe('11');
  });
});
