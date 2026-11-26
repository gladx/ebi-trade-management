import type { ExchangerStatementData } from '../../shared/api-types';
import { HAVALEH_STATUS_LABELS } from '../../shared/balance';
import { BRAND_LATIN } from '../../shared/copy';
import { BASE_CURRENCY, currencyName, sortCurrencies } from '../../shared/currencies';
import {
  applyDigits,
  type DisplaySettings,
  formatAmount,
  formatDate,
  formatDateRange,
  formatNumber,
} from '../../shared/format';
import { logoMarkDataUri } from '../../shared/logo';
import { cn } from '../ui/cn';
import { Head, type Look, LOOKS, num, SectionTitle, td, th } from './StatementDocument';

/**
 * An exchanger's statement on A4: the havalehs made with them and the deposits paid through them in a
 * period, each with its date and the customer it was for, and the totals. Same looks as the customer's
 * statement (the organisation's chosen style). Always paper.
 */
export function ExchangerStatementDocument({
  data,
  settings: s,
}: {
  data: ExchangerStatementData;
  settings: DisplaySettings;
}) {
  const look: Look = LOOKS[data.style];
  const money = (minor: number, currency: string) => formatAmount(minor, currency, s, 'none');
  const period = data.from ? formatDateRange(data.from, data.to, s) : `تا ${formatDate(data.to, s)}`;
  const ltr = (text: string) => (
    <span dir="ltr" className={num}>
      {text}
    </span>
  );
  const row = (i: number) => cn('[break-inside:avoid]', i % 2 === 1 && look.zebra);
  const cell = (extra?: string) => cn(td, look.cell, extra);
  const total = (extra?: string) => cn(th, 'text-[13.5px]', look.totalDivider, extra);
  const who = (name: string, code: string) => `${name} (${applyDigits(code, s)})`;

  const depositCurrencies = sortCurrencies(Object.keys(data.depositTotals));
  const havalehCurrencies = sortCurrencies(Object.keys(data.havalehTotals));

  const card = (label: string, lines: string[], sub: string) => (
    <div className={cn('flex flex-1 flex-col items-center gap-0.5 px-2 py-2.5 text-center', look.card)}>
      <span className={cn('text-[12.5px]', look.cardMuted)}>{label}</span>
      {lines.length === 0 ? (
        <b className="text-[19px] leading-[1.4]">—</b>
      ) : (
        lines.map((l) => (
          <b key={l} dir="ltr" className="text-[17px] leading-[1.4] font-bold [unicode-bidi:isolate]">
            {l}
          </b>
        ))
      )}
      <span className={cn('text-[12px]', look.cardMuted)}>{sub}</span>
    </div>
  );

  return (
    <div
      data-statement
      dir="rtl"
      className={cn(
        'light flex w-[794px] flex-col gap-4 bg-white px-11 font-sans text-[14px] leading-[1.75]',
        look.page,
      )}
    >
      <div className={cn('flex items-center justify-between gap-6', look.header)}>
        <div className="flex flex-col gap-1">
          <span className={look.headerOrg}>{data.orgName} · گزارش مالی</span>
          <h1 className={look.headerTitle}>صورتحساب صراف</h1>
        </div>
        <div className="flex flex-none flex-col items-center">
          <img src={logoMarkDataUri(look.logo)} alt="" width={84} height={63} />
          <span dir="ltr" className="-mt-1 text-[14px] font-semibold italic">
            {BRAND_LATIN}
          </span>
        </div>
      </div>

      <div className="flex gap-2.5">
        {[
          ['نام صراف', data.exchanger.name],
          ['دورهٔ گزارش', period],
          ['تاریخ صدور', formatDate(data.issuedOn, s)],
        ].map(([k, v]) => (
          <div key={k} className={cn('flex flex-1 flex-col px-3.5 py-2', look.box)}>
            <span className={look.boxLabel}>{k}</span>
            <b className="text-[14px]">{v}</b>
          </div>
        ))}
      </div>

      <div className="flex gap-2.5">
        {card(
          'جمع واریزی‌ها',
          depositCurrencies.map(
            (c) =>
              `${money(data.depositTotals[c] ?? 0, c)} ${c === BASE_CURRENCY ? 'تومان' : currencyName(c)}`,
          ),
          `${formatNumber(data.deposits.length, s)} واریزی`,
        )}
        {card(
          'جمع حواله‌های بسته‌شده',
          havalehCurrencies.map((c) => `${money(data.havalehTotals[c] ?? 0, c)} ${currencyName(c)}`),
          `${formatNumber(data.closedHavalehCount, s)} حواله · ${money(data.havalehBaseMinor, BASE_CURRENCY)} تومان`,
        )}
      </div>

      <section className="flex flex-col gap-2.5">
        <SectionTitle look={look}>حواله‌ها</SectionTitle>
        {data.havalehs.length === 0 ? (
          <p className={cn('text-[13px]', look.muted)}>در این دوره حواله‌ای با این صراف ثبت نشده است.</p>
        ) : (
          <table className={cn('w-full border-collapse', look.table)}>
            <Head
              look={look}
              cols={['ردیف', 'تاریخ', 'مشتری', 'حواله', 'مبلغ ارزی', 'نرخ (تومان)', 'معادل (تومان)', 'وضعیت']}
            />
            <tbody>
              {data.havalehs.map((h, i) => (
                <tr key={h.id} className={row(i)}>
                  <td className={cell(look.muted)}>{formatNumber(i + 1, s)}</td>
                  <td className={cell()}>{formatDate(h.occurredOn, s)}</td>
                  <td className={cell('whitespace-normal')}>{who(h.customerName, h.customerCode)}</td>
                  <td className={cell()}>{formatNumber(h.seq, s)}</td>
                  <td className={cell('font-bold')}>
                    {h.amountMinor > 0 ? (
                      <>
                        {ltr(money(h.amountMinor, h.currency))}{' '}
                        <span className={cn('text-[11.5px] font-normal', look.muted)}>
                          {currencyName(h.currency)}
                        </span>
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className={cell()}>{h.rateRials ? ltr(money(h.rateRials, BASE_CURRENCY)) : '—'}</td>
                  <td className={cell()}>
                    {h.baseAmountMinor > 0 ? ltr(money(h.baseAmountMinor, BASE_CURRENCY)) : '—'}
                  </td>
                  <td className={cell(h.status === 'closed' ? look.status : look.muted)}>
                    {HAVALEH_STATUS_LABELS[h.status]}
                  </td>
                </tr>
              ))}
              <tr className={cn('[break-inside:avoid]', look.totalRow)}>
                <td colSpan={4} className={total()}>
                  جمع {formatNumber(data.closedHavalehCount, s)} حوالهٔ بسته‌شده
                </td>
                <td className={total()}>
                  {havalehCurrencies.map((c) => (
                    <span key={c} className="block">
                      {ltr(money(data.havalehTotals[c] ?? 0, c))} {currencyName(c)}
                    </span>
                  ))}
                </td>
                <td className={total()} />
                <td className={total()}>{ltr(money(data.havalehBaseMinor, BASE_CURRENCY))}</td>
                <td className={total()} />
              </tr>
            </tbody>
          </table>
        )}
      </section>

      <section className="flex flex-col gap-2.5">
        <SectionTitle look={look}>واریزی‌ها</SectionTitle>
        {data.deposits.length === 0 ? (
          <p className={cn('text-[13px]', look.muted)}>
            در این دوره واریزی‌ای از طریق این صراف ثبت نشده است.
          </p>
        ) : (
          <table className={cn('w-full border-collapse', look.table)}>
            <Head look={look} cols={['ردیف', 'تاریخ', 'مشتری', 'کد پیگیری', 'مبلغ']} />
            <tbody>
              {data.deposits.map((d, i) => (
                <tr key={d.id} className={row(i)}>
                  <td className={cell(look.muted)}>{formatNumber(i + 1, s)}</td>
                  <td className={cell()}>{formatDate(d.occurredOn, s)}</td>
                  <td className={cell('whitespace-normal')}>{who(d.customerName, d.customerCode)}</td>
                  <td className={cell()}>{ltr(d.trackingCode ? applyDigits(d.trackingCode, s) : '—')}</td>
                  <td className={cell('font-bold')}>
                    {ltr(money(d.amountMinor, d.currency))}{' '}
                    <span className={cn('text-[11.5px] font-normal', look.muted)}>
                      {d.currency === BASE_CURRENCY ? 'تومان' : currencyName(d.currency)}
                    </span>
                  </td>
                </tr>
              ))}
              {depositCurrencies.map((c) => (
                <tr key={c} className={cn('[break-inside:avoid]', look.totalRow)}>
                  <td colSpan={4} className={total()}>
                    جمع کل ({c === BASE_CURRENCY ? 'تومان' : currencyName(c)})
                  </td>
                  <td className={total()}>{ltr(money(data.depositTotals[c] ?? 0, c))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
