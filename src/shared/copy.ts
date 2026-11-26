import type { ActivityAction, ActivityEntity, AttachmentEntity } from './api-types';

/** The system's name. */
export const APP_NAME = 'سیستم مدیریت حواله‌ها و واریزی‌های ریالی';
/** Whose it is (owner decision: built for Nasab Cargo alone). */
export const BRAND_NAME = 'نسب کارگو';
export const BRAND_LATIN = 'Nasab Cargo';
export const APP_TAGLINE = `اختصاصی ${BRAND_NAME}`;

/** Messages for errors the server sends without one, and for the network. */
export const ERROR_COPY: Record<string, string> = {
  NETWORK: 'اتصال برقرار نشد. اینترنت را بررسی کنید.',
  UNAUTHENTICATED: 'لطفاً دوباره وارد شوید.',
  FORBIDDEN: 'شما به این بخش دسترسی ندارید.',
  NOT_FOUND: 'پیدا نشد.',
};

export const ACTION_LABELS: Record<ActivityAction, string> = {
  login: 'ورود',
  login_failed: 'ورود ناموفق',
  logout: 'خروج',
  create: 'ثبت',
  update: 'ویرایش',
  delete: 'حذف',
  restore: 'بازیابی',
  disable: 'غیرفعال‌سازی',
  enable: 'فعال‌سازی',
  password: 'تغییر رمز',
  export: 'صدور',
  attach: 'پیوست رسید',
  detach: 'حذف رسید',
  comment: 'کامنت',
};

export const ENTITY_LABELS: Record<ActivityEntity, string> = {
  session: 'نشست',
  user: 'کاربر',
  role: 'نقش',
  settings: 'تنظیمات',
  customer: 'مشتری',
  supplier: 'فروشنده',
  exchanger: 'صراف',
  deposit: 'واریزی',
  havaleh: 'حواله',
  invoice: 'فاکتور',
  payout: 'پرداخت ارزی',
  statement: 'صورتحساب',
};

export const ATTACHMENT_ENTITY_LABELS: Record<AttachmentEntity, string> = {
  deposit: 'واریزی',
  havaleh: 'حواله',
  invoice: 'فاکتور',
  payout: 'پرداخت ارزی',
};

/** Foot of every statement, as on the sample documents. */
export const STATEMENT_NOTE =
  'این گزارش صرفاً بر اساس اطلاعات و کدهای پیگیری اعلام‌شده تنظیم شده و به معنی تأیید بانکی یا تأیید مستقل وقوع تراکنش‌ها نیست.';

/** Positive = the customer's credit with us. */
export function balanceWord(minor: number): string {
  return minor > 0 ? 'بستانکار' : minor < 0 ? 'بدهکار' : 'تسویه';
}
