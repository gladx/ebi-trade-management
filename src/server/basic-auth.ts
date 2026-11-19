import { timingSafeEqual } from 'node:crypto';

/*
 * An optional HTTP Basic Auth gate in front of the whole app (page, files and API), before its own sign-in:
 * set BASIC_AUTH_USER and BASIC_AUTH_PASSWORD. The browser asks once and sends it with every request after.
 * A second lock for a server open to the internet; it never replaces the users and roles inside.
 */

type Env = Record<string, string | undefined>;
export type BasicAuth = { user: string; password: string; realm: string };

/** The gate's credentials from the environment, or null when it is off; a half-set pair is an error. */
export function basicAuthFromEnv(env: Env = process.env): BasicAuth | null {
  const user = env.BASIC_AUTH_USER?.trim();
  const password = env.BASIC_AUTH_PASSWORD;
  if (!user && !password) return null;
  if (!user || !password) throw new Error('Set both BASIC_AUTH_USER and BASIC_AUTH_PASSWORD (or neither).');
  if (user.includes(':')) throw new Error('BASIC_AUTH_USER may not contain «:».');
  return { user, password, realm: env.BASIC_AUTH_REALM?.trim() || 'Nasab Cargo' };
}

const hash = (s: string) => new Bun.CryptoHasher('sha256').update(s).digest();
/** Compares in constant time, so the answer's timing says nothing about how much of a guess was right. */
const same = (a: string, b: string) => timingSafeEqual(hash(a), hash(b));

/** Whether a request carries the gate's credentials. */
export function authorized(req: Request, auth: BasicAuth): boolean {
  const header = req.headers.get('authorization') ?? '';
  const m = /^Basic\s+([A-Za-z0-9+/=]+)$/i.exec(header.trim());
  if (!m) return false;
  let decoded: string;
  try {
    decoded = Buffer.from(m[1]!, 'base64').toString('utf8');
  } catch {
    return false;
  }
  const i = decoded.indexOf(':');
  if (i < 0) return false;
  // Both compared, always, so a wrong user takes as long as a wrong password.
  const userOk = same(decoded.slice(0, i), auth.user);
  const passwordOk = same(decoded.slice(i + 1), auth.password);
  return userOk && passwordOk;
}

export function challenge(auth: BasicAuth): Response {
  return new Response('Authentication required.', {
    status: 401,
    headers: {
      'www-authenticate': `Basic realm="${auth.realm.replace(/"/g, '')}", charset="UTF-8"`,
      'cache-control': 'no-store',
    },
  });
}

// biome-ignore lint/suspicious/noExplicitAny: Bun's route handlers take (req, server) in many shapes
type Handler = (req: any, server: any) => Response | Promise<Response>;

/**
 * Puts the gate in front of every handler of a Bun.serve route table (plain functions and per-method
 * objects). Other values (a dev-server HTML bundle, a static Response) cannot be wrapped and are returned as
 * they are; `index.ts` serves the built client as functions, so in production nothing is left out.
 */
export function guardRoutes<R extends Record<string, unknown>>(routes: R, auth: BasicAuth | null): R {
  if (!auth) return routes;
  const wrap =
    (fn: Handler): Handler =>
    (req, server) =>
      authorized(req, auth) ? fn(req, server) : challenge(auth);
  const out: Record<string, unknown> = {};
  for (const [path, value] of Object.entries(routes)) {
    if (typeof value === 'function') out[path] = wrap(value as Handler);
    else if (value && typeof value === 'object' && !(value instanceof Response) && !('index' in value)) {
      out[path] = Object.fromEntries(
        Object.entries(value).map(([method, fn]) => [
          method,
          typeof fn === 'function' ? wrap(fn as Handler) : fn,
        ]),
      );
    } else out[path] = value;
  }
  return out as R;
}
