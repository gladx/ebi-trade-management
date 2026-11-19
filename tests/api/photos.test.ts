import { describe, expect, test } from 'bun:test';

import { admin, member, PASSWORD, startTestServer } from './harness';

/** A tiny valid PNG header: the server reads the type from the bytes. */
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const PDF = new TextEncoder().encode('%PDF-1.4 x');
const form = (bytes: Uint8Array) => {
  const f = new FormData();
  f.append('file', new File([bytes as BlobPart], 'p.png'));
  return f;
};

describe('profile pictures', () => {
  const t = startTestServer();

  test('a customer gets a picture, served by version, replaced and removed', async () => {
    const c = await admin(t);
    const customer = (await c.post('/api/customers', { code: 'P1', name: 'مشتری عکس‌دار' })).data.customer;
    expect(customer.photo).toBeNull();
    const set = await c.req('PUT', `/api/photos/customer/${customer.id}`, form(PNG));
    expect(set.status).toBe(200);
    const version = set.data.photo;
    expect((await c.get(`/api/customers/${customer.id}`)).data.customer.photo).toBe(version);
    expect((await c.get('/api/lookup')).data.customers.find((x: any) => x.id === customer.id).photo).toBe(
      version,
    );
    const img = await c.get(`/api/photos/customer/${customer.id}?v=${version}`);
    expect(img.res.headers.get('content-type')).toBe('image/png');

    expect((await c.req('PUT', `/api/photos/customer/${customer.id}`, form(PDF))).status).toBe(400);
    expect((await c.del(`/api/photos/customer/${customer.id}`)).status).toBe(204);
    expect((await c.get(`/api/customers/${customer.id}`)).data.customer.photo).toBeNull();
    expect((await c.get(`/api/photos/customer/${customer.id}`)).status).toBe(404);
  });

  test('pictures follow the section: view to see, edit to change', async () => {
    const c = await admin(t);
    const sup = (await c.post('/api/suppliers', { name: 'فروشگاه عکس' })).data.supplier;
    await c.req('PUT', `/api/photos/supplier/${sup.id}`, form(PNG));
    const viewer = await member(t, { suppliers: 'view' });
    expect((await viewer.get(`/api/photos/supplier/${sup.id}`)).status).toBe(200);
    expect((await viewer.req('PUT', `/api/photos/supplier/${sup.id}`, form(PNG))).status).toBe(403);
    const outsider = await member(t, { deposits: 'view' });
    expect((await outsider.get(`/api/photos/supplier/${sup.id}`)).status).toBe(403);
  });

  test('everyone sets their own; a technical manager is not there for others', async () => {
    const tech = await admin(t);
    const someone = await member(t, { deposits: 'view' });
    expect((await someone.req('PUT', `/api/photos/user/${someone.userId}`, form(PNG))).status).toBe(200);
    expect((await someone.get('/api/me')).data.user.photo).toBeTruthy();
    // Others' pictures are seen, not changed.
    expect((await tech.get(`/api/photos/user/${someone.userId}`)).status).toBe(200);
    expect((await someone.req('PUT', `/api/photos/user/${tech.userId}`, form(PNG))).status).toBe(404);
    await tech.req('PUT', `/api/photos/user/${tech.userId}`, form(PNG));
    expect((await someone.get(`/api/photos/user/${tech.userId}`)).status).toBe(404);
    // The technical manager changes anyone's.
    expect((await tech.del(`/api/photos/user/${someone.userId}`)).status).toBe(204);
  });

  test('a user has a description', async () => {
    const tech = await admin(t);
    const roles = (await tech.get('/api/roles')).data.roles;
    const made = await tech.post('/api/users', {
      name: 'کاربر با توضیح',
      username: 'noteduser',
      password: PASSWORD,
      roleId: roles.find((r: any) => r.name === 'مشاهده‌گر').id,
      note: 'مسئول شعبهٔ تبریز',
    });
    expect(made.data.user.note).toBe('مسئول شعبهٔ تبریز');
    const edited = await tech.patch(`/api/users/${made.data.user.id}`, { note: '' });
    expect(edited.data.user.note).toBeNull();
  });
});
