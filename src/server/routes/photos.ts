import { and, eq } from 'drizzle-orm';

import { PHOTO_ENTITIES, type PhotoEntity } from '../../shared/api-types';
import { sniffMime } from '../../shared/attachments';
import { can } from '../../shared/permissions';
import { logActivity } from '../activity';
import { customers, photos, roles, suppliers, users } from '../db/schema';
import { ApiError, type AuthedCtx, forbidden, notFound, paramId, type Router } from '../http';
import { nowIso } from '../repo';
import { manages } from './users';

/*
 * Profile pictures of users, customers and suppliers: one each, replaced in place (not money, so not kept
 * after removal). Seen by whoever may see the person; changed by whoever may edit them, and everyone may
 * change their own. A technical manager does not exist for those who do not hold that role.
 */

export const PHOTO_MAX_BYTES = 2 * 1024 * 1024;
const IMAGE = new Set(['image/jpeg', 'image/png', 'image/webp']);

const LABEL: Record<PhotoEntity, string> = { user: 'کاربر', customer: 'مشتری', supplier: 'فروشنده' };

function parseEntity(value: string | undefined): PhotoEntity {
  if (!PHOTO_ENTITIES.includes(value as PhotoEntity)) throw notFound();
  return value as PhotoEntity;
}

/** The person's name, after checking the signed-in user may see (or, with `edit`, change) their picture. */
function authorize(ctx: AuthedCtx, entity: PhotoEntity, id: number, edit: boolean): string {
  if (entity === 'customer') {
    const row = ctx.db.select({ name: customers.name }).from(customers).where(eq(customers.id, id)).get();
    if (!row) throw notFound();
    if (!can(ctx.user.permissions, 'customers', edit ? 'edit' : 'view')) throw forbidden();
    return row.name;
  }
  if (entity === 'supplier') {
    const row = ctx.db.select({ name: suppliers.name }).from(suppliers).where(eq(suppliers.id, id)).get();
    if (!row) throw notFound();
    if (!can(ctx.user.permissions, 'suppliers', edit ? 'edit' : 'view')) throw forbidden();
    return row.name;
  }
  const row = ctx.db
    .select({ name: users.name, role: roles })
    .from(users)
    .innerJoin(roles, eq(roles.id, users.roleId))
    .where(eq(users.id, id))
    .get();
  if (!row || (row.role.system && !ctx.user.role.system)) throw notFound();
  if (id === ctx.user.id) return row.name;
  // Others' pictures show next to their comments and records, so every signed-in user may see them.
  if (!edit) return row.name;
  if (!can(ctx.user.permissions, 'users', 'edit') || !manages(ctx, row.role)) throw forbidden();
  return row.name;
}

export function registerPhotoRoutes(r: Router) {
  r.authed('GET', '/api/photos/:entity/:id', (ctx) => {
    const entity = parseEntity(ctx.params.entity);
    const id = paramId(ctx);
    authorize(ctx, entity, id, false);
    const p = ctx.db
      .select()
      .from(photos)
      .where(and(eq(photos.entity, entity), eq(photos.entityId, id)))
      .get();
    if (!p) throw notFound();
    return new Response(new Blob([p.data as BlobPart]), {
      headers: {
        'content-type': p.mime,
        // The URL carries the version (?v=…): a new picture is a new URL.
        'cache-control': 'private, max-age=31536000, immutable',
        'x-content-type-options': 'nosniff',
      },
    });
  });

  /** multipart/form-data with one `file`: a JPEG, PNG or WebP up to 2 MB (the client shrinks it first). */
  r.authed('PUT', '/api/photos/:entity/:id', async (ctx) => {
    const entity = parseEntity(ctx.params.entity);
    const id = paramId(ctx);
    const name = authorize(ctx, entity, id, true);
    const bad = (message: string) => new ApiError(400, 'VALIDATION', message, { file: message });
    let file: FormDataEntryValue | null = null;
    try {
      file = (await ctx.req.formData()).get('file');
    } catch {}
    if (!(file instanceof Blob) || file.size === 0) throw bad('عکسی انتخاب نشده است.');
    if (file.size > PHOTO_MAX_BYTES) throw bad('حجم عکس حداکثر ۲ مگابایت است.');
    const data = new Uint8Array(await file.arrayBuffer());
    const mime = sniffMime(data);
    if (!mime || !IMAGE.has(mime)) throw bad('فقط عکس (JPEG، PNG، WebP) پذیرفته می‌شود.');
    const updatedAt = nowIso();
    ctx.db.transaction((tx) => {
      tx.insert(photos)
        .values({ entity, entityId: id, mime, data: Buffer.from(data), updatedAt })
        .onConflictDoUpdate({
          target: [photos.entity, photos.entityId],
          set: { mime, data: Buffer.from(data), updatedAt },
        })
        .run();
      logActivity(tx, ctx, {
        action: 'update',
        entity,
        entityId: id,
        summary: `عکس پروفایل ${LABEL[entity]} «${name}» تغییر کرد.`,
      });
    });
    return { photo: updatedAt };
  });

  r.authed('DELETE', '/api/photos/:entity/:id', (ctx) => {
    const entity = parseEntity(ctx.params.entity);
    const id = paramId(ctx);
    const name = authorize(ctx, entity, id, true);
    const where = and(eq(photos.entity, entity), eq(photos.entityId, id));
    if (!ctx.db.select({ id: photos.entityId }).from(photos).where(where).get()) return;
    ctx.db.transaction((tx) => {
      tx.delete(photos).where(where).run();
      logActivity(tx, ctx, {
        action: 'update',
        entity,
        entityId: id,
        summary: `عکس پروفایل ${LABEL[entity]} «${name}» حذف شد.`,
      });
    });
  });
}
