import { lazy, Suspense, useEffect, useState, type ReactElement } from 'react';
import { subscribeCelebrations, type CelebrationEvent } from './bus.js';
import { lifetimeMs, shouldCelebrate } from './plan.js';

// The bird, coins and their CSS load on the first celebration, not with the shell.
const Scene = lazy(() => import('./CelebrationScene.js'));

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Mounted once, near the toasts. Full-viewport, pointer-events none, hidden from assistive tech: the
 * toast is what announces a save. A new event replaces the one playing (the scene is keyed by id), and
 * the scene is removed `lifetimeMs` after it starts, so nothing outlives its animation. Under
 * `prefers-reduced-motion` nothing is drawn.
 */
export function CelebrationLayer(): ReactElement {
  const [event, setEvent] = useState<CelebrationEvent | null>(null);

  useEffect(() => subscribeCelebrations((next) => {
    if (!shouldCelebrate(prefersReducedMotion())) return;
    setEvent(next);
  }), []);

  useEffect(() => {
    if (!event) return undefined;
    const timer = window.setTimeout(() => setEvent((current) => (current?.id === event.id ? null : current)), lifetimeMs(event.kind));
    return () => window.clearTimeout(timer);
  }, [event]);

  return (
    <div
      className="celebration-layer"
      aria-hidden="true"
      data-active={event ? event.kind : undefined}
      style={{ position: 'fixed', inset: 0, zIndex: 2147483000, pointerEvents: 'none', overflow: 'hidden' }}
    >
      {event ? (
        <Suspense fallback={null}>
          <Scene key={event.id} event={event} />
        </Suspense>
      ) : null}
    </div>
  );
}
