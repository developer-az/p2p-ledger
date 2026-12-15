import { useEffect, useId, useRef, type ReactElement } from 'react';
import { useReducedMotion } from 'motion/react';
import {
  BODY,
  INK_VIEWBOX,
  POSES,
  blinkAmount,
  clonePose,
  computeFrame,
  fmt,
  gazeFromPointer,
  lerp,
  lerpPose,
  mulberry32,
  nextBlinkDelay,
  svgId,
  type EyeFrame,
  type Frame,
  type InkMood,
} from './ink-blob-geometry.js';
import { GooFilter } from './GooFilter.js';
import './styles/ink-blob.css';

export type { InkMood } from './ink-blob-geometry.js';

/* ---------- Mascot ---------- */

export interface InkBlobProps {
  /** Rendered width in px. The drawing is 180 x 160, so height is 8/9 of it. */
  size?: number;
  mood?: InkMood;
  /**
   * `true`: the eyes follow the pointer. `false`: they look straight ahead.
   * Left out or `null`: the mood sets where they look.
   */
  gaze?: boolean | null;
  className?: string;
  /** Without a label the blob is decorative and hidden from assistive tech. */
  label?: string;
}

const STILL_T = 1.6;
/** The alert glow stays a tint under the rim, not a second outline. */
const HOT_OPACITY = 0.5;

function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function EyeShape({ side, ids, f }: { side: 0 | 1; ids: { mask: string }; f: EyeFrame }): ReactElement {
  const k = `e${side}`;
  return (
    <g data-ink={`${k}`} transform={`translate(${fmt(f.x)} ${fmt(f.y)})`} mask={`url(#${ids.mask})`}>
      <ellipse data-ink={`${k}-white`} className="ink-blob__eye" rx={fmt(f.rx)} ry={fmt(f.ry)} />
      <ellipse data-ink={`${k}-shade`} className="ink-blob__eye-shade" cx="0" cy={fmt(f.ry * 0.5)} rx={fmt(f.rx)} ry={fmt(f.ry * 0.45)} />
      <circle data-ink={`${k}-pupil`} className="ink-blob__pupil" cx={fmt(f.px)} cy={fmt(f.py)} r={fmt(f.pr)} />
      <circle
        data-ink={`${k}-shine`}
        className="ink-blob__shine"
        cx={fmt(f.px - f.pr * 0.32)}
        cy={fmt(f.py - f.pr * 0.38)}
        r={fmt(Math.max(0.8, f.pr * 0.3))}
      />
    </g>
  );
}

function EyeMask({ id, side, f }: { id: string; side: 0 | 1; f: EyeFrame }): ReactElement {
  const k = `m${side}`;
  return (
    <mask id={id} maskUnits="userSpaceOnUse" x="-40" y="-40" width="80" height="80">
      <rect x="-40" y="-40" width="80" height="80" fill="#fff" />
      <rect data-ink={`${k}-lid`} x="-40" y={fmt(f.lidY)} width="80" height={fmt(f.lidH)} fill="#000" transform={`rotate(${fmt(f.lidRot)})`} />
      <ellipse data-ink={`${k}-low`} cx="0" cy={fmt(f.lowCy)} rx={fmt(f.lowRx)} ry={fmt(f.lowRy)} fill="#000" />
    </mask>
  );
}

interface Refs {
  creature: Element;
  bodyDark: Element;
  bodyRim: Element;
  bodyIn: Element;
  bodyHot: Element;
  clip: Element;
  hl: Element;
  shadow: Element;
  trDark: Element[];
  trRim: Element[];
  eyes: { g: Element; white: Element; shade: Element; pupil: Element; shine: Element; lid: Element; low: Element }[];
}

function collect(root: SVGSVGElement): Refs | null {
  const q = (n: string): Element | null => root.querySelector(`[data-ink="${n}"]`);
  const all = (p: string): Element[] => [0, 1, 2, 3].map((i) => q(`${p}${i}`)).filter((e): e is Element => e !== null);
  const eye = (s: 0 | 1) => {
    const k = `e${s}`;
    const m = `m${s}`;
    const g = q(k);
    const white = q(`${k}-white`);
    const shade = q(`${k}-shade`);
    const pupil = q(`${k}-pupil`);
    const shine = q(`${k}-shine`);
    const lid = q(`${m}-lid`);
    const low = q(`${m}-low`);
    return g && white && shade && pupil && shine && lid && low ? { g, white, shade, pupil, shine, lid, low } : null;
  };
  const creature = q('creature');
  const bodyDark = q('body-dark');
  const bodyRim = q('body-rim');
  const bodyIn = q('body-in');
  const bodyHot = q('body-hot');
  const clip = q('clip-body');
  const hl = q('hl');
  const shadow = q('shadow');
  const e0 = eye(0);
  const e1 = eye(1);
  if (!creature || !bodyDark || !bodyRim || !bodyIn || !bodyHot || !clip || !hl || !shadow || !e0 || !e1) return null;
  return { creature, bodyDark, bodyRim, bodyIn, bodyHot, clip, hl, shadow, trDark: all('tr-dark-'), trRim: all('tr-rim-'), eyes: [e0, e1] };
}

function applyFrame(r: Refs, f: Frame): void {
  r.creature.setAttribute('transform', f.transform);
  for (const el of [r.bodyDark, r.bodyRim, r.bodyIn, r.bodyHot, r.clip]) el.setAttribute('d', f.body);
  r.bodyHot.setAttribute('opacity', String(Math.round(f.hot * HOT_OPACITY * 100) / 100));
  r.hl.setAttribute('transform', `translate(${fmt(f.hlX)} ${fmt(f.hlY)})`);
  r.shadow.setAttribute('rx', fmt(f.shadowRx));
  r.shadow.setAttribute('opacity', String(Math.round(f.shadowOpacity * 100) / 100));
  for (let i = 0; i < 4; i += 1) {
    const d = f.tendrils[i] ?? '';
    r.trDark[i]?.setAttribute('d', d);
    r.trRim[i]?.setAttribute('d', d);
  }
  f.eyes.forEach((e, i) => {
    const t = r.eyes[i];
    if (!t) return;
    t.g.setAttribute('transform', `translate(${fmt(e.x)} ${fmt(e.y)})`);
    t.white.setAttribute('rx', fmt(e.rx));
    t.white.setAttribute('ry', fmt(e.ry));
    t.shade.setAttribute('cy', fmt(e.ry * 0.5));
    t.shade.setAttribute('rx', fmt(e.rx));
    t.shade.setAttribute('ry', fmt(e.ry * 0.45));
    t.pupil.setAttribute('cx', fmt(e.px));
    t.pupil.setAttribute('cy', fmt(e.py));
    t.pupil.setAttribute('r', fmt(e.pr));
    t.shine.setAttribute('cx', fmt(e.px - e.pr * 0.32));
    t.shine.setAttribute('cy', fmt(e.py - e.pr * 0.38));
    t.shine.setAttribute('r', fmt(Math.max(0.8, e.pr * 0.3)));
    t.lid.setAttribute('y', fmt(e.lidY));
    t.lid.setAttribute('height', fmt(e.lidH));
    t.lid.setAttribute('transform', `rotate(${fmt(e.lidRot)})`);
    t.low.setAttribute('cy', fmt(e.lowCy));
    t.low.setAttribute('rx', fmt(e.lowRx));
    t.low.setAttribute('ry', fmt(e.lowRy));
  });
}

/**
 * InkBlob: the P2P Ledger mascot, a liquid-ink creature with gold rim light
 * and two expressive white eyes. Pure inline SVG. One rAF loop writes path
 * data straight to the DOM, so a moving blob costs no React renders. Under
 * `prefers-reduced-motion` it renders one complete still frame and starts no
 * loop and no pointer listener.
 *
 * Decorative by default (`aria-hidden`). Pass `label` to make it an image.
 */
export function InkBlob({ size = 120, mood = 'idle', gaze = null, className, label }: InkBlobProps): ReactElement {
  const reduce = useReducedMotion();
  const raw = useId();
  const ref = useRef<SVGSVGElement>(null);
  const moodRef = useRef<InkMood>(mood);
  const gazeRef = useRef<boolean | null>(gaze);
  moodRef.current = mood;
  gazeRef.current = gaze;

  const id = (n: string): string => svgId(`ib-${n}`, raw);
  const gooId = id('goo');
  const flat = size < 44;

  const pose0 = POSES[mood];
  const frame0 = computeFrame(pose0, {
    t: STILL_T,
    blink: 0,
    lookX: gaze === false ? 0 : pose0.lookX,
    lookY: gaze === false ? 0 : pose0.lookY,
  });

  useEffect(() => {
    if (reduce) return undefined;
    const svg = ref.current;
    if (!svg) return undefined;
    const refs = collect(svg);
    if (!refs) return undefined;

    const rand = mulberry32(hashSeed(raw));
    const phase = rand() * 20;
    let pose = clonePose(POSES[moodRef.current]);
    let lookX = pose.lookX;
    let lookY = pose.lookY;
    let nextBlink = 1 + rand() * 2;
    let blinkStart = -10;
    let pointer: { x: number; y: number } | null = null;
    let target = { x: 0, y: 0 };
    let dirty = false;
    let visible = true;
    let raf = 0;
    let last = performance.now();
    const t0 = last;

    const onMove = (e: PointerEvent): void => {
      pointer = { x: e.clientX, y: e.clientY };
      dirty = true;
    };
    window.addEventListener('pointermove', onMove, { passive: true });

    const io =
      typeof IntersectionObserver === 'function'
        ? new IntersectionObserver((entries) => {
            const e = entries[entries.length - 1];
            if (e) visible = e.isIntersecting;
          })
        : null;
    io?.observe(svg);

    const tick = (now: number): void => {
      raf = requestAnimationFrame(tick);
      if (!visible) {
        last = now;
        return;
      }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = (now - t0) / 1000 + phase;

      pose = lerpPose(pose, POSES[moodRef.current], 1 - Math.exp(-dt * 7));

      const g = gazeRef.current;
      let tx = g === false ? 0 : pose.lookX;
      let ty = g === false ? 0 : pose.lookY;
      if (g === true && pointer) {
        if (dirty) {
          dirty = false;
          const r = svg.getBoundingClientRect();
          target = gazeFromPointer(pointer.x - (r.left + r.width / 2), pointer.y - (r.top + r.height * 0.55));
        }
        tx = target.x;
        ty = target.y;
      } else if (g !== false && pose.sweep > 0.01) {
        tx = lerp(tx, Math.sin(t * 1.7) * 0.95, pose.sweep);
        ty = lerp(ty, 0, pose.sweep);
      }
      const follow = 1 - Math.exp(-dt * 9);
      lookX += (tx - lookX) * follow;
      lookY += (ty - lookY) * follow;

      if (t >= nextBlink) {
        blinkStart = t;
        nextBlink = t + 0.17 + nextBlinkDelay(rand);
      }
      const blink = blinkAmount((t - blinkStart) * 1000);

      applyFrame(refs, computeFrame(pose, { t, blink, lookX, lookY }));
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      io?.disconnect();
    };
  }, [reduce, raw]);

  const width = size;
  const height = Math.round((size * INK_VIEWBOX.h) / INK_VIEWBOX.w);
  const labelled = label !== undefined && label !== '';
  const maskL = id('ml');
  const maskR = id('mr');
  const dark = (i: number): string => frame0.tendrils[i] ?? '';

  return (
    <svg
      ref={ref}
      className={['ink-blob', `ink-blob--${mood}`, flat ? 'ink-blob--flat' : '', className].filter(Boolean).join(' ')}
      viewBox={`${INK_VIEWBOX.x} ${INK_VIEWBOX.y} ${INK_VIEWBOX.w} ${INK_VIEWBOX.h}`}
      width={width}
      height={height}
      role={labelled ? 'img' : undefined}
      aria-label={labelled ? label : undefined}
      aria-hidden={labelled ? undefined : true}
      focusable="false"
      data-mood={mood}
    >
      <defs>
        {flat ? null : <GooFilter id={gooId} />}
        <linearGradient id={id('rim')} gradientUnits="userSpaceOnUse" x1="68" y1="62" x2="176" y2="182">
          <stop offset="0" className="ink-blob__rim-hi" />
          <stop offset="0.45" className="ink-blob__rim-mid" />
          <stop offset="1" className="ink-blob__rim-lo" />
        </linearGradient>
        <linearGradient id={id('rimin')} gradientUnits="userSpaceOnUse" x1="76" y1="70" x2="172" y2="178">
          <stop offset="0.4" className="ink-blob__rim-hi" stopOpacity="0" />
          <stop offset="1" className="ink-blob__rim-hi" />
        </linearGradient>
        <radialGradient id={id('body')} gradientUnits="userSpaceOnUse" cx="100" cy="88" r="96">
          <stop offset="0" className="ink-blob__body-hi" />
          <stop offset="0.55" className="ink-blob__body" />
          <stop offset="1" className="ink-blob__body" />
        </radialGradient>
        <radialGradient id={id('hl')}>
          <stop offset="0" stopColor="#fff" stopOpacity="0.5" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id('floor')}>
          <stop offset="0" className="ink-blob__floor" />
          <stop offset="1" className="ink-blob__floor" stopOpacity="0" />
        </radialGradient>
        <clipPath id={id('clip')}>
          <path data-ink="clip-body" d={frame0.body} />
        </clipPath>
        <EyeMask id={maskL} side={0} f={frame0.eyes[0]} />
        <EyeMask id={maskR} side={1} f={frame0.eyes[1]} />
      </defs>

      <ellipse
        data-ink="shadow"
        cx={BODY.cx}
        cy={BODY.cy + BODY.ry + 16}
        rx={fmt(frame0.shadowRx)}
        ry="7"
        fill={`url(#${id('floor')})`}
        opacity={String(Math.round(frame0.shadowOpacity * 100) / 100)}
      />

      <g data-ink="creature" transform={frame0.transform}>
        <g filter={flat ? undefined : `url(#${gooId})`}>
          <g
            className="ink-blob__rim-layer"
            fill={`url(#${id('rim')})`}
            stroke={`url(#${id('rim')})`}
            strokeWidth={flat ? 4 : 5.2}
            strokeLinejoin="round"
          >
            <path data-ink="body-rim" d={frame0.body} />
            {[0, 1, 2, 3].map((i) => (
              <path key={i} data-ink={`tr-rim-${i}`} d={dark(i)} />
            ))}
          </g>
          <g fill={`url(#${id('body')})`}>
            <path data-ink="body-dark" d={frame0.body} />
            {[0, 1, 2, 3].map((i) => (
              <path key={i} data-ink={`tr-dark-${i}`} d={dark(i)} />
            ))}
          </g>
        </g>

        <g clipPath={`url(#${id('clip')})`}>
          <path data-ink="body-in" d={frame0.body} fill="none" stroke={`url(#${id('rimin')})`} strokeWidth="7" opacity="0.6" />
          <path data-ink="body-hot" d={frame0.body} fill="none" className="ink-blob__hot" strokeWidth="6" opacity={String(frame0.hot * HOT_OPACITY)} />
          <g data-ink="hl" transform={`translate(${fmt(frame0.hlX)} ${fmt(frame0.hlY)})`}>
            <ellipse cx="100" cy="92" rx="34" ry="17" transform="rotate(-28 100 92)" fill={`url(#${id('hl')})`} />
            <ellipse className="ink-blob__spec" cx="89" cy="85" rx="9" ry="3.4" transform="rotate(-32 89 85)" />
            <circle className="ink-blob__spec" cx="107" cy="79" r="1.7" />
            <path
              className="ink-blob__streak"
              d="M82 118 Q76 130 80 142"
              fill="none"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </g>
        </g>

        <EyeShape side={0} ids={{ mask: maskL }} f={frame0.eyes[0]} />
        <EyeShape side={1} ids={{ mask: maskR }} f={frame0.eyes[1]} />
      </g>
    </svg>
  );
}
