import type { ReactNode } from 'react';

import type { StatementData } from '../../shared/api-types';
import { HAVALEH_STATUS_LABELS } from '../../shared/balance';
import { BRAND_LATIN } from '../../shared/copy';
import { BASE_CURRENCY, currencyName } from '../../shared/currencies';
import {
  applyDigits,
  type DisplaySettings,
  formatAmount,
  formatDate,
  formatDateRange,
  formatNumber,
} from '../../shared/format';
import { logoMarkDataUri } from '../../shared/logo';
import { countWord, havalehOrdinal } from '../../shared/statement';
import type { StatementStyle } from '../../shared/statement-settings';
import { cn } from '../ui/cn';

/**
 * The two looks of a statement (Settings → «صورتحساب», chosen by «مدیر سیستم»). «اداری» is black and grey
 * on white, with ruled tables and no filled bands, as a printed office document; «رنگی» keeps the navy and
 * teal of the sample statements. Every class is written out here, so the document stylesheet's macro finds it.
 */
export const LOOKS = {
  formal: {
    page: 'text-[#111827]',
    muted: 'text-[#4b5563]',
    header: 'border-b-2 border-[#111827] pb-3',
    headerOrg: 'text-[12.5px] text-[#4b5563]',
    headerTitle: 'text-[24px] leading-[1.45] font-bold text-[#111827]',
    box: 'rounded-[4px] border border-[#d1d5db] bg-white',
    boxLabel: 'text-[11.5px] text-[#4b5563]',
    card: 'rounded-[4px] border border-[#d1d5db] bg-white',
    cardAccent: 'rounded-[4px] border-2 border-[#111827] bg-[#f3f4f6]',
    cardMuted: 'text-[#4b5563]',
    cardAccentMuted: 'text-[#374151]',
    section: 'border-b border-[#9ca3af] pb-1 text-[15px] leading-[1.5] font-bold text-[#111827]',
    table: 'border border-[#d1d5db]',
    headRow: 'border-b border-[#9ca3af] bg-[#f3f4f6] text-[#111827]',
    totalRow: 'border-t-2 border-[#374151] bg-[#e5e7eb] text-[#111827]',
    totalDivider: 'border-s border-[#d1d5db]',
    zebra: 'bg-[#fafafa]',
    cell: 'border-b border-[#e5e7eb]',
    status: 'font-semibold text-[#111827]',
    running: 'text-[#374151]',
    positive: 'text-[#111827]',
    negative: 'text-[#111827]',
    note: 'rounded-[4px] border border-[#d1d5db] bg-[#f9fafb]',
    notice: 'rounded-[4px] border border-[#9ca3af] bg-[#f3f4f6]',
    diffRow: 'bg-[#f3f4f6] text-[#111827]',
    chip: 'rounded-[4px] border border-[#9ca3af] text-[#111827]',
    detailTitle: 'text-[20px] leading-[1.5] font-bold text-[#111827]',
    footerRule: 'border-t border-[#9ca3af]',
    logo: '#111827',
  },
  colorful: {
    page: 'text-[#1c2433]',
    muted: 'text-[#6b7686]',
    header: 'rounded-[12px] bg-[#16294a] px-7 py-4 text-white',
    headerOrg: 'text-[12.5px] text-[#c9d6ea]',
    headerTitle: 'text-[24px] leading-[1.45] font-bold',
    box: 'rounded-[10px] border border-[#dde3ec] bg-[#f8fafc]',
    boxLabel: 'text-[11.5px] text-[#6b7686]',
    card: 'rounded-[10px] border border-[#dde3ec] bg-[#f3f6fa]',
    cardAccent: 'rounded-[10px] border border-[#0f766e] bg-[#0f766e] text-white',
    cardMuted: 'text-[#6b7686]',
    cardAccentMuted: 'text-white',
    section:
      'border-s-4 border-[#0f766e] bg-[#f3f6fa] px-3 py-1.5 text-[16px] leading-[1.5] font-bold text-[#16294a]',
    table: '',
    headRow: 'bg-[#16294a] text-white',
    totalRow: 'bg-[#0f766e] text-white',
    totalDivider: '',
    zebra: 'bg-[#f8fafc]',
    cell: 'border-b border-[#e3e8ef]',
    status: 'font-bold text-[#0f766e]',
    running: 'text-[#0f766e]',
    positive: 'text-[#0f766e]',
    negative: 'text-[#b42318]',
    note: 'rounded-[10px] border border-[#dde3ec] bg-[#f8fafc]',
    notice: 'rounded-[10px] border border-[#ecd9a6] bg-[#fdf6e3]',
    diffRow: 'bg-[#fdf6e3] text-[#7a5a00]',
    chip: 'rounded-full border border-[#dde3ec] bg-[#f3f6fa] text-[#16294a]',
    detailTitle: 'text-[22px] leading-[1.5] font-bold text-[#16294a]',
    footerRule: 'border-t border-[#e3e8ef]',
    logo: '#ffffff',
  },
} satisfies Record<StatementStyle, Record<string, string>>;

export type Look = (typeof LOOKS)[StatementStyle];

/** Bottom of every page: the closing note on the last one, then the page label. */
export function DocumentFooter({
  note,
  page,
  formal,
}: {
  note?: string;
  page?: ReactNode;
  formal?: boolean;
}) {
  const look = formal ? LOOKS.formal : LOOKS.colorful;
  return (
    <div className={cn('flex flex-col gap-1.5', note && cn('pt-3', look.footerRule))}>
      {note && <p className={cn('text-[12px] leading-[1.8]', look.muted)}>{note}</p>}
      <div className={cn('flex items-center justify-center text-[12px]', look.muted)}>{page}</div>
    </div>
  );
}

function Note({ look, text }: { look: Look; text: string }) {
  if (!text.trim()) return null;
  return <p className={cn('text-[12px] leading-[1.8] whitespace-pre-line', look.muted)}>{text}</p>;
}

export function SectionTitle({ look, children }: { look: Look; children: ReactNode }) {
  return <h2 className={look.section}>{children}</h2>;
}

export function Head({ look, cols }: { look: Look; cols: string[] }) {
  return (
    <thead className="[display:table-header-group]">
      <tr className={look.headRow}>
        {cols.map((h) => (
          <th key={h} className={th}>
            {h}
          </th>
        ))}
      </tr>
    </thead>
  );
}

export const th = 'px-2.5 py-2 text-center text-[12.5px] font-bold whitespace-nowrap';
export const td = 'px-2.5 py-1.5 text-center text-[13px] whitespace-nowrap';
export const num = '[unicode-bidi:isolate]';

/**
 * The A4 statement (794 CSS px wide) the server turns into a PDF: summary, havalehs, payouts to suppliers,
 * closing balances and the reconciliation note, the deposits per day (when asked for), then the deposits one
 * by one with their running total. Each table can carry the organisation's note under it. Always paper.
 */
export function StatementDocument({ data, settings: s }: { data: StatementData; settings: DisplaySettings }) {
  const look: Look = LOOKS[data.statementSettings.style];
  const notes = data.statementSettings.notes;
  const money = (minor: number, currency: string) => formatAmount(minor, currency, s, 'none');
  const signed = (minor: number, currency: string) => formatAmount(minor, currency, s, 'auto');
  const toman = (minor: number) => money(minor, BASE_CURRENCY);
  const tomanClosing = data.closing[BASE_CURRENCY] ?? 0;
  const tomanOpening = data.opening[BASE_CURRENCY] ?? 0;
  const single = data.currencies.length === 1 ? data.currencies[0]! : null;
  const period = data.from ? formatDateRange(data.from, data.to, s) : `تا ${formatDate(data.to, s)}`;
  const diff = data.differenceMinor;
  const showDaily = data.dailySummary && data.daily.length > 0;

  const ltr = (text: string) => (
    <span dir="ltr" className={num}>
      {text}
    </span>
  );
  const row = (i: number) => cn('[break-inside:avoid]', i % 2 === 1 && look.zebra);
  const cell = (extra?: string) => cn(td, look.cell, extra);
  const total = (extra?: string) => cn(th, 'text-[13.5px]', look.totalDivider, extra);
  let sectionNo = 0;
  const next = () => formatNumber(++sectionNo, { digits: 'persian' });

  /** The closing balance of the tomans and of each currency, with the sum it comes from. */
  const balances = [
    {
      label: 'ماندهٔ تومانی',
      currency: BASE_CURRENCY,
      unit: 'تومان',
      minor: tomanClosing,
      word: tomanClosing > 0 ? 'مازاد واریزی مشتری' : tomanClosing < 0 ? 'بدهی مشتری' : 'تسویه',
      formula: (
        <>
          {tomanOpening !== 0 && <>ماندهٔ قبل {ltr(signed(tomanOpening, BASE_CURRENCY))} + </>}
          واریزی‌ها {ltr(toman(data.depositTotalMinor))} − حواله‌ها {ltr(toman(data.havalehBaseMinor))}
        </>
      ),
    },
    ...data.currencies.map((c) => ({
      label: `ماندهٔ ${currencyName(c.currency)}`,
      currency: c.currency,
      unit: currencyName(c.currency),
      minor: c.closing,
      word: c.closing > 0 ? 'طلب مشتری' : c.closing < 0 ? 'بدهی مشتری' : 'تسویه',
      formula: (
        <>
          {c.opening !== 0 && <>ماندهٔ قبل {ltr(signed(c.opening, c.currency))} + </>}
          حواله‌ها {ltr(money(c.havalehs, c.currency))}
          {c.cash > 0 && <> + نقدی {ltr(money(c.cash, c.currency))}</>} − پرداخت‌ها{' '}
          {ltr(money(c.payouts, c.currency))}
        </>
      ),
    })),
  ];

  /** Declared against recorded deposits: under the deposits it is about, or with the balances when the period has none. */
  const reconciliation = diff !== null && data.declaredTotalMinor !== null && (
    <p className={cn('px-4 py-2.5 text-[13px] leading-[1.9]', diff === 0 ? look.note : look.notice)}>
      <b>یادداشت تطبیق: </b>
      {diff === 0 ? (
        <>
          جمع ریز {formatNumber(data.depositCount, s)} واریزی با جمع اعلام‌شدهٔ مشتری (
          {ltr(toman(data.declaredTotalMinor))} تومان) مطابق است.
        </>
      ) : (
        <>
          جمع ریز {formatNumber(data.depositCount, s)} واریزی برابر {ltr(toman(data.depositTotalMinor))} تومان
          است، در حالی که جمع اعلام‌شده {ltr(toman(data.declaredTotalMinor))} تومان بوده است؛ اختلاف{' '}
          <b>{ltr(toman(Math.abs(diff)))} تومان</b> برای بررسی درج شده و در ارقام تغییر داده نشده است.
        </>
      )}
    </p>
  );

  const summaryCard = (label: string, value: string, unit: string, accent?: boolean) => (
    <div
      className={cn(
        'flex flex-1 flex-col items-center gap-0.5 px-2 py-2.5 text-center',
        accent ? look.cardAccent : look.card,
      )}
    >
      <span className={cn('text-[12.5px]', accent ? look.cardAccentMuted : look.cardMuted)}>{label}</span>
      <b dir="ltr" className="text-[19px] leading-[1.4] font-bold [unicode-bidi:isolate]">
        {value}
      </b>
      <span className={cn('text-[12px]', accent ? look.cardAccentMuted : look.cardMuted)}>{unit}</span>
    </div>
  );

  const perCurrency = (pick: (c: StatementData['currencies'][number]) => number) =>
    data.currencies
      .filter((c) => pick(c) > 0)
      .map((c) => (
        <span key={c.currency} className="block">
          {ltr(money(pick(c), c.currency))} {currencyName(c.currency)}
        </span>
      ));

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
          <span className={look.headerOrg}>{data.orgName} · گزارش مالی و تسویه حساب</span>
          <h1 className={look.headerTitle}>صورتحساب و تسویهٔ حواله‌ها</h1>
        </div>
        {/* The brand: an image, so the renderer needs no SVG support of its own. */}
        <div className="flex flex-none flex-col items-center">
          <img src={logoMarkDataUri(look.logo)} alt="" width={84} height={63} />
          <span dir="ltr" className="-mt-1 text-[14px] font-semibold italic">
            {BRAND_LATIN}
          </span>
        </div>
      </div>

      <div className="flex gap-2.5">
        {[
          ['نام مشتری', data.customer.name],
          ['کد مشتری', applyDigits(data.customer.code, s)],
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
        {summaryCard(
          'جمع واریزی‌های تومانی',
          toman(data.depositTotalMinor),
          `تومان · ${formatNumber(data.depositCount, s)} فقره`,
        )}
        {summaryCard(
          'جمع حواله‌ها',
          toman(data.havalehBaseMinor),
          `تومان · ${formatNumber(data.havalehs.length, s)} حوالهٔ بسته‌شده`,
        )}
        {summaryCard(
          'ماندهٔ تومانی',
          signed(tomanClosing, BASE_CURRENCY),
          `تومان · ${tomanClosing > 0 ? 'مازاد واریزی' : tomanClosing < 0 ? 'بدهی مشتری' : 'تسویه'}`,
          !single,
        )}
        {single &&
          summaryCard(
            `ماندهٔ ${currencyName(single.currency)}`,
            signed(single.closing, single.currency),
            currencyName(single.currency),
            true,
          )}
      </div>

      <section className="flex flex-col gap-2.5">
        <SectionTitle look={look}>
          {next()}. ریز {data.havalehs.length ? `${countWord(data.havalehs.length)} ` : ''}حوالهٔ بسته‌شده
        </SectionTitle>
        {data.havalehs.length === 0 ? (
          <p className={look.muted}>در این دوره حواله‌ای بسته نشده است.</p>
        ) : (
          <table className={cn('w-full border-collapse', look.table)}>
            <Head
              look={look}
              cols={['ردیف', 'عنوان', 'تاریخ بسته‌شدن', 'مبلغ ارزی', 'نرخ (تومان)', 'معادل تومان', 'وضعیت']}
            />
            <tbody>
              {data.havalehs.map((h, i) => (
                <tr key={h.id} className={row(i)}>
                  <td className={cell()}>{formatNumber(i + 1, s)}</td>
                  <td className={cell()}>{havalehOrdinal(i)}</td>
                  <td className={cell()}>{formatDate(h.occurredOn, s)}</td>
                  <td className={cell()}>
                    {ltr(money(h.amountMinor, h.currency))}{' '}
                    <span className={cn('text-[11.5px]', look.muted)}>{currencyName(h.currency)}</span>
                  </td>
                  <td className={cell()}>{ltr(h.rateRials ? toman(h.rateRials) : '—')}</td>
                  <td className={cell()}>{ltr(toman(h.baseAmountMinor))}</td>
                  <td className={cell(look.status)}>{HAVALEH_STATUS_LABELS.closed}</td>
                </tr>
              ))}
              <tr className={cn('[break-inside:avoid]', look.totalRow)}>
                <td colSpan={3} className={total()}>
                  جمع حواله‌ها
                </td>
                <td className={total()}>{perCurrency((c) => c.havalehs)}</td>
                <td className={total()}>—</td>
                <td className={total()}>{ltr(toman(data.havalehBaseMinor))}</td>
                <td className={total()}>{formatNumber(data.havalehs.length, s)} حواله</td>
              </tr>
            </tbody>
          </table>
        )}
        <Note look={look} text={notes.havalehs} />
      </section>

      {data.payouts.length > 0 && (
        <section className="flex flex-col gap-2.5">
          <SectionTitle look={look}>{next()}. پرداخت‌های ارزی به فروشندگان</SectionTitle>
          <table className={cn('w-full border-collapse', look.table)}>
            <Head look={look} cols={['ردیف', 'تاریخ', 'دریافت‌کننده', 'فاکتور', 'مبلغ']} />
            <tbody>
              {data.payouts.map((p, i) => (
                <tr key={p.id} className={row(i)}>
                  <td className={cell()}>{formatNumber(i + 1, s)}</td>
                  <td className={cell()}>{formatDate(p.occurredOn, s)}</td>
                  <td className={cell()}>{p.supplierName}</td>
                  <td className={cell()}>{p.invoiceNumber ? applyDigits(p.invoiceNumber, s) : '—'}</td>
                  <td className={cell('font-bold')}>
                    {ltr(money(p.amountMinor, p.currency))}{' '}
                    <span className={cn('text-[11.5px] font-normal', look.muted)}>
                      {currencyName(p.currency)}
                    </span>
                  </td>
                </tr>
              ))}
              <tr className={cn('[break-inside:avoid]', look.totalRow)}>
                <td colSpan={4} className={total()}>
                  جمع پرداخت‌های ارزی
                </td>
                <td className={total()}>{perCurrency((c) => c.payouts)}</td>
              </tr>
            </tbody>
          </table>
          <Note look={look} text={notes.payouts} />
        </section>
      )}

      <section className="flex flex-col gap-2">
        {/* The heading stays with the balances it announces. */}
        <div className="flex flex-col gap-2 [break-inside:avoid]">
          <SectionTitle look={look}>{next()}. ماندهٔ نهایی حساب</SectionTitle>
          <div className="grid grid-cols-2 gap-2.5">
            {balances.map((b) => (
              <div key={b.label} className={cn('flex flex-col gap-0.5 px-4 py-2.5', look.card)}>
                <div className="flex items-center justify-between gap-3">
                  <b>{b.label}</b>
                  <span className={cn('text-[12px]', look.muted)}>{b.word}</span>
                </div>
                <b className={cn('text-[19px] leading-[1.5]', b.minor < 0 ? look.negative : look.positive)}>
                  {ltr(money(Math.abs(b.minor), b.currency))} {b.unit}
                </b>
                <span className={cn('text-[12px]', look.muted)}>{b.formula}</span>
              </div>
            ))}
          </div>
        </div>
        <Note look={look} text={notes.balances} />
        {data.deposits.length === 0 && reconciliation}
        {data.note && (
          <p className={cn('px-4 py-2.5 text-[13px] leading-[1.9]', look.note)}>
            <b>توضیح: </b>
            {data.note}
          </p>
        )}
      </section>

      {showDaily && (
        <section className="flex flex-col gap-2.5 [break-inside:avoid]">
          <div className="flex items-center justify-between gap-3">
            <SectionTitle look={look}>{next()}. خلاصهٔ واریزی‌ها به تفکیک روز</SectionTitle>
            <span className={cn('flex-none px-3 py-0.5 text-[12.5px]', look.chip)}>
              تعداد کل تراکنش‌ها: {formatNumber(data.depositCount, s)}
            </span>
          </div>
          <table className={cn('w-full border-collapse', look.table)}>
            <Head look={look} cols={['تاریخ', 'تعداد واریزی', 'مبلغ (تومان)', 'مبلغ (ریال)']} />
            <tbody>
              {data.daily.map((d, i) => (
                <tr key={d.date} className={row(i)}>
                  <td className={cell()}>{formatDate(d.date, s)}</td>
                  <td className={cell()}>{formatNumber(d.count, s)}</td>
                  <td className={cell('font-bold')}>{ltr(toman(d.minor))}</td>
                  {/* IRR is stored in rials: the stored amount is the rial figure. */}
                  <td className={cell()}>{ltr(formatNumber(d.minor, s))}</td>
                </tr>
              ))}
              <tr className={cn('[break-inside:avoid]', look.totalRow)}>
                <td className={total()}>جمع کل</td>
                <td className={total()}>{formatNumber(data.depositCount, s)}</td>
                <td className={total()}>{ltr(toman(data.depositTotalMinor))}</td>
                <td className={total()}>{ltr(formatNumber(data.depositTotalMinor, s))}</td>
              </tr>
            </tbody>
          </table>
          <Note look={look} text={notes.daily} />
        </section>
      )}

      {data.cashReceipts.length > 0 && (
        <section className="flex flex-col gap-2.5">
          <SectionTitle look={look}>دریافت‌های نقدی ارزی</SectionTitle>
          <table className={cn('w-full border-collapse', look.table)}>
            <Head look={look} cols={['ردیف', 'تاریخ', 'شرح / کد پیگیری', 'مبلغ']} />
            <tbody>
              {data.cashReceipts.map((d, i) => (
                <tr key={d.id} className={row(i)}>
                  <td className={cell()}>{formatNumber(i + 1, s)}</td>
                  <td className={cell()}>{formatDate(d.occurredOn, s)}</td>
                  <td className={cell()}>{d.trackingCode ? applyDigits(d.trackingCode, s) : '—'}</td>
                  <td className={cell('font-bold')}>
                    {ltr(money(d.amountMinor, d.currency))}{' '}
                    <span className={cn('text-[11.5px] font-normal', look.muted)}>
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
            <h2 className={look.detailTitle}>ریز واریزی‌های تومانی</h2>
            <span className={cn('text-[12.5px]', look.muted)}>
              مشتری: {data.customer.name} · کد {applyDigits(data.customer.code, s)} ·{' '}
              {formatNumber(data.depositCount, s)} واریزی
            </span>
          </div>
          <table className={cn('w-full border-collapse', look.table)}>
            <Head look={look} cols={['ردیف', 'تاریخ', 'کد پیگیری', 'مبلغ (تومان)', 'جمع تجمعی (تومان)']} />
            <tbody>
              {data.deposits.map((d, i) => (
                <tr key={d.id} className={row(i)}>
                  <td className={cell(look.muted)}>{formatNumber(i + 1, s)}</td>
                  <td className={cell()}>{formatDate(d.occurredOn, s)}</td>
                  <td className={cell()}>{ltr(d.trackingCode ? applyDigits(d.trackingCode, s) : '—')}</td>
                  <td className={cell('font-bold')}>{ltr(toman(d.amountMinor))}</td>
                  <td className={cell(look.running)}>{ltr(toman(d.runningMinor))}</td>
                </tr>
              ))}
              <tr className={cn('[break-inside:avoid]', look.totalRow)}>
                <td colSpan={3} className={total()}>
                  جمع کل {formatNumber(data.depositCount, s)} فقره
                </td>
                <td className={total()}>{ltr(toman(data.depositTotalMinor))}</td>
                <td className={total()}>{ltr(toman(data.depositTotalMinor))}</td>
              </tr>
              {diff !== null && diff !== 0 && (
                <tr className={cn('[break-inside:avoid]', look.diffRow)}>
                  <td colSpan={3} className={cn(th, 'text-[13px]')}>
                    اختلاف با جمع اعلام‌شده
                  </td>
                  <td className={cn(th, 'text-[13px]')}>{ltr(signed(diff, BASE_CURRENCY))}</td>
                  <td className={cn(th, 'text-[13px]')}>نیازمند بررسی</td>
                </tr>
              )}
            </tbody>
          </table>
          {reconciliation}
          <Note look={look} text={notes.deposits} />
        </section>
      )}
    </div>
  );
}
