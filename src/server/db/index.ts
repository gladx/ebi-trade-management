import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

import { count } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import type { SQLiteSyncDialect } from 'drizzle-orm/sqlite-core';

import { APP_NAME } from '../../shared/copy';
import { DEFAULT_CURRENCIES } from '../../shared/currencies';
import { FULL_ACCESS, STARTER_ROLES } from '../../shared/permissions';
import { bundledMigrations } from './migrations.macro' with { type: 'macro' };
import * as schema from './schema';

/** drizzle/ SQL, inlined at build time so the compiled executable carries its own migrations. */
const MIGRATIONS = bundledMigrations();

export const ADMIN_ROLE_NAME = 'مدیر';

export function openDb(dbPath: string = process.env.DATABASE_PATH ?? 'data/trade.db') {
  const path = dbPath === ':memory:' ? dbPath : resolve(dbPath);
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const sqlite = new Database(path, { create: true });
  sqlite.exec('PRAGMA journal_mode = WAL;');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  sqlite.exec('PRAGMA busy_timeout = 5000;');
  const db = drizzle({ client: sqlite, schema });
  // Same as drizzle's migrate(), minus reading the folder at run time.
  const internals = db as unknown as {
    dialect: SQLiteSyncDialect;
    session: Parameters<SQLiteSyncDialect['migrate']>[1];
  };
  internals.dialect.migrate(MIGRATIONS, internals.session);
  ensureDefaults(db);
  return db;
}

export type DB = ReturnType<typeof openDb>;
/** The handle inside `db.transaction((tx) => …)`; everything that only reads or writes takes either. */
export type DbTx = Parameters<Parameters<DB['transaction']>[0]>[0];
export type Conn = DB | DbTx;

/** A fresh database gets its settings row, the system «مدیر» role and two starter roles. */
function ensureDefaults(db: DB) {
  db.transaction((tx) => {
    tx.insert(schema.settings)
      .values({ id: 1, orgName: APP_NAME, currencies: DEFAULT_CURRENCIES })
      .onConflictDoNothing()
      .run();
    const existing = tx.select({ n: count() }).from(schema.roles).get()?.n ?? 0;
    if (existing > 0) return;
    tx.insert(schema.roles).values({ name: ADMIN_ROLE_NAME, system: true, permissions: FULL_ACCESS }).run();
    for (const role of STARTER_ROLES) tx.insert(schema.roles).values(role).run();
  });
}
