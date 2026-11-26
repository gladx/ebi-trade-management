import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { Link } from 'react-router';

import type { Deposit, Havaleh, Invoice, Payout } from '../../shared/api-types';
import { HAVALEH_STATUS_LABELS, INVOICE_STATUS_LABELS, invoiceStatus } from '../../shared/balance';
import { BASE_CURRENCY } from '../../shared/currencies';
import { applyDigits, formatDate, formatNumber } from '../../shared/format';
import type { Section } from '../../shared/permissions';
import type { ListQuery } from '../../shared/schemas';
import { Toolbar } from '../app/Shell';
import { api, errorMessage } from '../lib/api';
import { useCan, useEditLocked } from '../lib/me';
import { type RecordKind, useDeleteRecord, useLookup, useRecords, useRestoreRecord } from '../lib/queries';
import { useSettings } from '../lib/settings';
import { Button } from '../ui/Button';
import { cn } from '../ui/cn';
import { Badge, FilterChip } from '../ui/display';
import { Select, TextInput } from '../ui/form';
import { Icon, type IconName } from '../ui/Icon';
import { ConfirmDialog, type MenuItem } from '../ui/overlay';
import { toast, toastError } from '../ui/toast';
import { DepositForm, HavalehForm, InvoiceForm, PayoutForm } from './forms';
import { CurrencyPicker, DatePicker, OptionPicker } from './pickers';
import { type Column, DataTable, LoadMore, Money, Sums } from './table';

type Row = { id: number; createdAt: string; deletedAt: string | null; attachmentCount: number };
type FormState<T> = { record: T | null } | null;

const PAGE = 100;

/** The customer's name linking to their page, with their code. */
function CustomerCell({ row }: { row: { customerId: number; customerName: string; customerCode: string } }) {
  const can = useCan();
  const s = useSettings();
  const name = <span className="font-semibold">{row.customerName}</span>;
  return (
    <span className="flex min-w-0 items-baseline gap-1.5">
      {can('customers') ? (
        <Link
          to={`/customers/${row.customerId}`}
          onClick={(e) => e.stopPropagation()}
          className="truncate text-ink hover:text-primary"
        >
          {name}
        </Link>
      ) : (
        <span className="truncate">{name}</span>
      )}
      <span className="flex-none text-c text-muted">{applyDigits(row.customerCode, s)}</span>
    </span>
  );
}

function DateCell({ iso }: { iso: string }) {
  const s = useSettings();
  return <span className="whitespace-nowrap">{formatDate(iso, s)}</span>;
}

function Code({ children }: { children: string | null }) {
  const s = useSettings();
  if (!children) return <span className="text-muted">—</span>;
  return (
    <span dir="ltr" className="[unicode-bidi:isolate]">
      {applyDigits(children, s)}
    </span>
  );
}

/** A paperclip with the number of receipts, when there are any. */
function Clip({ count }: { count: number }) {
  const s = useSettings();
  if (count === 0) return null;
  return (
    <span
      className="inline-flex items-center gap-0.5 rounded-full bg-surface-2 px-1.5 text-c font-semibold text-muted"
      title={`${count} رسید پیوست دارد`}
    >
      <Icon name="paperclip" size="s" />
      {applyDigits(String(count), s)}
      <span className="sr-only"> رسید</span>
    </span>
  );
}

/** A speech bubble with the number of comments, when there are any. */
function CommentBadge({ count }: { count: number }) {
  const s = useSettings();
  return (
    <span
      className="inline-flex items-center gap-0.5 rounded-full bg-primary-soft px-1.5 text-c font-semibold text-primary-ink"
      title={`${count} کامنت`}
    >
      <Icon name="chat" size="s" />
      {applyDigits(String(count), s)}
      <span className="sr-only"> کامنت</span>
    </span>
  );
}

type ListProps<K extends RecordKind, T extends Row> = {
  kind: K;
  section: Section;
  /** «واریزی», «حواله»… */
  noun: string;
  icon: IconName;
  /** The list is a customer's own: no customer column or filter, new records are theirs. */
  customerId?: number;
  columns: Column<T>[];
  /** How the record is named in the delete question. */
  describe: (row: T) => ReactNode;
  statuses?: { value: string; label: string }[];
  supplierFilter?: boolean;
  /** Offer the «صراف» filter (deposits, havalehs). */
  exchangerFilter?: boolean;
  /** The toman joins the currency filter (deposits). */
  toman?: boolean;
  sumLabel?: string;
  renderForm: (state: { record: T | null; customerId?: number; onClose: () => void }) => ReactNode;
  /** Extra «⋯» items of a live row (an invoice's «ثبت پرداخت»). */
  extraActions?: (row: T) => MenuItem[];
  /** Rendered beside the list's own dialogs (the payout form an invoice opens). */
  children?: ReactNode;
};

/**
 * One kind of money record as a filterable list: search, customer, period, currency and status filters,
 * the sum of what is shown, a «ثبت» button, and edit / delete / restore for those whose role allows.
 */
function RecordList<K extends RecordKind, T extends Row>({
  kind,
  section,
  noun,
  icon,
  customerId,
  columns,
  describe,
  statuses,
  supplierFilter,
  exchangerFilter,
  toman,
  sumLabel,
  renderForm,
  extraActions,
  children,
}: ListProps<K, T>) {
  const can = useCan();
  const lookup = useLookup();
  const [q, setQ] = useState('');
  const [customer, setCustomer] = useState<number | null>(null);
  const [supplier, setSupplier] = useState<number | null>(null);
  const [exchanger, setExchanger] = useState<number | null>(null);
  const [currency, setCurrency] = useState<string | undefined>();
  const [status, setStatus] = useState('all');
  const [from, setFrom] = useState<string | undefined>();
  const [to, setTo] = useState<string | undefined>();
  const [deleted, setDeleted] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [form, setForm] = useState<FormState<T>>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const s = useSettings();
  const [removing, setRemoving] = useState<T | null>(null);

  const params: ListQuery = {
    customerId: customerId ?? customer ?? undefined,
    supplierId: supplier ?? undefined,
    exchangerId: exchanger ?? undefined,
    currency,
    status: status === 'all' ? undefined : status,
    from,
    to,
    q: q.trim() || undefined,
    deleted: deleted ? '1' : undefined,
    limit,
  };
  const list = useRecords(kind, params);
  const remove = useDeleteRecord(kind);
  const restore = useRestoreRecord(kind);
  const rows = list.data?.items as T[] | undefined;
  /** Filters set besides the search box, counted on the «فیلترها» button. */
  const activeFilters = [
    customer,
    supplier,
    exchanger,
    currency,
    params.status,
    from,
    to,
    deleted || null,
  ].filter((v) => v != null).length;
  const clearFilters = () => {
    setCustomer(null);
    setSupplier(null);
    setExchanger(null);
    setCurrency(undefined);
    setStatus('all');
    setFrom(undefined);
    setTo(undefined);
    setDeleted(false);
  };
  const filtered = !!(
    params.q ||
    customer ||
    supplier ||
    exchanger ||
    currency ||
    params.status ||
    from ||
    to
  );
  const canEdit = can(section, 'edit');
  const canDelete = can(section, 'delete');
  const locked = useEditLocked();

  // Past the role's edit window a record can only be looked at.
  const actions = (row: T): MenuItem[] =>
    row.deletedAt
      ? canDelete && !locked(row.createdAt)
        ? [
            {
              label: 'بازیابی',
              icon: 'undo',
              onSelect: () =>
                restore.mutate(row.id, {
                  onSuccess: () => toast({ message: `${noun} بازیابی شد`, icon: 'undo' }),
                  onError: (err) => toastError(errorMessage(err)),
                }),
            },
          ]
        : []
      : [
          ...(extraActions?.(row) ?? []),
          {
            label: canEdit && !locked(row.createdAt) ? 'ویرایش' : 'مشاهده',
            icon: canEdit && !locked(row.createdAt) ? 'edit' : 'eye',
            onSelect: () => setForm({ record: row }),
          },
          ...(canDelete && !locked(row.createdAt)
            ? [{ label: 'حذف', icon: 'trash' as const, danger: true, onSelect: () => setRemoving(row) }]
            : []),
        ];

  return (
    <div className="flex flex-col gap-3">
      {/* Search and «ثبت» always; the other filters fold away behind «فیلترها». */}
      <div className="flex items-center gap-2">
        <TextInput
          icon="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="جستجو…"
          aria-label={`جستجو در ${noun}‌ها`}
          boxClassName="h-11 min-w-0 flex-1 lg:max-w-80 lg:flex-none lg:w-72"
        />
        <Button
          variant={filtersOpen || activeFilters > 0 ? 'tonal' : 'outline'}
          icon="filter"
          aria-expanded={filtersOpen}
          onClick={() => setFiltersOpen((o) => !o)}
          className="flex-none px-3"
        >
          <span className="max-sm:sr-only">فیلترها</span>
          {activeFilters > 0 && (
            <span className="grid size-5 place-items-center rounded-full bg-primary text-[11px] font-bold text-on-primary">
              {formatNumber(activeFilters, s)}
            </span>
          )}
        </Button>
        {canEdit && (
          <Button icon="plus" className="flex-none px-3 lg:ms-auto" onClick={() => setForm({ record: null })}>
            ثبت <span className="max-sm:sr-only">{noun}</span>
          </Button>
        )}
      </div>
      {filtersOpen && (
        <Toolbar>
          {!customerId && (
            <OptionPicker
              options={(lookup.data?.customers ?? []).map((c) => ({
                id: c.id,
                label: c.name,
                hint: c.code,
                keywords: c.code,
              }))}
              value={customer}
              onChange={setCustomer}
              placeholder="همهٔ مشتریان"
              clearable="همهٔ مشتریان"
              searchPlaceholder="نام یا کد مشتری"
              className="h-11 lg:w-52"
            />
          )}
          {supplierFilter && (
            <OptionPicker
              options={(lookup.data?.suppliers ?? []).map((sp) => ({ id: sp.id, label: sp.name }))}
              value={supplier}
              onChange={setSupplier}
              placeholder="همهٔ فروشندگان"
              clearable="همهٔ فروشندگان"
              searchPlaceholder="نام فروشنده"
              className="h-11 lg:w-48"
            />
          )}
          {exchangerFilter && (
            <OptionPicker
              options={(lookup.data?.exchangers ?? []).map((e) => ({ id: e.id, label: e.name }))}
              value={exchanger}
              onChange={setExchanger}
              placeholder="همهٔ صرافان"
              clearable="همهٔ صرافان"
              searchPlaceholder="نام صراف"
              className="h-11 lg:w-48"
            />
          )}
          <CurrencyPicker
            value={currency}
            onChange={setCurrency}
            toman={toman}
            clearable
            className="h-11 lg:w-44"
          />
          {statuses && (
            <Select
              aria-label="وضعیت"
              value={status}
              onValueChange={setStatus}
              options={[{ value: 'all', label: 'همهٔ وضعیت‌ها' }, ...statuses]}
              className="h-11 lg:w-44"
            />
          )}
          <DatePicker
            value={from}
            onChange={setFrom}
            placeholder="از تاریخ"
            clearable
            className="h-11 lg:w-40"
          />
          <DatePicker value={to} onChange={setTo} placeholder="تا تاریخ" clearable className="h-11 lg:w-40" />
          {canDelete && (
            <FilterChip on={deleted} onClick={() => setDeleted((d) => !d)} className="h-11 justify-center">
              حذف‌شده‌ها
            </FilterChip>
          )}
          {activeFilters > 0 && (
            <Button variant="ghost" icon="x" className="h-11" onClick={clearFilters}>
              پاک کردن فیلترها
            </Button>
          )}
        </Toolbar>
      )}

      {list.data && list.data.total > 0 && !deleted && <Sums sums={list.data.sums} label={sumLabel} />}

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        loading={list.isPending}
        error={list.isError}
        onRetry={() => list.refetch()}
        onRowClick={(row) => !row.deletedAt && setForm({ record: row })}
        actions={actions}
        rowClassName={(row) => (row.deletedAt ? 'opacity-60' : undefined)}
        empty={
          deleted
            ? { icon: 'trash', title: `${noun} حذف‌شده‌ای نیست` }
            : filtered
              ? { icon: 'search', title: 'نتیجه‌ای پیدا نشد', hint: 'فیلترها را تغییر دهید.' }
              : {
                  icon,
                  title: `هنوز ${noun}ی ثبت نشده است`,
                  action: canEdit && (
                    <Button icon="plus" onClick={() => setForm({ record: null })}>
                      ثبت {noun}
                    </Button>
                  ),
                }
        }
      />
      <LoadMore
        shown={rows?.length ?? 0}
        total={list.data?.total ?? 0}
        loading={list.isFetching}
        onMore={() => setLimit((l) => l + PAGE)}
      />

      {form && renderForm({ record: form.record, customerId, onClose: () => setForm(null) })}
      {children}
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        icon="trash"
        tone="neg"
        title={`این ${noun} حذف شود؟`}
        description="از مانده‌ها و صورتحساب‌ها کنار می‌رود. از «حذف‌شده‌ها» قابل بازیابی است و در لاگ فعالیت می‌ماند."
        actions={
          <>
            <Button
              variant="danger"
              loading={remove.isPending}
              onClick={() =>
                removing &&
                remove.mutate(removing.id, {
                  onSuccess: () => {
                    toast({ message: `${noun} حذف شد`, icon: 'trash' });
                    setRemoving(null);
                  },
                  onError: (err) => {
                    toastError(errorMessage(err));
                    setRemoving(null);
                  },
                })
              }
            >
              حذف
            </Button>
            <Button variant="ghost" onClick={() => setRemoving(null)}>
              انصراف
            </Button>
          </>
        }
      >
        {removing && (
          <div className="rounded-[12px] bg-surface-2 px-3.5 py-2.5 text-s">{describe(removing)}</div>
        )}
      </ConfirmDialog>
    </div>
  );
}

const withCustomer = <T extends { customerId: number; customerName: string; customerCode: string }>(
  customerId: number | undefined,
  columns: Column<T>[],
): Column<T>[] =>
  customerId
    ? columns
    : [
        {
          key: 'customer',
          header: 'مشتری',
          mobile: 'title',
          cell: (row) => <CustomerCell row={row} />,
        },
        ...columns,
      ];

/* ---------------------------------------------------------------- deposits */

export function DepositList({ customerId }: { customerId?: number }) {
  const columns: Column<Deposit>[] = withCustomer(customerId, [
    {
      key: 'date',
      header: 'تاریخ',
      mobile: 'date',
      icon: 'calendar',
      cell: (d) => <DateCell iso={d.occurredOn} />,
    },
    {
      key: 'code',
      header: 'کد پیگیری',
      mobile: customerId ? 'title' : 'meta',
      icon: 'hash',
      cell: (d) => <Code>{d.trackingCode}</Code>,
    },
    {
      key: 'amount',
      header: 'مبلغ',
      mobile: 'side',
      cell: (d) => (
        <span className="inline-flex items-center gap-2">
          <Money minor={d.amountMinor} currency={d.currency} />
          {d.currency !== BASE_CURRENCY && (
            <Badge kind="info" icon={false}>
              نقدی
            </Badge>
          )}
        </span>
      ),
    },
    {
      key: 'exchanger',
      header: 'صراف',
      mobile: 'hide',
      icon: 'wallet',
      cell: (d) => <Muted>{d.exchangerName}</Muted>,
    },
    { key: 'note', header: 'یادداشت', mobile: 'hide', cell: (d) => <Note text={d.note} /> },
    { key: 'clip', header: 'رسید', cell: (d) => d.attachmentCount > 0 && <Clip count={d.attachmentCount} /> },
    {
      key: 'comments',
      header: 'کامنت',
      cell: (d) => d.commentCount > 0 && <CommentBadge count={d.commentCount} />,
    },
    { key: 'by', header: 'ثبت‌کننده', mobile: 'hide', cell: (d) => <Muted>{d.createdByName}</Muted> },
  ]);
  return (
    <RecordList
      kind="deposits"
      section="deposits"
      noun="واریزی"
      icon="down"
      toman
      exchangerFilter
      customerId={customerId}
      columns={columns}
      describe={(d) => (
        <>
          <Money minor={d.amountMinor} currency={d.currency} /> · {d.customerName}
        </>
      )}
      renderForm={(p) => <DepositForm {...p} />}
    />
  );
}

/* ---------------------------------------------------------------- havalehs */

export function HavalehList({ customerId }: { customerId?: number }) {
  const s = useSettings();
  const columns: Column<Havaleh>[] = withCustomer(customerId, [
    {
      key: 'seq',
      header: 'حواله',
      mobile: customerId ? 'title' : 'meta',
      cell: (h) => <span className="whitespace-nowrap">حوالهٔ {applyDigits(String(h.seq), s)}</span>,
    },
    {
      key: 'date',
      header: 'تاریخ',
      mobile: 'date',
      icon: 'calendar',
      cell: (h) => <DateCell iso={h.occurredOn} />,
    },
    {
      key: 'amount',
      header: 'مبلغ ارزی',
      mobile: 'side',
      cell: (h) =>
        h.amountMinor > 0 ? <Money minor={h.amountMinor} currency={h.currency} /> : <Muted>—</Muted>,
    },
    {
      key: 'rate',
      header: 'نرخ',
      icon: 'swap',
      cell: (h) =>
        h.rateRials ? <Money minor={h.rateRials} currency={BASE_CURRENCY} bold={false} /> : <Muted>—</Muted>,
    },
    {
      key: 'base',
      header: 'معادل تومان',
      icon: 'wallet',
      cell: (h) =>
        h.baseAmountMinor > 0 ? (
          <Money minor={h.baseAmountMinor} currency={BASE_CURRENCY} />
        ) : (
          <Muted>—</Muted>
        ),
    },
    {
      key: 'status',
      header: 'وضعیت',
      cell: (h) => (
        <span
          className={cn(
            'inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[12px] font-semibold',
            h.status === 'closed' ? 'bg-pos-bg text-pos' : 'bg-warn-bg text-warn',
          )}
        >
          <Icon name={h.status === 'closed' ? 'check' : 'clock'} className="size-3.5" strokeWidth={2.2} />
          {HAVALEH_STATUS_LABELS[h.status]}
        </span>
      ),
    },
    {
      key: 'exchanger',
      header: 'صراف',
      mobile: 'hide',
      icon: 'wallet',
      cell: (h) => <Muted>{h.exchangerName}</Muted>,
    },
    { key: 'clip', header: 'رسید', cell: (h) => h.attachmentCount > 0 && <Clip count={h.attachmentCount} /> },
    {
      key: 'comments',
      header: 'کامنت',
      cell: (h) => h.commentCount > 0 && <CommentBadge count={h.commentCount} />,
    },
  ]);
  return (
    <RecordList
      kind="havalehs"
      section="havalehs"
      noun="حواله"
      icon="swap"
      exchangerFilter
      customerId={customerId}
      columns={columns}
      statuses={[
        { value: 'closed', label: 'بسته‌شده' },
        { value: 'open', label: 'باز' },
      ]}
      describe={(h) => (
        <>
          حوالهٔ {applyDigits(String(h.seq), s)} {h.customerName} ·{' '}
          {h.amountMinor > 0 ? (
            <Money minor={h.amountMinor} currency={h.currency} />
          ) : (
            <Money minor={h.baseAmountMinor} currency={BASE_CURRENCY} />
          )}
        </>
      )}
      renderForm={(p) => <HavalehForm {...p} />}
    />
  );
}

/* ---------------------------------------------------------------- invoices */

const INVOICE_TONE = {
  unpaid: 'bg-neg-bg text-neg',
  partial: 'bg-warn-bg text-warn',
  paid: 'bg-pos-bg text-pos',
} as const;

export function InvoiceList({ customerId }: { customerId?: number }) {
  const can = useCan();
  const [paying, setPaying] = useState<Invoice | null>(null);
  const columns: Column<Invoice>[] = withCustomer(customerId, [
    {
      key: 'number',
      header: 'شمارهٔ فاکتور',
      mobile: customerId ? 'title' : 'meta',
      icon: 'file',
      cell: (i) => <Code>{i.number}</Code>,
    },
    { key: 'supplier', header: 'فروشنده', icon: 'bank', cell: (i) => i.supplierName ?? '—' },
    {
      key: 'date',
      header: 'تاریخ',
      mobile: 'date',
      icon: 'calendar',
      cell: (i) => <DateCell iso={i.issuedOn} />,
    },
    {
      key: 'amount',
      header: 'مبلغ',
      mobile: 'side',
      cell: (i) => <Money minor={i.amountMinor} currency={i.currency} />,
    },
    {
      key: 'paid',
      header: 'پرداخت‌شده',
      icon: 'checkCircle',
      labelled: true,
      cell: (i) => <Money minor={i.paidMinor} currency={i.currency} bold={false} code={false} />,
    },
    {
      key: 'left',
      header: 'مانده',
      icon: 'clock',
      labelled: true,
      cell: (i) => (
        <Money
          minor={Math.max(i.amountMinor - i.paidMinor, 0)}
          currency={i.currency}
          code={false}
          tone={i.paidMinor >= i.amountMinor ? 'muted' : 'ink'}
        />
      ),
    },
    {
      key: 'status',
      header: 'وضعیت',
      cell: (i) => {
        const st = invoiceStatus(i.amountMinor, i.paidMinor);
        return (
          <span
            className={cn(
              'inline-flex h-6 items-center rounded-full px-2.5 text-[12px] font-semibold whitespace-nowrap',
              INVOICE_TONE[st],
            )}
          >
            {INVOICE_STATUS_LABELS[st]}
          </span>
        );
      },
    },
    { key: 'clip', header: 'رسید', cell: (i) => i.attachmentCount > 0 && <Clip count={i.attachmentCount} /> },
    {
      key: 'comments',
      header: 'کامنت',
      cell: (i) => i.commentCount > 0 && <CommentBadge count={i.commentCount} />,
    },
  ]);
  return (
    <RecordList
      kind="invoices"
      section="invoices"
      noun="فاکتور"
      icon="file"
      supplierFilter
      customerId={customerId}
      columns={columns}
      statuses={[
        { value: 'due', label: 'تسویه‌نشده' },
        { value: 'unpaid', label: INVOICE_STATUS_LABELS.unpaid },
        { value: 'partial', label: INVOICE_STATUS_LABELS.partial },
        { value: 'paid', label: INVOICE_STATUS_LABELS.paid },
      ]}
      describe={(i) => (
        <>
          فاکتور <Code>{i.number}</Code> {i.supplierName ?? ''} ·{' '}
          <Money minor={i.amountMinor} currency={i.currency} />
        </>
      )}
      extraActions={(i) =>
        can('payouts', 'edit') && i.paidMinor < i.amountMinor
          ? [{ label: 'ثبت پرداخت برای این فاکتور', icon: 'up', onSelect: () => setPaying(i) }]
          : []
      }
      renderForm={(p) => <InvoiceForm {...p} />}
    >
      {paying && <PayoutForm invoice={paying} onClose={() => setPaying(null)} />}
    </RecordList>
  );
}

/* ---------------------------------------------------------------- payouts */

export function PayoutList({ customerId }: { customerId?: number }) {
  const columns: Column<Payout>[] = withCustomer(customerId, [
    {
      key: 'supplier',
      header: 'دریافت‌کننده',
      mobile: customerId ? 'title' : 'meta',
      icon: 'bank',
      cell: (p) => p.supplierName ?? '—',
    },
    {
      key: 'date',
      header: 'تاریخ',
      mobile: 'date',
      icon: 'calendar',
      cell: (p) => <DateCell iso={p.occurredOn} />,
    },
    { key: 'invoice', header: 'فاکتور', icon: 'file', cell: (p) => <Code>{p.invoiceNumber}</Code> },
    {
      key: 'amount',
      header: 'مبلغ',
      mobile: 'side',
      cell: (p) => <Money minor={p.amountMinor} currency={p.currency} />,
    },
    { key: 'ref', header: 'شمارهٔ پیگیری', mobile: 'hide', cell: (p) => <Code>{p.reference}</Code> },
    { key: 'clip', header: 'رسید', cell: (p) => p.attachmentCount > 0 && <Clip count={p.attachmentCount} /> },
    {
      key: 'comments',
      header: 'کامنت',
      cell: (p) => p.commentCount > 0 && <CommentBadge count={p.commentCount} />,
    },
    { key: 'by', header: 'ثبت‌کننده', mobile: 'hide', cell: (p) => <Muted>{p.createdByName}</Muted> },
  ]);
  return (
    <RecordList
      kind="payouts"
      section="payouts"
      noun="پرداخت"
      icon="up"
      supplierFilter
      customerId={customerId}
      columns={columns}
      describe={(p) => (
        <>
          <Money minor={p.amountMinor} currency={p.currency} />{' '}
          {p.supplierName ? ` به ${p.supplierName}` : ''} · {p.customerName}
        </>
      )}
      renderForm={(p) => <PayoutForm {...p} />}
    />
  );
}

function Muted({ children }: { children: ReactNode }) {
  return <span className="text-muted">{children ?? '—'}</span>;
}

function Note({ text }: { text: string | null }) {
  if (!text) return <span className="text-muted">—</span>;
  return (
    <span className="block max-w-[220px] truncate text-muted" title={text}>
      {text}
    </span>
  );
}

/* ---------------------------------------------------------------- all of a customer's records */

type AnyRecord =
  | { kind: 'deposits'; date: string; record: Deposit }
  | { kind: 'havalehs'; date: string; record: Havaleh }
  | { kind: 'payouts'; date: string; record: Payout }
  | { kind: 'invoices'; date: string; record: Invoice };

const KIND_LOOK: Record<RecordKind, { label: string; icon: IconName; tone: string }> = {
  deposits: { label: 'واریزی', icon: 'down', tone: 'text-pos' },
  havalehs: { label: 'حواله', icon: 'swap', tone: 'text-primary-ink' },
  payouts: { label: 'پرداخت ارزی', icon: 'up', tone: 'text-neg' },
  invoices: { label: 'فاکتور', icon: 'file', tone: 'text-muted' },
};

/** Enough for a customer's page; the tabs of each kind page through more. */
const ALL_LIMIT = 500;

/**
 * «همه»: a customer's deposits, havalehs, payouts and invoices in one list, newest first, each kind the
 * user's role may see. A row opens its own form, as in the kind's tab.
 */
export function AllRecordsList({ customerId }: { customerId: number }) {
  const can = useCan();
  const s = useSettings();
  const [open, setOpen] = useState<AnyRecord | null>(null);
  const params = { customerId, limit: ALL_LIMIT };
  const deposits = useRecords('deposits', params, can('deposits'));
  const havalehs = useRecords('havalehs', params, can('havalehs'));
  const payouts = useRecords('payouts', params, can('payouts'));
  const invoices = useRecords('invoices', params, can('invoices'));
  const queries = [deposits, havalehs, payouts, invoices].filter((q) => q.fetchStatus !== 'idle' || q.data);

  const rows: AnyRecord[] = [
    ...(deposits.data?.items ?? []).map((r) => ({
      kind: 'deposits' as const,
      date: r.occurredOn,
      record: r,
    })),
    ...(havalehs.data?.items ?? []).map((r) => ({
      kind: 'havalehs' as const,
      date: r.occurredOn,
      record: r,
    })),
    ...(payouts.data?.items ?? []).map((r) => ({ kind: 'payouts' as const, date: r.occurredOn, record: r })),
    ...(invoices.data?.items ?? []).map((r) => ({ kind: 'invoices' as const, date: r.issuedOn, record: r })),
  ].sort((a, b) =>
    a.date === b.date ? b.record.createdAt.localeCompare(a.record.createdAt) : b.date.localeCompare(a.date),
  );

  const detail = (r: AnyRecord): ReactNode => {
    switch (r.kind) {
      case 'deposits':
        return r.record.trackingCode ? (
          <span className="inline-flex items-center gap-1 text-muted">
            <Icon name="hash" size="s" />
            <Code>{r.record.trackingCode}</Code>
          </span>
        ) : (
          <Muted>—</Muted>
        );
      case 'havalehs':
        return (
          <span className="text-muted">
            حوالهٔ {applyDigits(String(r.record.seq), s)} · {HAVALEH_STATUS_LABELS[r.record.status]}
          </span>
        );
      case 'payouts':
        return <span className="text-muted">{r.record.supplierName ?? '—'}</span>;
      case 'invoices':
        return (
          <span className="text-muted">
            <Code>{r.record.number}</Code>
            {r.record.supplierName ? ` · ${r.record.supplierName}` : ''}
          </span>
        );
    }
  };

  const amount = (r: AnyRecord): ReactNode => {
    if (r.kind === 'havalehs' && r.record.amountMinor === 0) {
      return <Money minor={r.record.baseAmountMinor} currency={BASE_CURRENCY} />;
    }
    return <Money minor={r.record.amountMinor} currency={r.record.currency} />;
  };

  const columns: Column<AnyRecord>[] = [
    {
      key: 'kind',
      header: 'نوع',
      mobile: 'title',
      cell: (r) => {
        const look = KIND_LOOK[r.kind];
        return (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap font-semibold">
            <Icon name={look.icon} size="s" className={look.tone} />
            {look.label}
          </span>
        );
      },
    },
    { key: 'detail', header: 'شرح', cell: detail },
    {
      key: 'clip',
      header: 'رسید',
      cell: (r) => r.record.attachmentCount > 0 && <Clip count={r.record.attachmentCount} />,
    },
    {
      key: 'comments',
      header: 'کامنت',
      cell: (r) => r.record.commentCount > 0 && <CommentBadge count={r.record.commentCount} />,
    },
    { key: 'amount', header: 'مبلغ', mobile: 'side', cell: amount },
    {
      key: 'date',
      header: 'تاریخ',
      mobile: 'date',
      icon: 'calendar',
      cell: (r) => <DateCell iso={r.date} />,
    },
  ];

  return (
    <>
      <DataTable
        columns={columns}
        rows={queries.every((q) => q.data) ? rows : undefined}
        rowKey={(r) => `${r.kind}-${r.record.id}`}
        loading={queries.some((q) => q.isPending)}
        error={queries.some((q) => q.isError)}
        onRetry={() => {
          for (const q of queries) q.refetch();
        }}
        onRowClick={setOpen}
        empty={{ icon: 'list', title: 'برای این مشتری هنوز رکوردی ثبت نشده است' }}
      />
      {open?.kind === 'deposits' && <DepositForm record={open.record} onClose={() => setOpen(null)} />}
      {open?.kind === 'havalehs' && <HavalehForm record={open.record} onClose={() => setOpen(null)} />}
      {open?.kind === 'payouts' && <PayoutForm record={open.record} onClose={() => setOpen(null)} />}
      {open?.kind === 'invoices' && <InvoiceForm record={open.record} onClose={() => setOpen(null)} />}
    </>
  );
}

/* ---------------------------------------------------------------- a record opened from a link */

const KIND_OF_ENTITY = {
  deposit: 'deposits',
  havaleh: 'havalehs',
  invoice: 'invoices',
  payout: 'payouts',
} as const;
export type RecordEntity = keyof typeof KIND_OF_ENTITY;

/**
 * Opens one record's form by its kind and id, as a link from the dashboard's notes does
 * (`/customers/3?open=invoice-12`): the record is fetched, then shown in its own form.
 */
export function OpenRecord({
  entity,
  id,
  onClose,
}: {
  entity: RecordEntity;
  id: number;
  onClose: () => void;
}) {
  const kind = KIND_OF_ENTITY[entity];
  const q = useQuery({
    queryKey: [kind, 'one', id],
    queryFn: async () => Object.values(await api<Record<string, unknown>>(`/api/${kind}/${id}`))[0],
  });
  if (q.isError) {
    toastError('این رکورد پیدا نشد یا به آن دسترسی ندارید.');
    onClose();
    return null;
  }
  if (!q.data) return null;
  switch (entity) {
    case 'deposit':
      return <DepositForm record={q.data as Deposit} onClose={onClose} />;
    case 'havaleh':
      return <HavalehForm record={q.data as Havaleh} onClose={onClose} />;
    case 'invoice':
      return <InvoiceForm record={q.data as Invoice} onClose={onClose} />;
    case 'payout':
      return <PayoutForm record={q.data as Payout} onClose={onClose} />;
  }
}
