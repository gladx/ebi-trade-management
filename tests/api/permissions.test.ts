import { describe, expect, test } from 'bun:test';

import { todayISO } from '../../src/shared/format';
import { admin, adminRoleId, member, PASSWORD, startTestServer } from './harness';

const today = todayISO();

describe('roles and permissions', () => {
  const t = startTestServer();

  test('a fresh database has the system role and three starter roles', async () => {
    const boss = await admin(t);
    const { roles } = (await boss.get('/api/roles')).data;
    expect(roles.map((r: any) => r.name)).toEqual(['مدیر سیستم', 'مدیر', 'حسابدار', 'مشاهده‌گر']);
    expect(roles[0].system).toBe(true);
    expect(roles[0].permissions.deposits).toBe('delete');
    // The owner runs the business and sees who the users are; defining them is the technical manager's.
    expect(roles[1]).toMatchObject({ system: false, editWindowDays: null });
    expect(roles[1].permissions).toMatchObject({ deposits: 'delete', settings: 'edit', users: 'view' });
    expect(roles[2].editWindowDays).toBe(10);
    expect(roles[3].permissions.deposits).toBe('view');
  });

  test('a view-only role reads but every write is 403', async () => {
    const boss = await admin(t);
    const customer = (await boss.post('/api/customers', { code: 'P1', name: 'مشتری دسترسی' })).data.customer;
    const deposit = (
      await boss.post('/api/deposits', { customerId: customer.id, occurredOn: today, amountMinor: 1_000_000 })
    ).data.deposit;

    const viewer = await member(t, { customers: 'view', deposits: 'view', havalehs: 'view' });
    expect((await viewer.get('/api/customers')).status).toBe(200);
    expect((await viewer.get('/api/deposits')).status).toBe(200);

    const body = { customerId: customer.id, occurredOn: today, amountMinor: 500_000 };
    const writes = [
      await viewer.post('/api/customers', { code: 'P2', name: 'x' }),
      await viewer.patch(`/api/customers/${customer.id}`, { name: 'y' }),
      await viewer.post('/api/deposits', body),
      await viewer.patch(`/api/deposits/${deposit.id}`, body),
      await viewer.del(`/api/deposits/${deposit.id}`),
      await viewer.post(`/api/deposits/${deposit.id}/restore`),
    ];
    for (const w of writes) {
      expect(w.status).toBe(403);
      expect(w.data.error.code).toBe('FORBIDDEN');
    }
    // Untouched.
    expect((await boss.get(`/api/deposits/${deposit.id}`)).data.deposit.amountMinor).toBe(1_000_000);
  });

  test('a section without access is closed even for reading', async () => {
    const c = await member(t, { deposits: 'edit' });
    for (const path of [
      '/api/customers',
      '/api/havalehs',
      '/api/payouts',
      '/api/invoices',
      '/api/suppliers',
      '/api/exchangers',
      '/api/users',
      '/api/roles',
      '/api/activity',
      '/api/reports/balances',
    ]) {
      expect((await c.get(path)).status).toBe(403);
    }
    expect((await c.get('/api/deposits')).status).toBe(200);
    // Pickers work for everyone, so a deposit can still be given a customer.
    expect((await c.get('/api/lookup')).status).toBe(200);
  });

  test('edit does not include delete', async () => {
    const boss = await admin(t);
    const customer = (await boss.post('/api/customers', { code: 'P3', name: 'مشتری ویرایش' })).data.customer;
    const editor = await member(t, { deposits: 'edit' });
    const body = { customerId: customer.id, occurredOn: today, amountMinor: 700_000 };
    const created = await editor.post('/api/deposits', body);
    expect(created.status).toBe(201);
    const id = created.data.deposit.id;
    expect((await editor.patch(`/api/deposits/${id}`, { ...body, amountMinor: 800_000 })).status).toBe(200);
    expect((await editor.del(`/api/deposits/${id}`)).status).toBe(403);
    const deleter = await member(t, { deposits: 'delete' });
    expect((await deleter.del(`/api/deposits/${id}`)).status).toBe(204);
  });

  test('changing a role takes effect on the next request of its users', async () => {
    const boss = await admin(t);
    const c = await member(t, { suppliers: 'view' });
    expect((await c.post('/api/suppliers', { name: 'فروشنده' })).status).toBe(403);
    const patched = await boss.patch(`/api/roles/${c.roleId}`, {
      name: 'خرید',
      permissions: { suppliers: 'edit', reports: 'delete', nonsense: 'edit' },
    });
    expect(patched.status).toBe(200);
    // Normalised: reports stops at view, unknown sections are dropped.
    expect(patched.data.role.permissions.reports).toBe('view');
    expect(patched.data.role.permissions.nonsense).toBeUndefined();
    expect((await c.post('/api/suppliers', { name: 'فروشنده' })).status).toBe(201);
    expect((await c.get('/api/me')).data.user.permissions.suppliers).toBe('edit');
  });

  test('the system role cannot be changed or removed; a role in use cannot be removed', async () => {
    const boss = await admin(t);
    const adminRole = adminRoleId(t);
    const patch = await boss.patch(`/api/roles/${adminRole}`, { name: 'x', permissions: {} });
    expect(patch.status).toBe(409);
    expect((await boss.del(`/api/roles/${adminRole}`)).status).toBe(409);

    const c = await member(t, { deposits: 'view' });
    const inUse = await boss.del(`/api/roles/${c.roleId}`);
    expect(inUse.status).toBe(409);
    expect(inUse.data.error.code).toBe('ROLE_IN_USE');

    const spare = (await boss.post('/api/roles', { name: 'موقت', permissions: { deposits: 'view' } })).data
      .role;
    expect((await boss.del(`/api/roles/${spare.id}`)).status).toBe(204);
    expect((await boss.post('/api/roles', { name: 'حسابدار', permissions: {} })).status).toBe(400);
  });
});

describe('managing users', () => {
  const t = startTestServer();

  test('a manager creates a user, who signs in with the given role', async () => {
    const boss = await admin(t);
    const { roles } = (await boss.get('/api/roles')).data;
    const accountant = roles.find((r: any) => r.name === 'حسابدار');
    const res = await boss.post('/api/users', {
      name: 'مریم حسابدار',
      username: 'Maryam',
      password: PASSWORD,
      roleId: accountant.id,
    });
    expect(res.status).toBe(201);
    expect(res.data.user.username).toBe('maryam');
    expect(res.data.user.passwordHash).toBeUndefined();
    const dup = await boss.post('/api/users', {
      name: 'x',
      username: 'maryam',
      password: PASSWORD,
      roleId: accountant.id,
    });
    expect(dup.status).toBe(400);
    expect(dup.data.error.fields.username).toBeDefined();

    const c = t.client();
    expect((await c.post('/api/auth/login', { username: 'maryam', password: PASSWORD })).status).toBe(200);
    const me = (await c.get('/api/me')).data.user;
    expect(me.role.name).toBe('حسابدار');
    expect(me.permissions.deposits).toBe('edit');
    expect(me.permissions.users).toBe('none');
    expect((await c.get('/api/users')).status).toBe(403);
  });

  test('a password reset by a manager signs the user out everywhere', async () => {
    const boss = await admin(t);
    const c = await member(t, { deposits: 'view' });
    expect((await boss.patch(`/api/users/${c.userId}`, { password: 'reset-by-boss' })).status).toBe(200);
    expect((await c.get('/api/me')).status).toBe(401);
    expect(
      (await t.client().post('/api/auth/login', { username: c.username, password: 'reset-by-boss' })).status,
    ).toBe(200);
  });

  test('nobody disables themselves, changes their own role, or removes the last manager', async () => {
    const t2 = startTestServer();
    const boss = await admin(t2);
    const { roles } = (await boss.get('/api/roles')).data;
    const viewer = roles.find((r: any) => r.name === 'مشاهده‌گر');
    expect((await boss.patch(`/api/users/${boss.userId}`, { disabled: true })).data.error.code).toBe(
      'SELF_DISABLE',
    );
    expect((await boss.patch(`/api/users/${boss.userId}`, { roleId: viewer.id })).data.error.code).toBe(
      'SELF_ROLE',
    );
    // A second manager may be demoted while the first remains; then the first is the last one.
    const second = await admin(t2);
    expect((await boss.patch(`/api/users/${second.userId}`, { roleId: viewer.id })).status).toBe(200);
    const third = await admin(t2);
    expect((await third.patch(`/api/users/${boss.userId}`, { disabled: true })).status).toBe(200);
    const last = await boss.get('/api/me');
    expect(last.status).toBe(401);
    // «third» is now the only active technical manager; for a user manager who is not one, they are not there.
    const helper = await member(t2, { users: 'edit' });
    const res = await helper.patch(`/api/users/${third.userId}`, { disabled: true });
    expect(res.status).toBe(404);
    expect((await third.get('/api/me')).status).toBe(200);
  });
});
