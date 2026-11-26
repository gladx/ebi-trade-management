import { z } from 'zod';

import { ATTACHMENT_ENTITIES } from './api-types';
import { COMMENT_KINDS, TASK_STATUSES } from './comments';
import { BASE_CURRENCY, isForeignCurrency, isKnownCurrency } from './currencies';
import { isValidISODate, MAX_AMOUNT_MINOR } from './format';
import { MAX_EDIT_WINDOW_DAYS } from './permissions';
import {
  STATEMENT_NOTE_KEYS,
  STATEMENT_NOTE_MAX,
  STATEMENT_STYLES,
  type StatementNoteKey,
} from './statement-settings';
import { toLatinDigits } from './text';

const REQUIRED = 'این فیلد الزامی است.';

const text = (max: number) => z.string().trim().max(max, `حداکثر ${max} نویسه.`);
const requiredText = (max: number) => text(max).min(1, REQUIRED);
/** Optional free text: empty becomes null. */
const optionalText = (max: number) =>
  text(max)
    .nullish()
    .transform((v) => (v ? v : null));

const id = z.number({ error: REQUIRED }).int().positive();
const isoDate = z.string({ error: REQUIRED }).refine(isValidISODate, 'تاریخ نامعتبر است.');
const amount = z
  .number({ error: 'مبلغ را وارد کنید.' })
  .int('مبلغ نامعتبر است.')
  .positive('مبلغ باید بیشتر از صفر باشد.')
  .max(MAX_AMOUNT_MINOR, 'مبلغ بیش از حد بزرگ است.');
const amountOrZero = z.number().int().min(0).max(MAX_AMOUNT_MINOR);
const currency = z.string().refine(isKnownCurrency, 'ارز ناشناخته است.');
const foreignCurrency = z.string().refine(isForeignCurrency, 'ارز حواله را انتخاب کنید.');
const wholeTomans = (minor: number) => minor % 10 === 0;
/** An optional pick from a list: nothing becomes null. */
const optionalId = id.nullish().transform((v) => v ?? null);

/**
 * A seller or receiver that is optional and may be picked or typed: a picked one wins, and the typed text
 * is kept only when nothing was picked.
 */
const partyFields = {
  supplierId: optionalId,
  supplierText: optionalText(120),
};
const typedOnlyWithoutPick = <T extends { supplierId: number | null; supplierText: string | null }>(
  v: T,
): T => (v.supplierId ? { ...v, supplierText: null } : v);

/* ---------------------------------------------------------------- auth, users, roles */

const username = z
  .string({ error: REQUIRED })
  .trim()
  .transform((v) => toLatinDigits(v).toLowerCase())
  .pipe(
    z.string().regex(/^[a-z0-9._-]{3,32}$/, 'نام کاربری ۳ تا ۳۲ حرف لاتین، عدد، نقطه، خط تیره یا زیرخط است.'),
  );
const password = z
  .string({ error: REQUIRED })
  .min(8, 'رمز عبور دست‌کم ۸ نویسه باشد.')
  .max(200, 'رمز عبور بیش از حد بلند است.');

export const loginInput = z.object({
  username: z.string({ error: REQUIRED }).trim().min(1, REQUIRED).max(64),
  password: z.string({ error: REQUIRED }).min(1, REQUIRED).max(200),
});

export const passwordChangeInput = z.object({ current: z.string().min(1, REQUIRED), next: password });

export const userSettingsPatch = z
  .object({
    calendar: z.enum(['jalali', 'gregorian']),
    digits: z.enum(['persian', 'latin']),
    theme: z.enum(['light', 'dark', 'system']),
  })
  .partial();

export const profilePatch = z.object({ name: requiredText(80) });

export const userInput = z.object({
  name: requiredText(80),
  username,
  password,
  roleId: id,
  note: optionalText(500),
});
export type UserInput = z.input<typeof userInput>;

export const userPatch = z
  .object({
    name: requiredText(80),
    username,
    password,
    roleId: id,
    note: optionalText(500),
    disabled: z.boolean(),
  })
  .partial();
export type UserPatch = z.input<typeof userPatch>;

export const roleInput = z.object({
  name: requiredText(60),
  permissions: z.record(z.string(), z.enum(['none', 'view', 'edit', 'delete'])),
  editWindowDays: z
    .number({ error: 'تعداد روز را وارد کنید.' })
    .int('تعداد روز باید عدد صحیح باشد.')
    .min(1, 'دست‌کم یک روز.')
    .max(MAX_EDIT_WINDOW_DAYS, 'تعداد روز بیش از حد بزرگ است.')
    .nullish()
    .transform((v) => v ?? null),
});
export type RoleInput = z.input<typeof roleInput>;

export const orgSettingsPatch = z
  .object({
    orgName: requiredText(80),
    currencies: z
      .array(foreignCurrency)
      .min(1, 'دست‌کم یک ارز فعال باشد.')
      .max(30)
      .refine((list) => new Set(list).size === list.length, 'ارز تکراری است.'),
  })
  .partial();
export type OrgSettingsPatch = z.input<typeof orgSettingsPatch>;

/* ---------------------------------------------------------------- customers, suppliers */

export const customerInput = z.object({
  code: requiredText(20).transform(toLatinDigits),
  name: requiredText(120),
  phone: optionalText(30),
  note: optionalText(500),
});
export type CustomerInput = z.input<typeof customerInput>;
export const customerPatch = customerInput.partial().extend({ disabled: z.boolean().optional() });
export type CustomerPatch = z.input<typeof customerPatch>;

export const supplierInput = z.object({ name: requiredText(120), note: optionalText(500) });
export type SupplierInput = z.input<typeof supplierInput>;
export const supplierPatch = supplierInput.partial().extend({ disabled: z.boolean().optional() });
export type SupplierPatch = z.input<typeof supplierPatch>;

export const exchangerInput = z.object({ name: requiredText(120), note: optionalText(500) });
export type ExchangerInput = z.input<typeof exchangerInput>;
export const exchangerPatch = exchangerInput.partial().extend({ disabled: z.boolean().optional() });
export type ExchangerPatch = z.input<typeof exchangerPatch>;

/* ---------------------------------------------------------------- money records */

/** «واریزی»: tomans paid in by a bank transfer, or cash received in a foreign currency. */
export const depositInput = z
  .object({
    customerId: id,
    occurredOn: isoDate,
    currency: currency.default(BASE_CURRENCY),
    amountMinor: amount,
    trackingCode: optionalText(60),
    exchangerId: optionalId,
    note: optionalText(500),
  })
  .refine((d) => d.currency !== BASE_CURRENCY || wholeTomans(d.amountMinor), {
    path: ['amountMinor'],
    message: 'مبلغ تومانی باید بدون اعشار باشد.',
  });
export type DepositInput = z.input<typeof depositInput>;

/**
 * «حواله»: tomans turned into a foreign currency at a rate. Open = asked for, no effect on balances yet;
 * closed = rate fixed, both amounts known.
 */
export const havalehInput = z
  .object({
    customerId: id,
    occurredOn: isoDate,
    currency: foreignCurrency,
    status: z.enum(['open', 'closed']),
    fixedSide: z.enum(['foreign', 'toman']),
    amountMinor: amountOrZero,
    rateRials: z.number().int().positive('نرخ باید بیشتر از صفر باشد.').max(MAX_AMOUNT_MINOR).nullable(),
    baseAmountMinor: amountOrZero.refine(wholeTomans, 'مبلغ تومانی باید بدون اعشار باشد.'),
    exchangerId: optionalId,
    note: optionalText(500),
  })
  .superRefine((h, ctx) => {
    const need = (path: 'amountMinor' | 'baseAmountMinor' | 'rateRials', message: string) =>
      ctx.addIssue({ code: 'custom', path: [path], message });
    if (h.status === 'closed') {
      if (!h.rateRials) need('rateRials', 'برای بستن حواله نرخ را وارد کنید.');
      if (h.amountMinor <= 0) need('amountMinor', 'مبلغ ارزی را وارد کنید.');
      if (h.baseAmountMinor <= 0) need('baseAmountMinor', 'معادل تومان را وارد کنید.');
    } else if (h.fixedSide === 'foreign' ? h.amountMinor <= 0 : h.baseAmountMinor <= 0) {
      need(h.fixedSide === 'foreign' ? 'amountMinor' : 'baseAmountMinor', 'مبلغ را وارد کنید.');
    }
  });
export type HavalehInput = z.input<typeof havalehInput>;

/** «فاکتور»: a Chinese seller's invoice for a customer; payouts are recorded against it. */
export const invoiceInput = z
  .object({
    customerId: id,
    ...partyFields,
    number: requiredText(60),
    issuedOn: isoDate,
    currency: foreignCurrency,
    amountMinor: amount,
    note: optionalText(500),
  })
  .transform(typedOnlyWithoutPick);
export type InvoiceInput = z.input<typeof invoiceInput>;

/** «پرداخت ارزی»: foreign currency paid to a supplier for a customer, optionally against an invoice. */
export const payoutInput = z
  .object({
    customerId: id,
    ...partyFields,
    invoiceId: optionalId,
    occurredOn: isoDate,
    currency: foreignCurrency,
    amountMinor: amount,
    reference: optionalText(60),
    note: optionalText(500),
  })
  .transform(typedOnlyWithoutPick);
export type PayoutInput = z.input<typeof payoutInput>;

/* ---------------------------------------------------------------- queries */

const queryId = z.coerce.number().int().positive().optional();
const flag = z
  .enum(['1', '0', 'true', 'false'])
  .optional()
  .transform((v) => v === '1' || v === 'true');

export const listQuery = z.object({
  customerId: queryId,
  supplierId: queryId,
  exchangerId: queryId,
  invoiceId: queryId,
  currency: currency.optional(),
  status: z.string().max(20).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  q: z.string().trim().max(80).optional(),
  /** Only the soft-deleted rows instead of the live ones. */
  deleted: flag,
  limit: z.coerce.number().int().min(1).max(1000).default(100),
  offset: z.coerce.number().int().min(0).default(0),
});
/** The list filters as the client sends them (the schema coerces them from the query string). */
export type ListQuery = {
  customerId?: number;
  supplierId?: number;
  exchangerId?: number;
  invoiceId?: number;
  currency?: string;
  status?: string;
  from?: string;
  to?: string;
  q?: string;
  deleted?: '1';
  limit?: number;
  offset?: number;
};

export const activityQuery = z.object({
  userId: queryId,
  entity: z.string().max(20).optional(),
  action: z.string().max(20).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  q: z.string().trim().max(80).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  /** Rows older than this id (the last one of the previous page). */
  before: queryId,
});
export type ActivityQuery = {
  userId?: number;
  entity?: string;
  action?: string;
  from?: string;
  to?: string;
  q?: string;
  limit?: number;
  before?: number;
};

export const statementQuery = z.object({
  from: isoDate.optional(),
  to: isoDate.optional(),
  declared: z.coerce.number().int().min(0).max(MAX_AMOUNT_MINOR).optional(),
  daily: z
    .enum(['1', '0'])
    .optional()
    .transform((v) => v !== '0'),
});

export const statementInput = z
  .object({
    from: isoDate.nullish().transform((v) => v ?? null),
    to: isoDate,
    declaredTotalMinor: amountOrZero.nullish().transform((v) => v ?? null),
    note: optionalText(500),
    dailySummary: z.boolean().default(true),
  })
  .refine((s) => !s.from || s.from <= s.to, { path: ['to'], message: 'پایان دوره پیش از شروع آن است.' });
export type StatementInput = z.input<typeof statementInput>;

export const statementSettingsPatch = z.object({
  style: z.enum(STATEMENT_STYLES).optional(),
  notes: z
    .object(
      Object.fromEntries(STATEMENT_NOTE_KEYS.map((k) => [k, text(STATEMENT_NOTE_MAX).optional()])) as Record<
        StatementNoteKey,
        z.ZodOptional<z.ZodString>
      >,
    )
    .partial()
    .optional(),
});
export type StatementSettingsPatch = z.input<typeof statementSettingsPatch>;

export const COMMENT_MAX = 1000;
export const commentInput = z.object({
  body: requiredText(COMMENT_MAX),
  kind: z.enum(COMMENT_KINDS).default('note'),
});
/** One change at a time: a task's status, the text (its author only), or pinning. */
export const commentPatch = z
  .object({
    status: z.enum(TASK_STATUSES),
    body: requiredText(COMMENT_MAX),
    pinned: z.boolean(),
  })
  .partial();
export const notesQuery = z.object({
  kind: z.enum(COMMENT_KINDS).optional(),
  /** Only tasks not done yet. */
  open: z
    .enum(['1', '0'])
    .optional()
    .transform((v) => v === '1'),
  /** Only the pinned ones. */
  pinned: z
    .enum(['1', '0'])
    .optional()
    .transform((v) => v === '1'),
  /** Pinned ones first (the dashboard's short list; not for paging). */
  pinnedFirst: z
    .enum(['1', '0'])
    .optional()
    .transform((v) => v === '1'),
  limit: z.coerce.number().int().min(1).max(100).default(30),
  before: z.coerce.number().int().positive().optional(),
});

export const ATTACHMENT_NOTE_MAX = 300;

export const attachmentPatch = z.object({ note: optionalText(ATTACHMENT_NOTE_MAX) });
export type AttachmentPatch = z.input<typeof attachmentPatch>;

export const attachmentEntity = z.enum(ATTACHMENT_ENTITIES);
