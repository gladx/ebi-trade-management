import { Checkbox as C, RadioGroup as R, Select as S, Switch as SW } from 'radix-ui';
import { type ComponentProps, forwardRef, type ReactNode, useId } from 'react';

import { useSettings } from '../lib/settings';
import { cn } from './cn';
import { numericClass } from './display';
import { Icon, type IconName } from './Icon';

/* ---------------------------------------------------------------- field shell */

export function Field({
  label,
  required,
  optional,
  hint,
  error,
  htmlFor,
  labelExtra,
  className,
  children,
}: {
  label: ReactNode;
  required?: boolean;
  optional?: boolean;
  hint?: ReactNode;
  error?: string | null;
  htmlFor?: string;
  labelExtra?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <label htmlFor={htmlFor} className="flex items-center gap-2 text-[13px] font-semibold">
        <span>
          {label}
          {required && <b className="text-neg"> *</b>}
          {optional && <em className="font-normal text-muted not-italic"> (اختیاری)</em>}
        </span>
        {labelExtra}
      </label>
      {children}
      {error ? (
        <ErrorMessage>{error}</ErrorMessage>
      ) : hint ? (
        <span className="text-[12px] text-muted">{hint}</span>
      ) : null}
    </div>
  );
}

export function ErrorMessage({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <span id={id} className="flex items-center gap-1.5 text-[12.5px] font-medium text-neg" role="alert">
      <Icon name="alert" size="s" />
      {children}
    </span>
  );
}

export type BoxState = 'default' | 'error' | 'ok' | 'disabled';

export function inputBoxClass(state: BoxState = 'default', className?: string) {
  return cn(
    'flex h-12 min-w-0 items-center gap-2.5 rounded-[12px] border border-field bg-surface px-3.5 text-[15px]',
    'focus-within:border-primary focus-within:shadow-[0_0_0_1.5px_var(--primary)] focus-within:outline-3 focus-within:outline-primary-soft',
    state === 'error' && 'border-neg bg-neg-bg',
    state === 'ok' && 'border-pos',
    state === 'disabled' && 'border-line bg-surface-2 text-muted',
    className,
  );
}

const innerInput =
  'min-w-0 flex-1 border-0 bg-transparent p-0 text-start text-ink outline-none focus-visible:shadow-none focus-visible:outline-none disabled:text-muted';

type TextInputProps = Omit<ComponentProps<'input'>, 'size'> & {
  icon?: IconName;
  trailing?: ReactNode;
  invalid?: boolean;
  ok?: boolean;
  boxClassName?: string;
};

export const TextInput = forwardRef<HTMLInputElement, TextInputProps>(function TextInput(
  { icon, trailing, invalid, ok, disabled, boxClassName, className, ...rest },
  ref,
) {
  const state: BoxState = disabled ? 'disabled' : invalid ? 'error' : ok ? 'ok' : 'default';
  return (
    <span className={inputBoxClass(state, boxClassName)}>
      {icon && <Icon name={icon} className="text-muted" />}
      <input
        ref={ref}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        // Latin values (email, @handle, card number) stay LTR but align with the RTL form, as on the boards.
        className={cn(innerInput, rest.dir === 'ltr' && 'text-right', className)}
        {...rest}
      />
      {ok && <Icon name="check" className="text-pos" />}
      {trailing}
    </span>
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, ComponentProps<'textarea'> & { invalid?: boolean }>(
  function Textarea({ invalid, className, rows = 2, ...rest }, ref) {
    return (
      <span
        className={inputBoxClass(
          invalid ? 'error' : 'default',
          'h-auto min-h-[92px] items-start px-3.5 py-3',
        )}
      >
        <textarea
          ref={ref}
          rows={rows}
          aria-invalid={invalid || undefined}
          className={cn(innerInput, 'resize-none', className)}
          {...rest}
        />
      </span>
    );
  },
);

/** Number box: LTR, end-aligned, tabular, bold 18px (the design's `.inp.num`). */
export const NumberInput = forwardRef<HTMLInputElement, TextInputProps>(function NumberInput(
  { className, ...rest },
  ref,
) {
  const settings = useSettings();
  return (
    <TextInput
      ref={ref}
      dir="ltr"
      inputMode="decimal"
      autoComplete="off"
      className={cn('text-end text-[18px] font-bold', numericClass(settings), className)}
      {...rest}
    />
  );
});

/* ---------------------------------------------------------------- select (styled as `.inp.sel`) */

export type SelectOption = { value: string; label: ReactNode; textValue?: string };

export function Select({
  value,
  onValueChange,
  options,
  placeholder,
  invalid,
  disabled,
  id,
  className,
  icon,
  'aria-label': ariaLabel,
}: {
  value: string | undefined;
  onValueChange: (v: string) => void;
  options: SelectOption[];
  placeholder?: string;
  invalid?: boolean;
  disabled?: boolean;
  id?: string;
  className?: string;
  icon?: IconName;
  'aria-label'?: string;
}) {
  return (
    <S.Root value={value} onValueChange={onValueChange} disabled={disabled} dir="rtl">
      <S.Trigger
        id={id}
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        className={cn(
          inputBoxClass(disabled ? 'disabled' : invalid ? 'error' : 'default'),
          'cursor-pointer text-start font-semibold focus-visible:outline-3',
          className,
        )}
      >
        {icon && <Icon name={icon} className="text-muted" />}
        <span className="min-w-0 flex-1 truncate text-start data-[placeholder]:font-normal data-[placeholder]:text-muted">
          <S.Value placeholder={placeholder} />
        </span>
        <S.Icon>
          <Icon name="chevDown" size="s" />
        </S.Icon>
      </S.Trigger>
      <S.Portal>
        <S.Content
          position="popper"
          sideOffset={6}
          className="z-50 max-h-[min(360px,var(--radix-select-content-available-height))] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-[14px] border border-line bg-surface p-1.5 shadow-l"
        >
          <S.Viewport>
            {options.map((o) => (
              <S.Item
                key={o.value}
                value={o.value}
                textValue={o.textValue}
                className="flex h-[42px] cursor-pointer items-center gap-2.5 rounded-[10px] px-3 text-[14px] font-medium outline-none data-[highlighted]:bg-surface-2 data-[state=checked]:font-bold"
              >
                <S.ItemText>{o.label}</S.ItemText>
                <S.ItemIndicator className="ms-auto text-primary">
                  <Icon name="check" size="s" />
                </S.ItemIndicator>
              </S.Item>
            ))}
          </S.Viewport>
        </S.Content>
      </S.Portal>
    </S.Root>
  );
}

/* ---------------------------------------------------------------- segmented */

export function Segmented<V extends string>({
  value,
  onValueChange,
  options,
  'aria-label': ariaLabel,
  className,
}: {
  value: V;
  onValueChange: (v: V) => void;
  options: { value: V; label: ReactNode; icon?: IconName }[];
  'aria-label'?: string;
  className?: string;
}) {
  return (
    <R.Root
      dir="rtl"
      value={value}
      onValueChange={(v) => onValueChange(v as V)}
      aria-label={ariaLabel}
      className={cn('flex gap-1 rounded-[12px] bg-surface-2 p-1', className)}
    >
      {options.map((o) => (
        <R.Item
          key={o.value}
          value={o.value}
          className="flex h-10 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-[9px] px-2.5 text-[14px] font-semibold text-muted data-[state=checked]:bg-surface data-[state=checked]:text-ink data-[state=checked]:shadow-s"
        >
          {o.icon && <Icon name={o.icon} size="s" />}
          {o.label}
        </R.Item>
      ))}
    </R.Root>
  );
}

/* ---------------------------------------------------------------- switch / checkbox */

export function Switch({
  checked,
  onCheckedChange,
  label,
  id,
  disabled,
  spread,
}: {
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
  label: ReactNode;
  id?: string;
  disabled?: boolean;
  /** Label at the start and the switch at the far end of the row (mobile settings-style rows). */
  spread?: boolean;
}) {
  const auto = useId();
  const sid = id ?? auto;
  return (
    <span
      className={cn(
        'inline-flex min-h-11 items-center gap-2.5',
        spread && 'w-full flex-row-reverse justify-between',
      )}
    >
      <SW.Root
        id={sid}
        dir="rtl"
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        className="relative inline-block h-[26px] w-11 flex-none rounded-[13px] bg-sw-off data-[state=checked]:bg-primary disabled:opacity-50"
      >
        <SW.Thumb className="absolute start-[3px] top-[3px] block size-5 rounded-full bg-white shadow-s transition-[inset-inline-start] duration-150 data-[state=checked]:start-[21px]" />
      </SW.Root>
      <label htmlFor={sid} className="cursor-pointer text-[13px]">
        {label}
      </label>
    </span>
  );
}

export function Checkbox({
  checked,
  onCheckedChange,
  label,
  id,
}: {
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
  label: ReactNode;
  id?: string;
}) {
  const auto = useId();
  const cid = id ?? auto;
  return (
    <span className="inline-flex min-h-11 items-center gap-2.5">
      <C.Root
        id={cid}
        checked={checked}
        onCheckedChange={(v) => onCheckedChange(v === true)}
        className="grid size-[22px] flex-none place-items-center rounded-[7px] border-[1.5px] border-field bg-surface data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-on-primary"
      >
        <C.Indicator>
          <Icon name="check" className="size-3.5" strokeWidth={2.6} />
        </C.Indicator>
      </C.Root>
      <label htmlFor={cid} className="cursor-pointer text-[13px]">
        {label}
      </label>
    </span>
  );
}
