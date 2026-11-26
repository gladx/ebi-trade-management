import { and, type AnyColumn, eq, isNull, lte, sql } from 'drizzle-orm';

import type { Me, OrgSettings, PhotoEntity } from '../shared/api-types';
import { type Balances, mergeBalances } from '../shared/balance';
import { BASE_CURRENCY } from '../shared/currencies';
import { DEFAULT_SETTINGS } from '../shared/format';
import { SYSTEM_ROLE_NAME } from '../shared/permissions';
import { normalizeStatementSettings } from '../shared/statement-settings';
import type { SessionUser } from './auth';
import type { Conn } from './db';
import {
  customers,
  deposits,
  exchangers,
  havalehs,
  payouts,
  photos,
  settings,
  suppliers,
  users,
} from './db/schema';
import { ApiError, notFound } from './http';

export const nowIso = () => new Date().toISOString();

export function orgSettings(db: Conn): OrgSettings {
  const row = db.select().from(settings).where(eq(settings.id, 1)).get();
  if (!row) throw new Error('settings row is missing');
  return {
    orgName: row.orgName,
    currencies: row.currencies,
    statement: normalizeStatementSettings(row.statement),
  };
}

export function meOf(db: Conn, user: SessionUser): Me {
  return {
    id: user.id,
    name: user.name,
    username: user.username,
    role: {
      id: user.role.id,
      name: user.role.name,
      system: user.role.system,
      editWindowDays: user.role.system ? null : user.role.editWindowDays,
    },
    permissions: user.permissions,
    settings: { ...DEFAULT_SETTINGS, ...user.settings },
    org: orgSettings(db),
    photo: photoVersions(db, 'user').get(user.id) ?? null,
  };
}

export function getCustomer(db: Conn, id: number) {
  const row = db.select().from(customers).where(eq(customers.id, id)).get();
  if (!row) throw notFound();
  return row;
}

export function getSupplier(db: Conn, id: number) {
  const row = db.select().from(suppliers).where(eq(suppliers.id, id)).get();
  if (!row) throw notFound();
  return row;
}

export function getExchanger(db: Conn, id: number) {
  const row = db.select().from(exchangers).where(eq(exchangers.id, id)).get();
  if (!row) throw notFound();
  return row;
}

/** The customer a new record is for: must exist and be active. */
export function activeCustomer(db: Conn, id: number) {
  const row = db.select().from(customers).where(eq(customers.id, id)).get();
  if (!row) throw new ApiError(400, 'VALIDATION', 'مشتری پیدا نشد.', { customerId: 'مشتری پیدا نشد.' });
  if (row.disabledAt) throw new ApiError(409, 'CUSTOMER_DISABLED', 'این مشتری غیرفعال است.');
  return row;
}

/** An optional «صراف» a record is made through: when given it must exist and be active. */
export function activeExchanger(db: Conn, id: number | null) {
  if (id === null) return;
  const row = db.select().from(exchangers).where(eq(exchangers.id, id)).get();
  if (!row) throw new ApiError(400, 'VALIDATION', 'صراف پیدا نشد.', { exchangerId: 'صراف پیدا نشد.' });
  if (row.disabledAt) throw new ApiError(409, 'EXCHANGER_DISABLED', 'این صراف غیرفعال است.');
}

export function activeSupplier(db: Conn, id: number) {
  const row = db.select().from(suppliers).where(eq(suppliers.id, id)).get();
  if (!row) throw new ApiError(400, 'VALIDATION', 'فروشنده پیدا نشد.', { supplierId: 'فروشنده پیدا نشد.' });
  if (row.disabledAt) throw new ApiError(409, 'SUPPLIER_DISABLED', 'این فروشنده غیرفعال است.');
  return row;
}

/**
 * Balances per customer and currency (see shared/balance.ts), summed in SQL from the live records;
 * `customerId` narrows to one customer, `asOf` to records up to that day.
 */
export function customerBalances(
  db: Conn,
  { customerId, asOf }: { customerId?: number; asOf?: string } = {},
): Map<number, Balances> {
  const out = new Map<number, Balances>();
  const add = (id: number, b: Balances) => out.set(id, mergeBalances(out.get(id) ?? {}, b));
  const total = (col: AnyColumn) => sql<number>`coalesce(sum(${col}), 0)`;

  const dep = db
    .select({ id: deposits.customerId, currency: deposits.currency, minor: total(deposits.amountMinor) })
    .from(deposits)
    .where(
      and(
        isNull(deposits.deletedAt),
        customerId ? eq(deposits.customerId, customerId) : undefined,
        asOf ? lte(deposits.occurredOn, asOf) : undefined,
      ),
    )
    .groupBy(deposits.customerId, deposits.currency)
    .all();
  for (const r of dep) add(r.id, { [r.currency]: r.minor });

  const hav = db
    .select({
      id: havalehs.customerId,
      currency: havalehs.currency,
      minor: total(havalehs.amountMinor),
      base: total(havalehs.baseAmountMinor),
    })
    .from(havalehs)
    .where(
      and(
        isNull(havalehs.deletedAt),
        eq(havalehs.status, 'closed'),
        customerId ? eq(havalehs.customerId, customerId) : undefined,
        asOf ? lte(havalehs.occurredOn, asOf) : undefined,
      ),
    )
    .groupBy(havalehs.customerId, havalehs.currency)
    .all();
  for (const r of hav) add(r.id, { [r.currency]: r.minor, [BASE_CURRENCY]: -r.base });

  const pay = db
    .select({ id: payouts.customerId, currency: payouts.currency, minor: total(payouts.amountMinor) })
    .from(payouts)
    .where(
      and(
        isNull(payouts.deletedAt),
        customerId ? eq(payouts.customerId, customerId) : undefined,
        asOf ? lte(payouts.occurredOn, asOf) : undefined,
      ),
    )
    .groupBy(payouts.customerId, payouts.currency)
    .all();
  for (const r of pay) add(r.id, { [r.currency]: -r.minor });

  return out;
}

/** Number of live receipts of a record, as a correlated subquery. */
export const attachmentCount = (entity: string, idColumn: AnyColumn) =>
  sql<number>`(select count(*) from attachments a where a.entity = ${entity} and a.entity_id = ${idColumn} and a.deleted_at is null)`;

/**
 * Who recorded something, as everyone may read it: a holder of «مدیر سیستم» is named by the role, never by
 * name (the technical manager is hidden from the other users; the activity log names them to their peers).
 * For queries that join `users` as the recorder.
 */
export const recorderName = sql<
  string | null
>`case when (select sr.system from roles sr where sr.id = ${users.roleId}) = 1 then ${SYSTEM_ROLE_NAME} else ${users.name} end`;

/** Number of live comments on a record, as a correlated subquery. */
export const commentCount = (entity: string, idColumn: AnyColumn) =>
  sql<number>`(select count(*) from comments c where c.entity = ${entity} and c.entity_id = ${idColumn} and c.deleted_at is null)`;

/** Every photo version of one kind of person, by id. */
export function photoVersions(db: Conn, entity: PhotoEntity): Map<number, string> {
  return new Map(
    db
      .select({ id: photos.entityId, v: photos.updatedAt })
      .from(photos)
      .where(eq(photos.entity, entity))
      .all()
      .map((r) => [r.id, r.v]),
  );
}

/** The photo version of one person, as a correlated subquery. */
export const photoVersion = (entity: PhotoEntity, idColumn: AnyColumn) =>
  sql<
    string | null
  >`(select p.updated_at from photos p where p.entity = ${entity} and p.entity_id = ${idColumn})`;
