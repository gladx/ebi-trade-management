import type { ComponentProps, CSSProperties, ReactNode } from 'react';

import { avatarHue } from '../../shared/api-types';
import { currencyLabel } from '../../shared/currencies';
import { formatAmount, formatNumber, type SignMode } from '../../shared/format';
import { initials } from '../../shared/text';
import { useSettings } from '../lib/settings';
import { Button } from './Button';
import { cn } from './cn';
import { Icon, type IconName } from './Icon';

/* ---------------------------------------------------------------- amount */

/**
 * Tabular figures line Latin digits up in columns. Persian digits are left proportional: their zero «۰» is a
 * dot, and equal widths would open wide gaps inside numbers («۸۹٬۰۰۰٬۰۰۰»).
 */
export function numericClass(s: { digits: 'persian' | 'latin' }) {
  return s.digits === 'latin' ? 'tabular-nums' : undefined;
}

export type Tone = 'auto' | 'pos' | 'neg' | 'muted' | 'ink';

const AMT_SIZE = { sm: 'text-[14px]', md: '', mid: 'text-[20px]', big: 'text-[28px] leading-[1.3]' } as const;

/**
 * Money is always an LTR-isolated, tabular-numeral run with the Latin code («IRT» for tomans) after the number
 * (the design's `.amt`). Sign and colour follow the value unless overridden.
 */
export function Amount({
  minor,
  currency,
  sign = 'always',
  tone = 'auto',
  size = 'md',
  code = true,
  codeLeft,
  strike,
  className,
}: {
  minor: number;
  currency: string;
  sign?: SignMode;
  tone?: Tone;
  size?: keyof typeof AMT_SIZE;
  code?: boolean;
  /**
   * The code on the number's left, read after it in Persian («۱۲۰ دلار»): the printed documents, whose
   * right-aligned columns then line the numbers up under each other.
   */
  codeLeft?: boolean;
  strike?: boolean;
  className?: string;
}) {
  const settings = useSettings();
  const t = tone === 'auto' ? (minor > 0 ? 'pos' : minor < 0 ? 'neg' : 'muted') : tone;
  return (
    <span
      dir="ltr"
      className={cn(
        'inline-flex items-baseline gap-[5px] font-bold whitespace-nowrap [unicode-bidi:isolate]',
        codeLeft && 'flex-row-reverse',
        numericClass(settings),
        AMT_SIZE[size],
        t === 'pos' && 'text-pos',
        t === 'neg' && 'text-neg',
        t === 'muted' && 'text-muted',
        strike && 'line-through',
        className,
      )}
    >
      <b className="font-bold">{formatAmount(minor, currency, settings, sign)}</b>
      {code && (
        <i className="text-[.7em] font-medium tracking-[.05em] text-muted not-italic">
          {currencyLabel(currency)}
        </i>
      )}
    </span>
  );
}

/* ---------------------------------------------------------------- chips */

const chipBase =
  'inline-flex h-[30px] items-center gap-1.5 whitespace-nowrap rounded-full border border-transparent px-[11px] text-[13px] font-semibold';

/** A settled account: every currency at zero. */
export function SettledChip({ className }: { className?: string }) {
  return (
    <span className={cn(chipBase, 'border-line bg-surface-2 text-muted', className)}>
      <Icon name="check" className="size-3.5" strokeWidth={2.2} />
      تسویه
    </span>
  );
}

export function FilterChip({
  on,
  count,
  children,
  className,
  ...rest
}: ComponentProps<'button'> & { on?: boolean; count?: number }) {
  const settings = useSettings();
  return (
    <button
      type="button"
      aria-pressed={on}
      className={cn(
        chipBase,
        "relative h-10 border-line-strong bg-surface px-[15px] font-medium text-ink before:absolute before:-inset-0.5 before:content-['']",
        on && 'border-primary bg-primary font-semibold text-on-primary',
        className,
      )}
      {...rest}
    >
      {children}
      {count !== undefined && (
        <span className="text-[12px] opacity-85">({formatNumber(count, settings)})</span>
      )}
    </button>
  );
}

/* ---------------------------------------------------------------- badges */

const BADGES = {
  edited: { cls: 'bg-primary-soft text-primary-ink', icon: 'edit', label: 'ویرایش‌شده' },
  deleted: { cls: 'bg-neg-bg text-neg', icon: 'trash', label: 'حذف‌شده' },
  disabled: {
    cls: 'bg-surface-2 text-muted shadow-[inset_0_0_0_1px_var(--line-strong)]',
    icon: 'pauseCircle',
    label: 'غیرفعال',
  },
  warn: { cls: 'bg-warn-bg text-warn', icon: null, label: '' },
  info: { cls: 'bg-primary-soft text-primary-ink', icon: null, label: '' },
} as const;

export function Badge({
  kind,
  children,
  icon = true,
  className,
}: {
  kind: keyof typeof BADGES;
  children?: ReactNode;
  icon?: boolean;
  className?: string;
}) {
  const b = BADGES[kind];
  return (
    <span
      className={cn(
        'inline-flex h-[22px] items-center gap-1 whitespace-nowrap rounded-[6px] px-2 text-[12px] font-semibold leading-none',
        b.cls,
        className,
      )}
    >
      {icon && b.icon && <Icon name={b.icon} className="size-3" strokeWidth={2.2} />}
      {children ?? b.label}
    </span>
  );
}

/* ---------------------------------------------------------------- avatar */

const AV_SIZE = {
  sm: 'size-8 text-[12px]',
  md: 'size-11 text-[15px]',
  lg: 'size-16 text-[22px]',
  xl: 'size-20 text-[28px]',
};
const AV_HUE = [
  '',
  'bg-av1-bg text-av1-ink',
  'bg-av2-bg text-av2-ink',
  'bg-av3-bg text-av3-ink',
  'bg-av4-bg text-av4-ink',
  'bg-av5-bg text-av5-ink',
  'bg-av6-bg text-av6-ink',
];

export function Avatar({
  name,
  id,
  hue,
  size = 'md',
  off,
  src,
  className,
}: {
  name: string;
  id?: number;
  hue?: number;
  /** The person's picture; initials when there is none. */
  src?: string;
  size?: keyof typeof AV_SIZE;
  off?: boolean;
  className?: string;
}) {
  const h = hue ?? avatarHue(id ?? 1);
  if (src) {
    return (
      <img
        src={src}
        alt=""
        aria-hidden="true"
        loading="lazy"
        className={cn(
          'flex-none rounded-full bg-surface-2 object-cover',
          AV_SIZE[size],
          off && 'opacity-60',
          className,
        )}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={cn(
        'grid flex-none place-items-center rounded-full font-bold tracking-normal',
        AV_SIZE[size],
        off ? 'bg-surface-2 text-muted shadow-[inset_0_0_0_1px_var(--line-strong)]' : AV_HUE[h],
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}

/* ---------------------------------------------------------------- surfaces */

export function Card({
  className,
  children,
  as: As = 'div',
  ...rest
}: ComponentProps<'div'> & { as?: 'div' | 'section' | 'article' }) {
  return (
    <As className={cn('rounded-[16px] border border-line bg-surface p-4', className)} {...rest}>
      {children}
    </As>
  );
}

const ICO_TONE = {
  pos: 'bg-pos-bg text-pos',
  neg: 'bg-neg-bg text-neg',
  pri: 'bg-primary-soft text-primary-ink',
  bg: 'bg-surface-2 text-ink',
} as const;

/** Rounded icon tile (`.ico`). */
export function IconTile({
  name,
  tone = 'bg',
  small,
  className,
  style,
}: {
  name: IconName;
  tone?: keyof typeof ICO_TONE;
  small?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <span
      style={style}
      className={cn(
        'inline-grid flex-none place-items-center',
        small ? 'size-8 rounded-[9px]' : 'size-10 rounded-[12px]',
        ICO_TONE[tone],
        className,
      )}
    >
      <Icon name={name} size={small ? 's' : 'm'} />
    </span>
  );
}

const BANNER_TONE = {
  warn: { box: 'border-warn-line bg-warn-bg', icon: 'text-warn', name: 'warning' },
  neg: { box: 'border-neg-line bg-neg-bg', icon: 'text-neg', name: 'alert' },
  pri: { box: 'border-transparent bg-primary-soft', icon: 'text-primary-ink', name: 'info' },
} as const;

export function Banner({
  tone = 'warn',
  icon,
  children,
  action,
  className,
  center,
}: {
  tone?: keyof typeof BANNER_TONE;
  icon?: IconName;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
  center?: boolean;
}) {
  const t = BANNER_TONE[tone];
  return (
    <div
      className={cn(
        'flex gap-3 rounded-[14px] border px-4 py-3.5',
        center ? 'items-center' : 'items-start',
        t.box,
        className,
      )}
    >
      <Icon name={icon ?? t.name} className={cn(!center && 'mt-0.5', t.icon)} />
      <div className="min-w-0 flex-1 text-[14px] leading-[1.7]">{children}</div>
      {action}
    </div>
  );
}

/** Live preview sentence box (`.prev`). */
export function Preview({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      role="status"
      className={cn(
        'flex items-start gap-2.5 rounded-[14px] bg-primary-soft px-3.5 py-3 text-[14px] leading-[1.7] font-semibold text-primary-ink',
        className,
      )}
    >
      <Icon name="info" className="mt-[3px]" />
      <div className="flex min-w-0 flex-col">{children}</div>
    </div>
  );
}

export function Skeleton({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <div
      aria-hidden="true"
      style={style}
      className={cn(
        'animate-shimmer rounded-[8px] bg-[linear-gradient(90deg,var(--surface-2)_25%,var(--line)_50%,var(--surface-2)_75%)] bg-[length:200%_100%]',
        className,
      )}
    />
  );
}

export function Divider({ className }: { className?: string }) {
  return <hr className={cn('m-0 h-px flex-none border-0 bg-line', className)} />;
}

export function EmptyState({
  icon,
  tone = 'pri',
  title,
  children,
  actions,
  className,
}: {
  icon: IconName;
  tone?: 'pri' | 'muted';
  title: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-3 p-7 text-center', className)}>
      <div
        className={cn(
          'grid size-28 place-items-center rounded-full',
          tone === 'pri' ? 'bg-primary-soft' : 'bg-surface-2',
        )}
      >
        <div
          className={cn(
            'grid size-[72px] place-items-center rounded-full bg-surface shadow-m',
            tone === 'pri' ? 'text-primary-ink' : 'text-muted',
          )}
        >
          <Icon name={icon} size="xl" />
        </div>
      </div>
      <h2 className="text-h2">{title}</h2>
      {children && <p className="max-w-[360px] text-s text-muted">{children}</p>}
      {actions && <div className="flex flex-wrap justify-center gap-2">{actions}</div>}
    </div>
  );
}

export function ErrorState({
  title = 'بارگذاری انجام نشد',
  children = 'اتصال اینترنت را بررسی کنید و دوباره تلاش کنید. اطلاعات ثبت‌شدهٔ شما سالم است.',
  onRetry,
  retrying,
  className,
}: {
  title?: ReactNode;
  children?: ReactNode;
  onRetry?: () => void;
  /** The retry request is in flight (e.g. `query.isFetching`). */
  retrying?: boolean;
  className?: string;
}) {
  return (
    <div role="alert" className={cn('flex flex-col items-center gap-2.5 p-[26px] text-center', className)}>
      <span className="inline-grid size-14 place-items-center rounded-full bg-neg-bg text-neg">
        <Icon name="alert" size="l" />
      </span>
      <h2 className="text-h2">{title}</h2>
      <p className="max-w-[400px] text-s text-muted">{children}</p>
      {onRetry && (
        <Button icon="refresh" loading={retrying} onClick={onRetry}>
          تلاش دوباره
        </Button>
      )}
    </div>
  );
}
