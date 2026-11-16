import { eq } from 'drizzle-orm';

import { DEFAULT_SETTINGS } from '../shared/format';
import { userInput } from '../shared/schemas';
import { hashPassword } from './auth';
import type { DB } from './db';
import { roles, users } from './db/schema';

/**
 * Creates a user straight in the database: the first «مدیر سیستم» (scripts/create-admin.ts), the sample data
 * (scripts/seed.ts) and the tests. Everyone else is created by a signed-in manager through the API.
 */
export async function createUser(
  db: DB,
  input: { name: string; username: string; password: string; roleId?: number },
) {
  const adminRole = db.select().from(roles).where(eq(roles.system, true)).get();
  if (!adminRole) throw new Error('The system role is missing; open the database with openDb() first.');
  const parsed = userInput.parse({ ...input, roleId: input.roleId ?? adminRole.id });
  if (db.select({ id: users.id }).from(users).where(eq(users.username, parsed.username)).get()) {
    throw new Error(`The username «${parsed.username}» is taken.`);
  }
  return db
    .insert(users)
    .values({
      name: parsed.name,
      username: parsed.username,
      passwordHash: await hashPassword(parsed.password),
      roleId: parsed.roleId,
      settings: DEFAULT_SETTINGS,
    })
    .returning()
    .get();
}
