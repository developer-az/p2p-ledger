import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import { useReducedMotion } from 'motion/react';
import './styles/middle-nav.css';
import {
  dragPitch,
  dragPosition,
  faceIndexLabel,
  faceOffset,
  faceTransform,
  keyTarget,
  ringRadius,
  ringTransform,
  settlePosition,
  unwrapTarget,
  wrapIndex,
} from './middle-nav-geometry.js';
import type { AppSection } from './router.js';
import { Icon, type IconName } from './ui.js';

/**
 * The centrepiece of the top bar: a rotating 3D ring of the app's sections.
 * The current section sits on the front face; its neighbours curve away on
 * both sides. Click a face to go there, drag or arrow-key to turn the ring.
 *
 * Motion is transform and opacity only, and the turning is written straight to
 * the ring element, so a drag never re-renders anything but this component and
 * only when the face in front changes. With reduced motion the ring becomes a
 * flat, instant row of pills with the same keyboard behaviour.
 */

export type MiddleNavGroup = 'workspace' | 'money' | 'data' | 'account';

export interface MiddleNavItem {
  section: AppSection;
  label: string;
  icon: IconName;
  group: MiddleNavGroup;
  groupLabel: string;
}

export interface MiddleNavProps {
  items: readonly MiddleNavItem[];
  /** The section the router is on. */
  current: AppSection;
  /** Real URL for a section, so a face is a link that opens in a new tab. */
  hrefFor: (section: AppSection) => string;
  /** Called for a plain activation (click, Enter, Space). */
  onNavigate: (section: AppSection) => void;
}

type Tier = 'full' | 'compact' | 'off';

/** Face size per tier, in px. The radius follows from the width and the face count. */
const FACE: Record<Exclude<Tier, 'off'>, { w: number; h: number }> = {
  full: { w: 150, h: 50 },
  compact: { w: 128, h: 44 },
};

/** A press that moves less than this is a click, not a drag. */
const DRAG_THRESHOLD = 6;
/** A browsed-to face returns to the current section after this long without input. */
const RETURN_MS = 6000;
/** Minimum gap between two wheel-driven steps. */
const WHEEL_GAP_MS = 180;

const FULL_QUERY = '(min-width: 1024px)';
const MID_QUERY = '(min-width: 768px)';

function readTier(): Tier {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'off';
  if (window.matchMedia(FULL_QUERY).matches) return 'full';
  if (window.matchMedia(MID_QUERY).matches) return 'compact';
  return 'off';
}

function useTier(): Tier {
  const [tier, setTier] = useState<Tier>(readTier);
  useEffect(() => {
    const full = window.matchMedia(FULL_QUERY);
    const mid = window.matchMedia(MID_QUERY);
    const onChange = () => setTier(readTier());
    full.addEventListener('change', onChange);
    mid.addEventListener('change', onChange);
    onChange();
    return () => {
      full.removeEventListener('change', onChange);
      mid.removeEventListener('change', onChange);
    };
  }, []);
  return tier;
}

function isPlainClick(e: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; button: number }): boolean {
  return !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0;
}

interface DragState {
  id: number;
  x: number;
  start: number;
  lastX: number;
  lastT: number;
  /** Smoothed ring speed in faces per second. */
  v: number;
  active: boolean;
}

function MiddleNavImpl(props: MiddleNavProps) {
  const tier = useTier();
  if (tier === 'off') return null;
  return <Ring {...props} tier={tier} />;
}

function Ring({ items, current, hrefFor, onNavigate, tier }: MiddleNavProps & { tier: Exclude<Tier, 'off'> }) {
  const reduce = useReducedMotion();
  const flat = Boolean(reduce);
  const count = items.length;
  const activeIndex = items.findIndex((item) => item.section === current);
  const { w, h } = FACE[tier];
  const radius = ringRadius(w, count);
  const pitch = dragPitch(radius, count);

  const [selected, setSelected] = useState(activeIndex < 0 ? 0 : activeIndex);
  const selectedRef = useRef(selected);
  /** Unwrapped ring position: keeps counting past the seam so a spin takes the short way. */
  const posRef = useRef(selected);
  const navRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLUListElement>(null);
  const faceRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const dragRef = useRef<DragState | null>(null);
  const suppressClick = useRef(false);
  const lastWheel = useRef(0);
  const returnTimer = useRef<number | undefined>(undefined);

  /** Writes the ring turn straight to the element. No React render per frame. */
  const writeRing = useCallback(
    (position: number, animate: boolean) => {
      const ring = ringRef.current;
      if (!ring || flat) return;
      ring.style.transition = animate ? '' : 'none';
      ring.style.transform = ringTransform(position, count, radius);
    },
    [count, flat, radius],
  );

  const settle = useCallback(
    (position: number) => {
      posRef.current = position;
      const face = wrapIndex(position, count);
      selectedRef.current = face;
      setSelected(face);
      writeRing(position, true);
    },
    [count, writeRing],
  );

  const select = useCallback(
    (face: number) => settle(unwrapTarget(posRef.current, face, count)),
    [count, settle],
  );

  const latest = useRef({ activeIndex, select });
  latest.current = { activeIndex, select };

  // Re-apply the transform without animation when the size tier or the motion
  // preference changes, and clear it when the ring flattens.
  useLayoutEffect(() => {
    const ring = ringRef.current;
    if (!ring) return;
    if (flat) {
      ring.style.transform = '';
      ring.style.transition = '';
      return;
    }
    writeRing(posRef.current, false);
  }, [flat, writeRing]);

  // The route moved (a click, back/forward, the palette or a shortcut): turn to it.
  useEffect(() => {
    if (activeIndex >= 0 && activeIndex !== selectedRef.current) select(activeIndex);
  }, [activeIndex, select]);

  // A browsed-to face drifts back to the current section when nobody is using the ring.
  const scheduleReturn = useCallback(() => {
    window.clearTimeout(returnTimer.current);
    returnTimer.current = window.setTimeout(() => {
      const nav = navRef.current;
      if (dragRef.current?.active) return;
      if (nav && nav.contains(document.activeElement)) return;
      const { activeIndex: active, select: turn } = latest.current;
      if (active >= 0 && active !== selectedRef.current) turn(active);
    }, RETURN_MS);
  }, []);

  useEffect(() => () => window.clearTimeout(returnTimer.current), []);

  // Flat row: keep the selected pill in view, instantly.
  useEffect(() => {
    if (!flat) return;
    const stage = stageRef.current;
    const face = faceRefs.current[selected]?.parentElement;
    if (!stage || !face) return;
    const left = face.offsetLeft - (stage.clientWidth - face.offsetWidth) / 2;
    stage.scrollTo({ left: Math.max(0, left), behavior: 'auto' });
  }, [flat, selected, tier]);

  const activate = useCallback(
    (face: number) => {
      select(face);
      const item = items[face];
      if (item) onNavigate(item.section);
    },
    [items, onNavigate, select],
  );

  const onKeyDown = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === ' ') {
      // Links do not activate on Space by themselves.
      const face = faceRefs.current.findIndex((el) => el === e.target);
      if (face < 0) return;
      e.preventDefault();
      activate(face);
      return;
    }
    const target = keyTarget(e.key, selectedRef.current, count);
    if (target === null) return;
    e.preventDefault();
    select(target);
    faceRefs.current[target]?.focus({ preventScroll: true });
    scheduleReturn();
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (flat) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    suppressClick.current = false;
    dragRef.current = {
      id: e.pointerId,
      x: e.clientX,
      start: posRef.current,
      lastX: e.clientX,
      lastT: e.timeStamp,
      v: 0,
      active: false,
    };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    if (!d.active) {
      if (Math.abs(dx) < DRAG_THRESHOLD) return;
      d.active = true;
      try {
        stageRef.current?.setPointerCapture(e.pointerId);
      } catch {
        /* a synthetic pointer cannot be captured; the drag still tracks moves over the stage */
      }
      stageRef.current?.setAttribute('data-dragging', '');
    }
    const position = dragPosition(d.start, dx, pitch);
    posRef.current = position;
    writeRing(position, false);
    const dt = e.timeStamp - d.lastT;
    if (dt > 0) {
      const instant = -((e.clientX - d.lastX) / pitch) / (dt / 1000);
      d.v = d.v * 0.7 + instant * 0.3;
      d.lastX = e.clientX;
      d.lastT = e.timeStamp;
    }
    const face = wrapIndex(Math.round(position), count);
    if (face !== selectedRef.current) {
      selectedRef.current = face;
      setSelected(face);
    }
  };

  const endDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    dragRef.current = null;
    if (!d.active) return;
    suppressClick.current = true;
    const stage = stageRef.current;
    stage?.removeAttribute('data-dragging');
    if (stage?.hasPointerCapture(e.pointerId)) stage.releasePointerCapture(e.pointerId);
    // A pointer that stopped before lifting carries no momentum.
    const velocity = e.timeStamp - d.lastT > 90 ? 0 : d.v;
    settle(settlePosition(posRef.current, velocity));
    scheduleReturn();
  };

  // Only a sideways swipe turns the ring; vertical wheel and scroll belong to the page.
  const onWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    if (flat) return;
    if (Math.abs(e.deltaX) < 12 || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    if (e.timeStamp - lastWheel.current < WHEEL_GAP_MS) return;
    lastWheel.current = e.timeStamp;
    select(wrapIndex(selectedRef.current + (e.deltaX > 0 ? 1 : -1), count));
    scheduleReturn();
  };

  // The click that ends a drag must not follow the link under the finger.
  const onClickCapture = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (!suppressClick.current) return;
    suppressClick.current = false;
    e.preventDefault();
    e.stopPropagation();
  };

  const step = (delta: number) => {
    const from = activeIndex >= 0 ? activeIndex : selectedRef.current;
    activate(wrapIndex(from + delta, count));
  };

  const style = { '--mn-w': `${w}px`, '--mn-h': `${h}px` } as CSSProperties;

  return (
    <div className="mid-nav" data-tier={tier} data-flat={flat ? '' : undefined} style={style}>
      <nav ref={navRef} className="mid-nav-pod" aria-label="Sections" onKeyDown={onKeyDown}>
        <div
          ref={stageRef}
          className="mid-nav-stage"
          title={flat ? undefined : 'Drag, scroll sideways or use the arrow keys to browse sections'}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onWheel={onWheel}
          onClickCapture={onClickCapture}
        >
          <ul ref={ringRef} className="mid-nav-ring" role="list">
            {items.map((item, i) => {
              const offset = faceOffset(i, selected, count);
              const active = item.section === current;
              return (
                <li
                  key={item.section}
                  className="mid-face"
                  data-group={item.group}
                  data-off={Math.min(Math.abs(offset), 3)}
                  data-selected={i === selected ? '' : undefined}
                  data-active={active ? '' : undefined}
                  style={flat ? undefined : { transform: faceTransform(i, count, radius) }}
                >
                  <a
                    ref={(el) => {
                      faceRefs.current[i] = el;
                    }}
                    href={hrefFor(item.section)}
                    draggable={false}
                    tabIndex={i === selected ? 0 : -1}
                    aria-current={active ? 'page' : undefined}
                    title={`${item.label} · ${item.groupLabel}`}
                    onClick={(e) => {
                      if (!isPlainClick(e)) return;
                      e.preventDefault();
                      activate(i);
                    }}
                    onFocus={(e) => {
                      // Keyboard focus brings the face to the front; a pointer press must not fight a drag.
                      if (i !== selectedRef.current && e.currentTarget.matches(':focus-visible')) select(i);
                    }}
                  >
                    <span className="mid-face-meta" aria-hidden="true">
                      <span className="mid-face-idx">{faceIndexLabel(i)}</span>
                      {active ? <span className="mid-face-live" /> : null}
                    </span>
                    <span className="mid-face-main">
                      <span className="mid-face-icon" aria-hidden="true">
                        <Icon name={item.icon} size={17} />
                      </span>
                      <span className="mid-face-label">{item.label}</span>
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
        {!flat ? (
          <>
            <button
              type="button"
              className="mid-nav-step mid-nav-step-prev"
              aria-label="Previous section"
              title="Previous section"
              onClick={() => step(-1)}
            >
              <Icon name="chevron" size={14} />
            </button>
            <button
              type="button"
              className="mid-nav-step mid-nav-step-next"
              aria-label="Next section"
              title="Next section"
              onClick={() => step(1)}
            >
              <Icon name="chevron" size={14} />
            </button>
          </>
        ) : null}
      </nav>
      <span className="mid-nav-floor" aria-hidden="true" />
    </div>
  );
}

export const MiddleNav = memo(MiddleNavImpl);
