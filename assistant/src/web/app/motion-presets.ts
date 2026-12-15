/** One entrance for the public pages: a short fade and a small rise. */
export const SOFT_EASE = [0.32, 0.72, 0, 1] as const;

/** Reduced motion keeps the fade and drops travel and delay. */
export function enter(reduce: boolean | null, delay = 0) {
  if (reduce) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1 },
      transition: { duration: 0.12, ease: SOFT_EASE },
    };
  }
  return {
    initial: { opacity: 0, y: 8 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.28, ease: SOFT_EASE, delay },
  };
}

/** Up to four steps of 50ms. Nothing is staggered when motion is reduced. */
export function staggerDelay(index: number, reduce: boolean | null) {
  return reduce ? 0 : Math.min(index, 4) * 0.05;
}
