import { describe, expect, test } from 'bun:test';

import { amountInWords } from '../../src/shared/format';
import { numberToWords } from '../../src/shared/text';

describe('numbers in words', () => {
  test.each([
    [0, 'صفر'],
    [7, 'هفت'],
    [10, 'ده'],
    [15, 'پانزده'],
    [20, 'بیست'],
    [45, 'چهل و پنج'],
    [100, 'صد'],
    [105, 'صد و پنج'],
    [512, 'پانصد و دوازده'],
    [1000, 'هزار'],
    [1500, 'هزار و پانصد'],
    [2001, 'دو هزار و یک'],
    [41_500, 'چهل و یک هزار و پانصد'],
    [1_000_000, 'یک میلیون'],
    [31_900_000, 'سی و یک میلیون و نهصد هزار'],
    [2_866_450_000, 'دو میلیارد و هشتصد و شصت و شش میلیون و چهارصد و پنجاه هزار'],
    [1_000_000_000_000, 'یک هزار میلیارد'],
    [-1000, 'منفی هزار'],
  ])('%d', (n, words) => {
    expect(numberToWords(n)).toBe(words);
  });

  test('amounts read in tomans, or the currency with its fraction', () => {
    expect(amountInWords(319_000_000, 'IRR')).toBe('سی و یک میلیون و نهصد هزار تومان');
    expect(amountInWords(963_855, 'CNY')).toBe('نه هزار و ششصد و سی و هشت یوان و پنجاه و پنج صدم');
    expect(amountInWords(5, 'CNY')).toBe('صفر یوان و پنج صدم');
    expect(amountInWords(10_000, 'USD')).toBe('صد دلار');
  });
});

import { nextNumber } from '../../src/shared/text';

describe('the next invoice number', () => {
  test.each([
    ['123', '124'],
    ['۱۲۳', '124'],
    ['KG-1405-0817', 'KG-1405-0818'],
    ['0099', '0100'],
    ['999', '1000'],
    ['INV-7/A', 'INV-8/A'],
    ['PI-2231', 'PI-2232'],
  ])('%s → %s', (last, next) => {
    expect(nextNumber(last)).toBe(next);
  });

  test('nothing to count up', () => {
    expect(nextNumber('بدون شماره')).toBeNull();
    expect(nextNumber('')).toBeNull();
  });
});

import { formatAgo } from '../../src/shared/format';

describe('how long ago', () => {
  const now = Date.parse('2026-11-19T12:00:00Z');
  const ago = (ms: number) => formatAgo(new Date(now - ms).toISOString(), { digits: 'latin' }, now);
  const MIN = 60_000;
  test.each([
    [10_000, 'همین حالا'],
    [5 * MIN, '5 دقیقه قبل'],
    [3 * 60 * MIN, '3 ساعت قبل'],
    [26 * 60 * MIN, 'دیروز'],
    [20 * 24 * 60 * MIN, '20 روز قبل'],
    [65 * 24 * 60 * MIN, '2 ماه قبل'],
    [400 * 24 * 60 * MIN, '1 سال قبل'],
  ])('%d ms', (ms, words) => {
    expect(ago(ms)).toBe(words);
  });
});
