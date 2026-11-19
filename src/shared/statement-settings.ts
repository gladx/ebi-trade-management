import { STATEMENT_NOTE } from './copy';

/**
 * How issued statements look and what they say under each table: one set for the organisation, kept in
 * `settings.statement`. The notes are edited by roles with «تنظیمات سازمان: ثبت و ویرایش»; the style only
 * by «مدیر سیستم».
 */

export const STATEMENT_STYLES = ['formal', 'colorful'] as const;
export type StatementStyle = (typeof STATEMENT_STYLES)[number];

export const STATEMENT_STYLE_LABELS: Record<StatementStyle, string> = {
  formal: 'اداری (سیاه و خاکستری)',
  colorful: 'رنگی',
};

/** The tables a note can sit under, in the order they appear on the statement; `footer` closes it. */
export const STATEMENT_NOTE_KEYS = [
  'havalehs',
  'payouts',
  'balances',
  'daily',
  'deposits',
  'footer',
] as const;
export type StatementNoteKey = (typeof STATEMENT_NOTE_KEYS)[number];

export const STATEMENT_NOTE_LABELS: Record<StatementNoteKey, string> = {
  havalehs: 'زیر جدول حواله‌ها',
  payouts: 'زیر جدول پرداخت‌های ارزی',
  balances: 'زیر ماندهٔ نهایی حساب',
  daily: 'زیر خلاصهٔ واریزی‌ها به تفکیک روز',
  deposits: 'زیر ریز واریزی‌ها',
  footer: 'پایان صورتحساب (آخرین صفحه)',
};

export const STATEMENT_NOTE_MAX = 600;

export type StatementSettings = {
  style: StatementStyle;
  /** Empty = no note there. */
  notes: Record<StatementNoteKey, string>;
};

export const DEFAULT_STATEMENT_SETTINGS: StatementSettings = {
  style: 'formal',
  notes: {
    havalehs: '',
    payouts: '',
    balances: '',
    daily:
      'توضیح: هر ۱ تومان = ۱۰ ریال. مبالغ این گزارش از اطلاعات ارسالی استخراج شده‌اند و تطبیق با صورتحساب بانکی انجام نشده است.',
    deposits:
      'منبع ارقام: فهرست واریزی‌های اعلام‌شده • کدهای پیگیری تا پیش از تطبیق بانکی، تأییدیهٔ وصول محسوب نمی‌شوند.',
    footer: STATEMENT_NOTE,
  },
};

/** Any stored value as complete settings: what is missing or unknown takes the default. */
export function normalizeStatementSettings(raw: unknown): StatementSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as { style?: unknown; notes?: unknown };
  const notes = (r.notes && typeof r.notes === 'object' ? r.notes : {}) as Record<string, unknown>;
  return {
    style: STATEMENT_STYLES.includes(r.style as StatementStyle)
      ? (r.style as StatementStyle)
      : DEFAULT_STATEMENT_SETTINGS.style,
    notes: Object.fromEntries(
      STATEMENT_NOTE_KEYS.map((k) => [
        k,
        typeof notes[k] === 'string' ? (notes[k] as string) : DEFAULT_STATEMENT_SETTINGS.notes[k],
      ]),
    ) as StatementSettings['notes'],
  };
}
