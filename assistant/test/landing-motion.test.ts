import { describe, expect, it } from 'vitest';
import { SQUISH_MS, activeSection, pointerOffset, scrollProgress } from '../src/web/app/landing/motion.js';

describe('pointerOffset', () => {
  const box = { left: 100, top: 50, width: 400, height: 200 };

  it('is zero at the centre and reaches half a box at the edges', () => {
    expect(pointerOffset(box, 300, 150)).toEqual({ x: 0, y: 0 });
    expect(pointerOffset(box, 100, 50)).toEqual({ x: -0.5, y: -0.5 });
    expect(pointerOffset(box, 500, 250)).toEqual({ x: 0.5, y: 0.5 });
  });

  it('clamps a pointer outside the box', () => {
    expect(pointerOffset(box, -900, 9000)).toEqual({ x: -0.5, y: 0.5 });
  });

  it('is still for an empty box', () => {
    expect(pointerOffset({ left: 0, top: 0, width: 0, height: 10 }, 5, 5)).toEqual({ x: 0, y: 0 });
    expect(pointerOffset({ left: 0, top: 0, width: 10, height: 0 }, 5, 5)).toEqual({ x: 0, y: 0 });
  });

  it('rounds to three places', () => {
    expect(pointerOffset({ left: 0, top: 0, width: 3, height: 3 }, 1, 1).x).toBe(-0.167);
  });
});

describe('activeSection', () => {
  const tops = [
    { id: 'overview', top: -600 },
    { id: 'pipeline', top: -20 },
    { id: 'figures', top: 700 },
  ];

  it('picks the last section above the line', () => {
    expect(activeSection(tops, 300, 'overview')).toBe('pipeline');
    expect(activeSection(tops, 800, 'overview')).toBe('figures');
  });

  it('falls back before the first section reaches the line', () => {
    expect(activeSection([{ id: 'a', top: 400 }], 100, 'top')).toBe('top');
    expect(activeSection([], 100, 'top')).toBe('top');
  });
});

describe('scrollProgress', () => {
  it('maps scroll into 0..1', () => {
    expect(scrollProgress(0, 3000, 1000)).toBe(0);
    expect(scrollProgress(1000, 3000, 1000)).toBe(0.5);
    expect(scrollProgress(5000, 3000, 1000)).toBe(1);
    expect(scrollProgress(-40, 3000, 1000)).toBe(0);
  });

  it('is 0 when the page does not scroll', () => {
    expect(scrollProgress(0, 800, 900)).toBe(0);
    expect(scrollProgress(10, 900, 900)).toBe(0);
  });
});

describe('squish', () => {
  it('is a short beat', () => {
    expect(SQUISH_MS).toBeGreaterThan(200);
    expect(SQUISH_MS).toBeLessThan(800);
  });
});
