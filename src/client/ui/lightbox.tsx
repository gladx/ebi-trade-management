import { Dialog as D } from 'radix-ui';
import {
  type KeyboardEvent,
  type PointerEvent,
  useContext,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from 'react';

import { useBackToClose } from '../lib/back';
import { cn } from './cn';
import { Icon, type IconName } from './Icon';
import { HostOpen } from './overlay';

const MIN = 1;
const MAX = 6;
/** One press of «بزرگ‌نمایی» / «کوچک‌نمایی». */
const STEP = 1.6;
/** Double tap / double click zooms to this. */
const TAP_ZOOM = 2.5;

type Pt = { x: number; y: number };
/** The image's scale and offset from the centre of the screen, in px. */
type View = { s: number; x: number; y: number };
const FIT: View = { s: 1, x: 0, y: 0 };

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a: Pt, b: Pt) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * An image over the whole screen, zoomed where it is: pinch, double tap or double click, the wheel or
 * trackpad, «+» / «−» (also the keys), and drag to move around once zoomed. Back or Escape closes it.
 */
export function Lightbox({
  src,
  alt,
  open,
  onOpenChange,
}: {
  src: string;
  alt: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const hostOpen = useContext(HostOpen);
  const shown = open && hostOpen;
  useBackToClose(shown, () => onOpenChange(false));
  return (
    <D.Root open={shown} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Content
          inert={!shown}
          aria-describedby={undefined}
          className="fixed inset-0 z-40 bg-[rgb(8_10_12/0.96)] text-[#fff] outline-none data-[state=closed]:animate-scrim-out data-[state=open]:animate-scrim-in"
        >
          <D.Title className="sr-only">{alt}</D.Title>
          <Stage src={src} alt={alt} />
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

function Stage({ src, alt }: { src: string; alt: string }) {
  const box = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const [view, setView] = useState<View>(FIT);
  const [smooth, setSmooth] = useState(false);
  const current = useRef(view);
  const pointers = useRef(new Map<number, Pt>());
  /** Where the current drag or pinch started. */
  const start = useRef<{ view: View; at: Pt; spread: number } | null>(null);
  const tap = useRef<{ at: Pt; t: number; moved: boolean } | null>(null);
  const lastTap = useRef<{ at: Pt; t: number } | null>(null);

  /** Keep the image on screen: no smaller than fitted, never dragged past its edges. */
  function clamp(v: View): View {
    const s = Math.min(MAX, Math.max(MIN, v.s));
    const el = img.current;
    const b = box.current;
    if (!el || !b || s === MIN) return { s, x: 0, y: 0 };
    const mx = Math.max(0, (el.offsetWidth * s - b.clientWidth) / 2);
    const my = Math.max(0, (el.offsetHeight * s - b.clientHeight) / 2);
    return { s, x: Math.min(mx, Math.max(-mx, v.x)), y: Math.min(my, Math.max(-my, v.y)) };
  }

  function apply(v: View, animate = false) {
    const next = clamp(v);
    current.current = next;
    setSmooth(animate);
    setView(next);
  }

  /** Scale to `s`, keeping the point `f` (from the centre) where it is on screen. */
  function zoomAt(f: Pt, s: number, from = current.current): View {
    const k = Math.min(MAX, Math.max(MIN, s)) / from.s;
    return { s: from.s * k, x: f.x - k * (f.x - from.x), y: f.y - k * (f.y - from.y) };
  }

  /** A pointer's position from the centre of the screen. */
  function point(e: { clientX: number; clientY: number }): Pt {
    const r = box.current!.getBoundingClientRect();
    return { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 };
  }

  /** Start over from the pointers still down (a pinch that becomes a drag, or the other way). */
  function rebase() {
    const [a, b] = [...pointers.current.values()];
    start.current = a
      ? { view: current.current, at: b ? mid(a, b) : a, spread: b ? Math.max(1, dist(a, b)) : 0 }
      : null;
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // The pointer is already gone (a touch cancelled at once); its other events still arrive here.
    }
    pointers.current.set(e.pointerId, point(e));
    tap.current = pointers.current.size === 1 ? { at: point(e), t: e.timeStamp, moved: false } : null;
    rebase();
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(e.pointerId) || !start.current) return;
    const p = point(e);
    pointers.current.set(e.pointerId, p);
    if (tap.current && dist(p, tap.current.at) > 8) tap.current.moved = true;
    const g = start.current;
    const [a, b] = [...pointers.current.values()];
    if (a && b) {
      const m = mid(a, b);
      const z = zoomAt(g.at, (g.view.s * dist(a, b)) / g.spread, g.view);
      apply({ s: z.s, x: z.x + m.x - g.at.x, y: z.y + m.y - g.at.y });
    } else if (a && g.view.s > MIN) {
      apply({ ...g.view, x: g.view.x + a.x - g.at.x, y: g.view.y + a.y - g.at.y });
    }
  }

  function onPointerUp(e: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.delete(e.pointerId)) return;
    rebase();
    const t = tap.current;
    if (pointers.current.size > 0 || !t || t.moved || e.type === 'pointercancel') return;
    tap.current = null;
    const prev = lastTap.current;
    if (prev && e.timeStamp - prev.t < 320 && dist(prev.at, t.at) < 32) {
      lastTap.current = null;
      apply(current.current.s > MIN ? FIT : zoomAt(t.at, TAP_ZOOM, FIT), true);
    } else lastTap.current = { at: t.at, t: e.timeStamp };
  }

  const step = (by: number) => apply(zoomAt({ x: 0, y: 0 }, current.current.s * by), true);

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === '+' || e.key === '=') step(STEP);
    else if (e.key === '-') step(1 / STEP);
    else if (e.key === '0') apply(FIT, true);
    else return;
    e.preventDefault();
  }

  // The wheel (and a trackpad pinch, sent as ctrl+wheel) zooms at the cursor. Not passive, so the page
  // itself is never zoomed.
  const onWheel = useEffectEvent((e: WheelEvent) => {
    e.preventDefault();
    const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    apply(zoomAt(point(e), current.current.s * Math.exp(-px * (e.ctrlKey ? 0.01 : 0.002))));
  });
  const onResize = useEffectEvent(() => apply(current.current));
  useEffect(() => {
    const el = box.current!;
    const wheel = (e: WheelEvent) => onWheel(e);
    const resize = () => onResize();
    el.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('resize', resize);
    return () => {
      el.removeEventListener('wheel', wheel);
      window.removeEventListener('resize', resize);
    };
  }, []);

  const zoomed = view.s > MIN;
  return (
    // Focusable (not tabbable) so the keys still work after a click on the image moves focus here.
    // biome-ignore lint/a11y/noStaticElementInteractions: the keys mirror the buttons for keyboard users
    <div tabIndex={-1} className="flex size-full flex-col outline-none" onKeyDown={onKeyDown}>
      <div
        ref={box}
        className={cn(
          'absolute inset-0 grid touch-none place-items-center overflow-hidden select-none',
          zoomed ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in',
        )}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <img
          ref={img}
          src={src}
          alt={alt}
          draggable={false}
          className="max-h-full max-w-full object-contain will-change-transform"
          style={{
            transform: `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.s})`,
            transition: smooth ? 'transform 0.22s cubic-bezier(0.2, 0.8, 0.2, 1)' : 'none',
          }}
        />
      </div>
      <div className="relative flex items-center gap-2 px-3 pt-[calc(var(--safe-top)+10px)] pb-2.5 [background:linear-gradient(rgb(0_0_0/0.55),transparent)]">
        <span className="min-w-0 flex-1 truncate px-1 text-[14px] font-semibold">
          <bdi>{alt}</bdi>
        </span>
        <Control icon="zoomOut" label="کوچک‌نمایی" disabled={!zoomed} onClick={() => step(1 / STEP)} />
        <Control icon="zoomIn" label="بزرگ‌نمایی" disabled={view.s >= MAX} onClick={() => step(STEP)} />
        <D.Close
          aria-label="بستن"
          className="grid size-11 flex-none place-items-center rounded-full bg-[rgb(255_255_255/0.14)] hover:bg-[rgb(255_255_255/0.24)]"
        >
          <Icon name="x" size="l" />
        </D.Close>
      </div>
    </div>
  );
}

function Control({
  icon,
  label,
  disabled,
  onClick,
}: {
  icon: IconName;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-11 flex-none place-items-center rounded-full bg-[rgb(255_255_255/0.14)] hover:bg-[rgb(255_255_255/0.24)] disabled:opacity-40"
    >
      <Icon name={icon} />
    </button>
  );
}
