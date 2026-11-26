import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, ne, or, sql } from 'drizzle-orm';

import type { Comment, NoteItem } from '../../shared/api-types';
import {
  COMMENT_KIND_LABELS,
  COMMENT_TARGET_LABELS,
  COMMENT_TARGETS,
  type CommentTarget,
  TASK_STATUS_LABELS,
} from '../../shared/comments';
import { can, type Section } from '../../shared/permissions';
import { commentInput, commentPatch, notesQuery } from '../../shared/schemas';
import { logActivity } from '../activity';
import type { Conn } from '../db';
import { comments, customers, deposits, havalehs, invoices, payouts, suppliers, users } from '../db/schema';
import {
  ApiError,
  type AuthedCtx,
  forbidden,
  notFound,
  paramId,
  parseBody,
  parseQuery,
  type Router,
} from '../http';
import { nowIso, photoVersion, recorderName } from '../repo';

/*
 * Comments («یادداشت‌ها»): a note, a point the customer made, or a task (todo → doing → done), on a deposit,
 * havaleh, invoice or payout, on a customer, or general (`entity_id` 0). Anyone who may see the subject may
 * comment and move a task along — also past their edit window, since a comment changes nothing in the
 * books. Only the author takes a comment back; the log keeps that it was there.
 */

/** The section whose «مشاهده» opens a subject; general comments are for everyone. */
const SECTION_OF: Record<CommentTarget, Section | null> = {
  deposit: 'deposits',
  havaleh: 'havalehs',
  invoice: 'invoices',
  payout: 'payouts',
  customer: 'customers',
  general: null,
};

const visible = (ctx: AuthedCtx, target: CommentTarget) => {
  const section = SECTION_OF[target];
  return !section || can(ctx.user.permissions, section, 'view');
};

function parseTarget(value: string | null | undefined): CommentTarget {
  if (!COMMENT_TARGETS.includes(value as CommentTarget)) throw notFound();
  return value as CommentTarget;
}

/** What a comment is about, by its id, with its customer: 404 when it does not exist. */
function subject(
  db: Conn,
  target: CommentTarget,
  id: number,
): { label: string | null; customerId: number | null; customerName: string | null } {
  const withCustomer = (customerId: number, label: string) => {
    const c = db.select({ name: customers.name }).from(customers).where(eq(customers.id, customerId)).get();
    return { label, customerId, customerName: c?.name ?? null };
  };
  switch (target) {
    case 'general':
      if (id !== 0) throw notFound();
      return { label: null, customerId: null, customerName: null };
    case 'customer': {
      const c = db.select({ name: customers.name }).from(customers).where(eq(customers.id, id)).get();
      if (!c) throw notFound();
      return { label: c.name, customerId: id, customerName: c.name };
    }
    case 'deposit': {
      const r = db.select().from(deposits).where(eq(deposits.id, id)).get();
      if (!r) throw notFound();
      return withCustomer(r.customerId, r.trackingCode ? `واریزی ${r.trackingCode}` : 'واریزی');
    }
    case 'havaleh': {
      const r = db.select().from(havalehs).where(eq(havalehs.id, id)).get();
      if (!r) throw notFound();
      return withCustomer(r.customerId, `حوالهٔ ${r.seq}`);
    }
    case 'invoice': {
      const r = db.select().from(invoices).where(eq(invoices.id, id)).get();
      if (!r) throw notFound();
      return withCustomer(r.customerId, `فاکتور ${r.number}`);
    }
    case 'payout': {
      const r = db
        .select({
          customerId: payouts.customerId,
          supplier: sql<string | null>`coalesce(${suppliers.name}, ${payouts.supplierText})`,
        })
        .from(payouts)
        .leftJoin(suppliers, eq(suppliers.id, payouts.supplierId))
        .where(eq(payouts.id, id))
        .get();
      if (!r) throw notFound();
      return withCustomer(r.customerId, r.supplier ? `پرداخت به ${r.supplier}` : 'پرداخت ارزی');
    }
  }
}

const cols = {
  id: comments.id,
  entity: comments.entity,
  entityId: comments.entityId,
  kind: comments.kind,
  status: comments.status,
  userId: comments.userId,
  userName: recorderName,
  userPhoto: photoVersion('user', comments.userId),
  userSystem: sql<number>`(select sr.system from roles sr where sr.id = ${users.roleId})`,
  body: comments.body,
  pinnedAt: comments.pinnedAt,
  editedAt: comments.editedAt,
  createdAt: comments.createdAt,
};

function rows(
  db: Conn,
  ctx: AuthedCtx,
  where: Parameters<typeof and>[0],
  order: 'asc' | 'desc' | 'pinned' = 'asc',
  limit?: number,
): Comment[] {
  const q = db
    .select(cols)
    .from(comments)
    .innerJoin(users, eq(users.id, comments.userId))
    .where(and(where, isNull(comments.deletedAt)))
    .orderBy(
      ...(order === 'asc'
        ? [asc(comments.id)]
        : order === 'desc'
          ? [desc(comments.id)]
          : // Pinned first, the latest pinned on top, then the newest.
            [sql`${comments.pinnedAt} is null`, desc(comments.pinnedAt), desc(comments.id)]),
    );
  return (limit ? q.limit(limit) : q).all().map(({ userSystem, pinnedAt, editedAt, ...c }) => ({
    ...c,
    pinned: !!pinnedAt,
    edited: !!editedAt,
    // The technical manager sees their own name and picture; everyone else sees the role.
    userName: ctx.user.role.system && c.userId === ctx.user.id ? ctx.user.name : (c.userName ?? '—'),
    userPhoto: userSystem && !ctx.user.role.system ? null : c.userPhoto,
    mine: c.userId === ctx.user.id,
  }));
}

const excerpt = (body: string) => (body.length > 80 ? `${body.slice(0, 80)}…` : body);

function liveComment(ctx: AuthedCtx, id: number) {
  const c = ctx.db
    .select()
    .from(comments)
    .where(and(eq(comments.id, id), isNull(comments.deletedAt)))
    .get();
  if (!c) throw notFound();
  if (!visible(ctx, c.entity)) throw forbidden();
  return c;
}

export function registerCommentRoutes(r: Router) {
  r.authed('GET', '/api/comments', (ctx) => {
    const target = parseTarget(ctx.url.searchParams.get('entity'));
    if (!visible(ctx, target)) throw forbidden();
    const entityId = Number(ctx.url.searchParams.get('entityId'));
    if (!Number.isSafeInteger(entityId) || entityId < 0) throw notFound();
    return {
      comments: rows(ctx.db, ctx, and(eq(comments.entity, target), eq(comments.entityId, entityId))),
    };
  });

  /**
   * The dashboard's feed: the newest comments on everything the user may see, each with what it is about;
   * `open=1` keeps only tasks not done, `before` pages back.
   */
  r.authed('GET', '/api/notes', (ctx) => {
    const q = parseQuery(ctx, notesQuery);
    const targets = COMMENT_TARGETS.filter((t) => visible(ctx, t));
    const list = rows(
      ctx.db,
      ctx,
      and(
        inArray(comments.entity, targets),
        q.kind ? eq(comments.kind, q.kind) : undefined,
        q.open ? and(eq(comments.kind, 'task'), ne(comments.status, 'done')) : undefined,
        q.pinned ? isNotNull(comments.pinnedAt) : undefined,
        q.before ? lt(comments.id, q.before) : undefined,
      ),
      q.pinnedFirst ? 'pinned' : 'desc',
      q.limit + 1,
    );
    const items: NoteItem[] = list.slice(0, q.limit).map((c) => {
      let target: NoteItem['target'];
      try {
        target = subject(ctx.db, c.entity, c.entityId);
      } catch {
        target = { label: null, customerId: null, customerName: null };
      }
      return { ...c, target };
    });
    const openTasks =
      ctx.db
        .select({ n: sql<number>`count(*)` })
        .from(comments)
        .where(
          and(
            inArray(comments.entity, targets),
            eq(comments.kind, 'task'),
            or(eq(comments.status, 'todo'), eq(comments.status, 'doing')),
            isNull(comments.deletedAt),
          ),
        )
        .get()?.n ?? 0;
    return { items, hasMore: list.length > q.limit, openTasks };
  });

  r.authed('POST', '/api/comments/:entity/:entityId', async (ctx) => {
    const target = parseTarget(ctx.params.entity);
    if (!visible(ctx, target)) throw forbidden();
    const raw = Number(ctx.params.entityId);
    const entityId = target === 'general' ? 0 : paramId(ctx, 'entityId');
    if (target === 'general' && raw !== 0) throw notFound();
    const about = subject(ctx.db, target, entityId);
    const { body, kind } = await parseBody(ctx, commentInput);
    const id = ctx.db.transaction((tx) => {
      const row = tx
        .insert(comments)
        .values({
          entity: target,
          entityId,
          userId: ctx.user.id,
          kind,
          status: kind === 'task' ? 'todo' : null,
          body,
        })
        .returning({ id: comments.id })
        .get();
      logActivity(tx, ctx, {
        action: 'comment',
        // The log's subjects are records and people; a general note or a customer's is about the customer.
        entity: target === 'general' ? 'settings' : target,
        entityId: target === 'general' ? null : entityId,
        summary: `${COMMENT_KIND_LABELS[kind]} ${
          target === 'general' ? '(کلی)' : `روی ${about.label ?? COMMENT_TARGET_LABELS[target]}`
        }: «${excerpt(body)}»`,
      });
      return row.id;
    });
    return Response.json({ comment: rows(ctx.db, ctx, eq(comments.id, id))[0] }, { status: 201 });
  });

  /**
   * One change to a comment: a task's status or pinning (anyone who may see it), or its text (its author).
   */
  r.authed('PATCH', '/api/comments/:id', async (ctx) => {
    const c = liveComment(ctx, paramId(ctx));
    const patch = await parseBody(ctx, commentPatch);
    const subjectOf = {
      entity: c.entity === 'general' ? ('settings' as const) : c.entity,
      entityId: c.entity === 'general' ? null : c.entityId,
    };
    ctx.db.transaction((tx) => {
      if (patch.status !== undefined && patch.status !== c.status) {
        if (c.kind !== 'task') throw new ApiError(409, 'NOT_A_TASK', 'فقط «کار» وضعیت دارد.');
        tx.update(comments).set({ status: patch.status }).where(eq(comments.id, c.id)).run();
        logActivity(tx, ctx, {
          action: 'update',
          ...subjectOf,
          summary: `وضعیت کار «${excerpt(c.body)}» تغییر کرد.`,
          changes: [
            {
              label: 'وضعیت کار',
              from: c.status ? TASK_STATUS_LABELS[c.status] : '—',
              to: TASK_STATUS_LABELS[patch.status],
            },
          ],
        });
      }
      if (patch.body !== undefined && patch.body !== c.body) {
        if (c.userId !== ctx.user.id) {
          throw new ApiError(403, 'NOT_YOUR_COMMENT', 'فقط نویسندهٔ یادداشت می‌تواند آن را ویرایش کند.');
        }
        tx.update(comments).set({ body: patch.body, editedAt: nowIso() }).where(eq(comments.id, c.id)).run();
        logActivity(tx, ctx, {
          action: 'update',
          ...subjectOf,
          summary: `${COMMENT_KIND_LABELS[c.kind]} ویرایش شد.`,
          changes: [{ label: 'متن', from: excerpt(c.body), to: excerpt(patch.body) }],
        });
      }
      if (patch.pinned !== undefined && patch.pinned !== !!c.pinnedAt) {
        tx.update(comments)
          .set({ pinnedAt: patch.pinned ? nowIso() : null })
          .where(eq(comments.id, c.id))
          .run();
        logActivity(tx, ctx, {
          action: 'update',
          ...subjectOf,
          summary: `${COMMENT_KIND_LABELS[c.kind]} «${excerpt(c.body)}» ${patch.pinned ? 'سنجاق شد' : 'از سنجاق برداشته شد'}.`,
        });
      }
    });
    return { comment: rows(ctx.db, ctx, eq(comments.id, c.id))[0] };
  });

  r.authed('DELETE', '/api/comments/:id', (ctx) => {
    const c = liveComment(ctx, paramId(ctx));
    if (c.userId !== ctx.user.id) {
      throw new ApiError(403, 'NOT_YOUR_COMMENT', 'فقط نویسندهٔ یادداشت می‌تواند آن را حذف کند.');
    }
    ctx.db.transaction((tx) => {
      tx.update(comments).set({ deletedAt: new Date().toISOString() }).where(eq(comments.id, c.id)).run();
      logActivity(tx, ctx, {
        action: 'delete',
        entity: c.entity === 'general' ? 'settings' : c.entity,
        entityId: c.entity === 'general' ? null : c.entityId,
        summary: `${COMMENT_KIND_LABELS[c.kind]} «${excerpt(c.body)}» حذف شد.`,
      });
    });
  });
}
