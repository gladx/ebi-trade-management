import { describe, expect, test } from 'bun:test';

import { eq } from 'drizzle-orm';

import { DAHMARDEH, fen, rials, STAR } from '../../scripts/sample-data';
import { loadSample } from '../../scripts/seed-samples';
import { activityLog } from '../../src/server/db/schema';
import { admin, member, startTestServer } from './harness';

describe('statements of the two samples', () => {
  const t = startTestServer();

  test('«استار ۷۴۰»: deposits, havalehs, payouts, yuan balance and the 1,000 toman difference', async () => {
    const c = await admin(t);
    const customerId = loadSample(t.db, STAR, c.userId);
    const e = STAR.expected;
    const url = `/api/customers/${customerId}/statement?from=${STAR.from}&to=${STAR.to}&declared=${rials(STAR.declaredTomans!)}`;
    const st = (await c.get(url)).data.statement;
    expect(st.customer).toMatchObject({ code: '740', name: 'استار' });
    expect(st.depositCount).toBe(e.depositCount);
    expect(st.depositTotalMinor).toBe(rials(e.depositTomans));
    expect(st.havalehs).toHaveLength(3);
    expect(st.havalehBaseMinor).toBe(rials(e.havalehTomans));
    expect(st.payouts.map((p: any) => p.supplierName)).toEqual(['شرکت کانگ', 'شرکت کانگ', 'مهران زردتشت']);
    expect(st.currencies).toEqual([
      {
        currency: 'CNY',
        opening: 0,
        havalehs: fen(e.havalehYuan),
        cash: 0,
        payouts: fen(e.payoutYuan),
        closing: fen(e.closingYuan),
      },
    ]);
    expect(st.differenceMinor).toBe(rials(-1_000));
    // The customer's page shows the same closing balances.
    expect((await c.get(`/api/customers/${customerId}`)).data.customer.balances).toEqual({
      IRR: rials(e.closingTomans),
      CNY: fen(e.closingYuan),
    });
  });

  test('«دهمرده / نوری»: 47 deposits, five havalehs, 5,450,000 tomans left', async () => {
    const c = await admin(t);
    const customerId = loadSample(t.db, DAHMARDEH, c.userId);
    const e = DAHMARDEH.expected;
    const st = (
      await c.get(`/api/customers/${customerId}/statement?from=${DAHMARDEH.from}&to=${DAHMARDEH.to}`)
    ).data.statement;
    expect(st.depositCount).toBe(47);
    expect(st.depositTotalMinor).toBe(rials(e.depositTomans));
    expect(st.havalehs).toHaveLength(5);
    expect(st.havalehBaseMinor).toBe(rials(e.havalehTomans));
    expect(st.closing).toEqual({ IRR: rials(e.closingTomans), CNY: fen(e.havalehYuan) });
    expect(st.differenceMinor).toBeNull();
    expect(st.deposits[7].trackingCode).toBe('067124');

    const report = (await c.get('/api/reports/balances')).data;
    const row = report.rows.find((r: any) => r.id === customerId);
    expect(row.balances.IRR).toBe(rials(e.closingTomans));
    expect(report.totals.CNY).toBe(fen(e.havalehYuan + STAR.expected.closingYuan));
  });

  test('issuing a statement keeps its period, logs it, and draws a PDF', async () => {
    const c = await admin(t, 'صادرکننده');
    const customerId = (await c.get('/api/customers')).data.customers.find((x: any) => x.code === '740').id;
    const issued = await c.post(`/api/customers/${customerId}/statements`, {
      from: STAR.from,
      to: STAR.to,
      declaredTotalMinor: rials(STAR.declaredTomans!),
      note: 'تسویهٔ آبان',
    });
    expect(issued.status).toBe(201);
    const st = issued.data.statement;
    expect(st).toMatchObject({ from: STAR.from, to: STAR.to, issuedByName: 'مدیر سیستم' });
    expect((await c.get(`/api/customers/${customerId}/statements`)).data.items[0].id).toBe(st.id);

    const pdf = await c.get(`/api/statements/${st.id}/pdf`);
    expect(pdf.status).toBe(200);
    expect(pdf.res.headers.get('content-type')).toBe('application/pdf');
    const bytes = new Uint8Array(
      await (
        await fetch(`${t.base}/api/statements/${st.id}/pdf`, { headers: { cookie: c.cookie } })
      ).arrayBuffer(),
    );
    expect(new TextDecoder().decode(bytes.subarray(0, 5))).toBe('%PDF-');
    expect(bytes.byteLength).toBeGreaterThan(10_000);

    const log = t.db.select().from(activityLog).where(eq(activityLog.entity, 'statement')).all();
    expect(log).toHaveLength(1);
    expect(log[0]!.action).toBe('export');
    expect(log[0]!.summary).toContain('استار');

    const bad = await c.post(`/api/customers/${customerId}/statements`, { from: STAR.to, to: STAR.from });
    expect(bad.status).toBe(400);
  }, 30_000);

  test('statements and reports need the «گزارش‌ها» permission', async () => {
    const outsider = await member(t, { customers: 'view', deposits: 'delete' });
    const id = 1;
    expect((await outsider.get(`/api/customers/${id}/statement`)).status).toBe(403);
    expect((await outsider.get(`/api/customers/${id}/statements`)).status).toBe(403);
    expect((await outsider.post(`/api/customers/${id}/statements`, { to: STAR.to })).status).toBe(403);
    expect((await outsider.get('/api/statements/1/pdf')).status).toBe(403);
    expect((await outsider.get('/api/reports/balances')).status).toBe(403);
    const reader = await member(t, { reports: 'view' });
    expect((await reader.get(`/api/customers/${id}/statement`)).status).toBe(200);
  });
});
