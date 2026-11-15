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
