import { Link, useSearchParams } from 'react-router';

import type { NoteItem } from '../../shared/api-types';
import {
  COMMENT_KIND_LABELS,
  COMMENT_KINDS,
  COMMENT_TARGET_LABELS,
  type CommentKind,
} from '../../shared/comments';
import { formatNumber } from '../../shared/format';
import { errorMessage } from '../lib/api';
import { useCan } from '../lib/me';
import { useAddComment, useNotes } from '../lib/queries';
import { useSettings } from '../lib/settings';
import { Button } from '../ui/Button';
import { EmptyState, ErrorState, Skeleton } from '../ui/display';
import { Segmented, Select } from '../ui/form';
import { Icon, type IconName } from '../ui/Icon';
import { toastError } from '../ui/toast';
import { CommentComposer, CommentItem } from './Comments';
import { Panel } from './table';

/**
 * What a note is about, as the chip and link of its card: its record (opened on the customer's page) or its
 * customer; a general note has none. Without the customer's page the subject is named but not linked.
 */
function useSubject() {
  const can = useCan();
  return (n: NoteItem): { label: string; to?: string; icon?: IconName } | undefined => {
    if (n.entity === 'general') return undefined;
    const label =
      n.entity === 'customer'
        ? (n.target.customerName ?? COMMENT_TARGET_LABELS.customer)
        : `${n.target.label ?? COMMENT_TARGET_LABELS[n.entity]}${n.target.customerName ? ` · ${n.target.customerName}` : ''}`;
    const to =
      n.target.customerId && can('customers')
        ? n.entity === 'customer'
          ? `/customers/${n.target.customerId}`
          : `/customers/${n.target.customerId}?open=${n.entity}-${n.entityId}`
        : undefined;
    return { label, to, icon: n.entity === 'customer' ? 'user' : 'file' };
  };
}

/** How much of the notes list to show. */
type NotesFilter = 'all' | 'open' | 'pinned';

/**
 * The notes page («یادداشت‌ها»): every note, customer point and task the user may see, newest first and paged;
 * «کارهای باز» and «سنجاق‌شده» narrow it, a kind can be picked, and a general note is written at the top.
 */
export function NotesFeed() {
  const s = useSettings();
  const subject = useSubject();
  const [params, setParams] = useSearchParams();
  const filter = (
    ['open', 'pinned'].includes(params.get('show') ?? '') ? params.get('show') : 'all'
  ) as NotesFilter;
  const kindParam = params.get('kind');
  const kind = COMMENT_KINDS.includes(kindParam as CommentKind) ? (kindParam as CommentKind) : undefined;
  const notes = useNotes({
    ...(filter === 'open' ? { open: '1' as const } : filter === 'pinned' ? { pinned: '1' as const } : {}),
    ...(kind ? { kind } : {}),
  });
  const add = useAddComment('general', 0);
  const items = notes.data?.pages.flatMap((p) => p.items) ?? [];
  const openTasks = notes.data?.pages[0]?.openTasks ?? 0;
  const set = (key: string, value: string | undefined) =>
    setParams(
      (p) => {
        if (value) p.set(key, value);
        else p.delete(key);
        return p;
      },
      { replace: true },
    );

  return (
    <div className="flex flex-col gap-3">
      <Panel>
        <CommentComposer
          placeholder="یادداشت تازه…"
          pending={add.isPending}
          onSend={(input, done) =>
            add.mutate(input, { onSuccess: done, onError: (err) => toastError(errorMessage(err)) })
          }
        />
      </Panel>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Segmented
          aria-label="نمایش یادداشت‌ها"
          value={filter}
          onValueChange={(v) => set('show', v === 'all' ? undefined : v)}
          className="min-w-0 sm:flex-1 lg:max-w-[460px]"
          options={[
            { value: 'all', label: 'همه' },
            {
              value: 'open',
              label: openTasks ? `کارهای باز (${formatNumber(openTasks, s)})` : 'کارهای باز',
            },
            { value: 'pinned', label: 'سنجاق‌شده' },
          ]}
        />
        <Select
          aria-label="نوع"
          value={kind ?? 'all'}
          onValueChange={(v) => set('kind', v === 'all' ? undefined : v)}
          className="h-11 sm:w-44"
          options={[
            { value: 'all', label: 'همهٔ انواع' },
            ...COMMENT_KINDS.map((k) => ({ value: k, label: COMMENT_KIND_LABELS[k] })),
          ]}
        />
      </div>
      {notes.isPending ? (
        <Skeleton className="h-40 rounded-[16px]" />
      ) : notes.isError ? (
        <ErrorState onRetry={() => notes.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState icon="chat" tone="muted" title="یادداشتی نیست">
          {filter === 'open' ? 'کار انجام‌نشده‌ای نمانده است.' : undefined}
        </EmptyState>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((n) => (
            <CommentItem key={n.id} c={n} subject={subject(n)} />
          ))}
        </ul>
      )}
      {notes.hasNextPage && (
        <Button
          variant="tonal"
          className="self-center"
          loading={notes.isFetchingNextPage}
          onClick={() => notes.fetchNextPage()}
        >
          یادداشت‌های قدیمی‌تر
        </Button>
      )}
    </div>
  );
}

/** «یادداشت‌ها» on the dashboard: the pinned ones and the newest few, with the way to all of them. */
export function NotesPanel() {
  const s = useSettings();
  const subject = useSubject();
  const notes = useNotes({ pinnedFirst: '1', limit: 5 });
  const items = notes.data?.pages[0]?.items ?? [];
  const openTasks = notes.data?.pages[0]?.openTasks ?? 0;
  return (
    <Panel
      title="یادداشت‌ها"
      action={
        <Link to="/notes" className="text-s font-semibold">
          همه
        </Link>
      }
    >
      {openTasks > 0 && (
        <Link
          to="/notes?show=open"
          className="inline-flex items-center gap-1.5 self-start rounded-full bg-warn-bg px-3 py-1 text-c font-semibold text-warn"
        >
          <Icon name="checkCircle" size="s" />
          {formatNumber(openTasks, s)} کار باز
        </Link>
      )}
      {notes.isPending ? (
        <Skeleton className="h-32" />
      ) : items.length === 0 ? (
        <p className="text-s text-muted">هنوز یادداشتی گذاشته نشده است.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((n) => (
            <CommentItem key={n.id} c={n} subject={subject(n)} />
          ))}
        </ul>
      )}
    </Panel>
  );
}
