import { useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { FALLBACK_CHART_WIDTH, resolveChartWidth } from './chart-math.js';

/**
 * Width of the element the ref is attached to, kept current with a ResizeObserver.
 * Starts at `fallback`, so the first paint, tests and browsers without the observer
 * still get a sensible chart.
 */
export function useChartWidth<T extends HTMLElement = HTMLDivElement>(
  fallback = FALLBACK_CHART_WIDTH,
): [RefObject<T | null>, number] {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(fallback);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setWidth((prev) => {
      const next = resolveChartWidth(el.clientWidth, fallback);
      return prev === next ? prev : next;
    });
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, [fallback]);

  return [ref, width];
}
