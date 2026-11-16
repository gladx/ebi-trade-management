import { useState } from 'react';
import { Link } from 'react-router';

import { balanceRows } from '../../shared/balance';
import { currencyLabel, sortCurrencies } from '../../shared/currencies';
import { applyDigits, formatDate, todayISO } from '../../shared/format';
import { Page, Toolbar } from '../app/Shell';
import { DatePicker } from '../components/pickers';
import { Money, Panel } from '../components/table';
import { useCan } from '../lib/me';
import { useBalanceReport } from '../lib/queries';
import { useSettings } from '../lib/settings';
import { Badge, EmptyState, ErrorState, FilterChip, Skeleton } from '../ui/display';

/** «گزارش مانده‌ها»: every customer with something open, one column per currency, as of a day. */
export function ReportsPage() {
  const s = useSettings();
  const can = useCan();
  const [asOf, setAsOf] = useState(todayISO());
  const [all, setAll] = useState(false);
  const report = useBalanceReport(asOf);
  const data = report.data;
  const currencies = data ? sortCurrencies(Object.keys(data.totals)) : [];
  const rows = data?.rows.filter((r) => all || balanceRows(r.balances).length > 0) ?? [];

  return (
    <Page
      title="گزارش مانده‌ها"
      subtitle={data ? `ماندهٔ هر مشتری تا پایان ${formatDate(data.asOf, s)}` : undefined}
    >
      <Toolbar>
        <DatePicker
          value={asOf}
          onChange={(v) => v && setAsOf(v)}
          placeholder="تا تاریخ"
          className="h-11 lg:w-48"
        />
        <FilterChip on={all} onClick={() => setAll((v) => !v)} className="h-11 justify-center">
          همهٔ مشتریان
        </FilterChip>
      </Toolbar>

      {report.isError ? (
        <ErrorState onRetry={() => report.refetch()} />
      ) : !data ? (
        <Skeleton className="h-72 rounded-[16px]" />
      ) : (
        <>
          <Panel title="جمع ماندهٔ مشتریان">
            {currencies.length === 0 ? (
              <p className="text-s text-muted">همهٔ حساب‌ها تسویه است.</p>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {currencies.map((c) => (
                  <li key={c} className="flex flex-col rounded-[12px] bg-surface-2 px-3.5 py-2.5">
                    <span className="text-c text-muted">{currencyLabel(c)}</span>
                    <Money
                      minor={data.totals[c] ?? 0}
                      currency={c}
                      sign="auto"
                      tone="balance"
                      code={false}
                      className="text-[18px]"
                    />
                  </li>
                ))}
              </ul>
            )}
            <p className="text-c text-muted">مثبت = طلب مشتریان از ما؛ منفی = بدهی مشتریان.</p>
          </Panel>

          {rows.length === 0 ? (
            <EmptyState icon="chart" tone="muted" title="مانده‌ای برای نمایش نیست">
              در این تاریخ همهٔ حساب‌ها تسویه است.
            </EmptyState>
          ) : (
            <div className="overflow-x-auto rounded-[14px] border border-line bg-surface">
              <table className="w-full border-collapse text-[14px]">
                <thead>
                  <tr className="border-b border-line bg-surface-2">
                    <th className="px-3.5 py-2.5 text-start text-[12.5px] font-semibold text-muted">مشتری</th>
                    <th className="px-3.5 py-2.5 text-start text-[12.5px] font-semibold text-muted">کد</th>
                    {currencies.map((c) => (
                      <th
                        key={c}
                        className="px-3.5 py-2.5 text-start text-[12.5px] font-semibold whitespace-nowrap text-muted"
                      >
                        {currencyLabel(c)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-b border-line last:border-b-0">
                      <td className="px-3.5 py-2.5">
                        <span className="flex items-center gap-2">
                          {can('customers') ? (
                            <Link
                              to={`/customers/${r.id}`}
                              className="font-semibold text-ink hover:text-primary"
                            >
                              {r.name}
                            </Link>
                          ) : (
                            <span className="font-semibold">{r.name}</span>
                          )}
                          {r.disabled && <Badge kind="disabled" />}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-muted">
                        <span dir="ltr" className="[unicode-bidi:isolate]">
                          {applyDigits(r.code, s)}
                        </span>
                      </td>
                      {currencies.map((c) => (
                        <td key={c} className="px-3.5 py-2.5">
                          {r.balances[c] ? (
                            <Money
                              minor={r.balances[c]}
                              currency={c}
                              sign="auto"
                              tone="balance"
                              code={false}
                            />
                          ) : (
                            <span className="text-muted">—</span>
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </Page>
  );
}
