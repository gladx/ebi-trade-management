import { jalaaliMonthLength } from 'jalaali-js';
import { type ReactNode, useState } from 'react';

import {
  BASE_CURRENCY,
  currencyChoices,
  currencyIcon,
  currencyInfo,
  currencyLabel,
} from '../../shared/currencies';
import {
  amountInWords,
  amountToInput,
  applyDigits,
  formatAmountTyping,
  formatDate,
  formatMonth,
  isoToJalali,
  jalaliToISO,
  MAX_AMOUNT_MINOR,
  parseAmount,
  parseISODate,
  todayISO,
  toISODate,
} from '../../shared/format';
import { normalizeSearch } from '../../shared/text';
import { useAuthedMe } from '../lib/me';
import { useSettings } from '../lib/settings';
import { cn } from '../ui/cn';
import { numericClass } from '../ui/display';
import { inputBoxClass, NumberInput } from '../ui/form';
import { Icon, type IconName } from '../ui/Icon';
import { Popover } from '../ui/overlay';

const triggerClass = (invalid?: boolean, className?: string) =>
  cn(inputBoxClass(invalid ? 'error' : 'default'), 'w-full cursor-pointer text-start', className);

const listItem =
  'flex min-h-[42px] w-full items-center gap-2.5 rounded-[10px] px-3 py-1.5 text-start text-[14px] font-medium hover:bg-surface-2 aria-selected:bg-surface-2 aria-selected:font-bold';

function SearchBox({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <span className={inputBoxClass('default', 'mb-1.5 h-10 flex-none')}>
      <Icon name="search" size="s" className="text-muted" />
      <input
        // biome-ignore lint/a11y/noAutofocus: focus the filter when the picker opens
        autoFocus
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[14px] outline-none focus-visible:shadow-none focus-visible:outline-none"
      />
    </span>
  );
}

/* ---------------------------------------------------------------- one of a list (customer, supplier, invoice…) */

export type Option = {
  id: number;
  label: string;
  /** Small text after the label (a customer's code, an invoice's remaining amount). */
  hint?: ReactNode;
  /** Extra text the search matches. */
  keywords?: string;
  disabled?: boolean;
};

export function OptionPicker({
  id,
  options,
  value,
  onChange,
  invalid,
  disabled,
  placeholder,
  searchPlaceholder = 'جستجو',
  icon,
  clearable,
  className,
}: {
  id?: string;
  options: Option[];
  value: number | null | undefined;
  onChange: (id: number | null) => void;
  invalid?: boolean;
  disabled?: boolean;
  placeholder: string;
  searchPlaceholder?: string;
  icon?: IconName;
  /** Offer «هیچ‌کدام» to clear the choice (filters, an optional invoice). */
  clearable?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const selected = options.find((o) => o.id === value);
  const nq = normalizeSearch(q);
  const pickable = options.filter((o) => !o.disabled || o.id === value);
  const shown = nq
    ? pickable.filter((o) => normalizeSearch(`${o.label} ${o.keywords ?? ''}`).includes(nq))
    : pickable;

  const trigger = (
    <button
      id={id}
      type="button"
      disabled={disabled}
      aria-invalid={invalid || undefined}
      aria-haspopup="listbox"
      className={triggerClass(invalid, cn(disabled && 'cursor-default bg-surface-2', className))}
    >
      {icon && <Icon name={icon} className="text-muted" />}
      {selected ? (
        <>
          <span className="min-w-0 flex-1 truncate font-semibold">{selected.label}</span>
          {selected.hint && <span className="flex-none text-c text-muted">{selected.hint}</span>}
        </>
      ) : (
        <span className="min-w-0 flex-1 truncate text-muted">{placeholder}</span>
      )}
      {!disabled && <Icon name="chevDown" size="s" />}
    </button>
  );
  if (disabled) return trigger;
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setQ('');
      }}
      trigger={trigger}
      className="w-[var(--radix-popover-trigger-width)] min-w-[260px]"
    >
      {pickable.length > 6 && <SearchBox value={q} onChange={setQ} placeholder={searchPlaceholder} />}
      <div role="listbox" className="max-h-72 min-h-0 overflow-y-auto overscroll-contain">
        {clearable && !nq && (
          <button
            type="button"
            role="option"
            aria-selected={value == null}
            className={cn(listItem, 'text-muted')}
            onClick={() => {
              onChange(null);
              setOpen(false);
            }}
          >
            {clearable}
          </button>
        )}
        {shown.map((o) => (
          <button
            key={o.id}
            type="button"
            role="option"
            aria-selected={o.id === value}
            className={listItem}
            onClick={() => {
              onChange(o.id);
              setOpen(false);
            }}
          >
            <span className="min-w-0 flex-1 truncate">{o.label}</span>
            {o.hint && <span className="flex-none text-c text-muted">{o.hint}</span>}
          </button>
        ))}
        {shown.length === 0 && <p className="px-3 py-2 text-s text-muted">نتیجه‌ای پیدا نشد</p>}
      </div>
    </Popover>
  );
}

/* ---------------------------------------------------------------- currency */

export function CurrencyFlag({ code, className }: { code: string; className?: string }) {
  return (
    <span aria-hidden="true" className={cn('flex-none text-[18px] leading-none', className)}>
      {currencyIcon(code)}
    </span>
  );
}

/**
 * The organisation's active havaleh currencies (Settings → «ارزهای فعال»), in their order; `toman` adds
 * the toman first. A record's own currency stays pickable even if it is no longer active.
 */
export function CurrencyPicker({
  id,
  value,
  onChange,
  toman,
  invalid,
  disabled,
  clearable,
  className,
}: {
  id?: string;
  value: string | undefined;
  onChange: (code: string | undefined) => void;
  /** Offer the toman too (deposits, filters). */
  toman?: boolean;
  invalid?: boolean;
  disabled?: boolean;
  /** Offer «همهٔ ارزها» (filters). */
  clearable?: boolean;
  className?: string;
}) {
  const { org } = useAuthedMe();
  const [open, setOpen] = useState(false);
  const codes = currencyChoices(
    [...(toman ? [BASE_CURRENCY] : []), ...org.currencies],
    value ? [value] : [],
  ).filter((c) => currencyInfo(c));
  const trigger = (
    <button
      id={id}
      type="button"
      disabled={disabled}
      aria-label="ارز"
      aria-invalid={invalid || undefined}
      aria-haspopup="listbox"
      className={triggerClass(invalid, cn(disabled && 'cursor-default bg-surface-2', className))}
    >
      {value && <CurrencyFlag code={value} />}
      <span className={cn('min-w-0 flex-1 truncate', value ? 'font-bold' : 'text-muted')}>
        {value
          ? `${currencyLabel(value)} · ${currencyInfo(value)?.nameFa}`
          : clearable
            ? 'همهٔ ارزها'
            : 'ارز'}
      </span>
      {!disabled && <Icon name="chevDown" size="s" />}
    </button>
  );
  if (disabled) return trigger;
  return (
    <Popover open={open} onOpenChange={setOpen} trigger={trigger} className="w-64">
      <div role="listbox" aria-label="ارزها" className="max-h-80 min-h-0 overflow-y-auto overscroll-contain">
        {clearable && (
          <button
            type="button"
            role="option"
            aria-selected={!value}
            className={cn(listItem, 'text-muted')}
            onClick={() => {
              onChange(undefined);
              setOpen(false);
            }}
          >
            همهٔ ارزها
          </button>
        )}
        {codes.map((c) => (
          <button
            key={c}
            type="button"
            role="option"
            aria-selected={c === value}
            className={listItem}
            onClick={() => {
              onChange(c);
              setOpen(false);
            }}
          >
            <CurrencyFlag code={c} />
            <b className="w-12 flex-none text-start">
              <bdi>{currencyLabel(c)}</bdi>
            </b>
            <span className="truncate text-muted">{currencyInfo(c)?.nameFa}</span>
          </button>
        ))}
      </div>
    </Popover>
  );
}

/* ---------------------------------------------------------------- amount */

/**
 * A money box: grouped as it is typed, in the user's digits; tomans are whole, other currencies take their
 * decimals. The value is the text; `parseAmount(text, currency)` gives the minor units.
 *
 * Under it the amount reads back in words («سی و یک میلیون و نهصد هزار تومان»), so a missing or extra zero
 * shows before saving. While it is being typed in, «+۰۰۰» beside the number multiplies it by a thousand:
 * type «۳۱۹», tap twice, get ۳۱۹٬۰۰۰٬۰۰۰. The button keeps the focus (and the phone's keyboard) in the box.
 */
export function AmountInput({
  id,
  value,
  onChange,
  currency,
  invalid,
  disabled,
  placeholder = '0',
  suffix,
  words = true,
}: {
  id?: string;
  value: string;
  onChange: (text: string) => void;
  currency: string;
  invalid?: boolean;
  disabled?: boolean;
  placeholder?: string;
  /** After the number: the unit («تومان», «CNY»). */
  suffix?: ReactNode;
  /** Read the amount back in words under the box. */
  words?: boolean;
}) {
  const s = useSettings();
  const [typing, setTyping] = useState(false);
  const minor = value.trim() ? parseAmount(value, currency) : null;
  const thousandfold = minor ? minor * 1000 : null;
  const canMultiply = !disabled && !!thousandfold && thousandfold <= MAX_AMOUNT_MINOR;

  function multiply() {
    if (!canMultiply) return;
    onChange(amountToInput(thousandfold!, currency, s));
  }

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <NumberInput
        id={id}
        value={value}
        invalid={invalid}
        disabled={disabled}
        placeholder={applyDigits(placeholder, s)}
        onChange={(e) => onChange(formatAmountTyping(e.target.value, currency, s))}
        onFocus={() => setTyping(true)}
        onBlur={() => setTyping(false)}
        trailing={
          <>
            {typing && canMultiply && (
              <button
                type="button"
                tabIndex={-1}
                aria-label="سه صفر اضافه کن (ضرب در هزار)"
                title="سه صفر اضافه کن (ضرب در هزار)"
                // Keep the focus in the box, so the phone's keyboard stays open.
                onPointerDown={(e) => e.preventDefault()}
                onClick={multiply}
                className={cn(
                  'flex h-8 flex-none items-center rounded-[8px] bg-primary-soft px-2 text-[13px] font-bold text-primary-ink',
                  'hover:brightness-[.97] active:brightness-95',
                  numericClass(s),
                )}
              >
                <bdi dir="ltr">{applyDigits('+000', s)}</bdi>
              </button>
            )}
            <span className="flex-none text-c font-semibold text-muted">
              {suffix ?? currencyLabel(currency)}
            </span>
          </>
        }
        onKeyDown={(e) => {
          // A keyboard shortcut for the same: «*» (or «k») multiplies by a thousand.
          if (e.key === '*' || e.key.toLowerCase() === 'k') {
            e.preventDefault();
            multiply();
          }
        }}
      />
      {words && minor ? (
        <span className="ps-1 text-[12px] leading-[1.6] text-muted" aria-live="polite">
          {amountInWords(minor, currency)}
        </span>
      ) : null}
    </div>
  );
}

/** Minor units as the text an AmountInput holds («» for zero or nothing). */
export function useAmountText() {
  const s = useSettings();
  return {
    toText: (minor: number | null | undefined, currency: string) =>
      minor ? amountToInput(minor, currency, s) : '',
    toMinor: (text: string, currency: string) => (text.trim() ? parseAmount(text, currency) : null),
  };
}

/* ---------------------------------------------------------------- date (Jalali or Gregorian) */

const FA_WEEK = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];
const EN_WEEK = ['Sa', 'Su', 'Mo', 'Tu', 'We', 'Th', 'Fr'];

function gregorianMonthLength(y: number, m: number) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Saturday-first month grid in the user's calendar. Values are ISO dates. */
export function Calendar({
  value,
  onChange,
  max,
}: {
  value: string | undefined;
  onChange: (iso: string) => void;
  max?: string;
}) {
  const s = useSettings();
  const jalali = s.calendar === 'jalali';
  const anchor = value ?? todayISO();
  const [view, setView] = useState(() => {
    const d = jalali ? isoToJalali(anchor) : parseISODate(anchor);
    return { y: d.y, m: d.m };
  });
  const toIso = (d: number) =>
    jalali ? jalaliToISO({ y: view.y, m: view.m, d }) : toISODate({ y: view.y, m: view.m, d });
  const len = jalali ? jalaaliMonthLength(view.y, view.m) : gregorianMonthLength(view.y, view.m);
  const { y, m, d } = parseISODate(toIso(1));
  const lead = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 1) % 7; // Saturday = 0
  const today = todayISO();
  const step = (delta: number) =>
    setView((v) => {
      const mm = v.m + delta;
      return mm < 1 ? { y: v.y - 1, m: 12 } : mm > 12 ? { y: v.y + 1, m: 1 } : { y: v.y, m: mm };
    });

  return (
    <div className="w-[300px] p-1.5">
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          aria-label="ماه قبل"
          onClick={() => step(-1)}
          className="grid size-9 place-items-center rounded-[10px] text-primary hover:bg-primary-soft"
        >
          <Icon name="chevRight" />
        </button>
        <b className="text-[14px]">{formatMonth(view.y, view.m, s)}</b>
        <button
          type="button"
          aria-label="ماه بعد"
          onClick={() => step(1)}
          className="grid size-9 place-items-center rounded-[10px] text-primary hover:bg-primary-soft"
        >
          <Icon name="chevLeft" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {(jalali ? FA_WEEK : EN_WEEK).map((w) => (
          <span key={w} className="text-c text-muted" aria-hidden="true">
            {w}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`l${i}`} />
        ))}
        {Array.from({ length: len }, (_, i) => {
          const iso = toIso(i + 1);
          const selected = iso === value;
          const off = !!max && iso > max;
          return (
            <button
              key={iso}
              type="button"
              disabled={off}
              aria-pressed={selected}
              aria-label={formatDate(iso, s)}
              onClick={() => onChange(iso)}
              className={cn(
                'grid h-9 place-items-center rounded-[10px] text-[14px] font-medium hover:bg-surface-2 disabled:opacity-35',
                numericClass(s),
                iso === today && 'text-primary ring-1 ring-primary ring-inset',
                selected && 'bg-primary text-on-primary hover:bg-primary',
              )}
            >
              {applyDigits(String(i + 1), s)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function DatePicker({
  id,
  value,
  onChange,
  invalid,
  placeholder = 'تاریخ',
  clearable,
  future,
  className,
}: {
  id?: string;
  value: string | undefined;
  onChange: (iso: string | undefined) => void;
  invalid?: boolean;
  placeholder?: string;
  /** Offer «پاک کردن» (period filters). */
  clearable?: boolean;
  /** Allow days after today. */
  future?: boolean;
  className?: string;
}) {
  const s = useSettings();
  const [open, setOpen] = useState(false);
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      trigger={
        <button
          id={id}
          type="button"
          aria-label={value ? `${placeholder}: ${formatDate(value, s)}` : placeholder}
          aria-invalid={invalid || undefined}
          className={triggerClass(invalid, className)}
        >
          <Icon name="calendar" className="text-muted" />
          <span className={cn('min-w-0 flex-1 truncate', value ? 'font-semibold' : 'text-muted')}>
            {value ? formatDate(value, s) : placeholder}
          </span>
        </button>
      }
    >
      <Calendar
        value={value}
        max={future ? undefined : todayISO()}
        onChange={(iso) => {
          onChange(iso);
          setOpen(false);
        }}
      />
      {clearable && value && (
        <button
          type="button"
          className="mx-1.5 mb-1 h-9 rounded-[10px] text-s font-semibold text-primary hover:bg-primary-soft"
          onClick={() => {
            onChange(undefined);
            setOpen(false);
          }}
        >
          پاک کردن تاریخ
        </button>
      )}
    </Popover>
  );
}
