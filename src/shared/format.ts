import { toGregorian, toJalaali } from 'jalaali-js';

import { BASE_CURRENCY, currencyInfo, currencyLabel } from './currencies';
import { MINUS, numberToWords, toLatinDigits, toPersianDigits } from './text';

export type Calendar = 'jalali' | 'gregorian';
export type DigitStyle = 'persian' | 'latin';
export type ThemePref = 'light' | 'dark' | 'system';

export type UserSettings = {
  calendar: Calendar;
  digits: DigitStyle;
  theme: ThemePref;
};

export type DisplaySettings = Pick<UserSettings, 'calendar' | 'digits'>;

export const DEFAULT_SETTINGS: UserSettings = {
  calendar: 'jalali',
  digits: 'latin',
  theme: 'system',
};

/** Largest amount accepted anywhere (keeps sums well inside Number.MAX_SAFE_INTEGER). */
export const MAX_AMOUNT_MINOR = 1_000_000_000_000_000;

const GROUP = { persian: '٬', latin: ',' } as const;
const DECIMAL = { persian: '٫', latin: '.' } as const;

export function applyDigits(latin: string, s: Pick<DisplaySettings, 'digits'>): string {
  return s.digits === 'persian' ? toPersianDigits(latin) : latin;
}

function group(intDigits: string, s: Pick<DisplaySettings, 'digits'>): string {
  return intDigits.replace(/\B(?=(\d{3})+(?!\d))/g, GROUP[s.digits]);
}

export function formatNumber(n: number, s: Pick<DisplaySettings, 'digits'>): string {
  const neg = n < 0;
  const body = applyDigits(group(String(Math.trunc(Math.abs(n))), s), s);
  return neg ? `${MINUS}${body}` : body;
}

export type SignMode = 'auto' | 'always' | 'none';

/**
 * Decimals of the stored amount as shown: the currency's minor units, except IRR, whose rials are shown
 * as tomans with one decimal (only visible when an amount is not a whole number of tomans).
 */
function displayDecimals(currency: string): number {
  return currency === BASE_CURRENCY ? 1 : (currencyInfo(currency)?.minorUnit ?? 2);
}

/** Decimals the owner may type: tomans are whole. */
function inputDecimals(currency: string): number {
  return currency === BASE_CURRENCY ? 0 : (currencyInfo(currency)?.minorUnit ?? 2);
}

/** Number part of an amount, e.g. «+۱٬۰۳۰» or «۸۰۰٫۵۰». Fraction is shown only when non-zero. */
export function formatAmount(
  minor: number,
  currency: string,
  s: Pick<DisplaySettings, 'digits'>,
  sign: SignMode = 'auto',
): string {
  const unit = displayDecimals(currency);
  const abs = Math.abs(minor);
  const scale = 10 ** unit;
  const intPart = Math.trunc(abs / scale);
  const frac = abs % scale;
  let body = group(String(intPart), s);
  if (frac > 0) body += DECIMAL[s.digits] + String(frac).padStart(unit, '0');
  body = applyDigits(body, s);
  if (minor < 0 && sign !== 'none') return `${MINUS}${body}`;
  if (minor > 0 && sign === 'always') return `+${body}`;
  return body;
}

/** «+۸۰۰ USD» / «۱۲٬۰۰۰ تومان» — plain-text form for exports, aria-labels and toasts. */
export function formatMoney(
  minor: number,
  currency: string,
  s: Pick<DisplaySettings, 'digits'>,
  sign: SignMode = 'auto',
): string {
  return `${formatAmount(minor, currency, s, sign)} ${currencyLabel(currency)}`;
}

/** An amount in display units as a plain decimal string («-1000.50», tomans for IRR), for CSV cells. */
export function plainDecimal(minor: number, currency: string): string {
  const unit = displayDecimals(currency);
  const abs = Math.abs(minor);
  const int = Math.trunc(abs / 10 ** unit);
  const frac = (abs % 10 ** unit).toString().padStart(unit, '0').replace(/0+$/, '');
  const body = frac ? `${int}.${frac}` : String(int);
  return minor < 0 ? `-${body}` : body;
}

/** «۸۰۰ دلار» — absolute amount with the Persian currency name, for sentences. */
export function moneyPhrase(minor: number, currency: string, s: Pick<DisplaySettings, 'digits'>): string {
  const name = currencyInfo(currency)?.shortFa ?? currency;
  return `${formatAmount(Math.abs(minor), currency, s, 'none')} ${name}`;
}

/**
 * Parse a user-typed amount into integer minor units. Accepts Persian/Arabic digits,
 * thousands separators (, ٬ space) and «.» or «٫» as decimal point.
 * Returns null when malformed, has too many decimals for the currency, or exceeds the maximum.
 */
export function parseAmount(input: string, currency: string): number | null {
  const unit = inputDecimals(currency);
  const scale = 10 ** (displayDecimals(currency) - unit);
  const s = toLatinDigits(input)
    .trim()
    .replace(/[,٬'\s٬]/g, '')
    .replace(/[٫٫]/g, '.');
  const m = /^(\d+)(?:\.(\d*))?$/.exec(s);
  if (!m) return null;
  const intPart = m[1]!;
  const fracRaw = (m[2] ?? '').replace(/0+$/, '');
  if (fracRaw.length > unit) return null;
  const minor = (Number(intPart) * 10 ** unit + Number(fracRaw.padEnd(unit, '0') || '0')) * scale;
  if (!Number.isSafeInteger(minor) || minor > MAX_AMOUNT_MINOR) return null;
  return minor;
}

const FRACTION_NAMES = [
  '',
  'دهم',
  'صدم',
  'هزارم',
  'ده‌هزارم',
  'صدهزارم',
  'میلیونیم',
  'ده‌میلیونیم',
  'صدمیلیونیم',
];

/**
 * An amount in words with the currency's Persian name, for reading a typed amount back:
 * 319000000 IRR → «سی و یک میلیون و نهصد هزار تومان», 963855 CNY → «نه هزار و ششصد و سی و هشت یوان و
 * پنجاه و پنج صدم». Tomans for IRR, as everywhere on screen.
 */
export function amountInWords(minor: number, currency: string): string {
  const unit = inputDecimals(currency);
  const scale = 10 ** (displayDecimals(currency) - unit);
  const shown = Math.trunc(Math.abs(minor) / scale);
  const int = Math.trunc(shown / 10 ** unit);
  const frac = shown % 10 ** unit;
  const name = currencyInfo(currency)?.shortFa ?? currencyLabel(currency);
  const sign = minor < 0 ? 'منفی ' : '';
  const whole = `${sign}${numberToWords(int)} ${name}`;
  return frac ? `${whole} و ${numberToWords(frac)} ${FRACTION_NAMES[unit] ?? ''}`.trim() : whole;
}

/** Minor units → editable input text with grouping, e.g. 100050 USD → «۱٬۰۰۰٫۵۰». */
export function amountToInput(minor: number, currency: string, s: Pick<DisplaySettings, 'digits'>): string {
  return formatAmount(Math.abs(minor), currency, s, 'none');
}

/* ---------------------------------------------------------------- dates */

export const JALALI_MONTHS = [
  'فروردین',
  'اردیبهشت',
  'خرداد',
  'تیر',
  'مرداد',
  'شهریور',
  'مهر',
  'آبان',
  'آذر',
  'دی',
  'بهمن',
  'اسفند',
];
export const GREGORIAN_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
/** Indexed by JS getUTCDay() (0 = Sunday). */
export const FA_WEEKDAYS = ['یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه', 'شنبه'];
const EN_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export type YMD = { y: number; m: number; d: number };

export function parseISODate(iso: string): YMD {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return { y: y!, m: m!, d: d! };
}

export function toISODate({ y, m, d }: YMD): string {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function isValidISODate(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const { y, m, d } = parseISODate(iso);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isoToJalali(iso: string): YMD {
  const { y, m, d } = parseISODate(iso);
  const j = toJalaali(y, m, d);
  return { y: j.jy, m: j.jm, d: j.jd };
}

export function jalaliToISO(j: YMD): string {
  const g = toGregorian(j.y, j.m, j.d);
  return toISODate({ y: g.gy, m: g.gm, d: g.gd });
}

/** Local calendar date (not UTC) as YYYY-MM-DD. */
export function todayISO(now: Date = new Date()): string {
  return toISODate({ y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() });
}

export function addDaysISO(iso: string, days: number): string {
  const { y, m, d } = parseISODate(iso);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return toISODate({ y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() });
}

function weekdayIndex(iso: string): number {
  const { y, m, d } = parseISODate(iso);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export type DateOpts = { year?: boolean; weekday?: boolean };

/** «۶ آبان ۱۴۰۵» (Jalali) or «Oct 28, 2026» (Gregorian), digits per settings. */
export function formatDate(iso: string, s: DisplaySettings, opts: DateOpts = {}): string {
  const withYear = opts.year ?? true;
  let out: string;
  if (s.calendar === 'jalali') {
    const j = isoToJalali(iso);
    out = `${j.d} ${JALALI_MONTHS[j.m - 1]}${withYear ? ` ${j.y}` : ''}`;
    if (opts.weekday) out = `${FA_WEEKDAYS[weekdayIndex(iso)]} ${out}`;
  } else {
    const g = parseISODate(iso);
    out = `${GREGORIAN_MONTHS[g.m - 1]} ${g.d}${withYear ? `, ${g.y}` : ''}`;
    if (opts.weekday) out = `${EN_WEEKDAYS[weekdayIndex(iso)]}, ${out}`;
  }
  return applyDigits(out, s);
}

/**
 * «۱ شهریور تا ۶ آبان ۱۴۰۵»: the start's year only when it differs from the end's. A one-day range, or one
 * without a start, is just the end date.
 */
export function formatDateRange(from: string | null | undefined, to: string, s: DisplaySettings): string {
  if (!from || from === to) return formatDate(to, s);
  const yearOf = (iso: string) => (s.calendar === 'jalali' ? isoToJalali(iso).y : parseISODate(iso).y);
  return `${formatDate(from, s, { year: yearOf(from) !== yearOf(to) })} تا ${formatDate(to, s)}`;
}

/** Month heading for pickers: «آبان ۱۴۰۵» / «Oct 2026». */
export function formatMonth(y: number, m: number, s: DisplaySettings): string {
  const label = s.calendar === 'jalali' ? `${JALALI_MONTHS[m - 1]} ${y}` : `${GREGORIAN_MONTHS[m - 1]} ${y}`;
  return applyDigits(label, s);
}

export function formatTime(date: Date, s: Pick<DisplaySettings, 'digits'>): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return applyDigits(`${hh}:${mm}`, s);
}

/** «۱ آبان ۱۴۰۵ · ۱۶:۴۰» from an ISO timestamp, in local time. */
export function formatDateTime(timestamp: string, s: DisplaySettings): string {
  const dt = new Date(timestamp);
  return `${formatDate(todayISO(dt), s)} · ${formatTime(dt, s)}`;
}

/** «امروز» / «دیروز» / «۵ آبان» (year only when it differs from today's). */
export function formatRelativeDay(iso: string, s: DisplaySettings, today: string = todayISO()): string {
  if (iso === today) return 'امروز';
  if (iso === addDaysISO(today, -1)) return 'دیروز';
  const sameYear =
    s.calendar === 'jalali'
      ? isoToJalali(iso).y === isoToJalali(today).y
      : parseISODate(iso).y === parseISODate(today).y;
  return formatDate(iso, s, { year: !sameYear });
}

/**
 * How long ago a timestamp was, in words: «همین حالا», «۵ دقیقه قبل», «۳ ساعت قبل», «دیروز», «۲۰ روز قبل»,
 * «۲ ماه قبل», «۱ سال قبل». Digits in the user's style.
 */
export function formatAgo(
  timestamp: string,
  s: Pick<DisplaySettings, 'digits'>,
  now: number = Date.now(),
): string {
  const minutes = Math.floor((now - Date.parse(timestamp)) / 60_000);
  const n = (v: number) => formatNumber(v, s);
  if (minutes < 1) return 'همین حالا';
  if (minutes < 60) return `${n(minutes)} دقیقه قبل`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${n(hours)} ساعت قبل`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'دیروز';
  if (days < 30) return `${n(days)} روز قبل`;
  if (days < 365) return `${n(Math.floor(days / 30))} ماه قبل`;
  return `${n(Math.floor(days / 365))} سال قبل`;
}

/**
 * Re-format an amount while the user types: digits in the user's style, thousands grouped, at most
 * the currency's decimals, and a trailing decimal point kept so typing «12.» still works.
 */
export function formatAmountTyping(
  raw: string,
  currency: string,
  s: Pick<DisplaySettings, 'digits'>,
): string {
  const unit = inputDecimals(currency);
  let latin = toLatinDigits(raw)
    .replace(/[٫\u066B]/g, '.')
    .replace(/[^\d.]/g, '');
  if (unit === 0) latin = latin.replace(/\./g, '');
  const [intRaw = '', ...rest] = latin.split('.');
  const hasPoint = unit > 0 && latin.includes('.');
  const frac = rest.join('').slice(0, unit);
  const int = intRaw.replace(/^0+(?=\d)/, '');
  if (!int && !hasPoint) return '';
  const body = group(int || '0', s) + (hasPoint ? DECIMAL[s.digits] + frac : '');
  return applyDigits(body, s);
}
