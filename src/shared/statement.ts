import { type Balances, computeBalances, type HavalehStatus, mergeBalances } from './balance';
import { BASE_CURRENCY, sortCurrencies } from './currencies';

/**
 * «صورتحساب»: what a customer deposited, the havalehs closed for them and what was paid to their
 * suppliers in a period, with the balance of each currency at its end. Pure: the server feeds it the
 * customer's live records and renders the result; the tests feed it the two sample statements.
 */

export type StatementDeposit = {
  id: number;
  occurredOn: string;
  currency: string;
  amountMinor: number;
  trackingCode: string | null;
};
export type StatementHavaleh = {
  id: number;
  occurredOn: string;
  currency: string;
  status: HavalehStatus;
  amountMinor: number;
  rateRials: number | null;
  baseAmountMinor: number;
};
export type StatementPayout = {
  id: number;
  occurredOn: string;
  currency: string;
  amountMinor: number;
  supplierName: string;
  invoiceNumber: string | null;
};

export type StatementInput = {
  /** First day of the period; null = from the first record. */
  from: string | null;
  to: string;
  deposits: readonly StatementDeposit[];
  havalehs: readonly StatementHavaleh[];
  payouts: readonly StatementPayout[];
  /** The toman total the customer says they deposited in the period (rials), to reconcile against. */
  declaredTotalMinor?: number | null;
};

export type StatementCurrency = {
  currency: string;
  opening: number;
  /** Bought by the period's closed havalehs. */
  havalehs: number;
  /** Cash received in this currency. */
  cash: number;
  payouts: number;
  closing: number;
};

export type StatementResult = {
  from: string | null;
  to: string;
  /** Balances before the period (all zero when `from` is null). */
  opening: Balances;
  closing: Balances;
  /** Toman deposits of the period, oldest first, with their running total. */
  deposits: (StatementDeposit & { runningMinor: number })[];
  /** The same deposits per day: how many, and their sum (rials). */
  daily: { date: string; count: number; minor: number }[];
  /** Cash received in a foreign currency in the period. */
  cashReceipts: StatementDeposit[];
  /** Havalehs closed in the period, oldest first. */
  havalehs: StatementHavaleh[];
  payouts: StatementPayout[];
  depositCount: number;
  depositTotalMinor: number;
  /** Toman value of the period's havalehs (rials). */
  havalehBaseMinor: number;
  /** One row per foreign currency the customer has anything in. */
  currencies: StatementCurrency[];
  declaredTotalMinor: number | null;
  /** Recorded − declared; null without a declared total, 0 when they agree. */
  differenceMinor: number | null;
};

const byDate = <T extends { occurredOn: string; id: number }>(a: T, b: T) =>
  a.occurredOn < b.occurredOn ? -1 : a.occurredOn > b.occurredOn ? 1 : a.id - b.id;

const sum = (list: readonly { amountMinor: number }[]) => list.reduce((s, r) => s + r.amountMinor, 0);

export function buildStatement(input: StatementInput): StatementResult {
  const { from, to } = input;
  const before = <T extends { occurredOn: string }>(r: T) => from !== null && r.occurredOn < from;
  const inside = <T extends { occurredOn: string }>(r: T) =>
    (from === null || r.occurredOn >= from) && r.occurredOn <= to;

  const closed = input.havalehs.filter((h) => h.status === 'closed');
  const opening = computeBalances(
    input.deposits.filter(before),
    closed.filter(before),
    input.payouts.filter(before),
  );
  const deposits = input.deposits.filter(inside).sort(byDate);
  const havalehs = closed.filter(inside).sort(byDate);
  const payouts = input.payouts.filter(inside).sort(byDate);
  const closing = mergeBalances(opening, computeBalances(deposits, havalehs, payouts));

  const tomanDeposits = deposits.filter((d) => d.currency === BASE_CURRENCY);
  const cashReceipts = deposits.filter((d) => d.currency !== BASE_CURRENCY);
  let running = 0;
  const withRunning = tomanDeposits.map((d) => {
    running += d.amountMinor;
    return { ...d, runningMinor: running };
  });

  const foreign = sortCurrencies([
    ...new Set([
      ...Object.keys(opening),
      ...havalehs.map((h) => h.currency),
      ...cashReceipts.map((d) => d.currency),
      ...payouts.map((p) => p.currency),
    ]),
  ]).filter((c) => c !== BASE_CURRENCY);
  const of = <T extends { currency: string }>(list: readonly T[], c: string) =>
    list.filter((r) => r.currency === c);

  const depositTotalMinor = sum(tomanDeposits);
  const declared = input.declaredTotalMinor ?? null;
  return {
    from,
    to,
    opening,
    closing,
    deposits: withRunning,
    daily: perDay(tomanDeposits),
    cashReceipts,
    havalehs,
    payouts,
    depositCount: tomanDeposits.length,
    depositTotalMinor,
    havalehBaseMinor: havalehs.reduce((s, h) => s + h.baseAmountMinor, 0),
    currencies: foreign.map((c) => ({
      currency: c,
      opening: opening[c] ?? 0,
      havalehs: sum(of(havalehs, c)),
      cash: sum(of(cashReceipts, c)),
      payouts: sum(of(payouts, c)),
      closing: closing[c] ?? 0,
    })),
    declaredTotalMinor: declared,
    differenceMinor: declared === null ? null : depositTotalMinor - declared,
  };
}

function perDay(list: readonly StatementDeposit[]) {
  const days = new Map<string, { date: string; count: number; minor: number }>();
  for (const d of list) {
    const day = days.get(d.occurredOn) ?? { date: d.occurredOn, count: 0, minor: 0 };
    day.count += 1;
    day.minor += d.amountMinor;
    days.set(d.occurredOn, day);
  }
  return [...days.values()];
}

const ORDINALS = ['اول', 'دوم', 'سوم', 'چهارم', 'پنجم', 'ششم', 'هفتم', 'هشتم', 'نهم', 'دهم'];

/** «حواله اول», «حواله دوم»… then «حواله ۱۱». */
export function havalehOrdinal(index: number): string {
  return `حواله ${ORDINALS[index] ?? String(index + 1)}`;
}

/** «پنج حواله», «سه حواله», «۱۲ حواله»: the count in words up to ten. */
export function countWord(n: number): string {
  const words = ['', 'یک', 'دو', 'سه', 'چهار', 'پنج', 'شش', 'هفت', 'هشت', 'نه', 'ده'];
  return words[n] ?? String(n);
}
