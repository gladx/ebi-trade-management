import { QueryClientProvider } from '@tanstack/react-query';
import { Direction } from 'radix-ui';
import { type ReactNode, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router';

import { DEFAULT_SETTINGS } from '../../shared/format';
import type { Section } from '../../shared/permissions';
import { setUnauthenticatedHandler } from '../lib/api';
import { MeContext, useCan } from '../lib/me';
import { qk, queryClient, useMe } from '../lib/queries';
import { SettingsProvider } from '../lib/settings';
import { ActivityPage } from '../pages/Activity';
import { CustomerPage, CustomersPage } from '../pages/Customers';
import { DashboardPage } from '../pages/Dashboard';
import { LoginPage } from '../pages/Login';
import { NotesPage } from '../pages/Notes';
import {
  DepositsPage,
  ExchangersPage,
  HavalehsPage,
  InvoicesPage,
  PayoutsPage,
  SuppliersPage,
} from '../pages/Records';
import { ReportsPage } from '../pages/Reports';
import { SettingsPage } from '../pages/Settings';
import { UsersPage } from '../pages/Users';
import { EmptyState } from '../ui/display';
import { Spinner } from '../ui/Icon';
import { TooltipProvider } from '../ui/overlay';
import { ErrorBoundary, OfflineNotice } from './Resilience';
import { Page, Shell } from './Shell';

function Pending() {
  return (
    <div
      className="grid min-h-dvh place-items-center text-primary"
      role="status"
      aria-label="در حال بارگذاری"
    >
      <Spinner size="xl" />
    </div>
  );
}

function RequireAuth({ children }: { children: ReactNode }) {
  const me = useMe();
  const location = useLocation();
  if (me.isPending) return <Pending />;
  if (!me.data) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return <MeContext.Provider value={me.data}>{children}</MeContext.Provider>;
}

/** A page of a section the role does not open: said plainly instead of an empty or broken screen. */
function Guard({ section, children }: { section: Section; children: ReactNode }) {
  const can = useCan();
  if (can(section)) return children;
  return (
    <Page title="دسترسی ندارید">
      <EmptyState icon="lock" tone="muted" title="این بخش برای نقش شما باز نیست">
        اگر به آن نیاز دارید، از مدیر سیستم بخواهید دسترسی نقش شما را تغییر دهد.
      </EmptyState>
    </Page>
  );
}

function SettingsFromMe({ children }: { children: ReactNode }) {
  const me = useMe();
  return (
    <SettingsProvider value={{ ...DEFAULT_SETTINGS, ...me.data?.settings }}>{children}</SettingsProvider>
  );
}

function UnauthenticatedRedirect() {
  const navigate = useNavigate();
  useEffect(() => {
    setUnauthenticatedHandler(() => {
      queryClient.setQueryData(qk.me, null);
      navigate('/login', { replace: true });
    });
  }, [navigate]);
  return null;
}

const guarded = (section: Section, page: ReactNode) => <Guard section={section}>{page}</Guard>;

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Direction.Provider dir="rtl">
        <TooltipProvider delayDuration={200}>
          <BrowserRouter>
            <UnauthenticatedRedirect />
            <OfflineNotice />
            <SettingsFromMe>
              <ErrorBoundary>
                <Routes>
                  <Route path="/login" element={<LoginPage />} />
                  <Route
                    element={
                      <RequireAuth>
                        <Shell />
                      </RequireAuth>
                    }
                  >
                    <Route index element={<DashboardPage />} />
                    <Route path="customers" element={guarded('customers', <CustomersPage />)} />
                    <Route path="customers/:id" element={guarded('customers', <CustomerPage />)} />
                    <Route path="deposits" element={guarded('deposits', <DepositsPage />)} />
                    <Route path="havalehs" element={guarded('havalehs', <HavalehsPage />)} />
                    <Route path="payouts" element={guarded('payouts', <PayoutsPage />)} />
                    <Route path="invoices" element={guarded('invoices', <InvoicesPage />)} />
                    <Route path="suppliers" element={guarded('suppliers', <SuppliersPage />)} />
                    <Route path="exchangers" element={guarded('exchangers', <ExchangersPage />)} />
                    <Route path="reports" element={guarded('reports', <ReportsPage />)} />
                    <Route path="users" element={guarded('users', <UsersPage />)} />
                    <Route path="activity" element={guarded('activity', <ActivityPage />)} />
                    <Route path="notes" element={<NotesPage />} />
                    <Route path="settings" element={<SettingsPage />} />
                  </Route>
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </ErrorBoundary>
            </SettingsFromMe>
          </BrowserRouter>
        </TooltipProvider>
      </Direction.Provider>
    </QueryClientProvider>
  );
}
