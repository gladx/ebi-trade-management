import { useRef, useState } from 'react';

import type { Attachment, AttachmentEntity } from '../../shared/api-types';
import { ATTACHMENT_ACCEPT, ATTACHMENT_MAX_BYTES, ATTACHMENT_MSG } from '../../shared/attachments';
import { formatDateTime } from '../../shared/format';
import { ATTACHMENT_NOTE_MAX } from '../../shared/schemas';
import { errorMessage } from '../lib/api';
import { shrinkImages } from '../lib/compress';
import {
  useAttachments,
  useDeleteAttachment,
  useUpdateAttachment,
  useUploadAttachments,
} from '../lib/queries';
import { useSettings } from '../lib/settings';
import { Button } from '../ui/Button';
import { cn } from '../ui/cn';
import { Field, Textarea, TextInput } from '../ui/form';
import { Icon } from '../ui/Icon';
import { Lightbox } from '../ui/lightbox';
import { Dialog } from '../ui/overlay';
import { toast, toastError } from '../ui/toast';

/** A receipt chosen for a record that is not saved yet, with the note it will be uploaded with. */
export type PendingFile = { file: File; note: string };

const isPdf = (mime: string) => mime === 'application/pdf';
const fileUrl = (a: Attachment) => `/api/attachments/${a.id}`;

/** Opens the file chooser and hands back the chosen files, images over 1 MB redrawn smaller. */
function useFilePicker(onFiles: (files: File[]) => void) {
  const input = useRef<HTMLInputElement>(null);
  const [shrinking, setShrinking] = useState(false);
  const element = (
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
  );
  return { element, open: () => input.current?.click(), shrinking };
}

const tileClass =
  'relative grid w-[104px] flex-none snap-start place-items-center overflow-hidden rounded-[12px] border border-line bg-surface-2 aspect-[4/5]';

/** A receipt in the gallery: its picture (or «PDF»), and its note under it. */
function Tile({ a, onOpen }: { a: Attachment; onOpen: () => void }) {
  return (
    <li className="flex w-[104px] flex-none flex-col gap-1">
      <button type="button" className={tileClass} onClick={onOpen} aria-label={`رسید ${a.name}`}>
        {isPdf(a.mime) ? (
          <span className="flex flex-col items-center gap-1 text-muted">
            <Icon name="file" size="xl" />
            <b className="text-c">PDF</b>
          </span>
        ) : (
          <img src={fileUrl(a)} alt="" loading="lazy" className="size-full object-cover" />
        )}
      </button>
      <span className={cn('truncate text-c', a.note ? 'text-ink' : 'text-muted')} dir="auto">
        {a.note || a.name}
      </span>
    </li>
  );
}

/**
 * One receipt, opened from the gallery: the picture (full screen on a tap) or the PDF, its note, and — for
 * those who may change the record — saving the note and removing the receipt.
 */
function ReceiptDialog({ a, canEdit, onClose }: { a: Attachment; canEdit: boolean; onClose: () => void }) {
  const s = useSettings();
  const update = useUpdateAttachment();
  const remove = useDeleteAttachment();
  const [note, setNote] = useState(a.note ?? '');
  const [zoom, setZoom] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const dirty = note.trim() !== (a.note ?? '');

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="رسید"
      width={560}
      footer={
        canEdit ? (
          <>
            <Button
              disabled={!dirty}
              loading={update.isPending}
              onClick={() =>
                update.mutate(
                  { id: a.id, note },
                  {
                    onSuccess: () => {
                      toast({ message: 'یادداشت رسید ذخیره شد' });
                      onClose();
                    },
                    onError: (err) => toastError(errorMessage(err)),
                  },
                )
              }
            >
              ذخیره
            </Button>
            {confirming ? (
              <Button
                variant="danger"
                icon="trash"
                loading={remove.isPending}
                onClick={() =>
                  remove.mutate(a.id, {
                    onSuccess: () => {
                      toast({ message: 'رسید حذف شد', icon: 'trash' });
                      onClose();
                    },
                    onError: (err) => toastError(errorMessage(err)),
                  })
                }
              >
                حذف قطعی رسید
              </Button>
            ) : (
              <Button variant="dangerGhost" icon="trash" onClick={() => setConfirming(true)}>
                حذف
              </Button>
            )}
            <Button variant="ghost" className="ms-auto" onClick={onClose}>
              بستن
            </Button>
          </>
        ) : (
          <Button variant="ghost" onClick={onClose}>
            بستن
          </Button>
        )
      }
    >
      {isPdf(a.mime) ? (
        <a
          href={fileUrl(a)}
          target="_blank"
          rel="noreferrer"
          className="flex h-40 flex-col items-center justify-center gap-2 rounded-[14px] border border-line bg-surface-2 text-muted"
        >
          <Icon name="file" size="xl" />
          <b className="text-s text-primary">باز کردن PDF</b>
        </a>
      ) : (
        <button
          type="button"
          onClick={() => setZoom(true)}
          aria-label="نمایش تمام‌صفحه"
          className="grid max-h-[50dvh] place-items-center overflow-hidden rounded-[14px] border border-line bg-surface-2"
        >
          <img src={fileUrl(a)} alt={a.name} className="max-h-[50dvh] w-full object-contain" />
        </button>
      )}
      <span className="truncate text-c text-muted" dir="auto">
        {a.name} · {formatDateTime(a.createdAt, s)}
      </span>
      <Field label="یادداشت" optional>
        <Textarea
          value={note}
          disabled={!canEdit}
          maxLength={ATTACHMENT_NOTE_MAX}
          placeholder="مثلاً فیش بانک ملت"
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>
      {confirming && (
        <p className="text-s text-neg">رسید از این رکورد برداشته می‌شود؛ در لاگ فعالیت می‌ماند.</p>
      )}
      {zoom && <Lightbox src={fileUrl(a)} alt={a.name} open onOpenChange={(o) => !o && setZoom(false)} />}
    </Dialog>
  );
}

/**
 * Receipts of a saved record as a gallery strip: a tap opens one (note, remove); «افزودن» adds more for those
 * allowed to change the record.
 */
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
  const [open, setOpen] = useState<Attachment | null>(null);
  const picker = useFilePicker((files) =>
    upload.mutate(
      { entityId, files: files.map((file) => ({ file, note: '' })) },
      {
        onSuccess: () => toast({ message: 'رسید پیوست شد' }),
        onError: (err) => toastError(errorMessage(err)),
      },
    ),
  );
  const items = list.data ?? [];
  const busy = upload.isPending || picker.shrinking;

  return (
    <section className="flex flex-col gap-2">
      <span className="text-[13px] font-semibold">
        رسیدها{items.length > 0 && <span className="font-normal text-muted"> ({items.length})</span>}
      </span>
      {list.isPending ? (
        <p className="text-s text-muted">در حال بارگذاری…</p>
      ) : items.length === 0 && !canEdit ? (
        <p className="text-s text-muted">رسیدی پیوست نشده است.</p>
      ) : (
        <ul className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1">
          {items.map((a) => (
            <Tile key={a.id} a={a} onOpen={() => setOpen(a)} />
          ))}
          {canEdit && (
            <li className="flex w-[104px] flex-none flex-col gap-1">
              <button
                type="button"
                disabled={busy}
                onClick={picker.open}
                className={cn(tileClass, 'border-dashed border-line-strong bg-surface text-primary')}
              >
                <span className="flex flex-col items-center gap-1">
                  <Icon
                    name={busy ? 'refresh' : 'plus'}
                    size="l"
                    className={busy ? 'animate-spin' : undefined}
                  />
                  <b className="text-c">افزودن رسید</b>
                </span>
              </button>
            </li>
          )}
        </ul>
      )}
      {picker.element}
      {open && <ReceiptDialog a={open} canEdit={canEdit} onClose={() => setOpen(null)} />}
    </section>
  );
}

/** Receipts chosen for a record that is not saved yet, each with a note; uploaded right after saving it. */
export function PendingFiles({
  files,
  onChange,
}: {
  files: PendingFile[];
  onChange: (files: PendingFile[]) => void;
}) {
  const picker = useFilePicker((added) => onChange([...files, ...added.map((file) => ({ file, note: '' }))]));
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-semibold">
          رسیدها <em className="font-normal text-muted not-italic">(اختیاری)</em>
        </span>
        <Button variant="outline" size="sm" icon="paperclip" loading={picker.shrinking} onClick={picker.open}>
          افزودن رسید
        </Button>
      </div>
      {files.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {files.map((f, i) => (
            <li key={`${f.file.name}-${i}`} className="flex flex-col gap-1 rounded-[12px] bg-surface-2 p-2">
              <div className="flex items-center gap-2 text-s">
                <Icon
                  name={f.file.type === 'application/pdf' ? 'file' : 'image'}
                  size="s"
                  className="text-muted"
                />
                <span className="min-w-0 flex-1 truncate" dir="auto">
                  {f.file.name}
                </span>
                <button
                  type="button"
                  aria-label={`برداشتن ${f.file.name}`}
                  className="grid size-7 place-items-center rounded-[8px] text-muted hover:text-neg"
                  onClick={() => onChange(files.filter((_, j) => j !== i))}
                >
                  <Icon name="x" size="s" />
                </button>
              </div>
              <TextInput
                value={f.note}
                maxLength={ATTACHMENT_NOTE_MAX}
                placeholder="یادداشت رسید (اختیاری)"
                aria-label={`یادداشت ${f.file.name}`}
                boxClassName="h-10 bg-surface"
                onChange={(e) =>
                  onChange(files.map((g, j) => (j === i ? { ...g, note: e.target.value } : g)))
                }
              />
            </li>
          ))}
        </ul>
      )}
      {picker.element}
    </section>
  );
}
