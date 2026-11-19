import { useState } from 'react';

import type { Customer, IssuedStatement } from '../../shared/api-types';
import { BASE_CURRENCY, currencyName } from '../../shared/currencies';
import { formatDate, formatDateRange, formatDateTime, formatNumber, todayISO } from '../../shared/format';
import { errorMessage } from '../lib/api';
import { download } from '../lib/download';
import { useIssuedStatements, useIssueStatement, useStatementPreview } from '../lib/queries';
import { useSettings } from '../lib/settings';
import { Button } from '../ui/Button';
import { Banner, Skeleton } from '../ui/display';
import { Field, Switch, Textarea } from '../ui/form';
import { Dialog } from '../ui/overlay';
import { toast, toastError } from '../ui/toast';
import { AmountInput, DatePicker, useAmountText } from './pickers';
import { Money } from './table';

const row = 'flex items-center justify-between gap-3 border-b border-line py-2 last:border-b-0';

/**
 * «صدور صورتحساب»: a period, the total the customer declared (to reconcile against) and a note, with the
 * figures the PDF will carry shown as they change. Issuing saves the period, logs it and downloads the PDF;
 * earlier ones are listed to download again.
 */
export function StatementDialog({ customer, onClose }: { customer: Customer; onClose: () => void }) {
  const s = useSettings();
  const amounts = useAmountText();
  const [from, setFrom] = useState<string | undefined>();
  const [to, setTo] = useState(todayISO());
  const [declared, setDeclared] = useState('');
  const [note, setNote] = useState('');
  const [daily, setDaily] = useState(true);
  const [busy, setBusy] = useState<number | 'new' | null>(null);
  const declaredMinor = amounts.toMinor(declared, BASE_CURRENCY);
  const badPeriod = !!from && from > to;

  const preview = useStatementPreview(
    customer.id,
    { from, to, declared: declaredMinor ?? undefined, ...(daily ? {} : { daily: '0' as const }) },
    !badPeriod,
  );
  const issued = useIssuedStatements(customer.id);
  const issue = useIssueStatement(customer.id);
  const st = preview.data;

  async function pdf(statement: IssuedStatement, key: number | 'new') {
    setBusy(key);
    try {
      await download(`/api/statements/${statement.id}/pdf`, `statement-${customer.code}.pdf`);
    } catch {
      toastError('ساخت فایل انجام نشد. دوباره تلاش کنید.');
    } finally {
      setBusy(null);
    }
  }

  async function submit() {
    setBusy('new');
    try {
      const statement = await issue.mutateAsync({
        from: from ?? null,
        to,
        declaredTotalMinor: declaredMinor,
        note,
        dailySummary: daily,
      });
      toast({ message: 'صورتحساب صادر شد' });
      await pdf(statement, 'new');
    } catch (err) {
      toastError(errorMessage(err));
      setBusy(null);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`صورتحساب ${customer.name}`}
      width={720}
      footer={
        <>
          <Button icon="download" loading={busy === 'new'} disabled={badPeriod || !st} onClick={submit}>
            صدور و دانلود PDF
          </Button>
          <Button variant="ghost" onClick={onClose}>
            بستن
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="از تاریخ" hint="خالی = از اولین رکورد مشتری">
          <DatePicker value={from} onChange={setFrom} placeholder="از ابتدا" clearable />
        </Field>
        <Field label="تا تاریخ" required error={badPeriod ? 'پایان دوره پیش از شروع آن است.' : null}>
          <DatePicker value={to} onChange={(v) => v && setTo(v)} invalid={badPeriod} />
        </Field>
      </div>
      <Field
        label="جمع اعلام‌شدهٔ مشتری"
        optional
        hint="جمع واریزی‌هایی که مشتری اعلام کرده است؛ اختلاف آن با جمع ثبت‌شده روی صورتحساب می‌آید."
      >
        <AmountInput value={declared} onChange={setDeclared} currency={BASE_CURRENCY} suffix="تومان" />
      </Field>
      <Switch
        spread
        checked={daily}
        onCheckedChange={setDaily}
        label={<b className="text-[13px]">خلاصهٔ واریزی‌ها به تفکیک روز</b>}
      />
      <Field label="توضیح روی صورتحساب" optional>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>

      <section className="flex flex-col rounded-[14px] border border-line bg-surface-2 px-4 py-2">
        {!st ? (
          <Skeleton className="my-2 h-32" />
        ) : (
          <>
            <div className={row}>
              <span className="text-muted">واریزی‌های تومانی</span>
              <span className="flex items-baseline gap-2">
                <span className="text-c text-muted">{formatNumber(st.depositCount, s)} فقره</span>
                <Money minor={st.depositTotalMinor} currency={BASE_CURRENCY} />
              </span>
            </div>
            <div className={row}>
              <span className="text-muted">حواله‌های بسته‌شده</span>
              <span className="flex items-baseline gap-2">
                <span className="text-c text-muted">{formatNumber(st.havalehs.length, s)} حواله</span>
                <Money minor={st.havalehBaseMinor} currency={BASE_CURRENCY} />
              </span>
            </div>
            {st.currencies.map((c) => (
              <div key={c.currency} className={row}>
                <span className="text-muted">
                  {currencyName(c.currency)}: حواله − پرداخت
                  {c.cash > 0 ? ' + نقدی' : ''}
                </span>
                <span className="flex flex-wrap items-baseline justify-end gap-x-2">
                  <Money minor={c.havalehs} currency={c.currency} bold={false} code={false} />
                  <span className="text-muted">−</span>
                  <Money minor={c.payouts} currency={c.currency} bold={false} code={false} />
                  <span className="text-muted">=</span>
                  <Money minor={c.closing} currency={c.currency} sign="auto" tone="balance" />
                </span>
              </div>
            ))}
            <div className={row}>
              <b>ماندهٔ تومانی در پایان دوره</b>
              <Money
                minor={st.closing[BASE_CURRENCY] ?? 0}
                currency={BASE_CURRENCY}
                sign="auto"
                tone="balance"
              />
            </div>
          </>
        )}
      </section>

      {st && st.differenceMinor !== null && (
        <Banner
          tone={st.differenceMinor === 0 ? 'pri' : 'warn'}
          icon={st.differenceMinor === 0 ? 'checkCircle' : undefined}
        >
          {st.differenceMinor === 0 ? (
            'جمع واریزی‌های ثبت‌شده با جمع اعلام‌شده مطابق است.'
          ) : (
            <>
              مغایرت: جمع ثبت‌شده{' '}
              <b>
                <Money minor={Math.abs(st.differenceMinor)} currency={BASE_CURRENCY} />
              </b>{' '}
              {st.differenceMinor > 0 ? 'بیشتر' : 'کمتر'} از جمع اعلام‌شده است؛ نیازمند بررسی.
            </>
          )}
        </Banner>
      )}

      {issued.data && issued.data.length > 0 && (
        <section className="flex flex-col gap-1.5">
          <h3 className="text-[13px] font-semibold">صورتحساب‌های صادرشده</h3>
          <ul className="flex flex-col">
            {issued.data.slice(0, 5).map((i) => (
              <li
                key={i.id}
                className="flex items-center gap-2 border-b border-line py-1.5 text-s last:border-b-0"
              >
                <span className="min-w-0 flex-1 truncate">
                  {i.from ? formatDateRange(i.from, i.to, s) : `تا ${formatDate(i.to, s)}`}
                  <span className="text-muted">
                    {' '}
                    · {i.issuedByName ?? '—'} · {formatDateTime(i.issuedAt, s)}
                  </span>
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  icon="download"
                  loading={busy === i.id}
                  onClick={() => pdf(i, i.id)}
                >
                  PDF
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Dialog>
  );
}
