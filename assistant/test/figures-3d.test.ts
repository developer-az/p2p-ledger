import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  BACKDROP,
  SIZE_PRESETS,
  backdropDpr,
  clamp,
  easeOutCubic,
  formatFigureAt,
  parseFigure,
  pointerTilt,
  pointerUniform,
  shadowShift,
  shouldDraw,
  sliceOffsets,
} from '../src/web/app/figure-3d.js';
import { Figure3D } from '../src/web/app/Figure3D.js';

describe('sliceOffsets', () => {
  it('stacks slices behind the face, nearest first', () => {
    const slices = sliceOffsets(4, 2);
    expect(slices.map((s) => s.z)).toEqual([-2, -4, -6, -8]);
    expect(slices[0]!.depth).toBeLessThan(slices[3]!.depth);
    expect(slices[3]!.depth).toBe(1);
  });

  it('handles zero, one and bad counts', () => {
    expect(sliceOffsets(0, 2)).toEqual([]);
    expect(sliceOffsets(-3, 2)).toEqual([]);
    expect(sliceOffsets(1, 1.5)).toEqual([{ z: -1.5, depth: 1 }]);
  });

  it('presets give each size a deeper stack than the one below', () => {
    expect(SIZE_PRESETS.hero.layers).toBeGreaterThan(SIZE_PRESETS.lg.layers);
    expect(SIZE_PRESETS.lg.layers).toBeGreaterThan(SIZE_PRESETS.md.layers);
  });
});

describe('pointerTilt', () => {
  it('is zero at the centre and signed by direction', () => {
    expect(pointerTilt(0, 0, 400, 10)).toEqual({ rx: 0, ry: 0 });
    const right = pointerTilt(200, 0, 400, 10);
    expect(right.ry).toBe(5);
    const below = pointerTilt(0, 400, 400, 10);
    expect(below.rx).toBe(-10);
  });

  it('clamps far pointers and survives a zero reach or NaN', () => {
    expect(pointerTilt(9999, -9999, 400, 8)).toEqual({ rx: 8, ry: 8 });
    expect(pointerTilt(10, 0, 0, 8).ry).toBe(8);
    expect(pointerTilt(Number.NaN, Number.NaN, 400, 8)).toEqual({ rx: 8, ry: -8 });
  });

  it('moves the floor shadow against the tilt', () => {
    expect(shadowShift(10, 10)).toBe(-14);
    expect(shadowShift(-5, 10)).toBe(7);
    expect(shadowShift(3, 0)).toBe(0);
  });
});

describe('count-up text', () => {
  it('parses money, grouped counts, decimals and signs', () => {
    expect(parseFigure('$4,210')).toEqual({ prefix: '$', suffix: '', target: 4210, decimals: 0, grouped: true });
    expect(parseFigure('-$1,204.50')).toEqual({ prefix: '-$', suffix: '', target: 1204.5, decimals: 2, grouped: true });
    expect(parseFigure('412 rows')).toEqual({ prefix: '', suffix: ' rows', target: 412, decimals: 0, grouped: false });
    expect(parseFigure('—')).toBeNull();
    expect(parseFigure('')).toBeNull();
  });

  it('counts up and always ends on the exact original string', () => {
    const original = '$4,210.50';
    const parsed = parseFigure(original)!;
    expect(formatFigureAt(parsed, original, 0)).toBe('$0.00');
    const mid = formatFigureAt(parsed, original, 0.5);
    expect(mid.startsWith('$')).toBe(true);
    expect(formatFigureAt(parsed, original, 1)).toBe(original);
    expect(formatFigureAt(parsed, original, 2)).toBe(original);
  });

  it('keeps ungrouped integers ungrouped', () => {
    const parsed = parseFigure('1500')!;
    expect(formatFigureAt(parsed, '1500', 0.9).includes(',')).toBe(false);
  });

  it('eases monotonically between 0 and 1', () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5);
    expect(clamp(5, 0, 1)).toBe(1);
  });
});

describe('backdrop settings', () => {
  it('caps and scales the pixel ratio', () => {
    expect(backdropDpr(3, 'hero')).toBe(0.9);
    expect(backdropDpr(1, 'hero')).toBe(0.6);
    expect(backdropDpr(0, 'quiet')).toBe(0.45);
    expect(backdropDpr(Number.NaN, 'quiet')).toBe(0.45);
    expect(backdropDpr(3, 'quiet')).toBeLessThan(backdropDpr(3, 'hero'));
  });

  it('keeps the quiet variant slower and calmer than the hero', () => {
    expect(BACKDROP.quiet.speed).toBeLessThan(BACKDROP.hero.speed);
    expect(BACKDROP.quiet.gloss).toBeLessThan(BACKDROP.hero.gloss);
  });

  it('throttles frames to the ceiling', () => {
    expect(shouldDraw(100, 0, 40)).toBe(true);
    expect(shouldDraw(10, 0, 40)).toBe(false);
  });

  it('maps pointer pixels to -1..1 with y up', () => {
    expect(pointerUniform(0, 0, 200, 100)).toEqual({ x: -1, y: 1 });
    expect(pointerUniform(200, 100, 200, 100)).toEqual({ x: 1, y: -1 });
    expect(pointerUniform(100, 50, 200, 100)).toEqual({ x: 0, y: 0 });
    expect(pointerUniform(5, 5, 0, 0)).toEqual({ x: 0, y: 0 });
  });
});

describe('Figure3D markup', () => {
  it('keeps the real figure text in the DOM once and hides the extrusion from assistive tech', () => {
    const html = renderToStaticMarkup(
      createElement(Figure3D, { value: '$4,210', label: 'Safe to spend', caption: 'Through Friday', delta: '+$120', tone: 'gold', size: 'hero' }),
    );
    expect(html.match(/>\$4,210</g)).toHaveLength(1);
    expect(html).toContain('Safe to spend');
    expect(html).toContain('Through Friday');
    expect(html).toContain('+$120');
    const slices = html.match(/class="f3d-slice"/g) ?? [];
    expect(slices).toHaveLength(SIZE_PRESETS.hero.layers);
    expect(html).toContain('aria-hidden="true"');
  });

  it('renders every size and tone without throwing', () => {
    for (const size of ['hero', 'lg', 'md'] as const) {
      for (const tone of ['gold', 'ink', 'signal', 'pos', 'neg'] as const) {
        expect(() => renderToStaticMarkup(createElement(Figure3D, { value: '—', size, tone }))).not.toThrow();
      }
    }
  });
});
