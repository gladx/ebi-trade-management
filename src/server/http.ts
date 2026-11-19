import type { BunRequest, Server } from 'bun';
import { type z, ZodError, type ZodType } from 'zod';

import type { ApiErrorBody } from '../shared/api-types';
import { ERROR_COPY } from '../shared/copy';
import { can, isPastEditWindow, type Level, type Section } from '../shared/permissions';
import { readSession, SESSION_COOKIE, sessionCookie, type SessionUser } from './auth';
import type { DB } from './db';
import type { DocumentRenderer } from './documents';
import type { RateLimiter } from './rate-limit';

export type Deps = {
  db: DB;
  /** Login attempts per username. */
  loginLimiter: RateLimiter;
  /** Login attempts per client IP (looser; shared NATs). */
  ipLimiter: RateLimiter;
  /** PDF of statements (Takumi, see documents/). */
  renderer: DocumentRenderer;
  /** Public origin, e.g. http://localhost:3100. */
  appOrigin: string;
  secureCookies: boolean;
  /**
   * Behind a reverse proxy (nginx): take the client's address from X-Real-IP / X-Forwarded-For, which only
   * the proxy may set. Off, every request would seem to come from the proxy, and the sign-in limit per
   * address would lock everyone out at once.
   */
  trustProxy?: boolean;
};

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}

export const notFound = () => new ApiError(404, 'NOT_FOUND', 'پیدا نشد.');
export const forbidden = () => new ApiError(403, 'FORBIDDEN', ERROR_COPY.FORBIDDEN!);
/** A 400 on one field, shown under it by the form. */
export const invalid = (field: string, message: string) =>
  new ApiError(400, 'VALIDATION', message, { [field]: message });

export type Ctx = {
  req: BunRequest;
  url: URL;
  params: Record<string, string>;
  ip: string;
  userAgent: string | null;
  deps: Deps;
  db: DB;
  /** Serialized Set-Cookie values appended to the response. */
  cookies: string[];
};

export type AuthedCtx = Ctx & { user: SessionUser; sessionId: string };

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
type RouteFn = (req: BunRequest, server: Server<undefined>) => Promise<Response>;
export type RouteTable = Record<string, Partial<Record<Method, RouteFn>>>;
type Need = { section: Section; level: Level };

const UNSAFE = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

export function errorResponse(
  status: number,
  code: string,
  message: string,
  fields?: Record<string, string>,
) {
  const body: ApiErrorBody = { error: { code, message, ...(fields ? { fields } : {}) } };
  return Response.json(body, { status });
}

function zodFields(err: ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of err.issues) {
    const key = issue.path.join('.') || '_';
    fields[key] ??= issue.message;
  }
  return fields;
}

/**
 * Reject cross-site writes: browsers always send Origin on fetch POST/PATCH/DELETE. The configured
 * public origin (APP_ORIGIN) also counts, because behind a TLS reverse proxy Bun sees http://host while
 * the browser sends https://host.
 */
function checkOrigin(req: Request, url: URL, appOrigin: string) {
  const origin = req.headers.get('origin');
  if (origin && origin !== url.origin && origin !== appOrigin) {
    throw new ApiError(403, 'BAD_ORIGIN', 'درخواست از مبدأ نامعتبر است.');
  }
}

export async function parseBody<S extends ZodType>(ctx: Ctx, schema: S): Promise<z.output<S>> {
  let raw: unknown;
  try {
    raw = await ctx.req.json();
  } catch {
    throw new ApiError(400, 'BAD_JSON', 'بدنهٔ درخواست نامعتبر است.');
  }
  return schema.parse(raw);
}

export function parseQuery<S extends ZodType>(ctx: Ctx, schema: S): z.output<S> {
  const obj: Record<string, string> = {};
  for (const [k, v] of ctx.url.searchParams) if (v !== '') obj[k] = v;
  return schema.parse(obj);
}

export function paramId(ctx: Ctx, name = 'id'): number {
  const n = Number(ctx.params[name]);
  if (!Number.isSafeInteger(n) || n <= 0) throw notFound();
  return n;
}

/** Throws 403 unless the user's role reaches `level` in `section`. */
export function requirePermission(ctx: AuthedCtx, section: Section, level: Level) {
  if (!can(ctx.user.permissions, section, level)) throw forbidden();
}

/** Throws 403 unless the user holds the system «مدیر سیستم» role. */
export function requireSystem(ctx: AuthedCtx) {
  if (!ctx.user.role.system) throw forbidden();
}

/**
 * Throws 403 when a money record recorded at `createdAt` is past the edit window of the user's role
 * (roles.editWindowDays): it can then no longer be edited, deleted, restored or given receipts by them.
 */
export function requireEditWindow(ctx: AuthedCtx, createdAt: string) {
  const { role } = ctx.user;
  if (role.system || !isPastEditWindow(createdAt, role.editWindowDays)) return;
  throw new ApiError(
    403,
    'EDIT_WINDOW_PASSED',
    `مهلت ${role.editWindowDays} روزهٔ نقش «${role.name}» برای تغییر این رکورد گذشته است.`,
  );
}

function clientIp(req: Request, server: Server<undefined> | undefined, trustProxy?: boolean): string {
  if (trustProxy) {
    const forwarded =
      req.headers.get('x-real-ip')?.trim() || req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
    if (forwarded) return forwarded.slice(0, 64);
  }
  return server?.requestIP(req)?.address ?? 'unknown';
}

export function createRouter(deps: Deps) {
  const routes: RouteTable = {};

  function wrap<C extends Ctx>(handler: (ctx: C) => unknown, auth: boolean, need?: Need): RouteFn {
    return async (req, server) => {
      const url = new URL(req.url);
      const ctx: Ctx = {
        req,
        url,
        params: (req.params ?? {}) as Record<string, string>,
        ip: clientIp(req, server, deps.trustProxy),
        userAgent: req.headers.get('user-agent')?.slice(0, 300) ?? null,
        deps,
        db: deps.db,
        cookies: [],
      };
      try {
        if (UNSAFE.has(req.method)) checkOrigin(req, url, deps.appOrigin);
        if (auth) {
          const token = req.cookies.get(SESSION_COOKIE);
          const session = token ? readSession(deps.db, token) : null;
          if (!session) throw new ApiError(401, 'UNAUTHENTICATED', ERROR_COPY.UNAUTHENTICATED!);
          if (session.refreshed) ctx.cookies.push(sessionCookie(token!, deps.secureCookies));
          Object.assign(ctx, { user: session.user, sessionId: session.id });
          if (need) requirePermission(ctx as AuthedCtx, need.section, need.level);
        }
        const result = await handler(ctx as C);
        const res =
          result instanceof Response
            ? result
            : result === undefined
              ? new Response(null, { status: 204 })
              : Response.json(result);
        for (const c of ctx.cookies) res.headers.append('set-cookie', c);
        return res;
      } catch (err) {
        if (err instanceof ApiError) return errorResponse(err.status, err.code, err.message, err.fields);
        if (err instanceof ZodError) {
          const fields = zodFields(err);
          return errorResponse(400, 'VALIDATION', Object.values(fields)[0] ?? 'ورودی نامعتبر است.', fields);
        }
        console.error(err);
        return errorResponse(500, 'INTERNAL', 'خطایی پیش آمد. دوباره تلاش کنید.');
      }
    };
  }

  function add(method: Method, path: string, fn: RouteFn) {
    routes[path] ??= {};
    routes[path][method] = fn;
  }

  return {
    routes,
    /** Public (unauthenticated) route. */
    open(method: Method, path: string, handler: (ctx: Ctx) => unknown) {
      add(method, path, wrap(handler, false));
    },
    /** Any signed-in user, whatever their role. */
    authed(method: Method, path: string, handler: (ctx: AuthedCtx) => unknown) {
      add(method, path, wrap(handler, true));
    },
    /** A signed-in user whose role reaches `level` in `section`; others get 403 FORBIDDEN. */
    guarded(
      method: Method,
      path: string,
      section: Section,
      level: Level,
      handler: (ctx: AuthedCtx) => unknown,
    ) {
      add(method, path, wrap(handler, true, { section, level }));
    },
  };
}

export type Router = ReturnType<typeof createRouter>;
