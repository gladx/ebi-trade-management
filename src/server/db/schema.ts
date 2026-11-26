import { sql } from 'drizzle-orm';
import {
  blob,
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

import type {
  ActivityAction,
  ActivityEntity,
  AttachmentEntity,
  FieldChange,
  PhotoEntity,
} from '../../shared/api-types';
import type { FixedSide, HavalehStatus } from '../../shared/balance';
import type { CommentKind, CommentTarget, TaskStatus } from '../../shared/comments';
import type { UserSettings } from '../../shared/format';
import type { Permissions } from '../../shared/permissions';
import type { StatementSettings } from '../../shared/statement-settings';

const now = sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;

/* ---------------------------------------------------------------- people */

export const roles = sqliteTable('roles', {
  id: integer().primaryKey({ autoIncrement: true }),
  name: text().notNull().unique(),
  /** The built-in «مدیر سیستم»: full access, hidden from other roles, never edited or removed. */
  system: integer({ mode: 'boolean' }).notNull().default(false),
  permissions: text({ mode: 'json' }).$type<Permissions>().notNull(),
  /** Days after recording during which the role may still change a money record; null = always. */
  editWindowDays: integer('edit_window_days'),
  createdAt: text('created_at').notNull().default(now),
  updatedAt: text('updated_at').notNull().default(now),
});

export const users = sqliteTable(
  'users',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    name: text().notNull(),
    /** Lower-case Latin; what people sign in with. */
    username: text().notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    roleId: integer('role_id')
      .notNull()
      .references(() => roles.id),
    settings: text({ mode: 'json' }).$type<UserSettings>().notNull(),
    /** «توضیحات» about the user, for those who manage users. */
    note: text(),
    disabledAt: text('disabled_at'),
    lastLoginAt: text('last_login_at'),
    createdAt: text('created_at').notNull().default(now),
  },
  (t) => [index('users_role_idx').on(t.roleId)],
);

export const sessions = sqliteTable(
  'sessions',
  {
    /** sha256(token): the raw token only ever lives in the cookie. */
    id: text().primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id),
    expiresAt: integer('expires_at').notNull(),
    createdAt: text('created_at').notNull().default(now),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);

/** The organisation's settings: one row, id 1. */
export const settings = sqliteTable('settings', {
  id: integer().primaryKey(),
  orgName: text('org_name').notNull(),
  currencies: text({ mode: 'json' }).$type<string[]>().notNull(),
  /** Look and table notes of issued statements; null = the defaults (normalizeStatementSettings). */
  statement: text({ mode: 'json' }).$type<Partial<StatementSettings>>(),
});

/** Who did what and when. Append-only: triggers refuse updates and deletes. */
export const activityLog = sqliteTable(
  'activity_log',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    /** Null for a failed sign-in with an unknown username. */
    userId: integer('user_id').references(() => users.id),
    action: text().$type<ActivityAction>().notNull(),
    entity: text().$type<ActivityEntity>().notNull(),
    entityId: integer('entity_id'),
    /** One Persian sentence, readable on its own. */
    summary: text().notNull(),
    changes: text({ mode: 'json' }).$type<FieldChange[]>(),
    ip: text(),
    userAgent: text('user_agent'),
    createdAt: text('created_at').notNull().default(now),
  },
  (t) => [
    index('activity_user_idx').on(t.userId, t.id),
    index('activity_entity_idx').on(t.entity, t.entityId),
    index('activity_created_idx').on(t.createdAt),
  ],
);

/* ---------------------------------------------------------------- parties */

export const customers = sqliteTable('customers', {
  id: integer().primaryKey({ autoIncrement: true }),
  /** The customer's own number («۷۴۰»), printed on statements. */
  code: text().notNull().unique(),
  name: text().notNull(),
  phone: text(),
  note: text(),
  /** normalizeSearch() of code, name and phone. */
  searchText: text('search_text').notNull().default(''),
  disabledAt: text('disabled_at'),
  createdBy: integer('created_by').references(() => users.id),
  createdAt: text('created_at').notNull().default(now),
  updatedAt: text('updated_at').notNull().default(now),
});

/** A Chinese shop or person the customers' foreign currency is paid to. */
export const suppliers = sqliteTable('suppliers', {
  id: integer().primaryKey({ autoIncrement: true }),
  name: text().notNull(),
  note: text(),
  disabledAt: text('disabled_at'),
  createdBy: integer('created_by').references(() => users.id),
  createdAt: text('created_at').notNull().default(now),
  updatedAt: text('updated_at').notNull().default(now),
});

/** A «صراف» (money changer) the tomans were paid in through, or the havaleh was made with. */
export const exchangers = sqliteTable('exchangers', {
  id: integer().primaryKey({ autoIncrement: true }),
  name: text().notNull(),
  note: text(),
  disabledAt: text('disabled_at'),
  createdBy: integer('created_by').references(() => users.id),
  createdAt: text('created_at').notNull().default(now),
  updatedAt: text('updated_at').notNull().default(now),
});

/* ---------------------------------------------------------------- money records (soft-deleted only) */

const audit = {
  note: text(),
  createdBy: integer('created_by').references(() => users.id),
  createdAt: text('created_at').notNull().default(now),
  updatedAt: text('updated_at').notNull().default(now),
  deletedAt: text('deleted_at'),
};

/** «واریزی»: tomans the customer paid in (IRR, rials), or cash received in a foreign currency. */
export const deposits = sqliteTable(
  'deposits',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    customerId: integer('customer_id')
      .notNull()
      .references(() => customers.id),
    occurredOn: text('occurred_on').notNull(),
    currency: text().notNull(),
    amountMinor: integer('amount_minor').notNull(),
    /** As given, leading zeros kept. */
    trackingCode: text('tracking_code'),
    exchangerId: integer('exchanger_id').references(() => exchangers.id),
    ...audit,
  },
  (t) => [
    check('deposits_amount', sql`${t.amountMinor} > 0`),
    index('deposits_exchanger_idx').on(t.exchangerId),
    index('deposits_customer_idx').on(t.customerId, t.occurredOn),
    index('deposits_date_idx').on(t.occurredOn),
  ],
);

/** «حواله»: tomans turned into a foreign currency at a rate. Only closed ones move balances. */
export const havalehs = sqliteTable(
  'havalehs',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    customerId: integer('customer_id')
      .notNull()
      .references(() => customers.id),
    /** The customer's nth havaleh. */
    seq: integer().notNull(),
    occurredOn: text('occurred_on').notNull(),
    currency: text().notNull(),
    status: text().$type<HavalehStatus>().notNull(),
    fixedSide: text('fixed_side').$type<FixedSide>().notNull(),
    amountMinor: integer('amount_minor').notNull(),
    /** Rials per one unit of the currency. */
    rateRials: integer('rate_rials'),
    /** Toman value in rials. */
    baseAmountMinor: integer('base_amount_minor').notNull(),
    exchangerId: integer('exchanger_id').references(() => exchangers.id),
    ...audit,
  },
  (t) => [
    check('havalehs_status', sql`${t.status} in ('open', 'closed')`),
    check('havalehs_fixed_side', sql`${t.fixedSide} in ('foreign', 'toman')`),
    check('havalehs_amounts', sql`${t.amountMinor} >= 0 and ${t.baseAmountMinor} >= 0`),
    check(
      'havalehs_closed',
      sql`${t.status} = 'open' or (${t.amountMinor} > 0 and ${t.baseAmountMinor} > 0 and ${t.rateRials} > 0)`,
    ),
    uniqueIndex('havalehs_customer_seq_idx').on(t.customerId, t.seq),
    index('havalehs_exchanger_idx').on(t.exchangerId),
    index('havalehs_date_idx').on(t.occurredOn),
  ],
);

/** «فاکتور»: a supplier's invoice for a customer. */
export const invoices = sqliteTable(
  'invoices',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    customerId: integer('customer_id')
      .notNull()
      .references(() => customers.id),
    /** The seller, from the list; or `supplierText`, typed on the spot; or neither. */
    supplierId: integer('supplier_id').references(() => suppliers.id),
    supplierText: text('supplier_text'),
    number: text().notNull(),
    issuedOn: text('issued_on').notNull(),
    currency: text().notNull(),
    amountMinor: integer('amount_minor').notNull(),
    ...audit,
  },
  (t) => [
    check('invoices_amount', sql`${t.amountMinor} > 0`),
    index('invoices_customer_idx').on(t.customerId, t.issuedOn),
    index('invoices_supplier_idx').on(t.supplierId),
  ],
);

/** «پرداخت ارزی»: foreign currency paid to a supplier for a customer. */
export const payouts = sqliteTable(
  'payouts',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    customerId: integer('customer_id')
      .notNull()
      .references(() => customers.id),
    /** The receiver, from the list; or `supplierText`, typed on the spot; or neither. */
    supplierId: integer('supplier_id').references(() => suppliers.id),
    supplierText: text('supplier_text'),
    invoiceId: integer('invoice_id').references(() => invoices.id),
    occurredOn: text('occurred_on').notNull(),
    currency: text().notNull(),
    amountMinor: integer('amount_minor').notNull(),
    reference: text(),
    ...audit,
  },
  (t) => [
    check('payouts_amount', sql`${t.amountMinor} > 0`),
    index('payouts_customer_idx').on(t.customerId, t.occurredOn),
    index('payouts_invoice_idx').on(t.invoiceId),
    index('payouts_supplier_idx').on(t.supplierId),
  ],
);

/** Receipts («رسید») of a record: bytes in the database, so a backup is one file. */
export const attachments = sqliteTable(
  'attachments',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    entity: text().$type<AttachmentEntity>().notNull(),
    entityId: integer('entity_id').notNull(),
    name: text().notNull(),
    mime: text().notNull(),
    size: integer().notNull(),
    data: blob({ mode: 'buffer' }).notNull(),
    /** What the receipt is («فیش بانک ملت»), shown under it. */
    note: text(),
    createdBy: integer('created_by').references(() => users.id),
    createdAt: text('created_at').notNull().default(now),
    deletedAt: text('deleted_at'),
  },
  (t) => [index('attachments_entity_idx').on(t.entity, t.entityId)],
);

/** A remark on a money record, by any user who may see it; its author may take it back (soft delete). */
export const comments = sqliteTable(
  'comments',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    entity: text().$type<CommentTarget>().notNull(),
    /** 0 for a general comment. */
    entityId: integer('entity_id').notNull(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id),
    kind: text().$type<CommentKind>().notNull().default('note'),
    /** A task's status; null for the other kinds. */
    status: text().$type<TaskStatus>(),
    body: text().notNull(),
    /** Pinned to the top of the notes, for everyone. */
    pinnedAt: text('pinned_at'),
    /** Its text was changed by its author. */
    editedAt: text('edited_at'),
    createdAt: text('created_at').notNull().default(now),
    deletedAt: text('deleted_at'),
  },
  (t) => [
    index('comments_entity_idx').on(t.entity, t.entityId),
    check('comments_kind', sql`${t.kind} in ('note', 'customer', 'task')`),
    check(
      'comments_status',
      sql`(${t.kind} = 'task' and ${t.status} in ('todo', 'doing', 'done')) or (${t.kind} <> 'task' and ${t.status} is null)`,
    ),
  ],
);

/** Profile pictures of users, customers and suppliers: one per person, replaced in place. */
export const photos = sqliteTable(
  'photos',
  {
    entity: text().$type<PhotoEntity>().notNull(),
    entityId: integer('entity_id').notNull(),
    mime: text().notNull(),
    data: blob({ mode: 'buffer' }).notNull(),
    /** Also the photo's version in its URL, so a new one is never served from a cache. */
    updatedAt: text('updated_at').notNull().default(now),
  },
  (t) => [primaryKey({ columns: [t.entity, t.entityId] })],
);

/** Statements that were issued: the period and declared total, so they can be opened again. */
export const statements = sqliteTable(
  'statements',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    customerId: integer('customer_id')
      .notNull()
      .references(() => customers.id),
    fromDate: text('from_date'),
    toDate: text('to_date').notNull(),
    declaredTotalMinor: integer('declared_total_minor'),
    note: text(),
    /** Show «خلاصهٔ واریزی‌ها به تفکیک روز». */
    dailySummary: integer('daily_summary', { mode: 'boolean' }).notNull().default(true),
    issuedBy: integer('issued_by').references(() => users.id),
    issuedAt: text('issued_at').notNull().default(now),
  },
  (t) => [index('statements_customer_idx').on(t.customerId, t.id)],
);

export type RoleRow = typeof roles.$inferSelect;
export type UserRow = typeof users.$inferSelect;
export type CustomerRow = typeof customers.$inferSelect;
export type SupplierRow = typeof suppliers.$inferSelect;
export type ExchangerRow = typeof exchangers.$inferSelect;
export type DepositRow = typeof deposits.$inferSelect;
export type HavalehRow = typeof havalehs.$inferSelect;
export type InvoiceRow = typeof invoices.$inferSelect;
export type PayoutRow = typeof payouts.$inferSelect;
export type StatementRow = typeof statements.$inferSelect;
