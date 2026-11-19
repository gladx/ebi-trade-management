import { and, desc, eq, gte, like, lt, or, sql } from 'drizzle-orm';

import type { ActivityItem } from '../../shared/api-types';
import { currencyLabel } from '../../shared/currencies';
import { addDaysISO } from '../../shared/format';
import { SYSTEM_ROLE_NAME } from '../../shared/permissions';
import { activityQuery, orgSettingsPatch, statementSettingsPatch } from '../../shared/schemas';
import {
  STATEMENT_NOTE_KEYS,
  STATEMENT_NOTE_LABELS,
  STATEMENT_STYLE_LABELS,
  type StatementSettings,
} from '../../shared/statement-settings';
import { logActivity } from '../activity';
import { activityLog, roles, settings, users } from '../db/schema';
import { parseBody, parseQuery, requireSystem, type Router } from '../http';
import { orgSettings } from '../repo';

/** The log is kept in UTC; a Tehran day (UTC+3:30, no daylight saving) starts 3.5 hours earlier. */
const dayStartUtc = (iso: string) => new Date(`${iso}T00:00:00+03:30`).toISOString();

/** The log line was written by a holder of «مدیر سیستم». */
const actorIsSystem = sql<number>`exists (select 1 from users su join roles sr on sr.id = su.role_id where su.id = ${activityLog.userId} and sr.system = 1)`;
/** The log line is about a user who holds «مدیر سیستم». */
const aboutSystemUser = sql<number>`(${activityLog.entity} = 'user' and exists (select 1 from users su join roles sr on sr.id = su.role_id where su.id = ${activityLog.entityId} and sr.system = 1))`;

export function registerAdminRoutes(r: Router) {
  /**
   * Newest first; `before` pages back from the last row of the previous page.
   *
   * Nothing is ever removed from the log, but the technical manager stays out of sight of everyone else:
   * for a reader without «مدیر سیستم», their sign-ins and the lines about their own account are left out,
   * and what they did in the books shows under the role's name, without their name, id or address.
   */
  r.guarded('GET', '/api/activity', 'activity', 'view', (ctx) => {
    const q = parseQuery(ctx, activityQuery);
    const term = q.q ? `%${q.q}%` : null;
    const all = ctx.user.role.system;
    const rows = ctx.db
      .select({
        id: activityLog.id,
        userId: activityLog.userId,
        userName: users.name,
        action: activityLog.action,
        entity: activityLog.entity,
        entityId: activityLog.entityId,
        summary: activityLog.summary,
        changes: activityLog.changes,
        ip: activityLog.ip,
        userAgent: activityLog.userAgent,
        createdAt: activityLog.createdAt,
        bySystem: actorIsSystem,
      })
      .from(activityLog)
      .leftJoin(users, eq(users.id, activityLog.userId))
      .where(
        and(
          all ? undefined : sql`not (${actorIsSystem} and ${activityLog.entity} = 'session')`,
          all ? undefined : sql`not ${aboutSystemUser}`,
          q.userId ? eq(activityLog.userId, q.userId) : undefined,
          // Asking for one user's lines, or for a name, never finds the technical manager's.
          !all && (q.userId || term) ? sql`not ${actorIsSystem}` : undefined,
          q.entity ? eq(activityLog.entity, q.entity as ActivityItem['entity']) : undefined,
          q.action ? eq(activityLog.action, q.action as ActivityItem['action']) : undefined,
          q.from ? gte(activityLog.createdAt, dayStartUtc(q.from)) : undefined,
          q.to ? lt(activityLog.createdAt, dayStartUtc(addDaysISO(q.to, 1))) : undefined,
          q.before ? lt(activityLog.id, q.before) : undefined,
          term ? or(like(activityLog.summary, term), like(users.name, term)) : undefined,
        ),
      )
      .orderBy(desc(activityLog.id))
      .limit(q.limit + 1)
      .all();
    const items: ActivityItem[] = rows
      .slice(0, q.limit)
      .map(({ bySystem, ...row }) =>
        bySystem && !all
          ? { ...row, userId: null, userName: SYSTEM_ROLE_NAME, ip: null, userAgent: null }
          : row,
      );
    return { items, hasMore: rows.length > q.limit };
  });

  /** Who appears in the log, for its filter (the log's readers may not see the users page). */
  r.guarded('GET', '/api/activity/users', 'activity', 'view', (ctx) => ({
    users: ctx.db
      .select({ id: users.id, name: users.name })
      .from(users)
      .innerJoin(roles, eq(roles.id, users.roleId))
      .where(ctx.user.role.system ? undefined : eq(roles.system, false))
      .orderBy(users.name)
      .all(),
  }));

  r.guarded('PATCH', '/api/settings', 'settings', 'edit', async (ctx) => {
    const patch = await parseBody(ctx, orgSettingsPatch);
    const before = orgSettings(ctx.db);
    const after = { ...before, ...patch };
    const list = (codes: string[]) => codes.map(currencyLabel).join('، ');
    ctx.db.transaction((tx) => {
      tx.update(settings)
        .set({ orgName: after.orgName, currencies: after.currencies })
        .where(eq(settings.id, 1))
        .run();
      const changes = [
        ...(before.orgName === after.orgName
          ? []
          : [{ label: 'نام سازمان', from: before.orgName, to: after.orgName }]),
        ...(list(before.currencies) === list(after.currencies)
          ? []
          : [{ label: 'ارزهای فعال', from: list(before.currencies), to: list(after.currencies) }]),
      ];
      if (changes.length) {
        logActivity(tx, ctx, {
          action: 'update',
          entity: 'settings',
          summary: 'تنظیمات سازمان تغییر کرد.',
          changes,
        });
      }
    });
    return { org: orgSettings(ctx.db) };
  });

  /**
   * How statements look and what they say under each table. The notes need «تنظیمات سازمان: ثبت و ویرایش»;
   * the style is «مدیر سیستم»'s alone.
   */
  r.guarded('PATCH', '/api/settings/statement', 'settings', 'edit', async (ctx) => {
    const patch = await parseBody(ctx, statementSettingsPatch);
    const before = orgSettings(ctx.db).statement;
    if (patch.style !== undefined && patch.style !== before.style) requireSystem(ctx);
    const after: StatementSettings = {
      style: patch.style ?? before.style,
      notes: { ...before.notes, ...patch.notes },
    };
    ctx.db.transaction((tx) => {
      tx.update(settings).set({ statement: after }).where(eq(settings.id, 1)).run();
      const shown = (text: string) => text.trim() || '—';
      const changes = [
        ...(before.style === after.style
          ? []
          : [
              {
                label: 'سبک صورتحساب',
                from: STATEMENT_STYLE_LABELS[before.style],
                to: STATEMENT_STYLE_LABELS[after.style],
              },
            ]),
        ...STATEMENT_NOTE_KEYS.filter((k) => before.notes[k] !== after.notes[k]).map((k) => ({
          label: `توضیح ${STATEMENT_NOTE_LABELS[k]}`,
          from: shown(before.notes[k]),
          to: shown(after.notes[k]),
        })),
      ];
      if (changes.length) {
        logActivity(tx, ctx, {
          action: 'update',
          entity: 'settings',
          summary: 'تنظیمات صورتحساب تغییر کرد.',
          changes,
        });
      }
    });
    return { org: orgSettings(ctx.db) };
  });
}
