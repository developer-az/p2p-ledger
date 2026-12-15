/* The WebGL half of HeroBackdrop: a full-bleed liquid-metal field drawn by one fragment shader.
   This module imports `ogl`, so it is only ever loaded through a dynamic import() from HeroBackdrop.tsx
   and ships as its own chunk. Shaders are plain JS strings (no inline script, no eval): CSP-safe. */

import { Mesh, Program, Renderer, Triangle } from 'ogl';
import { BACKDROP, backdropDpr, pointerUniform, shouldDraw, type BackdropVariant } from './figure-3d.js';

const VERTEX = /* glsl */ `
attribute vec2 uv;
attribute vec2 position;
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

/* A domain-warped value-noise height field, lit as if it were a sheet of liquid chrome: the slope
   gives a normal, one key light gives the diffuse and the gold specular, and the whole thing
   sits in obsidian. Slow on purpose. uQuiet < 1 calms the highlights for the sign-in variant. */
const FRAGMENT = /* glsl */ `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform float uTime;
uniform vec2 uRes;
uniform vec2 uMouse;
uniform float uGloss;
varying vec2 vUv;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * noise(p);
    p = mat2(0.8, -0.6, 0.6, 0.8) * p * 2.03 + vec2(11.7, 3.1);
    a *= 0.5;
  }
  return v;
}
float field(vec2 p, float t) {
  vec2 q = vec2(fbm(p + vec2(0.0, t * 0.05)), fbm(p + vec2(5.2, 1.3) - t * 0.04));
  return fbm(p + 2.6 * q + vec2(1.7, 9.2) + t * 0.03);
}

void main() {
  float aspect = uRes.x / uRes.y;
  vec2 p = (vUv - 0.5) * vec2(aspect, 1.0) * 1.7;
  p += uMouse * 0.05;
  float t = uTime;
  float h = field(p, t);
  float e = 0.014;
  float hx = field(p + vec2(e, 0.0), t) - h;
  float hy = field(p + vec2(0.0, e), t) - h;
  vec3 n = normalize(vec3(-hx * 16.0, -hy * 16.0, 1.0));
  vec3 l = normalize(vec3(-0.5 + uMouse.x * 0.28, 0.55 + uMouse.y * 0.2, 0.62));
  float diff = clamp(dot(n, l), 0.0, 1.0);
  vec3 hv = normalize(l + vec3(0.0, 0.0, 1.0));
  float spec = pow(clamp(dot(n, hv), 0.0, 1.0), 52.0);
  float sheen = pow(clamp(dot(n, hv), 0.0, 1.0), 9.0);

  vec3 obsidian = vec3(0.028, 0.030, 0.037);
  vec3 bronze = vec3(0.19, 0.205, 0.235);
  vec3 gold = vec3(0.80, 0.83, 0.88);

  float body = smoothstep(0.30, 0.78, h);
  vec3 col = mix(obsidian, bronze, body * 0.8) * (0.5 + diff * 0.85);
  col += bronze * sheen * 0.42 * uGloss;
  col += gold * spec * 0.8 * uGloss;
  col += gold * pow(1.0 - clamp(n.z, 0.0, 1.0), 1.6) * 0.5 * uGloss * body;

  // Keep the left (headline) side quiet and the lit mass to the right and below.
  float calm = smoothstep(0.05, 0.85, vUv.x * 0.85 + (1.0 - vUv.y) * 0.25);
  col *= mix(0.5, 1.0, calm);
  float vignette = smoothstep(1.15, 0.2, length((vUv - vec2(0.55, 0.5)) * vec2(1.0, 1.2)));
  col *= mix(0.55, 1.0, vignette);

  // A little dither so the dark gradients do not band.
  col += (hash(vUv * uRes + fract(uTime)) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}
`;

export interface BackdropHandle {
  /** Stop everything and release the GL context. Safe to call twice. */
  destroy: () => void;
}

export interface BackdropOptions {
  host: HTMLElement;
  variant: BackdropVariant;
  /** Render exactly one frame and never start a loop (reduced motion). */
  still: boolean;
  /** Called once the first frame is on the canvas. */
  onReady: () => void;
  /** Called when the context is lost or cannot be made, so the caller can keep its CSS fallback. */
  onFail: () => void;
}

/** True when the browser hands out a WebGL context. Probes with a throwaway canvas and releases it. */
export function webglAvailable(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = (probe.getContext('webgl2') ?? probe.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

export function startBackdrop({ host, variant, still, onReady, onFail }: BackdropOptions): BackdropHandle | null {
  if (!webglAvailable()) {
    onFail();
    return null;
  }
  const settings = BACKDROP[variant];
  let renderer: Renderer;
  try {
    renderer = new Renderer({
      dpr: backdropDpr(window.devicePixelRatio || 1, variant),
      alpha: false,
      antialias: false,
      depth: false,
      powerPreference: 'low-power',
    });
  } catch {
    onFail();
    return null;
  }
  const gl = renderer.gl;
  const canvas = gl.canvas as HTMLCanvasElement;
  canvas.className = 'hb-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  host.appendChild(canvas);

  const program = new Program(gl, {
    vertex: VERTEX,
    fragment: FRAGMENT,
    uniforms: {
      uTime: { value: settings.stillTime },
      uRes: { value: [1, 1] },
      uMouse: { value: [0, 0] },
      uGloss: { value: settings.gloss },
    },
  });
  const mesh = new Mesh(gl, { geometry: new Triangle(gl), program });

  let destroyed = false;
  let raf = 0;
  let visible = true;
  let tabVisible = typeof document === 'undefined' || document.visibilityState !== 'hidden';
  let ready = false;
  let time = settings.stillTime;
  let lastTick = performance.now();
  let lastDraw = 0;
  const mouse = { x: 0, y: 0 };
  const mouseTarget = { x: 0, y: 0 };

  const resize = (): void => {
    const rect = host.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    renderer.setSize(w, h);
    program.uniforms.uRes!.value = [gl.drawingBufferWidth, gl.drawingBufferHeight];
  };

  const draw = (): void => {
    program.uniforms.uTime!.value = time;
    program.uniforms.uMouse!.value = [mouse.x, mouse.y];
    renderer.render({ scene: mesh });
    if (!ready) {
      ready = true;
      onReady();
    }
  };

  const tick = (now: number): void => {
    raf = requestAnimationFrame(tick);
    if (!visible || !tabVisible) {
      lastTick = now;
      return;
    }
    if (!shouldDraw(now, lastDraw, settings.fps)) return;
    const dt = Math.min(0.1, (now - lastTick) / 1000);
    lastTick = now;
    lastDraw = now;
    time += dt * settings.speed;
    const ease = 1 - Math.exp(-dt * 3.2);
    mouse.x += (mouseTarget.x - mouse.x) * ease;
    mouse.y += (mouseTarget.y - mouse.y) * ease;
    draw();
  };

  const onMove = (event: PointerEvent): void => {
    const rect = host.getBoundingClientRect();
    const next = pointerUniform(event.clientX - rect.left, event.clientY - rect.top, rect.width, rect.height);
    mouseTarget.x = next.x;
    mouseTarget.y = next.y;
  };
  const onVisibility = (): void => {
    tabVisible = document.visibilityState !== 'hidden';
    lastTick = performance.now();
  };
  const onLost = (event: Event): void => {
    event.preventDefault();
    destroy();
    onFail();
  };

  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
    resize();
    if (still || !raf) draw();
  }) : null;
  const io = typeof IntersectionObserver === 'function' ? new IntersectionObserver((entries) => {
    const entry = entries[entries.length - 1];
    if (entry) visible = entry.isIntersecting;
  }) : null;

  function destroy(): void {
    if (destroyed) return;
    destroyed = true;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    ro?.disconnect();
    io?.disconnect();
    window.removeEventListener('pointermove', onMove);
    document.removeEventListener('visibilitychange', onVisibility);
    canvas.removeEventListener('webglcontextlost', onLost);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    canvas.remove();
  }

  canvas.addEventListener('webglcontextlost', onLost);
  resize();
  draw();
  ro?.observe(host);

  if (!still) {
    io?.observe(host);
    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    raf = requestAnimationFrame(tick);
  }

  return { destroy };
}
