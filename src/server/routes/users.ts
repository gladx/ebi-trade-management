import { and, asc, count, eq, isNull, ne } from 'drizzle-orm';

import type { Role, UserItem } from '../../shared/api-types';
import { DEFAULT_SETTINGS } from '../../shared/format';
import {
  LEVEL_LABELS,
  normalizePermissions,
  type Permissions,
  SECTION_LABELS,
  SECTIONS,
} from '../../shared/permissions';
import { roleInput, userInput, userPatch } from '../../shared/schemas';
import { diffFields, logActivity } from '../activity';
import { deleteUserSessions, hashPassword, rolePermissions } from '../auth';
import type { Conn } from '../db';
import { roles, users } from '../db/schema';
import { ApiError, invalid, notFound, paramId, parseBody, type Router } from '../http';
import { nowIso } from '../repo';

const userCols = {
  id: users.id,
  name: users.name,
  username: users.username,
  roleId: users.roleId,
  roleName: roles.name,
  disabledAt: users.disabledAt,
  lastLoginAt: users.lastLoginAt,
  createdAt: users.createdAt,
};

function userItem(db: Conn, id: number): UserItem {
  const row = db
    .select(userCols)
    .from(users)
    .innerJoin(roles, eq(roles.id, users.roleId))
    .where(eq(users.id, id))
    .get();
  if (!row) throw notFound();
  return row;
}

function getRole(db: Conn, id: number) {
  const row = db.select().from(roles).where(eq(roles.id, id)).get();
  if (!row) throw invalid('roleId', 'نقش پیدا نشد.');
  return row;
}

function roleItem(db: Conn, id: number): Role {
  const row = db.select().from(roles).where(eq(roles.id, id)).get();
  if (!row) throw notFound();
  const userCount = db.select({ n: count() }).from(users).where(eq(users.roleId, id)).get()?.n ?? 0;
  return { id: row.id, name: row.name, system: row.system, permissions: rolePermissions(row), userCount };
}

/** Active users holding the system «مدیر» role, leaving out `exceptUserId`. */
function otherAdmins(db: Conn, exceptUserId: number): number {
  return (
    db
      .select({ n: count() })
      .from(users)
      .innerJoin(roles, eq(roles.id, users.roleId))
      .where(and(eq(roles.system, true), isNull(users.disabledAt), ne(users.id, exceptUserId)))
      .get()?.n ?? 0
  );
}

function assertUsernameFree(db: Conn, username: string, exceptId?: number) {
  const hit = db.select({ id: users.id }).from(users).where(eq(users.username, username)).get();
  if (hit && hit.id !== exceptId) throw invalid('username', 'این نام کاربری قبلاً گرفته شده است.');
}

function permissionChanges(before: Permissions, after: Permissions) {
  return SECTIONS.filter((s) => before[s] !== after[s]).map((s) => ({
    label: SECTION_LABELS[s],
    from: LEVEL_LABELS[before[s]],
    to: LEVEL_LABELS[after[s]],
  }));
}

export function registerUserRoutes(r: Router) {
  /* ------------------------------------------------------------ users */

  r.guarded('GET', '/api/users', 'users', 'view', (ctx) => ({
    users: ctx.db
      .select(userCols)
      .from(users)
      .innerJoin(roles, eq(roles.id, users.roleId))
      .orderBy(asc(users.id))
      .all() satisfies UserItem[],
  }));

  r.guarded('POST', '/api/users', 'users', 'edit', async (ctx) => {
    const input = await parseBody(ctx, userInput);
    const role = getRole(ctx.db, input.roleId);
    assertUsernameFree(ctx.db, input.username);
    const passwordHash = await hashPassword(input.password);
    const id = ctx.db.transaction((tx) => {
      const row = tx
        .insert(users)
        .values({
          name: input.name,
          username: input.username,
          passwordHash,
          roleId: role.id,
          settings: DEFAULT_SETTINGS,
        })
        .returning({ id: users.id })
        .get();
      logActivity(tx, ctx, {
        action: 'create',
        entity: 'user',
        entityId: row.id,
        summary: `کاربر «${input.name}» (${input.username}) با نقش «${role.name}» ساخته شد.`,
      });
      return row.id;
    });
    return Response.json({ user: userItem(ctx.db, id) }, { status: 201 });
  });

  /** Name, username, role, a new password, and disabling; a disabled user is signed out at once. */
  r.guarded('PATCH', '/api/users/:id', 'users', 'edit', async (ctx) => {
    const id = paramId(ctx);
    const patch = await parseBody(ctx, userPatch);
    const before = userItem(ctx.db, id);
    const self = id === ctx.user.id;
    const beforeRole = getRole(ctx.db, before.roleId);
    const role = patch.roleId === undefined ? beforeRole : getRole(ctx.db, patch.roleId);
    const disabling = patch.disabled === true && !before.disabledAt;
    const enabling = patch.disabled === false && !!before.disabledAt;

    if (self && disabling) throw new ApiError(409, 'SELF_DISABLE', 'نمی‌توانید حساب خودتان را غیرفعال کنید.');
    if (self && role.id !== before.roleId) {
      throw new ApiError(409, 'SELF_ROLE', 'نمی‌توانید نقش خودتان را تغییر دهید.');
    }
    // Disabling or demoting the last active «مدیر» would lock everyone out of user management.
    const losesAdmin = beforeRole.system && !before.disabledAt && (disabling || !role.system);
    if (losesAdmin && otherAdmins(ctx.db, id) === 0) {
      throw new ApiError(409, 'LAST_ADMIN', 'دست‌کم یک مدیر فعال باید باقی بماند.');
    }
    if (patch.username !== undefined) assertUsernameFree(ctx.db, patch.username, id);
    const passwordHash = patch.password === undefined ? undefined : await hashPassword(patch.password);

    ctx.db.transaction((tx) => {
      tx.update(users)
        .set({
          ...(patch.name === undefined ? {} : { name: patch.name }),
          ...(patch.username === undefined ? {} : { username: patch.username }),
          ...(passwordHash === undefined ? {} : { passwordHash }),
          roleId: role.id,
          ...(disabling ? { disabledAt: nowIso() } : enabling ? { disabledAt: null } : {}),
        })
        .where(eq(users.id, id))
        .run();
      const after = userItem(tx, id);
      const changes = diffFields(before, after, {
        name: ['نام'],
        username: ['نام کاربری'],
        roleName: ['نقش'],
      });
      if (changes.length) {
        logActivity(tx, ctx, {
          action: 'update',
          entity: 'user',
          entityId: id,
          summary: `کاربر «${after.name}» ویرایش شد.`,
          changes,
        });
      }
      if (passwordHash !== undefined) {
        // A reset by someone else signs the user out everywhere.
        deleteUserSessions(tx, id, self ? ctx.sessionId : undefined);
        logActivity(tx, ctx, {
          action: 'password',
          entity: 'user',
          entityId: id,
          summary: `رمز عبور کاربر «${after.name}» تغییر کرد.`,
        });
      }
      if (disabling || enabling) {
        if (disabling) deleteUserSessions(tx, id);
        logActivity(tx, ctx, {
          action: disabling ? 'disable' : 'enable',
          entity: 'user',
          entityId: id,
          summary: `کاربر «${after.name}» ${disabling ? 'غیرفعال' : 'فعال'} شد.`,
        });
      }
    });
    return { user: userItem(ctx.db, id) };
  });

  /* ------------------------------------------------------------ roles */

  r.guarded('GET', '/api/roles', 'users', 'view', (ctx) => {
    const counts = new Map(
      ctx.db
        .select({ roleId: users.roleId, n: count() })
        .from(users)
        .groupBy(users.roleId)
        .all()
        .map((c) => [c.roleId, c.n]),
    );
    const list = ctx.db.select().from(roles).orderBy(asc(roles.id)).all();
    return {
      roles: list.map((row): Role => ({
        id: row.id,
        name: row.name,
        system: row.system,
        permissions: rolePermissions(row),
        userCount: counts.get(row.id) ?? 0,
      })),
    };
  });

  const assertRoleNameFree = (db: Conn, name: string, exceptId?: number) => {
    const hit = db.select({ id: roles.id }).from(roles).where(eq(roles.name, name)).get();
    if (hit && hit.id !== exceptId) throw invalid('name', 'نقشی با این نام وجود دارد.');
  };

  r.guarded('POST', '/api/roles', 'users', 'edit', async (ctx) => {
    const input = await parseBody(ctx, roleInput);
    assertRoleNameFree(ctx.db, input.name);
    const permissions = normalizePermissions(input.permissions);
    const id = ctx.db.transaction((tx) => {
      const row = tx
        .insert(roles)
        .values({ name: input.name, permissions })
        .returning({ id: roles.id })
        .get();
      logActivity(tx, ctx, {
        action: 'create',
        entity: 'role',
        entityId: row.id,
        summary: `نقش «${input.name}» ساخته شد.`,
      });
      return row.id;
    });
    return Response.json({ role: roleItem(ctx.db, id) }, { status: 201 });
  });

  r.guarded('PATCH', '/api/roles/:id', 'users', 'edit', async (ctx) => {
    const id = paramId(ctx);
    const input = await parseBody(ctx, roleInput);
    const before = roleItem(ctx.db, id);
    if (before.system) throw new ApiError(409, 'SYSTEM_ROLE', 'نقش «مدیر» قابل تغییر نیست.');
    assertRoleNameFree(ctx.db, input.name, id);
    const permissions = normalizePermissions(input.permissions);
    ctx.db.transaction((tx) => {
      tx.update(roles)
        .set({ name: input.name, permissions, updatedAt: nowIso() })
        .where(eq(roles.id, id))
        .run();
      const changes = [
        ...(before.name === input.name ? [] : [{ label: 'نام', from: before.name, to: input.name }]),
        ...permissionChanges(before.permissions, permissions),
      ];
      if (changes.length) {
        logActivity(tx, ctx, {
          action: 'update',
          entity: 'role',
          entityId: id,
          summary: `نقش «${input.name}» ویرایش شد.`,
          changes,
        });
      }
    });
    return { role: roleItem(ctx.db, id) };
  });

  /** Only a role nobody holds can go. */
  r.guarded('DELETE', '/api/roles/:id', 'users', 'delete', (ctx) => {
    const id = paramId(ctx);
    const role = roleItem(ctx.db, id);
    if (role.system) throw new ApiError(409, 'SYSTEM_ROLE', 'نقش «مدیر» قابل حذف نیست.');
    if (role.userCount > 0) {
      throw new ApiError(
        409,
        'ROLE_IN_USE',
        'این نقش به کاربرانی داده شده است؛ ابتدا نقش آن‌ها را عوض کنید.',
      );
    }
    ctx.db.transaction((tx) => {
      tx.delete(roles).where(eq(roles.id, id)).run();
      logActivity(tx, ctx, {
        action: 'delete',
        entity: 'role',
        entityId: id,
        summary: `نقش «${role.name}» حذف شد.`,
      });
    });
  });
}
