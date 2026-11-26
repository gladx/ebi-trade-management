import { Dialog as D, DropdownMenu, Popover as P, Tooltip as T } from 'radix-ui';
import { createContext, type ReactElement, type ReactNode, useContext } from 'react';

import { useBackToClose } from '../lib/back';
import { DESKTOP_QUERY, useIsDesktop } from '../lib/media';
import { cn } from './cn';
import { Icon, type IconName } from './Icon';

/**
 * Where focus goes when an overlay opens. Radix focuses the first focusable element; an explicit
 * `[data-autofocus]` field wins on desktop. On phones and tablets nothing is typed into until the user
 * picks a field (a focused input would open the keyboard over the form), so the overlay itself is focused.
 */
function autoFocus(e: Event, initial?: HTMLElement | null) {
  const box = e.currentTarget as HTMLElement | null;
  if (!box) return;
  const touch = !matchMedia(DESKTOP_QUERY).matches || matchMedia('(pointer: coarse)').matches;
  const el = initial ?? (touch ? box : box.querySelector<HTMLElement>('[data-autofocus]'));
  if (el) {
    e.preventDefault();
    el.focus();
  }
}

/**
 * False while an app-wide dialog (lib/dialogs.ts) is closing: DialogHost keeps it rendered for the exit
 * animation, and every overlay in it closes.
 */
export const HostOpen = createContext(true);

const scrimClass =
  'fixed inset-0 z-40 bg-scrim data-[state=closed]:animate-scrim-out data-[state=open]:animate-scrim-in';
/** Phones: a sheet that rises from the bottom edge and slides back down. */
const sheetClass =
  'fixed inset-x-0 bottom-0 z-40 mx-auto flex max-h-[calc(100dvh-max(6dvh,var(--safe-top)+8px))] w-full max-w-[720px] flex-col gap-3.5 rounded-t-[24px] bg-surface px-5 pt-2 shadow-l outline-none data-[state=closed]:animate-sheet-out data-[state=open]:animate-sheet-in';
/** Desktop: a centred modal that rises a little as it fades in. */
const modalClass =
  'fixed inset-x-0 top-1/2 z-40 mx-auto flex max-h-[calc(100dvh-48px)] w-[calc(100%-48px)] -translate-y-1/2 flex-col overflow-hidden rounded-[22px] border border-line bg-surface shadow-l outline-none data-[state=closed]:animate-modal-out data-[state=open]:animate-modal-in';

/* ---------------------------------------------------------------- tooltip */

export function Tooltip({
  content,
  children,
  side = 'top',
}: {
  content: ReactNode;
  children: ReactElement;
  side?: 'top' | 'bottom' | 'left' | 'right';
}) {
  return (
    <T.Root delayDuration={200}>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content
          side={side}
          sideOffset={6}
          className="z-50 max-w-72 rounded-[10px] bg-toast-bg px-3 py-2 text-[12.5px] leading-[1.6] text-toast-ink shadow-m"
        >
          {content}
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}

export const TooltipProvider = T.Provider;

/* ---------------------------------------------------------------- dialog: sheet on mobile, modal on desktop */

export type DialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  /** In the header, centred between the title and the close button (the details' kind chip). */
  headerCenter?: ReactNode;
  /** Accessible description; visually hidden unless `showDescription`. */
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  /** Desktop-only side panel rendered next to the body (e.g. the edit diff). */
  aside?: ReactNode;
  /** Desktop modal width in px. */
  width?: number;
  /** Element to focus when opened. */
  initialFocus?: () => HTMLElement | null | undefined;
};

export function Dialog({
  open,
  onOpenChange,
  title,
  headerCenter,
  description,
  children,
  footer,
  aside,
  width = 640,
  initialFocus,
}: DialogProps) {
  // Takes the room the title leaves; the title keeps its width.
  const center = headerCenter && <div className="flex min-w-0 flex-1 justify-center">{headerCenter}</div>;
  const desktop = useIsDesktop();
  const hostOpen = useContext(HostOpen);
  const shown = open && hostOpen;
  useBackToClose(shown, () => onOpenChange(false));
  const onOpenAutoFocus = (e: Event) => autoFocus(e, initialFocus?.());

  return (
    <D.Root open={shown} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className={scrimClass} />
        {desktop ? (
          <D.Content
            inert={!shown}
            onOpenAutoFocus={onOpenAutoFocus}
            className={modalClass}
            style={{ maxWidth: width }}
          >
            <div className="flex items-center justify-between gap-3 border-b border-line px-6 py-[18px]">
              <D.Title className="text-h2">{title}</D.Title>
              {center}
              <D.Close
                className="inline-flex size-9 items-center justify-center rounded-[10px] text-primary hover:bg-primary-soft"
                aria-label="بستن"
              >
                <Icon name="x" />
              </D.Close>
            </div>
            {description && <D.Description className="sr-only">{description}</D.Description>}
            <div className="flex min-h-0 flex-1 items-stretch overflow-auto">
              <div className="flex min-w-0 flex-1 flex-col gap-[18px] px-6 py-[22px]">{children}</div>
              {aside}
            </div>
            {footer && (
              <div className="flex items-center gap-2.5 border-t border-line bg-surface px-6 py-4">
                {footer}
              </div>
            )}
          </D.Content>
        ) : (
          <D.Content
            inert={!shown}
            onOpenAutoFocus={onOpenAutoFocus}
            className={cn(sheetClass, 'pb-[max(20px,env(safe-area-inset-bottom))]')}
          >
            <div className="mx-auto mt-1 h-[5px] w-10 flex-none rounded-[3px] bg-line-strong" />
            <div className="flex items-center justify-between gap-2">
              <D.Title className="text-h2">{title}</D.Title>
              {center}
              <D.Close
                className="inline-flex size-11 items-center justify-center rounded-[12px] text-primary"
                aria-label="بستن"
              >
                <Icon name="x" size="l" />
              </D.Close>
            </div>
            {description && <D.Description className="sr-only">{description}</D.Description>}
            <div className="-mx-5 flex min-h-0 flex-col gap-3.5 overflow-y-auto px-5">{children}</div>
            {footer && <div className="flex items-center gap-2.5">{footer}</div>}
          </D.Content>
        )}
      </D.Portal>
    </D.Root>
  );
}

/* ---------------------------------------------------------------- full-screen dialog (mobile forms, e.g. MobileFriendForm) */

export function FullScreenDialog({
  open,
  onOpenChange,
  title,
  action,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  /** Primary action in the app bar (e.g. «ذخیره»). */
  action?: ReactNode;
  children: ReactNode;
}) {
  const hostOpen = useContext(HostOpen);
  const shown = open && hostOpen;
  useBackToClose(shown, () => onOpenChange(false));
  return (
    <D.Root open={shown} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Content
          inert={!shown}
          onOpenAutoFocus={(e) => autoFocus(e)}
          className="fixed inset-0 z-40 flex flex-col bg-bg outline-none data-[state=closed]:animate-sheet-out data-[state=open]:animate-sheet-in"
        >
          <div className="flex min-h-[60px] flex-none items-center gap-2 px-3 pt-[calc(var(--safe-top)+8px)] pb-2.5">
            <D.Close
              className="inline-flex size-11 items-center justify-center rounded-[12px] text-primary"
              aria-label="بستن"
            >
              <Icon name="x" size="l" />
            </D.Close>
            <D.Title className="min-w-0 flex-1 text-[18px] font-bold">{title}</D.Title>
            {action}
          </div>
          <div className="mx-auto flex w-full max-w-[720px] min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-4 pt-1 pb-4">
            {children}
          </div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

/* ---------------------------------------------------------------- docked drawer (desktop) */

export function Drawer({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <aside
      className={cn('flex flex-[0_0_420px] flex-col self-stretch border-s border-line bg-surface', className)}
    >
      {children}
    </aside>
  );
}

/* ---------------------------------------------------------------- menu */

export type MenuItem =
  | { label: string; icon?: IconName; onSelect: () => void; danger?: boolean; disabled?: boolean }
  | { heading: string }
  | 'separator';

export function Menu({
  trigger,
  items,
  align = 'end',
  open,
  onOpenChange,
}: {
  trigger: ReactElement;
  items: MenuItem[];
  align?: 'start' | 'end';
  /** Controlled, for opening it from elsewhere (a long press on its row). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  return (
    <DropdownMenu.Root dir="rtl" open={open} onOpenChange={onOpenChange}>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align={align}
          sideOffset={6}
          // The menu is portaled, but React events still bubble through the tree to the row it sits in
          // (which opens its form on a click): a click inside the menu must stop here.
          onClick={(e) => e.stopPropagation()}
          className="z-50 flex min-w-[230px] flex-col rounded-[14px] border border-line bg-surface p-1.5 shadow-l"
        >
          {items.map((item, i) =>
            item === 'separator' ? (
              <DropdownMenu.Separator key={i} className="my-1 h-px bg-line" />
            ) : 'heading' in item ? (
              <DropdownMenu.Label key={i} className="px-3 pt-1.5 pb-0.5 text-c font-semibold text-muted">
                {item.heading}
              </DropdownMenu.Label>
            ) : (
              <DropdownMenu.Item
                key={i}
                disabled={item.disabled}
                onSelect={item.onSelect}
                className={cn(
                  'flex h-[42px] cursor-pointer items-center gap-2.5 rounded-[10px] px-3 text-[14px] font-medium text-ink outline-none data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50 data-[highlighted]:bg-surface-2',
                  item.danger && 'text-neg',
                )}
              >
                {item.icon && <Icon name={item.icon} />}
                {item.label}
              </DropdownMenu.Item>
            ),
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/* ---------------------------------------------------------------- popover */

export function Popover({
  trigger,
  children,
  open,
  onOpenChange,
  align = 'start',
  className,
}: {
  trigger: ReactElement;
  children: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  align?: 'start' | 'center' | 'end';
  className?: string;
}) {
  return (
    <P.Root open={open} onOpenChange={onOpenChange}>
      <P.Trigger asChild>{trigger}</P.Trigger>
      <P.Portal>
        {/* Never taller than the room left on screen: a long list scrolls inside (minus the search box). */}
        <P.Content
          align={align}
          sideOffset={6}
          collisionPadding={8}
          className={cn(
            'z-50 flex max-h-(--radix-popover-content-available-height) flex-col rounded-[14px] border border-line bg-surface p-1.5 shadow-l outline-none',
            className,
          )}
        >
          {children}
        </P.Content>
      </P.Portal>
    </P.Root>
  );
}

/* ---------------------------------------------------------------- confirm (delete / disable / enable) */

const CONFIRM_TONE = {
  neg: 'bg-neg-bg text-neg',
  warn: 'bg-warn-bg text-warn',
  pri: 'bg-primary-soft text-primary-ink',
} as const;

/** Header-less confirmation: big icon tile + question, details, then the action row. */
export function ConfirmDialog({
  open,
  onOpenChange,
  icon,
  tone,
  title,
  description,
  children,
  actions,
  width = 520,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  icon: IconName;
  tone: keyof typeof CONFIRM_TONE;
  title: ReactNode;
  description: ReactNode;
  children?: ReactNode;
  actions: ReactNode;
  width?: number;
}) {
  const desktop = useIsDesktop();
  const hostOpen = useContext(HostOpen);
  const shown = open && hostOpen;
  useBackToClose(shown, () => onOpenChange(false));
  const head = (
    <div className={cn('flex items-start', desktop ? 'gap-3.5' : 'gap-3')}>
      <span
        className={cn(
          'grid flex-none place-items-center',
          desktop ? 'size-[52px] rounded-[15px]' : 'size-12 rounded-[14px]',
          CONFIRM_TONE[tone],
        )}
      >
        <Icon name={icon} size="l" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <D.Title className="text-h2">{title}</D.Title>
        <D.Description className="text-s text-muted">{description}</D.Description>
      </div>
    </div>
  );
  return (
    <D.Root open={shown} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className={scrimClass} />
        {desktop ? (
          <D.Content inert={!shown} className={modalClass} style={{ maxWidth: width }}>
            <div className="flex flex-col gap-4 overflow-y-auto px-7 pt-[26px] pb-5">
              {head}
              {children}
            </div>
            <div className="flex items-center gap-2.5 border-t border-line px-6 py-4">{actions}</div>
          </D.Content>
        ) : (
          <D.Content
            inert={!shown}
            onOpenAutoFocus={(e) => autoFocus(e)}
            className={cn(sheetClass, 'overflow-y-auto pb-[max(22px,env(safe-area-inset-bottom))]')}
          >
            <div className="mx-auto mt-1 h-[5px] w-10 flex-none rounded-[3px] bg-line-strong" />
            {head}
            {children}
            <div className="flex items-center gap-2.5 [&>*:first-child]:grow">{actions}</div>
          </D.Content>
        )}
      </D.Portal>
    </D.Root>
  );
}
