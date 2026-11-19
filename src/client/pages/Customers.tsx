import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';

import { type Customer, photoUrl } from '../../shared/api-types';
import { balanceRows } from '../../shared/balance';
import { balanceWord } from '../../shared/copy';
import { BASE_CURRENCY, currencyInfo, currencyLabel } from '../../shared/currencies';
import { applyDigits } from '../../shared/format';
import type { Section } from '../../shared/permissions';
import { normalizeSearch } from '../../shared/text';
import { Page, Toolbar } from '../app/Shell';
import { Comments } from '../components/Comments';
import { CustomerForm } from '../components/forms';
import { CurrencyFlag } from '../components/pickers';
import {
  AllRecordsList,
  DepositList,
  HavalehList,
  InvoiceList,
  OpenRecord,
  PayoutList,
  type RecordEntity,
} from '../components/RecordLists';
import { StatementDialog } from '../components/StatementDialog';
import { BalanceChips, type Column, DataTable, Money, Panel } from '../components/table';
import { errorMessage } from '../lib/api';
import { useCan } from '../lib/me';
import { useCustomer, useCustomers, useSaveCustomer } from '../lib/queries';
import { useSettings } from '../lib/settings';
import { Button } from '../ui/Button';
import { cn } from '../ui/cn';
import { Avatar, Badge, ErrorState, FilterChip, Skeleton } from '../ui/display';
import { Segmented, TextInput } from '../ui/form';
import { Icon } from '../ui/Icon';
import { ConfirmDialog, Menu } from '../ui/overlay';
import { toast, toastError } from '../ui/toast';

/* ---------------------------------------------------------------- list */

export function CustomersPage() {
  const can = useCan();
  const s = useSettings();
  const navigate = useNavigate();
  const list = useCustomers();
  const [q, setQ] = useState('');
  const [only, setOnly] = useState<'all' | 'open' | 'disabled'>('all');
  const [creating, setCreating] = useState(false);

  const nq = normalizeSearch(q);
  const rows = list.data?.filter(
    (c) =>
      (!nq || normalizeSearch(`${c.code} ${c.name} ${c.phone ?? ''}`).includes(nq)) &&
      // Disabled customers stay out of the way unless asked for.
      (only === 'all'
        ? !c.disabledAt
        : only === 'disabled'
          ? !!c.disabledAt
          : balanceRows(c.balances).length > 0),
  );
  const hasDisabled = list.data?.some((c) => c.disabledAt);

  const columns: Column<Customer>[] = [
    {
      key: 'name',
      header: 'مشتری',
      mobile: 'title',
      cell: (c) => (
        <span className="flex items-center gap-2">
          <Avatar name={c.name} id={c.id} src={photoUrl('customer', c.id, c.photo)} size="sm" />
          <span className="font-semibold">{c.name}</span>
          {c.disabledAt && <Badge kind="disabled" />}
        </span>
      ),
    },
    {
      key: 'code',
      header: 'کد',
      icon: 'hash',
      cell: (c) => (
        <span dir="ltr" className="[unicode-bidi:isolate]">
          {applyDigits(c.code, s)}
        </span>
      ),
    },
    {
      key: 'phone',
      header: 'تلفن',
      mobile: 'hide',
      cell: (c) =>
        c.phone ? (
          <span dir="ltr" className="[unicode-bidi:isolate]">
            {applyDigits(c.phone, s)}
          </span>
        ) : (
          <span className="text-muted">—</span>
        ),
    },
    { key: 'balances', header: 'مانده', cell: (c) => <BalanceChips balances={c.balances} /> },
  ];

  return (
    <Page
      title="مشتریان"
      actions={
        can('customers', 'edit') && (
          <Button icon="userPlus" onClick={() => setCreating(true)}>
            مشتری جدید
          </Button>
        )
      }
    >
      <Toolbar>
        <TextInput
          icon="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="نام، کد یا تلفن"
          aria-label="جستجوی مشتری"
          boxClassName="col-span-2 h-11 lg:w-72"
        />
        <FilterChip
          on={only === 'open'}
          onClick={() => setOnly(only === 'open' ? 'all' : 'open')}
          className="h-11 justify-center"
        >
          دارای مانده
        </FilterChip>
        {hasDisabled && (
          <FilterChip
            on={only === 'disabled'}
            onClick={() => setOnly(only === 'disabled' ? 'all' : 'disabled')}
            className="h-11 justify-center"
          >
            غیرفعال‌ها
          </FilterChip>
        )}
      </Toolbar>
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(c) => c.id}
        loading={list.isPending}
        error={list.isError}
        onRetry={() => list.refetch()}
        onRowClick={(c) => navigate(`/customers/${c.id}`)}
        rowClassName={(c) => (c.disabledAt ? 'opacity-70' : undefined)}
        empty={
          nq || only !== 'all'
            ? { icon: 'search', title: 'مشتری‌ای پیدا نشد', hint: 'جستجو یا فیلتر را تغییر دهید.' }
            : {
                icon: 'users',
                title: 'هنوز مشتری‌ای ثبت نشده است',
                hint: 'با ثبت اولین مشتری، واریزی‌ها و حواله‌های او را وارد کنید.',
                action: can('customers', 'edit') && (
                  <Button icon="userPlus" onClick={() => setCreating(true)}>
                    مشتری جدید
                  </Button>
                ),
              }
        }
      />
      {creating && <CustomerForm onClose={() => setCreating(false)} />}
    </Page>
  );
}

/* ---------------------------------------------------------------- one customer */

type Tab = 'all' | 'deposits' | 'havalehs' | 'payouts' | 'invoices';
const TABS: { value: Tab; label: string; section: Section }[] = [
  { value: 'deposits', label: 'واریزی‌ها', section: 'deposits' },
  { value: 'havalehs', label: 'حواله‌ها', section: 'havalehs' },
  { value: 'payouts', label: 'پرداخت‌ها', section: 'payouts' },
  { value: 'invoices', label: 'فاکتورها', section: 'invoices' },
];

export function CustomerPage() {
  const id = Number(useParams().id);
  const can = useCan();
  const s = useSettings();
  const query = useCustomer(Number.isSafeInteger(id) && id > 0 ? id : undefined);
  // A link from a note opens one of the customer's records: ?open=invoice-12.
  const [search, setSearch] = useSearchParams();
  const openMatch = /^(deposit|havaleh|invoice|payout)-(\d+)$/.exec(search.get('open') ?? '');
  const save = useSaveCustomer();
  const kinds = TABS.filter((t) => can(t.section));
  // «همه» first, when there is more than one kind to put together.
  const tabs: { value: Tab; label: string }[] =
    kinds.length > 1 ? [{ value: 'all', label: 'همه' }, ...kinds] : kinds;
  const [tab, setTab] = useState<Tab | undefined>(tabs[0]?.value);
  const [editing, setEditing] = useState(false);
  const [statement, setStatement] = useState(false);
  const [toggling, setToggling] = useState(false);
  const customer = query.data;

  if (query.isError) {
    return (
      <Page title="مشتری" back="/customers">
        <ErrorState title="مشتری پیدا نشد" onRetry={() => query.refetch()}>
          این مشتری وجود ندارد یا بارگذاری آن انجام نشد.
        </ErrorState>
      </Page>
    );
  }
  if (!customer) {
    return (
      <Page title="مشتری" back="/customers">
        <Skeleton className="h-28 rounded-[16px]" />
        <Skeleton className="h-64 rounded-[16px]" />
      </Page>
    );
  }

  const balances = balanceRows(customer.balances);
  const disabled = !!customer.disabledAt;

  return (
    <Page
      title={
        <span className="flex min-w-0 items-center gap-2.5">
          <Avatar
            name={customer.name}
            id={customer.id}
            src={photoUrl('customer', customer.id, customer.photo)}
            size="md"
          />
          <span className="truncate">{customer.name}</span>
        </span>
      }
      back="/customers"
      subtitle={
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>کد مشتری {applyDigits(customer.code, s)}</span>
          {customer.phone && (
            <span dir="ltr" className="[unicode-bidi:isolate]">
              {applyDigits(customer.phone, s)}
            </span>
          )}
          {disabled && <Badge kind="disabled" />}
        </span>
      }
      actions={
        <>
          {can('reports') && (
            <Button size="sm" icon="download" onClick={() => setStatement(true)}>
              صدور صورتحساب
            </Button>
          )}
          {can('customers', 'edit') && (
            <Menu
              trigger={<Button variant="outline" size="sm" iconOnly icon="moreV" aria-label="عملیات مشتری" />}
              items={[
                { label: 'ویرایش مشتری', icon: 'edit', onSelect: () => setEditing(true) },
                disabled
                  ? { label: 'فعال کردن', icon: 'playCircle', onSelect: () => setToggling(true) }
                  : {
                      label: 'غیرفعال کردن',
                      icon: 'pauseCircle',
                      danger: true,
                      onSelect: () => setToggling(true),
                    },
              ]}
            />
          )}
        </>
      }
    >
      <Panel title="ماندهٔ حساب">
        {balances.length === 0 ? (
          <p className="text-s text-muted">حساب این مشتری تسویه است.</p>
        ) : (
          // One line per currency: flag, currency, amount, and the side it is on.
          <ul className="-mx-1 flex flex-col">
            {balances.map((b) => (
              <li
                key={b.currency}
                className="flex items-center gap-3 border-b border-line px-1 py-2.5 last:border-b-0"
              >
                <span className="grid size-9 flex-none place-items-center rounded-full bg-surface-2">
                  <CurrencyFlag code={b.currency} className="text-[18px]" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col leading-[1.4]">
                  {b.currency === BASE_CURRENCY ? (
                    <b className="text-[14px]">تومان</b>
                  ) : (
                    <>
                      <b className="text-[14px]">{currencyLabel(b.currency)}</b>
                      <span className="truncate text-c text-muted">{currencyInfo(b.currency)?.nameFa}</span>
                    </>
                  )}
                </span>
                <Money
                  minor={Math.abs(b.minor)}
                  currency={b.currency}
                  code={false}
                  tone={b.minor > 0 ? 'pos' : 'neg'}
                  className="text-[17px]"
                />
                <span
                  className={cn(
                    'inline-flex h-7 w-[86px] flex-none items-center justify-center gap-1 rounded-full border text-c font-semibold',
                    b.minor > 0 ? 'border-pos-line bg-pos-bg text-pos' : 'border-neg-line bg-neg-bg text-neg',
                  )}
                >
                  <Icon name={b.minor > 0 ? 'up' : 'down'} className="size-3.5" strokeWidth={2.2} />
                  {balanceWord(b.minor)}
                </span>
              </li>
            ))}
          </ul>
        )}
        {customer.note && <p className="rounded-[10px] bg-surface-2 px-3 py-2 text-s">{customer.note}</p>}
      </Panel>

      <Panel title="یادداشت‌های مشتری">
        <Comments entity="customer" entityId={customer.id} bare />
      </Panel>

      {tabs.length === 0 || !tab ? (
        <p className="text-s text-muted">نقش شما به رکوردهای مالی این مشتری دسترسی ندارد.</p>
      ) : (
        <>
          {tabs.length > 1 && (
            <Segmented
              aria-label="رکوردهای مشتری"
              value={tab}
              onValueChange={setTab}
              options={tabs.map((t) => ({ value: t.value, label: t.label }))}
            />
          )}
          {tab === 'all' && <AllRecordsList customerId={customer.id} />}
          {tab === 'deposits' && <DepositList customerId={customer.id} />}
          {tab === 'havalehs' && <HavalehList customerId={customer.id} />}
          {tab === 'payouts' && <PayoutList customerId={customer.id} />}
          {tab === 'invoices' && <InvoiceList customerId={customer.id} />}
        </>
      )}

      {editing && <CustomerForm record={customer} onClose={() => setEditing(false)} />}
      {openMatch && (
        <OpenRecord
          entity={openMatch[1] as RecordEntity}
          id={Number(openMatch[2])}
          onClose={() =>
            setSearch(
              (p) => {
                p.delete('open');
                return p;
              },
              { replace: true },
            )
          }
        />
      )}
      {statement && <StatementDialog customer={customer} onClose={() => setStatement(false)} />}
      <ConfirmDialog
        open={toggling}
        onOpenChange={setToggling}
        icon={disabled ? 'playCircle' : 'pauseCircle'}
        tone={disabled ? 'pri' : 'warn'}
        title={disabled ? `«${customer.name}» فعال شود؟` : `«${customer.name}» غیرفعال شود؟`}
        description={
          disabled
            ? 'دوباره می‌توان برای او واریزی، حواله، فاکتور و پرداخت ثبت کرد.'
            : 'رکوردهای او می‌ماند و صورتحسابش قابل صدور است، اما رکورد جدیدی برایش ثبت نمی‌شود.'
        }
        actions={
          <>
            <Button
              variant={disabled ? 'primary' : 'danger'}
              loading={save.isPending}
              onClick={() =>
                save.mutate(
                  { id: customer.id, input: { disabled: !disabled } },
                  {
                    onSuccess: () => {
                      toast({ message: disabled ? 'مشتری فعال شد' : 'مشتری غیرفعال شد' });
                      setToggling(false);
                    },
                    onError: (err) => toastError(errorMessage(err)),
                  },
                )
              }
            >
              {disabled ? 'فعال کردن' : 'غیرفعال کردن'}
            </Button>
            <Button variant="ghost" onClick={() => setToggling(false)}>
              انصراف
            </Button>
          </>
        }
      />
    </Page>
  );
}
