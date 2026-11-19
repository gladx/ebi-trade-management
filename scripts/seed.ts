/**
 * Loads the two sample statements into the database, with three demo users, so the app can be tried:
 *
 *   bun run seed            refuses when the database already has users
 *   bun run seed --reset    DELETES the database file first
 *
 * Demo sign-ins (development only; change or disable them before real use):
 *   sysadmin   / trade-demo-1234   «مدیر سیستم»: everything, defines users and roles, hidden from the others
 *   modir      / trade-demo-1234   «مدیر»: the whole business, sees the users
 *   hesabdar   / trade-demo-1234   «حسابدار»: records and reports; changes a record up to 10 days after recording
 *   bazbin     / trade-demo-1234   «مشاهده‌گر»: read-only
 */
import { existsSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

import { and, count, eq } from 'drizzle-orm';

import { openDb } from '../src/server/db';
import { invoices, payouts, roles, settings, suppliers, users } from '../src/server/db/schema';
import { createUser } from '../src/server/setup';
import { BRAND_NAME } from '../src/shared/copy';
import { fen, iso, SAMPLES, STAR } from './sample-data';
import { loadSample } from './seed-samples';

const DEMO_PASSWORD = 'trade-demo-1234';
const path = resolve(process.env.DATABASE_PATH ?? 'data/trade.db');

if (process.argv.includes('--reset')) {
  for (const file of [path, `${path}-wal`, `${path}-shm`]) if (existsSync(file)) rmSync(file);
}

const db = openDb(path);
if ((db.select({ n: count() }).from(users).get()?.n ?? 0) > 0) {
  console.error(`${path} already has users. Run «bun run seed --reset» to delete it and start over.`);
  process.exit(1);
}

const roleId = (name: string) => db.select().from(roles).where(eq(roles.name, name)).get()!.id;
const admin = await createUser(db, { name: 'مدیر فنی', username: 'sysadmin', password: DEMO_PASSWORD });
await createUser(db, {
  name: 'صاحب کسب‌وکار',
  username: 'modir',
  password: DEMO_PASSWORD,
  roleId: roleId('مدیر'),
});
await createUser(db, {
  name: 'مریم حسابدار',
  username: 'hesabdar',
  password: DEMO_PASSWORD,
  roleId: roleId('حسابدار'),
});
await createUser(db, {
  name: 'رضا بازبین',
  username: 'bazbin',
  password: DEMO_PASSWORD,
  roleId: roleId('مشاهده‌گر'),
});
db.update(settings).set({ orgName: BRAND_NAME }).where(eq(settings.id, 1)).run();

for (const sample of SAMPLES) loadSample(db, sample, admin.id);

// The two payments to «شرکت کانگ» on the Star statement add up to one invoice of 125,800 yuan.
const kang = db.select().from(suppliers).where(eq(suppliers.name, 'شرکت کانگ')).get()!;
const starPayout = db.select().from(payouts).where(eq(payouts.supplierId, kang.id)).get()!;
const invoice = db
  .insert(invoices)
  .values({
    customerId: starPayout.customerId,
    supplierId: kang.id,
    number: 'KG-1405-0817',
    issuedOn: iso(8, 4),
    currency: 'CNY',
    amountMinor: fen(125_800),
    note: 'لوازم الکترونیکی، دو محموله',
    createdBy: admin.id,
  })
  .returning()
  .get();
db.update(payouts)
  .set({ invoiceId: invoice.id })
  .where(and(eq(payouts.customerId, starPayout.customerId), eq(payouts.supplierId, kang.id)))
  .run();

console.info(
  `Seeded ${path}: ${SAMPLES.length} customers, statement period of «${STAR.customer.name}» ${STAR.from} → ${STAR.to}.`,
);
console.info('Sign in as sysadmin, modir, hesabdar or bazbin; the demo password is in scripts/seed.ts.');
