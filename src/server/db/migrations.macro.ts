import { join } from 'node:path';

import { type MigrationMeta, readMigrationFiles } from 'drizzle-orm/migrator';

/**
 * Bun macro (imported `with { type: 'macro' }`): runs when the code is transpiled or bundled and
 * inlines the SQL migrations from drizzle/, so a compiled single-file executable needs no folder.
 */
export function bundledMigrations(): MigrationMeta[] {
  return readMigrationFiles({ migrationsFolder: join(import.meta.dir, '../../../drizzle') });
}
