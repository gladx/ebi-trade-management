import { useRef, useState } from 'react';

import type { Attachment, AttachmentEntity } from '../../shared/api-types';
import { ATTACHMENT_ACCEPT, ATTACHMENT_MAX_BYTES, ATTACHMENT_MSG } from '../../shared/attachments';
import { errorMessage } from '../lib/api';
import { shrinkImages } from '../lib/compress';
import { useAttachments, useDeleteAttachment, useUploadAttachments } from '../lib/queries';
import { Button } from '../ui/Button';
import { cn } from '../ui/cn';
import { Icon } from '../ui/Icon';
import { Lightbox } from '../ui/lightbox';
import { toast, toastError } from '../ui/toast';

const tile =
  'relative grid aspect-[4/3] place-items-center overflow-hidden rounded-[12px] border border-line bg-surface-2';

/** Opens the file chooser and hands back the chosen files, images over 1 MB redrawn smaller. */
function AddButton({
  onFiles,
  busy,
  label,
}: {
  onFiles: (files: File[]) => void;
  busy?: boolean;
  label: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [shrinking, setShrinking] = useState(false);
  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        accept={ATTACHMENT_ACCEPT}
        className="hidden"
        onChange={async (e) => {
          const picked = [...(e.target.files ?? [])];
          e.target.value = '';
          if (picked.length === 0) return;
          setShrinking(true);
          try {
            const files = await shrinkImages(picked);
            if (files.some((f) => f.size > ATTACHMENT_MAX_BYTES)) {
              toastError(ATTACHMENT_MSG.size);
              return;
            }
            onFiles(files);
          } finally {
            setShrinking(false);
          }
        }}
      />
      <Button
        variant="outline"
        size="sm"
        icon="paperclip"
        loading={busy || shrinking}
        onClick={() => input.current?.click()}
      >
        {label}
      </Button>
    </>
  );
}

/** Receipts of a saved record: tiles that open on a tap, with add and remove for those allowed to edit. */
export function Attachments({
  entity,
  entityId,
  canEdit,
}: {
  entity: AttachmentEntity;
  entityId: number;
  canEdit: boolean;
}) {
  const list = useAttachments(entity, entityId);
  const upload = useUploadAttachments(entity);
  const remove = useDeleteAttachment();
  const [viewing, setViewing] = useState<Attachment | null>(null);
  const items = list.data ?? [];

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-semibold">رسیدها</span>
        {canEdit && (
          <AddButton
            label="افزودن رسید"
            busy={upload.isPending}
            onFiles={(files) =>
              upload.mutate(
                { entityId, files },
                {
                  onSuccess: () => toast({ message: 'رسید پیوست شد' }),
                  onError: (err) => toastError(errorMessage(err)),
                },
              )
            }
          />
        )}
      </div>
      {items.length === 0 ? (
        <p className="text-s text-muted">{list.isPending ? 'در حال بارگذاری…' : 'رسیدی پیوست نشده است.'}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {items.map((a) => {
            const url = `/api/attachments/${a.id}`;
            const pdf = a.mime === 'application/pdf';
            return (
              <li key={a.id} className="flex flex-col gap-1">
                <div className={tile}>
                  {pdf ? (
                    <a
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex flex-col items-center gap-1 text-muted"
                      aria-label={`نمایش ${a.name}`}
                    >
                      <Icon name="file" size="xl" />
                      <b className="text-c">PDF</b>
                    </a>
                  ) : (
                    <button
                      type="button"
                      className="size-full"
                      onClick={() => setViewing(a)}
                      aria-label={`نمایش ${a.name}`}
                    >
                      <img src={url} alt={a.name} loading="lazy" className="size-full object-contain" />
                    </button>
                  )}
                  {canEdit && (
                    <button
                      type="button"
                      aria-label={`حذف ${a.name}`}
                      disabled={remove.isPending}
                      onClick={() =>
                        remove.mutate(a.id, {
                          onSuccess: () => toast({ message: 'رسید حذف شد', icon: 'trash' }),
                          onError: (err) => toastError(errorMessage(err)),
                        })
                      }
                      className="absolute end-1.5 top-1.5 grid size-8 place-items-center rounded-[9px] bg-surface text-neg shadow-s"
                    >
                      <Icon name="trash" size="s" />
                    </button>
                  )}
                </div>
                <span className="truncate text-c text-muted" dir="auto">
                  {a.name}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {viewing && (
        <Lightbox
          src={`/api/attachments/${viewing.id}`}
          alt={viewing.name}
          open
          onOpenChange={(o) => !o && setViewing(null)}
        />
      )}
    </div>
  );
}

/** Receipts chosen for a record that is not saved yet; the form uploads them right after saving it. */
export function PendingFiles({ files, onChange }: { files: File[]; onChange: (files: File[]) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-semibold">
          رسیدها <em className="font-normal text-muted not-italic">(اختیاری)</em>
        </span>
        <AddButton label="افزودن رسید" onFiles={(added) => onChange([...files, ...added])} />
      </div>
      {files.length > 0 && (
        <ul className="flex flex-col gap-1">
          {files.map((f, i) => (
            <li
              key={`${f.name}-${i}`}
              className={cn('flex items-center gap-2 rounded-[10px] bg-surface-2 px-3 py-1.5 text-s')}
            >
              <Icon name={f.type === 'application/pdf' ? 'file' : 'image'} size="s" className="text-muted" />
              <span className="min-w-0 flex-1 truncate" dir="auto">
                {f.name}
              </span>
              <button
                type="button"
                aria-label={`برداشتن ${f.name}`}
                className="grid size-7 place-items-center rounded-[8px] text-muted hover:text-neg"
                onClick={() => onChange(files.filter((_, j) => j !== i))}
              >
                <Icon name="x" size="s" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
