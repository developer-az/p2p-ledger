import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useReducedMotion } from 'motion/react';
import type { BackdropVariant } from './figure-3d.js';
import './styles/backdrop.css';

export interface HeroBackdropProps {
  /** `hero`: the full liquid-metal field. `quiet`: slower, dimmer, for the sign-in aside. */
  variant?: BackdropVariant;
  className?: string;
}

type BackdropState = 'idle' | 'ready' | 'failed';

/** Connections that asked for less data keep the CSS backdrop and never fetch the shader chunk. */
function saveData(): boolean {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return connection?.saveData === true;
}

/**
 * HeroBackdrop: a slow liquid-ink / liquid-metal WebGL field behind a hero.
 *
 * The CSS fallback (gradient plus grain) is always painted, so the first frame never waits on WebGL.
 * The shader module (`hero-backdrop-gl`, which carries `ogl`) is a separate lazy chunk, fetched only
 * after the page is idle and the backdrop is on screen. It renders at a fraction of the device
 * resolution, pauses when off screen or in a hidden tab, and releases the GL context on unmount. With
 * no WebGL, a lost context or `Save-Data`, the CSS backdrop simply stays. Under reduced motion it draws one
 * still frame and starts no loop.
 *
 * Place it as the first child of a `position: relative` box; it fills that box and ignores the pointer.
 */
export function HeroBackdrop({ variant = 'hero', className }: HeroBackdropProps): ReactElement {
  const reduce = useReducedMotion();
  const hostRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<BackdropState>('idle');

  useEffect(() => {
    const host = hostRef.current;
    if (!host || typeof window === 'undefined') return undefined;
    if (saveData()) return undefined;

    let cancelled = false;
    let started = false;
    let handle: { destroy: () => void } | null = null;
    let idle: number | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let io: IntersectionObserver | null = null;

    const start = (): void => {
      if (started || cancelled) return;
      started = true;
      import('./hero-backdrop-gl.js')
        .then((mod) => {
          if (cancelled) return;
          handle = mod.startBackdrop({
            host,
            variant,
            still: Boolean(reduce),
            onReady: () => { if (!cancelled) setState('ready'); },
            onFail: () => { if (!cancelled) setState('failed'); },
          });
        })
        .catch(() => { if (!cancelled) setState('failed'); });
    };

    // After first paint and idle, and only while the backdrop is actually on screen.
    const whenIdle = (): void => {
      const run = (): void => {
        if (typeof IntersectionObserver !== 'function') {
          start();
          return;
        }
        io = new IntersectionObserver((entries) => {
          if (!entries.some((entry) => entry.isIntersecting)) return;
          io?.disconnect();
          start();
        }, { threshold: 0 });
        io.observe(host);
      };
      if (typeof window.requestIdleCallback === 'function') idle = window.requestIdleCallback(run, { timeout: 1800 });
      else timer = setTimeout(run, 600);
    };
    if (document.readyState === 'complete') whenIdle();
    else window.addEventListener('load', whenIdle, { once: true });

    return () => {
      cancelled = true;
      window.removeEventListener('load', whenIdle);
      if (idle !== undefined && typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idle);
      if (timer !== undefined) clearTimeout(timer);
      io?.disconnect();
      handle?.destroy();
      handle = null;
    };
  }, [variant, reduce]);

  return (
    <div
      ref={hostRef}
      className={`hb hb--${variant}${className ? ` ${className}` : ''}`}
      data-state={state}
      aria-hidden="true"
    >
      <div className="hb-fallback" />
    </div>
  );
}
