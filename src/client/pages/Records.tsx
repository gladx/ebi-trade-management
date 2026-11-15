import { useState } from 'react';

import type { Supplier } from '../../shared/api-types';
import { normalizeSearch } from '../../shared/text';
import { Page, Toolbar } from '../app/Shell';
import { SupplierForm } from '../components/forms';
import { DepositList, HavalehList, InvoiceList, PayoutList } from '../components/RecordLists';
import { type Column, DataTable } from '../components/table';
import { errorMessage } from '../lib/api';
import { useCan } from '../lib/me';
import { useSaveSupplier, useSuppliers } from '../lib/queries';
import { Button } from '../ui/Button';
import { Badge } from '../ui/display';
import { TextInput } from '../ui/form';
import { toast, toastError } from '../ui/toast';

export function DepositsPage() {
  return (
    <Page title="واریزی‌ها" subtitle="واریزهای تومانی مشتریان و دریافت‌های نقدی ارزی">
      <DepositList />
    </Page>
  );
}

export function HavalehsPage() {
  return (
    <Page title="حواله‌ها" subtitle="تبدیل تومان مشتری به ارز با نرخ روز">
      <HavalehList />
    </Page>
  );
}

export function PayoutsPage() {
  return (
    <Page title="پرداخت‌های ارزی" subtitle="ارزی که برای مشتری به فروشندگان پرداخت شده است">
      <PayoutList />
    </Page>
  );
}

export function InvoicesPage() {
  return (
    <Page title="فاکتورها" subtitle="فاکتور فروشندگان برای هر مشتری و وضعیت پرداخت آن">
      <InvoiceList />
    </Page>
  );
}

export function SuppliersPage() {
  const can = useCan();
  const list = useSuppliers();
  const save = useSaveSupplier();
  const [q, setQ] = useState('');
  const [form, setForm] = useState<{ record: Supplier | null } | null>(null);
  const canEdit = can('suppliers', 'edit');
  const nq = normalizeSearch(q);
  const rows = list.data?.filter((sp) => !nq || normalizeSearch(`${sp.name} ${sp.note ?? ''}`).includes(nq));

  const columns: Column<Supplier>[] = [
    {
      key: 'name',
      header: 'نام',
      mobile: 'title',
      cell: (sp) => (
        <span className="flex items-center gap-2">
          <span className="font-semibold">{sp.name}</span>
          {sp.disabledAt && <Badge kind="disabled" />}
        </span>
      ),
    },
    {
      key: 'note',
      header: 'یادداشت',
      cell: (sp) => <span className="text-muted">{sp.note ?? '—'}</span>,
    },
  ];

  const toggle = (sp: Supplier) =>
    save.mutate(
      { id: sp.id, input: { disabled: !sp.disabledAt } },
      {
        onSuccess: () => toast({ message: sp.disabledAt ? 'فروشنده فعال شد' : 'فروشنده غیرفعال شد' }),
        onError: (err) => toastError(errorMessage(err)),
      },
    );

  return (
    <Page
      title="فروشندگان"
      subtitle="فروشگاه‌ها و دریافت‌کنندگان ارز در چین"
      actions={
        canEdit && (
          <Button icon="plus" onClick={() => setForm({ record: null })}>
            فروشندهٔ جدید
          </Button>
        )
      }
    >
      <Toolbar>
        <TextInput
          icon="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="نام فروشنده"
          aria-label="جستجوی فروشنده"
          boxClassName="col-span-2 h-11 lg:w-72"
        />
      </Toolbar>
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(sp) => sp.id}
        loading={list.isPending}
        error={list.isError}
        onRetry={() => list.refetch()}
        onRowClick={canEdit ? (sp) => setForm({ record: sp }) : undefined}
        rowClassName={(sp) => (sp.disabledAt ? 'opacity-70' : undefined)}
        actions={
          canEdit
            ? (sp) => [
                { label: 'ویرایش', icon: 'edit', onSelect: () => setForm({ record: sp }) },
                sp.disabledAt
                  ? { label: 'فعال کردن', icon: 'playCircle', onSelect: () => toggle(sp) }
                  : { label: 'غیرفعال کردن', icon: 'pauseCircle', danger: true, onSelect: () => toggle(sp) },
              ]
            : undefined
        }
        empty={
          nq
            ? { icon: 'search', title: 'فروشنده‌ای پیدا نشد' }
            : {
                icon: 'bank',
                title: 'هنوز فروشنده‌ای ثبت نشده است',
                hint: 'فروشنده‌ها را ثبت کنید تا فاکتور و پرداخت ارزی به نام آن‌ها وارد شود.',
                action: canEdit && (
                  <Button icon="plus" onClick={() => setForm({ record: null })}>
                    فروشندهٔ جدید
                  </Button>
                ),
              }
        }
      />
      {form && <SupplierForm record={form.record} onClose={() => setForm(null)} />}
    </Page>
  );
}
