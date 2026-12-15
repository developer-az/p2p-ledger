/**
 * Liquid tour geometry: pure maths for the guided-tour glob. No React, no DOM.
 *
 * `placeGlob` decides where the card sits next to a target, `springStep` moves
 * a value toward a goal with overshoot, and `globBodyPath` / `tendrilPath`
 * turn a clock and a velocity into SVG path data. TourRail.tsx writes the
 * results to the DOM from one rAF loop, and calls the same functions once for
 * the still (reduced-motion) frame.
 */
import { closedSmoothPath, clamp, fmt, type Pt } from './ink-blob-geometry.js';

export type { Pt } from './ink-blob-geometry.js';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/**
 * Shell chrome the tour keeps clear of. There is no desktop sidebar any more
 * (the rotating wheel sits in the command bar), so the desktop inset is just
 * the 72px bar plus a 12px gap and the screen edges. Below 768px the bar is
 * 64px tall and the gutters are 14px.
 */
export const COMMAND_BAR_HEIGHT = 72;
export const COMMAND_BAR_HEIGHT_NARROW = 64;
export const TOUR_INSETS_DESKTOP: Insets = { top: 84, right: 24, bottom: 24, left: 24 };
export const TOUR_INSETS_NARROW: Insets = { top: 78, right: 14, bottom: 14, left: 14 };

/** Viewport insets for the tour glob at a given viewport width. */
export function tourInsets(viewportWidth: number): Insets {
  return viewportWidth < 768 ? TOUR_INSETS_NARROW : TOUR_INSETS_DESKTOP;
}

export type GlobSide = 'right' | 'left' | 'below' | 'above' | 'dock';

export interface PlaceInput {
  /** Viewport rectangle of the highlighted element, or null when it is missing. */
  target: Box | null;
  card: { w: number; h: number };
  viewport: { w: number; h: number };
  /** Space the glob keeps clear of the screen edges and the top bar. */
  insets: Insets;
  /** Distance between the card and the spotlight ring. */
  gap: number;
  /** The spotlight ring sits this far outside the target. */
  ringPad: number;
}

export interface Placement {
  /** Top-left of the card, in viewport pixels. */
  x: number;
  y: number;
  side: GlobSide;
  /** Where the tendril ends (on the spotlight ring), or null for no tendril. */
  tip: Pt | null;
  /** The target grown by the ring padding, or null. */
  ring: Box | null;
}

export const rectOverlap = (a: Box, b: Box): number => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
};

export const growBox = (b: Box, pad: number): Box => ({ x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2 });

export const boxCentre = (b: Box): Pt => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

/** The point of the box nearest to `p`; a point inside is pushed out to the nearest edge. */
export function nearestPointOnBox(b: Box, p: Pt): Pt {
  const cx = clamp(p.x, b.x, b.x + b.w);
  const cy = clamp(p.y, b.y, b.y + b.h);
  const inside = p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h;
  if (!inside) return { x: cx, y: cy };
  const dl = p.x - b.x;
  const dr = b.x + b.w - p.x;
  const dt = p.y - b.y;
  const db = b.y + b.h - p.y;
  const m = Math.min(dl, dr, dt, db);
  if (m === dl) return { x: b.x, y: p.y };
  if (m === dr) return { x: b.x + b.w, y: p.y };
  if (m === dt) return { x: p.x, y: b.y };
  return { x: p.x, y: b.y + b.h };
}

/** The card's clamp range inside the viewport insets. Never inverted. */
function usableRange(vp: number, lo: number, hi: number, size: number): [number, number] {
  const min = lo;
  const max = Math.max(min, vp - hi - size);
  return [min, max];
}

/**
 * Pick the card position. The card tries the four sides of the target and
 * takes the one that covers the least of it, then the one that stays closest to
 * the target; when the target is too big for any side, it docks in the corner
 * that hides the least. A missing target docks bottom-right (bottom-centre on
 * a narrow screen) with no tendril.
 */
export function placeGlob(input: PlaceInput): Placement {
  const { card, viewport, insets, gap, ringPad } = input;
  const [minX, maxX] = usableRange(viewport.w, insets.left, insets.right, card.w);
  const [minY, maxY] = usableRange(viewport.h, insets.top, insets.bottom, card.h);
  const narrow = card.w >= (viewport.w - insets.left - insets.right) * 0.86;

  const dock = (corner: 'br' | 'bl' | 'tr' | 'tl'): { x: number; y: number } => ({
    x: narrow ? clamp((viewport.w - card.w) / 2, minX, maxX) : corner === 'br' || corner === 'tr' ? maxX : minX,
    y: corner === 'br' || corner === 'bl' ? maxY : minY,
  });

  if (!input.target || input.target.w <= 0 || input.target.h <= 0) {
    const d = dock('br');
    return { ...d, side: 'dock', tip: null, ring: null };
  }

  const ring = growBox(input.target, ringPad);
  const centre = boxCentre(ring);
  const horizontal = [
    { side: 'right' as const, x: ring.x + ring.w + gap, y: centre.y - card.h / 2 },
    { side: 'left' as const, x: ring.x - gap - card.w, y: centre.y - card.h / 2 },
  ];
  const vertical = [
    { side: 'below' as const, x: centre.x - card.w / 2, y: ring.y + ring.h + gap },
    { side: 'above' as const, x: centre.x - card.w / 2, y: ring.y - gap - card.h },
  ];
  const candidates = narrow ? [...vertical, ...horizontal] : [...horizontal, ...vertical];

  let best: { side: GlobSide; x: number; y: number; score: number; overlap: number } | null = null;
  for (const c of candidates) {
    const x = clamp(c.x, minX, maxX);
    const y = clamp(c.y, minY, maxY);
    const overlap = rectOverlap({ x, y, w: card.w, h: card.h }, ring);
    // Moving the card to fit the screen is a small cost; covering the target is a big one.
    const score = overlap * 100 + Math.abs(x - c.x) + Math.abs(y - c.y);
    if (!best || score < best.score) best = { side: c.side, x, y, score, overlap };
  }

  if (!best || best.score >= 1) {
    // Nothing clears the target: dock where the card hides the least of it. On a tie
    // (a target that fills the screen) the bottom corners win, so the header and the
    // first rows at the top stay visible; bottom-right before bottom-left.
    let pick: { x: number; y: number; overlap: number; rank: number } | null = null;
    for (const corner of ['br', 'bl', 'tr', 'tl'] as const) {
      const d = dock(corner);
      const overlap = rectOverlap({ x: d.x, y: d.y, w: card.w, h: card.h }, ring);
      // Top corners cost 40% more: a bottom corner has to cover a lot more before it loses.
      const rank = overlap * (corner[0] === 't' ? 1.4 : 1) + (corner[1] === 'l' ? 1 : 0);
      if (!pick || rank < pick.rank) pick = { ...d, overlap, rank };
    }
    const fallback = dock('br');
    const docked = pick ?? { ...fallback, overlap: rectOverlap({ ...fallback, w: card.w, h: card.h }, ring), rank: 0 };
    // A side that merely covers a bit less than a corner is not worth leaving the
    // corner for: a tall list has no clear side, and its top rows matter most.
    if (!best || docked.overlap <= best.overlap * 1.4 + 1) best = { side: 'dock', x: docked.x, y: docked.y, score: 0, overlap: docked.overlap };
  }

  const centreOfCard: Pt = { x: best.x + card.w / 2, y: best.y + card.h / 2 };
  const tip = nearestPointOnBox(ring, centreOfCard);
  const far = Math.hypot(tip.x - centreOfCard.x, tip.y - centreOfCard.y) > Math.min(card.w, card.h) / 2 + 20;
  return { x: best.x, y: best.y, side: best.side, tip: far ? tip : null, ring };
}

/* ---------- Springs ---------- */

export interface Spring1 {
  v: number;
  x: number;
}

/**
 * One semi-implicit Euler step of a damped spring. Sub-steps keep it stable on
 * a slow frame. `damping` is the damping ratio times 2*sqrt(stiffness).
 */
export function springStep(s: Spring1, goal: number, dt: number, stiffness: number, damping: number): void {
  const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
  const h = dt / steps;
  for (let i = 0; i < steps; i += 1) {
    s.v += ((goal - s.x) * stiffness - s.v * damping) * h;
    s.x += s.v * h;
  }
}

export const settled = (s: Spring1, goal: number, eps = 0.05): boolean => Math.abs(goal - s.x) < eps && Math.abs(s.v) < eps;

/* ---------- Body ---------- */

/**
 * The body is a puddle, not a card. Its outline is polar around the content's
 * centre: radius(theta) = the content's own rounded rectangle (the keep-out the
 * copy sits in) + a margin that is never below MIN_MARGIN. The margin is the
 * liquid part: 4 lobes of uneven height and width whose angles drift and whose
 * heights breathe, three slow harmonics, a trailing flange when it moves and a
 * flange toward the tendril. So the copy is always inside the ink, and the ink
 * is free to flow around it asymmetrically.
 */

export interface Lobe {
  /** Centre angle in radians (0 = right, pi/2 = down). */
  a: number;
  /** Angular width (a gaussian's sigma). */
  w: number;
  /** Height in px, beyond the minimum margin. */
  h: number;
}

/** One keyed silhouette per tour step; the loop morphs between them. */
export const LOBE_KEYS: readonly (readonly Lobe[])[] = [
  [{ a: -2.45, w: 0.55, h: 46 }, { a: 0.3, w: 0.42, h: 30 }, { a: 1.9, w: 0.7, h: 40 }, { a: -0.9, w: 0.34, h: 12 }],
  [{ a: -1.1, w: 0.6, h: 42 }, { a: 1.2, w: 0.5, h: 48 }, { a: 2.85, w: 0.4, h: 28 }, { a: -2.5, w: 0.3, h: 14 }],
  [{ a: 2.6, w: 0.5, h: 44 }, { a: -0.4, w: 0.66, h: 40 }, { a: 1.0, w: 0.36, h: 22 }, { a: -2.0, w: 0.4, h: 18 }],
  [{ a: -1.9, w: 0.46, h: 38 }, { a: 0.7, w: 0.6, h: 46 }, { a: 2.3, w: 0.38, h: 26 }, { a: -0.1, w: 0.3, h: 12 }],
  [{ a: 0.2, w: 0.56, h: 44 }, { a: 2.1, w: 0.44, h: 36 }, { a: -1.5, w: 0.7, h: 42 }, { a: 3.0, w: 0.3, h: 16 }],
];

/** How each lobe drifts and breathes: angle sway, sway speed, height sway, speed, phases. */
const LOBE_MOTION = [
  { sway: 0.3, sw: 0.31, br: 0.2, bs: 0.52, p: 0.4, q: 1.9 },
  { sway: 0.26, sw: 0.43, br: 0.24, bs: 0.38, p: 2.2, q: 0.3 },
  { sway: 0.34, sw: 0.27, br: 0.18, bs: 0.67, p: 4.1, q: 3.6 },
  { sway: 0.4, sw: 0.5, br: 0.3, bs: 0.8, p: 1.1, q: 5.2 },
] as const;

export const MIN_MARGIN = 10;
/** The keep-out the copy sits in: the card box pulled in this far, with this corner radius.
 *  The card's own opaque ink fill is that box plus KEEP_INSET at radius KEEP_RADIUS + KEEP_INSET. */
export const KEEP_INSET = 4;
export const KEEP_RADIUS = 28;
export const BODY_POINTS = 60;

const TAU = Math.PI * 2;

export const wrapAngle = (a: number): number => {
  const m = ((a + Math.PI) % TAU + TAU) % TAU;
  return m - Math.PI;
};

/** A lobe's angle and height at time t. */
export function lobeAt(l: Lobe, i: number, t: number): { a: number; h: number } {
  const m = LOBE_MOTION[i % LOBE_MOTION.length] as (typeof LOBE_MOTION)[number];
  return { a: l.a + m.sway * Math.sin(t * m.sw + m.q), h: l.h * (1 - m.br + m.br * 2 * (0.5 + 0.5 * Math.sin(t * m.bs + m.p))) };
}

/** Signed distance to a rounded rectangle centred on the origin (negative inside). */
export function roundedRectSdf(px: number, py: number, hw: number, hh: number, r: number): number {
  const qx = Math.abs(px) - (hw - r);
  const qy = Math.abs(py) - (hh - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

/** Distance from the centre to the rounded rectangle's edge along `angle`. */
export function roundedRectRadius(hw: number, hh: number, r: number, angle: number): number {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  let lo = 0;
  let hi = Math.hypot(hw, hh) + 2;
  for (let i = 0; i < 14; i += 1) {
    const mid = (lo + hi) / 2;
    if (roundedRectSdf(c * mid, s * mid, hw, hh, r) < 0) lo = mid;
    else hi = mid;
  }
  return lo;
}

export interface BodyOptions {
  /** Centre of the card in viewport pixels. */
  cx: number;
  cy: number;
  /** Half extents of the card. */
  hw: number;
  hh: number;
  /** Seconds; a fixed value gives a still frame. */
  t: number;
  /** Velocity in px/s: the body elongates along it and trails a flange. */
  vx: number;
  vy: number;
  /** Direction (radians) of the tendril, and how strongly the flange toward it shows (0..1). */
  bulgeAngle: number;
  bulge: number;
  /** 0..1 appear/disappear scale. */
  scale: number;
  /** The four lobes (keyed per step, possibly mid-morph). */
  lobes: readonly Lobe[];
  /** The body is held inside this box, so it never spills off the screen. */
  bounds?: Box;
}

/** Points of the body outline, `BODY_POINTS` of them. Exposed for tests. */
export function globBodyPoints(o: BodyOptions): Pt[] {
  const speed = Math.hypot(o.vx, o.vy);
  const stretch = clamp(speed / 2200, 0, 0.24);
  const dirX = speed > 1 ? o.vx / speed : 1;
  const dirY = speed > 1 ? o.vy / speed : 0;
  const trail = Math.atan2(-o.vy, -o.vx);
  const trailAmp = clamp(speed / 16, 0, 64);
  const hw = o.hw - KEEP_INSET;
  const hh = o.hh - KEEP_INSET;
  const lobes = o.lobes.map((l, i) => ({ ...lobeAt(l, i, o.t), w: l.w }));
  const pts: Pt[] = [];
  for (let i = 0; i < BODY_POINTS; i += 1) {
    const a = (i / BODY_POINTS) * TAU;
    let margin = MIN_MARGIN;
    for (const l of lobes) {
      const d = wrapAngle(a - l.a);
      margin += l.h * Math.exp(-(d * d) / (2 * l.w * l.w));
    }
    // Three slow harmonics keep the edge alive between the lobes.
    margin += 3.6 * Math.sin(2 * a + o.t * 0.55 + 0.4) + 2.6 * Math.sin(3 * a - o.t * 0.83 + 2.1) + 1.7 * Math.sin(5 * a + o.t * 1.27 + 4.2);
    if (trailAmp > 0.5) {
      const d = wrapAngle(a - trail);
      margin += trailAmp * Math.exp(-(d * d) / (2 * 0.5 * 0.5));
    }
    if (o.bulge > 0.01) {
      const d = wrapAngle(a - o.bulgeAngle);
      margin += o.bulge * 20 * Math.exp(-(d * d) / (2 * 0.42 * 0.42));
    }
    const edge = roundedRectRadius(hw, hh, KEEP_RADIUS, a);
    const m = Math.max(margin, MIN_MARGIN * 0.7);
    // The copy box does not stretch, so only the ink around it does: the margin is
    // elongated along the direction of travel and thinned a little across it.
    const mx = Math.cos(a) * m;
    const my = Math.sin(a) * m;
    const along = mx * dirX + my * dirY;
    const across = -mx * dirY + my * dirX;
    const sa = along * (1 + stretch * 4.5);
    const sc = across * (1 - stretch * 0.5);
    const ex = Math.cos(a) * edge;
    const ey = Math.sin(a) * edge;
    let dx = sa * dirX - sc * dirY;
    let dy = sa * dirY + sc * dirX;
    if (o.bounds) {
      // Near the edge of the screen the ink thins instead of being cut flat:
      // scale the margin so the outline lands on the bounds.
      const b = o.bounds;
      let f = 1;
      if (dx > 1e-6) f = Math.min(f, (b.x + b.w - (o.cx + ex * o.scale)) / (dx * o.scale));
      else if (dx < -1e-6) f = Math.min(f, (b.x - (o.cx + ex * o.scale)) / (dx * o.scale));
      if (dy > 1e-6) f = Math.min(f, (b.y + b.h - (o.cy + ey * o.scale)) / (dy * o.scale));
      else if (dy < -1e-6) f = Math.min(f, (b.y - (o.cy + ey * o.scale)) / (dy * o.scale));
      f = clamp(f, 0.3, 1);
      dx *= f;
      dy *= f;
    }
    const px = ex + dx;
    const py = ey + dy;
    let x = o.cx + px * o.scale;
    let y = o.cy + py * o.scale;
    if (o.bounds) {
      x = clamp(x, o.bounds.x, o.bounds.x + o.bounds.w);
      y = clamp(y, o.bounds.y, o.bounds.y + o.bounds.h);
    }
    pts.push({ x, y });
  }
  return pts;
}

export const globBodyPath = (o: BodyOptions): string => closedSmoothPath(globBodyPoints(o));

/** The distance from (cx, cy) to the outline along `angle`, from the nearest outline point. */
export function bodyRadiusAt(pts: readonly Pt[], cx: number, cy: number, angle: number): number {
  let best = Infinity;
  let r = 0;
  for (const p of pts) {
    const d = Math.abs(wrapAngle(Math.atan2(p.y - cy, p.x - cx) - angle));
    if (d < best) {
      best = d;
      r = Math.hypot(p.x - cx, p.y - cy);
    }
  }
  return r;
}

/** A rectangle as path data, for the even-odd hole in the gloss clip. */
export const rectPath = (x: number, y: number, w: number, h: number): string =>
  `M${fmt(x)} ${fmt(y)}h${fmt(w)}v${fmt(h)}h${fmt(-w)}Z`;

/** A target this large on screen has no clear side: the glob goes compact and docks low. */
export function isCrowdedTarget(target: Box | null, viewport: { w: number; h: number }): boolean {
  if (!target) return false;
  return (target.w * target.h) / Math.max(1, viewport.w * viewport.h) > 0.38;
}

/* ---------- Tendril ---------- */

export interface TendrilOptions {
  root: Pt;
  tip: Pt;
  t: number;
  /** 0..1 how far it has grown toward the tip. */
  reach: number;
  baseWidth: number;
  tipWidth: number;
}

const TENDRIL_STEPS = 9;

/** A tapering filled arm from `root` to `tip`, with a slow sway. Empty when it has not grown. */
export function tendrilPath(o: TendrilOptions): string {
  if (o.reach < 0.02) return '';
  const dx = o.tip.x - o.root.x;
  const dy = o.tip.y - o.root.y;
  const len = Math.hypot(dx, dy);
  if (len < 4) return '';
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const r = clamp(o.reach, 0, 1);
  const sway1 = Math.sin(o.t * 1.4) * len * 0.1 * r;
  const sway2 = Math.cos(o.t * 1.1 + 1) * len * 0.08 * r;
  const end = { x: o.root.x + dx * r, y: o.root.y + dy * r };
  const p0 = o.root;
  const p1 = { x: o.root.x + (end.x - o.root.x) * 0.35 + nx * sway1, y: o.root.y + (end.y - o.root.y) * 0.35 + ny * sway1 };
  const p2 = { x: o.root.x + (end.x - o.root.x) * 0.72 - nx * sway2, y: o.root.y + (end.y - o.root.y) * 0.72 - ny * sway2 };
  const bez = (u: number): Pt => {
    const k = 1 - u;
    return {
      x: k * k * k * p0.x + 3 * k * k * u * p1.x + 3 * k * u * u * p2.x + u * u * u * end.x,
      y: k * k * k * p0.y + 3 * k * k * u * p1.y + 3 * k * u * u * p2.y + u * u * u * end.y,
    };
  };
  const left: Pt[] = [];
  const right: Pt[] = [];
  for (let i = 0; i <= TENDRIL_STEPS; i += 1) {
    const u = i / TENDRIL_STEPS;
    const c = bez(u);
    const a = bez(Math.min(1, u + 0.02));
    const b = bez(Math.max(0, u - 0.02));
    let tx = a.x - b.x;
    let ty = a.y - b.y;
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl;
    ty /= tl;
    // Thick at the root, a slim fingertip at the end, with a small bulge in between.
    const half = (o.baseWidth + (o.tipWidth - o.baseWidth) * (u * (2 - u))) / 2 * (1 + Math.sin(u * Math.PI) * 0.12);
    left.push({ x: c.x - ty * half, y: c.y + tx * half });
    right.push({ x: c.x + ty * half, y: c.y - tx * half });
  }
  const last = bez(1);
  const cap: Pt = { x: last.x + ux * o.tipWidth * 0.6, y: last.y + uy * o.tipWidth * 0.6 };
  return closedSmoothPath([...left, cap, ...right.reverse()]);
}

/* ---------- Droplets ---------- */

export interface DropletSpec {
  /** Radians around the body where it is attached. */
  angle: number;
  /** Seconds per full orbit step; sign sets the direction. */
  orbit: number;
  /** Rest radius in px. */
  r: number;
  /** Seconds per bud-and-merge cycle. */
  cycle: number;
  phase: number;
}

export const DROPLETS: readonly DropletSpec[] = [
  { angle: -0.5, orbit: 23, r: 11, cycle: 5.2, phase: 0 },
  { angle: 2.1, orbit: -31, r: 8.5, cycle: 6.4, phase: 1.7 },
  { angle: 4.2, orbit: 37, r: 7, cycle: 4.6, phase: 3.1 },
];

/** Where droplet `i` wants to be, and its radius, at time `t`: a bud that swells, detaches and merges back. */
export function dropletAnchor(
  spec: DropletSpec,
  t: number,
  /** `radiusAt(angle)` is the body's outline distance from its centre, so droplets bud off the lobes. */
  body: { cx: number; cy: number; radiusAt: (angle: number) => number },
): { x: number; y: number; r: number } {
  const a = spec.angle + (t / spec.orbit) * Math.PI * 2;
  const cycle = (t / spec.cycle + spec.phase) % 1;
  // 0 merged, 1 fully detached; eased so it lingers off the body for a moment.
  const away = Math.sin(cycle * Math.PI) ** 2;
  const lift = 3 + away * 24;
  const reach = body.radiusAt(a) * 0.96 + lift;
  const x = body.cx + Math.cos(a) * reach;
  const y = body.cy + Math.sin(a) * reach;
  return { x, y, r: spec.r * (0.7 + 0.3 * Math.sin(cycle * Math.PI * 2 + spec.phase)) + away * 1.5 };
}

/** Two-eye gaze: the pupil offset (unit-ish vector) toward a point, from an eye centre. */
export function gazeToward(eye: Pt, at: Pt | null, max = 1): Pt {
  if (!at) return { x: 0, y: 0 };
  const dx = at.x - eye.x;
  const dy = at.y - eye.y;
  const d = Math.hypot(dx, dy);
  if (d < 1) return { x: 0, y: 0 };
  const k = Math.min(max, d / 120) / d;
  return { x: dx * k, y: dy * k };
}

export { fmt };
