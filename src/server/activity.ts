import type { ActivityAction, ActivityEntity, FieldChange } from '../shared/api-types';
import { formatDate, formatMoney } from '../shared/format';
import type { Conn } from './db';
import { activityLog } from './db/schema';
import type { Ctx } from './http';

/** How logged values are worded: the log is one shared record, not a per-user view. */
const LOG_STYLE = { calendar: 'jalali', digits: 'latin' } as const;

export const logMoney = (minor: number, currency: string) => formatMoney(minor, currency, LOG_STYLE, 'none');
export const logDate = (iso: string) => formatDate(iso, LOG_STYLE);

type Entry = {
  action: ActivityAction;
  entity: ActivityEntity;
  entityId?: number | null;
  summary: string;
  changes?: FieldChange[] | null;
  /** Who did it, when the request has no signed-in user yet (sign-in). */
  userId?: number | null;
};

/**
 * Appends one row to the activity log. Call it with the transaction handle of the change it describes,
 * so a change and its log line are saved together or not at all.
 */
export function logActivity(db: Conn, ctx: Ctx & { user?: { id: number } }, entry: Entry) {
  db.insert(activityLog)
    .values({
      userId: entry.userId === undefined ? (ctx.user?.id ?? null) : entry.userId,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId ?? null,
      summary: entry.summary,
      changes: entry.changes?.length ? entry.changes : null,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
    })
    .run();
}

type Describe<T> = { [K in keyof T]?: [label: string, show?: (value: T[K], row: T) => string] };

const plain = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : String(v));

/**
 * The fields that differ between two versions of a record, worded for the log. `describe` lists the
 * fields worth reporting with their Persian label and how to show a value.
 */
export function diffFields<T extends object>(before: T, after: T, describe: Describe<T>): FieldChange[] {
  const changes: FieldChange[] = [];
  for (const key of Object.keys(describe) as (keyof T)[]) {
    const spec = describe[key];
    if (!spec || before[key] === after[key]) continue;
    const [label, show] = spec;
    const from = show ? show(before[key], before) : plain(before[key]);
    const to = show ? show(after[key], after) : plain(after[key]);
    if (from !== to) changes.push({ label, from, to });
  }
  return changes;
}
