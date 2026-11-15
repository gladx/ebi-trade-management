import type { ReactNode } from 'react';

import type { StatementData } from '../../shared/api-types';
import { HAVALEH_STATUS_LABELS } from '../../shared/balance';
import { balanceWord } from '../../shared/copy';
import { BASE_CURRENCY, currencyName } from '../../shared/currencies';
import {
  applyDigits,
  type DisplaySettings,
  formatAmount,
  formatDate,
  formatDateRange,
  formatNumber,
} from '../../shared/format';
import { countWord, havalehOrdinal } from '../../shared/statement';
import { cn } from '../ui/cn';

/** The sample statements' ink: navy bands and headers, teal for what the customer ends up with. */
const NAVY = 'bg-[#16294a] text-white';
const TEAL = 'bg-[#0f766e] text-white';

/** Bottom of every page: the closing note on the last one, then the page label. */
export function DocumentFooter({ note, page }: { note?: string; page?: ReactNode }) {
  return (
    <div className={cn('flex flex-col gap-1.5', note && 'border-t border-[#e3e8ef] pt-3')}>
      {note && <p className="text-[12px] leading-[1.8] text-[#6b7686]">{note}</p>}
      <div className="flex items-center justify-center text-[12px] text-[#6b7686]">{page}</div>
    </div>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h2 className="border-s-4 border-[#0f766e] bg-[#f3f6fa] px-3 py-2 text-[17px] leading-[1.5] font-bold text-[#16294a]">
      {children}
    </h2>
  );
}

function SummaryCard({
  label,
  value,
  unit,
  accent,
}: {
  label: string;
  value: string;
  unit: string;
  accent?: boolean;
}) {
  return (
    <div
      className={cn(
        'flex flex-1 flex-col items-center gap-1 rounded-[10px] border px-3 py-3.5 text-center',
        accent ? cn(TEAL, 'border-[#0f766e]') : 'border-[#dde3ec] bg-[#f3f6fa]',
      )}
    >
      <span className={cn('text-[12.5px]', accent ? 'text-white' : 'text-[#6b7686]')}>{label}</span>
      <b dir="ltr" className="text-[21px] leading-[1.4] font-bold [unicode-bidi:isolate]">
        {value}
      </b>
      <span className={cn('text-[12px]', accent ? 'text-white' : 'text-[#6b7686]')}>{unit}</span>
    </div>
  );
}

const th = 'px-2.5 py-2.5 text-center text-[12.5px] font-bold whitespace-nowrap';
const td = 'border-b border-[#e3e8ef] px-2.5 py-2 text-center text-[13px] whitespace-nowrap';
const num = '[unicode-bidi:isolate]';

/**
 * The A4 statement (794 CSS px wide) the server turns into a PDF: summary, havalehs, payouts to suppliers,
 * closing balances and the reconciliation note, then the deposits one by one with their running total.
 * Always light, always paper.
 */
export function StatementDocument({ data, settings: s }: { data: StatementData; settings: DisplaySettings }) {
  const money = (minor: number, currency: string) => formatAmount(minor, currency, s, 'none');
  const signed = (minor: number, currency: string) => formatAmount(minor, currency, s, 'auto');
  const toman = (minor: number) => money(minor, BASE_CURRENCY);
  const tomanClosing = data.closing[BASE_CURRENCY] ?? 0;
  const tomanOpening = data.opening[BASE_CURRENCY] ?? 0;
  const single = data.currencies.length === 1 ? data.currencies[0]! : null;
  const period = data.from ? formatDateRange(data.from, data.to, s) : `تا ${formatDate(data.to, s)}`;
  const diff = data.differenceMinor;

  return (
    <div
      data-statement
      dir="rtl"
      className="light flex w-[794px] flex-col gap-5 bg-white px-11 font-sans text-[14px] leading-[1.75] text-[#1c2433]"
    >
      <div className={cn('flex flex-col gap-1 rounded-[12px] px-7 py-5', NAVY)}>
        <span className="text-[12.5px] text-[#c9d6ea]">{data.orgName} · گزارش مالی و تسویه حساب</span>
        <h1 className="text-[27px] leading-[1.45] font-bold">صورتحساب و تسویهٔ حواله‌ها</h1>
        <span className="text-[13px] text-[#dbe4f2]">
          تجمیع واریزی‌های تومانی، حواله‌ها و پرداخت به فروشندگان
        </span>
      </div>

      <div className="flex gap-2.5">
        {[
          ['نام مشتری', data.customer.name],
          ['کد مشتری', applyDigits(data.customer.code, s)],
          ['دورهٔ گزارش', period],
          ['تاریخ صدور', formatDate(data.issuedOn, s)],
        ].map(([k, v]) => (
          <div
            key={k}
            className="flex flex-1 flex-col rounded-[10px] border border-[#dde3ec] bg-[#f8fafc] px-3.5 py-2"
          >
            <span className="text-[11.5px] text-[#6b7686]">{k}</span>
            <b className="text-[14px]">{v}</b>
          </div>
        ))}
      </div>

      <div className="flex gap-2.5">
        <SummaryCard
          label="جمع واریزی‌های تومانی"
          value={toman(data.depositTotalMinor)}
          unit={`تومان · ${formatNumber(data.depositCount, s)} فقره`}
        />
        <SummaryCard
          label="جمع حواله‌ها"
          value={toman(data.havalehBaseMinor)}
          unit={`تومان · ${formatNumber(data.havalehs.length, s)} حوالهٔ بسته‌شده`}
        />
        {single ? (
          <SummaryCard
            label={`ماندهٔ ${currencyName(single.currency)}`}
            value={signed(single.closing, single.currency)}
            unit={currencyName(single.currency)}
            accent
          />
        ) : (
          <SummaryCard
            label="ماندهٔ تومانی مشتری"
            value={signed(tomanClosing, BASE_CURRENCY)}
            unit={`تومان · ${balanceWord(tomanClosing)}`}
            accent
          />
        )}
      </div>

      <section className="flex flex-col gap-2.5">
        <SectionTitle>
          ۱. ریز {data.havalehs.length ? `${countWord(data.havalehs.length)} ` : ''}حوالهٔ بسته‌شده
        </SectionTitle>
        {data.havalehs.length === 0 ? (
          <p className="text-[#6b7686]">در این دوره حواله‌ای بسته نشده است.</p>
        ) : (
          <table className="w-full border-collapse">
            <thead className="[display:table-header-group]">
              <tr className={NAVY}>
                {['ردیف', 'عنوان', 'تاریخ بسته‌شدن', 'مبلغ ارزی', 'نرخ (تومان)', 'معادل تومان', 'وضعیت'].map(
                  (h) => (
                    <th key={h} className={th}>
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {data.havalehs.map((h, i) => (
                <tr key={h.id} className={cn('[break-inside:avoid]', i % 2 === 1 && 'bg-[#f8fafc]')}>
                  <td className={td}>{formatNumber(i + 1, s)}</td>
                  <td className={td}>{havalehOrdinal(i)}</td>
                  <td className={td}>{formatDate(h.occurredOn, s)}</td>
                  <td className={td}>
                    <span dir="ltr" className={num}>
                      {money(h.amountMinor, h.currency)}
                    </span>{' '}
                    <span className="text-[11.5px] text-[#6b7686]">{currencyName(h.currency)}</span>
                  </td>
                  <td className={td}>
                    <span dir="ltr" className={num}>
                      {h.rateRials ? toman(h.rateRials) : '—'}
                    </span>
                  </td>
                  <td className={td}>
                    <span dir="ltr" className={num}>
                      {toman(h.baseAmountMinor)}
                    </span>
                  </td>
                  <td className={cn(td, 'font-bold text-[#0f766e]')}>{HAVALEH_STATUS_LABELS.closed}</td>
                </tr>
              ))}
              <tr className={cn('[break-inside:avoid]', TEAL)}>
                <td colSpan={3} className={cn(th, 'text-[13.5px]')}>
                  جمع حواله‌ها
                </td>
                <td className={cn(th, 'text-[13.5px]')}>
                  {data.currencies
                    .filter((c) => c.havalehs > 0)
                    .map((c) => (
                      <span key={c.currency} className="block">
                        <span dir="ltr" className={num}>
                          {money(c.havalehs, c.currency)}
                        </span>{' '}
                        {currencyName(c.currency)}
                      </span>
                    ))}
                </td>
                <td className={th}>—</td>
                <td className={cn(th, 'text-[13.5px]')}>
                  <span dir="ltr" className={num}>
                    {toman(data.havalehBaseMinor)}
                  </span>
                </td>
                <td className={th}>{formatNumber(data.havalehs.length, s)} حواله</td>
              </tr>
            </tbody>
          </table>
        )}
      </section>

      {data.payouts.length > 0 && (
        <section className="flex flex-col gap-2.5">
          <SectionTitle>۲. پرداخت‌های ارزی به فروشندگان</SectionTitle>
          <table className="w-full border-collapse">
            <thead className="[display:table-header-group]">
              <tr className={NAVY}>
                {['ردیف', 'تاریخ', 'دریافت‌کننده', 'فاکتور', 'مبلغ'].map((h) => (
                  <th key={h} className={th}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.payouts.map((p, i) => (
                <tr key={p.id} className={cn('[break-inside:avoid]', i % 2 === 1 && 'bg-[#f8fafc]')}>
                  <td className={td}>{formatNumber(i + 1, s)}</td>
                  <td className={td}>{formatDate(p.occurredOn, s)}</td>
                  <td className={td}>{p.supplierName}</td>
                  <td className={td}>{p.invoiceNumber ? applyDigits(p.invoiceNumber, s) : '—'}</td>
                  <td className={cn(td, 'font-bold')}>
                    <span dir="ltr" className={num}>
                      {money(p.amountMinor, p.currency)}
                    </span>{' '}
                    <span className="text-[11.5px] font-normal text-[#6b7686]">
                      {currencyName(p.currency)}
                    </span>
                  </td>
                </tr>
              ))}
              <tr className={cn('[break-inside:avoid]', TEAL)}>
                <td colSpan={4} className={cn(th, 'text-[13.5px]')}>
                  جمع پرداخت‌های ارزی
                </td>
                <td className={cn(th, 'text-[13.5px]')}>
                  {data.currencies
                    .filter((c) => c.payouts > 0)
                    .map((c) => (
                      <span key={c.currency} className="block">
                        <span dir="ltr" className={num}>
                          {money(c.payouts, c.currency)}
                        </span>{' '}
                        {currencyName(c.currency)}
                      </span>
                    ))}
                </td>
              </tr>
            </tbody>
          </table>
        </section>
      )}

      <section className="flex flex-col gap-2 [break-inside:avoid]">
        <SectionTitle>{data.payouts.length > 0 ? '۳' : '۲'}. ماندهٔ نهایی حساب</SectionTitle>
        <div className="flex flex-col rounded-[10px] border border-[#dde3ec]">
          <div className="flex items-center justify-between gap-4 border-b border-[#e3e8ef] px-4 py-2.5">
            <div className="flex flex-col">
              <b>ماندهٔ تومانی</b>
              <span className="text-[12px] text-[#6b7686]">
                {tomanOpening !== 0 && (
                  <>
                    ماندهٔ قبل از دوره{' '}
                    <span dir="ltr" className={num}>
                      {signed(tomanOpening, BASE_CURRENCY)}
                    </span>{' '}
                    +{' '}
                  </>
                )}
                واریزی‌ها{' '}
                <span dir="ltr" className={num}>
                  {toman(data.depositTotalMinor)}
                </span>{' '}
                − حواله‌ها{' '}
                <span dir="ltr" className={num}>
                  {toman(data.havalehBaseMinor)}
                </span>
              </span>
            </div>
            <div className="flex flex-col items-end">
              <b className="text-[18px] text-[#0f766e]">
                <span dir="ltr" className={num}>
                  {toman(Math.abs(tomanClosing))}
                </span>{' '}
                تومان
              </b>
              <span className="text-[12px] text-[#6b7686]">
                {tomanClosing > 0
                  ? 'مازاد واریزی مشتری'
                  : tomanClosing < 0
                    ? 'بدهی مشتری'
                    : 'تسویه'}
              </span>
            </div>
          </div>
          {data.currencies.map((c) => (
            <div
              key={c.currency}
              className="flex items-center justify-between gap-4 border-b border-[#e3e8ef] px-4 py-2.5"
            >
              <div className="flex flex-col">
                <b>ماندهٔ {currencyName(c.currency)}</b>
                <span className="text-[12px] text-[#6b7686]">
                  {c.opening !== 0 && (
                    <>
                      ماندهٔ قبل از دوره{' '}
                      <span dir="ltr" className={num}>
                        {signed(c.opening, c.currency)}
                      </span>{' '}
                      +{' '}
                    </>
                  )}
                  حواله‌ها{' '}
                  <span dir="ltr" className={num}>
                    {money(c.havalehs, c.currency)}
                  </span>
                  {c.cash > 0 && (
                    <>
                      {' '}
                      + دریافت نقدی{' '}
                      <span dir="ltr" className={num}>
                        {money(c.cash, c.currency)}
                      </span>
                    </>
                  )}{' '}
                  − پرداخت‌ها{' '}
                  <span dir="ltr" className={num}>
                    {money(c.payouts, c.currency)}
                  </span>
                </span>
              </div>
              <div className="flex flex-col items-end">
                <b className="text-[18px] text-[#0f766e]">
                  <span dir="ltr" className={num}>
                    {money(Math.abs(c.closing), c.currency)}
                  </span>{' '}
                  {currencyName(c.currency)}
                </b>
                <span className="text-[12px] text-[#6b7686]">
                  {c.closing > 0 ? 'طلب مشتری' : c.closing < 0 ? 'بدهی مشتری' : 'تسویه'}
                </span>
              </div>
            </div>
          ))}
        </div>

        {diff !== null && data.declaredTotalMinor !== null && (
          <p
            className={cn(
              'rounded-[10px] border px-4 py-2.5 text-[13px] leading-[1.9]',
              diff === 0 ? 'border-[#b7e0d6] bg-[#eef8f5]' : 'border-[#ecd9a6] bg-[#fdf6e3]',
            )}
          >
            <b>یادداشت تطبیق: </b>
            {diff === 0 ? (
              <>
                جمع ریز {formatNumber(data.depositCount, s)} واریزی با جمع اعلام‌شدهٔ مشتری (
                <span dir="ltr" className={num}>
                  {toman(data.declaredTotalMinor)}
                </span>{' '}
                تومان) مطابق است.
              </>
            ) : (
              <>
                جمع ریز {formatNumber(data.depositCount, s)} واریزی برابر{' '}
                <span dir="ltr" className={num}>
                  {toman(data.depositTotalMinor)}
                </span>{' '}
                تومان است، در حالی که جمع اعلام‌شده{' '}
                <span dir="ltr" className={num}>
                  {toman(data.declaredTotalMinor)}
                </span>{' '}
                تومان بوده است؛ اختلاف{' '}
                <b>
                  <span dir="ltr" className={num}>
                    {toman(Math.abs(diff))}
                  </span>{' '}
                  تومان
                </b>{' '}
                برای بررسی درج شده و در ارقام تغییر داده نشده است.
              </>
            )}
          </p>
        )}
        {data.note && (
          <p className="rounded-[10px] border border-[#dde3ec] bg-[#f8fafc] px-4 py-2.5 text-[13px] leading-[1.9]">
            <b>توضیح: </b>
            {data.note}
          </p>
        )}
      </section>

      {data.cashReceipts.length > 0 && (
        <section className="flex flex-col gap-2.5">
          <SectionTitle>دریافت‌های نقدی ارزی</SectionTitle>
          <table className="w-full border-collapse">
            <thead className="[display:table-header-group]">
              <tr className={NAVY}>
                {['ردیف', 'تاریخ', 'شرح / کد پیگیری', 'مبلغ'].map((h) => (
                  <th key={h} className={th}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.cashReceipts.map((d, i) => (
                <tr key={d.id} className={cn('[break-inside:avoid]', i % 2 === 1 && 'bg-[#f8fafc]')}>
                  <td className={td}>{formatNumber(i + 1, s)}</td>
                  <td className={td}>{formatDate(d.occurredOn, s)}</td>
                  <td className={td}>{d.trackingCode ? applyDigits(d.trackingCode, s) : '—'}</td>
                  <td className={cn(td, 'font-bold')}>
                    <span dir="ltr" className={num}>
                      {money(d.amountMinor, d.currency)}
                    </span>{' '}
                    <span className="text-[11.5px] font-normal text-[#6b7686]">
                      {currencyName(d.currency)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {data.deposits.length > 0 && (
        <section className="flex flex-col gap-2.5 [break-before:page]">
          <div className="flex items-end justify-between">
            <h2 className="text-[22px] leading-[1.5] font-bold text-[#16294a]">ریز واریزی‌های تومانی</h2>
            <span className="text-[12.5px] text-[#6b7686]">
              مشتری: {data.customer.name} · کد {applyDigits(data.customer.code, s)} ·{' '}
              {formatNumber(data.depositCount, s)} واریزی
            </span>
          </div>
          <table className="w-full border-collapse">
            <thead className="[display:table-header-group]">
              <tr className={NAVY}>
                {['ردیف', 'تاریخ', 'کد پیگیری', 'مبلغ (تومان)', 'جمع تجمعی (تومان)'].map((h) => (
                  <th key={h} className={th}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.deposits.map((d, i) => (
                <tr key={d.id} className={cn('[break-inside:avoid]', i % 2 === 1 && 'bg-[#f8fafc]')}>
                  <td className={cn(td, 'text-[#6b7686]')}>{formatNumber(i + 1, s)}</td>
                  <td className={td}>{formatDate(d.occurredOn, s)}</td>
                  <td className={td}>
                    <span dir="ltr" className={num}>
                      {d.trackingCode ? applyDigits(d.trackingCode, s) : '—'}
                    </span>
                  </td>
                  <td className={cn(td, 'font-bold')}>
                    <span dir="ltr" className={num}>
                      {toman(d.amountMinor)}
                    </span>
                  </td>
                  <td className={cn(td, 'text-[#0f766e]')}>
                    <span dir="ltr" className={num}>
                      {toman(d.runningMinor)}
                    </span>
                  </td>
                </tr>
              ))}
              <tr className={cn('[break-inside:avoid]', TEAL)}>
                <td colSpan={3} className={cn(th, 'text-[13.5px]')}>
                  جمع کل {formatNumber(data.depositCount, s)} فقره
                </td>
                <td className={cn(th, 'text-[13.5px]')}>
                  <span dir="ltr" className={num}>
                    {toman(data.depositTotalMinor)}
                  </span>
                </td>
                <td className={cn(th, 'text-[13.5px]')}>
                  <span dir="ltr" className={num}>
                    {toman(data.depositTotalMinor)}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
          <p className="text-[12px] text-[#6b7686]">
            اعداد و کدهای پیگیری مطابق اطلاعات ارسالی درج شده‌اند. صفر ابتدایی کدهای پیگیری حفظ شده است.
          </p>
        </section>
      )}
    </div>
  );
}
