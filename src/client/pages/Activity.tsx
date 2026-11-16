import { useState } from 'react';

import {
  ACTIVITY_ACTIONS,
  ACTIVITY_ENTITIES,
  type ActivityAction,
  type ActivityItem,
} from '../../shared/api-types';
import { ACTION_LABELS, ENTITY_LABELS } from '../../shared/copy';
import { formatDateTime } from '../../shared/format';
import type { ActivityQuery } from '../../shared/schemas';
import { Page, Toolbar } from '../app/Shell';
import { DatePicker, OptionPicker } from '../components/pickers';
import { useActivity, useActivityUsers } from '../lib/queries';
import { useSettings } from '../lib/settings';
import { Button } from '../ui/Button';
import { cn } from '../ui/cn';
import { EmptyState, ErrorState, Skeleton } from '../ui/display';
import { Select, TextInput } from '../ui/form';
import { Icon, type IconName } from '../ui/Icon';

const ACTION_LOOK: Record<ActivityAction, { icon: IconName; tone: string }> = {
  login: { icon: 'user', tone: 'bg-surface-2 text-muted' },
  login_failed: { icon: 'alert', tone: 'bg-neg-bg text-neg' },
  logout: { icon: 'logout', tone: 'bg-surface-2 text-muted' },
  create: { icon: 'plus', tone: 'bg-pos-bg text-pos' },
  update: { icon: 'edit', tone: 'bg-primary-soft text-primary-ink' },
  delete: { icon: 'trash', tone: 'bg-neg-bg text-neg' },
  restore: { icon: 'undo', tone: 'bg-pos-bg text-pos' },
  disable: { icon: 'pauseCircle', tone: 'bg-warn-bg text-warn' },
  enable: { icon: 'playCircle', tone: 'bg-pos-bg text-pos' },
  password: { icon: 'lock', tone: 'bg-warn-bg text-warn' },
  export: { icon: 'download', tone: 'bg-primary-soft text-primary-ink' },
  attach: { icon: 'paperclip', tone: 'bg-primary-soft text-primary-ink' },
  detach: { icon: 'paperclip', tone: 'bg-neg-bg text-neg' },
};

function Entry({ item }: { item: ActivityItem }) {
  const s = useSettings();
  const look = ACTION_LOOK[item.action];
  return (
    <li className="flex gap-3 border-b border-line px-3.5 py-3 last:border-b-0">
      <span className={cn('grid size-9 flex-none place-items-center rounded-[10px]', look.tone)}>
        <Icon name={look.icon} size="s" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-[14px]">{item.summary}</span>
        {item.changes && (
          <ul className="flex flex-col gap-0.5 rounded-[10px] bg-surface-2 px-3 py-2 text-s">
            {item.changes.map((ch, i) => (
              <li key={i} className="flex flex-wrap items-baseline gap-x-1.5">
                <span className="text-muted">{ch.label}:</span>
                <bdi className="text-muted line-through">{ch.from}</bdi>
                <Icon name="arrowLeft" size="s" className="self-center text-muted" />
                <bdi className="font-semibold">{ch.to}</bdi>
              </li>
            ))}
          </ul>
        )}
        <span className="flex flex-wrap gap-x-2 text-c text-muted">
          <b className="font-semibold text-ink">{item.userName ?? 'ناشناس'}</b>
          <span>
            {ACTION_LABELS[item.action]} · {ENTITY_LABELS[item.entity]}
          </span>
          <span>{formatDateTime(item.createdAt, s)}</span>
          {item.ip && (
            <span dir="ltr" className="[unicode-bidi:isolate]" title={item.userAgent ?? undefined}>
              {item.ip}
            </span>
          )}
        </span>
      </div>
    </li>
  );
}

/** «لاگ فعالیت»: who did what and when, newest first; append-only on the server. */
export function ActivityPage() {
  const users = useActivityUsers();
  const [q, setQ] = useState('');
  const [userId, setUserId] = useState<number | null>(null);
  const [entity, setEntity] = useState('all');
  const [action, setAction] = useState('all');
  const [from, setFrom] = useState<string | undefined>();
  const [to, setTo] = useState<string | undefined>();

  const params: ActivityQuery = {
    q: q.trim() || undefined,
    userId: userId ?? undefined,
    entity: entity === 'all' ? undefined : entity,
    action: action === 'all' ? undefined : action,
    from,
    to,
    limit: 50,
  };
  const log = useActivity(params);
  const items = log.data?.pages.flatMap((p) => p.items) ?? [];
  const filtered = !!(params.q || userId || params.entity || params.action || from || to);

  return (
    <Page title="لاگ فعالیت" subtitle="ورود و خروج‌ها و هر ثبت، ویرایش و حذف، با نام کاربر و زمان آن">
      <Toolbar>
        <TextInput
          icon="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="جستجو در شرح یا نام کاربر"
          aria-label="جستجو در لاگ"
          boxClassName="col-span-2 h-11 lg:w-72"
        />
        <OptionPicker
          options={(users.data ?? []).map((u) => ({ id: u.id, label: u.name }))}
          value={userId}
          onChange={setUserId}
          placeholder="همهٔ کاربران"
          clearable="همهٔ کاربران"
          searchPlaceholder="نام کاربر"
          icon="user"
          className="h-11 lg:w-48"
        />
        <Select
          aria-label="نوع رکورد"
          value={entity}
          onValueChange={setEntity}
          className="h-11 lg:w-44"
          options={[
            { value: 'all', label: 'همهٔ بخش‌ها' },
            ...ACTIVITY_ENTITIES.map((e) => ({ value: e, label: ENTITY_LABELS[e] })),
          ]}
        />
        <Select
          aria-label="نوع فعالیت"
          value={action}
          onValueChange={setAction}
          className="h-11 lg:w-44"
          options={[
            { value: 'all', label: 'همهٔ فعالیت‌ها' },
            ...ACTIVITY_ACTIONS.map((a) => ({ value: a, label: ACTION_LABELS[a] })),
          ]}
        />
        <DatePicker
          value={from}
          onChange={setFrom}
          placeholder="از تاریخ"
          clearable
          className="h-11 lg:w-40"
        />
        <DatePicker value={to} onChange={setTo} placeholder="تا تاریخ" clearable className="h-11 lg:w-40" />
      </Toolbar>

      {log.isError ? (
        <ErrorState onRetry={() => log.refetch()} />
      ) : log.isPending ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-16 rounded-[12px]" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={filtered ? 'search' : 'clock'}
          tone="muted"
          title={filtered ? 'نتیجه‌ای پیدا نشد' : 'فعالیتی ثبت نشده است'}
        >
          {filtered ? 'فیلترها را تغییر دهید.' : undefined}
        </EmptyState>
      ) : (
        <>
          <ul className="flex flex-col rounded-[14px] border border-line bg-surface">
            {items.map((item) => (
              <Entry key={item.id} item={item} />
            ))}
          </ul>
          {log.hasNextPage && (
            <div className="flex justify-center">
              <Button variant="tonal" loading={log.isFetchingNextPage} onClick={() => log.fetchNextPage()}>
                فعالیت‌های قدیمی‌تر
              </Button>
            </div>
          )}
        </>
      )}
    </Page>
  );
}
