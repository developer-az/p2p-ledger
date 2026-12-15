import { describe, expect, it } from 'vitest';
import {
  BODY_POINTS,
  COMMAND_BAR_HEIGHT,
  COMMAND_BAR_HEIGHT_NARROW,
  DROPLETS,
  KEEP_INSET,
  KEEP_RADIUS,
  LOBE_KEYS,
  TOUR_INSETS_DESKTOP,
  TOUR_INSETS_NARROW,
  bodyRadiusAt,
  dropletAnchor,
  gazeToward,
  globBodyPath,
  globBodyPoints,
  isCrowdedTarget,
  nearestPointOnBox,
  placeGlob,
  rectOverlap,
  roundedRectRadius,
  roundedRectSdf,
  settled,
  springStep,
  tendrilPath,
  tourInsets,
  wrapAngle,
  type BodyOptions,
  type Box,
  type Lobe,
  type PlaceInput,
  type Spring1,
} from '../src/web/app/liquid-tour-geometry.js';

const base: Omit<PlaceInput, 'target'> = {
  card: { w: 372, h: 300 },
  viewport: { w: 1280, h: 800 },
  insets: { top: 84, right: 24, bottom: 24, left: 24 },
  gap: 30,
  ringPad: 8,
};

const inside = (x: number, y: number, p: Omit<PlaceInput, 'target'>): boolean =>
  x >= p.insets.left
  && y >= p.insets.top
  && x + p.card.w <= p.viewport.w - p.insets.right
  && y + p.card.h <= p.viewport.h - p.insets.bottom;

describe('tourInsets', () => {
  it('clears the 72px desktop command bar with no sidebar inset, and the 64px mobile bar', () => {
    expect(COMMAND_BAR_HEIGHT).toBe(72);
    expect(COMMAND_BAR_HEIGHT_NARROW).toBe(64);
    expect(TOUR_INSETS_DESKTOP).toEqual({ top: 84, right: 24, bottom: 24, left: 24 });
    expect(TOUR_INSETS_NARROW).toEqual({ top: 78, right: 14, bottom: 14, left: 14 });
    expect(TOUR_INSETS_DESKTOP.top).toBeGreaterThan(COMMAND_BAR_HEIGHT);
    expect(TOUR_INSETS_NARROW.top).toBeGreaterThan(COMMAND_BAR_HEIGHT_NARROW);
    // The left inset is the same as every other edge: the old sidebar reservation is gone.
    expect(TOUR_INSETS_DESKTOP.left).toBe(TOUR_INSETS_DESKTOP.right);
    expect(tourInsets(1280)).toEqual(TOUR_INSETS_DESKTOP);
    expect(tourInsets(768)).toEqual(TOUR_INSETS_DESKTOP);
    expect(tourInsets(767)).toEqual(TOUR_INSETS_NARROW);
    expect(tourInsets(390)).toEqual(TOUR_INSETS_NARROW);
  });
});

describe('placeGlob', () => {
  it('sits beside a small target without covering it, and reaches toward it', () => {
    const target: Box = { x: 300, y: 300, w: 200, h: 120 };
    const p = placeGlob({ ...base, target });
    expect(p.side).toBe('right');
    expect(p.ring).not.toBeNull();
    expect(rectOverlap({ x: p.x, y: p.y, w: 372, h: 300 }, p.ring as Box)).toBe(0);
    expect(inside(p.x, p.y, base)).toBe(true);
    expect(p.tip).not.toBeNull();
  });

  it('flips to the left when the right side is full', () => {
    const target: Box = { x: 900, y: 300, w: 200, h: 120 };
    const p = placeGlob({ ...base, target });
    expect(p.side).toBe('left');
    expect(p.x + 372).toBeLessThanOrEqual(900);
    expect(rectOverlap({ x: p.x, y: p.y, w: 372, h: 300 }, p.ring as Box)).toBe(0);
  });

  it('goes below a wide strip near the top, and above one at the bottom', () => {
    const top = placeGlob({ ...base, target: { x: 60, y: 90, w: 1160, h: 150 } });
    expect(top.side).toBe('below');
    expect(rectOverlap({ x: top.x, y: top.y, w: 372, h: 300 }, top.ring as Box)).toBe(0);

    const bottom = placeGlob({ ...base, target: { x: 60, y: 560, w: 1160, h: 180 } });
    expect(bottom.side).toBe('above');
    expect(inside(bottom.x, bottom.y, base)).toBe(true);
  });

  it('keeps the card on screen for targets at every edge', () => {
    const targets: Box[] = [
      { x: 0, y: 76, w: 80, h: 40 },
      { x: 1200, y: 76, w: 80, h: 40 },
      { x: 0, y: 760, w: 80, h: 40 },
      { x: 1200, y: 760, w: 80, h: 40 },
      { x: 600, y: 400, w: 40, h: 40 },
    ];
    for (const target of targets) {
      const p = placeGlob({ ...base, target });
      expect(inside(p.x, p.y, base)).toBe(true);
    }
  });

  it('docks in a corner when the target fills the screen, still pointing at it', () => {
    const p = placeGlob({ ...base, target: { x: 24, y: 76, w: 1232, h: 700 } });
    expect(p.side).toBe('dock');
    expect(inside(p.x, p.y, base)).toBe(true);
    expect(p.ring).not.toBeNull();
  });

  it('docks bottom-right with no tendril when the target is missing', () => {
    const p = placeGlob({ ...base, target: null });
    expect(p).toMatchObject({ side: 'dock', tip: null, ring: null });
    expect(p.x).toBe(1280 - 24 - 372);
    expect(p.y).toBe(800 - 24 - 300);
    expect(placeGlob({ ...base, target: { x: 10, y: 10, w: 0, h: 0 } }).tip).toBeNull();
  });

  it('centres on a narrow screen and prefers above or below the target', () => {
    const narrow: Omit<PlaceInput, 'target'> = {
      card: { w: 362, h: 330 },
      viewport: { w: 390, h: 844 },
      insets: { top: 78, right: 14, bottom: 14, left: 14 },
      gap: 30,
      ringPad: 8,
    };
    const p = placeGlob({ ...narrow, target: { x: 14, y: 90, w: 362, h: 120 } });
    expect(p.side).toBe('below');
    expect(inside(p.x, p.y, narrow)).toBe(true);
    const missing = placeGlob({ ...narrow, target: null });
    expect(missing.x).toBe(14);
  });

  it('never returns NaN or an inverted clamp when the card is bigger than the screen', () => {
    const tiny: Omit<PlaceInput, 'target'> = {
      ...base,
      card: { w: 600, h: 900 },
      viewport: { w: 320, h: 480 },
    };
    const p = placeGlob({ ...tiny, target: { x: 40, y: 100, w: 100, h: 100 } });
    expect(Number.isFinite(p.x)).toBe(true);
    expect(Number.isFinite(p.y)).toBe(true);
  });
});

describe('nearestPointOnBox', () => {
  const b: Box = { x: 100, y: 100, w: 200, h: 100 };
  it('clamps an outside point to the box', () => {
    expect(nearestPointOnBox(b, { x: 0, y: 150 })).toEqual({ x: 100, y: 150 });
    expect(nearestPointOnBox(b, { x: 400, y: 0 })).toEqual({ x: 300, y: 100 });
  });
  it('pushes an inside point to the nearest edge', () => {
    expect(nearestPointOnBox(b, { x: 110, y: 150 })).toEqual({ x: 100, y: 150 });
    expect(nearestPointOnBox(b, { x: 200, y: 190 })).toEqual({ x: 200, y: 200 });
  });
});

describe('springStep', () => {
  it('converges on the goal with an overshoot when underdamped', () => {
    const s: Spring1 = { x: 0, v: 0 };
    let peak = 0;
    for (let i = 0; i < 600; i += 1) {
      springStep(s, 100, 1 / 60, 110, 15);
      peak = Math.max(peak, s.x);
    }
    expect(peak).toBeGreaterThan(100);
    expect(settled(s, 100, 0.05)).toBe(true);
  });

  it('stays stable on a long frame', () => {
    const s: Spring1 = { x: 0, v: 0 };
    springStep(s, 500, 0.05, 190, 24);
    expect(Number.isFinite(s.x)).toBe(true);
    expect(Math.abs(s.x)).toBeLessThan(1000);
  });
});

describe('globBodyPath', () => {
  const lobes = LOBE_KEYS[0] as readonly Lobe[];
  const still: BodyOptions = {
    cx: 400, cy: 300, hw: 186, hh: 150, t: 2.4, vx: 0, vy: 0, bulgeAngle: 0, bulge: 0, scale: 1, lobes,
  };
  const keepOutSdf = (p: { x: number; y: number }, o: BodyOptions): number =>
    roundedRectSdf(p.x - o.cx, p.y - o.cy, o.hw - KEEP_INSET, o.hh - KEEP_INSET, KEEP_RADIUS);

  it('is a closed path of finite numbers with the documented point count', () => {
    const d = globBodyPath(still);
    expect(d.startsWith('M')).toBe(true);
    expect(d.endsWith('Z')).toBe(true);
    expect(d).not.toMatch(/NaN|Infinity/);
    expect(globBodyPoints(still)).toHaveLength(BODY_POINTS);
  });

  it('is deterministic for the still frame and never freezes while the clock runs', () => {
    expect(globBodyPath(still)).toBe(globBodyPath({ ...still }));
    expect(globBodyPath({ ...still, t: 5 })).not.toBe(globBodyPath(still));
    // Half a second apart is already a different outline, at rest.
    const a = globBodyPoints(still);
    const b = globBodyPoints({ ...still, t: still.t + 0.5 });
    const moved = Math.max(...a.map((p, i) => Math.hypot(p.x - (b[i]?.x ?? 0), p.y - (b[i]?.y ?? 0))));
    expect(moved).toBeGreaterThan(0.6);
  });

  it('keeps the copy box inside the ink at every moment, at rest and in flight', () => {
    for (const t of [0, 1.7, 3.3, 9.1, 20]) {
      for (const v of [{ vx: 0, vy: 0 }, { vx: 900, vy: 300 }, { vx: -1500, vy: 0 }]) {
        const o = { ...still, ...v, t };
        for (const p of globBodyPoints(o)) expect(keepOutSdf(p, o)).toBeGreaterThan(-0.5);
      }
    }
  });

  it('reads as a puddle: the margin around the copy is uneven, not a uniform rounded card', () => {
    const margins = globBodyPoints(still).map((p) => keepOutSdf(p, still));
    expect(Math.min(...margins)).toBeGreaterThan(0);
    expect(Math.max(...margins) - Math.min(...margins)).toBeGreaterThan(30);
    // Several separate bulges: count the local maxima that rise clearly above the mean.
    const mean = margins.reduce((s, m) => s + m, 0) / margins.length;
    let peaks = 0;
    margins.forEach((m, i) => {
      const prev = margins[(i + margins.length - 1) % margins.length] as number;
      const next = margins[(i + 1) % margins.length] as number;
      if (m > prev && m >= next && m > mean + 6) peaks += 1;
    });
    expect(peaks).toBeGreaterThanOrEqual(2);
    expect(peaks).toBeLessThanOrEqual(6);
  });

  it('is asymmetric: opposite sides of the body differ', () => {
    const margins = globBodyPoints(still).map((p) => keepOutSdf(p, still));
    const half = BODY_POINTS / 2;
    let worst = 0;
    for (let i = 0; i < half; i += 1) worst = Math.max(worst, Math.abs((margins[i] as number) - (margins[i + half] as number)));
    expect(worst).toBeGreaterThan(12);
  });

  it('gives each tour step its own silhouette', () => {
    const shapes = LOBE_KEYS.map((k) => globBodyPath({ ...still, lobes: k }));
    expect(new Set(shapes).size).toBe(LOBE_KEYS.length);
    for (const k of LOBE_KEYS) {
      expect(k.length).toBeGreaterThanOrEqual(2);
      expect(k.length).toBeLessThanOrEqual(4);
    }
  });

  it('stretches along the direction of travel and trails behind it', () => {
    const rest = globBodyPoints(still);
    const fast = globBodyPoints({ ...still, vx: 1800 });
    const width = (pts: { x: number }[]): number => Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x));
    expect(width(fast)).toBeGreaterThan(width(rest));
  });

  it('shrinks to nothing at scale 0 and swells toward the bulge angle', () => {
    const none = globBodyPoints({ ...still, scale: 0 });
    for (const p of none) {
      expect(p.x).toBeCloseTo(still.cx, 5);
      expect(p.y).toBeCloseTo(still.cy, 5);
    }
    const flat = globBodyPoints(still);
    const bulged = globBodyPoints({ ...still, bulge: 1, bulgeAngle: 0 });
    expect(Math.max(...bulged.map((p) => p.x))).toBeGreaterThan(Math.max(...flat.map((p) => p.x)));
  });

  it('stays inside its bounds', () => {
    const bounds: Box = { x: 300, y: 200, w: 200, h: 200 };
    for (const p of globBodyPoints({ ...still, bounds })) {
      expect(p.x).toBeGreaterThanOrEqual(300);
      expect(p.x).toBeLessThanOrEqual(500);
      expect(p.y).toBeGreaterThanOrEqual(200);
      expect(p.y).toBeLessThanOrEqual(400);
    }
  });

  it('measures the rounded rectangle and the outline radius sensibly', () => {
    expect(roundedRectRadius(100, 50, 20, 0)).toBeCloseTo(100, 0);
    expect(roundedRectRadius(100, 50, 20, Math.PI / 2)).toBeCloseTo(50, 0);
    const pts = globBodyPoints(still);
    expect(bodyRadiusAt(pts, still.cx, still.cy, 0)).toBeGreaterThan(still.hw - KEEP_INSET);
    expect(wrapAngle(Math.PI * 3)).toBeCloseTo(-Math.PI, 5);
  });
});

describe('tall targets', () => {
  it('flags a target that fills the screen and nothing smaller', () => {
    expect(isCrowdedTarget({ x: 24, y: 0, w: 1232, h: 800 }, { w: 1280, h: 800 })).toBe(true);
    expect(isCrowdedTarget({ x: 300, y: 300, w: 200, h: 120 }, { w: 1280, h: 800 })).toBe(false);
    expect(isCrowdedTarget(null, { w: 1280, h: 800 })).toBe(false);
  });

  it('docks low and leaves the list header and first rows uncovered', () => {
    const list: Box = { x: 280, y: 0, w: 976, h: 800 };
    const p = placeGlob({ ...base, card: { w: 318, h: 250 }, target: list });
    expect(p.side).toBe('dock');
    expect(p.y).toBeGreaterThanOrEqual(800 - 24 - 250);
    // Nothing of the card reaches into the top 400px of the list.
    expect(p.y).toBeGreaterThanOrEqual(400);
    expect(inside(p.x, p.y, { ...base, card: { w: 318, h: 250 } })).toBe(true);
  });
});


describe('tendrilPath', () => {
  const arm = { root: { x: 0, y: 0 }, tip: { x: 200, y: 40 }, t: 1, reach: 1, baseWidth: 30, tipWidth: 11 };

  it('draws a closed arm and is empty when it has not grown or has no length', () => {
    const d = tendrilPath(arm);
    expect(d.startsWith('M')).toBe(true);
    expect(d.endsWith('Z')).toBe(true);
    expect(d).not.toMatch(/NaN|Infinity/);
    expect(tendrilPath({ ...arm, reach: 0 })).toBe('');
    expect(tendrilPath({ ...arm, tip: { x: 1, y: 1 } })).toBe('');
  });

  it('grows with reach', () => {
    const xs = (d: string): number[] => Array.from(d.matchAll(/(-?\d+(?:\.\d+)?) -?\d+(?:\.\d+)?/g), (m) => Number(m[1]));
    const half = Math.max(...xs(tendrilPath({ ...arm, reach: 0.5 })));
    const full = Math.max(...xs(tendrilPath(arm)));
    expect(full).toBeGreaterThan(half);
  });
});

describe('droplets and gaze', () => {
  const body = { cx: 400, cy: 300, radiusAt: () => 190 };

  it('keeps every droplet near the body and cycles between merged and detached', () => {
    for (const spec of DROPLETS) {
      const gaps: number[] = [];
      for (let t = 0; t < 30; t += 0.25) {
        const a = dropletAnchor(spec, t, body);
        expect(a.r).toBeGreaterThan(1);
        const dist = Math.hypot(a.x - body.cx, a.y - body.cy) / 190;
        gaps.push(dist);
        expect(dist).toBeLessThan(1.4);
      }
      expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(0.03);
    }
  });

  it('buds off the lobes: a droplet follows the outline radius at its angle', () => {
    const lumpy = { cx: 400, cy: 300, radiusAt: (a: number) => 150 + 60 * Math.max(0, Math.cos(a)) };
    const spec = { angle: 0, orbit: 1e9, r: 8, cycle: 1e9, phase: 0 };
    const out = dropletAnchor(spec, 0, lumpy);
    const back = dropletAnchor({ ...spec, angle: Math.PI }, 0, lumpy);
    expect(Math.hypot(out.x - 400, out.y - 300)).toBeGreaterThan(Math.hypot(back.x - 400, back.y - 300) + 40);
  });

  it('looks toward a point, and straight ahead with none', () => {
    expect(gazeToward({ x: 0, y: 0 }, null)).toEqual({ x: 0, y: 0 });
    const g = gazeToward({ x: 0, y: 0 }, { x: 500, y: 0 });
    expect(g.x).toBeGreaterThan(0.9);
    expect(Math.abs(g.y)).toBeLessThan(1e-9);
    expect(Math.hypot(...Object.values(gazeToward({ x: 0, y: 0 }, { x: 30, y: 40 })))).toBeLessThan(1);
  });
});
