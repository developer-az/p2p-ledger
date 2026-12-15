import { useEffect, useRef } from 'react';
import './styles/ink-cta.css';
import { ctaPupilOffset } from './ink-cta-geometry.js';

export interface InkCTAProps {
  /** Opens the add-transaction sheet (same handler as the N shortcut). */
  onNew: () => void;
  className?: string;
}

/**
 * The living "New transaction" button: an organic glossy ink blob with gold
 * rim, two white eyes that follow the pointer, and idle breathing. The blob
 * morph, breathing, ripple and blink are CSS keyframes; one rAF-throttled
 * pointer listener writes the pupils straight to the DOM (no React state).
 * Under reduced motion the blob is still and no pointer listener starts.
 */
export function InkCTA({ onNew, className }: InkCTAProps) {
  const btnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const btn = btnRef.current;
    if (!btn) return undefined;
    let raf = 0;
    let px = 0;
    let py = 0;
    let seen = false;
    const apply = (): void => {
      raf = 0;
      const pupils = btn.querySelectorAll<HTMLElement>('.ink-cta-pupil');
      btn.querySelectorAll<HTMLElement>('.ink-cta-eye').forEach((eye, i) => {
        const pupil = pupils[i];
        if (!pupil) return;
        const r = eye.getBoundingClientRect();
        const off = ctaPupilOffset(
          { x: r.left + r.width / 2, y: r.top + r.height / 2 },
          seen ? { x: px, y: py } : null,
        );
        pupil.style.transform = `translate(${off.x.toFixed(2)}px, ${off.y.toFixed(2)}px)`;
      });
    };
    const onMove = (e: PointerEvent): void => {
      px = e.clientX;
      py = e.clientY;
      seen = true;
      if (!raf) raf = requestAnimationFrame(apply);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <button
      ref={btnRef}
      type="button"
      className={className ? `ink-cta ${className}` : 'ink-cta'}
      aria-label="New transaction"
      title="New transaction (N)"
      onClick={onNew}
    >
      <span className="ink-cta-body">
        <span className="ink-cta-aura" aria-hidden="true" />
        <span className="ink-cta-blob" aria-hidden="true" />
        <span className="ink-cta-eyes" aria-hidden="true">
          <span className="ink-cta-eye"><span className="ink-cta-pupil" /></span>
          <span className="ink-cta-eye"><span className="ink-cta-pupil" /></span>
        </span>
        <span className="ink-cta-label">
          <span className="ink-cta-label-full">New transaction</span>
          <span className="ink-cta-label-short">+ New</span>
        </span>
      </span>
    </button>
  );
}
