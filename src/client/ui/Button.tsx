import { type ComponentProps, forwardRef, type ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';

import { cn } from './cn';
import { Icon, type IconName, Spinner } from './Icon';
import { Tooltip } from './overlay';

export type ButtonVariant = 'primary' | 'tonal' | 'outline' | 'ghost' | 'danger' | 'dangerGhost';
export type ButtonSize = 'sm' | 'md' | 'lg';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-on-primary hover:brightness-110',
  tonal: 'bg-primary-soft text-primary-ink hover:brightness-[.97]',
  outline: 'bg-surface border-field text-ink hover:bg-surface-2',
  ghost: 'text-primary px-2.5 hover:bg-primary-soft',
  danger: 'bg-neg-solid text-on-neg hover:brightness-110',
  dangerGhost: 'text-neg px-2.5 hover:bg-neg-bg',
};

const OFF = 'bg-surface-2 border-line text-muted cursor-not-allowed hover:bg-surface-2 hover:brightness-100';

export type ButtonStyleProps = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
  /** Square icon-only button; pass `aria-label`. */
  iconOnly?: boolean;
  off?: boolean;
};

export function buttonClass({ variant = 'primary', size = 'md', block, iconOnly, off }: ButtonStyleProps) {
  return cn(
    'relative inline-flex items-center justify-center gap-2 h-11 px-[18px] rounded-[12px] border border-transparent',
    'font-semibold text-[15px] leading-none whitespace-nowrap select-none transition-[filter,background-color]',
    VARIANTS[variant],
    // 36px visual, 44px touch target (invisible 4px hit area on every side).
    size === 'sm' &&
      "relative h-9 px-3 text-[13px] rounded-[10px] before:absolute before:-inset-1 before:content-['']",
    size === 'lg' && 'h-[52px] text-[16px] rounded-[14px]',
    block && 'w-full',
    iconOnly && (size === 'sm' ? 'w-9 px-0' : 'w-11 px-0'),
    off && OFF,
  );
}

type ButtonProps = Omit<ComponentProps<'button'>, 'disabled'> &
  ButtonStyleProps & {
    icon?: IconName;
    disabled?: boolean;
    /** Shown in a tooltip while disabled (e.g. «برای ثبت تراکنش، ابتدا حساب را فعال کنید»). */
    disabledReason?: string;
    /** Request in flight: shows a spinner (in place of the icon, or over the hidden label) and ignores clicks. */
    loading?: boolean;
    children?: ReactNode;
  };

/**
 * Disabled buttons use aria-disabled (not the disabled attribute) so they stay focusable and
 * can explain themselves with a tooltip.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant,
    size,
    block,
    iconOnly,
    icon,
    disabled,
    disabledReason,
    loading,
    className,
    children,
    onClick,
    type = 'button',
    ...rest
  },
  ref,
) {
  const off = disabled || loading;
  const btn = (
    <button
      ref={ref}
      type={type}
      aria-disabled={off || undefined}
      aria-busy={loading || undefined}
      className={cn(buttonClass({ variant, size, block, iconOnly, off: disabled }), className)}
      onClick={(e) => {
        if (off) {
          e.preventDefault();
          return;
        }
        onClick?.(e);
      }}
      {...rest}
    >
      {icon &&
        (loading ? (
          <Spinner size={size === 'sm' ? 's' : 'm'} />
        ) : (
          <Icon name={icon} size={size === 'sm' ? 's' : 'm'} />
        ))}
      {loading && !icon ? (
        <>
          {/* Keep the label for width and screen readers; draw the spinner over it. */}
          <span className="inline-flex items-center gap-2 opacity-0">{children}</span>
          <Spinner size={size === 'sm' ? 's' : 'm'} className="absolute inset-0 m-auto" />
        </>
      ) : (
        children
      )}
    </button>
  );
  if (disabled && disabledReason) return <Tooltip content={disabledReason}>{btn}</Tooltip>;
  return btn;
});

export function ButtonLink({
  variant,
  size,
  block,
  iconOnly,
  icon,
  className,
  children,
  ...rest
}: LinkProps & ButtonStyleProps & { icon?: IconName }) {
  return (
    <Link className={cn(buttonClass({ variant, size, block, iconOnly }), className)} {...rest}>
      {icon && <Icon name={icon} size={size === 'sm' ? 's' : 'm'} />}
      {children}
    </Link>
  );
}
