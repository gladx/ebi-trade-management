import { eq, lt } from 'drizzle-orm';

import { FULL_ACCESS, normalizePermissions, type Permissions } from '../shared/permissions';
import type { Conn, DB } from './db';
import { type RoleRow, roles, sessions, type UserRow, users } from './db/schema';

export const SESSION_COOKIE = 'tm_session';
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** Rolling sessions: extend at most once a day to avoid a write per request. */
const REFRESH_AFTER_MS = 24 * 60 * 60 * 1000;

export function hashPassword(password: string): Promise<string> {
  return Bun.password.hash(password, { algorithm: 'argon2id' });
}

export function verifyPassword(password: string, hash: string): Promise<boolean> {
  return Bun.password.verify(password, hash);
}

export function randomToken(bytes = 32): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(bytes))).toString('base64url');
}

export function sha256(value: string): string {
  return new Bun.CryptoHasher('sha256').update(value).digest('hex');
}

export function sessionCookie(token: string, secure: boolean): string {
  return new Bun.Cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: SESSION_TTL_MS / 1000,
  }).serialize();
}

export function clearedSessionCookie(secure: boolean): string {
  return new Bun.Cookie(SESSION_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: 0,
  }).serialize();
}

/** A role's effective permissions: the system role always has everything. */
export function rolePermissions(role: Pick<RoleRow, 'system' | 'permissions'>): Permissions {
  return role.system ? FULL_ACCESS : normalizePermissions(role.permissions);
}

export type SessionUser = UserRow & { role: RoleRow; permissions: Permissions };

export function createSession(db: Conn, userId: number): string {
  const token = randomToken();
  db.insert(sessions)
    .values({ id: sha256(token), userId, expiresAt: Date.now() + SESSION_TTL_MS })
    .run();
  return token;
}

/** The signed-in user of a cookie token; null when it is unknown, expired, or its user is disabled. */
export function readSession(db: DB, token: string) {
  const id = sha256(token);
  const row = db
    .select({ session: sessions, user: users, role: roles })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .innerJoin(roles, eq(roles.id, users.roleId))
    .where(eq(sessions.id, id))
    .get();
  if (!row) return null;
  const now = Date.now();
  if (row.session.expiresAt <= now || row.user.disabledAt) {
    db.delete(sessions).where(eq(sessions.id, id)).run();
    return null;
  }
  let refreshed = false;
  if (row.session.expiresAt - now < SESSION_TTL_MS - REFRESH_AFTER_MS) {
    db.update(sessions)
      .set({ expiresAt: now + SESSION_TTL_MS })
      .where(eq(sessions.id, id))
      .run();
    refreshed = true;
  }
  const user: SessionUser = { ...row.user, role: row.role, permissions: rolePermissions(row.role) };
  return { id, user, refreshed };
}

export function deleteSession(db: Conn, sessionId: string) {
  db.delete(sessions).where(eq(sessions.id, sessionId)).run();
}

/** Signs a user out everywhere, except `keepSessionId` (their own change of password). */
export function deleteUserSessions(db: Conn, userId: number, keepSessionId?: string) {
  const all = db.select({ id: sessions.id }).from(sessions).where(eq(sessions.userId, userId)).all();
  for (const s of all) if (s.id !== keepSessionId) deleteSession(db, s.id);
}

export function purgeExpiredSessions(db: Conn) {
  db.delete(sessions).where(lt(sessions.expiresAt, Date.now())).run();
}
