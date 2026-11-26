import { and, asc, desc, eq, gte, isNull, lte, sql } from 'drizzle-orm';

import type {
  BalanceReport,
  ExchangerStatementData,
  IssuedStatement,
  StatementData,
} from '../../shared/api-types';
import { mergeBalances } from '../../shared/balance';
import { isValidISODate, todayISO } from '../../shared/format';
import { statementInput, statementQuery } from '../../shared/schemas';
import { buildStatement } from '../../shared/statement';
import { logActivity, logDate } from '../activity';
import type { Conn } from '../db';
import { customers, deposits, havalehs, invoices, payouts, statements, suppliers, users } from '../db/schema';
import { exchangerStatementPdf, statementPdf } from '../documents';
import { notFound, paramId, parseBody, parseQuery, type Router } from '../http';
import { customerBalances, getCustomer, getExchanger, orgSettings, recorderName } from '../repo';

type Period = {
  from: string | null;
  to: string;
  declaredTotalMinor: number | null;
  note: string | null;
  dailySummary: boolean;
};

/** A customer's statement for a period, from their live records. */
export function loadStatement(db: Conn, customerId: number, period: Period, issuedOn: string): StatementData {
  const org = orgSettings(db);
  const customer = getCustomer(db, customerId);
  const result = buildStatement({
    from: period.from,
    to: period.to,
    declaredTotalMinor: period.declaredTotalMinor,
    deposits: db
      .select({
        id: deposits.id,
        occurredOn: deposits.occurredOn,
        currency: deposits.currency,
        amountMinor: deposits.amountMinor,
        trackingCode: deposits.trackingCode,
      })
      .from(deposits)
      .where(and(eq(deposits.customerId, customerId), isNull(deposits.deletedAt)))
      .all(),
    havalehs: db
      .select({
        id: havalehs.id,
        occurredOn: havalehs.occurredOn,
        currency: havalehs.currency,
        status: havalehs.status,
        amountMinor: havalehs.amountMinor,
        rateRials: havalehs.rateRials,
        baseAmountMinor: havalehs.baseAmountMinor,
      })
      .from(havalehs)
      .where(and(eq(havalehs.customerId, customerId), isNull(havalehs.deletedAt)))
      .all(),
    payouts: db
      .select({
        id: payouts.id,
        occurredOn: payouts.occurredOn,
        currency: payouts.currency,
        amountMinor: payouts.amountMinor,
        supplierName: sql<string>`coalesce(${suppliers.name}, ${payouts.supplierText}, '—')`,
        invoiceNumber: invoices.number,
      })
      .from(payouts)
      .leftJoin(suppliers, eq(suppliers.id, payouts.supplierId))
      .leftJoin(invoices, eq(invoices.id, payouts.invoiceId))
      .where(and(eq(payouts.customerId, customerId), isNull(payouts.deletedAt)))
      .all(),
  });
  return {
    ...result,
    orgName: org.orgName,
    statementSettings: org.statement,
    dailySummary: period.dailySummary,
    customer: { id: customer.id, code: customer.code, name: customer.name },
    issuedOn,
    note: period.note,
  };
}

/** An exchanger's live deposits and havalehs in a period, with who they were for. */
export function loadExchangerStatement(
  db: Conn,
  exchangerId: number,
  period: { from: string | null; to: string },
  issuedOn: string,
): ExchangerStatementData {
  const org = orgSettings(db);
  const exchanger = getExchanger(db, exchangerId);
  const depositRows = db
    .select({
      id: deposits.id,
      occurredOn: deposits.occurredOn,
      customerName: customers.name,
      customerCode: customers.code,
      currency: deposits.currency,
      amountMinor: deposits.amountMinor,
      trackingCode: deposits.trackingCode,
    })
    .from(deposits)
    .innerJoin(customers, eq(customers.id, deposits.customerId))
    .where(
      and(
        eq(deposits.exchangerId, exchangerId),
        isNull(deposits.deletedAt),
        period.from ? gte(deposits.occurredOn, period.from) : undefined,
        lte(deposits.occurredOn, period.to),
      ),
    )
    .orderBy(asc(deposits.occurredOn), asc(deposits.id))
    .all();
  const havalehRows = db
    .select({
      id: havalehs.id,
      occurredOn: havalehs.occurredOn,
      customerName: customers.name,
      customerCode: customers.code,
      seq: havalehs.seq,
      currency: havalehs.currency,
      status: havalehs.status,
      amountMinor: havalehs.amountMinor,
      rateRials: havalehs.rateRials,
      baseAmountMinor: havalehs.baseAmountMinor,
    })
    .from(havalehs)
    .innerJoin(customers, eq(customers.id, havalehs.customerId))
    .where(
      and(
        eq(havalehs.exchangerId, exchangerId),
        isNull(havalehs.deletedAt),
        period.from ? gte(havalehs.occurredOn, period.from) : undefined,
        lte(havalehs.occurredOn, period.to),
      ),
    )
    .orderBy(asc(havalehs.occurredOn), asc(havalehs.id))
    .all();
  const depositTotals: Record<string, number> = {};
  for (const d of depositRows) depositTotals[d.currency] = (depositTotals[d.currency] ?? 0) + d.amountMinor;
  const havalehTotals: Record<string, number> = {};
  let havalehBaseMinor = 0;
  let closedHavalehCount = 0;
  for (const h of havalehRows) {
    if (h.status !== 'closed') continue;
    closedHavalehCount++;
    havalehTotals[h.currency] = (havalehTotals[h.currency] ?? 0) + h.amountMinor;
    havalehBaseMinor += h.baseAmountMinor;
  }
  return {
    orgName: org.orgName,
    style: org.statement.style,
    exchanger: { id: exchanger.id, name: exchanger.name },
    from: period.from,
    to: period.to,
    issuedOn,
    deposits: depositRows,
    havalehs: havalehRows,
    depositTotals,
    havalehTotals,
    havalehBaseMinor,
    closedHavalehCount,
  };
}

const issuedCols = {
  id: statements.id,
  customerId: statements.customerId,
  from: statements.fromDate,
  to: statements.toDate,
  declaredTotalMinor: statements.declaredTotalMinor,
  note: statements.note,
  dailySummary: statements.dailySummary,
  issuedByName: recorderName,
  issuedAt: statements.issuedAt,
};

function issuedStatement(db: Conn, id: number): IssuedStatement {
  const row = db
    .select(issuedCols)
    .from(statements)
    .leftJoin(users, eq(users.id, statements.issuedBy))
    .where(eq(statements.id, id))
    .get();
  if (!row) throw notFound();
  return row;
}

const periodText = (from: string | null, to: string) =>
  from ? `${logDate(from)} تا ${logDate(to)}` : `تا ${logDate(to)}`;

export function registerStatementRoutes(r: Router) {
  /** A live preview: nothing is saved. */
  r.guarded('GET', '/api/customers/:id/statement', 'reports', 'view', (ctx) => {
    const q = parseQuery(ctx, statementQuery);
    const today = todayISO();
    return {
      statement: loadStatement(
        ctx.db,
        paramId(ctx),
        {
          from: q.from ?? null,
          to: q.to ?? today,
          declaredTotalMinor: q.declared ?? null,
          note: null,
          dailySummary: q.daily,
        },
        today,
      ),
    };
  });

  r.guarded('GET', '/api/customers/:id/statements', 'reports', 'view', (ctx) => {
    const customer = getCustomer(ctx.db, paramId(ctx));
    const items: IssuedStatement[] = ctx.db
      .select(issuedCols)
      .from(statements)
      .leftJoin(users, eq(users.id, statements.issuedBy))
      .where(eq(statements.customerId, customer.id))
      .orderBy(desc(statements.id))
      .limit(50)
      .all();
    return { items };
  });

  /** Issues a statement: keeps its period and declared total, and logs it. The PDF is drawn on demand. */
  r.guarded('POST', '/api/customers/:id/statements', 'reports', 'view', async (ctx) => {
    const customer = getCustomer(ctx.db, paramId(ctx));
    const input = await parseBody(ctx, statementInput);
    const id = ctx.db.transaction((tx) => {
      const row = tx
        .insert(statements)
        .values({
          customerId: customer.id,
          fromDate: input.from,
          toDate: input.to,
          declaredTotalMinor: input.declaredTotalMinor,
          note: input.note,
          dailySummary: input.dailySummary,
          issuedBy: ctx.user.id,
        })
        .returning({ id: statements.id })
        .get();
      logActivity(tx, ctx, {
        action: 'export',
        entity: 'statement',
        entityId: row.id,
        summary: `صورتحساب «${customer.name}» برای ${periodText(input.from, input.to)} صادر شد.`,
      });
      return row.id;
    });
    return Response.json({ statement: issuedStatement(ctx.db, id) }, { status: 201 });
  });

  /** The issued statement as it stands now: a later correction of its records shows in a new download. */
  r.guarded('GET', '/api/statements/:id/pdf', 'reports', 'view', async (ctx) => {
    const issued = issuedStatement(ctx.db, paramId(ctx));
    const data = loadStatement(
      ctx.db,
      issued.customerId,
      {
        from: issued.from,
        to: issued.to,
        declaredTotalMinor: issued.declaredTotalMinor,
        note: issued.note,
        dailySummary: issued.dailySummary,
      },
      issued.issuedAt.slice(0, 10),
    );
    const pdf = await statementPdf(ctx.deps.renderer, data, ctx.user.settings);
    const filename = `statement-${data.customer.code}-${issued.to}.pdf`;
    return new Response(new Blob([pdf as BlobPart]), {
      headers: {
        'content-type': 'application/pdf',
        'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
        'cache-control': 'no-store',
      },
    });
  });

  /** An exchanger's statement for a period: a live preview of what the PDF carries. */
  r.guarded('GET', '/api/exchangers/:id/statement', 'reports', 'view', (ctx) => {
    const q = parseQuery(ctx, statementQuery);
    const today = todayISO();
    return {
      statement: loadExchangerStatement(
        ctx.db,
        paramId(ctx),
        { from: q.from ?? null, to: q.to ?? today },
        today,
      ),
    };
  });

  /** The same as a PDF; downloading it is logged like issuing a customer's statement. */
  r.guarded('GET', '/api/exchangers/:id/statement/pdf', 'reports', 'view', async (ctx) => {
    const q = parseQuery(ctx, statementQuery);
    const today = todayISO();
    const data = loadExchangerStatement(
      ctx.db,
      paramId(ctx),
      { from: q.from ?? null, to: q.to ?? today },
      today,
    );
    const pdf = await exchangerStatementPdf(ctx.deps.renderer, data, ctx.user.settings);
    ctx.db.transaction((tx) => {
      logActivity(tx, ctx, {
        action: 'export',
        entity: 'exchanger',
        entityId: data.exchanger.id,
        summary: `صورتحساب صراف «${data.exchanger.name}» برای ${periodText(data.from, data.to)} دریافت شد.`,
      });
    });
    const filename = `exchanger-${data.exchanger.id}-${data.to}.pdf`;
    return new Response(new Blob([pdf as BlobPart]), {
      headers: {
        'content-type': 'application/pdf',
        'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
        'cache-control': 'no-store',
      },
    });
  });

  /** «گزارش مانده‌ها»: every customer's balance per currency as of a day. */
  r.guarded('GET', '/api/reports/balances', 'reports', 'view', (ctx) => {
    const asOfParam = ctx.url.searchParams.get('asOf');
    const asOf = asOfParam && isValidISODate(asOfParam) ? asOfParam : todayISO();
    const balances = customerBalances(ctx.db, { asOf });
    const rows = ctx.db
      .select()
      .from(customers)
      .orderBy(asc(customers.name))
      .all()
      .map((c) => ({
        id: c.id,
        code: c.code,
        name: c.name,
        disabled: !!c.disabledAt,
        balances: balances.get(c.id) ?? {},
      }));
    const report: BalanceReport = {
      asOf,
      rows,
      totals: mergeBalances(...rows.map((row) => row.balances)),
    };
    return report;
  });
}
