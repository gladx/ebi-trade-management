import type { Balances, FixedSide, HavalehStatus } from './balance';
import type { CommentKind, CommentTarget, TaskStatus } from './comments';
import type { UserSettings } from './format';
import type { Permissions } from './permissions';
import type { StatementResult } from './statement';
import type { StatementSettings } from './statement-settings';

export type ApiErrorBody = { error: { code: string; message: string; fields?: Record<string, string> } };

/* ---------------------------------------------------------------- people */

export type OrgSettings = {
  orgName: string;
  /** Look and table notes of issued statements. */
  statement: StatementSettings;
  /** Havaleh currencies offered in forms, in order (the toman is always there). */
  currencies: string[];
};

export type Me = {
  id: number;
  name: string;
  username: string;
  role: { id: number; name: string; system: boolean; editWindowDays: number | null };
  permissions: Permissions;
  settings: UserSettings;
  org: OrgSettings;
  /** Version of the profile picture (null: none). */
  photo: string | null;
};

export type UserItem = {
  id: number;
  name: string;
  username: string;
  roleId: number;
  roleName: string;
  /** Holds «مدیر سیستم»: only listed for others who do. */
  system: boolean;
  note: string | null;
  photo: string | null;
  disabledAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
};

export type Role = {
  id: number;
  name: string;
  /** The built-in «مدیر سیستم»: every permission, hidden from other roles, cannot be changed or removed. */
  system: boolean;
  permissions: Permissions;
  /** Days after recording during which the role may still change a money record; null = always. */
  editWindowDays: number | null;
  userCount: number;
};

/* ---------------------------------------------------------------- activity log */

export const ACTIVITY_ACTIONS = [
  'login',
  'login_failed',
  'logout',
  'create',
  'update',
  'delete',
  'restore',
  'disable',
  'enable',
  'password',
  'export',
  'attach',
  'detach',
  'comment',
] as const;
export type ActivityAction = (typeof ACTIVITY_ACTIONS)[number];

export const ACTIVITY_ENTITIES = [
  'session',
  'user',
  'role',
  'settings',
  'customer',
  'supplier',
  'exchanger',
  'deposit',
  'havaleh',
  'invoice',
  'payout',
  'statement',
] as const;
export type ActivityEntity = (typeof ACTIVITY_ENTITIES)[number];

/** One changed field, already worded for display («مبلغ»: «۱۰۰ IRT» → «۲۰۰ IRT»). */
export type FieldChange = { label: string; from: string; to: string };

export type ActivityItem = {
  id: number;
  userId: number | null;
  userName: string | null;
  action: ActivityAction;
  entity: ActivityEntity;
  entityId: number | null;
  summary: string;
  changes: FieldChange[] | null;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
};

/* ---------------------------------------------------------------- records */

export type Customer = {
  id: number;
  code: string;
  name: string;
  phone: string | null;
  note: string | null;
  photo: string | null;
  disabledAt: string | null;
  createdAt: string;
  balances: Balances;
};

export type Supplier = {
  id: number;
  name: string;
  note: string | null;
  photo: string | null;
  disabledAt: string | null;
  createdAt: string;
};

export type Exchanger = {
  id: number;
  name: string;
  note: string | null;
  disabledAt: string | null;
  createdAt: string;
};

/** Names for pickers, readable by every signed-in user whatever their role. */
export type Lookup = {
  customers: { id: number; code: string; name: string; disabled: boolean; photo: string | null }[];
  suppliers: { id: number; name: string; disabled: boolean; photo: string | null }[];
  exchangers: { id: number; name: string; disabled: boolean }[];
};

type RecordBase = {
  id: number;
  customerId: number;
  customerName: string;
  customerCode: string;
  note: string | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  attachmentCount: number;
  commentCount: number;
};

export type Deposit = RecordBase & {
  occurredOn: string;
  currency: string;
  amountMinor: number;
  trackingCode: string | null;
  /** The «صراف» it went through, if recorded. */
  exchangerId: number | null;
  exchangerName: string | null;
};

export type Havaleh = RecordBase & {
  /** The customer's nth havaleh. */
  seq: number;
  occurredOn: string;
  currency: string;
  status: HavalehStatus;
  fixedSide: FixedSide;
  amountMinor: number;
  /** Rials per one unit of the currency. */
  rateRials: number | null;
  /** Toman value, in rials. */
  baseAmountMinor: number;
  exchangerId: number | null;
  exchangerName: string | null;
};

export type Invoice = RecordBase & {
  /** The seller picked from the list; or `supplierText`, typed in; or neither. */
  supplierId: number | null;
  supplierText: string | null;
  /** What to show: the picked seller's name, else the typed text, else null. */
  supplierName: string | null;
  number: string;
  issuedOn: string;
  currency: string;
  amountMinor: number;
  paidMinor: number;
};

export type Payout = RecordBase & {
  supplierId: number | null;
  supplierText: string | null;
  supplierName: string | null;
  invoiceId: number | null;
  invoiceNumber: string | null;
  occurredOn: string;
  currency: string;
  amountMinor: number;
  reference: string | null;
};

export type ListResponse<T> = {
  items: T[];
  total: number;
  /** Sum of the live rows matching the filters, per currency. */
  sums: Record<string, number>;
};

/** An invoice a payout can be recorded against. */
export type InvoiceOption = Pick<
  Invoice,
  'id' | 'number' | 'supplierId' | 'supplierText' | 'supplierName' | 'currency' | 'amountMinor' | 'paidMinor'
>;

export const ATTACHMENT_ENTITIES = ['deposit', 'havaleh', 'invoice', 'payout'] as const;
export type AttachmentEntity = (typeof ATTACHMENT_ENTITIES)[number];

export type Comment = {
  id: number;
  entity: CommentTarget;
  entityId: number;
  kind: CommentKind;
  status: TaskStatus | null;
  pinned: boolean;
  edited: boolean;
  userId: number;
  /** «مدیر سیستم» for a technical manager, to those who do not hold that role. */
  userName: string;
  /** The author's picture version (none shown for a hidden technical manager). */
  userPhoto: string | null;
  body: string;
  createdAt: string;
  /** The signed-in user wrote it, and may delete it. */
  mine: boolean;
};

/** A comment in the dashboard's feed, with what it is about and where that is. */
export type NoteItem = Comment & {
  target: {
    /** «فاکتور ۱۲۳»، «حوالهٔ ۲»، «Ali»; null for a general comment. */
    label: string | null;
    customerId: number | null;
    customerName: string | null;
  };
};

export const PHOTO_ENTITIES = ['user', 'customer', 'supplier'] as const;
export type PhotoEntity = (typeof PHOTO_ENTITIES)[number];

/** Where a profile picture is served; the version makes each new one a new URL. */
export function photoUrl(entity: PhotoEntity, id: number, version: string | null | undefined) {
  return version ? `/api/photos/${entity}/${id}?v=${encodeURIComponent(version)}` : undefined;
}

export type Attachment = {
  id: number;
  entity: AttachmentEntity;
  entityId: number;
  name: string;
  mime: string;
  size: number;
  note: string | null;
  createdAt: string;
};

/* ---------------------------------------------------------------- statements and reports */

export type StatementData = StatementResult & {
  orgName: string;
  statementSettings: StatementSettings;
  /** Show «خلاصهٔ واریزی‌ها به تفکیک روز». */
  dailySummary: boolean;
  customer: { id: number; code: string; name: string };
  issuedOn: string;
  note: string | null;
};

/** What an exchanger took part in over a period: the deposits paid through them and the havalehs made with them. */
export type ExchangerStatementData = {
  orgName: string;
  style: StatementSettings['style'];
  exchanger: { id: number; name: string };
  from: string | null;
  to: string;
  issuedOn: string;
  deposits: {
    id: number;
    occurredOn: string;
    customerName: string;
    customerCode: string;
    currency: string;
    amountMinor: number;
    trackingCode: string | null;
  }[];
  havalehs: {
    id: number;
    occurredOn: string;
    customerName: string;
    customerCode: string;
    seq: number;
    currency: string;
    status: HavalehStatus;
    amountMinor: number;
    rateRials: number | null;
    baseAmountMinor: number;
  }[];
  /** Sum of the deposits, per currency (tomans in rials). */
  depositTotals: Record<string, number>;
  /** Closed havalehs only: per currency the foreign amount, and the tomans (rials) they cost together. */
  havalehTotals: Record<string, number>;
  havalehBaseMinor: number;
  closedHavalehCount: number;
};

/** A statement someone issued: its period and declared total, to open or download again. */
export type IssuedStatement = {
  id: number;
  customerId: number;
  from: string | null;
  to: string;
  declaredTotalMinor: number | null;
  note: string | null;
  dailySummary: boolean;
  issuedByName: string | null;
  issuedAt: string;
};

export type BalanceReport = {
  asOf: string;
  rows: { id: number; code: string; name: string; disabled: boolean; balances: Balances }[];
  totals: Balances;
};

/** Stable avatar hue (1–6) from an id. */
export function avatarHue(id: number): number {
  return ((id - 1) % 6) + 1;
}
