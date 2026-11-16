/**
 * Writes one sample statement's customer, deposits, havalehs, payouts and suppliers into a database.
 * Used by `bun run seed` and by the API tests, which then ask the server for the statement.
 */
import { eq } from 'drizzle-orm';

import type { DB } from '../src/server/db';
import { customers, deposits, havalehs, payouts, suppliers } from '../src/server/db/schema';
import { normalizeSearch } from '../src/shared/text';
import { fen, iso, rials, type Sample } from './sample-data';

/** The samples are old records: recorded on their own day, past any short edit window. */
const recordedOn = (day: string) => `${day}T08:00:00.000Z`;

export function loadSample(db: DB, sample: Sample, createdBy: number): number {
  return db.transaction((tx) => {
    const customer = tx
      .insert(customers)
      .values({
        ...sample.customer,
        searchText: normalizeSearch(`${sample.customer.code} ${sample.customer.name}`),
        createdBy,
      })
      .returning()
      .get();
    for (const [m, d, trackingCode, tomans] of sample.deposits) {
      tx.insert(deposits)
        .values({
          customerId: customer.id,
          occurredOn: iso(m, d),
          createdAt: recordedOn(iso(m, d)),
          currency: 'IRR',
          amountMinor: rials(tomans),
          trackingCode,
          createdBy,
        })
        .run();
    }
    sample.havalehs.forEach((h, i) => {
      tx.insert(havalehs)
        .values({
          customerId: customer.id,
          seq: i + 1,
          occurredOn: iso(h.m, h.d),
          createdAt: recordedOn(iso(h.m, h.d)),
          currency: 'CNY',
          status: 'closed',
          fixedSide: h.fixedSide,
          amountMinor: fen(h.yuan),
          rateRials: rials(h.rate),
          baseAmountMinor: rials(h.tomans),
          createdBy,
        })
        .run();
    });
    for (const p of sample.payouts) {
      const supplier =
        tx.select().from(suppliers).where(eq(suppliers.name, p.supplier)).get() ??
        tx.insert(suppliers).values({ name: p.supplier, createdBy }).returning().get();
      tx.insert(payouts)
        .values({
          customerId: customer.id,
          supplierId: supplier.id,
          occurredOn: iso(p.m, p.d),
          createdAt: recordedOn(iso(p.m, p.d)),
          currency: 'CNY',
          amountMinor: fen(p.yuan),
          createdBy,
        })
        .run();
    }
    return customer.id;
  });
}
