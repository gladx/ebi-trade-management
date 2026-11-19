/**
 * Creates a user with the system «مدیر سیستم» role (the technical manager, hidden from other users): the
 * first account of a new installation, or a way back in when every technical manager is locked out.
 *
 *   bun run admin:create <username> ["نام نمایشی"]
 *
 * The built executable does the same: `./trade create-admin <username> ["نام"]` (see src/server/cli.ts).
 */
import { createAdminCommand } from '../src/server/cli';

process.exit(await createAdminCommand(process.argv.slice(2)));
