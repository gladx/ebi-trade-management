import { and, count, desc, eq, gte, isNotNull, isNull, like, lte, max, or, sql } from 'drizzle-orm';

import type { Deposit, Havaleh, ListResponse } from '../../shared/api-types';
import { HAVALEH_STATUS_LABELS, type HavalehStatus } from '../../shared/balance';
import { BASE_CURRENCY } from '../../shared/currencies';
import { depositInput, havalehInput, listQuery } from '../../shared/schemas';
import { toLatinDigits } from '../../shared/text';
import { diffFields, logActivity, logDate, logMoney } from '../activity';
import type { Conn } from '../db';
import { customers, deposits, exchangers, havalehs, users } from '../db/schema';
import { ApiError, notFound, paramId, parseBody, parseQuery, requireEditWindow, type Router } from '../http';
import {
  activeCustomer,
  activeExchanger,
  attachmentCount,
  commentCount,
  nowIso,
  recorderName,
} from '../repo';

/** A record stays with the customer it was recorded for (owner decision); to move it, delete and record again. */
const customerFixed = () =>
  new ApiError(
    409,
    'CUSTOMER_FIXED',
    'مشتری رکورد ثبت‌شده قابل تغییر نیست؛ آن را حذف و برای مشتری دیگر ثبت کنید.',
  );

const deletedFirst = () =>
  new ApiError(409, 'RECORD_DELETED', 'این رکورد حذف شده است؛ ابتدا آن را بازیابی کنید.');

/* ---------------------------------------------------------------- deposits */

const depositCols = {
  id: deposits.id,
  customerId: deposits.customerId,
  customerName: customers.name,
  customerCode: customers.code,
  occurredOn: deposits.occurredOn,
  currency: deposits.currency,
  amountMinor: deposits.amountMinor,
  trackingCode: deposits.trackingCode,
  exchangerId: deposits.exchangerId,
  exchangerName: exchangers.name,
  note: deposits.note,
  createdByName: recorderName,
  createdAt: deposits.createdAt,
  updatedAt: deposits.updatedAt,
  deletedAt: deposits.deletedAt,
  attachmentCount: attachmentCount('deposit', deposits.id),
  commentCount: commentCount('deposit', deposits.id),
};

const depositRows = (db: Conn) =>
  db
    .select(depositCols)
    .from(deposits)
    .innerJoin(customers, eq(customers.id, deposits.customerId))
    .leftJoin(exchangers, eq(exchangers.id, deposits.exchangerId))
    .leftJoin(users, eq(users.id, deposits.createdBy));

export function getDeposit(db: Conn, id: number): Deposit {
  const row = depositRows(db).where(eq(deposits.id, id)).get();
  if (!row) throw notFound();
  return row;
}

const depositTitle = (d: Deposit) => `واریزی ${logMoney(d.amountMinor, d.currency)} «${d.customerName}»`;

const depositChanges = (before: Deposit, after: Deposit) =>
  diffFields(before, after, {
    customerName: ['مشتری'],
    occurredOn: ['تاریخ', logDate],
    amountMinor: ['مبلغ', (v, row) => logMoney(v, row.currency)],
    trackingCode: ['کد پیگیری'],
    exchangerName: ['صراف'],
    note: ['یادداشت'],
  });

/* ---------------------------------------------------------------- havalehs */

const havalehCols = {
  id: havalehs.id,
  customerId: havalehs.customerId,
  customerName: customers.name,
  customerCode: customers.code,
  seq: havalehs.seq,
  occurredOn: havalehs.occurredOn,
  currency: havalehs.currency,
  status: havalehs.status,
  fixedSide: havalehs.fixedSide,
  amountMinor: havalehs.amountMinor,
  rateRials: havalehs.rateRials,
  baseAmountMinor: havalehs.baseAmountMinor,
  exchangerId: havalehs.exchangerId,
  exchangerName: exchangers.name,
  note: havalehs.note,
  createdByName: recorderName,
  createdAt: havalehs.createdAt,
  updatedAt: havalehs.updatedAt,
  deletedAt: havalehs.deletedAt,
  attachmentCount: attachmentCount('havaleh', havalehs.id),
  commentCount: commentCount('havaleh', havalehs.id),
};

const havalehRows = (db: Conn) =>
  db
    .select(havalehCols)
    .from(havalehs)
    .innerJoin(customers, eq(customers.id, havalehs.customerId))
    .leftJoin(exchangers, eq(exchangers.id, havalehs.exchangerId))
    .leftJoin(users, eq(users.id, havalehs.createdBy));

export function getHavaleh(db: Conn, id: number): Havaleh {
  const row = havalehRows(db).where(eq(havalehs.id, id)).get();
  if (!row) throw notFound();
  return row;
}

/** «حوالهٔ ۳ «استار» (۱۰۰٬۰۰۰ CNY)»: the foreign amount, or the tomans while it is still unknown. */
const havalehTitle = (h: Havaleh) =>
  `حوالهٔ ${h.seq} «${h.customerName}» (${
    h.amountMinor > 0 ? logMoney(h.amountMinor, h.currency) : logMoney(h.baseAmountMinor, BASE_CURRENCY)
  })`;

const havalehChanges = (before: Havaleh, after: Havaleh) =>
  diffFields(before, after, {
    customerName: ['مشتری'],
    occurredOn: ['تاریخ', logDate],
    status: ['وضعیت', (v) => HAVALEH_STATUS_LABELS[v]],
    amountMinor: ['مبلغ ارزی', (v, row) => logMoney(v, row.currency)],
    rateRials: ['نرخ', (v) => (v ? logMoney(v, BASE_CURRENCY) : '—')],
    baseAmountMinor: ['معادل تومان', (v) => logMoney(v, BASE_CURRENCY)],
    exchangerName: ['صراف'],
    note: ['یادداشت'],
  });

const nextSeq = (db: Conn, customerId: number) =>
  (db
    .select({ n: max(havalehs.seq) })
    .from(havalehs)
    .where(eq(havalehs.customerId, customerId))
    .get()?.n ?? 0) + 1;

export function registerRecordRoutes(r: Router) {
  /* ------------------------------------------------------------ deposits */

  r.guarded('GET', '/api/deposits', 'deposits', 'view', (ctx) => {
    const q = parseQuery(ctx, listQuery);
    const term = q.q ? `%${toLatinDigits(q.q)}%` : null;
    const where = and(
      q.deleted ? isNotNull(deposits.deletedAt) : isNull(deposits.deletedAt),
      q.customerId ? eq(deposits.customerId, q.customerId) : undefined,
      q.exchangerId ? eq(deposits.exchangerId, q.exchangerId) : undefined,
      q.currency ? eq(deposits.currency, q.currency) : undefined,
      q.from ? gte(deposits.occurredOn, q.from) : undefined,
      q.to ? lte(deposits.occurredOn, q.to) : undefined,
      term
        ? or(
            like(deposits.trackingCode, term),
            like(deposits.note, term),
            like(exchangers.name, term),
            like(customers.name, term),
            like(customers.code, term),
          )
        : undefined,
    );
    const items = depositRows(ctx.db)
      .where(where)
      .orderBy(desc(deposits.occurredOn), desc(deposits.id))
      .limit(q.limit)
      .offset(q.offset)
      .all();
    const sums = ctx.db
      .select({
        currency: deposits.currency,
        minor: sql<number>`coalesce(sum(${deposits.amountMinor}), 0)`,
        n: count(),
      })
      .from(deposits)
      .innerJoin(customers, eq(customers.id, deposits.customerId))
      .leftJoin(exchangers, eq(exchangers.id, deposits.exchangerId))
      .where(where)
      .groupBy(deposits.currency)
      .all();
    return {
      items,
      total: sums.reduce((n, s) => n + s.n, 0),
      sums: Object.fromEntries(sums.map((s) => [s.currency, s.minor])),
    } satisfies ListResponse<Deposit>;
  });

  r.guarded('GET', '/api/deposits/:id', 'deposits', 'view', (ctx) => ({
    deposit: getDeposit(ctx.db, paramId(ctx)),
  }));

  r.guarded('POST', '/api/deposits', 'deposits', 'edit', async (ctx) => {
    const input = await parseBody(ctx, depositInput);
    activeCustomer(ctx.db, input.customerId);
    activeExchanger(ctx.db, input.exchangerId);
    const deposit = ctx.db.transaction((tx) => {
      const row = tx
        .insert(deposits)
        .values({ ...input, createdBy: ctx.user.id })
        .returning({ id: deposits.id })
        .get();
      const created = getDeposit(tx, row.id);
      logActivity(tx, ctx, {
        action: 'create',
        entity: 'deposit',
        entityId: row.id,
        summary: `${depositTitle(created)} ثبت شد.`,
      });
      return created;
    });
    return Response.json({ deposit }, { status: 201 });
  });

  r.guarded('PATCH', '/api/deposits/:id', 'deposits', 'edit', async (ctx) => {
    const id = paramId(ctx);
    const input = await parseBody(ctx, depositInput);
    const before = getDeposit(ctx.db, id);
    requireEditWindow(ctx, before.createdAt);
    if (before.deletedAt) throw deletedFirst();
    if (input.customerId !== before.customerId) throw customerFixed();
    if (input.exchangerId !== before.exchangerId) activeExchanger(ctx.db, input.exchangerId);
    const deposit = ctx.db.transaction((tx) => {
      tx.update(deposits)
        .set({ ...input, updatedAt: nowIso() })
        .where(eq(deposits.id, id))
        .run();
      const after = getDeposit(tx, id);
      const changes = depositChanges(before, after);
      if (changes.length) {
        logActivity(tx, ctx, {
          action: 'update',
          entity: 'deposit',
          entityId: id,
          summary: `${depositTitle(after)} ویرایش شد.`,
          changes,
        });
      }
      return after;
    });
    return { deposit };
  });

  r.guarded('DELETE', '/api/deposits/:id', 'deposits', 'delete', (ctx) => {
    const id = paramId(ctx);
    const before = getDeposit(ctx.db, id);
    requireEditWindow(ctx, before.createdAt);
    if (before.deletedAt) return;
    ctx.db.transaction((tx) => {
      tx.update(deposits).set({ deletedAt: nowIso() }).where(eq(deposits.id, id)).run();
      logActivity(tx, ctx, {
        action: 'delete',
        entity: 'deposit',
        entityId: id,
        summary: `${depositTitle(before)} حذف شد.`,
      });
    });
  });

  r.guarded('POST', '/api/deposits/:id/restore', 'deposits', 'delete', (ctx) => {
    const id = paramId(ctx);
    const before = getDeposit(ctx.db, id);
    requireEditWindow(ctx, before.createdAt);
    if (before.deletedAt) {
      ctx.db.transaction((tx) => {
        tx.update(deposits).set({ deletedAt: null }).where(eq(deposits.id, id)).run();
        logActivity(tx, ctx, {
          action: 'restore',
          entity: 'deposit',
          entityId: id,
          summary: `${depositTitle(before)} بازیابی شد.`,
        });
      });
    }
    return { deposit: getDeposit(ctx.db, id) };
  });

  /* ------------------------------------------------------------ havalehs */

  r.guarded('GET', '/api/havalehs', 'havalehs', 'view', (ctx) => {
    const q = parseQuery(ctx, listQuery);
    const term = q.q ? `%${toLatinDigits(q.q)}%` : null;
    const where = and(
      q.deleted ? isNotNull(havalehs.deletedAt) : isNull(havalehs.deletedAt),
      q.customerId ? eq(havalehs.customerId, q.customerId) : undefined,
      q.exchangerId ? eq(havalehs.exchangerId, q.exchangerId) : undefined,
      q.currency ? eq(havalehs.currency, q.currency) : undefined,
      q.status === 'open' || q.status === 'closed'
        ? eq(havalehs.status, q.status as HavalehStatus)
        : undefined,
      q.from ? gte(havalehs.occurredOn, q.from) : undefined,
      q.to ? lte(havalehs.occurredOn, q.to) : undefined,
      term
        ? or(
            like(havalehs.note, term),
            like(exchangers.name, term),
            like(customers.name, term),
            like(customers.code, term),
          )
        : undefined,
    );
    const items = havalehRows(ctx.db)
      .where(where)
      .orderBy(desc(havalehs.occurredOn), desc(havalehs.id))
      .limit(q.limit)
      .offset(q.offset)
      .all();
    const sums = ctx.db
      .select({
        currency: havalehs.currency,
        minor: sql<number>`coalesce(sum(${havalehs.amountMinor}), 0)`,
        base: sql<number>`coalesce(sum(${havalehs.baseAmountMinor}), 0)`,
        n: count(),
      })
      .from(havalehs)
      .innerJoin(customers, eq(customers.id, havalehs.customerId))
      .leftJoin(exchangers, eq(exchangers.id, havalehs.exchangerId))
      .where(where)
      .groupBy(havalehs.currency)
      .all();
    return {
      items,
      total: sums.reduce((n, s) => n + s.n, 0),
      // Each currency bought, and under the toman's code what they cost together.
      sums: {
        ...Object.fromEntries(sums.map((s) => [s.currency, s.minor])),
        [BASE_CURRENCY]: sums.reduce((n, s) => n + s.base, 0),
      },
    } satisfies ListResponse<Havaleh>;
  });

  r.guarded('GET', '/api/havalehs/:id', 'havalehs', 'view', (ctx) => ({
    havaleh: getHavaleh(ctx.db, paramId(ctx)),
  }));

  r.guarded('POST', '/api/havalehs', 'havalehs', 'edit', async (ctx) => {
    const input = await parseBody(ctx, havalehInput);
    activeCustomer(ctx.db, input.customerId);
    activeExchanger(ctx.db, input.exchangerId);
    const havaleh = ctx.db.transaction((tx) => {
      const row = tx
        .insert(havalehs)
        .values({ ...input, seq: nextSeq(tx, input.customerId), createdBy: ctx.user.id })
        .returning({ id: havalehs.id })
        .get();
      const created = getHavaleh(tx, row.id);
      logActivity(tx, ctx, {
        action: 'create',
        entity: 'havaleh',
        entityId: row.id,
        summary: `${havalehTitle(created)} ثبت شد${created.status === 'closed' ? ' و بسته شد' : ''}.`,
      });
      return created;
    });
    return Response.json({ havaleh }, { status: 201 });
  });

  r.guarded('PATCH', '/api/havalehs/:id', 'havalehs', 'edit', async (ctx) => {
    const id = paramId(ctx);
    const input = await parseBody(ctx, havalehInput);
    const before = getHavaleh(ctx.db, id);
    requireEditWindow(ctx, before.createdAt);
    if (before.deletedAt) throw deletedFirst();
    if (input.customerId !== before.customerId) throw customerFixed();
    if (input.exchangerId !== before.exchangerId) activeExchanger(ctx.db, input.exchangerId);
    const havaleh = ctx.db.transaction((tx) => {
      tx.update(havalehs)
        .set({
          ...input,
          updatedAt: nowIso(),
        })
        .where(eq(havalehs.id, id))
        .run();
      const after = getHavaleh(tx, id);
      const changes = havalehChanges(before, after);
      if (changes.length) {
        logActivity(tx, ctx, {
          action: 'update',
          entity: 'havaleh',
          entityId: id,
          summary:
            before.status === 'open' && after.status === 'closed'
              ? `${havalehTitle(after)} بسته شد.`
              : `${havalehTitle(after)} ویرایش شد.`,
          changes,
        });
      }
      return after;
    });
    return { havaleh };
  });

  r.guarded('DELETE', '/api/havalehs/:id', 'havalehs', 'delete', (ctx) => {
    const id = paramId(ctx);
    const before = getHavaleh(ctx.db, id);
    requireEditWindow(ctx, before.createdAt);
    if (before.deletedAt) return;
    ctx.db.transaction((tx) => {
      tx.update(havalehs).set({ deletedAt: nowIso() }).where(eq(havalehs.id, id)).run();
      logActivity(tx, ctx, {
        action: 'delete',
        entity: 'havaleh',
        entityId: id,
        summary: `${havalehTitle(before)} حذف شد.`,
      });
    });
  });

  r.guarded('POST', '/api/havalehs/:id/restore', 'havalehs', 'delete', (ctx) => {
    const id = paramId(ctx);
    const before = getHavaleh(ctx.db, id);
    requireEditWindow(ctx, before.createdAt);
    if (before.deletedAt) {
      ctx.db.transaction((tx) => {
        tx.update(havalehs).set({ deletedAt: null }).where(eq(havalehs.id, id)).run();
        logActivity(tx, ctx, {
          action: 'restore',
          entity: 'havaleh',
          entityId: id,
          summary: `${havalehTitle(before)} بازیابی شد.`,
        });
      });
    }
    return { havaleh: getHavaleh(ctx.db, id) };
  });
}
