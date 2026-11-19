import { useState } from 'react';

import { type Comment, photoUrl } from '../../shared/api-types';
import {
  COMMENT_KIND_LABELS,
  COMMENT_KINDS,
  type CommentKind,
  type CommentTarget,
  TASK_STATUS_LABELS,
  TASK_STATUSES,
  type TaskStatus,
} from '../../shared/comments';
import { formatDateTime } from '../../shared/format';
import { COMMENT_MAX } from '../../shared/schemas';
import { errorMessage } from '../lib/api';
import { useAddComment, useComments, useDeleteComment, useSetTaskStatus } from '../lib/queries';
import { useSettings } from '../lib/settings';
import { Button } from '../ui/Button';
import { cn } from '../ui/cn';
import { Avatar } from '../ui/display';
import { Textarea } from '../ui/form';
import { Icon, type IconName } from '../ui/Icon';
import { Menu } from '../ui/overlay';
import { toastError } from '../ui/toast';

/** Each kind's icon and colour, the same everywhere a comment shows. */
export const KIND_LOOK: Record<CommentKind, { icon: IconName; tone: string }> = {
  note: { icon: 'note', tone: 'bg-surface-2 text-ink' },
  customer: { icon: 'user', tone: 'bg-primary-soft text-primary-ink' },
  task: { icon: 'checkCircle', tone: 'bg-warn-bg text-warn' },
};

export const STATUS_LOOK: Record<TaskStatus, { icon: IconName; tone: string }> = {
  todo: { icon: 'clock', tone: 'border-line-strong bg-surface text-muted' },
  doing: { icon: 'refresh', tone: 'border-warn-line bg-warn-bg text-warn' },
  done: { icon: 'checkCircle', tone: 'border-pos-line bg-pos-bg text-pos' },
};

export function KindChip({ kind }: { kind: CommentKind }) {
  const look = KIND_LOOK[kind];
  return (
    <span
      className={cn(
        'inline-flex h-6 flex-none items-center gap-1 rounded-full px-2 text-[11.5px] font-semibold',
        look.tone,
      )}
    >
      <Icon name={look.icon} className="size-3.5" />
      {COMMENT_KIND_LABELS[kind]}
    </span>
  );
}

/** A task's status as a chip that opens the three statuses; anyone who sees the task may change it. */
export function TaskStatusControl({ comment }: { comment: Pick<Comment, 'id' | 'status'> }) {
  const set = useSetTaskStatus();
  const status = comment.status ?? 'todo';
  const look = STATUS_LOOK[status];
  return (
    <Menu
      items={TASK_STATUSES.map((st) => ({
        label: TASK_STATUS_LABELS[st],
        icon: STATUS_LOOK[st].icon,
        disabled: st === status,
        onSelect: () =>
          set.mutate({ id: comment.id, status: st }, { onError: (err) => toastError(errorMessage(err)) }),
      }))}
      trigger={
        <button
          type="button"
          aria-label={`وضعیت کار: ${TASK_STATUS_LABELS[status]}`}
          onClick={(e) => e.stopPropagation()}
          className={cn(
            'inline-flex h-6 flex-none items-center gap-1 rounded-full border px-2 text-[11.5px] font-semibold',
            look.tone,
          )}
        >
          <Icon name={look.icon} className="size-3.5" />
          {TASK_STATUS_LABELS[status]}
          <Icon name="chevDown" className="size-3" />
        </button>
      }
    />
  );
}

/** Picks the kind of a new comment. */
export function KindPicker({
  value,
  onChange,
}: {
  value: CommentKind;
  onChange: (kind: CommentKind) => void;
}) {
  return (
    <div role="radiogroup" aria-label="نوع یادداشت" className="flex flex-wrap gap-1.5">
      {COMMENT_KINDS.map((k) => {
        const on = k === value;
        return (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(k)}
            className={cn(
              'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-c font-semibold',
              on ? 'border-primary bg-primary-soft text-primary-ink' : 'border-line bg-surface text-muted',
            )}
          >
            <Icon name={KIND_LOOK[k].icon} size="s" />
            {COMMENT_KIND_LABELS[k]}
          </button>
        );
      })}
    </div>
  );
}

/** The box a new comment is written in: its kind, its text, and «ارسال». */
export function CommentComposer({
  onSend,
  pending,
  placeholder = 'یادداشت بگذارید…',
}: {
  onSend: (input: { body: string; kind: CommentKind }, done: () => void) => void;
  pending: boolean;
  placeholder?: string;
}) {
  const [body, setBody] = useState('');
  const [kind, setKind] = useState<CommentKind>('note');
  const send = () => body.trim() && onSend({ body, kind }, () => setBody(''));
  return (
    <div className="flex flex-col gap-2">
      <KindPicker value={kind} onChange={setKind} />
      {/* One line to start with; it grows as it is typed into. */}
      <div className="flex items-end gap-2 [&>span]:min-h-12 [&>span]:flex-1 [&>span]:py-2.5">
        <Textarea
          value={body}
          rows={1}
          maxLength={COMMENT_MAX}
          placeholder={kind === 'task' ? 'کاری که باید انجام شود…' : placeholder}
          aria-label="یادداشت تازه"
          className="field-sizing-content max-h-40"
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            // Ctrl/⌘ + Enter sends; Enter alone starts a new line.
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              send();
            }
          }}
        />
        <Button
          icon="arrowLeft"
          iconOnly
          aria-label="ارسال"
          loading={pending}
          disabled={!body.trim()}
          onClick={send}
        />
      </div>
    </div>
  );
}

/** One comment: author, time, kind (and a task's status), text, and deleting one's own after asking. */
export function CommentItem({ c, extra }: { c: Comment; extra?: React.ReactNode }) {
  const s = useSettings();
  const remove = useDeleteComment();
  const [confirming, setConfirming] = useState(false);
  return (
    <li className="flex gap-2.5">
      <Avatar name={c.userName} id={c.userId} src={photoUrl('user', c.userId, c.userPhoto)} size="sm" />
      <div className="flex min-w-0 flex-1 flex-col gap-1 rounded-[12px] bg-surface-2 px-3 py-2">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-c">
          <b className="truncate">{c.userName}</b>
          <span className="text-muted">{formatDateTime(c.createdAt, s)}</span>
          <span className="ms-auto flex items-center gap-1">
            <KindChip kind={c.kind} />
            {c.kind === 'task' && <TaskStatusControl comment={c} />}
            {c.mine &&
              (confirming ? (
                // Asked first: «حذف شود؟» with yes and no, in place of the bin.
                <span className="flex items-center gap-1">
                  <span className="text-neg">حذف شود؟</span>
                  <Button
                    variant="danger"
                    size="sm"
                    className="h-7 px-2.5"
                    loading={remove.isPending}
                    onClick={() =>
                      remove.mutate(c.id, {
                        onSuccess: () => setConfirming(false),
                        onError: (err) => toastError(errorMessage(err)),
                      })
                    }
                  >
                    بله
                  </Button>
                  <Button variant="ghost" size="sm" className="h-7 px-2" onClick={() => setConfirming(false)}>
                    خیر
                  </Button>
                </span>
              ) : (
                <button
                  type="button"
                  aria-label="حذف یادداشت"
                  onClick={() => setConfirming(true)}
                  className="grid size-7 place-items-center rounded-[8px] text-muted hover:text-neg"
                >
                  <Icon name="trash" size="s" />
                </button>
              ))}
          </span>
        </div>
        <p
          className={cn(
            'text-[14px] leading-[1.8] break-words whitespace-pre-line',
            c.kind === 'task' && c.status === 'done' && 'text-muted line-through',
          )}
          dir="auto"
        >
          {c.body}
        </p>
        {extra}
      </div>
    </li>
  );
}

/**
 * The comments of one subject (a record or a customer): oldest first, then the box to add one. Open to
 * everyone who may see the subject, also when a record's form is locked.
 */
export function Comments({
  entity,
  entityId,
  title = 'یادداشت‌ها',
  bare,
}: {
  entity: CommentTarget;
  entityId: number;
  title?: string;
  /** Without its heading and top rule (inside a panel that has its own). */
  bare?: boolean;
}) {
  const list = useComments(entity, entityId);
  const add = useAddComment(entity, entityId);
  const items = list.data ?? [];

  return (
    <section className={cn('flex flex-col gap-2.5', !bare && 'border-t border-line pt-3.5')}>
      {!bare && (
        <span className="flex items-center gap-1.5 text-[13px] font-semibold">
          <Icon name="chat" size="s" className="text-muted" />
          {title}
          {items.length > 0 && <span className="font-normal text-muted"> ({items.length})</span>}
        </span>
      )}
      {items.length > 0 && (
        <ul className="flex flex-col gap-2">
          {items.map((c) => (
            <CommentItem key={c.id} c={c} />
          ))}
        </ul>
      )}
      <CommentComposer
        pending={add.isPending}
        onSend={(input, done) =>
          add.mutate(input, { onSuccess: done, onError: (err) => toastError(errorMessage(err)) })
        }
      />
    </section>
  );
}
