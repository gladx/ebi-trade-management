import { describe, expect, test } from 'bun:test';

import { authorized, basicAuthFromEnv, guardRoutes } from '../../src/server/basic-auth';

const auth = { user: 'nasab', password: 'gate-pass-1', realm: 'Nasab Cargo' };
const req = (header?: string) =>
  new Request('http://x/', header ? { headers: { authorization: header } } : {});
const basic = (s: string) => `Basic ${Buffer.from(s).toString('base64')}`;

/** A route method's handler, made outside the test so the linter does not take it for a component. */
const getB = () => new Response('b');

describe('HTTP Basic Auth', () => {
  test('is off unless both are set; half a pair is an error', () => {
    expect(basicAuthFromEnv({})).toBeNull();
    expect(basicAuthFromEnv({ BASIC_AUTH_USER: 'a', BASIC_AUTH_PASSWORD: 'b' })).toMatchObject({ user: 'a' });
    expect(() => basicAuthFromEnv({ BASIC_AUTH_USER: 'a' })).toThrow();
    expect(() => basicAuthFromEnv({ BASIC_AUTH_PASSWORD: 'b' })).toThrow();
    expect(() => basicAuthFromEnv({ BASIC_AUTH_USER: 'a:b', BASIC_AUTH_PASSWORD: 'c' })).toThrow();
  });

  test('lets through only the right user and password', () => {
    expect(authorized(req(basic('nasab:gate-pass-1')), auth)).toBe(true);
    expect(authorized(req(basic('nasab:wrong')), auth)).toBe(false);
    expect(authorized(req(basic('other:gate-pass-1')), auth)).toBe(false);
    expect(authorized(req('Bearer x'), auth)).toBe(false);
    expect(authorized(req(), auth)).toBe(false);
    // A password may contain a colon.
    expect(authorized(req(basic('nasab:a:b')), { ...auth, password: 'a:b' })).toBe(true);
  });

  test('guards every handler of a route table', async () => {
    const routes = guardRoutes({ '/a': () => new Response('a'), '/b': { GET: getB } }, auth);
    const call = (fn: unknown, r: Request) => (fn as (r: Request, s: unknown) => Response)(r, undefined);
    const denied = call(routes['/a'], req());
    expect(denied.status).toBe(401);
    expect(denied.headers.get('www-authenticate')).toContain('Basic');
    expect(await call(routes['/a'], req(basic('nasab:gate-pass-1'))).text()).toBe('a');
    expect(call((routes['/b'] as Record<string, unknown>).GET, req()).status).toBe(401);
    // Off: the table is returned as it is.
    const plain = { '/a': () => new Response('a') };
    expect(guardRoutes(plain, null)).toBe(plain);
  });
});
