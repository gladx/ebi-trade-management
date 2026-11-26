import { describe, expect, test } from 'bun:test';

import { eq } from 'drizzle-orm';

import { deposits, roles } from '../../src/server/db/schema';
import { todayISO } from '../../src/shared/format';
import { admin, member, PASSWORD, startTestServer, type TestServer } from './harness';

const today = todayISO();
const DAY = 24 * 60 * 60 * 1000;

/** Signs in a user holding one of the starter roles. */
async function withRole(
  t: TestServer,
  boss: Awaited<ReturnType<typeof admin>>,
  roleName: string,
  username: string,
) {
  const role = (await boss.get('/api/roles')).data.roles.find((r: any) => r.name === roleName);
  const made = await boss.post('/api/users', {
    name: roleName,
    username,
    password: PASSWORD,
    roleId: role.id,
  });
  const c = t.client();
  await c.post('/api/auth/login', { username, password: PASSWORD });
  return Object.assign(c, { userId: made.data.user.id as number, roleId: role.id as number });
}

describe('the technical manager («مدیر سیستم»)', () => {
  const t = startTestServer();

  test('is not there for anyone else: not in the users, not in the roles, not by id', async () => {
    const tech = await admin(t, 'فنی پنهان');
    const manager = await member(t, { users: 'edit' });

    const seen = (await manager.get('/api/users')).data.users;
    expect(seen.some((u: any) => u.id === tech.userId)).toBe(false);
    expect(seen.every((u: any) => !u.system)).toBe(true);
    expect((await manager.get('/api/roles')).data.roles.some((r: any) => r.system)).toBe(false);
    expect((await manager.patch(`/api/users/${tech.userId}`, { name: 'x' })).status).toBe(404);
    expect((await manager.patch(`/api/users/${tech.userId}`, { password: 'new-pass-123' })).status).toBe(404);

    // Another technical manager sees them.
    const other = await admin(t);
    const all = (await other.get('/api/users')).data.users;
    expect(all.find((u: any) => u.id === tech.userId)).toMatchObject({
      system: true,
      roleName: 'مدیر سیستم',
    });
  });

  test('alone defines roles; a user manager cannot create, change or remove one', async () => {
    const tech = await admin(t);
    const manager = await member(t, { users: 'edit', deposits: 'view' });
    const body = { name: 'نقش دلخواه', permissions: { deposits: 'delete', users: 'edit' } };
    expect((await manager.post('/api/roles', body)).status).toBe(403);
    expect((await manager.patch(`/api/roles/${manager.roleId}`, body)).status).toBe(403);
    expect((await manager.del(`/api/roles/${manager.roleId}`)).status).toBe(403);
    // …so nobody widens their own role.
    expect((await manager.get('/api/me')).data.user.permissions.deposits).toBe('view');
    expect((await tech.post('/api/roles', body)).status).toBe(201);
  });

  test('a user manager hands out no more than they have', async () => {
    const tech = await admin(t);
    const all = (await tech.get('/api/roles')).data.roles;
    const system = all.find((r: any) => r.system);
    const owner = all.find((r: any) => r.name === 'مدیر');
    const viewer = all.find((r: any) => r.name === 'مشاهده‌گر');
    const manager = await member(t, {
      users: 'edit',
      customers: 'view',
      deposits: 'view',
      havalehs: 'view',
      payouts: 'view',
      invoices: 'view',
      suppliers: 'view',
      exchangers: 'view',
      reports: 'view',
    });
    const make = (roleId: number, username: string) =>
      manager.post('/api/users', { name: 'تازه', username, password: PASSWORD, roleId });

    // Within their own access: fine.
    const ok = await make(viewer.id, 'newviewer');
    expect(ok.status).toBe(201);
    // More than they have: refused. The system role does not exist for them.
    const above = await make(owner.id, 'newowner');
    expect(above.status).toBe(403);
    expect(above.data.error.code).toBe('ROLE_ABOVE_YOU');
    expect((await make(system.id, 'newtech')).status).toBe(400);
    expect((await manager.patch(`/api/users/${ok.data.user.id}`, { roleId: owner.id })).status).toBe(403);

    // A user with more than them is out of their hands.
    const boss = await withRole(t, tech, 'مدیر', 'owner1');
    const touch = await manager.patch(`/api/users/${boss.userId}`, { password: 'taken-over-1' });
    expect(touch.status).toBe(403);
    expect(touch.data.error.code).toBe('USER_ABOVE_YOU');
    expect((await manager.patch(`/api/users/${boss.userId}`, { disabled: true })).status).toBe(403);
    expect((await boss.get('/api/me')).status).toBe(200);
  });

  test('narrows the owner: the «مدیر» role is an ordinary one', async () => {
    const tech = await admin(t);
    const owner = await withRole(t, tech, 'مدیر', 'owner2');
    expect((await owner.get('/api/activity')).status).toBe(200);
    expect((await owner.get('/api/users')).status).toBe(200);
    // The owner sees the users, and cannot define them.
    expect(
      (
        await owner.post('/api/users', {
          name: 'x',
          username: 'byowner',
          password: PASSWORD,
          roleId: owner.roleId,
        })
      ).status,
    ).toBe(403);

    const current = (await tech.get('/api/roles')).data.roles.find((r: any) => r.id === owner.roleId);
    const narrowed = await tech.patch(`/api/roles/${owner.roleId}`, {
      name: 'مدیر',
      permissions: { ...current.permissions, activity: 'none', deposits: 'view' },
      editWindowDays: 30,
    });
    expect(narrowed.status).toBe(200);
    expect((await owner.get('/api/activity')).status).toBe(403);
    const me = (await owner.get('/api/me')).data.user;
    expect(me.permissions.deposits).toBe('view');
    expect(me.role).toMatchObject({ name: 'مدیر', system: false, editWindowDays: 30 });
    // The system role itself stays as it is.
    const sys = (await tech.get('/api/roles')).data.roles.find((r: any) => r.system);
    expect((await tech.patch(`/api/roles/${sys.id}`, { name: 'x', permissions: {} })).status).toBe(409);
  });

  test('stays out of the activity log others read, without anything being removed', async () => {
    const t2 = startTestServer();
    const tech = await admin(t2, 'فنی پنهان');
    const reader = await member(t2, { activity: 'view' }, 'خوانندهٔ لاگ');
    await tech.post('/api/customers', { code: 'S1', name: 'مشتری لاگ' });
    await tech.patch('/api/me', { name: 'فنی با نام تازه' });
    await t2.client().post('/api/auth/login', { username: tech.username, password: 'wrong-wrong' });

    const mine = (await tech.get('/api/activity')).data.items;
    expect(mine.some((i: any) => i.action === 'login' && i.userId === tech.userId)).toBe(true);
    expect(mine.some((i: any) => i.action === 'login_failed')).toBe(true);
    expect(mine.find((i: any) => i.entity === 'customer').userName).toBe('فنی با نام تازه');

    const theirs = (await reader.get('/api/activity')).data.items;
    // Their sign-ins and the lines about their own account are not shown…
    expect(theirs.some((i: any) => i.entity === 'session' && i.userId !== reader.userId)).toBe(false);
    expect(theirs.some((i: any) => i.entity === 'user')).toBe(false);
    expect(JSON.stringify(theirs)).not.toContain('فنی');
    // …and what they did in the books is, under the role's name.
    const line = theirs.find((i: any) => i.entity === 'customer');
    expect(line).toMatchObject({ userName: 'مدیر سیستم', userId: null, ip: null, userAgent: null });
    expect(line.summary).toContain('مشتری لاگ');
    // Neither their id nor their name finds them.
    expect((await reader.get(`/api/activity?userId=${tech.userId}`)).data.items).toHaveLength(0);
    expect((await reader.get('/api/activity?q=پنهان')).data.items).toHaveLength(0);
    expect((await reader.get('/api/activity/users')).data.users.map((u: any) => u.id)).toEqual([
      reader.userId,
    ]);
  });
});

describe('the edit window of a role', () => {
  const t = startTestServer();
  const rials = (tomans: number) => tomans * 10;
  /** Makes a record look as if it was recorded `days` days ago. */
  const age = (id: number, days: number) =>
    t.db
      .update(deposits)
      .set({ createdAt: new Date(Date.now() - days * DAY).toISOString() })
      .where(eq(deposits.id, id))
      .run();

  test('after its days a role can no longer edit, delete, restore or attach; before, it can', async () => {
    const tech = await admin(t);
    const customer = (await tech.post('/api/customers', { code: 'W1', name: 'مشتری مهلت' })).data.customer;
    const accountant = await member(t, { deposits: 'delete' }, 'حسابدار مهلت');
    t.db.update(roles).set({ editWindowDays: 10 }).where(eq(roles.id, accountant.roleId)).run();
    expect((await accountant.get('/api/me')).data.user.role.editWindowDays).toBe(10);

    const body = { customerId: customer.id, occurredOn: today, amountMinor: rials(1_000) };
    const fresh = (await accountant.post('/api/deposits', body)).data.deposit;
    const old = (await accountant.post('/api/deposits', body)).data.deposit;
    const gone = (await accountant.post('/api/deposits', body)).data.deposit;
    await accountant.del(`/api/deposits/${gone.id}`);
    age(fresh.id, 9);
    age(old.id, 11);
    age(gone.id, 11);

    const edit = { ...body, amountMinor: rials(2_000) };
    expect((await accountant.patch(`/api/deposits/${fresh.id}`, edit)).status).toBe(200);

    const late = await accountant.patch(`/api/deposits/${old.id}`, edit);
    expect(late.status).toBe(403);
    expect(late.data.error.code).toBe('EDIT_WINDOW_PASSED');
    expect(late.data.error.message).toContain('10');
    expect((await accountant.del(`/api/deposits/${old.id}`)).status).toBe(403);
    expect((await accountant.post(`/api/deposits/${gone.id}/restore`)).status).toBe(403);
    const form = new FormData();
    form.append(
      'file',
      new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 0])], 'a.png'),
    );
    expect((await accountant.post(`/api/attachments/deposit/${old.id}`, form)).status).toBe(403);
    // Who recorded it shows by name; a technical manager only as the role.
    expect((await accountant.get(`/api/deposits/${old.id}`)).data.deposit.createdByName).toBe('حسابدار مهلت');
    const byTech = (await tech.post('/api/deposits', body)).data.deposit;
    expect((await accountant.get(`/api/deposits/${byTech.id}`)).data.deposit.createdByName).toBe(
      'مدیر سیستم',
    );
    // Looking is still allowed, and so is recording new ones.
    expect((await accountant.get(`/api/deposits/${old.id}`)).data.deposit.amountMinor).toBe(rials(1_000));
    expect((await accountant.post('/api/deposits', body)).status).toBe(201);

    // The technical manager has no window; a role without one never locks.
    expect((await tech.patch(`/api/deposits/${old.id}`, edit)).status).toBe(200);
    const free = await member(t, { deposits: 'delete' });
    expect((await free.del(`/api/deposits/${old.id}`)).status).toBe(204);
  });

  test('is set per role by the technical manager, and logged', async () => {
    const tech = await admin(t);
    const made = await tech.post('/api/roles', {
      name: 'حسابدار شعبه',
      permissions: { deposits: 'edit' },
      editWindowDays: 3,
    });
    expect(made.data.role.editWindowDays).toBe(3);
    const id = made.data.role.id;
    const lifted = await tech.patch(`/api/roles/${id}`, {
      name: 'حسابدار شعبه',
      permissions: { deposits: 'edit' },
    });
    expect(lifted.data.role.editWindowDays).toBeNull();
    for (const bad of [0, -1, 1.5, 100_000]) {
      const res = await tech.patch(`/api/roles/${id}`, {
        name: 'حسابدار شعبه',
        permissions: {},
        editWindowDays: bad,
      });
      expect(res.status).toBe(400);
    }
    const log = (await tech.get('/api/activity?entity=role')).data.items;
    expect(log[0].changes).toContainEqual({ label: 'مهلت ویرایش', from: '3 روز', to: 'بدون محدودیت' });
  });
});
