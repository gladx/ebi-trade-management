import { describe, expect, test } from 'bun:test';

import { fen, iso, rials, type Sample, SAMPLES, STAR } from '../../scripts/sample-data';
import {
  computeBalances,
  havalehAmount,
  havalehBase,
  havalehCounterpart,
  invoiceStatus,
} from '../../src/shared/balance';
import { buildStatement, havalehOrdinal, type StatementInput } from '../../src/shared/statement';

/** A sample as the records the server would load for its customer. */
function inputOf(s: Sample): StatementInput {
  return {
    from: s.from,
    to: s.to,
    declaredTotalMinor: s.declaredTomans === null ? null : rials(s.declaredTomans),
    deposits: s.deposits.map(([m, d, trackingCode, tomans], i) => ({
      id: i + 1,
      occurredOn: iso(m, d),
      currency: 'IRR',
      amountMinor: rials(tomans),
      trackingCode,
    })),
    havalehs: s.havalehs.map((h, i) => ({
      id: i + 1,
      occurredOn: iso(h.m, h.d),
      currency: 'CNY',
      status: 'closed' as const,
      amountMinor: fen(h.yuan),
      rateRials: rials(h.rate),
      baseAmountMinor: rials(h.tomans),
    })),
    payouts: s.payouts.map((p, i) => ({
      id: i + 1,
      occurredOn: iso(p.m, p.d),
      currency: 'CNY',
      amountMinor: fen(p.yuan),
      supplierName: p.supplier,
      invoiceNumber: null,
    })),
  };
}

describe('the sample statements', () => {
  for (const sample of SAMPLES) {
    test(`«${sample.customer.name}» reproduces the printed totals`, () => {
      const st = buildStatement(inputOf(sample));
      const e = sample.expected;
      expect(st.depositCount).toBe(e.depositCount);
      expect(st.depositTotalMinor).toBe(rials(e.depositTomans));
      expect(st.deposits.at(-1)?.runningMinor).toBe(rials(e.depositTomans));
      expect(st.havalehBaseMinor).toBe(rials(e.havalehTomans));
      expect(st.closing.IRR ?? 0).toBe(rials(e.closingTomans));
      const cny = st.currencies.find((c) => c.currency === 'CNY')!;
      expect(cny.havalehs).toBe(fen(e.havalehYuan));
      expect(cny.payouts).toBe(fen(e.payoutYuan));
      expect(cny.closing).toBe(fen(e.closingYuan));
      expect(st.differenceMinor).toBe(e.differenceTomans === null ? null : rials(e.differenceTomans));
    });
  }

  test('every havaleh of the samples is its amount times its rate, to the toman or the yuan', () => {
    for (const sample of SAMPLES) {
      for (const h of sample.havalehs) {
        if (h.fixedSide === 'foreign') {
          expect(havalehBase(fen(h.yuan), rials(h.rate), 'CNY')).toBe(rials(h.tomans));
        } else {
          // The typed tomans buy at least the yuan the sample states, and less than one yuan more.
          const bought = havalehAmount(rials(h.tomans), rials(h.rate), 'CNY');
          expect(Math.floor(bought / 100)).toBe(h.yuan);
        }
      }
    }
  });
});

describe('statement periods', () => {
  const star = inputOf(STAR);

  test('records before the period become the opening balance', () => {
    const st = buildStatement({ ...star, from: iso(8, 7) });
    // 17 deposits and the first havaleh fall before 1405/08/07.
    expect(st.depositCount).toBe(20);
    expect(st.opening.IRR).toBe(rials(2_550_599_000 - 4_150_000_000));
    expect(st.opening.CNY).toBe(fen(100_000 - 50_000));
    expect(st.closing.IRR).toBe(rials(STAR.expected.closingTomans));
    expect(st.closing.CNY).toBe(fen(STAR.expected.closingYuan));
  });

  test('records after the period are left out', () => {
    const st = buildStatement({ ...star, to: iso(8, 6) });
    expect(st.depositCount).toBe(17);
    expect(st.havalehs).toHaveLength(1);
    expect(st.payouts).toHaveLength(1);
  });

  test('open havalehs never count', () => {
    const havalehs = star.havalehs.map((h, i) => (i === 0 ? { ...h, status: 'open' as const } : h));
    const st = buildStatement({ ...star, havalehs });
    expect(st.havalehs).toHaveLength(2);
    expect(st.havalehBaseMinor).toBe(rials(2_900_000_000));
  });

  test('cash received in a foreign currency adds to that currency, not to the tomans', () => {
    const st = buildStatement({
      ...star,
      deposits: [
        ...star.deposits,
        { id: 999, occurredOn: iso(8, 6), currency: 'CNY', amountMinor: fen(1_000), trackingCode: null },
      ],
    });
    expect(st.depositTotalMinor).toBe(rials(STAR.expected.depositTomans));
    expect(st.cashReceipts).toHaveLength(1);
    expect(st.closing.CNY).toBe(fen(STAR.expected.closingYuan + 1_000));
  });

  test('a declared total equal to the deposits reconciles to zero', () => {
    const st = buildStatement({ ...star, declaredTotalMinor: rials(STAR.expected.depositTomans) });
    expect(st.differenceMinor).toBe(0);
  });
});

describe('balances and havaleh arithmetic', () => {
  test('a customer balance is deposits minus closed havalehs, and havalehs minus payouts', () => {
    const b = computeBalances(
      [{ currency: 'IRR', amountMinor: rials(1_000_000) }],
      [
        { currency: 'CNY', status: 'closed', amountMinor: fen(20), baseAmountMinor: rials(820_000) },
        { currency: 'CNY', status: 'open', amountMinor: fen(5), baseAmountMinor: rials(205_000) },
      ],
      [{ currency: 'CNY', amountMinor: fen(12) }],
    );
    expect(b).toEqual({ IRR: rials(180_000), CNY: fen(8) });
  });

  test('the counterpart follows the typed side', () => {
    expect(havalehCounterpart('foreign', fen(20_000), rials(41_200), 'CNY')).toBe(rials(824_000_000));
    expect(havalehCounterpart('toman', rials(4_150_000_000), rials(41_500), 'CNY')).toBe(fen(100_000));
    // 400,000,000 / 41,500 = 9,638.55 yuan
    expect(havalehCounterpart('toman', rials(400_000_000), rials(41_500), 'CNY')).toBe(963_855);
    expect(havalehAmount(rials(1), 0, 'CNY')).toBe(0);
  });

  test('invoice status', () => {
    expect(invoiceStatus(100, 0)).toBe('unpaid');
    expect(invoiceStatus(100, 40)).toBe('partial');
    expect(invoiceStatus(100, 100)).toBe('paid');
    expect(invoiceStatus(100, 130)).toBe('paid');
  });

  test('ordinals', () => {
    expect(havalehOrdinal(0)).toBe('حواله اول');
    expect(havalehOrdinal(4)).toBe('حواله پنجم');
    expect(havalehOrdinal(10)).toBe('حواله 11');
  });
});
