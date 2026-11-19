import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import type { SQLiteSyncDialect } from 'drizzle-orm/sqlite-core';

import { BRAND_NAME } from '../../shared/copy';
import { DEFAULT_CURRENCIES } from '../../shared/currencies';
import { FULL_ACCESS, OWNER_ROLE_NAME, STARTER_ROLES, SYSTEM_ROLE_NAME } from '../../shared/permissions';
import { bundledMigrations } from './migrations.macro' with { type: 'macro' };
import * as schema from './schema';

/** drizzle/ SQL, inlined at build time so the compiled executable carries its own migrations. */
const MIGRATIONS = bundledMigrations();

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

/**
 * A fresh database gets its settings row, the system «مدیر سیستم» role and the starter roles. A database
 * from before the technical manager was split from the owner has its system role under the owner's name:
 * that role becomes «مدیر سیستم» and the owner's role is added once, as an ordinary one.
 */
function ensureDefaults(db: DB) {
  db.transaction((tx) => {
    tx.insert(schema.settings)
      .values({ id: 1, orgName: BRAND_NAME, currencies: DEFAULT_CURRENCIES })
      .onConflictDoNothing()
      .run();
    const system = tx.select().from(schema.roles).where(eq(schema.roles.system, true)).get();
    if (!system) {
      tx.insert(schema.roles)
        .values({ name: SYSTEM_ROLE_NAME, system: true, permissions: FULL_ACCESS })
        .run();
      for (const role of STARTER_ROLES) tx.insert(schema.roles).values(role).run();
    } else if (system.name === OWNER_ROLE_NAME) {
      tx.update(schema.roles).set({ name: SYSTEM_ROLE_NAME }).where(eq(schema.roles.id, system.id)).run();
      tx.insert(schema.roles)
        .values(STARTER_ROLES.find((r) => r.name === OWNER_ROLE_NAME)!)
        .run();
    }
  });
}
