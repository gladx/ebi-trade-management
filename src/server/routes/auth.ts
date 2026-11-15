import { eq } from 'drizzle-orm';

import { DEFAULT_SETTINGS } from '../../shared/format';
import { loginInput, passwordChangeInput, profilePatch, userSettingsPatch } from '../../shared/schemas';
import { toLatinDigits } from '../../shared/text';
import { logActivity } from '../activity';
import {
  clearedSessionCookie,
  createSession,
  deleteSession,
  deleteUserSessions,
  hashPassword,
  readSession,
  sessionCookie,
  verifyPassword,
} from '../auth';
import { users } from '../db/schema';
import { ApiError, parseBody, type Router } from '../http';
import { meOf, nowIso } from '../repo';

const BAD_LOGIN = 'نام کاربری یا رمز عبور درست نیست.';
/** Verified when the username is unknown, so both failures take the same time. */
const DUMMY_HASH = Bun.password.hashSync('not-a-real-password', { algorithm: 'argon2id' });

export function registerAuthRoutes(r: Router) {
  r.open('POST', '/api/auth/login', async (ctx) => {
    const input = await parseBody(ctx, loginInput);
    const username = toLatinDigits(input.username).toLowerCase();
    const { loginLimiter, ipLimiter } = ctx.deps;
    if (!ipLimiter.hit(ctx.ip) || !loginLimiter.hit(username)) {
      throw new ApiError(429, 'RATE_LIMITED', 'تلاش‌های ورود زیاد بود. چند دقیقهٔ دیگر دوباره امتحان کنید.');
    }
    const user = ctx.db.select().from(users).where(eq(users.username, username)).get();
    const ok = await verifyPassword(input.password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) {
      logActivity(ctx.db, ctx, {
        action: 'login_failed',
        entity: 'session',
        userId: user?.id ?? null,
        summary: `ورود ناموفق با نام کاربری «${username}».`,
      });
      throw new ApiError(401, 'BAD_CREDENTIALS', BAD_LOGIN, { password: BAD_LOGIN });
    }
    if (user.disabledAt) {
      logActivity(ctx.db, ctx, {
        action: 'login_failed',
        entity: 'session',
        userId: user.id,
        summary: `ورود «${user.name}» رد شد: حساب غیرفعال است.`,
      });
      throw new ApiError(403, 'USER_DISABLED', 'حساب کاربری شما غیرفعال شده است. با مدیر تماس بگیرید.');
    }
    loginLimiter.reset(username);
    const token = ctx.db.transaction((tx) => {
      tx.update(users).set({ lastLoginAt: nowIso() }).where(eq(users.id, user.id)).run();
      logActivity(tx, ctx, {
        action: 'login',
        entity: 'session',
        userId: user.id,
        summary: `«${user.name}» وارد شد.`,
      });
      return createSession(tx, user.id);
    });
    ctx.cookies.push(sessionCookie(token, ctx.deps.secureCookies));
    const session = readSession(ctx.db, token)!;
    return { user: meOf(ctx.db, session.user) };
  });

  r.authed('POST', '/api/auth/logout', (ctx) => {
    ctx.db.transaction((tx) => {
      deleteSession(tx, ctx.sessionId);
      logActivity(tx, ctx, { action: 'logout', entity: 'session', summary: `«${ctx.user.name}» خارج شد.` });
    });
    ctx.cookies.push(clearedSessionCookie(ctx.deps.secureCookies));
  });

  r.authed('GET', '/api/me', (ctx) => ({ user: meOf(ctx.db, ctx.user) }));

  /** One's own display name. */
  r.authed('PATCH', '/api/me', async (ctx) => {
    const input = await parseBody(ctx, profilePatch);
    ctx.db.transaction((tx) => {
      tx.update(users).set({ name: input.name }).where(eq(users.id, ctx.user.id)).run();
      if (input.name !== ctx.user.name) {
        logActivity(tx, ctx, {
          action: 'update',
          entity: 'user',
          entityId: ctx.user.id,
          summary: 'نام نمایشی خود را تغییر داد.',
          changes: [{ label: 'نام', from: ctx.user.name, to: input.name }],
        });
      }
    });
    return { user: meOf(ctx.db, { ...ctx.user, name: input.name }) };
  });

  /** Calendar, digits and theme: display preferences, not logged. */
  r.authed('PATCH', '/api/me/settings', async (ctx) => {
    const patch = await parseBody(ctx, userSettingsPatch);
    const settings = { ...DEFAULT_SETTINGS, ...ctx.user.settings, ...patch };
    ctx.db.update(users).set({ settings }).where(eq(users.id, ctx.user.id)).run();
    return { user: meOf(ctx.db, { ...ctx.user, settings }) };
  });

  /** One's own password; signs out every other session. */
  r.authed('POST', '/api/me/password', async (ctx) => {
    const input = await parseBody(ctx, passwordChangeInput);
    if (!(await verifyPassword(input.current, ctx.user.passwordHash))) {
      const message = 'رمز عبور فعلی درست نیست.';
      throw new ApiError(400, 'VALIDATION', message, { current: message });
    }
    const passwordHash = await hashPassword(input.next);
    ctx.db.transaction((tx) => {
      tx.update(users).set({ passwordHash }).where(eq(users.id, ctx.user.id)).run();
      deleteUserSessions(tx, ctx.user.id, ctx.sessionId);
      logActivity(tx, ctx, {
        action: 'password',
        entity: 'user',
        entityId: ctx.user.id,
        summary: 'رمز عبور خود را تغییر داد.',
      });
    });
  });
}
