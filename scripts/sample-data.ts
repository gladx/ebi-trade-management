/**
 * The two sample statements the app was designed from, as data: every deposit, havaleh and payout on them.
 * `bun run seed` loads them, and the tests check that the app reproduces the totals printed on the samples.
 * Dates are Jalali [month, day] of 1405; amounts are tomans, yuan are whole units.
 */
import { jalaliToISO } from '../src/shared/format';

export const SAMPLE_YEAR = 1405;
export const iso = (m: number, d: number) => jalaliToISO({ y: SAMPLE_YEAR, m, d });

type DepositRow = [month: number, day: number, trackingCode: string, tomans: number];
type HavalehRow = {
  m: number;
  d: number;
  /** Which amount the sample states; the other follows from the rate. */
  fixedSide: 'foreign' | 'toman';
  yuan: number;
  /** Tomans per yuan. */
  rate: number;
  tomans: number;
};
type PayoutRow = { m: number; d: number; supplier: string; yuan: number };

export type Sample = {
  customer: { code: string; name: string };
  from: string;
  to: string;
  deposits: DepositRow[];
  havalehs: HavalehRow[];
  payouts: PayoutRow[];
  /** Toman total the customer declared, when the sample reconciles against one. */
  declaredTomans: number | null;
  expected: {
    depositCount: number;
    depositTomans: number;
    havalehTomans: number;
    havalehYuan: number;
    payoutYuan: number;
    closingTomans: number;
    closingYuan: number;
    differenceTomans: number | null;
  };
};

/** «صورتحساب ریالی و حواله‌های یوانی»: 47 deposits, five havalehs of a fixed yuan amount. */
export const DAHMARDEH: Sample = {
  customer: { code: '101', name: 'آقایان دهمرده / نوری' },
  from: iso(7, 9),
  to: iso(8, 9),
  deposits: [
    [7, 9, '347904', 100_000_000],
    [7, 9, '27237', 200_000_000],
    [7, 13, '146742', 100_000_000],
    [7, 13, '11024', 50_000_000],
    [7, 14, '69449', 100_000_000],
    [7, 14, '89439', 150_000_000],
    [7, 14, '73798', 50_000_000],
    [7, 14, '067124', 80_000_000],
    [7, 14, '65784', 100_000_000],
    [7, 16, '781100', 40_000_000],
    [7, 16, '21389', 20_000_000],
    [7, 19, '88520', 100_000_000],
    [7, 20, '75586', 25_000_000],
    [7, 20, '16392', 100_000_000],
    [7, 20, '076901', 30_000_000],
    [7, 20, '60219', 50_000_000],
    [7, 20, '86299', 110_000_000],
    [7, 20, '33323', 25_000_000],
    [7, 20, '97098', 20_000_000],
    [7, 20, '135031', 30_000_000],
    [7, 21, '09376', 60_000_000],
    [7, 22, '208331', 30_000_000],
    [7, 22, '824356', 80_000_000],
    [7, 23, '276668', 20_000_000],
    [7, 23, '174090', 42_000_000],
    [7, 24, '971543', 20_000_000],
    [7, 25, '54414', 105_000_000],
    [7, 25, '77344', 20_000_000],
    [7, 25, '871843', 30_000_000],
    [7, 25, '14093', 15_000_000],
    [7, 26, '183694', 30_000_000],
    [7, 26, '93450', 40_000_000],
    [7, 27, '7226289', 60_000_000],
    [7, 28, '692050', 20_000_000],
    [7, 29, '806255', 125_000_000],
    [7, 29, '805797', 125_000_000],
    [7, 30, '319862', 50_000_000],
    [8, 1, '91862', 85_000_000],
    [8, 3, '648528', 50_000_000],
    [8, 6, '591749', 25_000_000],
    [8, 6, '24399', 9_450_000],
    [8, 6, '2923586', 30_000_000],
    [8, 6, '66281', 100_000_000],
    [8, 7, '07442', 40_000_000],
    [8, 7, '2992940', 130_000_000],
    [8, 7, '541386', 30_000_000],
    [8, 7, '841653', 15_000_000],
  ],
  havalehs: [
    { m: 7, d: 14, fixedSide: 'foreign', yuan: 20_000, rate: 41_200, tomans: 824_000_000 },
    { m: 7, d: 20, fixedSide: 'foreign', yuan: 20_000, rate: 40_250, tomans: 805_000_000 },
    { m: 7, d: 25, fixedSide: 'foreign', yuan: 10_000, rate: 40_700, tomans: 407_000_000 },
    { m: 7, d: 29, fixedSide: 'foreign', yuan: 10_000, rate: 40_720, tomans: 407_200_000 },
    { m: 8, d: 9, fixedSide: 'foreign', yuan: 10_000, rate: 41_780, tomans: 417_800_000 },
  ],
  payouts: [],
  declaredTomans: null,
  expected: {
    depositCount: 47,
    depositTomans: 2_866_450_000,
    havalehTomans: 2_861_000_000,
    havalehYuan: 70_000,
    payoutYuan: 0,
    closingTomans: 5_450_000,
    closingYuan: 70_000,
    differenceTomans: null,
  },
};

/** «صورتحساب و تسویه حواله‌های یوانی»: customer 740, havalehs of a fixed toman amount, payouts to shops. */
export const STAR: Sample = {
  customer: { code: '740', name: 'استار' },
  from: iso(8, 4),
  to: iso(8, 12),
  deposits: [
    [8, 4, '47014', 20_000_000],
    [8, 4, '67978', 100_000_000],
    [8, 4, '7914', 200_000_000],
    [8, 4, '67770', 70_000_000],
    [8, 4, '67710', 200_000_000],
    [8, 4, '4558', 75_000_000],
    [8, 4, '3313', 65_000_000],
    [8, 4, '91189', 270_000_000],
    [8, 5, '10300', 249_999_000],
    [8, 5, '13222', 250_000_000],
    [8, 5, '15420', 150_000_000],
    [8, 5, '16075', 100_000_000],
    [8, 5, '064157', 100_000_000],
    [8, 5, '23227', 300_000_000],
    [8, 6, '42888', 200_000_000],
    [8, 6, '43176', 200_000_000],
    [8, 6, '74811', 600_000],
    [8, 7, '00516', 300_000_000],
    [8, 7, '0083', 200_000_000],
    [8, 7, '94970', 100_000_000],
    [8, 7, '577729', 300_000_000],
    [8, 7, '45540', 100_000_000],
    [8, 7, '63231', 200_000_000],
    [8, 7, '2306', 200_000_000],
    [8, 10, '8280', 500_000_000],
    [8, 10, '8990', 500_000_000],
    [8, 10, '11420', 150_000_000],
    [8, 10, '3607', 50_000_000],
    [8, 10, '5446', 300_000_000],
    [8, 10, '2317', 200_000_000],
    [8, 11, '7908', 200_000_000],
    [8, 11, '5313', 100_000_000],
    [8, 12, '1433', 200_000_000],
    [8, 12, '58060', 100_000_000],
    [8, 12, '0067', 170_000_000],
    [8, 12, '0342', 15_000_000],
    [8, 12, '0714', 15_000_000],
  ],
  havalehs: [
    { m: 8, d: 4, fixedSide: 'toman', yuan: 100_000, rate: 41_500, tomans: 4_150_000_000 },
    // The sample drops the decimals of the yuan these two buy.
    { m: 8, d: 7, fixedSide: 'toman', yuan: 9_638, rate: 41_500, tomans: 400_000_000 },
    { m: 8, d: 10, fixedSide: 'toman', yuan: 60_386, rate: 41_400, tomans: 2_500_000_000 },
  ],
  payouts: [
    { m: 8, d: 5, supplier: 'شرکت کانگ', yuan: 50_000 },
    { m: 8, d: 8, supplier: 'شرکت کانگ', yuan: 75_800 },
    { m: 8, d: 11, supplier: 'مهران زردتشت', yuan: 34_600 },
  ],
  declaredTomans: 6_450_600_000,
  expected: {
    depositCount: 37,
    depositTomans: 6_450_599_000,
    havalehTomans: 7_050_000_000,
    havalehYuan: 170_024,
    payoutYuan: 160_400,
    closingTomans: -599_401_000,
    closingYuan: 9_624,
    differenceTomans: -1_000,
  },
};

export const SAMPLES = [DAHMARDEH, STAR];

/** Tomans → rials (how IRR is stored). */
export const rials = (tomans: number) => tomans * 10;
/** Whole yuan → minor units (fen). */
export const fen = (yuan: number) => yuan * 100;
