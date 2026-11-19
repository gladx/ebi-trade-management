import type { ReactNode } from 'react';

import { balanceRows, type Balances } from '../../shared/balance';
import { balanceWord } from '../../shared/copy';
import { currencyLabel } from '../../shared/currencies';
import { formatAmount, formatNumber, type SignMode } from '../../shared/format';
import { useSettings } from '../lib/settings';
import { Button } from '../ui/Button';
import { cn } from '../ui/cn';
import { EmptyState, ErrorState, numericClass, Skeleton } from '../ui/display';
import { Icon, type IconName } from '../ui/Icon';
import { Menu, type MenuItem } from '../ui/overlay';

/* ---------------------------------------------------------------- money */

/**
 * An amount with its code after it, LTR-isolated. Neutral ink by default; `tone="balance"` colours a
 * customer balance (credit green, debt red) and always pairs it with the word, never colour alone.
 */
export function Money({
  minor,
  currency,
  sign = 'none',
  tone = 'ink',
  code = true,
  bold = true,
  className,
}: {
  minor: number;
  currency: string;
  sign?: SignMode;
  tone?: 'ink' | 'muted' | 'pos' | 'neg' | 'balance';
  code?: boolean;
  bold?: boolean;
  className?: string;
}) {
  const s = useSettings();
  const t = tone === 'balance' ? (minor > 0 ? 'pos' : minor < 0 ? 'neg' : 'muted') : tone;
  return (
    <span
      dir="ltr"
      className={cn(
        'inline-flex items-baseline gap-1 whitespace-nowrap [unicode-bidi:isolate]',
        bold && 'font-bold',
        numericClass(s),
        t === 'pos' && 'text-pos',
        t === 'neg' && 'text-neg',
        t === 'muted' && 'text-muted',
        className,
      )}
    >
      <span>{formatAmount(minor, currency, s, sign)}</span>
      {code && (
        <span className="text-[.72em] font-medium tracking-[.04em] text-muted">
          {currencyLabel(currency)}
        </span>
      )}
    </span>
  );
}

/** A customer's balances, one chip per currency: «بستانکار ۵٬۴۵۰٬۰۰۰ IRT». */
export function BalanceChips({ balances, className }: { balances: Balances; className?: string }) {
  const rows = balanceRows(balances);
  if (rows.length === 0) {
    return (
      <span className={cn('inline-flex items-center gap-1 text-s text-muted', className)}>
        <Icon name="check" size="s" />
        تسویه
      </span>
    );
  }
  return (
    <span className={cn('flex flex-wrap gap-1.5', className)}>
      {rows.map((r) => (
        <span
          key={r.currency}
          className={cn(
            'inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[12.5px] font-semibold',
            r.minor > 0 ? 'border-pos-line bg-pos-bg text-pos' : 'border-neg-line bg-neg-bg text-neg',
          )}
        >
          <Icon name={r.minor > 0 ? 'up' : 'down'} className="size-3.5" strokeWidth={2.2} />
          {balanceWord(r.minor)}
          <Money
            minor={Math.abs(r.minor)}
            currency={r.currency}
            className="text-[12.5px] text-current [&>span:last-child]:text-current [&>span:last-child]:opacity-80"
          />
        </span>
      ))}
    </span>
  );
}

/** «جمع» line under a list: one amount per currency. */
export function Sums({ sums, label = 'جمع' }: { sums: Record<string, number>; label?: string }) {
  const rows = balanceRows(sums);
  if (rows.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-s">
      <span className="text-muted">{label}:</span>
      {rows.map((r) => (
        <Money key={r.currency} minor={r.minor} currency={r.currency} />
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- table */

export type Column<T> = {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** Classes of the desktop cell and header. */
  className?: string;
  /**
   * Where it goes in the phone card: its title, the value facing it, a line under them (the default), the
   * card's bottom-left corner (the date), or nowhere.
   */
  mobile?: 'title' | 'side' | 'meta' | 'date' | 'hide';
  /**
   * Stands for the header in the phone card: the value follows the icon, and the header is only read out
   * (and shown on hover). Without an icon a line shows the bare value (a status chip says what it is).
   */
  icon?: IconName;
  /** Show the header's text beside the icon too, where the icon alone would be ambiguous («مانده»). */
  labelled?: boolean;
};

/** One value of a phone card: its icon, the header for screen readers (and as text when `labelled`). */
function CardValue<T>({ column: c, row }: { column: Column<T>; row: T }) {
  const value = c.cell(row);
  // Nothing to show (no receipts): no line, not even its header for screen readers.
  if (value == null || value === false) return null;
  return (
    <div
      className="flex min-w-0 items-center gap-1.5"
      title={typeof c.header === 'string' ? c.header : undefined}
    >
      <dt className={cn('flex flex-none items-center gap-1 text-muted', !c.labelled && 'contents')}>
        {c.icon && <Icon name={c.icon} size="s" />}
        <span className={c.labelled ? undefined : 'sr-only'}>{c.header}</span>
      </dt>
      <dd className="min-w-0">{value}</dd>
    </div>
  );
}

/**
 * Rows as a table from 1024px and as cards below. Rows open on a click (`onRowClick`) and carry a «⋯» menu
 * (`actions`); loading, error and empty states are drawn here so every list behaves alike.
 */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
  actions,
  loading,
  error,
  onRetry,
  empty,
  rowClassName,
}: {
  columns: Column<T>[];
  rows: T[] | undefined;
  rowKey: (row: T) => string | number;
  onRowClick?: (row: T) => void;
  actions?: (row: T) => MenuItem[];
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
  empty: { icon: IconName; title: string; hint?: string; action?: ReactNode };
  rowClassName?: (row: T) => string | undefined;
}) {
  if (error) return <ErrorState onRetry={onRetry} />;
  if (loading || !rows) {
    return (
      <div className="flex flex-col gap-2" aria-busy="true">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-14 rounded-[12px]" />
        ))}
      </div>
    );
  }
  if (rows.length === 0) {
    return (
      <EmptyState icon={empty.icon} title={empty.title} actions={empty.action}>
        {empty.hint}
      </EmptyState>
    );
  }
  const menu = (row: T) => {
    const items = actions?.(row) ?? [];
    if (items.length === 0) return null;
    return (
      <Menu
        items={items}
        trigger={
          <button
            type="button"
            aria-label="عملیات"
            onClick={(e) => e.stopPropagation()}
            className="grid size-9 place-items-center rounded-[10px] text-muted hover:bg-surface-2 hover:text-ink"
          >
            <Icon name="moreV" />
          </button>
        }
      />
    );
  };
  const title = columns.find((c) => c.mobile === 'title');
  const side = columns.find((c) => c.mobile === 'side');
  const metas = columns.filter((c) => (c.mobile ?? 'meta') === 'meta');
  const date = columns.find((c) => c.mobile === 'date');

  return (
    <>
      <div className="hidden overflow-x-auto rounded-[14px] border border-line bg-surface lg:block">
        <table className="w-full border-collapse text-[14px]">
          <thead>
            <tr className="border-b border-line bg-surface-2 text-start">
              {columns.map((c) => (
                <th
                  key={c.key}
                  className={cn(
                    'px-3.5 py-2.5 text-start text-[12.5px] font-semibold whitespace-nowrap text-muted',
                    c.className,
                  )}
                >
                  {c.header}
                </th>
              ))}
              {actions && <th className="w-12" />}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={cn(
                  'border-b border-line last:border-b-0',
                  onRowClick && 'cursor-pointer hover:bg-surface-2',
                  rowClassName?.(row),
                )}
              >
                {columns.map((c) => (
                  <td key={c.key} className={cn('px-3.5 py-2.5 align-middle', c.className)}>
                    {c.cell(row)}
                  </td>
                ))}
                {actions && <td className="px-1.5 py-1 text-end">{menu(row)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="flex flex-col gap-2 lg:hidden">
        {rows.map((row) => (
          <li
            key={rowKey(row)}
            className={cn('rounded-[14px] border border-line bg-surface', rowClassName?.(row))}
          >
            {/* biome-ignore lint/a11y/noStaticElementInteractions: the card opens its record; the same action is in its menu */}
            {/* biome-ignore lint/a11y/useKeyWithClickEvents: keyboard users reach it through the menu */}
            <div
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={cn('flex flex-col gap-1.5 px-3.5 py-3', onRowClick && 'cursor-pointer')}
            >
              <div className="flex items-start gap-2">
                <div className="flex min-w-0 flex-1 items-center gap-1.5 font-semibold">
                  {title?.icon && <Icon name={title.icon} size="s" className="flex-none text-muted" />}
                  {title?.cell(row)}
                </div>
                {side && <div className="flex-none">{side.cell(row)}</div>}
                {actions && <div className="-my-1.5 -me-2 flex-none">{menu(row)}</div>}
              </div>
              {(metas.length > 0 || date) && (
                // The values flow from the start; the date sits in the bottom-left corner.
                <dl className="flex items-end gap-3 text-s">
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1">
                    {metas.map((c) => (
                      <CardValue key={c.key} column={c} row={row} />
                    ))}
                  </div>
                  {date && (
                    <div className="flex-none text-muted">
                      <CardValue column={date} row={row} />
                    </div>
                  )}
                </dl>
              )}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

/** «نمایش ۱۰۰ از ۲۴۰» with a «بیشتر» button, for lists that load in steps. */
export function LoadMore({
  shown,
  total,
  onMore,
  loading,
}: {
  shown: number;
  total: number;
  onMore: () => void;
  loading?: boolean;
}) {
  const s = useSettings();
  if (shown >= total) return null;
  return (
    <div className="flex items-center justify-center gap-3 text-s text-muted">
      <span>
        نمایش {formatNumber(shown, s)} از {formatNumber(total, s)}
      </span>
      <Button variant="tonal" size="sm" loading={loading} onClick={onMore}>
        بیشتر
      </Button>
    </div>
  );
}

/** A bordered box with a heading, for the parts of a page. */
export function Panel({
  title,
  action,
  children,
  className,
}: {
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn('flex flex-col gap-3 rounded-[16px] border border-line bg-surface p-4', className)}
    >
      {(title || action) && (
        <div className="flex min-h-9 items-center justify-between gap-3">
          <h2 className="text-h3">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
