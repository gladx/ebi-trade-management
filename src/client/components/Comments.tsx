import { useState } from 'react';
import { Link } from 'react-router';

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
import { formatAgo, formatDateTime } from '../../shared/format';
import { COMMENT_MAX } from '../../shared/schemas';
import { errorMessage } from '../lib/api';
import { useAddComment, useComments, useDeleteComment, useUpdateComment } from '../lib/queries';
import { useSettings } from '../lib/settings';
import { Button } from '../ui/Button';
import { cn } from '../ui/cn';
import { Avatar } from '../ui/display';
import { Textarea } from '../ui/form';
import { Icon, type IconName } from '../ui/Icon';
import { ConfirmDialog, Menu, type MenuItem } from '../ui/overlay';
import { toastError } from '../ui/toast';

/** Each kind's icon and colour, the same everywhere a comment shows. */
export const KIND_LOOK: Record<CommentKind, { icon: IconName; tone: string }> = {
  note: { icon: 'note', tone: 'border-line bg-surface-2 text-ink' },
  customer: { icon: 'user', tone: 'border-transparent bg-primary-soft text-primary-ink' },
  task: { icon: 'list', tone: 'border-warn-line bg-warn-bg text-warn' },
};

export const STATUS_LOOK: Record<TaskStatus, { icon: IconName; tone: string }> = {
  todo: { icon: 'clock', tone: 'border-line-strong bg-surface text-muted' },
  doing: { icon: 'refresh', tone: 'border-warn-line bg-warn-bg text-warn' },
  done: { icon: 'checkCircle', tone: 'border-pos-line bg-pos-bg text-pos' },
};

/** A comment's kind as a chip: its icon and its name. */
export function KindChip({ kind }: { kind: CommentKind }) {
  const look = KIND_LOOK[kind];
  return (
    <span
      className={cn(
        'inline-flex h-7 flex-none items-center gap-1 rounded-full border px-2.5 text-[12px] font-semibold',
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
  const set = useUpdateComment();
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
            'inline-flex h-7 flex-none items-center gap-1 rounded-full border px-2.5 text-[12px] font-semibold',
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

/**
 * One comment: author, time, kind icon (and a task's status), its text, and a «⋯» menu: pin for everyone who
 * sees it; edit and delete (after asking) for its author.
 */
export function CommentItem({
  c,
  subject,
}: {
  c: Comment;
  /** What it is about, as a chip, and where that opens (the dashboard and the notes page). */
  subject?: { label: string; to?: string; icon?: IconName };
}) {
  const s = useSettings();
  const update = useUpdateComment();
  const remove = useDeleteComment();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(c.body);
  const [confirming, setConfirming] = useState(false);
  const fail = (err: unknown) => toastError(errorMessage(err));

  const items: MenuItem[] = [
    {
      label: c.pinned ? 'برداشتن سنجاق' : 'سنجاق کردن',
      icon: 'pin',
      onSelect: () => update.mutate({ id: c.id, pinned: !c.pinned }, { onError: fail }),
    },
    ...(c.mine
      ? [
          {
            label: 'ویرایش',
            icon: 'edit' as const,
            onSelect: () => {
              setDraft(c.body);
              setEditing(true);
            },
          },
          { label: 'حذف', icon: 'trash' as const, danger: true, onSelect: () => setConfirming(true) },
        ]
      : []),
  ];

  return (
    <li
      className={cn(
        'flex flex-col gap-2 rounded-[16px] border bg-surface px-3.5 py-3',
        c.pinned ? 'border-warn-line bg-warn-bg/40' : 'border-line',
      )}
    >
      {/* Who and how long ago, the kind, a task's status and the subject; the link and the menu on the far side. */}
      <div className="flex items-start gap-2.5">
        <Avatar name={c.userName} id={c.userId} src={photoUrl('user', c.userId, c.userPhoto)} size="sm" />
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1.5">
          <span className="flex min-w-0 flex-col leading-[1.45]">
            <b className="truncate text-[13.5px]">{c.userName}</b>
            <span className="text-[11.5px] text-muted" title={formatDateTime(c.createdAt, s)}>
              {formatAgo(c.createdAt, s)}
              {c.edited && ' · ویرایش‌شده'}
            </span>
          </span>
          <KindChip kind={c.kind} />
          {c.kind === 'task' && <TaskStatusControl comment={c} />}
          {subject && (
            <span className="inline-flex h-7 max-w-full min-w-0 items-center gap-1 rounded-full border border-primary/30 bg-primary-soft/50 px-2.5 text-[12px] font-semibold text-primary-ink">
              <Icon name={subject.icon ?? 'file'} className="size-3.5 flex-none" />
              <span className="truncate">{subject.label}</span>
            </span>
          )}
          {c.pinned && <Icon name="pin" size="s" className="text-warn" />}
        </div>
        <span className="-me-1.5 flex flex-none items-center">
          {subject?.to && (
            <Link
              to={subject.to}
              aria-label={`باز کردن ${subject.label}`}
              className="grid size-8 place-items-center rounded-[8px] text-primary hover:bg-primary-soft"
            >
              <Icon name="external" size="s" />
            </Link>
          )}
          <Menu
            items={items}
            trigger={
              <button
                type="button"
                aria-label="گزینه‌های یادداشت"
                className="grid size-8 place-items-center rounded-[8px] text-muted hover:bg-surface-2 hover:text-ink"
              >
                <Icon name="moreV" />
              </button>
            }
          />
        </span>
      </div>
      {editing ? (
        <div className="flex flex-col gap-2 [&>span]:min-h-12 [&>span]:py-2.5">
          <Textarea
            value={draft}
            rows={1}
            maxLength={COMMENT_MAX}
            aria-label="متن یادداشت"
            className="field-sizing-content max-h-60"
            onChange={(e) => setDraft(e.target.value)}
          />
          <div className="flex gap-2">
            <Button
              size="sm"
              loading={update.isPending}
              disabled={!draft.trim() || draft.trim() === c.body}
              onClick={() =>
                update.mutate(
                  { id: c.id, body: draft },
                  { onSuccess: () => setEditing(false), onError: fail },
                )
              }
            >
              ذخیره
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>
              انصراف
            </Button>
          </div>
        </div>
      ) : (
        <p
          className={cn(
            'text-[14.5px] leading-[1.9] break-words whitespace-pre-line',
            c.kind === 'task' && c.status === 'done' && 'text-muted line-through',
          )}
          dir="auto"
        >
          {c.body}
        </p>
      )}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        icon="trash"
        tone="neg"
        title="این یادداشت حذف شود؟"
        description="از فهرست برداشته می‌شود؛ در لاگ فعالیت می‌ماند."
        actions={
          <>
            <Button
              variant="danger"
              loading={remove.isPending}
              onClick={() => remove.mutate(c.id, { onSuccess: () => setConfirming(false), onError: fail })}
            >
              حذف
            </Button>
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              انصراف
            </Button>
          </>
        }
      />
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
