import { describe, expect, test } from 'bun:test';

import { STAR } from '../../scripts/sample-data';
import { loadSample } from '../../scripts/seed-samples';
import { DEFAULT_STATEMENT_SETTINGS } from '../../src/shared/statement-settings';
import { admin, member, startTestServer } from './harness';

describe('statement settings', () => {
  const t = startTestServer();

  test('start formal, with the default notes', async () => {
    const c = await admin(t);
    expect((await c.get('/api/me')).data.user.org.statement).toEqual(DEFAULT_STATEMENT_SETTINGS);
    expect(DEFAULT_STATEMENT_SETTINGS.style).toBe('formal');
  });

  test('notes need the settings permission; the style only «مدیر سیستم»', async () => {
    const tech = await admin(t);
    const editor = await member(t, { settings: 'edit' });
    const viewer = await member(t, { settings: 'view' });

    expect((await viewer.patch('/api/settings/statement', { notes: { daily: 'x' } })).status).toBe(403);
    const notes = await editor.patch('/api/settings/statement', {
      notes: { daily: 'یادداشت روزانه', havalehs: '' },
    });
    expect(notes.status).toBe(200);
    expect(notes.data.org.statement.notes.daily).toBe('یادداشت روزانه');
    // The other notes stay as they were.
    expect(notes.data.org.statement.notes.footer).toBe(DEFAULT_STATEMENT_SETTINGS.notes.footer);

    expect((await editor.patch('/api/settings/statement', { style: 'colorful' })).status).toBe(403);
    // Sending the current style along with notes is not a change of style.
    expect(
      (await editor.patch('/api/settings/statement', { style: 'formal', notes: { payouts: 'p' } })).status,
    ).toBe(200);
    expect(
      (await tech.patch('/api/settings/statement', { style: 'colorful' })).data.org.statement.style,
    ).toBe('colorful');
    expect((await tech.patch('/api/settings/statement', { style: 'neon' })).status).toBe(400);

    const log = (await tech.get('/api/activity?entity=settings')).data.items;
    expect(log[0].changes).toEqual([{ label: 'سبک صورتحساب', from: 'اداری (سیاه و خاکستری)', to: 'رنگی' }]);
  });

  test('the daily summary is on unless switched off, and kept with the issued statement', async () => {
    const c = await admin(t);
    const id = loadSample(t.db, STAR, c.userId);
    const preview = (await c.get(`/api/customers/${id}/statement?from=${STAR.from}&to=${STAR.to}`)).data
      .statement;
    expect(preview.dailySummary).toBe(true);
    // 4 to 12 Aban: deposits on seven days.
    expect(preview.daily.map((d: any) => d.count)).toEqual([8, 6, 3, 7, 6, 2, 5]);
    expect(preview.daily.reduce((n: number, d: any) => n + d.minor, 0)).toBe(preview.depositTotalMinor);
    const off = (await c.get(`/api/customers/${id}/statement?from=${STAR.from}&to=${STAR.to}&daily=0`)).data
      .statement;
    expect(off.dailySummary).toBe(false);

    const issued = await c.post(`/api/customers/${id}/statements`, {
      from: STAR.from,
      to: STAR.to,
      dailySummary: false,
    });
    expect(issued.data.statement.dailySummary).toBe(false);
    const byDefault = await c.post(`/api/customers/${id}/statements`, { from: STAR.from, to: STAR.to });
    expect(byDefault.data.statement.dailySummary).toBe(true);
    const pdf = await c.get(`/api/statements/${byDefault.data.statement.id}/pdf`);
    expect(pdf.res.headers.get('content-type')).toBe('application/pdf');
  }, 30_000);
});
