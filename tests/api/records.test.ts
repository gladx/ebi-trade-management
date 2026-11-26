import { describe, expect, test } from 'bun:test';

import { and, eq } from 'drizzle-orm';

import { activityLog, customers, deposits } from '../../src/server/db/schema';
import { addDaysISO, todayISO } from '../../src/shared/format';
import { admin, member, startTestServer } from './harness';

const today = todayISO();
const rials = (tomans: number) => tomans * 10;
const fen = (yuan: number) => yuan * 100;

/** A tiny valid PNG header: the server reads the type from the bytes. */
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const upload = (name: string, bytes: Uint8Array, type = 'image/png') => {
  const form = new FormData();
  form.append('file', new File([bytes as BlobPart], name, { type }));
  return form;
};

describe('customers and suppliers', () => {
  const t = startTestServer();

  test('a customer has a unique code and is disabled, never deleted', async () => {
    const c = await admin(t);
    const made = await c.post('/api/customers', { code: '۷۴۰', name: 'استار', phone: '0912' });
    expect(made.status).toBe(201);
    expect(made.data.customer.code).toBe('740');
    const dup = await c.post('/api/customers', { code: '740', name: 'دیگری' });
    expect(dup.status).toBe(400);
    expect(dup.data.error.fields.code).toBeDefined();
    expect((await c.post('/api/customers', { code: '', name: '' })).status).toBe(400);

    const id = made.data.customer.id;
    const off = await c.patch(`/api/customers/${id}`, { disabled: true });
    expect(off.data.customer.disabledAt).toBeTruthy();
    // New records are refused for a disabled customer.
    const dep = await c.post('/api/deposits', {
      customerId: id,
      occurredOn: today,
      amountMinor: rials(1000),
    });
    expect(dep.status).toBe(409);
    expect(dep.data.error.code).toBe('CUSTOMER_DISABLED');
    expect(() => t.db.delete(customers).where(eq(customers.id, id)).run()).toThrow();
    const on = await c.patch(`/api/customers/${id}`, { disabled: false, name: 'استار تجارت' });
    expect(on.data.customer.disabledAt).toBeNull();
    expect(on.data.customer.name).toBe('استار تجارت');
  });

  test('the lookup lists names for pickers', async () => {
    const c = await admin(t);
    await c.post('/api/suppliers', { name: 'شرکت کانگ' });
    const lookup = (await c.get('/api/lookup')).data;
    expect(lookup.customers.some((x: any) => x.code === '740')).toBe(true);
    expect(lookup.suppliers.map((s: any) => s.name)).toContain('شرکت کانگ');
  });
});

describe('deposits', () => {
  const t = startTestServer();

  test('create, edit, delete and restore, each with a line in the activity log', async () => {
    const c = await admin(t, 'ثبت‌کننده');
    const customer = (await c.post('/api/customers', { code: 'D1', name: 'مشتری واریزی' })).data.customer;
    const body = {
      customerId: customer.id,
      occurredOn: today,
      amountMinor: rials(100_000_000),
      trackingCode: '067124',
    };
    const made = await c.post('/api/deposits', body);
    expect(made.status).toBe(201);
    const dep = made.data.deposit;
    expect(dep.currency).toBe('IRR');
    expect(dep.trackingCode).toBe('067124');
    expect(dep.customerName).toBe('مشتری واریزی');
    // Recorded by a technical manager: named by the role, never by name.
    expect(dep.createdByName).toBe('مدیر سیستم');

    const edited = await c.patch(`/api/deposits/${dep.id}`, { ...body, amountMinor: rials(120_000_000) });
    expect(edited.data.deposit.amountMinor).toBe(rials(120_000_000));
    // Saving the same values again changes nothing and logs nothing.
    await c.patch(`/api/deposits/${dep.id}`, { ...body, amountMinor: rials(120_000_000) });

    expect((await c.del(`/api/deposits/${dep.id}`)).status).toBe(204);
    expect((await c.get(`/api/deposits?customerId=${customer.id}`)).data.items).toHaveLength(0);
    expect((await c.get(`/api/deposits?customerId=${customer.id}&deleted=1`)).data.items).toHaveLength(1);
    const blocked = await c.patch(`/api/deposits/${dep.id}`, body);
    expect(blocked.status).toBe(409);
    expect((await c.post(`/api/deposits/${dep.id}/restore`)).data.deposit.deletedAt).toBeNull();

    const log = t.db
      .select()
      .from(activityLog)
      .where(and(eq(activityLog.entity, 'deposit'), eq(activityLog.entityId, dep.id)))
      .all();
    expect(log.map((l) => l.action)).toEqual(['create', 'update', 'delete', 'restore']);
    expect(log.every((l) => l.userId === c.userId)).toBe(true);
    expect(log[1]!.changes).toEqual([{ label: 'مبلغ', from: '100,000,000 IRT', to: '120,000,000 IRT' }]);
    expect(log[0]!.summary).toContain('مشتری واریزی');
  });

  test('toman amounts are whole tomans; amounts are positive; the date is real', async () => {
    const c = await admin(t);
    const customer = (await c.post('/api/customers', { code: 'D2', name: 'اعتبارسنجی' })).data.customer;
    const base = { customerId: customer.id, occurredOn: today };
    expect((await c.post('/api/deposits', { ...base, amountMinor: 15 })).status).toBe(400);
    expect((await c.post('/api/deposits', { ...base, amountMinor: 0 })).status).toBe(400);
    expect((await c.post('/api/deposits', { ...base, amountMinor: -10 })).status).toBe(400);
    expect(
      (await c.post('/api/deposits', { ...base, occurredOn: '2026-02-31', amountMinor: 10 })).status,
    ).toBe(400);
    expect((await c.post('/api/deposits', { ...base, currency: 'ZZZ', amountMinor: 10 })).status).toBe(400);
    expect((await c.post('/api/deposits', { ...base, customerId: 999_999, amountMinor: 10 })).status).toBe(
      400,
    );
    // Cash in a foreign currency keeps its decimals.
    const cash = await c.post('/api/deposits', { ...base, currency: 'CNY', amountMinor: 1_050 });
    expect(cash.status).toBe(201);
  });

  test('the list filters by customer, period and tracking code, and sums what it shows', async () => {
    const c = await admin(t);
    const a = (await c.post('/api/customers', { code: 'D3', name: 'الف' })).data.customer;
    const b = (await c.post('/api/customers', { code: 'D4', name: 'ب' })).data.customer;
    const yesterday = addDaysISO(today, -1);
    await c.post('/api/deposits', {
      customerId: a.id,
      occurredOn: yesterday,
      amountMinor: rials(10),
      trackingCode: '111',
    });
    await c.post('/api/deposits', {
      customerId: a.id,
      occurredOn: today,
      amountMinor: rials(20),
      trackingCode: '222',
    });
    await c.post('/api/deposits', {
      customerId: b.id,
      occurredOn: today,
      amountMinor: rials(40),
      trackingCode: '333',
    });

    const mine = (await c.get(`/api/deposits?customerId=${a.id}`)).data;
    expect(mine.total).toBe(2);
    expect(mine.sums.IRR).toBe(rials(30));
    // Newest first.
    expect(mine.items.map((d: any) => d.trackingCode)).toEqual(['222', '111']);
    expect((await c.get(`/api/deposits?customerId=${a.id}&from=${today}`)).data.total).toBe(1);
    expect((await c.get(`/api/deposits?customerId=${a.id}&to=${yesterday}`)).data.sums.IRR).toBe(rials(10));
    expect((await c.get('/api/deposits?q=۳۳۳')).data.items[0].customerName).toBe('ب');
  });

  test('money rows cannot be removed from the database', async () => {
    const c = await admin(t);
    const customer = (await c.post('/api/customers', { code: 'D5', name: 'حذف' })).data.customer;
    const dep = (
      await c.post('/api/deposits', { customerId: customer.id, occurredOn: today, amountMinor: rials(5) })
    ).data.deposit;
    expect(() => t.db.delete(deposits).where(eq(deposits.id, dep.id)).run()).toThrow();
  });
});

describe('havalehs and balances', () => {
  const t = startTestServer();

  test('only a closed havaleh moves the balances', async () => {
    const c = await admin(t);
    const customer = (await c.post('/api/customers', { code: 'H1', name: 'مشتری حواله' })).data.customer;
    const balances = async () => (await c.get(`/api/customers/${customer.id}`)).data.customer.balances;
    await c.post('/api/deposits', {
      customerId: customer.id,
      occurredOn: today,
      amountMinor: rials(900_000_000),
    });
    expect(await balances()).toEqual({ IRR: rials(900_000_000) });

    const open = await c.post('/api/havalehs', {
      customerId: customer.id,
      occurredOn: today,
      currency: 'CNY',
      status: 'open',
      fixedSide: 'foreign',
      amountMinor: fen(20_000),
      rateRials: null,
      baseAmountMinor: 0,
    });
    expect(open.status).toBe(201);
    expect(open.data.havaleh.seq).toBe(1);
    expect(await balances()).toEqual({ IRR: rials(900_000_000) });

    const closed = await c.patch(`/api/havalehs/${open.data.havaleh.id}`, {
      customerId: customer.id,
      occurredOn: today,
      currency: 'CNY',
      status: 'closed',
      fixedSide: 'foreign',
      amountMinor: fen(20_000),
      rateRials: rials(41_200),
      baseAmountMinor: rials(824_000_000),
    });
    expect(closed.status).toBe(200);
    expect(await balances()).toEqual({ IRR: rials(76_000_000), CNY: fen(20_000) });

    const second = await c.post('/api/havalehs', {
      customerId: customer.id,
      occurredOn: today,
      currency: 'CNY',
      status: 'closed',
      fixedSide: 'toman',
      amountMinor: fen(1_000),
      rateRials: rials(41_500),
      baseAmountMinor: rials(41_500_000),
    });
    expect(second.data.havaleh.seq).toBe(2);
    expect(await balances()).toEqual({ IRR: rials(34_500_000), CNY: fen(21_000) });

    await c.del(`/api/havalehs/${second.data.havaleh.id}`);
    expect(await balances()).toEqual({ IRR: rials(76_000_000), CNY: fen(20_000) });

    const list = (await c.get(`/api/havalehs?customerId=${customer.id}`)).data;
    expect(list.total).toBe(1);
    expect(list.sums).toEqual({ CNY: fen(20_000), IRR: rials(824_000_000) });
    const log = t.db
      .select()
      .from(activityLog)
      .where(and(eq(activityLog.entity, 'havaleh'), eq(activityLog.entityId, open.data.havaleh.id)))
      .all();
    expect(log[1]!.summary).toContain('بسته شد');
  });

  test('closing needs a rate and both amounts; the currency is never the toman', async () => {
    const c = await admin(t);
    const customer = (await c.post('/api/customers', { code: 'H2', name: 'اعتبار حواله' })).data.customer;
    const base = {
      customerId: customer.id,
      occurredOn: today,
      currency: 'CNY',
      status: 'closed',
      fixedSide: 'foreign',
      amountMinor: fen(100),
      rateRials: rials(41_000),
      baseAmountMinor: rials(4_100_000),
    };
    expect((await c.post('/api/havalehs', { ...base, rateRials: null })).status).toBe(400);
    expect((await c.post('/api/havalehs', { ...base, baseAmountMinor: 0 })).status).toBe(400);
    expect((await c.post('/api/havalehs', { ...base, amountMinor: 0 })).status).toBe(400);
    expect((await c.post('/api/havalehs', { ...base, currency: 'IRR' })).status).toBe(400);
    expect((await c.post('/api/havalehs', { ...base, status: 'open', amountMinor: 0 })).status).toBe(400);
    expect((await c.post('/api/havalehs', base)).status).toBe(201);
  });
});

describe('invoices and payouts', () => {
  const t = startTestServer();

  test('payouts against an invoice add up to its paid amount and lower the customer balance', async () => {
    const c = await admin(t);
    const customer = (await c.post('/api/customers', { code: 'I1', name: 'مشتری فاکتور' })).data.customer;
    const other = (await c.post('/api/customers', { code: 'I2', name: 'مشتری دیگر' })).data.customer;
    const kang = (await c.post('/api/suppliers', { name: 'شرکت کانگ' })).data.supplier;
    const mehran = (await c.post('/api/suppliers', { name: 'مهران زردتشت' })).data.supplier;

    const made = await c.post('/api/invoices', {
      customerId: customer.id,
      supplierId: kang.id,
      number: 'PI-2231',
      issuedOn: today,
      currency: 'CNY',
      amountMinor: fen(125_800),
    });
    expect(made.status).toBe(201);
    const inv = made.data.invoice;
    expect(inv.paidMinor).toBe(0);

    const pay = (amountMinor: number, extra: object = {}) =>
      c.post('/api/payouts', {
        customerId: customer.id,
        supplierId: kang.id,
        invoiceId: inv.id,
        occurredOn: today,
        currency: 'CNY',
        amountMinor,
        ...extra,
      });
    const first = await pay(fen(50_000));
    expect(first.status).toBe(201);
    expect(first.data.payout.invoiceNumber).toBe('PI-2231');
    expect((await c.get(`/api/invoices/${inv.id}`)).data.invoice.paidMinor).toBe(fen(50_000));
    expect((await c.get('/api/invoices?status=partial')).data.items.map((i: any) => i.id)).toContain(inv.id);
    await pay(fen(75_800));
    expect((await c.get('/api/invoices?status=paid')).data.items.map((i: any) => i.id)).toContain(inv.id);
    expect((await c.get('/api/invoices?status=due')).data.items.map((i: any) => i.id)).not.toContain(inv.id);

    // The invoice must match the payout's customer, supplier and currency.
    expect((await pay(fen(1), { customerId: other.id })).data.error.fields.invoiceId).toBeDefined();
    expect((await pay(fen(1), { supplierId: mehran.id })).data.error.fields.invoiceId).toBeDefined();
    expect((await pay(fen(1), { currency: 'AED' })).data.error.fields.currency).toBeDefined();
    expect((await pay(fen(1), { invoiceId: 999_999 })).status).toBe(400);

    // Without an invoice it is a plain payment to the supplier.
    const loose = await pay(fen(34_600), { supplierId: mehran.id, invoiceId: null });
    expect(loose.status).toBe(201);
    expect((await c.get(`/api/customers/${customer.id}`)).data.customer.balances).toEqual({
      CNY: -fen(160_400),
    });
    expect((await c.get(`/api/payouts?customerId=${customer.id}`)).data.sums.CNY).toBe(fen(160_400));
    expect((await c.get(`/api/payouts?invoiceId=${inv.id}`)).data.total).toBe(2);

    // A paid invoice keeps its customer and cannot be deleted while payouts point at it.
    const rebind = await c.patch(`/api/invoices/${inv.id}`, {
      customerId: other.id,
      supplierId: kang.id,
      number: 'PI-2231',
      issuedOn: today,
      currency: 'CNY',
      amountMinor: fen(125_800),
    });
    expect(rebind.status).toBe(409);
    expect((await c.del(`/api/invoices/${inv.id}`)).data.error.code).toBe('INVOICE_HAS_PAYOUTS');
    const options = (await c.get(`/api/lookup/invoices?customerId=${customer.id}`)).data.invoices;
    expect(options).toHaveLength(1);
    expect(options[0].paidMinor).toBe(fen(125_800));
  });
});

describe('exchangers and optional sellers', () => {
  const t = startTestServer();

  test('a deposit and a havaleh may name an exchanger, who is disabled, never deleted', async () => {
    const c = await admin(t);
    const customer = (await c.post('/api/customers', { code: 'X1', name: 'مشتری صراف' })).data.customer;
    const sarraf = (await c.post('/api/exchangers', { name: 'صرافی بازار' })).data.exchanger;
    expect((await c.get('/api/lookup')).data.exchangers.map((e: any) => e.name)).toContain('صرافی بازار');

    const dep = await c.post('/api/deposits', {
      customerId: customer.id,
      occurredOn: today,
      currency: 'IRR',
      amountMinor: rials(1_000_000),
      exchangerId: sarraf.id,
    });
    expect(dep.status).toBe(201);
    expect(dep.data.deposit.exchangerName).toBe('صرافی بازار');
    const hav = await c.post('/api/havalehs', {
      customerId: customer.id,
      occurredOn: today,
      currency: 'CNY',
      status: 'closed',
      fixedSide: 'foreign',
      amountMinor: fen(100),
      rateRials: rials(7000),
      baseAmountMinor: rials(700_000),
      exchangerId: sarraf.id,
    });
    expect(hav.status).toBe(201);
    expect((await c.get(`/api/deposits?exchangerId=${sarraf.id}`)).data.total).toBe(1);
    expect((await c.get(`/api/havalehs?exchangerId=${sarraf.id}`)).data.total).toBe(1);
    expect((await c.get('/api/deposits?q=صرافی')).data.total).toBe(1);

    // Without an exchanger it is still a deposit; an unknown one is refused.
    const none = await c.post('/api/deposits', {
      customerId: customer.id,
      occurredOn: today,
      currency: 'IRR',
      amountMinor: rials(10),
    });
    expect(none.status).toBe(201);
    expect(none.data.deposit.exchangerId).toBeNull();
    expect(
      (
        await c.post('/api/deposits', {
          customerId: customer.id,
          occurredOn: today,
          currency: 'IRR',
          amountMinor: rials(10),
          exchangerId: 999_999,
        })
      ).status,
    ).toBe(400);

    // A disabled exchanger takes no new records, and the old ones keep its name.
    await c.patch(`/api/exchangers/${sarraf.id}`, { disabled: true });
    const late = await c.post('/api/deposits', {
      customerId: customer.id,
      occurredOn: today,
      currency: 'IRR',
      amountMinor: rials(10),
      exchangerId: sarraf.id,
    });
    expect(late.data.error.code).toBe('EXCHANGER_DISABLED');
    expect((await c.get(`/api/deposits/${dep.data.deposit.id}`)).data.deposit.exchangerName).toBe(
      'صرافی بازار',
    );

    // Exchangers follow their own permission section.
    const viewer = await member(t, { exchangers: 'view' });
    expect((await viewer.get('/api/exchangers')).status).toBe(200);
    expect((await viewer.post('/api/exchangers', { name: 'x' })).status).toBe(403);
  });

  test("an exchanger's statement lists their deposits and havalehs by day and customer, as JSON and PDF", async () => {
    const c = await admin(t);
    const a = (await c.post('/api/customers', { code: 'S1', name: 'مشتری الف' })).data.customer;
    const b = (await c.post('/api/customers', { code: 'S2', name: 'مشتری ب' })).data.customer;
    const sarraf = (await c.post('/api/exchangers', { name: 'صرافی گزارش' })).data.exchanger;
    const deposit = (customerId: number, occurredOn: string, tomans: number, exchangerId: number | null) =>
      c.post('/api/deposits', {
        customerId,
        occurredOn,
        currency: 'IRR',
        amountMinor: rials(tomans),
        exchangerId,
      });
    await deposit(a.id, '2026-01-10', 1_000_000, sarraf.id);
    await deposit(b.id, '2026-01-12', 500_000, sarraf.id);
    await deposit(a.id, '2026-01-12', 999, null); // another route: not in this statement
    await c.post('/api/havalehs', {
      customerId: a.id,
      occurredOn: '2026-01-11',
      currency: 'CNY',
      status: 'closed',
      fixedSide: 'foreign',
      amountMinor: fen(100),
      rateRials: rials(7000),
      baseAmountMinor: rials(700_000),
      exchangerId: sarraf.id,
    });

    const st = (await c.get(`/api/exchangers/${sarraf.id}/statement?from=2026-01-11&to=2026-01-31`)).data
      .statement;
    expect(st.deposits.map((d: any) => d.customerName)).toEqual(['مشتری ب']);
    expect(st.havalehs).toHaveLength(1);
    expect(st.havalehBaseMinor).toBe(rials(700_000));
    const all = (await c.get(`/api/exchangers/${sarraf.id}/statement?to=2026-01-31`)).data.statement;
    expect(all.deposits.map((d: any) => d.occurredOn)).toEqual(['2026-01-10', '2026-01-12']);
    expect(all.depositTotals.IRR).toBe(rials(1_500_000));

    const pdf = await c.get(`/api/exchangers/${sarraf.id}/statement/pdf?to=2026-01-31`);
    expect(pdf.status).toBe(200);
    const log = (await c.get(`/api/activity?entity=exchanger&action=export`)).data;
    expect(log.items).toHaveLength(1);

    // Statements need «صورتحساب و گزارش‌ها», not the exchangers section.
    const noReports = await member(t, { exchangers: 'edit' });
    expect((await noReports.get(`/api/exchangers/${sarraf.id}/statement`)).status).toBe(403);
  });

  test('an invoice and a payout need no seller, which may be typed instead of picked', async () => {
    const c = await admin(t);
    const customer = (await c.post('/api/customers', { code: 'X2', name: 'مشتری متن' })).data.customer;
    const kang = (await c.post('/api/suppliers', { name: 'شرکت کانگ' })).data.supplier;
    const invoice = (extra: object = {}) =>
      c.post('/api/invoices', {
        customerId: customer.id,
        number: `T-${Math.random()}`,
        issuedOn: today,
        currency: 'CNY',
        amountMinor: fen(1000),
        ...extra,
      });

    const bare = await invoice();
    expect(bare.status).toBe(201);
    expect(bare.data.invoice.supplierId).toBeNull();
    expect(bare.data.invoice.supplierName).toBeNull();

    const typed = await invoice({ supplierText: '  فروشگاه ایوو  ' });
    expect(typed.data.invoice.supplierName).toBe('فروشگاه ایوو');
    expect(typed.data.invoice.supplierId).toBeNull();
    expect((await c.get('/api/invoices?q=ایوو')).data.total).toBe(1);

    // A picked seller wins over typed text.
    const both = await invoice({ supplierId: kang.id, supplierText: 'چیز دیگر' });
    expect(both.data.invoice.supplierName).toBe('شرکت کانگ');
    expect(both.data.invoice.supplierText).toBeNull();

    // A payout with no receiver, or a typed one, against an invoice with a typed seller.
    const pay = (extra: object = {}) =>
      c.post('/api/payouts', {
        customerId: customer.id,
        occurredOn: today,
        currency: 'CNY',
        amountMinor: fen(100),
        ...extra,
      });
    expect((await pay()).status).toBe(201);
    const typedPay = await pay({ supplierText: 'آقای وانگ', invoiceId: typed.data.invoice.id });
    expect(typedPay.status).toBe(201);
    expect(typedPay.data.payout.supplierName).toBe('آقای وانگ');
    expect((await c.get(`/api/invoices/${typed.data.invoice.id}`)).data.invoice.paidMinor).toBe(fen(100));
    // Two sellers picked from the list must still agree.
    const other = (await c.post('/api/suppliers', { name: 'فروشندهٔ دیگر' })).data.supplier;
    expect(
      (await pay({ supplierId: other.id, invoiceId: both.data.invoice.id })).data.error.fields.invoiceId,
    ).toBeDefined();

    // The statement and the customer balance are untouched by a missing seller.
    const st = await c.get(`/api/customers/${customer.id}/statement`);
    expect(st.status).toBe(200);
    expect(st.data.statement.payouts.map((p: any) => p.supplierName)).toEqual(['—', 'آقای وانگ']);
  });
});

describe('receipts', () => {
  const t = startTestServer();

  test('a receipt is attached, listed, served and removed; its type comes from its bytes', async () => {
    const c = await admin(t);
    const customer = (await c.post('/api/customers', { code: 'R1', name: 'مشتری رسید' })).data.customer;
    const dep = (
      await c.post('/api/deposits', { customerId: customer.id, occurredOn: today, amountMinor: rials(5) })
    ).data.deposit;

    const bad = await c.post(
      `/api/attachments/deposit/${dep.id}`,
      upload('x.png', new Uint8Array([1, 2, 3])),
    );
    expect(bad.status).toBe(400);
    const made = await c.post(`/api/attachments/deposit/${dep.id}`, upload('fish.png', PNG, 'text/plain'));
    expect(made.status).toBe(201);
    const a = made.data.attachments[0];
    expect(a.mime).toBe('image/png');
    expect((await c.get(`/api/deposits/${dep.id}`)).data.deposit.attachmentCount).toBe(1);
    expect((await c.get(`/api/attachments?entity=deposit&entityId=${dep.id}`)).data.attachments).toHaveLength(
      1,
    );

    const file = await c.get(`/api/attachments/${a.id}`);
    expect(file.res.headers.get('content-type')).toBe('image/png');
    expect(file.res.headers.get('x-content-type-options')).toBe('nosniff');

    // Receipts follow the section's permissions.
    const outsider = await member(t, { havalehs: 'delete' });
    expect((await outsider.get(`/api/attachments/${a.id}`)).status).toBe(403);
    expect((await outsider.get(`/api/attachments?entity=deposit&entityId=${dep.id}`)).status).toBe(403);
    const viewer = await member(t, { deposits: 'view' });
    expect((await viewer.get(`/api/attachments/${a.id}`)).status).toBe(200);
    expect((await viewer.del(`/api/attachments/${a.id}`)).status).toBe(403);
    expect((await viewer.post(`/api/attachments/deposit/${dep.id}`, upload('a.png', PNG))).status).toBe(403);

    expect((await c.del(`/api/attachments/${a.id}`)).status).toBe(204);
    expect((await c.get(`/api/attachments/${a.id}`)).status).toBe(404);
    expect((await c.post('/api/attachments/nothing/1', upload('a.png', PNG))).status).toBe(404);
    expect((await c.post('/api/attachments/deposit/999999', upload('a.png', PNG))).status).toBe(404);
  });
});

describe('the activity log', () => {
  const t = startTestServer();

  test('is append-only', async () => {
    const c = await admin(t);
    await c.post('/api/customers', { code: 'L1', name: 'لاگ' });
    const row = t.db.select().from(activityLog).where(eq(activityLog.entity, 'customer')).get()!;
    expect(() =>
      t.db.update(activityLog).set({ summary: 'x' }).where(eq(activityLog.id, row.id)).run(),
    ).toThrow();
    expect(() => t.db.delete(activityLog).where(eq(activityLog.id, row.id)).run()).toThrow();
  });

  test('is read newest first, filtered by user, kind and text, and paged', async () => {
    const boss = await admin(t, 'مدیر لاگ');
    const worker = await member(t, { customers: 'edit', suppliers: 'edit' }, 'کارمند لاگ');
    for (let i = 0; i < 3; i++) await worker.post('/api/suppliers', { name: `فروشگاه ${i}` });
    await worker.post('/api/customers', { code: 'L2', name: 'مشتری کارمند' });

    expect((await worker.get('/api/activity')).status).toBe(403);
    const all = (await boss.get(`/api/activity?userId=${worker.userId}`)).data;
    expect(all.items.map((i: any) => i.action)).toEqual(['create', 'create', 'create', 'create', 'login']);
    expect(all.items[0].userName).toBe('کارمند لاگ');
    expect(all.items[0].summary).toContain('مشتری کارمند');

    const suppliers = (await boss.get(`/api/activity?userId=${worker.userId}&entity=supplier`)).data;
    expect(suppliers.items).toHaveLength(3);
    const page1 = (await boss.get(`/api/activity?userId=${worker.userId}&limit=2`)).data;
    expect(page1.items).toHaveLength(2);
    expect(page1.hasMore).toBe(true);
    const page2 = (
      await boss.get(`/api/activity?userId=${worker.userId}&limit=2&before=${page1.items[1].id}`)
    ).data;
    expect(page2.items[0].id).toBeLessThan(page1.items[1].id);
    expect((await boss.get('/api/activity?q=فروشگاه 1')).data.items).toHaveLength(1);
    expect((await boss.get(`/api/activity?from=${today}&to=${today}`)).data.items.length).toBeGreaterThan(4);
    expect((await boss.get(`/api/activity?to=${addDaysISO(today, -2)}`)).data.items).toHaveLength(0);
  });

  test('organisation settings are edited by those allowed, and logged', async () => {
    const boss = await admin(t);
    const res = await boss.patch('/api/settings', { orgName: 'بازرگانی نمونه', currencies: ['CNY', 'AED'] });
    expect(res.data.org).toMatchObject({ orgName: 'بازرگانی نمونه', currencies: ['CNY', 'AED'] });
    expect((await boss.get('/api/me')).data.user.org.orgName).toBe('بازرگانی نمونه');
    expect((await boss.patch('/api/settings', { currencies: ['IRR'] })).status).toBe(400);
    expect((await boss.patch('/api/settings', { currencies: [] })).status).toBe(400);
    const viewer = await member(t, { settings: 'view' });
    expect((await viewer.patch('/api/settings', { orgName: 'x' })).status).toBe(403);
    const log = t.db.select().from(activityLog).where(eq(activityLog.entity, 'settings')).all();
    expect(log).toHaveLength(1);
    expect(log[0]!.changes?.map((ch) => ch.label)).toEqual(['نام سازمان', 'ارزهای فعال']);
  });
});

describe('receipt notes', () => {
  const t = startTestServer();

  test('a receipt takes a note on upload, which is edited later and logged', async () => {
    const c = await admin(t);
    const customer = (await c.post('/api/customers', { code: 'N1', name: 'مشتری یادداشت' })).data.customer;
    const dep = (
      await c.post('/api/deposits', { customerId: customer.id, occurredOn: today, amountMinor: rials(5) })
    ).data.deposit;
    const form = upload('slip.png', PNG);
    form.append('note', 'فیش بانک ملت');
    const made = (await c.post(`/api/attachments/deposit/${dep.id}`, form)).data.attachments[0];
    expect(made.note).toBe('فیش بانک ملت');

    const edited = await c.patch(`/api/attachments/${made.id}`, { note: 'فیش ملت، شعبهٔ مرکزی' });
    expect(edited.data.attachment.note).toBe('فیش ملت، شعبهٔ مرکزی');
    const cleared = await c.patch(`/api/attachments/${made.id}`, { note: '' });
    expect(cleared.data.attachment.note).toBeNull();

    const viewer = await member(t, { deposits: 'view' });
    expect((await viewer.patch(`/api/attachments/${made.id}`, { note: 'x' })).status).toBe(403);

    const log = t.db
      .select()
      .from(activityLog)
      .where(and(eq(activityLog.entity, 'deposit'), eq(activityLog.entityId, dep.id)))
      .all()
      .filter((l) => l.action === 'update');
    expect(log.map((l) => l.changes?.[0]?.label)).toEqual(['یادداشت رسید', 'یادداشت رسید']);
  });
});

describe('a record keeps its customer', () => {
  const t = startTestServer();

  test('editing cannot move a record to another customer', async () => {
    const c = await admin(t);
    const a = (await c.post('/api/customers', { code: 'F1', name: 'اول' })).data.customer;
    const b = (await c.post('/api/customers', { code: 'F2', name: 'دوم' })).data.customer;
    const body = { customerId: a.id, occurredOn: today, amountMinor: rials(10) };
    const dep = (await c.post('/api/deposits', body)).data.deposit;
    const moved = await c.patch(`/api/deposits/${dep.id}`, { ...body, customerId: b.id });
    expect(moved.status).toBe(409);
    expect(moved.data.error.code).toBe('CUSTOMER_FIXED');
    expect((await c.patch(`/api/deposits/${dep.id}`, { ...body, amountMinor: rials(20) })).status).toBe(200);
  });
});

describe('comments', () => {
  const t = startTestServer();

  test('anyone who may see a record comments on it; the list counts them; authors delete their own', async () => {
    const boss = await admin(t);
    const customer = (await boss.post('/api/customers', { code: 'C1', name: 'مشتری کامنت' })).data.customer;
    const dep = (
      await boss.post('/api/deposits', { customerId: customer.id, occurredOn: today, amountMinor: rials(5) })
    ).data.deposit;
    const viewer = await member(t, { deposits: 'view' }, 'بیننده');
    const outsider = await member(t, { havalehs: 'view' });

    const made = await viewer.post(`/api/comments/deposit/${dep.id}`, { body: 'این واریز دوبار ثبت شده؟' });
    expect(made.status).toBe(201);
    expect(made.data.comment).toMatchObject({ userName: 'بیننده', mine: true });
    expect((await boss.post(`/api/comments/deposit/${dep.id}`, { body: 'بررسی شد.' })).status).toBe(201);
    expect((await viewer.post(`/api/comments/deposit/${dep.id}`, { body: '   ' })).status).toBe(400);
    expect((await outsider.post(`/api/comments/deposit/${dep.id}`, { body: 'x' })).status).toBe(403);
    expect((await outsider.get(`/api/comments?entity=deposit&entityId=${dep.id}`)).status).toBe(403);

    const seen = (await viewer.get(`/api/comments?entity=deposit&entityId=${dep.id}`)).data.comments;
    expect(seen.map((c: any) => c.mine)).toEqual([true, false]);
    // The technical manager is named by the role to everyone else.
    expect(seen[1].userName).toBe('مدیر سیستم');
    expect((await viewer.get(`/api/deposits/${dep.id}`)).data.deposit.commentCount).toBe(2);

    expect((await viewer.del(`/api/comments/${seen[1].id}`)).status).toBe(403);
    expect((await viewer.del(`/api/comments/${seen[0].id}`)).status).toBe(204);
    expect((await boss.get(`/api/deposits/${dep.id}`)).data.deposit.commentCount).toBe(1);
    const log = (await boss.get('/api/activity?action=comment')).data.items;
    expect(log[0].summary).toContain('بررسی شد.');
  });
});

describe('note kinds, tasks and the dashboard feed', () => {
  const t = startTestServer();

  test('a task starts undone and anyone who sees it moves it along; other kinds have no status', async () => {
    const boss = await admin(t);
    const customer = (await boss.post('/api/customers', { code: 'K1', name: 'مشتری کار' })).data.customer;
    const inv = (
      await boss.post('/api/invoices', {
        customerId: customer.id,
        supplierId: (await boss.post('/api/suppliers', { name: 'فروشگاه کار' })).data.supplier.id,
        number: 'T-9',
        issuedOn: today,
        currency: 'CNY',
        amountMinor: fen(10),
      })
    ).data.invoice;
    const task = (await boss.post(`/api/comments/invoice/${inv.id}`, { body: 'پیگیری پرداخت', kind: 'task' }))
      .data.comment;
    expect(task).toMatchObject({ kind: 'task', status: 'todo' });
    const point = (
      await boss.post(`/api/comments/customer/${customer.id}`, { body: 'تحویل در گمرک', kind: 'customer' })
    ).data.comment;
    expect(point).toMatchObject({ kind: 'customer', status: null });
    expect((await boss.patch(`/api/comments/${point.id}`, { status: 'done' })).status).toBe(409);

    const viewer = await member(t, { invoices: 'view', customers: 'view' });
    const moved = await viewer.patch(`/api/comments/${task.id}`, { status: 'doing' });
    expect(moved.data.comment.status).toBe('doing');
    expect((await viewer.patch(`/api/comments/${task.id}`, { status: 'nope' })).status).toBe(400);
  });

  test('general notes are for everyone; the feed links each note and counts open tasks', async () => {
    const boss = await admin(t);
    const general = await boss.post('/api/comments/general/0', { body: 'جلسهٔ شنبه', kind: 'task' });
    expect(general.status).toBe(201);
    expect((await boss.post('/api/comments/general/5', { body: 'x' })).status).toBe(404);

    const feed = (await boss.get('/api/notes')).data;
    expect(feed.items[0]).toMatchObject({ entity: 'general', target: { label: null, customerId: null } });
    const onInvoice = feed.items.find((n: any) => n.entity === 'invoice');
    expect(onInvoice.target).toMatchObject({ label: 'فاکتور T-9', customerName: 'مشتری کار' });
    const onCustomer = feed.items.find((n: any) => n.entity === 'customer');
    expect(onCustomer.target.label).toBe('مشتری کار');
    expect(feed.openTasks).toBe(2);
    const open = (await boss.get('/api/notes?open=1')).data.items;
    expect(open.every((n: any) => n.kind === 'task' && n.status !== 'done')).toBe(true);

    // Someone who sees neither invoices nor customers gets only the general notes.
    const other = await member(t, { deposits: 'view' });
    const theirs = (await other.get('/api/notes')).data.items;
    expect(theirs.map((n: any) => n.entity)).toEqual(['general']);
    expect((await other.patch(`/api/comments/${general.data.comment.id}`, { status: 'done' })).status).toBe(
      200,
    );
  });
});

describe('pinning and editing notes', () => {
  const t = startTestServer();

  test('anyone pins; only the author edits; pinned ones lead the dashboard list', async () => {
    const boss = await admin(t);
    const other = await member(t, { deposits: 'view' });
    const first = (await boss.post('/api/comments/general/0', { body: 'اول' })).data.comment;
    const second = (await boss.post('/api/comments/general/0', { body: 'دوم' })).data.comment;
    expect(first).toMatchObject({ pinned: false, edited: false });

    expect((await other.patch(`/api/comments/${first.id}`, { pinned: true })).data.comment.pinned).toBe(true);
    const lead = (await boss.get('/api/notes?pinnedFirst=1&limit=5')).data.items.map((n: any) => n.id);
    expect(lead[0]).toBe(first.id);
    expect((await boss.get('/api/notes')).data.items[0].id).toBe(second.id);
    expect((await boss.get('/api/notes?pinned=1')).data.items.map((n: any) => n.id)).toEqual([first.id]);

    const refused = await other.patch(`/api/comments/${first.id}`, { body: 'دستکاری' });
    expect(refused.status).toBe(403);
    const edited = await boss.patch(`/api/comments/${first.id}`, { body: 'اولِ اصلاح‌شده' });
    expect(edited.data.comment).toMatchObject({ body: 'اولِ اصلاح‌شده', edited: true, pinned: true });
    expect((await boss.patch(`/api/comments/${first.id}`, { body: '  ' })).status).toBe(400);
  });
});
