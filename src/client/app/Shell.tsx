import { type ReactNode, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';

import { photoUrl } from '../../shared/api-types';
import { APP_NAME, APP_TAGLINE, BRAND_NAME } from '../../shared/copy';
import { can, type Permissions, type Section } from '../../shared/permissions';
import { useAuthedMe } from '../lib/me';
import { useLogout } from '../lib/queries';
import { Button } from '../ui/Button';
import { cn } from '../ui/cn';
import { Avatar } from '../ui/display';
import { Icon, type IconName } from '../ui/Icon';
import { Logo } from '../ui/Logo';
import { Dialog } from '../ui/overlay';
import { Toaster } from '../ui/toast';

type NavItem = { to: string; icon: IconName; label: string; short: string; section?: Section };

/** Every page, in sidebar order; one without a `section` is open to everyone signed in. */
export const NAV: NavItem[] = [
  { to: '/', icon: 'home', label: 'داشبورد', short: 'خانه' },
  { to: '/customers', icon: 'users', label: 'مشتریان', short: 'مشتریان', section: 'customers' },
  { to: '/deposits', icon: 'down', label: 'واریزی‌ها', short: 'واریزی', section: 'deposits' },
  { to: '/havalehs', icon: 'swap', label: 'حواله‌ها', short: 'حواله', section: 'havalehs' },
  { to: '/payouts', icon: 'up', label: 'پرداخت‌های ارزی', short: 'پرداخت', section: 'payouts' },
  { to: '/invoices', icon: 'file', label: 'فاکتورها', short: 'فاکتور', section: 'invoices' },
  { to: '/suppliers', icon: 'bank', label: 'فروشندگان', short: 'فروشنده', section: 'suppliers' },
  { to: '/exchangers', icon: 'wallet', label: 'صرافان', short: 'صراف', section: 'exchangers' },
  { to: '/notes', icon: 'chat', label: 'یادداشت‌ها', short: 'یادداشت' },
  { to: '/reports', icon: 'chart', label: 'گزارش مانده‌ها', short: 'گزارش', section: 'reports' },
  { to: '/users', icon: 'lock', label: 'کاربران و نقش‌ها', short: 'کاربران', section: 'users' },
  { to: '/activity', icon: 'clock', label: 'لاگ فعالیت', short: 'لاگ', section: 'activity' },
  { to: '/settings', icon: 'filter', label: 'تنظیمات', short: 'تنظیمات' },
];

/** The pages a role opens, in sidebar order. */
export function visibleNav(permissions: Permissions): NavItem[] {
  return NAV.filter((n) => !n.section || can(permissions, n.section, 'view'));
}

export function useNav(): NavItem[] {
  return visibleNav(useAuthedMe().permissions);
}

/** The brand: Nasab Cargo's mark, its Persian name and the system's name. */
export function Brand({ large }: { large?: boolean }) {
  return (
    <span className={cn('flex items-center gap-2.5', large && 'flex-col gap-1 text-center')}>
      <Logo className={cn('text-ink', large ? 'w-[168px] text-[24px]' : 'w-[58px] text-[9px]')} />
      <span className="flex min-w-0 flex-col">
        {/* The sign-in page leads with the system; the sidebar with whose it is. */}
        <b className={large ? 'text-[18px] leading-[1.6]' : 'text-[16px] leading-[1.5]'}>
          {large ? APP_NAME : BRAND_NAME}
        </b>
        <span className={cn('text-muted', large ? 'text-s' : 'text-[11.5px] leading-[1.5]')}>
          {large ? APP_TAGLINE : APP_NAME}
        </span>
      </span>
    </span>
  );
}

const linkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'flex h-11 items-center gap-3 rounded-[12px] px-3 font-semibold text-muted hover:bg-surface-2',
    isActive && 'bg-primary-soft text-primary-ink hover:bg-primary-soft',
  );

function UserBox({ onDone }: { onDone?: () => void }) {
  const me = useAuthedMe();
  const logout = useLogout();
  const navigate = useNavigate();
  return (
    <div className="flex items-center gap-2.5 border-t border-line px-2 pt-3">
      <Avatar name={me.name} id={me.id} src={photoUrl('user', me.id, me.photo)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <b className="truncate text-s">{me.name}</b>
        <span className="truncate text-c text-muted">{me.role.name}</span>
      </div>
      <Button
        variant="ghost"
        size="sm"
        iconOnly
        icon="logout"
        aria-label="خروج"
        loading={logout.isPending}
        onClick={() =>
          logout.mutate(undefined, {
            onSettled: () => {
              onDone?.();
              navigate('/login');
            },
          })
        }
      />
    </div>
  );
}

function Sidebar() {
  const nav = useNav();
  return (
    <aside className="sticky top-0 hidden h-dvh flex-[0_0_248px] flex-col gap-1 self-start overflow-y-auto border-e border-line bg-surface px-3.5 py-[22px] lg:flex">
      <div className="flex flex-col px-2 pb-4">
        <Brand />
      </div>
      <nav aria-label="ناوبری اصلی" className="flex flex-col gap-0.5">
        {nav.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.to === '/'} className={linkClass}>
            <Icon name={n.icon} />
            {n.label}
          </NavLink>
        ))}
      </nav>
      <div className="mt-auto pt-3">
        <UserBox />
      </div>
    </aside>
  );
}

/** Phones: the first four pages the role opens, then «بیشتر» with the rest and the sign-out. */
function TabBar() {
  const nav = useNav();
  const { pathname } = useLocation();
  const [more, setMore] = useState(false);
  const tabs = nav.slice(0, 4);
  const rest = nav.slice(4);
  const inRest = rest.some((n) => pathname === n.to || pathname.startsWith(`${n.to}/`));
  const tabClass = (active: boolean) =>
    cn(
      'flex min-h-12 flex-1 flex-col items-center gap-0.5 py-1.5 text-[12px] font-semibold text-muted',
      active && 'text-primary',
    );
  return (
    <>
      <nav
        aria-label="ناوبری اصلی"
        className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-surface px-2 pt-1.5 pb-(--tabbar-pb) lg:hidden"
      >
        {tabs.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.to === '/'} className={({ isActive }) => tabClass(isActive)}>
            <Icon name={n.icon} />
            {n.short}
          </NavLink>
        ))}
        <button type="button" className={tabClass(inRest)} onClick={() => setMore(true)}>
          <Icon name="more" />
          بیشتر
        </button>
      </nav>
      <Dialog open={more} onOpenChange={setMore} title="همهٔ بخش‌ها">
        <nav aria-label="بخش‌های دیگر" className="flex flex-col gap-0.5">
          {rest.map((n) => (
            <NavLink key={n.to} to={n.to} className={linkClass} onClick={() => setMore(false)}>
              <Icon name={n.icon} />
              {n.label}
            </NavLink>
          ))}
        </nav>
        <UserBox onDone={() => setMore(false)} />
      </Dialog>
    </>
  );
}

/** Desktop: sidebar + fluid main. Phones and tablets: page header and a bottom tab bar. */
export function Shell() {
  return (
    <div className="flex min-h-dvh w-full items-stretch">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col pb-[calc(var(--tabbar-h)+10px)] lg:pb-0">
        <Outlet />
      </div>
      <TabBar />
      <Toaster />
    </div>
  );
}

/**
 * A page: its title with an optional back arrow and actions, then the content in a centred column
 * (wide tables on desktop, a 720px column below).
 */
export function Page({
  title,
  subtitle,
  back,
  actions,
  children,
  narrow,
  top,
}: {
  /** Above the title (the brand on the home page). */
  top?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  /** Where the back arrow goes («مشتریان» from a customer's page). */
  back?: string;
  actions?: ReactNode;
  children: ReactNode;
  /** Forms and settings: a narrower column on desktop. */
  narrow?: boolean;
}) {
  const navigate = useNavigate();
  return (
    <main className="flex min-w-0 flex-1 flex-col px-4 pt-[max(16px,calc(var(--safe-top)+8px))] pb-6 lg:px-9 lg:pt-7 lg:pb-9">
      <div
        className={cn(
          'mx-auto flex w-full max-w-[720px] flex-col gap-4 lg:gap-5',
          narrow ? 'lg:max-w-[760px]' : 'lg:max-w-[1180px]',
        )}
      >
        {top}
        <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {back && (
            <button
              type="button"
              aria-label="بازگشت"
              onClick={() => navigate(back)}
              className="-ms-2 inline-flex size-10 items-center justify-center rounded-[12px] text-primary hover:bg-primary-soft"
            >
              <Icon name="arrowRight" size="l" />
            </button>
          )}
          <div className="flex min-w-0 flex-1 flex-col">
            <h1 className="truncate text-h1">{title}</h1>
            {subtitle && <span className="text-s text-muted">{subtitle}</span>}
          </div>
          {/* Beside the title; they wrap under it only when the title leaves no room. */}
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
        {children}
      </div>
    </main>
  );
}

/** A row of filters above a list: wraps on phones. */
export function Toolbar({ children }: { children: ReactNode }) {
  return (
    <div className="grid grid-cols-2 gap-2 lg:flex lg:flex-wrap lg:items-center [&>*]:min-w-0">
      {children}
    </div>
  );
}
