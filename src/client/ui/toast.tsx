import { useSyncExternalStore } from 'react';

import { cn } from './cn';
import { Icon, type IconName } from './Icon';

export type ToastInput = {
  message: string;
  icon?: IconName;
  /** Action button, e.g. «واگرد» or «تلاش دوباره». */
  action?: { label: string; onClick: () => void };
  /** ms; 0 keeps it until dismissed. */
  duration?: number;
  id?: string;
};

type ToastItem = ToastInput & { id: string };

let items: ToastItem[] = [];
const listeners = new Set<() => void>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
let seq = 0;

function emit() {
  for (const l of listeners) l();
}

export function dismissToast(id: string) {
  items = items.filter((t) => t.id !== id);
  const tm = timers.get(id);
  if (tm) clearTimeout(tm);
  timers.delete(id);
  emit();
}

export function toast(input: ToastInput): string {
  const id = input.id ?? `t${++seq}`;
  const item: ToastItem = { icon: 'checkCircle', ...input, id };
  items = [...items.filter((t) => t.id !== id), item].slice(-3);
  const existing = timers.get(id);
  if (existing) clearTimeout(existing);
  const duration = input.duration ?? (input.action ? 6000 : 3500);
  if (duration > 0)
    timers.set(
      id,
      setTimeout(() => dismissToast(id), duration),
    );
  emit();
  return id;
}

export function toastError(message: string, retry?: () => void) {
  return toast({
    message,
    icon: 'alert',
    action: retry ? { label: 'تلاش دوباره', onClick: retry } : undefined,
  });
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Toast stack; mobile: above the tab bar, desktop: bottom of the main column. Announced via role="status". */
export function Toaster({ className }: { className?: string }) {
  const list = useSyncExternalStore(subscribe, () => items);
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'pointer-events-none fixed inset-x-4 bottom-[calc(var(--tabbar-h)+14px)] z-[60] flex flex-col items-center gap-2 lg:bottom-6',
        className,
      )}
    >
      {list.map((t) => (
        <div
          key={t.id}
          className="pointer-events-auto flex w-full max-w-[420px] min-w-[280px] items-center gap-3 rounded-[14px] bg-toast-bg py-3 ps-4 pe-3.5 text-[14px] font-medium text-toast-ink shadow-l lg:w-auto"
        >
          {t.icon && <Icon name={t.icon} />}
          <span className="min-w-0 flex-1">{t.message}</span>
          {t.action && (
            <button
              type="button"
              className="ms-auto rounded-[8px] px-2.5 py-1.5 font-bold text-toast-act"
              onClick={() => {
                dismissToast(t.id);
                t.action?.onClick();
              }}
            >
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
