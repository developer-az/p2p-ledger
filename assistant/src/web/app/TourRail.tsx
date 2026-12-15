import {
  forwardRef,
  useEffect,
  useId,
  useImperativeHandle,
  useReducer,
  useRef,
  useState,
  type MutableRefObject,
  type ReactElement,
} from 'react';
import { useReducedMotion } from 'motion/react';
import './styles/tour.css';
import { GooFilter } from './GooFilter.js';
import { useGooId } from './goo-id.js';
import { blinkAmount, clamp, closedSmoothPath, mulberry32, nextBlinkDelay } from './ink-blob-geometry.js';
import {
  DROPLETS,
  LOBE_KEYS,
  bodyRadiusAt,
  dropletAnchor,
  fmt,
  gazeToward,
  globBodyPoints,
  isCrowdedTarget,
  lobeAt,
  placeGlob,
  rectPath,
  springStep,
  tendrilPath,
  tourInsets,
  type Box,
  type Lobe,
  type Pt,
  type Spring1,
} from './liquid-tour-geometry.js';
import { navigate } from './router.js';
import { TOUR_STEPS, loadTour, saveTour, tourReducer } from './tour.js';
import { Icon } from './ui.js';

export interface TourRailHandle {
  /** Opens the tour at its first step. */
  start: () => void;
}

const TARGET_CLASS = 'tour-target';
const RING_PAD = 8;
const RING_RADIUS = 18;
const GAP = 42;
/** Seconds into the clock used for the still (reduced-motion) frame. */
const STILL_T = 2.4;
/** How long a step may wait for its anchor before the glob gives up and docks. */
const MISSING_GRACE = 1400;
/** Eye centres, from the card's top-left corner. */
const EYES = [
  { ox: 54, oy: 56, lid: 10 },
  { ox: 83, oy: 51, lid: -10 },
] as const;

function reducedMotion(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function findTarget(target: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-tour="${target}"]`);
}

/** Anything modal on screen owns Escape; the tour steps back. */
function hasOpenModal(): boolean {
  return document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]:not(dialog)') !== null;
}

/* ---------- The glob's physics, written straight to the DOM ---------- */

interface GlobContext {
  /** Holds the ink and eye layers; elements are found by `data-tg`. */
  svg: ParentNode;
  card: HTMLElement;
  target: MutableRefObject<HTMLElement | null>;
  closing: MutableRefObject<boolean>;
  last: MutableRefObject<boolean>;
  /** Index of the current step: picks the keyed silhouette. */
  step: MutableRefObject<number>;
  kick: MutableRefObject<(() => void) | null>;
  reduce: boolean;
  onGone: () => void;
}

const spring = (x = 0): Spring1 => ({ x, v: 0 });

/**
 * One rAF loop moves a springy ink puddle to the target, morphs its lobed
 * outline, draws its tendril, droplets, eyes and the spotlight ring, and writes
 * attributes directly, so a moving glob costs no React renders. With `reduce`
 * there is no loop: the same code draws one complete still frame whenever the
 * page moves.
 */
function runGlob(ctx: GlobContext): () => void {
  const { svg, card, reduce } = ctx;
  const one = (name: string): Element | null => svg.querySelector(`[data-tg="${name}"]`);
  const many = (name: string, n: number): (Element | null)[] => Array.from({ length: n }, (_, i) => one(`${name}${i}`));
  const set = (el: Element | null | undefined, name: string, value: string | number): void => {
    el?.setAttribute(name, typeof value === 'number' ? fmt(value) : value);
  };

  const el = {
    ring: one('ring'),
    ringLine: one('ring-line'),
    ringHalo: one('ring-halo'),
    shadow: one('shadow'),
    glow: one('glow'),
    bodyRim: one('body-rim'),
    bodyDark: one('body-dark'),
    bodyIn: one('body-in'),
    hole: one('clip-hole'),
    trRim: one('tr-rim'),
    trDark: one('tr-dark'),
    dropRim: many('drop-rim-', DROPLETS.length),
    dropDark: many('drop-dark-', DROPLETS.length),
    hlSoft: many('hl-soft', 2),
    hlSpec: many('hl-spec', 2),
    eye: many('eye', 2),
    eyeBody: many('eye-body', 2),
    pupil: many('pupil', 2),
    shine: many('shine', 2),
    lid: many('lid', 2),
  };

  const keyFor = (): readonly Lobe[] => LOBE_KEYS[ctx.step.current % LOBE_KEYS.length] as readonly Lobe[];
  const lobes: Lobe[] = keyFor().map((l) => ({ ...l }));

  const sim = {
    x: spring(),
    y: spring(),
    s: spring(reduce ? 1 : 0.3),
    reach: spring(),
    tx: spring(),
    ty: spring(),
    ring: { x: spring(), y: spring(), w: spring(), h: spring() },
    ringAlpha: 0,
    ringSeen: false,
    drops: DROPLETS.map(() => ({ x: spring(), y: spring() })),
    goal: { x: 0, y: 0, tip: null as Pt | null, ring: null as Box | null },
    w: 372,
    h: 320,
    look: { x: 0, y: 0 },
    init: false,
    hadTarget: false,
    tipSeen: false,
    bounds: undefined as Box | undefined,
    pts: [] as Pt[],
    cx: 0,
    cy: 0,
    angle: 0,
  };
  let missingSince = 0;

  const rand = mulberry32(0x7041);
  const phase = rand() * 12;
  let blinkStart = -10;
  let nextBlink = 1.6 + rand() * 2;
  let dirty = true;
  let raf = 0;
  let timer = 0;
  let done = false;

  const measure = (): void => {
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const vh = window.innerHeight;
    const insets = tourInsets(vw);
    // The ink may spill a little past the card, never off the screen or under the top bar.
    const bx = Math.max(3, insets.left - 14);
    const by = insets.top - 18;
    sim.bounds = { x: bx, y: by, w: vw - 3 - bx, h: vh - 3 - by };

    let target: Box | null = null;
    const node = ctx.target.current;
    if (node?.isConnected) {
      const r = node.getBoundingClientRect();
      // Keep only the part on screen, so a tall list still has a sensible edge.
      const x0 = Math.max(0, r.left);
      const y0 = Math.max(0, r.top);
      const x1 = Math.min(vw, r.right);
      const y1 = Math.min(vh, r.bottom);
      if (x1 - x0 > 4 && y1 - y0 > 4) target = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }

    // A target that fills the screen has no clear side: the glob shrinks and docks low.
    if (target || !sim.hadTarget) {
      if (isCrowdedTarget(target, { w: vw, h: vh })) card.setAttribute('data-compact', '');
      else card.removeAttribute('data-compact');
    }
    const w = card.offsetWidth;
    const h = card.offsetHeight;
    if (w > 0 && h > 0) {
      sim.w = w;
      sim.h = h;
    }

    const now = performance.now();
    if (target) missingSince = 0;
    else if (!missingSince) missingSince = now;
    // Between two steps the old anchor is gone and the new one has not rendered
    // yet: hold still with the arm pulled in, instead of wandering to a corner.
    if (!target && sim.hadTarget && now - missingSince < MISSING_GRACE) {
      sim.goal = { x: sim.goal.x, y: sim.goal.y, tip: null, ring: null };
      return;
    }

    const place = placeGlob({
      target,
      card: { w: sim.w, h: sim.h },
      viewport: { w: vw, h: vh },
      insets,
      gap: GAP,
      ringPad: RING_PAD,
    });
    if (target) sim.hadTarget = true;
    sim.goal = { x: place.x, y: place.y, tip: place.tip, ring: place.ring };
  };

  /** The outline for time t, from the current position, velocity, lobes and tendril. */
  const shape = (t: number): void => {
    const s = clamp(sim.s.x, 0, 1.15);
    const cx = sim.x.x + sim.w / 2;
    const cy = sim.y.x + sim.h / 2;
    const tip: Pt | null = sim.tipSeen ? { x: sim.tx.x, y: sim.ty.x } : null;
    const angle = tip ? Math.atan2(tip.y - cy, tip.x - cx) : 0;
    sim.cx = cx;
    sim.cy = cy;
    sim.angle = angle;
    sim.pts = globBodyPoints({
      cx,
      cy,
      hw: sim.w / 2,
      hh: sim.h / 2,
      t,
      vx: reduce ? 0 : sim.x.v,
      vy: reduce ? 0 : sim.y.v,
      bulgeAngle: angle,
      bulge: tip ? clamp(sim.reach.x, 0, 1) : 0,
      scale: s,
      lobes,
      bounds: sim.bounds,
    });
  };

  const body = (): { cx: number; cy: number; radiusAt: (a: number) => number } => ({
    cx: sim.cx,
    cy: sim.cy,
    radiusAt: (a) => bodyRadiusAt(sim.pts, sim.cx, sim.cy, a),
  });

  const snap = (): void => {
    const g = sim.goal;
    sim.x.x = g.x;
    sim.y.x = g.y;
    sim.x.v = 0;
    sim.y.v = 0;
    sim.s.x = 1;
    sim.s.v = 0;
    sim.reach.x = g.tip ? 1 : 0;
    sim.reach.v = 0;
    if (g.tip) {
      sim.tx.x = g.tip.x;
      sim.ty.x = g.tip.y;
      sim.tipSeen = true;
    }
    if (g.ring) {
      sim.ring.x.x = g.ring.x;
      sim.ring.y.x = g.ring.y;
      sim.ring.w.x = g.ring.w;
      sim.ring.h.x = g.ring.h;
      sim.ringSeen = true;
    }
    sim.ringAlpha = g.ring ? 1 : 0;
    lobes.forEach((l, i) => Object.assign(l, keyFor()[i]));
    shape(STILL_T);
    DROPLETS.forEach((spec, i) => {
      const a = dropletAnchor(spec, STILL_T, body());
      const d = sim.drops[i];
      if (d) {
        d.x.x = a.x;
        d.y.x = a.y;
      }
    });
  };

  const render = (t: number, blink: number): void => {
    const s = clamp(sim.s.x, 0, 1.15);
    const reach = clamp(sim.reach.x, 0, 1);
    const { cx, cy, angle, pts } = sim;
    // The tip is remembered while the arm retracts, so it shrinks instead of vanishing.
    const tip: Pt | null = sim.tipSeen ? { x: sim.tx.x, y: sim.ty.x } : null;
    const speed = Math.hypot(sim.x.v, sim.y.v);

    const d = closedSmoothPath(pts);
    for (const n of [el.bodyRim, el.bodyDark, el.bodyIn]) set(n, 'd', d);
    // Gloss is clipped to the ink outside the copy: the moving highlights never cross the text.
    set(el.hole, 'd', `${d}${rectPath(cx - (sim.w / 2) * s, cy - (sim.h / 2) * s, sim.w * s, sim.h * s)}`);

    // Tendril: grows from inside the body to the ring once the glob has arrived.
    let arm = '';
    if (tip && reach > 0.02) {
      const inset = (Math.min(sim.w, sim.h) / 2) * 0.5;
      const root = { x: cx + Math.cos(angle) * inset, y: cy + Math.sin(angle) * inset };
      arm = tendrilPath({ root, tip, t, reach, baseWidth: 30 * s, tipWidth: 16 });
    }
    set(el.trRim, 'd', arm);
    set(el.trDark, 'd', arm);

    const b = body();
    DROPLETS.forEach((spec, i) => {
      const dr = sim.drops[i];
      if (!dr) return;
      const a = dropletAnchor(spec, t, b);
      const r = a.r * s;
      set(el.dropRim[i], 'cx', dr.x.x);
      set(el.dropRim[i], 'cy', dr.y.x);
      set(el.dropRim[i], 'r', r + 1.8);
      set(el.dropDark[i], 'cx', dr.x.x);
      set(el.dropDark[i], 'cy', dr.y.x);
      set(el.dropDark[i], 'r', r);
    });

    // Contact shadow and gold underglow follow the lowest part of the puddle.
    let minX = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of pts) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
    const mid = (minX + maxX) / 2;
    const span = Math.max(0, maxX - minX);
    set(el.shadow, 'cx', mid);
    set(el.shadow, 'cy', maxY + 10);
    set(el.shadow, 'rx', span * 0.36);
    set(el.glow, 'cx', mid);
    set(el.glow, 'cy', maxY + 4);
    set(el.glow, 'rx', span * 0.3);

    // Gloss sits on the two tallest-moving lobes, just inside the rim.
    for (let i = 0; i < 2; i += 1) {
      const l = lobes[i];
      if (!l) continue;
      const lb = lobeAt(l, i, t);
      const r = bodyRadiusAt(pts, cx, cy, lb.a);
      const inward = Math.min(18, 7 + lb.h * 0.22);
      const px = cx + Math.cos(lb.a) * (r - inward) * 1;
      const py = cy + Math.sin(lb.a) * (r - inward) * 1;
      const tf = `translate(${fmt(px)} ${fmt(py)}) rotate(${fmt((lb.a * 180) / Math.PI + 90)})`;
      const strength = Math.round(clamp((lb.h - 14) / 28, 0, 1) * 100) / 100;
      for (const n of [el.hlSoft[i], el.hlSpec[i]]) {
        set(n, 'transform', tf);
        set(n, 'opacity', strength);
      }
    }

    // Eyes sit in the card's header; they look at the tendril tip, squint when it moves fast.
    const lookAt = tip ?? (sim.goal.ring ? { x: sim.goal.ring.x + sim.goal.ring.w / 2, y: sim.goal.ring.y + sim.goal.ring.h / 2 } : null);
    const happy = ctx.last.current;
    const eyeAt = (e: (typeof EYES)[number]): Pt => ({ x: sim.x.x + e.ox, y: sim.y.x + e.oy });
    if (reduce) {
      const g = gazeToward(eyeAt(EYES[0]), lookAt);
      sim.look.x = g.x;
      sim.look.y = g.y;
    }
    EYES.forEach((e, i) => {
      const at = eyeAt(e);
      const ex = cx + (at.x - cx) * s;
      const ey = cy + (at.y - cy) * s;
      const idle = lookAt ? 0 : 1;
      const lx = sim.look.x * 4.4 + idle * Math.sin(t * 0.6 + i) * 1.6;
      const ly = sim.look.y * 5 + idle * Math.sin(t * 0.42) * 0.8;
      const squint = clamp(speed / 500, 0, 1);
      const lower = happy ? -3 : 1.4 + squint * 3.2;
      const rot = happy ? e.lid * 0.2 : e.lid;
      set(el.eye[i], 'transform', `translate(${fmt(ex)} ${fmt(ey)}) scale(${fmt(s)})`);
      set(el.eyeBody[i], 'transform', `scale(1 ${fmt(Math.max(0.06, 1 - blink * 0.94))})`);
      set(el.pupil[i], 'cx', lx);
      set(el.pupil[i], 'cy', ly);
      set(el.shine[i], 'cx', lx - 1.9);
      set(el.shine[i], 'cy', ly - 2.2);
      set(el.lid[i], 'transform', `translate(0 ${fmt(lower)}) rotate(${fmt(rot)} 0 -8)`);
    });

    // Spotlight ring around the target.
    const rg = sim.ring;
    for (const n of [el.ringLine, el.ringHalo]) {
      set(n, 'x', rg.x.x);
      set(n, 'y', rg.y.x);
      set(n, 'width', Math.max(0, rg.w.x));
      set(n, 'height', Math.max(0, rg.h.x));
    }
    set(el.ring, 'opacity', Math.round(sim.ringAlpha * 100) / 100);

    card.style.transform = `translate3d(${fmt(sim.x.x)}px, ${fmt(sim.y.x)}px, 0) scale(${fmt(s)})`;
    card.style.opacity = String(Math.round(clamp(s * 1.25, 0, 1) * 100) / 100);
  };

  const first = (): void => {
    const g = sim.goal;
    if (reduce) {
      snap();
      return;
    }
    // Oozes up from just below its place, small, and grows to full size.
    sim.x.x = g.x;
    sim.y.x = g.y + 46;
    if (g.tip) {
      sim.tx.x = g.tip.x;
      sim.ty.x = g.tip.y;
      sim.tipSeen = true;
    }
    if (g.ring) {
      sim.ring.x.x = g.ring.x;
      sim.ring.y.x = g.ring.y;
      sim.ring.w.x = g.ring.w;
      sim.ring.h.x = g.ring.h;
      sim.ringSeen = true;
    }
    // The droplets start inside the body and bud out of it.
    for (const dr of sim.drops) {
      dr.x.x = sim.x.x + sim.w / 2;
      dr.y.x = sim.y.x + sim.h / 2;
    }
  };

  /* Reduced motion: no loop, one still frame, redrawn when the page moves. */
  const stillFrame = (): void => {
    if (done) return;
    measure();
    const g = sim.goal;
    if (!sim.init) {
      sim.init = true;
    }
    if (!g.ring) sim.ringAlpha = 0;
    snap();
    render(STILL_T, 0);
  };

  let queued = 0;
  const schedule = (): void => {
    if (queued) return;
    queued = requestAnimationFrame(() => {
      queued = 0;
      stillFrame();
    });
  };

  const onMove = (): void => {
    dirty = true;
    if (reduce) schedule();
  };
  ctx.kick.current = onMove;

  window.addEventListener('resize', onMove);
  window.addEventListener('scroll', onMove, { capture: true, passive: true });
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(onMove) : null;
  ro?.observe(card);

  if (reduce) {
    stillFrame();
    timer = window.setInterval(schedule, 500);
  } else {
    let last = performance.now();
    const t0 = last;
    let lastMeasure = -1e9;

    const tick = (now: number): void => {
      if (done) return;
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = (now - t0) / 1000 + phase;

      if (dirty || now - lastMeasure > 300) {
        measure();
        dirty = false;
        lastMeasure = now;
        if (!sim.init) {
          sim.init = true;
          first();
        }
      }
      const g = sim.goal;

      springStep(sim.s, ctx.closing.current ? 0 : 1, dt, 170, 17);
      if (ctx.closing.current && sim.s.x < 0.04) {
        done = true;
        ctx.onGone();
        return;
      }
      springStep(sim.x, g.x, dt, 110, 15);
      springStep(sim.y, g.y, dt, 110, 15);

      // The silhouette morphs toward this step's keyed lobes.
      const morph = 1 - Math.exp(-dt * 2.4);
      const key = keyFor();
      lobes.forEach((l, i) => {
        const k = key[i];
        if (!k) return;
        l.a += (k.a - l.a) * morph;
        l.w += (k.w - l.w) * morph;
        l.h += (k.h - l.h) * morph;
      });

      // The arm only grows once the glob has nearly arrived, and pulls back when it leaves.
      const away = Math.hypot(g.x - sim.x.x, g.y - sim.y.x);
      const grow = g.tip !== null && away < 36 && !ctx.closing.current;
      springStep(sim.reach, grow ? 1 : 0, dt, 70, 9.5);
      if (g.tip) {
        if (!sim.tipSeen) {
          sim.tx.x = g.tip.x;
          sim.ty.x = g.tip.y;
          sim.tipSeen = true;
        }
        springStep(sim.tx, g.tip.x, dt, 150, 20);
        springStep(sim.ty, g.tip.y, dt, 150, 20);
      }

      const rg = sim.ring;
      if (g.ring) {
        if (!sim.ringSeen) {
          rg.x.x = g.ring.x;
          rg.y.x = g.ring.y;
          rg.w.x = g.ring.w;
          rg.h.x = g.ring.h;
          sim.ringSeen = true;
        }
        springStep(rg.x, g.ring.x, dt, 190, 24);
        springStep(rg.y, g.ring.y, dt, 190, 24);
        springStep(rg.w, g.ring.w, dt, 190, 24);
        springStep(rg.h, g.ring.h, dt, 190, 24);
      }
      sim.ringAlpha += ((g.ring && !ctx.closing.current ? 1 : 0) - sim.ringAlpha) * (1 - Math.exp(-dt * 9));

      shape(t);
      const b = body();
      DROPLETS.forEach((spec, i) => {
        const dr = sim.drops[i];
        if (!dr) return;
        const a = dropletAnchor(spec, t, b);
        springStep(dr.x, a.x, dt, 40, 6.5);
        springStep(dr.y, a.y, dt, 40, 6.5);
      });

      let lookAt: Pt | null = null;
      if (g.tip) lookAt = { x: sim.tx.x, y: sim.ty.x };
      else if (g.ring) lookAt = { x: g.ring.x + g.ring.w / 2, y: g.ring.y + g.ring.h / 2 };
      const eye0 = { x: sim.x.x + EYES[0].ox, y: sim.y.x + EYES[0].oy };
      const want = gazeToward(eye0, lookAt);
      const follow = 1 - Math.exp(-dt * 8);
      sim.look.x += (want.x - sim.look.x) * follow;
      sim.look.y += (want.y - sim.look.y) * follow;

      if (t >= nextBlink) {
        blinkStart = t;
        nextBlink = t + 0.2 + nextBlinkDelay(rand);
      }
      render(t, blinkAmount((t - blinkStart) * 1000));
    };
    raf = requestAnimationFrame(tick);
  }

  return () => {
    done = true;
    cancelAnimationFrame(raf);
    if (queued) cancelAnimationFrame(queued);
    if (timer) window.clearInterval(timer);
    window.removeEventListener('resize', onMove);
    window.removeEventListener('scroll', onMove, { capture: true });
    ro?.disconnect();
    if (ctx.kick.current === onMove) ctx.kick.current = null;
  };
}

/* ---------- The ink body, drawn as one SVG under the card ---------- */

function GlobArt(): ReactElement {
  const goo = useGooId('tg-goo');
  const rim = useGooId('tg-rim');
  const rimIn = useGooId('tg-rimin');
  const fill = useGooId('tg-fill');
  const sheen = useGooId('tg-sheen');
  const floor = useGooId('tg-floor');
  const ring = useGooId('tg-ring');
  const clip = useGooId('tg-clip');
  const eyeClip = useGooId('tg-eyeclip');

  const body = (
    <svg className="tour-fx" width="100%" height="100%" aria-hidden="true" focusable="false">
      <defs>
        <GooFilter id={goo} blur={3.6} contrast={18} shift={-7} />
        <linearGradient id={rim} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" className="tg-stop-hi" />
          <stop offset="0.45" className="tg-stop-mid" />
          <stop offset="1" className="tg-stop-lo" />
        </linearGradient>
        <linearGradient id={rimIn} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0.35" className="tg-stop-hi" stopOpacity="0" />
          <stop offset="1" className="tg-stop-hi" />
        </linearGradient>
        <radialGradient id={fill} cx="0.3" cy="0.18" r="0.95">
          <stop offset="0" className="tg-body-hi" />
          <stop offset="0.6" className="tg-body-lo" />
          <stop offset="1" className="tg-body-lo" />
        </radialGradient>
        <radialGradient id={sheen}>
          <stop offset="0" stopColor="#fff" stopOpacity="0.5" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={floor}>
          <stop offset="0" className="tg-floor" />
          <stop offset="1" className="tg-floor" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={ring} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" className="tg-stop-hi" />
          <stop offset="0.5" className="tg-stop-mid" />
          <stop offset="1" className="tg-stop-hi" />
        </linearGradient>
        <clipPath id={clip}>
          <path data-tg="clip-hole" clipRule="evenodd" d="" />
        </clipPath>
      </defs>

      <g data-tg="ring" opacity="0">
        <rect data-tg="ring-halo" className="tg-ring-halo" rx={RING_RADIUS} stroke={`url(#${ring})`} />
        <rect data-tg="ring-line" className="tg-ring-line" rx={RING_RADIUS} stroke={`url(#${ring})`} />
      </g>

      <ellipse data-tg="glow" ry="14" fill={`url(#${floor})`} className="tg-glow" />
      <ellipse data-tg="shadow" ry="13" className="tg-shadow" />

      <g filter={`url(#${goo})`}>
        <g className="tg-rim-layer" fill={`url(#${rim})`} stroke={`url(#${rim})`} strokeWidth="5.2" strokeLinejoin="round">
          <path data-tg="body-rim" d="" />
          <path data-tg="tr-rim" d="" />
          {DROPLETS.map((_, i) => (
            <circle key={i} data-tg={`drop-rim-${i}`} r="0" />
          ))}
        </g>
        <g className="tg-flat">
          <path data-tg="tr-dark" d="" />
          {DROPLETS.map((_, i) => (
            <circle key={i} data-tg={`drop-dark-${i}`} r="0" />
          ))}
        </g>
        <path data-tg="body-dark" d="" fill={`url(#${fill})`} />
      </g>

      <g clipPath={`url(#${clip})`}>
        <path data-tg="body-in" d="" fill="none" stroke={`url(#${rimIn})`} strokeWidth="7" opacity="0.55" />
        {[0, 1].map((i) => (
          <g key={i}>
            <ellipse data-tg={`hl-soft${i}`} rx="46" ry="15" fill={`url(#${sheen})`} opacity="0" />
            <g data-tg={`hl-spec${i}`} opacity="0">
              <ellipse className="tg-spec" cx="-6" cy="-2" rx="19" ry="2.4" />
              <circle className="tg-spec" cx="18" cy="-1" r="1.8" />
            </g>
          </g>
        ))}
      </g>
    </svg>
  );
  const eyes = (
    // A second layer above the card: the card's opaque ink would hide eyes drawn in the first.
    <svg className="tour-fx tour-fx--eyes" width="100%" height="100%" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id={eyeClip}>
          <ellipse rx="10.5" ry="13.5" />
        </clipPath>
      </defs>
      {[0, 1].map((i) => (
        <g key={i} data-tg={`eye${i}`}>
          <g data-tg={`eye-body${i}`}>
            <ellipse className="tg-eye-white" rx="10.5" ry="13.5" />
            <ellipse className="tg-eye-shade" cx="0" cy="6" rx="10.5" ry="6" />
            <circle data-tg={`pupil${i}`} className="tg-pupil" r="5.4" />
            <circle data-tg={`shine${i}`} className="tg-shine" r="1.7" />
            <g clipPath={`url(#${eyeClip})`}>
              <rect data-tg={`lid${i}`} className="tg-lid" x="-20" y="-24" width="40" height="16" />
            </g>
          </g>
        </g>
      ))}
    </svg>
  );
  return (
    <>
      {body}
      {eyes}
    </>
  );
}

/**
 * Guided tour for the sample household: a liquid-ink glob that flows to the
 * element each step explains. Follows the step routes in `tour.ts`, spotlights
 * the matching `data-tour` anchor and keeps the step state in session storage.
 * It never traps focus or blocks the page.
 */
export const TourRail = forwardRef<TourRailHandle>(function TourRail(_props, ref) {
  const [state, dispatch] = useReducer(tourReducer, undefined, loadTour);
  const reduce = useReducedMotion() ?? false;
  const titleId = useId();
  const marked = useRef<HTMLElement | null>(null);
  const autoStarted = useRef(false);
  const nextButton = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const wasActive = useRef(false);
  const cardRef = useRef<HTMLElement | null>(null);
  const svgHost = useRef<HTMLDivElement | null>(null);
  const kick = useRef<(() => void) | null>(null);
  const closing = useRef(false);
  const lastStep = useRef(false);
  const stepIndex = useRef(0);
  const [leaving, setLeaving] = useState(false);

  useImperativeHandle(ref, () => ({ start: () => dispatch({ type: 'start' }) }), []);

  // The tour starts once when the sample household opens, unless it was
  // closed earlier in this browser session.
  useEffect(() => {
    if (autoStarted.current) return;
    autoStarted.current = true;
    if (!state.dismissed && !state.active) dispatch({ type: 'start' });
  }, [state.active, state.dismissed]);

  useEffect(() => {
    saveTour(state);
  }, [state]);

  // Each step has its own page; the tour drives the route while it is open.
  useEffect(() => {
    if (!state.active) return;
    const step = TOUR_STEPS[state.index];
    if (step) navigate(step.route);
  }, [state.active, state.index]);

  // Mark the anchor for the current step. The target can render after the
  // route change (the wallet is still loading), so watch the page until the
  // tour moves on or closes. The class comes off on step change and close.
  useEffect(() => {
    const previous = marked.current;
    marked.current = null;
    previous?.classList.remove(TARGET_CLASS);
    kick.current?.();

    if (!state.active) return undefined;
    const step = TOUR_STEPS[state.index];
    if (!step) return undefined;

    let cancelled = false;
    const mark = () => {
      if (cancelled) return;
      const current = marked.current;
      if (current?.isConnected) return;
      const element = findTarget(step.target);
      if (!element) return;
      if (current) current.classList.remove(TARGET_CLASS);
      element.classList.add(TARGET_CLASS);
      marked.current = element;
      // A list taller than the screen is read from its top: centring it would
      // scroll past the header and the first rows.
      const tall = element.getBoundingClientRect().height > window.innerHeight * 0.8;
      element.scrollIntoView({ block: tall ? 'start' : 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
      kick.current?.();
    };
    mark();
    const observer = new MutationObserver(mark);
    observer.observe(document.body, { childList: true, subtree: true });

    return () => {
      cancelled = true;
      observer.disconnect();
      marked.current?.classList.remove(TARGET_CLASS);
      marked.current = null;
    };
  }, [state.active, state.index]);

  // Move focus into the glob on open and on every step change, then give it
  // back to whatever had it before the tour opened. There is no focus trap.
  useEffect(() => {
    if (state.active) {
      if (!wasActive.current) {
        const active = document.activeElement;
        returnFocus.current = active instanceof HTMLElement ? active : null;
        wasActive.current = true;
      }
      nextButton.current?.focus({ preventScroll: true });
      return;
    }
    if (!wasActive.current) return;
    wasActive.current = false;
    const target = returnFocus.current;
    returnFocus.current = null;
    if (target?.isConnected) {
      target.focus({ preventScroll: true });
      return;
    }
    // The launcher was a menu item that closed with the menu: fall back to the
    // account button, or the drawer toggle when the account button is inert.
    const account = document.querySelector<HTMLElement>('.shell-account');
    if (account && account.offsetParent !== null && !account.closest('[inert]')) {
      account.focus({ preventScroll: true });
      return;
    }
    document.querySelector<HTMLElement>('[aria-controls="app-sidebar"]')?.focus({ preventScroll: true });
  }, [state.active, state.index]);

  useEffect(() => {
    if (!state.active) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || hasOpenModal()) return;
      event.preventDefault();
      dispatch({ type: 'dismiss' });
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [state.active]);

  // On close the glob shrinks away before it unmounts (never under reduced motion).
  const [prevActive, setPrevActive] = useState(state.active);
  if (prevActive !== state.active) {
    setPrevActive(state.active);
    setLeaving(!state.active && !reduce);
  }
  closing.current = !state.active;
  lastStep.current = state.index === TOUR_STEPS.length - 1;
  stepIndex.current = state.index;
  const shown = state.active || leaving;

  useEffect(() => {
    if (!shown) return undefined;
    const card = cardRef.current;
    const svg = svgHost.current;
    if (!card || !svg) return undefined;
    return runGlob({
      svg,
      card,
      target: marked,
      closing,
      last: lastStep,
      step: stepIndex,
      kick,
      reduce,
      onGone: () => setLeaving(false),
    });
  }, [shown, reduce]);

  if (!shown) return null;
  const step = TOUR_STEPS[state.index];
  if (!step) return null;
  const position = state.index + 1;
  const total = TOUR_STEPS.length;
  const last = state.index === total - 1;
  const gone = !state.active;

  const goTo = (index: number) => {
    const delta = index - state.index;
    for (let n = 0; n < Math.abs(delta); n += 1) dispatch({ type: delta > 0 ? 'next' : 'back' });
  };

  return (
    <>
      <div ref={svgHost} className="tour-fx-host">
        <GlobArt />
      </div>
      <aside
        ref={cardRef}
        className="tour-glob"
        role="dialog"
        aria-modal="false"
        aria-labelledby={titleId}
        aria-hidden={gone ? true : undefined}
        inert={gone ? true : undefined}
      >
        <button
          type="button"
          className="tour-close"
          aria-label="Close tour"
          onClick={() => dispatch({ type: 'dismiss' })}
        >
          <Icon name="x" size={16} />
        </button>
        <p className="tour-sr" aria-live="polite">
          Guided tour, step {position} of {total}: {step.title}
        </p>
        <div className="tour-head">
          <span className="tour-eyes" aria-hidden="true" />
          <div className="tour-head__col">
            <p className="tour-counter eyebrow-mono fig" aria-hidden="true">
              <span className="tour-counter__now">{String(position).padStart(2, '0')}</span>
              <span className="tour-counter__sep"> / </span>
              <span>{String(total).padStart(2, '0')}</span>
            </p>
            <ol className="tour-pips" aria-label="Tour steps">
              {TOUR_STEPS.map((s, i) => (
                <li key={s.id}>
                  <button
                    type="button"
                    className="tour-pip"
                    data-state={i < state.index ? 'done' : i === state.index ? 'now' : 'todo'}
                    aria-label={`Step ${i + 1} of ${total}: ${s.title}`}
                    aria-current={i === state.index ? 'step' : undefined}
                    onClick={() => goTo(i)}
                  />
                </li>
              ))}
            </ol>
          </div>
        </div>
        <div className="tour-copy" key={state.index}>
          <h2 id={titleId} className="tour-title t-h2">{step.title}</h2>
          <p className="tour-body">{step.body}</p>
        </div>
        <div className="tour-actions">
          <span className="tour-esc">
            <kbd>Esc</kbd>
            <span> to close</span>
          </span>
          <button
            type="button"
            className="tour-btn tour-btn--ghost"
            onClick={() => dispatch({ type: 'back' })}
            disabled={state.index === 0}
          >
            Back
          </button>
          <button
            ref={nextButton}
            type="button"
            className="tour-btn tour-btn--gold"
            onClick={() => dispatch({ type: 'next' })}
          >
            {last ? 'Finish' : 'Next'}
          </button>
        </div>
      </aside>
    </>
  );
});
