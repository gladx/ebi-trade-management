import { openDb } from './db';
import { createUser } from './setup';

/**
 * `create-admin <username> ["name"]`: a user with the «مدیر سیستم» role, for a new installation or a way back
 * in. The password comes from ADMIN_PASSWORD or is asked for. Run by `bun run admin:create` and by the
 * built executable (`./trade create-admin …`).
 */
export async function createAdminCommand(args: string[]): Promise<number> {
  const [username, name] = args;
  if (!username) {
    console.error('Usage: create-admin <username> ["display name"]');
    return 1;
  }
  const password =
    process.env.ADMIN_PASSWORD ?? prompt(`Password for «${username}» (at least 8 characters):`);
  if (!password) {
    console.error('No password given.');
    return 1;
  }
  try {
    const user = await createUser(openDb(), { name: name ?? username, username, password });
    console.info(`Created technical manager «${user.name}» (${user.username}).`);
    return 0;
  } catch (err) {
    // Zod lists what is wrong with the username or the password; anything else says so itself.
    const issues = (err as { issues?: { message: string }[] }).issues;
    console.error(issues ? issues.map((i) => i.message).join('\n') : (err as Error).message);
    return 1;
  }
}
