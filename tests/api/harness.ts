import { afterAll } from 'bun:test';

import { eq } from 'drizzle-orm';

import { createApi } from '../../src/server/app';
import { SESSION_COOKIE } from '../../src/server/auth';
import { openDb } from '../../src/server/db';
import { roles } from '../../src/server/db/schema';
import { createDocumentRenderer } from '../../src/server/documents';
import { createRateLimiter } from '../../src/server/rate-limit';
import { createUser } from '../../src/server/setup';
import type { Permissions } from '../../src/shared/permissions';

export const PASSWORD = 'secret-pass-1';

/** Real Bun.serve on a random port with an in-memory SQLite database. */
export function startTestServer(opts: { loginMax?: number } = {}) {
  const db = openDb(':memory:');
  const api = createApi({
    db,
    loginLimiter: createRateLimiter({ max: opts.loginMax ?? 1000, windowMs: 60_000 }),
    ipLimiter: createRateLimiter({ max: 10_000, windowMs: 60_000 }),
    renderer: createDocumentRenderer(),
    appOrigin: 'http://trade.test',
    secureCookies: false,
  });
  const server = Bun.serve({ port: 0, routes: { ...api.routes, '/api/*': api.notFound } });
  afterAll(() => server.stop(true));
  const base = server.url.origin;
  return { db, server, base, client: () => new Client(base) };
}

export type TestServer = ReturnType<typeof startTestServer>;

/** Minimal cookie-keeping JSON client. */
export class Client {
  cookie = '';
  constructor(readonly base: string) {}

  async req<T = any>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const form = body instanceof FormData;
    const res = await fetch(this.base + path, {
      method,
      headers: {
        ...(body === undefined || form ? {} : { 'content-type': 'application/json' }),
        ...(this.cookie ? { cookie: this.cookie } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : form ? body : JSON.stringify(body),
    });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const [name, value] = pair!.split('=');
      if (name === SESSION_COOKIE) this.cookie = value ? `${SESSION_COOKIE}=${value}` : '';
    }
    const type = res.headers.get('content-type') ?? '';
    const data = type.includes('json') ? ((await res.json()) as T) : (undefined as T);
    return { status: res.status, data, res };
  }
  get<T = any>(path: string) {
    return this.req<T>('GET', path);
  }
  post<T = any>(path: string, body?: unknown) {
    return this.req<T>('POST', path, body ?? {});
  }
  patch<T = any>(path: string, body: unknown) {
    return this.req<T>('PATCH', path, body);
  }
  del<T = any>(path: string) {
    return this.req<T>('DELETE', path);
  }
}

let n = 0;

/** Creates a user with the system «مدیر» role and returns a signed-in client. */
export async function admin(t: TestServer, name = 'مدیر آزمون') {
  const username = `admin${++n}`;
  const user = await createUser(t.db, { name, username, password: PASSWORD });
  const c = t.client();
  const res = await c.post('/api/auth/login', { username, password: PASSWORD });
  if (res.status !== 200) throw new Error(`login failed: ${JSON.stringify(res.data)}`);
  return Object.assign(c, { username, userId: user.id });
}

/** Creates a role with the given permissions (others «none»), a user holding it, and signs them in. */
export async function member(t: TestServer, permissions: Partial<Permissions>, name = 'کاربر آزمون') {
  const role = t.db
    .insert(roles)
    .values({ name: `role-${++n}`, permissions: permissions as Permissions })
    .returning()
    .get();
  const username = `user${n}`;
  const user = await createUser(t.db, { name, username, password: PASSWORD, roleId: role.id });
  const c = t.client();
  const res = await c.post('/api/auth/login', { username, password: PASSWORD });
  if (res.status !== 200) throw new Error(`login failed: ${JSON.stringify(res.data)}`);
  return Object.assign(c, { username, userId: user.id, roleId: role.id });
}

export const adminRoleId = (t: TestServer) =>
  t.db.select().from(roles).where(eq(roles.system, true)).get()!.id;
