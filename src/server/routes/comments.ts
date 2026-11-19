import { and, asc, eq, isNull, sql } from 'drizzle-orm';

import type { Comment } from '../../shared/api-types';
import { ATTACHMENT_ENTITY_LABELS } from '../../shared/copy';
import { commentInput } from '../../shared/schemas';
import { logActivity } from '../activity';
import type { Conn } from '../db';
import { comments, users } from '../db/schema';
import {
  ApiError,
  type AuthedCtx,
  notFound,
  paramId,
  parseBody,
  requirePermission,
  type Router,
} from '../http';
import { photoVersion, recorderName } from '../repo';
import { owner, parseEntity, SECTION_OF } from './attachments';

/*
 * Comments («کامنت») on deposits, havalehs, invoices and payouts. Anyone who may see a record may comment on
 * it, also past their role's edit window and on deleted records: a comment changes nothing in the books.
 * Its author may take it back; the log keeps that it was there.
 */

const cols = {
  id: comments.id,
  entity: comments.entity,
  entityId: comments.entityId,
  userId: comments.userId,
  userName: recorderName,
  userPhoto: photoVersion('user', comments.userId),
  userSystem: sql<number>`(select sr.system from roles sr where sr.id = ${users.roleId})`,
  body: comments.body,
  createdAt: comments.createdAt,
};

function list(db: Conn, ctx: AuthedCtx, where: Parameters<typeof and>[0]): Comment[] {
  return db
    .select(cols)
    .from(comments)
    .innerJoin(users, eq(users.id, comments.userId))
    .where(and(where, isNull(comments.deletedAt)))
    .orderBy(asc(comments.id))
    .all()
    .map(({ userSystem, ...c }) => ({
      ...c,
      // A hidden technical manager shows no picture to others.
      userPhoto: userSystem && !ctx.user.role.system ? null : c.userPhoto,
      // The technical manager sees their own name; everyone else sees the role.
      userName: ctx.user.role.system && c.userId === ctx.user.id ? ctx.user.name : (c.userName ?? '—'),
      mine: c.userId === ctx.user.id,
    }));
}

const excerpt = (body: string) => (body.length > 80 ? `${body.slice(0, 80)}…` : body);

export function registerCommentRoutes(r: Router) {
  r.authed('GET', '/api/comments', (ctx) => {
    const entity = parseEntity(ctx.url.searchParams.get('entity'));
    requirePermission(ctx, SECTION_OF[entity], 'view');
    const entityId = Number(ctx.url.searchParams.get('entityId'));
    if (!Number.isSafeInteger(entityId) || entityId <= 0) throw notFound();
    return { comments: list(ctx.db, ctx, and(eq(comments.entity, entity), eq(comments.entityId, entityId))) };
  });

  r.authed('POST', '/api/comments/:entity/:entityId', async (ctx) => {
    const entity = parseEntity(ctx.params.entity);
    requirePermission(ctx, SECTION_OF[entity], 'view');
    const record = owner(ctx.db, entity, paramId(ctx, 'entityId'));
    const { body } = await parseBody(ctx, commentInput);
    const id = ctx.db.transaction((tx) => {
      const row = tx
        .insert(comments)
        .values({ entity, entityId: record.id, userId: ctx.user.id, body })
        .returning({ id: comments.id })
        .get();
      logActivity(tx, ctx, {
        action: 'comment',
        entity,
        entityId: record.id,
        summary: `کامنت روی ${ATTACHMENT_ENTITY_LABELS[entity]}: «${excerpt(body)}»`,
      });
      return row.id;
    });
    return Response.json({ comment: list(ctx.db, ctx, eq(comments.id, id))[0] }, { status: 201 });
  });

  r.authed('DELETE', '/api/comments/:id', (ctx) => {
    const c = ctx.db
      .select()
      .from(comments)
      .where(and(eq(comments.id, paramId(ctx)), isNull(comments.deletedAt)))
      .get();
    if (!c) throw notFound();
    requirePermission(ctx, SECTION_OF[c.entity], 'view');
    if (c.userId !== ctx.user.id) {
      throw new ApiError(403, 'NOT_YOUR_COMMENT', 'فقط نویسندهٔ کامنت می‌تواند آن را حذف کند.');
    }
    ctx.db.transaction((tx) => {
      tx.update(comments).set({ deletedAt: new Date().toISOString() }).where(eq(comments.id, c.id)).run();
      logActivity(tx, ctx, {
        action: 'delete',
        entity: c.entity,
        entityId: c.entityId,
        summary: `کامنت «${excerpt(c.body)}» از ${ATTACHMENT_ENTITY_LABELS[c.entity]} حذف شد.`,
      });
    });
  });
}
