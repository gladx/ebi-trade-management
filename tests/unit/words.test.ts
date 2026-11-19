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
