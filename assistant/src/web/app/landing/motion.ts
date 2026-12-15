/* Pure helpers for the landing page's pointer and scroll motion. No DOM, no React:
   unit-tested in test/landing-motion.test.ts. */

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** How long the hero blob stays squished after a press. */
export const SQUISH_MS = 420;

/** Pointer position inside a box as an offset from its centre, each axis in [-0.5, 0.5]. */
export function pointerOffset(box: Box, x: number, y: number): { x: number; y: number } {
  if (!(box.width > 0) || !(box.height > 0)) return { x: 0, y: 0 };
  const clamp = (v: number) => Math.min(0.5, Math.max(-0.5, v));
  return {
    x: Number(clamp((x - box.left) / box.width - 0.5).toFixed(3)),
    y: Number(clamp((y - box.top) / box.height - 0.5).toFixed(3)),
  };
}

/** The last section whose top has passed `line`, in page order; `fallback` before the first. */
export function activeSection(tops: ReadonlyArray<{ id: string; top: number }>, line: number, fallback: string): string {
  let current = fallback;
  for (const section of tops) {
    if (section.top <= line) current = section.id;
  }
  return current;
}

/** Scroll progress in [0, 1]; 0 when the page does not scroll. */
export function scrollProgress(scrollY: number, scrollHeight: number, viewport: number): number {
  const span = scrollHeight - viewport;
  if (!(span > 0)) return 0;
  return Math.min(1, Math.max(0, scrollY / span));
}
