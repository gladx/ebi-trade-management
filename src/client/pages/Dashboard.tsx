import { type ReactNode, useState } from 'react';
import { Link } from 'react-router';

import { balanceRows } from '../../shared/balance';
import { ACTION_LABELS } from '../../shared/copy';
import { currencyLabel, sortCurrencies } from '../../shared/currencies';
import { formatDateTime, formatNumber, todayISO } from '../../shared/format';
import { Brand, Page, useNav } from '../app/Shell';
import { DepositForm, HavalehForm, InvoiceForm, PayoutForm } from '../components/forms';
import { NotesPanel } from '../components/NotesPanel';
import { BalanceChips, Money, Panel } from '../components/table';
import { useAuthedMe, useCan } from '../lib/me';
import { useActivity, useBalanceReport } from '../lib/queries';
import { useSettings } from '../lib/settings';
import { Button } from '../ui/Button';
import { Skeleton } from '../ui/display';
import { Icon } from '../ui/Icon';

type Quick = 'deposit' | 'havaleh' | 'payout' | 'invoice' | null;

/** «داشبورد»: quick entry, what customers have open, and the latest activity, each only for roles that may see it. */
export function DashboardPage() {
  const me = useAuthedMe();
  const can = useCan();
  const s = useSettings();
  const nav = useNav();
  const [quick, setQuick] = useState<Quick>(null);
  const report = useBalanceReport(todayISO(), can('reports'));
  const activity = useActivity({ limit: 8 }, can('activity'));
  const quickActions: {
    key: Exclude<Quick, null>;
    label: string;
    icon: 'down' | 'swap' | 'up' | 'file';
    show: boolean;
  }[] = [
    { key: 'deposit', label: 'ثبت واریزی', icon: 'down', show: can('deposits', 'edit') },
    { key: 'havaleh', label: 'ثبت حواله', icon: 'swap', show: can('havalehs', 'edit') },
    { key: 'payout', label: 'ثبت پرداخت ارزی', icon: 'up', show: can('payouts', 'edit') },
    { key: 'invoice', label: 'ثبت فاکتور', icon: 'file', show: can('invoices', 'edit') },
  ];
  const shown = quickActions.filter((a) => a.show);
  const open = report.data?.rows.filter((r) => balanceRows(r.balances).length > 0) ?? [];
  const totals = report.data ? sortCurrencies(Object.keys(report.data.totals)) : [];
  const log = activity.data?.pages[0]?.items ?? [];
  const nothing = shown.length === 0 && !can('reports') && !can('activity');

  return (
    <Page
      // The role is named for managers (the technical manager and those who see the users), not for staff.
      title={me.role.system || can('users') ? `${me.name} (${me.role.name})` : me.name}
      top={
        // Phones have no sidebar: the brand heads the home page.
        <div className="border-b border-line pb-3 lg:hidden">
          <Brand />
        </div>
      }
    >
      {shown.length > 0 && (
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {shown.map((a) => (
            <Button key={a.key} variant="tonal" size="lg" icon={a.icon} onClick={() => setQuick(a.key)}>
              {a.label}
            </Button>
          ))}
        </div>
      )}

      {can('reports') && (
        <Panel
          title="جمع ماندهٔ مشتریان"
          action={
            <Link to="/reports" className="text-s font-semibold">
              گزارش کامل
            </Link>
          }
        >
          {!report.data ? (
            <Skeleton className="h-16" />
          ) : totals.length === 0 ? (
            <p className="text-s text-muted">همهٔ حساب‌ها تسویه است.</p>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {totals.map((c) => (
                <li key={c} className="flex flex-col rounded-[12px] bg-surface-2 px-3.5 py-2.5">
                  <span className="text-c text-muted">{currencyLabel(c)}</span>
                  <Money
                    minor={report.data.totals[c] ?? 0}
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
        </Panel>
      )}

      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        {can('reports') && (
          <Panel title={`مشتریان دارای مانده${report.data ? ` (${formatNumber(open.length, s)})` : ''}`}>
            {!report.data ? (
              <Skeleton className="h-40" />
            ) : open.length === 0 ? (
              <p className="text-s text-muted">مانده‌ای باز نیست.</p>
            ) : (
              <ul className="flex flex-col">
                {open.slice(0, 8).map((r) => (
                  <Row key={r.id} to={can('customers') ? `/customers/${r.id}` : undefined}>
                    {/* The name keeps its room; the chips wrap beside it on a narrow screen. */}
                    <span className="max-w-[45%] flex-none truncate font-semibold">{r.name}</span>
                    <BalanceChips balances={r.balances} className="min-w-0 flex-1 justify-end" />
                  </Row>
                ))}
              </ul>
            )}
          </Panel>
        )}

        <NotesPanel />

        {can('activity') && (
          <Panel
            title="آخرین فعالیت‌ها"
            action={
              <Link to="/activity" className="text-s font-semibold">
                همه
              </Link>
            }
          >
            {activity.isPending ? (
              <Skeleton className="h-40" />
            ) : log.length === 0 ? (
              <p className="text-s text-muted">فعالیتی ثبت نشده است.</p>
            ) : (
              <ul className="flex flex-col">
                {log.map((a) => (
                  <li key={a.id} className="flex flex-col border-b border-line py-2 last:border-b-0">
                    <span className="text-s">{a.summary}</span>
                    <span className="text-c text-muted">
                      {a.userName ?? 'ناشناس'} · {ACTION_LABELS[a.action]} · {formatDateTime(a.createdAt, s)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        )}
      </div>

      {nothing && (
        <Panel title="بخش‌های شما">
          <ul className="grid gap-2 sm:grid-cols-2">
            {nav
              .filter((n) => n.to !== '/')
              .map((n) => (
                <li key={n.to}>
                  <Link
                    to={n.to}
                    className="flex h-12 items-center gap-3 rounded-[12px] bg-surface-2 px-3.5 font-semibold text-ink"
                  >
                    <Icon name={n.icon} />
                    {n.label}
                  </Link>
                </li>
              ))}
          </ul>
        </Panel>
      )}

      {quick === 'deposit' && <DepositForm onClose={() => setQuick(null)} />}
      {quick === 'havaleh' && <HavalehForm onClose={() => setQuick(null)} />}
      {quick === 'payout' && <PayoutForm onClose={() => setQuick(null)} />}
      {quick === 'invoice' && <InvoiceForm onClose={() => setQuick(null)} />}
    </Page>
  );
}

function Row({ to, children }: { to?: string; children: ReactNode }) {
  const cls = 'flex items-center gap-3 border-b border-line py-2 text-ink last:border-b-0';
  return (
    <li>
      {to ? (
        <Link to={to} className={`${cls} hover:text-primary`}>
          {children}
        </Link>
      ) : (
        <div className={cls}>{children}</div>
      )}
    </li>
  );
}
