import { useState } from 'react';

import type { AttachmentEntity } from '../../shared/api-types';
import { formatDateTime } from '../../shared/format';
import { COMMENT_MAX } from '../../shared/schemas';
import { errorMessage } from '../lib/api';
import { useAddComment, useComments, useDeleteComment } from '../lib/queries';
import { useSettings } from '../lib/settings';
import { Button } from '../ui/Button';
import { Avatar } from '../ui/display';
import { Textarea } from '../ui/form';
import { Icon } from '../ui/Icon';
import { toastError } from '../ui/toast';

/**
 * «کامنت‌ها» of a record: oldest first, then a box to add one. Open to everyone who may see the record, also
 * when the record itself is locked; each author may delete their own.
 */
export function Comments({ entity, entityId }: { entity: AttachmentEntity; entityId: number }) {
  const s = useSettings();
  const list = useComments(entity, entityId);
  const add = useAddComment(entity, entityId);
  const remove = useDeleteComment();
  const [body, setBody] = useState('');
  const items = list.data ?? [];

  function send() {
    if (!body.trim()) return;
    add.mutate(body, {
      onSuccess: () => setBody(''),
      onError: (err) => toastError(errorMessage(err)),
    });
  }

  return (
    <section className="flex flex-col gap-2.5 border-t border-line pt-3.5">
      <span className="flex items-center gap-1.5 text-[13px] font-semibold">
        <Icon name="chat" size="s" className="text-muted" />
        کامنت‌ها{items.length > 0 && <span className="font-normal text-muted"> ({items.length})</span>}
      </span>
      {items.length > 0 && (
        <ul className="flex flex-col gap-2">
          {items.map((c) => (
            <li key={c.id} className="flex gap-2.5">
              <Avatar name={c.userName} id={c.userId} size="sm" />
              <div className="flex min-w-0 flex-1 flex-col rounded-[12px] bg-surface-2 px-3 py-2">
                <div className="flex items-center gap-2 text-c">
                  <b className="truncate">{c.userName}</b>
                  <span className="text-muted">{formatDateTime(c.createdAt, s)}</span>
                  {c.mine && (
                    <button
                      type="button"
                      aria-label="حذف کامنت"
                      disabled={remove.isPending}
                      onClick={() => remove.mutate(c.id, { onError: (err) => toastError(errorMessage(err)) })}
                      className="ms-auto grid size-7 place-items-center rounded-[8px] text-muted hover:text-neg"
                    >
                      <Icon name="trash" size="s" />
                    </button>
                  )}
                </div>
                <p className="text-[14px] leading-[1.8] break-words whitespace-pre-line" dir="auto">
                  {c.body}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {/* One line to start with; it grows as it is typed into. */}
      <div className="flex items-end gap-2 [&>span]:min-h-12 [&>span]:flex-1 [&>span]:py-2.5">
        <Textarea
          value={body}
          rows={1}
          maxLength={COMMENT_MAX}
          placeholder="کامنت بگذارید…"
          aria-label="کامنت تازه"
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
          aria-label="ارسال کامنت"
          loading={add.isPending}
          disabled={!body.trim()}
          onClick={send}
        />
      </div>
    </section>
  );
}
