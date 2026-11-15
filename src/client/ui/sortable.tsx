import { type KeyboardEvent, type PointerEvent, type ReactNode, useRef, useState } from 'react';

export function move<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item as T);
  return next;
}

export type HandleProps = {
  role: 'button';
  tabIndex: 0;
  'aria-label': string;
  'aria-roledescription': string;
  'data-dragging'?: boolean;
  onPointerDown: (e: PointerEvent<HTMLElement>) => void;
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => void;
  style: { touchAction: 'none'; cursor: 'grab' };
};

/**
 * Pointer + keyboard reordering for small lists (default currencies, account custom fields).
 * Drag the handle, or focus it and use the arrow keys (Up/Right = earlier in RTL, Down/Left = later).
 */
export function SortableList<T>({
  items,
  getKey,
  onReorder,
  renderItem,
  label,
  className,
  as: As = 'ul',
}: {
  items: readonly T[];
  getKey: (item: T) => string;
  onReorder: (next: T[]) => void;
  renderItem: (item: T, index: number, handle: HandleProps) => ReactNode;
  /** Accessible name of each handle, e.g. (item) => `جابه‌جایی USD`. */
  label: (item: T) => string;
  className?: string;
  as?: 'ul' | 'div';
}) {
  const ref = useRef<HTMLElement>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [announce, setAnnounce] = useState('');

  function indexAt(x: number, y: number): number {
    const els = ref.current?.querySelectorAll<HTMLElement>('[data-sort-item]') ?? [];
    let best = -1;
    let bestDist = Number.POSITIVE_INFINITY;
    els.forEach((el, i) => {
      const r = el.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
        best = i;
        bestDist = -1;
        return;
      }
      if (bestDist < 0) return;
      const d = Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2));
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    });
    return best;
  }

  function handleFor(item: T, index: number): HandleProps {
    const key = getKey(item);
    return {
      role: 'button',
      tabIndex: 0,
      'aria-label': label(item),
      'aria-roledescription': 'دستگیرهٔ جابه‌جایی',
      'data-dragging': dragging === key || undefined,
      style: { touchAction: 'none', cursor: 'grab' },
      onPointerDown(e) {
        if (e.button !== 0) return;
        e.preventDefault();
        const target = e.currentTarget;
        target.setPointerCapture(e.pointerId);
        setDragging(key);
        let current: T[] = [...items];
        const onMove = (ev: globalThis.PointerEvent) => {
          const from = current.findIndex((it) => getKey(it) === key);
          const to = indexAt(ev.clientX, ev.clientY);
          if (to >= 0 && to !== from) {
            current = move(current, from, to);
            onReorder(current);
          }
        };
        const onUp = () => {
          setDragging(null);
          target.removeEventListener('pointermove', onMove);
          target.removeEventListener('pointerup', onUp);
          target.removeEventListener('pointercancel', onUp);
        };
        target.addEventListener('pointermove', onMove);
        target.addEventListener('pointerup', onUp);
        target.addEventListener('pointercancel', onUp);
      },
      onKeyDown(e) {
        const earlier = e.key === 'ArrowUp' || e.key === 'ArrowRight';
        const later = e.key === 'ArrowDown' || e.key === 'ArrowLeft';
        if (!earlier && !later) return;
        e.preventDefault();
        const to = earlier ? index - 1 : index + 1;
        if (to < 0 || to >= items.length) return;
        onReorder(move(items, index, to));
        setAnnounce(`${label(item)}: جایگاه ${to + 1} از ${items.length}`);
        const handle = e.currentTarget;
        requestAnimationFrame(() => handle.focus());
      },
    };
  }

  return (
    <>
      <As ref={ref as never} className={className}>
        {items.map((item, i) => renderItem(item, i, handleFor(item, i)))}
      </As>
      <span className="sr-only" aria-live="polite">
        {announce}
      </span>
    </>
  );
}
