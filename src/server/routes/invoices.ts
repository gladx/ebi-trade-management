import { and, count, desc, eq, gte, isNotNull, isNull, like, lte, or, sql } from 'drizzle-orm';

import type { Invoice, InvoiceOption, ListResponse, Payout } from '../../shared/api-types';
import { invoiceInput, listQuery, payoutInput } from '../../shared/schemas';
import { nextNumber, toLatinDigits } from '../../shared/text';
import { diffFields, logActivity, logDate, logMoney } from '../activity';
import type { Conn } from '../db';
import { customers, invoices, payouts, suppliers, users } from '../db/schema';
import {
  ApiError,
  invalid,
  notFound,
  paramId,
  parseBody,
  parseQuery,
  requireEditWindow,
  type Router,
} from '../http';
import { activeCustomer, activeSupplier, attachmentCount, commentCount, nowIso, recorderName } from '../repo';

/** A record stays with the customer it was recorded for (owner decision); to move it, delete and record again. */
const customerFixed = () =>
  new ApiError(
    409,
    'CUSTOMER_FIXED',
    'مشتری رکورد ثبت‌شده قابل تغییر نیست؛ آن را حذف و برای مشتری دیگر ثبت کنید.',
  );

const deletedFirst = () =>
  new ApiError(409, 'RECORD_DELETED', 'این رکورد حذف شده است؛ ابتدا آن را بازیابی کنید.');

/* ---------------------------------------------------------------- invoices */

/** What the live payouts recorded against an invoice add up to. */
const paidMinor = sql<number>`(select coalesce(sum(p.amount_minor), 0) from payouts p where p.invoice_id = ${invoices.id} and p.deleted_at is null)`;

const invoiceCols = {
  id: invoices.id,
  customerId: invoices.customerId,
  customerName: customers.name,
  customerCode: customers.code,
  supplierId: invoices.supplierId,
  supplierText: invoices.supplierText,
  supplierName: sql<string | null>`coalesce(${suppliers.name}, ${invoices.supplierText})`,
  number: invoices.number,
  issuedOn: invoices.issuedOn,
  currency: invoices.currency,
  amountMinor: invoices.amountMinor,
  paidMinor,
  note: invoices.note,
  createdByName: recorderName,
  createdAt: invoices.createdAt,
  updatedAt: invoices.updatedAt,
  deletedAt: invoices.deletedAt,
  attachmentCount: attachmentCount('invoice', invoices.id),
  commentCount: commentCount('invoice', invoices.id),
};

const invoiceRows = (db: Conn) =>
  db
    .select(invoiceCols)
    .from(invoices)
    .innerJoin(customers, eq(customers.id, invoices.customerId))
    .leftJoin(suppliers, eq(suppliers.id, invoices.supplierId))
    .leftJoin(users, eq(users.id, invoices.createdBy));

export function getInvoice(db: Conn, id: number): Invoice {
  const row = invoiceRows(db).where(eq(invoices.id, id)).get();
  if (!row) throw notFound();
  return row;
}

const invoiceTitle = (i: Invoice) =>
  `فاکتور ${i.number} ${i.supplierName ? `«${i.supplierName}» ` : ''}برای «${i.customerName}» (${logMoney(i.amountMinor, i.currency)})`;

const invoiceChanges = (before: Invoice, after: Invoice) =>
  diffFields(before, after, {
    customerName: ['مشتری'],
    supplierName: ['فروشنده', (v) => v ?? '—'],
    number: ['شماره'],
    issuedOn: ['تاریخ', logDate],
    amountMinor: ['مبلغ', (v, row) => logMoney(v, row.currency)],
    note: ['یادداشت'],
  });

/* ---------------------------------------------------------------- payouts */

const payoutCols = {
  id: payouts.id,
  customerId: payouts.customerId,
  customerName: customers.name,
  customerCode: customers.code,
  supplierId: payouts.supplierId,
  supplierText: payouts.supplierText,
  supplierName: sql<string | null>`coalesce(${suppliers.name}, ${payouts.supplierText})`,
  invoiceId: payouts.invoiceId,
  invoiceNumber: invoices.number,
  occurredOn: payouts.occurredOn,
  currency: payouts.currency,
  amountMinor: payouts.amountMinor,
  reference: payouts.reference,
  note: payouts.note,
  createdByName: recorderName,
  createdAt: payouts.createdAt,
  updatedAt: payouts.updatedAt,
  deletedAt: payouts.deletedAt,
  attachmentCount: attachmentCount('payout', payouts.id),
  commentCount: commentCount('payout', payouts.id),
};

const payoutRows = (db: Conn) =>
  db
    .select(payoutCols)
    .from(payouts)
    .innerJoin(customers, eq(customers.id, payouts.customerId))
    .leftJoin(suppliers, eq(suppliers.id, payouts.supplierId))
    .leftJoin(invoices, eq(invoices.id, payouts.invoiceId))
    .leftJoin(users, eq(users.id, payouts.createdBy));

export function getPayout(db: Conn, id: number): Payout {
  const row = payoutRows(db).where(eq(payouts.id, id)).get();
  if (!row) throw notFound();
  return row;
}

const payoutTitle = (p: Payout) =>
  `پرداخت ${logMoney(p.amountMinor, p.currency)}${p.supplierName ? ` به «${p.supplierName}»` : ''} برای «${p.customerName}»`;

const payoutChanges = (before: Payout, after: Payout) =>
  diffFields(before, after, {
    customerName: ['مشتری'],
    supplierName: ['دریافت‌کننده', (v) => v ?? '—'],
    invoiceNumber: ['فاکتور'],
    occurredOn: ['تاریخ', logDate],
    amountMinor: ['مبلغ', (v, row) => logMoney(v, row.currency)],
    reference: ['شمارهٔ پیگیری'],
    note: ['یادداشت'],
  });

/** A payout's invoice must be live and of the same customer, supplier and currency. */
function checkInvoice(
  db: Conn,
  input: { invoiceId: number | null; customerId: number; supplierId: number | null; currency: string },
) {
  if (input.invoiceId === null) return;
  const inv = db.select().from(invoices).where(eq(invoices.id, input.invoiceId)).get();
  if (!inv || inv.deletedAt) throw invalid('invoiceId', 'فاکتور پیدا نشد.');
  if (inv.customerId !== input.customerId) throw invalid('invoiceId', 'این فاکتور برای مشتری دیگری است.');
  // Only two sellers picked from the list can disagree; a typed or empty one is not compared.
  if (inv.supplierId !== null && input.supplierId !== null && inv.supplierId !== input.supplierId) {
    throw invalid('invoiceId', 'این فاکتور از فروشندهٔ دیگری است.');
  }
  if (inv.currency !== input.currency) throw invalid('currency', 'ارز پرداخت با ارز فاکتور یکی نیست.');
}

export function registerInvoiceRoutes(r: Router) {
  /* ------------------------------------------------------------ invoices */

  r.guarded('GET', '/api/invoices', 'invoices', 'view', (ctx) => {
    const q = parseQuery(ctx, listQuery);
    const term = q.q ? `%${toLatinDigits(q.q)}%` : null;
    const where = and(
      q.deleted ? isNotNull(invoices.deletedAt) : isNull(invoices.deletedAt),
      q.customerId ? eq(invoices.customerId, q.customerId) : undefined,
      q.supplierId ? eq(invoices.supplierId, q.supplierId) : undefined,
      q.currency ? eq(invoices.currency, q.currency) : undefined,
      q.from ? gte(invoices.issuedOn, q.from) : undefined,
      q.to ? lte(invoices.issuedOn, q.to) : undefined,
      q.status === 'unpaid' ? sql`${paidMinor} <= 0` : undefined,
      q.status === 'partial' ? sql`${paidMinor} > 0 and ${paidMinor} < ${invoices.amountMinor}` : undefined,
      q.status === 'paid' ? sql`${paidMinor} >= ${invoices.amountMinor}` : undefined,
      q.status === 'due' ? sql`${paidMinor} < ${invoices.amountMinor}` : undefined,
      term
        ? or(
            like(invoices.number, term),
            like(invoices.note, term),
            like(customers.name, term),
            like(suppliers.name, term),
            like(invoices.supplierText, term),
          )
        : undefined,
    );
    const items = invoiceRows(ctx.db)
      .where(where)
      .orderBy(desc(invoices.issuedOn), desc(invoices.id))
      .limit(q.limit)
      .offset(q.offset)
      .all();
    const sums = ctx.db
      .select({
        currency: invoices.currency,
        minor: sql<number>`coalesce(sum(${invoices.amountMinor}), 0)`,
        n: count(),
      })
      .from(invoices)
      .innerJoin(customers, eq(customers.id, invoices.customerId))
      .leftJoin(suppliers, eq(suppliers.id, invoices.supplierId))
      .where(where)
      .groupBy(invoices.currency)
      .all();
    return {
      items,
      total: sums.reduce((n, s) => n + s.n, 0),
      sums: Object.fromEntries(sums.map((s) => [s.currency, s.minor])),
    } satisfies ListResponse<Invoice>;
  });

  /** A customer's live invoices for the payout form, whatever the user's role in «فاکتورها». */
  r.authed('GET', '/api/lookup/invoices', (ctx) => {
    const customerId = Number(ctx.url.searchParams.get('customerId'));
    if (!Number.isSafeInteger(customerId) || customerId <= 0) return { invoices: [] };
    const rows = invoiceRows(ctx.db)
      .where(and(eq(invoices.customerId, customerId), isNull(invoices.deletedAt)))
      .orderBy(desc(invoices.issuedOn), desc(invoices.id))
      .all();
    return {
      invoices: rows.map((i): InvoiceOption => ({
        id: i.id,
        number: i.number,
        supplierId: i.supplierId,
        supplierText: i.supplierText,
        supplierName: i.supplierName,
        currency: i.currency,
        amountMinor: i.amountMinor,
        paidMinor: i.paidMinor,
      })),
    };
  });

  /** The number a new invoice is offered: the last one recorded, counted up by one («123» → «124»). */
  r.guarded('GET', '/api/invoices/next-number', 'invoices', 'edit', (ctx) => {
    const last = ctx.db
      .select({ number: invoices.number })
      .from(invoices)
      .orderBy(desc(invoices.id))
      .limit(1)
      .get();
    return { number: last ? nextNumber(last.number) : null };
  });

  r.guarded('GET', '/api/invoices/:id', 'invoices', 'view', (ctx) => ({
    invoice: getInvoice(ctx.db, paramId(ctx)),
  }));

  r.guarded('POST', '/api/invoices', 'invoices', 'edit', async (ctx) => {
    const input = await parseBody(ctx, invoiceInput);
    activeCustomer(ctx.db, input.customerId);
    if (input.supplierId !== null) activeSupplier(ctx.db, input.supplierId);
    const invoice = ctx.db.transaction((tx) => {
      const row = tx
        .insert(invoices)
        .values({ ...input, createdBy: ctx.user.id })
        .returning({ id: invoices.id })
        .get();
      const created = getInvoice(tx, row.id);
      logActivity(tx, ctx, {
        action: 'create',
        entity: 'invoice',
        entityId: row.id,
        summary: `${invoiceTitle(created)} ثبت شد.`,
      });
      return created;
    });
    return Response.json({ invoice }, { status: 201 });
  });

  r.guarded('PATCH', '/api/invoices/:id', 'invoices', 'edit', async (ctx) => {
    const id = paramId(ctx);
    const input = await parseBody(ctx, invoiceInput);
    const before = getInvoice(ctx.db, id);
    requireEditWindow(ctx, before.createdAt);
    if (before.deletedAt) throw deletedFirst();
    if (input.customerId !== before.customerId) throw customerFixed();
    if (input.supplierId !== null && input.supplierId !== before.supplierId) {
      activeSupplier(ctx.db, input.supplierId);
    }
    const rebinds =
      input.customerId !== before.customerId ||
      input.supplierId !== before.supplierId ||
      input.supplierText !== before.supplierText ||
      input.currency !== before.currency;
    if (rebinds && before.paidMinor > 0) {
      throw new ApiError(
        409,
        'INVOICE_HAS_PAYOUTS',
        'برای این فاکتور پرداخت ثبت شده است؛ مشتری، فروشنده و ارز آن قابل تغییر نیست.',
      );
    }
    const invoice = ctx.db.transaction((tx) => {
      tx.update(invoices)
        .set({ ...input, updatedAt: nowIso() })
        .where(eq(invoices.id, id))
        .run();
      const after = getInvoice(tx, id);
      const changes = invoiceChanges(before, after);
      if (changes.length) {
        logActivity(tx, ctx, {
          action: 'update',
          entity: 'invoice',
          entityId: id,
          summary: `${invoiceTitle(after)} ویرایش شد.`,
          changes,
        });
      }
      return after;
    });
    return { invoice };
  });

  r.guarded('DELETE', '/api/invoices/:id', 'invoices', 'delete', (ctx) => {
    const id = paramId(ctx);
    const before = getInvoice(ctx.db, id);
    requireEditWindow(ctx, before.createdAt);
    if (before.deletedAt) return;
    if (before.paidMinor > 0) {
      throw new ApiError(
        409,
        'INVOICE_HAS_PAYOUTS',
        'برای این فاکتور پرداخت ثبت شده است؛ ابتدا پرداخت‌ها را حذف یا از فاکتور جدا کنید.',
      );
    }
    ctx.db.transaction((tx) => {
      tx.update(invoices).set({ deletedAt: nowIso() }).where(eq(invoices.id, id)).run();
      logActivity(tx, ctx, {
        action: 'delete',
        entity: 'invoice',
        entityId: id,
        summary: `${invoiceTitle(before)} حذف شد.`,
      });
    });
  });

  r.guarded('POST', '/api/invoices/:id/restore', 'invoices', 'delete', (ctx) => {
    const id = paramId(ctx);
    const before = getInvoice(ctx.db, id);
    requireEditWindow(ctx, before.createdAt);
    if (before.deletedAt) {
      ctx.db.transaction((tx) => {
        tx.update(invoices).set({ deletedAt: null }).where(eq(invoices.id, id)).run();
        logActivity(tx, ctx, {
          action: 'restore',
          entity: 'invoice',
          entityId: id,
          summary: `${invoiceTitle(before)} بازیابی شد.`,
        });
      });
    }
    return { invoice: getInvoice(ctx.db, id) };
  });

  /* ------------------------------------------------------------ payouts */

  r.guarded('GET', '/api/payouts', 'payouts', 'view', (ctx) => {
    const q = parseQuery(ctx, listQuery);
    const term = q.q ? `%${toLatinDigits(q.q)}%` : null;
    const where = and(
      q.deleted ? isNotNull(payouts.deletedAt) : isNull(payouts.deletedAt),
      q.customerId ? eq(payouts.customerId, q.customerId) : undefined,
      q.supplierId ? eq(payouts.supplierId, q.supplierId) : undefined,
      q.invoiceId ? eq(payouts.invoiceId, q.invoiceId) : undefined,
      q.currency ? eq(payouts.currency, q.currency) : undefined,
      q.from ? gte(payouts.occurredOn, q.from) : undefined,
      q.to ? lte(payouts.occurredOn, q.to) : undefined,
      term
        ? or(
            like(payouts.reference, term),
            like(payouts.note, term),
            like(customers.name, term),
            like(suppliers.name, term),
            like(payouts.supplierText, term),
          )
        : undefined,
    );
    const items = payoutRows(ctx.db)
      .where(where)
      .orderBy(desc(payouts.occurredOn), desc(payouts.id))
      .limit(q.limit)
      .offset(q.offset)
      .all();
    const sums = ctx.db
      .select({
        currency: payouts.currency,
        minor: sql<number>`coalesce(sum(${payouts.amountMinor}), 0)`,
        n: count(),
      })
      .from(payouts)
      .innerJoin(customers, eq(customers.id, payouts.customerId))
      .leftJoin(suppliers, eq(suppliers.id, payouts.supplierId))
      .where(where)
      .groupBy(payouts.currency)
      .all();
    return {
      items,
      total: sums.reduce((n, s) => n + s.n, 0),
      sums: Object.fromEntries(sums.map((s) => [s.currency, s.minor])),
    } satisfies ListResponse<Payout>;
  });

  r.guarded('GET', '/api/payouts/:id', 'payouts', 'view', (ctx) => ({
    payout: getPayout(ctx.db, paramId(ctx)),
  }));

  r.guarded('POST', '/api/payouts', 'payouts', 'edit', async (ctx) => {
    const input = await parseBody(ctx, payoutInput);
    activeCustomer(ctx.db, input.customerId);
    if (input.supplierId !== null) activeSupplier(ctx.db, input.supplierId);
    checkInvoice(ctx.db, input);
    const payout = ctx.db.transaction((tx) => {
      const row = tx
        .insert(payouts)
        .values({ ...input, createdBy: ctx.user.id })
        .returning({ id: payouts.id })
        .get();
      const created = getPayout(tx, row.id);
      logActivity(tx, ctx, {
        action: 'create',
        entity: 'payout',
        entityId: row.id,
        summary: `${payoutTitle(created)} ثبت شد.`,
      });
      return created;
    });
    return Response.json({ payout }, { status: 201 });
  });

  r.guarded('PATCH', '/api/payouts/:id', 'payouts', 'edit', async (ctx) => {
    const id = paramId(ctx);
    const input = await parseBody(ctx, payoutInput);
    const before = getPayout(ctx.db, id);
    requireEditWindow(ctx, before.createdAt);
    if (before.deletedAt) throw deletedFirst();
    if (input.customerId !== before.customerId) throw customerFixed();
    if (input.supplierId !== null && input.supplierId !== before.supplierId) {
      activeSupplier(ctx.db, input.supplierId);
    }
    checkInvoice(ctx.db, input);
    const payout = ctx.db.transaction((tx) => {
      tx.update(payouts)
        .set({ ...input, updatedAt: nowIso() })
        .where(eq(payouts.id, id))
        .run();
      const after = getPayout(tx, id);
      const changes = payoutChanges(before, after);
      if (changes.length) {
        logActivity(tx, ctx, {
          action: 'update',
          entity: 'payout',
          entityId: id,
          summary: `${payoutTitle(after)} ویرایش شد.`,
          changes,
        });
      }
      return after;
    });
    return { payout };
  });

  r.guarded('DELETE', '/api/payouts/:id', 'payouts', 'delete', (ctx) => {
    const id = paramId(ctx);
    const before = getPayout(ctx.db, id);
    requireEditWindow(ctx, before.createdAt);
    if (before.deletedAt) return;
    ctx.db.transaction((tx) => {
      tx.update(payouts).set({ deletedAt: nowIso() }).where(eq(payouts.id, id)).run();
      logActivity(tx, ctx, {
        action: 'delete',
        entity: 'payout',
        entityId: id,
        summary: `${payoutTitle(before)} حذف شد.`,
      });
    });
  });

  r.guarded('POST', '/api/payouts/:id/restore', 'payouts', 'delete', (ctx) => {
    const id = paramId(ctx);
    const before = getPayout(ctx.db, id);
    requireEditWindow(ctx, before.createdAt);
    if (before.deletedAt) {
      // Its invoice may have gone or changed while it was deleted.
      checkInvoice(ctx.db, before);
      ctx.db.transaction((tx) => {
        tx.update(payouts).set({ deletedAt: null }).where(eq(payouts.id, id)).run();
        logActivity(tx, ctx, {
          action: 'restore',
          entity: 'payout',
          entityId: id,
          summary: `${payoutTitle(before)} بازیابی شد.`,
        });
      });
    }
    return { payout: getPayout(ctx.db, id) };
  });
}
