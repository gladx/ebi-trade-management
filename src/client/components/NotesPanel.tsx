import { useState } from 'react';
import { Link } from 'react-router';

import type { NoteItem } from '../../shared/api-types';
import { COMMENT_TARGET_LABELS } from '../../shared/comments';
import { formatNumber } from '../../shared/format';
import { errorMessage } from '../lib/api';
import { useCan } from '../lib/me';
import { useAddComment, useNotes } from '../lib/queries';
import { useSettings } from '../lib/settings';
import { Button } from '../ui/Button';
import { Skeleton } from '../ui/display';
import { Segmented } from '../ui/form';
import { Icon } from '../ui/Icon';
import { toastError } from '../ui/toast';
import { CommentComposer, CommentItem } from './Comments';
import { Panel } from './table';

/** Where a note points: its record (opened on the customer's page), its customer, or nowhere. */
function TargetLink({ n }: { n: NoteItem }) {
  const can = useCan();
  if (n.entity === 'general') {
    return <span className="text-c text-muted">یادداشت کلی</span>;
  }
  const label =
    n.entity === 'customer'
      ? `مشتری: ${n.target.customerName ?? '—'}`
      : `${n.target.label ?? COMMENT_TARGET_LABELS[n.entity]}${n.target.customerName ? ` · ${n.target.customerName}` : ''}`;
  const to =
    n.target.customerId &&
    (n.entity === 'customer'
      ? `/customers/${n.target.customerId}`
      : `/customers/${n.target.customerId}?open=${n.entity}-${n.entityId}`);
  const chip = (
    <>
      <Icon name={n.entity === 'customer' ? 'user' : 'file'} size="s" />
      <span className="truncate">{label}</span>
    </>
  );
  // The link needs the customer's page; without it the subject is only named.
  return to && can('customers') ? (
    <Link to={to} className="inline-flex max-w-full items-center gap-1 self-start text-c font-semibold">
      {chip}
      <Icon name="chevLeft" size="s" />
    </Link>
  ) : (
    <span className="inline-flex max-w-full items-center gap-1 self-start text-c text-muted">{chip}</span>
  );
}

/**
 * «یادداشت‌ها و کارها» on the dashboard: every note, customer point and task the user may see, newest first,
 * each with a link to what it is about; a box for a general note; and «کارهای باز» to see what is left to do.
 */
export function NotesPanel() {
  const s = useSettings();
  const [filter, setFilter] = useState<'all' | 'open'>('all');
  const notes = useNotes(filter === 'open' ? { open: '1' } : {});
  const add = useAddComment('general', 0);
  const items = notes.data?.pages.flatMap((p) => p.items) ?? [];
  const openTasks = notes.data?.pages[0]?.openTasks ?? 0;

  return (
    <Panel title="یادداشت‌ها و کارها">
      <Segmented
        aria-label="نمایش یادداشت‌ها"
        value={filter}
        onValueChange={setFilter}
        options={[
          { value: 'all', label: 'همه' },
          {
            value: 'open',
            label: openTasks ? `کارهای باز (${formatNumber(openTasks, s)})` : 'کارهای باز',
            icon: 'checkCircle',
          },
        ]}
      />
      <CommentComposer
        placeholder="یادداشت کلی…"
        pending={add.isPending}
        onSend={(input, done) =>
          add.mutate(input, { onSuccess: done, onError: (err) => toastError(errorMessage(err)) })
        }
      />
      {notes.isPending ? (
        <Skeleton className="h-32" />
      ) : items.length === 0 ? (
        <p className="text-s text-muted">
          {filter === 'open' ? 'کار انجام‌نشده‌ای نیست.' : 'هنوز یادداشتی گذاشته نشده است.'}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((n) => (
            <CommentItem key={n.id} c={n} extra={<TargetLink n={n} />} />
          ))}
        </ul>
      )}
      {notes.hasNextPage && (
        <Button
          variant="tonal"
          size="sm"
          className="self-center"
          loading={notes.isFetchingNextPage}
          onClick={() => notes.fetchNextPage()}
        >
          یادداشت‌های قدیمی‌تر
        </Button>
      )}
    </Panel>
  );
}
