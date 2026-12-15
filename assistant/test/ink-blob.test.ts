import { describe, expect, it } from 'vitest';
import {
  INK_MOODS,
  POSES,
  blinkAmount,
  blobPoints,
  closedSmoothPath,
  clonePose,
  computeFrame,
  fmt,
  gazeFromPointer,
  gooMatrix,
  lerpPose,
  mulberry32,
  nextBlinkDelay,
  svgId,
  tendrilPath,
} from '../src/web/app/ink-blob-geometry.js';
import { bootMood } from '../src/web/app/boot-mood.js';
import { bootReducer, initialBoot } from '../src/web/app/boot-steps.js';

const still = { t: 1.6, blink: 0, lookX: 0, lookY: 0 };

describe('ink-blob geometry', () => {
  it('formats numbers short and never as -0', () => {
    expect(fmt(1.2345)).toBe('1.2');
    expect(fmt(-0.01)).toBe('0');
    expect(fmt(3)).toBe('3');
  });

  it('closes a smooth path through the points', () => {
    const d = closedSmoothPath(blobPoints({ cx: 0, cy: 0, rx: 10, ry: 10, t: 0, amp: 0, speed: 1, points: 6 }));
    expect(d.startsWith('M')).toBe(true);
    expect(d.endsWith('Z')).toBe(true);
    expect(d.match(/C/g)).toHaveLength(6);
    expect(closedSmoothPath([{ x: 0, y: 0 }])).toBe('');
  });

  it('keeps wobble inside its depth', () => {
    const pts = blobPoints({ cx: 0, cy: 0, rx: 100, ry: 100, t: 3.7, amp: 0.1, speed: 1 });
    for (const p of pts) expect(Math.hypot(p.x, p.y)).toBeLessThanOrEqual(110.01);
  });

  it('draws no tendril until it has length', () => {
    const tr = { angle: 0, len: 0, width: 5, curl: 0, wave: 0, bulb: 0 };
    expect(tendrilPath(tr, { x: 0, y: 0 }, 0, 1, 0)).toBe('');
    expect(tendrilPath({ ...tr, len: 30 }, { x: 0, y: 0 }, 0, 1, 0)).toMatch(/^M.*Z$/);
  });

  it('blends poses and lands exactly on the endpoints', () => {
    const a = POSES.idle;
    const b = POSES.alert;
    expect(lerpPose(a, b, 0)).toEqual(a);
    expect(lerpPose(a, b, 1)).toEqual(b);
    const mid = lerpPose(a, b, 0.5);
    expect(mid.sx).toBeCloseTo((a.sx + b.sx) / 2);
    expect(mid.tendrils[2]?.len).toBeCloseTo(((a.tendrils[2]?.len ?? 0) + (b.tendrils[2]?.len ?? 0)) / 2);
    const copy = clonePose(a);
    copy.tendrils[0]!.len = 99;
    expect(a.tendrils[0]!.len).not.toBe(99);
  });

  it('blinks closed and back within one blink', () => {
    expect(blinkAmount(-5)).toBe(0);
    expect(blinkAmount(0)).toBe(0);
    expect(blinkAmount(170)).toBe(0);
    const peak = Math.max(...Array.from({ length: 170 }, (_, i) => blinkAmount(i)));
    expect(peak).toBeGreaterThan(0.95);
    expect(peak).toBeLessThanOrEqual(1);
  });

  it('schedules blinks deterministically', () => {
    const a = mulberry32(7);
    const b = mulberry32(7);
    const seq = Array.from({ length: 5 }, () => nextBlinkDelay(a));
    expect(Array.from({ length: 5 }, () => nextBlinkDelay(b))).toEqual(seq);
    for (const s of seq) {
      expect(s).toBeGreaterThanOrEqual(0.28);
      expect(s).toBeLessThanOrEqual(5.4);
    }
  });

  it('turns a pointer offset into a bounded look', () => {
    expect(gazeFromPointer(0, 0)).toEqual({ x: 0, y: 0 });
    const far = gazeFromPointer(5000, 0);
    expect(far.x).toBeGreaterThan(0.99);
    expect(far.x).toBeLessThanOrEqual(1);
    const diag = gazeFromPointer(300, -300);
    expect(Math.hypot(diag.x, diag.y)).toBeLessThanOrEqual(1);
    expect(diag.y).toBeLessThan(0);
  });

  it('builds a goo matrix and an SVG-safe id', () => {
    expect(gooMatrix(18, -7)).toBe('1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 18 -7');
    expect(svgId('ink-goo', '«r1:»')).toBe('ink-goo-r1');
    expect(svgId('x', ':r0:')).toMatch(/^[\w-]+$/);
  });
});

describe('every mood renders a complete, distinct frame', () => {
  const frames = INK_MOODS.map((mood) => [mood, computeFrame(POSES[mood], still)] as const);

  it('has finite numbers and no NaN in any path', () => {
    for (const [mood, f] of frames) {
      expect(f.body, mood).not.toMatch(/NaN|Infinity/);
      expect(f.transform, mood).not.toMatch(/NaN|Infinity/);
      for (const t of f.tendrils) expect(t, mood).not.toMatch(/NaN|Infinity/);
      for (const e of f.eyes) {
        for (const v of Object.values(e)) expect(Number.isFinite(v), mood).toBe(true);
      }
    }
  });

  it('gives each mood its own silhouette', () => {
    const outlines = new Set(frames.map(([, f]) => `${f.body}|${f.tendrils.join('|')}`));
    expect(outlines.size).toBe(INK_MOODS.length);
  });

  it('shows more tendrils for pointing and alert than for idle', () => {
    const count = (m: (typeof INK_MOODS)[number]) => computeFrame(POSES[m], still).tendrils.filter(Boolean).length;
    expect(count('alert')).toBe(4);
    expect(count('idle')).toBe(2);
    expect(count('pointing')).toBe(2);
  });

  it('closes the lid fully on a blink and lifts the lower lid when happy', () => {
    const shut = computeFrame(POSES.idle, { ...still, blink: 1 });
    expect(shut.eyes[0].lidH).toBeGreaterThanOrEqual(2 * shut.eyes[0].ry);
    const happy = computeFrame(POSES.happy, still);
    const calm = computeFrame(POSES.idle, still);
    expect(happy.eyes[0].lowCy - happy.eyes[0].lowRy).toBeLessThan(calm.eyes[0].lowCy - calm.eyes[0].lowRy);
  });

  it('moves the pupils where the look points', () => {
    const left = computeFrame(POSES.idle, { ...still, lookX: -1 });
    const right = computeFrame(POSES.idle, { ...still, lookX: 1 });
    expect(left.eyes[0].px).toBeLessThan(right.eyes[0].px);
  });
});

describe('bootMood', () => {
  const at = 1_000;
  it('follows the real boot steps', () => {
    let s = initialBoot(at);
    expect(bootMood(s)).toBe('idle');
    s = bootReducer(s, { type: 'start', id: 'server', at });
    expect(bootMood(s)).toBe('idle');
    s = bootReducer(s, { type: 'done', id: 'server', at });
    s = bootReducer(s, { type: 'start', id: 'ledger', at });
    expect(bootMood(s)).toBe('scanning');
    s = bootReducer(s, { type: 'fail', id: 'ledger', at, reason: 'down' });
    expect(bootMood(s)).toBe('alert');
  });

  it('is thinking when stalled and happy when complete', () => {
    let s = initialBoot(at);
    s = bootReducer(s, { type: 'start', id: 'server', at });
    s = bootReducer(s, { type: 'tick', at: at + 60_000 });
    expect(s.stalled).toBe(true);
    expect(bootMood(s)).toBe('thinking');

    let done = initialBoot(at);
    for (const id of ['server', 'ledger', 'database', 'accounts', 'insights'] as const) {
      done = bootReducer(done, { type: 'start', id, at });
      done = bootReducer(done, { type: 'done', id, at });
    }
    expect(done.complete).toBe(true);
    expect(bootMood(done)).toBe('happy');
  });
});
