import { and, asc, desc, eq, isNull } from 'drizzle-orm';

import type { BalanceReport, IssuedStatement, StatementData } from '../../shared/api-types';
import { mergeBalances } from '../../shared/balance';
import { isValidISODate, todayISO } from '../../shared/format';
import { statementInput, statementQuery } from '../../shared/schemas';
import { buildStatement } from '../../shared/statement';
import { logActivity, logDate } from '../activity';
import type { Conn } from '../db';
import { customers, deposits, havalehs, invoices, payouts, statements, suppliers, users } from '../db/schema';
import { statementPdf } from '../documents';
import { notFound, paramId, parseBody, parseQuery, type Router } from '../http';
import { customerBalances, getCustomer, orgSettings, recorderName } from '../repo';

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
        supplierName: suppliers.name,
        invoiceNumber: invoices.number,
      })
      .from(payouts)
      .innerJoin(suppliers, eq(suppliers.id, payouts.supplierId))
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
