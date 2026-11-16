import { describe, expect, test } from 'bun:test';

import { eq } from 'drizzle-orm';

import { activityLog, users } from '../../src/server/db/schema';
import { createUser } from '../../src/server/setup';
import { admin, adminRoleId, member, PASSWORD, startTestServer } from './harness';

describe('sign-in', () => {
  const t = startTestServer();

  test('a user signs in, is told who they are, and signs out', async () => {
    const c = await admin(t, 'سارا مدیر');
    const me = await c.get('/api/me');
    expect(me.status).toBe(200);
    expect(me.data.user.name).toBe('سارا مدیر');
    expect(me.data.user.role.system).toBe(true);
    expect(me.data.user.permissions.users).toBe('edit');
    expect(me.data.user.role.editWindowDays).toBeNull();
    expect(me.data.user.org.currencies).toContain('CNY');
    expect((await c.post('/api/auth/logout')).status).toBe(204);
    expect((await c.get('/api/me')).status).toBe(401);
  });

  test('the username is case-insensitive and accepts Persian digits', async () => {
    await createUser(t.db, { name: 'علی', username: 'ali22', password: PASSWORD });
    const c = t.client();
    expect((await c.post('/api/auth/login', { username: 'ALI۲۲', password: PASSWORD })).status).toBe(200);
  });

  test('a wrong password or an unknown user is refused the same way, and logged', async () => {
    const c = await admin(t);
    const anon = t.client();
    const wrong = await anon.post('/api/auth/login', { username: c.username, password: 'nope-nope' });
    const unknown = await anon.post('/api/auth/login', { username: 'nobody', password: 'nope-nope' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.data.error.message).toBe(unknown.data.error.message);
    const failed = t.db.select().from(activityLog).where(eq(activityLog.action, 'login_failed')).all();
    expect(failed.map((f) => f.userId)).toContain(c.userId);
    expect(failed.some((f) => f.userId === null && f.summary.includes('nobody'))).toBe(true);
  });

  test('routes need a session', async () => {
    const anon = t.client();
    for (const path of ['/api/me', '/api/customers', '/api/deposits', '/api/activity', '/api/lookup']) {
      expect((await anon.get(path)).status).toBe(401);
    }
  });

  test('a cross-site write is refused', async () => {
    const c = await admin(t);
    const res = await c.req(
      'POST',
      '/api/customers',
      { code: '9', name: 'x' },
      { origin: 'http://evil.test' },
    );
    expect(res.status).toBe(403);
    expect(res.data.error.code).toBe('BAD_ORIGIN');
  });

  test('a disabled user cannot sign in and their open session ends at once', async () => {
    const boss = await admin(t);
    const c = await member(t, { deposits: 'view' });
    expect((await c.get('/api/me')).status).toBe(200);
    expect((await boss.patch(`/api/users/${c.userId}`, { disabled: true })).status).toBe(200);
    expect((await c.get('/api/me')).status).toBe(401);
    const again = await t.client().post('/api/auth/login', { username: c.username, password: PASSWORD });
    expect(again.status).toBe(403);
    expect(again.data.error.code).toBe('USER_DISABLED');
    await boss.patch(`/api/users/${c.userId}`, { disabled: false });
    expect(
      (await t.client().post('/api/auth/login', { username: c.username, password: PASSWORD })).status,
    ).toBe(200);
  });

  test('changing your password needs the current one and signs out other sessions', async () => {
    const c = await admin(t);
    const other = t.client();
    await other.post('/api/auth/login', { username: c.username, password: PASSWORD });
    const bad = await c.post('/api/me/password', { current: 'wrong-one', next: 'brand-new-pass' });
    expect(bad.status).toBe(400);
    expect(bad.data.error.fields.current).toBeDefined();
    expect((await c.post('/api/me/password', { current: PASSWORD, next: 'short' })).status).toBe(400);
    expect((await c.post('/api/me/password', { current: PASSWORD, next: 'brand-new-pass' })).status).toBe(
      204,
    );
    expect((await c.get('/api/me')).status).toBe(200);
    expect((await other.get('/api/me')).status).toBe(401);
    const fresh = t.client();
    expect((await fresh.post('/api/auth/login', { username: c.username, password: PASSWORD })).status).toBe(
      401,
    );
    expect(
      (await fresh.post('/api/auth/login', { username: c.username, password: 'brand-new-pass' })).status,
    ).toBe(200);
  });

  test('sign-in and sign-out are logged and stamp the last sign-in', async () => {
    const c = await admin(t, 'نگار');
    await c.post('/api/auth/logout');
    const mine = t.db.select().from(activityLog).where(eq(activityLog.userId, c.userId)).all();
    expect(mine.map((m) => m.action)).toEqual(['login', 'logout']);
    expect(mine[0]!.ip).toBeTruthy();
    expect(t.db.select().from(users).where(eq(users.id, c.userId)).get()!.lastLoginAt).toBeTruthy();
  });

  test('display settings are saved per user', async () => {
    const c = await admin(t);
    const res = await c.patch('/api/me/settings', { digits: 'persian' });
    expect(res.data.user.settings.digits).toBe('persian');
    expect((await c.get('/api/me')).data.user.settings).toMatchObject({
      digits: 'persian',
      calendar: 'jalali',
    });
    expect((await c.patch('/api/me/settings', { digits: 'roman' })).status).toBe(400);
  });
});

describe('sign-in rate limit', () => {
  const t = startTestServer({ loginMax: 3 });

  test('too many attempts on one username are refused', async () => {
    await createUser(t.db, { name: 'هدف', username: 'target', password: PASSWORD, roleId: adminRoleId(t) });
    const anon = t.client();
    for (let i = 0; i < 3; i++) {
      expect(
        (await anon.post('/api/auth/login', { username: 'target', password: 'bad-bad-bad' })).status,
      ).toBe(401);
    }
    const blocked = await anon.post('/api/auth/login', { username: 'target', password: PASSWORD });
    expect(blocked.status).toBe(429);
  });
});
