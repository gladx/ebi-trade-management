import type { ReactNode } from 'react';

import { cn } from './cn';
import { Icon, type IconName } from './Icon';

const DOT = {
  created: { cls: 'bg-pos-bg text-pos', icon: 'plus' },
  edited: { cls: 'bg-primary-soft text-primary-ink', icon: 'edit' },
  deleted: { cls: 'bg-neg-bg text-neg', icon: 'trash' },
  restored: { cls: 'bg-surface-2 text-ink shadow-[inset_0_0_0_1px_var(--line-strong)]', icon: 'undo' },
} as const satisfies Record<string, { cls: string; icon: IconName }>;

export function Timeline({ children, className }: { children: ReactNode; className?: string }) {
  return <ol className={cn('flex flex-col', className)}>{children}</ol>;
}

export function TimelineItem({
  kind,
  title,
  time,
  last,
  compact,
  children,
}: {
  kind: keyof typeof DOT;
  title: ReactNode;
  time: ReactNode;
  last?: boolean;
  /** Tighter gap for one-line bodies (created / deleted / restored). */
  compact?: boolean;
  children?: ReactNode;
}) {
  const d = DOT[kind];
  return (
    <li className="flex gap-3">
      <div className="flex w-[30px] flex-none flex-col items-center">
        <span className={cn('grid size-[30px] flex-none place-items-center rounded-full', d.cls)}>
          <Icon name={d.icon} size="s" strokeWidth={2} />
        </span>
        {!last && <span className="my-1 w-0.5 flex-1 bg-line" />}
      </div>
      <div className={cn('flex min-w-0 flex-1 flex-col', compact ? 'gap-0.5' : 'gap-1.5', !last && 'pb-5')}>
        <div className="flex items-center justify-between gap-2 text-[14px] font-bold">
          <span>{title}</span>
          <small className="text-[12px] font-normal text-muted">{time}</small>
        </div>
        {children}
      </div>
    </li>
  );
}

/** One changed field: «مبلغ  ۲٬۰۰۰٬۰۰۰ ← ۲٬۵۰۰٬۰۰۰». Pass `to` only for an added value. */
export function DiffLine({ field, from, to }: { field: ReactNode; from?: ReactNode; to: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-[10px] bg-surface-2 px-2.5 py-[7px] text-[13px]">
      <span className="min-w-[52px] text-muted">{field}</span>
      {from !== undefined && (
        <>
          <bdi className="text-muted line-through">{from}</bdi>
          <Icon name="arrowLeft" className="size-3.5 text-muted" />
        </>
      )}
      <bdi className="font-bold">{to}</bdi>
    </div>
  );
}
