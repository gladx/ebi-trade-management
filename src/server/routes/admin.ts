import { and, desc, eq, gte, like, lt, or } from 'drizzle-orm';

import type { ActivityItem } from '../../shared/api-types';
import { currencyLabel } from '../../shared/currencies';
import { addDaysISO } from '../../shared/format';
import { activityQuery, orgSettingsPatch } from '../../shared/schemas';
import { logActivity } from '../activity';
import { activityLog, settings, users } from '../db/schema';
import { parseBody, parseQuery, type Router } from '../http';
import { orgSettings } from '../repo';

/** The log is kept in UTC; a Tehran day (UTC+3:30, no daylight saving) starts 3.5 hours earlier. */
const dayStartUtc = (iso: string) => new Date(`${iso}T00:00:00+03:30`).toISOString();

export function registerAdminRoutes(r: Router) {
  /** Newest first; `before` pages back from the last row of the previous page. */
  r.guarded('GET', '/api/activity', 'activity', 'view', (ctx) => {
    const q = parseQuery(ctx, activityQuery);
    const term = q.q ? `%${q.q}%` : null;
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
      })
      .from(activityLog)
      .leftJoin(users, eq(users.id, activityLog.userId))
      .where(
        and(
          q.userId ? eq(activityLog.userId, q.userId) : undefined,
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
    const items: ActivityItem[] = rows.slice(0, q.limit);
    return { items, hasMore: rows.length > q.limit };
  });

  /** Who appears in the log, for its filter (the log's readers may not see the users page). */
  r.guarded('GET', '/api/activity/users', 'activity', 'view', (ctx) => ({
    users: ctx.db.select({ id: users.id, name: users.name }).from(users).orderBy(users.name).all(),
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
}
