import { and, asc, count, eq, isNull } from 'drizzle-orm';

import type { Attachment, AttachmentEntity } from '../../shared/api-types';
import {
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_MSG,
  type AttachmentMime,
  ATTACHMENTS_PER_RECORD,
  sniffMime,
} from '../../shared/attachments';
import { ATTACHMENT_ENTITY_LABELS } from '../../shared/copy';
import type { Section } from '../../shared/permissions';
import { attachmentEntity, attachmentPatch } from '../../shared/schemas';
import { logActivity } from '../activity';
import type { Conn } from '../db';
import { attachments, deposits, havalehs, invoices, payouts } from '../db/schema';
import {
  ApiError,
  notFound,
  paramId,
  parseBody,
  requireEditWindow,
  requirePermission,
  type Router,
} from '../http';
import { nowIso } from '../repo';

/** A record's receipts follow the permissions of the section the record is in. */
export const SECTION_OF: Record<AttachmentEntity, Section> = {
  deposit: 'deposits',
  havaleh: 'havalehs',
  invoice: 'invoices',
  payout: 'payouts',
};

const TABLE_OF = { deposit: deposits, havaleh: havalehs, invoice: invoices, payout: payouts } as const;

const bad = (message: string) => new ApiError(400, 'VALIDATION', message, { file: message });

const cols = {
  id: attachments.id,
  entity: attachments.entity,
  entityId: attachments.entityId,
  name: attachments.name,
  mime: attachments.mime,
  size: attachments.size,
  note: attachments.note,
  createdAt: attachments.createdAt,
};

/** The record the receipts belong to; 404 when there is none. */
export function owner(db: Conn, entity: AttachmentEntity, id: number) {
  const table = TABLE_OF[entity];
  const row = db
    .select({ id: table.id, deletedAt: table.deletedAt, createdAt: table.createdAt })
    .from(table)
    .where(eq(table.id, id))
    .get();
  if (!row) throw notFound();
  return row;
}

export function parseEntity(value: string | null | undefined): AttachmentEntity {
  const parsed = attachmentEntity.safeParse(value);
  if (!parsed.success) throw notFound();
  return parsed.data;
}

/** The upload's own name, trimmed to something printable; the type comes from the bytes. */
function cleanName(name: string, mime: string): string {
  const base = [...name]
    .filter((ch) => ch.charCodeAt(0) > 0x1f && ch.charCodeAt(0) !== 0x7f && ch !== '/' && ch !== '\\')
    .join('')
    .trim()
    .slice(0, 120);
  return base || (mime === 'application/pdf' ? 'رسید.pdf' : 'رسید');
}

function liveAttachment(db: Conn, id: number) {
  const row = db
    .select()
    .from(attachments)
    .where(and(eq(attachments.id, id), isNull(attachments.deletedAt)))
    .get();
  if (!row) throw notFound();
  return row;
}

export function registerAttachmentRoutes(r: Router) {
  r.authed('GET', '/api/attachments', (ctx) => {
    const entity = parseEntity(ctx.url.searchParams.get('entity'));
    requirePermission(ctx, SECTION_OF[entity], 'view');
    const entityId = Number(ctx.url.searchParams.get('entityId'));
    if (!Number.isSafeInteger(entityId) || entityId <= 0) throw notFound();
    const list: Attachment[] = ctx.db
      .select(cols)
      .from(attachments)
      .where(
        and(
          eq(attachments.entity, entity),
          eq(attachments.entityId, entityId),
          isNull(attachments.deletedAt),
        ),
      )
      .orderBy(asc(attachments.id))
      .all();
    return { attachments: list };
  });

  /** multipart/form-data with one or more `file` fields. All or nothing. */
  r.authed('POST', '/api/attachments/:entity/:entityId', async (ctx) => {
    const entity = parseEntity(ctx.params.entity);
    requirePermission(ctx, SECTION_OF[entity], 'edit');
    const record = owner(ctx.db, entity, paramId(ctx, 'entityId'));
    if (record.deletedAt) throw new ApiError(409, 'RECORD_DELETED', 'رکورد حذف‌شده را ابتدا بازیابی کنید.');
    requireEditWindow(ctx, record.createdAt);
    let form: FormData;
    try {
      form = await ctx.req.formData();
    } catch {
      throw bad(ATTACHMENT_MSG.empty);
    }
    const files = form.getAll('file').filter((f): f is File => f instanceof Blob);
    // One note for what is sent together (the client sends one file per request).
    const note = attachmentPatch.parse({ note: form.get('note') ?? null }).note;
    if (files.length === 0) throw bad(ATTACHMENT_MSG.empty);
    const uploads: { data: Uint8Array; mime: AttachmentMime; name: string }[] = [];
    for (const f of files) {
      if (f.size === 0) throw bad(ATTACHMENT_MSG.empty);
      if (f.size > ATTACHMENT_MAX_BYTES) throw bad(ATTACHMENT_MSG.size);
      const data = new Uint8Array(await f.arrayBuffer());
      const mime = sniffMime(data);
      if (!mime) throw bad(ATTACHMENT_MSG.type);
      uploads.push({ data, mime, name: cleanName(f.name ?? '', mime) });
    }
    const added = ctx.db.transaction((tx) => {
      const existing =
        tx
          .select({ n: count() })
          .from(attachments)
          .where(
            and(
              eq(attachments.entity, entity),
              eq(attachments.entityId, record.id),
              isNull(attachments.deletedAt),
            ),
          )
          .get()?.n ?? 0;
      if (existing + uploads.length > ATTACHMENTS_PER_RECORD) throw bad(ATTACHMENT_MSG.count);
      const rows = uploads.map((u) =>
        tx
          .insert(attachments)
          .values({
            entity,
            entityId: record.id,
            name: u.name,
            mime: u.mime,
            note,
            size: u.data.byteLength,
            data: Buffer.from(u.data),
            createdBy: ctx.user.id,
          })
          .returning(cols)
          .get(),
      );
      logActivity(tx, ctx, {
        action: 'attach',
        entity,
        entityId: record.id,
        summary: `رسید «${rows.map((a) => a.name).join('»، «')}» به ${ATTACHMENT_ENTITY_LABELS[entity]} پیوست شد.`,
      });
      return rows as Attachment[];
    });
    return Response.json({ attachments: added }, { status: 201 });
  });

  /** The receipt's bytes, shown inline. Ids never get new content, so the browser may keep it. */
  r.authed('GET', '/api/attachments/:id', (ctx) => {
    const a = liveAttachment(ctx.db, paramId(ctx));
    requirePermission(ctx, SECTION_OF[a.entity], 'view');
    return new Response(new Blob([a.data as BlobPart]), {
      headers: {
        'content-type': a.mime,
        'content-disposition': `inline; filename*=UTF-8''${encodeURIComponent(a.name)}`,
        'cache-control': 'private, max-age=31536000, immutable',
        'x-content-type-options': 'nosniff',
      },
    });
  });

  /** A receipt's note; like adding or removing it, only while its record may still be changed. */
  r.authed('PATCH', '/api/attachments/:id', async (ctx) => {
    const a = liveAttachment(ctx.db, paramId(ctx));
    requirePermission(ctx, SECTION_OF[a.entity], 'edit');
    requireEditWindow(ctx, owner(ctx.db, a.entity, a.entityId).createdAt);
    const { note } = await parseBody(ctx, attachmentPatch);
    if (note !== a.note) {
      ctx.db.transaction((tx) => {
        tx.update(attachments).set({ note }).where(eq(attachments.id, a.id)).run();
        logActivity(tx, ctx, {
          action: 'update',
          entity: a.entity,
          entityId: a.entityId,
          summary: `یادداشت رسید «${a.name}» از ${ATTACHMENT_ENTITY_LABELS[a.entity]} ویرایش شد.`,
          changes: [{ label: 'یادداشت رسید', from: a.note || '—', to: note || '—' }],
        });
      });
    }
    return {
      attachment: ctx.db.select(cols).from(attachments).where(eq(attachments.id, a.id)).get() as Attachment,
    };
  });

  r.authed('DELETE', '/api/attachments/:id', (ctx) => {
    const a = liveAttachment(ctx.db, paramId(ctx));
    requirePermission(ctx, SECTION_OF[a.entity], 'edit');
    // A receipt is part of its record: it goes only while the record may still be changed.
    requireEditWindow(ctx, owner(ctx.db, a.entity, a.entityId).createdAt);
    ctx.db.transaction((tx) => {
      tx.update(attachments).set({ deletedAt: nowIso() }).where(eq(attachments.id, a.id)).run();
      logActivity(tx, ctx, {
        action: 'detach',
        entity: a.entity,
        entityId: a.entityId,
        summary: `رسید «${a.name}» از ${ATTACHMENT_ENTITY_LABELS[a.entity]} حذف شد.`,
      });
    });
  });
}
