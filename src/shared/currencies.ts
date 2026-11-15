import { CURRENCY_DATA } from './currency-data';

export type CurrencyInfo = {
  /** ISO 4217 code amounts are stored under. */
  code: string;
  nameFa: string;
  /** Name used inside Persian sentences: «۸۰۰ یوان». */
  shortFa: string;
  symbol: string;
  /** Minor units as stored (IRR: 0, amounts are rials). */
  minorUnit: number;
};

/**
 * The rial is stored in rials but entered and shown in tomans (1 toman = 10 rials), so its Persian names
 * say «تومان». Everything that formats or parses an amount goes through format.ts, which does the scaling.
 */
const OVERRIDES: Record<string, Partial<CurrencyInfo>> = {
  IRR: { nameFa: 'تومان', shortFa: 'تومان', symbol: 'ت' },
  CNY: { shortFa: 'یوان' },
  AED: { shortFa: 'درهم' },
  USD: { shortFa: 'دلار' },
  EUR: { shortFa: 'یورو' },
};

/** The currency customers pay in and every havaleh is priced in. */
export const BASE_CURRENCY = 'IRR';
/** Rials per toman. */
export const RIALS_PER_TOMAN = 10;

const cache = new Map<string, CurrencyInfo>();

export function currencyInfo(code: string): CurrencyInfo | undefined {
  const hit = cache.get(code);
  if (hit) return hit;
  const row = CURRENCY_DATA[code];
  if (!row) return undefined;
  const info = {
    code,
    nameFa: row[0],
    shortFa: row[1],
    symbol: row[2],
    minorUnit: row[3],
    ...OVERRIDES[code],
  };
  cache.set(code, info);
  return info;
}

/** The toman's code on screen: amounts are stored as IRR (rials) but shown in tomans. */
export const TOMAN_CODE = 'IRT';

/** What follows an amount on screen: the ISO code, or «IRT» for IRR. */
export function currencyLabel(code: string): string {
  return code === BASE_CURRENCY ? TOMAN_CODE : code;
}

/** «CNY · یوان چین», «IRT · تومان». */
export function currencyTitle(code: string): string {
  return `${currencyLabel(code)} · ${currencyInfo(code)?.nameFa ?? ''}`;
}

/** «یوان», «درهم», «تومان»: the short Persian name, or the code when unknown. */
export function currencyName(code: string): string {
  return currencyInfo(code)?.shortFa ?? code;
}

const FLAG_BASE = 0x1f1e6 - 'A'.charCodeAt(0);
const flag = (region: string) =>
  String.fromCodePoint(...[...region].map((ch) => FLAG_BASE + ch.charCodeAt(0)));

/** The flag of the country an ISO code belongs to (EUR is the EU), or its symbol. */
export function currencyIcon(code: string): string {
  if (code === 'EUR') return flag('EU');
  if (!(code in CURRENCY_DATA) || code.startsWith('X')) return currencyInfo(code)?.symbol ?? '¤';
  return flag(code.slice(0, 2));
}

export function isKnownCurrency(code: string): boolean {
  return code in CURRENCY_DATA;
}

/** A currency a havaleh can buy: any known code but the toman. */
export function isForeignCurrency(code: string): boolean {
  return isKnownCurrency(code) && code !== BASE_CURRENCY;
}

export function allCurrencies(): CurrencyInfo[] {
  return Object.keys(CURRENCY_DATA).map((c) => currencyInfo(c)!);
}

/** Havaleh currencies a new organisation starts with (Settings → «ارزهای فعال»). */
export const DEFAULT_CURRENCIES = ['CNY', 'AED', 'USD'];

/** The active currencies in their order, then any of `also` (a record's own currency) not among them. */
export function currencyChoices(active: readonly string[], also: readonly string[] = []): string[] {
  return [...new Set([...active, ...also])];
}

/** Toman first, then the others in code order: the order balances are listed in. */
export function sortCurrencies(codes: readonly string[]): string[] {
  return [...codes].sort((a, b) =>
    a === BASE_CURRENCY ? -1 : b === BASE_CURRENCY ? 1 : a.localeCompare(b),
  );
}
