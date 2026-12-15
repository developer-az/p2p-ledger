import { useEffect, useRef, useState } from 'react';
import { activeSection, scrollProgress } from './motion.js';

export const CHAPTERS = [
  { id: 'overview', label: 'Top' },
  { id: 'pipeline', label: 'Demo' },
  { id: 'figures', label: 'What-if' },
  { id: 'security', label: 'Security' },
  { id: 'run', label: 'Run it' },
] as const;

/**
 * Compact scroll indicator: a thin progress bar across the top and, on wide screens, a
 * column of dots at the edge (current one marked with aria-current). Both track scroll
 * with a transform only; nothing hides or gates content.
 */
export function ChapterRail() {
  const [current, setCurrent] = useState<string>('overview');
  const top = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    let frame = 0;
    const write = () => {
      frame = 0;
      const doc = document.documentElement;
      const p = scrollProgress(window.scrollY, doc.scrollHeight, window.innerHeight);
      if (top.current) top.current.style.transform = `scaleX(${p.toFixed(4)})`;
      const tops = CHAPTERS.map((c) => ({ id: c.id, top: document.getElementById(c.id)?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY }));
      const next = activeSection(tops, window.innerHeight * 0.42, CHAPTERS[0].id);
      setCurrent((prev) => (prev === next ? prev : next));
    };
    const onScroll = () => { if (frame === 0) frame = requestAnimationFrame(write); };
    write();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame !== 0) cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <>
      <span className="lp-topthread" aria-hidden="true"><span className="lp-topthread-fill" ref={top} /></span>
      <nav className="lp-dots" aria-label="Page sections">
        {CHAPTERS.map((c) => (
          <a key={c.id} href={`#${c.id}`} className="lp-dot" aria-current={current === c.id ? 'location' : undefined}>
            <span className="lp-dot-label">{c.label}</span>
          </a>
        ))}
      </nav>
    </>
  );
}
