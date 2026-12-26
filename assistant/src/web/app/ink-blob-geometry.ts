/**
 * InkBlob geometry: pure maths, no React and no DOM.
 *
 * The mascot is drawn from numbers. A `Pose` describes one mood (body squash,
 * wobble, tendrils, eyelids, look). `computeFrame` turns a pose plus a clock
 * into SVG path strings and eye attributes, and InkBlob.tsx writes them to the
 * DOM from one rAF loop. Keeping this file pure is what makes the still
 * (reduced-motion) render, the first paint and the test the same code.
 *
 * Space: viewBox "30 40 180 160". The body is centred on (120, 120).
 */

export type InkMood = 'idle' | 'thinking' | 'pointing' | 'happy' | 'scanning' | 'alert';

export const INK_MOODS: readonly InkMood[] = ['idle', 'thinking', 'pointing', 'happy', 'scanning', 'alert'];

export interface Pt {
  x: number;
  y: number;
}

export const INK_VIEWBOX = { x: 30, y: 40, w: 180, h: 160 } as const;

export const BODY = { cx: 120, cy: 120, rx: 56, ry: 50 } as const;

const EYE = { rx: 15, ry: 20, dx: 21, dy: -9, pr: 8.4 } as const;

const TAU = Math.PI * 2;

/** One decimal, never "-0": keeps the path strings short and stable. */
export function fmt(n: number): string {
  const r = Math.round(n * 10) / 10;
  return String(Object.is(r, -0) ? 0 : r);
}

export const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

export const clamp01 = (n: number): number => clamp(n, 0, 1);

export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

/** Small deterministic PRNG (mulberry32): blink timing is reproducible. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A closed, smooth path through the points (Catmull-Rom as cubic Béziers). */
export function closedSmoothPath(pts: readonly Pt[]): string {
  const n = pts.length;
  if (n < 3) return '';
  const at = (i: number): Pt => pts[((i % n) + n) % n] as Pt;
  let d = `M${fmt(at(0).x)} ${fmt(at(0).y)}`;
  for (let i = 0; i < n; i += 1) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += `C${fmt(c1x)} ${fmt(c1y)} ${fmt(c2x)} ${fmt(c2y)} ${fmt(p2.x)} ${fmt(p2.y)}`;
  }
  return `${d}Z`;
}

export interface BlobOptions {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  /** Seconds. */
  t: number;
  /** Wobble depth as a share of the radius (0.05 is 5%). */
  amp: number;
  speed: number;
  /** Extra radius at the top, as a share. Gives alert its crest. */
  crest?: number;
  points?: number;
  seed?: number;
}

/** Points of the morphing body outline. */
export function blobPoints(o: BlobOptions): Pt[] {
  const n = o.points ?? 10;
  const seed = o.seed ?? 0;
  const out: Pt[] = [];
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * TAU;
    const wobble =
      0.6 * Math.sin(o.t * o.speed + a * 2 + seed) + 0.4 * Math.sin(o.t * o.speed * 1.7 - a * 3 + seed * 1.3);
    let m = 1 + o.amp * wobble;
    if (o.crest) {
      // Distance in angle to straight up (-90 degrees), wrapped.
      let d = a - (3 * Math.PI) / 2;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      m += o.crest * Math.exp(-(d * d) / 0.16);
    }
    out.push({ x: o.cx + Math.cos(a) * o.rx * m, y: o.cy + Math.sin(a) * o.ry * m });
  }
  return out;
}

export interface Tendril {
  /** Degrees; 0 is right, -90 is up. */
  angle: number;
  len: number;
  /** Half width at the root. */
  width: number;
  curl: number;
  wave: number;
  /** 0..1, a round bulb at the tip. */
  bulb: number;
}

/** A tapered tendril as a closed path, or '' when it has no length yet. */
export function tendrilPath(tr: Tendril, root: Pt, t: number, speed: number, phase: number): string {
  if (tr.len < 1.2) return '';
  const steps = 8;
  const a0 = (tr.angle * Math.PI) / 180;
  const step = tr.len / steps;
  const centre: Pt[] = [{ x: root.x, y: root.y }];
  const dirs: number[] = [];
  let x = root.x;
  let y = root.y;
  for (let i = 0; i < steps; i += 1) {
    const s = i / steps;
    const th = a0 + tr.curl * s * s * 1.6 + tr.wave * Math.sin(t * speed * 2.4 - s * 4 + phase) * s;
    dirs.push(th);
    x += Math.cos(th) * step;
    y += Math.sin(th) * step;
    centre.push({ x, y });
  }
  dirs.push(dirs[dirs.length - 1] as number);
  const left: Pt[] = [];
  const right: Pt[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const s = i / steps;
    const c = centre[i] as Pt;
    const th = dirs[i] as number;
    const bulb = tr.bulb * Math.exp(-(((s - 0.9) / 0.12) ** 2)) * tr.width * 0.95;
    const w = Math.max(0.9, tr.width * (1 - s) ** 0.8 + bulb);
    left.push({ x: c.x + Math.cos(th - Math.PI / 2) * w, y: c.y + Math.sin(th - Math.PI / 2) * w });
    right.push({ x: c.x + Math.cos(th + Math.PI / 2) * w, y: c.y + Math.sin(th + Math.PI / 2) * w });
  }
  const tip = centre[steps] as Pt;
  const tipTh = dirs[steps] as number;
  const cap = Math.max(1.4, tr.width * 0.2 + tr.bulb * tr.width * 0.6);
  const capPt = { x: tip.x + Math.cos(tipTh) * cap, y: tip.y + Math.sin(tipTh) * cap };
  return closedSmoothPath([...left, capPt, ...right.reverse()]);
}

/** A point on the body ellipse at `angle` (radians), pulled inside by `inset`. */
export function bodyEdge(sx: number, sy: number, angle: number, inset = 0.86): Pt {
  return {
    x: BODY.cx + Math.cos(angle) * BODY.rx * sx * inset,
    y: BODY.cy + Math.sin(angle) * BODY.ry * sy * inset,
  };
}

export interface Pose {
  sx: number;
  sy: number;
  lift: number;
  tilt: number;
  amp: number;
  speed: number;
  crest: number;
  hop: number;
  eyeScale: number;
  eyeSpread: number;
  eyeY: number;
  /** Upper lid, 0 open to 1 shut. */
  lidTop: number;
  /** Lower lid rising, 0 none to 1 high: the happy arch. */
  lidBot: number;
  /** Degrees; positive angles the lids down toward the nose. */
  slant: number;
  pupil: number;
  /** Resting look, -1..1. */
  lookX: number;
  lookY: number;
  /** 1 sweeps the look left and right on its own. */
  sweep: number;
  /** 0..1, how much of the warn colour sits in the rim. */
  hot: number;
  tendrils: Tendril[];
}

const T = (angle: number, len: number, width: number, curl = 0, wave = 0.3, bulb = 0): Tendril => ({
  angle,
  len,
  width,
  curl,
  wave,
  bulb,
});

const NONE = (angle: number): Tendril => T(angle, 0, 4);

const EYES_OPEN = {
  eyeScale: 1,
  eyeSpread: 1,
  eyeY: 0,
  lidTop: 0,
  lidBot: 0,
  slant: 0,
  pupil: 1,
  lookX: 0,
  lookY: 0,
  sweep: 0,
} as const;

/** One pose per mood. Silhouettes differ on purpose, not only the eyes. */
export const POSES: Record<InkMood, Pose> = {
  idle: {
    sx: 1, sy: 1, lift: 0, tilt: 0, amp: 0.05, speed: 0.6, crest: 0, hop: 0, hot: 0,
    ...EYES_OPEN,
    tendrils: [T(-20, 22, 6, 0.35, 0.35), T(200, 19, 5.5, -0.3, 0.35), NONE(-100), NONE(-60)],
  },
  thinking: {
    sx: 0.96, sy: 1.06, lift: -1, tilt: -7, amp: 0.045, speed: 0.45, crest: 0.08, hop: 0, hot: 0,
    ...EYES_OPEN,
    eyeScale: 0.96, eyeSpread: 1.02, eyeY: -2, lidTop: 0.22, lidBot: 0.05, slant: 6, pupil: 0.9,
    lookX: -0.55, lookY: -0.75,
    tendrils: [T(-10, 14, 5, 0.2, 0.2), T(195, 12, 4.5, -0.2, 0.2), T(-84, 50, 5.4, 1.0, 0.25, 0.85), NONE(-60)],
  },
  pointing: {
    sx: 0.94, sy: 1.05, lift: -1, tilt: 8, amp: 0.04, speed: 0.65, crest: 0, hop: 0, hot: 0,
    ...EYES_OPEN,
    eyeScale: 0.98, eyeSpread: 1.04, lidTop: 0.18, lidBot: 0.25, slant: 5, pupil: 0.92,
    lookX: 0.95, lookY: 0.05,
    tendrils: [T(-24, 16, 6.5, 0.4, 0.3), T(204, 15, 5.5, -0.4, 0.3), NONE(-100), NONE(-60)],
  },
  happy: {
    sx: 1.07, sy: 0.94, lift: 0, tilt: 0, amp: 0.065, speed: 0.9, crest: 0, hop: 5, hot: 0,
    ...EYES_OPEN,
    eyeScale: 1.02, eyeSpread: 1.08, eyeY: 1, lidTop: 0.05, lidBot: 0.78, pupil: 0.9, lookY: -0.1,
    tendrils: [T(-48, 36, 6, -0.5, 1, 0.25), T(228, 34, 6, 0.5, 1, 0.25), NONE(-100), NONE(-60)],
  },
  scanning: {
    sx: 1.1, sy: 0.86, lift: 0, tilt: 0, amp: 0.035, speed: 0.8, crest: 0, hop: 0, hot: 0,
    ...EYES_OPEN,
    eyeSpread: 1.15, lidTop: 0.4, lidBot: 0.4, slant: -3, pupil: 0.85, sweep: 1,
    tendrils: [T(-4, 28, 5, 0.1, 0.5), T(184, 28, 5, -0.1, 0.5), T(-90, 10, 3.5, 0, 0.6), NONE(-60)],
  },
  alert: {
    sx: 0.9, sy: 1.12, lift: -3, tilt: 0, amp: 0.085, speed: 2.6, crest: 0.22, hop: 1.5, hot: 1,
    ...EYES_OPEN,
    eyeScale: 1.14, eyeSpread: 0.96, eyeY: -3, slant: -9, pupil: 0.55,
    tendrils: [T(-40, 32, 4.6, 0, 0.9), T(220, 32, 4.6, 0, 0.9), T(-82, 38, 4, 0.15, 0.8), T(-98, 32, 3.8, -0.15, 0.8)],
  },
};

const NUMERIC_KEYS = Object.keys(POSES.idle).filter((k) => k !== 'tendrils') as (keyof Omit<Pose, 'tendrils'>)[];

/** Blend two poses. `k` 0 is `a`, 1 is `b`. */
export function lerpPose(a: Pose, b: Pose, k: number): Pose {
  const out = { ...a } as Pose;
  for (const key of NUMERIC_KEYS) out[key] = lerp(a[key], b[key], k);
  out.tendrils = a.tendrils.map((ta, i) => {
    const tb = b.tendrils[i] as Tendril;
    return {
      angle: lerp(ta.angle, tb.angle, k),
      len: lerp(ta.len, tb.len, k),
      width: lerp(ta.width, tb.width, k),
      curl: lerp(ta.curl, tb.curl, k),
      wave: lerp(ta.wave, tb.wave, k),
      bulb: lerp(ta.bulb, tb.bulb, k),
    };
  });
  return out;
}

export function clonePose(p: Pose): Pose {
  return lerpPose(p, p, 0);
}

/** 0 open to 1 shut across one blink of `duration` ms. */
export function blinkAmount(elapsedMs: number, duration = 170): number {
  if (elapsedMs <= 0 || elapsedMs >= duration) return 0;
  const p = elapsedMs / duration;
  const ease = (x: number) => x * x * (3 - 2 * x);
  return p < 0.4 ? ease(p / 0.4) : ease(1 - (p - 0.4) / 0.6);
}

/** Seconds until the next blink: usually 2 to 5, sometimes a quick double. */
export function nextBlinkDelay(rand: () => number): number {
  return rand() < 0.18 ? 0.28 : 2.2 + rand() * 3.2;
}

/** Pointer offset from the blob centre as a look vector with soft limits. */
export function gazeFromPointer(dx: number, dy: number, reach = 220): { x: number; y: number } {
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) return { x: 0, y: 0 };
  const m = Math.tanh(d / reach);
  return { x: (dx / d) * m, y: (dy / d) * m };
}

/** FeColorMatrix values for a goo (alpha threshold) filter. */
export function gooMatrix(contrast = 18, shift = -7): string {
  return `1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 ${contrast} ${shift}`;
}

/** React's useId has characters an SVG url(#...) reference should not carry. */
export function svgId(prefix: string, raw: string): string {
  return `${prefix}-${raw.replace(/[^a-zA-Z0-9_-]/g, '')}`;
}

export interface EyeFrame {
  x: number;
  y: number;
  rx: number;
  ry: number;
  /** Pupil centre, relative to the eye. */
  px: number;
  py: number;
  pr: number;
  /** Upper lid mask rect, relative to the eye. */
  lidY: number;
  lidH: number;
  lidRot: number;
  /** Lower lid mask ellipse. */
  lowCy: number;
  lowRx: number;
  lowRy: number;
}

export interface Frame {
  body: string;
  tendrils: string[];
  transform: string;
  eyes: [EyeFrame, EyeFrame];
  /** Highlight parallax, user units. */
  hlX: number;
  hlY: number;
  shadowRx: number;
  shadowOpacity: number;
  hot: number;
}

export interface FrameInput {
  /** Seconds. */
  t: number;
  /** 0 open to 1 shut. */
  blink: number;
  lookX: number;
  lookY: number;
}

export function computeFrame(pose: Pose, input: FrameInput): Frame {
  const { t } = input;
  const hop = pose.hop > 0 ? -(0.5 + 0.5 * Math.sin(t * 4.2)) * pose.hop : 0;
  const lift = pose.lift + hop;
  const tilt = pose.tilt + input.lookX * 3;

  const body = closedSmoothPath(
    blobPoints({
      cx: BODY.cx,
      cy: BODY.cy,
      rx: BODY.rx * pose.sx,
      ry: BODY.ry * pose.sy,
      t,
      amp: pose.amp,
      speed: pose.speed,
      crest: pose.crest,
    }),
  );

  const tendrils = pose.tendrils.map((tr, i) => {
    const root = bodyEdge(pose.sx, pose.sy, (tr.angle * Math.PI) / 180);
    return tendrilPath(tr, root, t, pose.speed, i * 1.9 + 0.6);
  });

  const lid = clamp01(pose.lidTop + (1 - pose.lidTop) * input.blink);
  const rx = EYE.rx * pose.eyeScale;
  const ry = EYE.ry * pose.eyeScale;
  const pr = EYE.pr * pose.pupil * pose.eyeScale;
  const px = input.lookX * rx * 0.42;
  const py = input.lookY * ry * 0.4;
  const lowTop = ry * (1.15 - 1.1 * pose.lidBot);
  const lowRy = ry * 1.3;
  const eye = (side: -1 | 1): EyeFrame => ({
    x: BODY.cx + side * EYE.dx * pose.eyeSpread * pose.sx + input.lookX * 1.6,
    y: BODY.cy + EYE.dy + pose.eyeY + input.lookY * 1.2,
    rx,
    ry,
    px,
    py,
    pr,
    lidY: -ry - 6,
    lidH: 6 + 2 * ry * lid,
    // Positive slant drops the lid on the nose side (the angry brow).
    lidRot: -side * pose.slant,
    lowCy: lowTop + lowRy,
    lowRx: rx * 2.2,
    lowRy,
  });

  const lifted = Math.max(0, -lift);
  return {
    body,
    tendrils,
    transform: `translate(0 ${fmt(lift)}) rotate(${fmt(tilt)} ${BODY.cx} ${BODY.cy + 36})`,
    eyes: [eye(-1), eye(1)],
    hlX: input.lookX * 2.2,
    hlY: input.lookY * 1.6,
    shadowRx: 38 * pose.sx * (1 - Math.min(0.3, lifted / 40)),
    shadowOpacity: 0.55 - Math.min(0.25, lifted / 30),
    hot: pose.hot,
  };
}
