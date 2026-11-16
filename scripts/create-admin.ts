/**
 * Creates a user with the system «مدیر سیستم» role (the technical manager, hidden from other users): the
 * first account of a new installation, or a way back in when every technical manager is locked out.
 *
 *   bun run admin:create <username> ["نام نمایشی"]
 *
 * The password is read from ADMIN_PASSWORD, or asked for (it is shown as it is typed). Everyone else is
 * created by a signed-in manager in «کاربران و نقش‌ها».
 */
import { openDb } from '../src/server/db';
import { createUser } from '../src/server/setup';

const [username, name] = process.argv.slice(2);
if (!username) {
  console.error('Usage: bun run admin:create <username> ["display name"]');
  process.exit(1);
}
const password = process.env.ADMIN_PASSWORD ?? prompt(`Password for «${username}» (at least 8 characters):`);
if (!password) {
  console.error('No password given.');
  process.exit(1);
}

try {
  const user = await createUser(openDb(), { name: name ?? username, username, password });
  console.info(`Created technical manager «${user.name}» (${user.username}).`);
} catch (err) {
  // Zod lists what is wrong with the username or the password; anything else says so itself.
  const issues = (err as { issues?: { message: string }[] }).issues;
  console.error(issues ? issues.map((i) => i.message).join('\n') : (err as Error).message);
  process.exit(1);
}
