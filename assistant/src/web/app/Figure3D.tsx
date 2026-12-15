import { useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties, type ReactElement } from 'react';
import { useMotionValue, useReducedMotion, useSpring } from 'motion/react';
import {
  REST_TILT,
  SIZE_PRESETS,
  formatFigureAt,
  parseFigure,
  pointerTilt,
  shadowShift,
  sliceOffsets,
  type FigureSize,
  type FigureTone,
} from './figure-3d.js';
import './styles/figure-3d.css';

export type { FigureSize, FigureTone } from './figure-3d.js';

export interface Figure3DProps {
  /** The formatted figure, exactly as it should read: "$4,210", "412", "-$86.20". This is the only real text. */
  value: string;
  /** Mono caps label above the figure. */
  label?: string;
  /** One line under the figure. */
  caption?: string;
  /** Change text under the figure, e.g. "+$120 vs last month". Coloured by `tone` when it is `pos` or `neg`. */
  delta?: string;
  /** Material: `gold` bullion, `ink` (follows the theme's ink), `signal` (live state), `pos` / `neg` (state colours). */
  tone?: FigureTone;
  /** `hero` for a page's headline figure, `lg` for a card's main figure, `md` for a row of figures. */
  size?: FigureSize;
  /** Count the figure up from zero once, the first time it scrolls into view. Default true. */
  countUp?: boolean;
  className?: string;
}

const SPRING = { stiffness: 140, damping: 20, mass: 0.7 } as const;
/** Pointer distance, in px, at which a figure reaches its largest tilt. */
const REACH_MIN = 360;

/**
 * Figure3D: a money figure as a floating, sculptural numeral.
 *
 * Accessibility: `value` is rendered once, as real selectable text on the front face. The extruded
 * slices, the reflection and the highlight are empty `aria-hidden` spans that draw the same string
 * through CSS `attr()`, so a screen reader or a copy-paste sees the number exactly once.
 *
 * Motion (all written straight to the DOM, no per-frame React state): the stage turns toward the
 * pointer through two springs, a CSS float bobs the whole figure, and the first time it is on screen
 * the number counts up. Under `prefers-reduced-motion` the figure is flat, still and crisp.
 */
export function Figure3D({
  value,
  label,
  caption,
  delta,
  tone = 'gold',
  size = 'lg',
  countUp = true,
  className,
}: Figure3DProps): ReactElement {
  const reduce = useReducedMotion();
  const preset = SIZE_PRESETS[size];
  const slices = useMemo(() => sliceOffsets(preset.layers, preset.step), [preset.layers, preset.step]);

  const rootRef = useRef<HTMLElement>(null);
  const sceneRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const faceRef = useRef<HTMLSpanElement>(null);
  const valueRef = useRef(value);
  valueRef.current = value;
  /** The count-up plays once per mount: later value changes just swap the text. */
  const countedRef = useRef(false);

  const rx = useMotionValue<number>(REST_TILT.rx);
  const ry = useMotionValue<number>(REST_TILT.ry);
  const srx = useSpring(rx, SPRING);
  const sry = useSpring(ry, SPRING);

  /** Pointer parallax: one rAF-throttled window listener, alive only while the figure is on screen. */
  useEffect(() => {
    if (reduce) return undefined;
    const root = rootRef.current;
    const scene = sceneRef.current;
    const stage = stageRef.current;
    if (!root || !scene || !stage) return undefined;

    const apply = (): void => {
      stage.style.transform = `rotateX(${srx.get().toFixed(2)}deg) rotateY(${sry.get().toFixed(2)}deg)`;
      scene.style.setProperty('--f3d-shift', `${shadowShift(sry.get() - REST_TILT.ry, preset.maxTilt)}px`);
    };
    const offX = srx.on('change', apply);
    const offY = sry.on('change', apply);

    let frame = 0;
    let last: { x: number; y: number } | null = null;
    const flush = (): void => {
      frame = 0;
      if (!last) return;
      const rect = scene.getBoundingClientRect();
      const reach = Math.max(REACH_MIN, window.innerWidth * 0.42);
      const tilt = pointerTilt(last.x - (rect.left + rect.width / 2), last.y - (rect.top + rect.height / 2), reach, preset.maxTilt);
      rx.set(REST_TILT.rx + tilt.rx);
      ry.set(REST_TILT.ry + tilt.ry);
    };
    const onMove = (event: PointerEvent): void => {
      last = { x: event.clientX, y: event.clientY };
      if (frame === 0) frame = requestAnimationFrame(flush);
    };
    const onLeave = (): void => {
      last = null;
      rx.set(REST_TILT.rx);
      ry.set(REST_TILT.ry);
    };

    let listening = false;
    const listen = (on: boolean): void => {
      if (on === listening) return;
      listening = on;
      if (on) {
        window.addEventListener('pointermove', onMove, { passive: true });
        document.documentElement.addEventListener('pointerleave', onLeave);
      } else {
        window.removeEventListener('pointermove', onMove);
        document.documentElement.removeEventListener('pointerleave', onLeave);
        onLeave();
      }
    };

    const io = typeof IntersectionObserver === 'function'
      ? new IntersectionObserver((entries) => {
          const entry = entries[entries.length - 1];
          if (!entry) return;
          root.dataset.live = entry.isIntersecting ? 'true' : 'false';
          listen(entry.isIntersecting);
        }, { threshold: 0 })
      : null;
    io?.observe(root);
    if (!io) listen(true);

    return () => {
      io?.disconnect();
      listen(false);
      if (frame !== 0) cancelAnimationFrame(frame);
      offX();
      offY();
    };
  }, [reduce, preset.maxTilt, rx, ry, srx, sry]);

  /** Reveal and count-up. Writes text straight to the DOM; React never re-renders per frame. */
  useLayoutEffect(() => {
    const root = rootRef.current;
    const face = faceRef.current;
    if (!root || !face) return undefined;

    const write = (text: string): void => {
      face.textContent = text;
      for (const el of root.querySelectorAll<HTMLElement>('[data-t]')) el.setAttribute('data-t', text);
    };
    const finalText = valueRef.current;
    const parsed = parseFigure(finalText);
    const animate = !reduce && countUp && parsed !== null && typeof IntersectionObserver === 'function';
    let raf = 0;
    let io: IntersectionObserver | null = null;

    const run = (): void => {
      if (!parsed) return;
      countedRef.current = true;
      const start = performance.now();
      write(formatFigureAt(parsed, finalText, 0));
      const step = (now: number): void => {
        const t = Math.min(1, (now - start) / preset.countMs);
        write(formatFigureAt(parsed, finalText, t));
        if (t < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    };

    if (reduce || typeof IntersectionObserver !== 'function') {
      root.dataset.in = 'true';
      return undefined;
    }

    const rect = root.getBoundingClientRect();
    const onScreen = rect.top < window.innerHeight && rect.bottom > 0;
    if (onScreen) root.dataset.in = 'true';
    else root.dataset.in = 'false';
    if (onScreen && animate && !countedRef.current) run();

    if (!onScreen || (animate && !countedRef.current)) {
      io = new IntersectionObserver((entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        root.dataset.in = 'true';
        if (animate && !countedRef.current) run();
        io?.disconnect();
      }, { threshold: 0.3 });
      io.observe(root);
    }

    return () => {
      io?.disconnect();
      if (raf !== 0) cancelAnimationFrame(raf);
      // Leave the DOM on the exact current value: the next render (or unmount) sees the right text.
      if (faceRef.current) write(valueRef.current);
    };
  }, [value, reduce, countUp, preset.countMs]);

  const style = {
    '--f3d-rx': `${REST_TILT.rx}deg`,
    '--f3d-ry': `${REST_TILT.ry}deg`,
  } as CSSProperties;

  return (
    <figure
      ref={rootRef}
      className={`f3d f3d--${tone} f3d--${size}${className ? ` ${className}` : ''}`}
      data-tone={tone}
      data-size={size}
      style={style}
    >
      {label ? <p className="f3d-label eyebrow-mono">{label}</p> : null}
      <div className="f3d-reveal">
        <div className="f3d-bob">
          <div className="f3d-scene" ref={sceneRef}>
            <div className="f3d-stage" ref={stageRef}>
              {slices.map((slice) => (
                <span
                  key={slice.z}
                  className="f3d-slice"
                  aria-hidden="true"
                  data-t={value}
                  style={{ '--z': `${slice.z}px`, '--d': slice.depth } as CSSProperties}
                />
              ))}
              <span className="f3d-face fig-serif" ref={faceRef} data-t={value}>{value}</span>
            </div>
            <span className="f3d-floor" aria-hidden="true" data-t={value} />
          </div>
        </div>
      </div>
      {caption || delta ? (
        <figcaption className="f3d-foot">
          {delta ? <span className="f3d-delta fig">{delta}</span> : null}
          {caption ? <span className="f3d-caption">{caption}</span> : null}
        </figcaption>
      ) : null}
    </figure>
  );
}
