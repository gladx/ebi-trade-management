import { BASE_CURRENCY, currencyInfo, sortCurrencies } from './currencies';

/**
 * What a customer has with us, per currency. Never stored: always the sum of live records.
 *
 *   toman   = toman deposits − the toman value of closed havalehs
 *   foreign = closed havalehs in it + cash received in it − payouts to suppliers
 *
 * Positive = the customer's credit with us (deposited more than was spent); negative = they owe.
 */
export type Balances = Record<string, number>;

export type HavalehStatus = 'open' | 'closed';
/** Which amount was typed; the other one follows from the rate. */
export type FixedSide = 'foreign' | 'toman';

export type BalanceDeposit = { currency: string; amountMinor: number };
export type BalanceHavaleh = {
  currency: string;
  status: HavalehStatus;
  amountMinor: number;
  baseAmountMinor: number;
};
export type BalancePayout = { currency: string; amountMinor: number };

function add(b: Balances, currency: string, minor: number) {
  if (minor !== 0) b[currency] = (b[currency] ?? 0) + minor;
}

export function computeBalances(
  deposits: readonly BalanceDeposit[],
  havalehs: readonly BalanceHavaleh[],
  payouts: readonly BalancePayout[],
): Balances {
  const b: Balances = {};
  for (const d of deposits) add(b, d.currency, d.amountMinor);
  for (const h of havalehs) {
    if (h.status !== 'closed') continue;
    add(b, BASE_CURRENCY, -h.baseAmountMinor);
    add(b, h.currency, h.amountMinor);
  }
  for (const p of payouts) add(b, p.currency, -p.amountMinor);
  return b;
}

export function mergeBalances(...list: Balances[]): Balances {
  const out: Balances = {};
  for (const b of list) for (const [c, v] of Object.entries(b)) add(out, c, v);
  return out;
}

/** Balances as rows in display order (toman first), zeros left out. */
export function balanceRows(b: Balances): { currency: string; minor: number }[] {
  return sortCurrencies(Object.keys(b))
    .filter((c) => b[c] !== 0)
    .map((c) => ({ currency: c, minor: b[c]! }));
}

/* ---------------------------------------------------------------- havaleh arithmetic */

const scaleOf = (currency: string) => 10 ** (currencyInfo(currency)?.minorUnit ?? 2);

/**
 * Toman value (in rials) of a foreign amount at a rate. `rateRials` is rials per one unit of the currency;
 * the result is rounded to whole tomans.
 */
export function havalehBase(amountMinor: number, rateRials: number, currency: string): number {
  const rials = (amountMinor * rateRials) / scaleOf(currency);
  return Math.round(rials / 10) * 10;
}

/** Foreign amount bought with a toman total at a rate, rounded down to the currency's minor unit. */
export function havalehAmount(baseAmountMinor: number, rateRials: number, currency: string): number {
  if (rateRials <= 0) return 0;
  return Math.floor((baseAmountMinor * scaleOf(currency)) / rateRials);
}

/** The side that follows from the typed one (a suggestion: the form lets it be changed). */
export function havalehCounterpart(
  fixedSide: FixedSide,
  typedMinor: number,
  rateRials: number,
  currency: string,
): number {
  return fixedSide === 'foreign'
    ? havalehBase(typedMinor, rateRials, currency)
    : havalehAmount(typedMinor, rateRials, currency);
}

/* ---------------------------------------------------------------- invoices */

export type InvoiceStatus = 'unpaid' | 'partial' | 'paid';

export function invoiceStatus(amountMinor: number, paidMinor: number): InvoiceStatus {
  if (paidMinor <= 0) return 'unpaid';
  return paidMinor >= amountMinor ? 'paid' : 'partial';
}

export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  unpaid: 'پرداخت‌نشده',
  partial: 'پرداخت بخشی',
  paid: 'تسویه',
};

export const HAVALEH_STATUS_LABELS: Record<HavalehStatus, string> = {
  open: 'باز',
  closed: 'بسته شد',
};
