import { useState } from 'react';

import type { Exchanger } from '../../shared/api-types';
import { BASE_CURRENCY, sortCurrencies } from '../../shared/currencies';
import { formatNumber, todayISO } from '../../shared/format';
import { download } from '../lib/download';
import { useExchangerStatementPreview } from '../lib/queries';
import { useSettings } from '../lib/settings';
import { Button } from '../ui/Button';
import { Skeleton } from '../ui/display';
import { Field } from '../ui/form';
import { Dialog } from '../ui/overlay';
import { toastError } from '../ui/toast';
import { DatePicker } from './pickers';
import { Money } from './table';

const row = 'flex items-center justify-between gap-3 border-b border-line py-2 last:border-b-0';

/** «صورتحساب صراف»: a period, the figures the PDF will carry, and the download. */
export function ExchangerStatementDialog({
  exchanger,
  onClose,
}: {
  exchanger: Exchanger;
  onClose: () => void;
}) {
  const s = useSettings();
  const [from, setFrom] = useState<string | undefined>();
  const [to, setTo] = useState(todayISO());
  const [busy, setBusy] = useState(false);
  const badPeriod = !!from && from > to;
  const preview = useExchangerStatementPreview(exchanger.id, { from, to }, !badPeriod);
  const st = preview.data;

  async function pdf() {
    setBusy(true);
    try {
      const query = new URLSearchParams({ to, ...(from ? { from } : {}) });
      await download(`/api/exchangers/${exchanger.id}/statement/pdf?${query}`, 'exchanger-statement.pdf');
    } catch {
      toastError('ساخت فایل انجام نشد. دوباره تلاش کنید.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`صورتحساب صراف ${exchanger.name}`}
      width={640}
      footer={
        <>
          <Button icon="download" loading={busy} disabled={badPeriod || !st} onClick={pdf}>
            دانلود PDF
          </Button>
          <Button variant="ghost" onClick={onClose}>
            بستن
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="از تاریخ" hint="خالی = از اولین رکورد">
          <DatePicker value={from} onChange={setFrom} placeholder="از ابتدا" clearable />
        </Field>
        <Field label="تا تاریخ" required error={badPeriod ? 'پایان دوره پیش از شروع آن است.' : null}>
          <DatePicker value={to} onChange={(v) => v && setTo(v)} invalid={badPeriod} />
        </Field>
      </div>
      <section className="flex flex-col rounded-[14px] border border-line bg-surface-2 px-4 py-2">
        {!st ? (
          <Skeleton className="my-2 h-24" />
        ) : (
          <>
            <div className={row}>
              <span className="text-muted">واریزی‌ها</span>
              <span className="flex flex-wrap items-baseline justify-end gap-x-3">
                <span className="text-c text-muted">{formatNumber(st.deposits.length, s)} فقره</span>
                {sortCurrencies(Object.keys(st.depositTotals)).map((c) => (
                  <Money key={c} minor={st.depositTotals[c] ?? 0} currency={c} />
                ))}
              </span>
            </div>
            <div className={row}>
              <span className="text-muted">حواله‌ها</span>
              <span className="flex flex-wrap items-baseline justify-end gap-x-3">
                <span className="text-c text-muted">
                  {formatNumber(st.havalehs.length, s)} حواله ({formatNumber(st.closedHavalehCount, s)} بسته)
                </span>
                {sortCurrencies(Object.keys(st.havalehTotals)).map((c) => (
                  <Money key={c} minor={st.havalehTotals[c] ?? 0} currency={c} />
                ))}
              </span>
            </div>
            <div className={row}>
              <span className="text-muted">معادل تومانی حواله‌های بسته‌شده</span>
              <Money minor={st.havalehBaseMinor} currency={BASE_CURRENCY} />
            </div>
          </>
        )}
      </section>
      <p className="text-c text-muted">
        {'جمع حواله‌ها فقط حواله‌های بسته‌شده را می‌شمارد؛ حوالهٔ باز در جدول با وضعیتش می‌آید.'}
      </p>
    </Dialog>
  );
}
