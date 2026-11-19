const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export const ZWNJ = '‌';
export const MINUS = '−';

export function toLatinDigits(input: string): string {
  return input.replace(/[۰-۹٠-٩]/g, (d) => {
    const fa = FA_DIGITS.indexOf(d);
    return String(fa >= 0 ? fa : AR_DIGITS.indexOf(d));
  });
}

export function toPersianDigits(input: string): string {
  return input.replace(/[0-9]/g, (d) => FA_DIGITS[Number(d)]!);
}

/**
 * Canonical form used for both indexing and querying search text:
 * Arabic ي/ى/ك → Persian ی/ک, Persian/Arabic digits → Latin, zero-width and
 * bidi control characters removed, Arabic diacritics removed, whitespace collapsed, lowercased.
 */
export function normalizeSearch(input: string): string {
  return toLatinDigits(input)
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[ً-ٰٟ]/g, '')
    .replace(/[​-‏‪-‮⁦-⁩﻿]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Digits-only phone form with Iranian +98/0098 prefixes folded to a leading 0. */
export function normalizePhone(input: string): string {
  let s = toLatinDigits(input).replace(/[\s\-().]/g, '');
  if (s.startsWith('+98')) s = `0${s.slice(3)}`;
  else if (s.startsWith('0098')) s = `0${s.slice(4)}`;
  return s;
}

/** 10–15 digits (e.g. 09121234567), or + and 8–15 digits for international numbers. */
export function isPhoneLike(input: string): boolean {
  return /^(\+\d{8,15}|\d{10,15})$/.test(normalizePhone(input));
}

/** Two-letter initials joined by ZWNJ so Persian letters render in isolated form (e.g. «ع‌ر»). */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return last ? `${first}${ZWNJ}${last}` : first;
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

/* ---------------------------------------------------------------- numbers in words */

const ONES = ['', 'یک', 'دو', 'سه', 'چهار', 'پنج', 'شش', 'هفت', 'هشت', 'نه'];
const TEENS = ['ده', 'یازده', 'دوازده', 'سیزده', 'چهارده', 'پانزده', 'شانزده', 'هفده', 'هجده', 'نوزده'];
const TENS = ['', '', 'بیست', 'سی', 'چهل', 'پنجاه', 'شصت', 'هفتاد', 'هشتاد', 'نود'];
const HUNDREDS = ['', 'صد', 'دویست', 'سیصد', 'چهارصد', 'پانصد', 'ششصد', 'هفتصد', 'هشتصد', 'نهصد'];
const SCALES = ['', 'هزار', 'میلیون', 'میلیارد', 'هزار میلیارد', 'میلیون میلیارد'];

/** 1–999 in words: «سیصد و چهل و پنج». */
function underThousand(n: number): string {
  const parts: string[] = [];
  const h = Math.floor(n / 100);
  const rest = n % 100;
  if (h) parts.push(HUNDREDS[h]!);
  if (rest >= 10 && rest < 20) parts.push(TEENS[rest - 10]!);
  else {
    if (rest >= 20) parts.push(TENS[Math.floor(rest / 10)]!);
    if (rest % 10) parts.push(ONES[rest % 10]!);
  }
  return parts.join(' و ');
}

/**
 * A whole number in Persian words, as written on a cheque: 31900000 → «سی و یک میلیون و نهصد هزار»,
 * 1500 → «هزار و پانصد». Negative numbers get «منفی»; past ten to the 18th the digits are returned.
 */
export function numberToWords(n: number): string {
  if (!Number.isSafeInteger(n)) return String(n);
  if (n === 0) return 'صفر';
  if (n < 0) return `منفی ${numberToWords(-n)}`;
  const groups: string[] = [];
  let rest = n;
  for (let scale = 0; rest > 0; scale++) {
    const g = rest % 1000;
    rest = Math.floor(rest / 1000);
    if (!g) continue;
    if (scale >= SCALES.length) return String(n);
    // «هزار», not «یک هزار»; the larger scales keep «یک»: «یک میلیون».
    const words = scale === 1 && g === 1 ? '' : underThousand(g);
    groups.unshift([words, SCALES[scale]].filter(Boolean).join(' '));
  }
  return groups.join(' و ');
}

/**
 * The number after an invoice number: its last run of digits plus one, keeping what comes before and after
 * it and its zero padding — «123» → «124», «KG-1405-0817» → «KG-1405-0818», «0099» → «0100». Persian digits
 * count as digits; the result uses Latin ones. Null when there is no digit to count up.
 */
export function nextNumber(last: string): string | null {
  const latin = toLatinDigits(last.trim());
  const m = /^(.*?)(\d+)(\D*)$/.exec(latin);
  if (!m) return null;
  const [, head, digits, tail] = m;
  const next = (BigInt(digits!) + 1n).toString().padStart(digits!.length, '0');
  return `${head}${next}${tail}`;
}
