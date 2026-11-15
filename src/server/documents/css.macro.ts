import { join } from 'node:path';

/**
 * Bun macro (imported `with { type: 'macro' }`): compiles src/client/styles/document.css with the
 * Tailwind plugin when the server is transpiled or bundled, and inlines the CSS text. Takumi applies it
 * to the server-rendered documents, so they use the same classes as the app with no CSS file at run time.
 * Bun.build can't run inside a macro, so scripts/document-css.ts does it in a subprocess.
 * Restart the dev server after changing classes in the scanned components.
 */
export function documentCss(): string {
  const script = join(import.meta.dir, '../../../scripts/document-css.ts');
  const run = Bun.spawnSync([process.execPath, script], { stderr: 'pipe' });
  if (run.exitCode !== 0) throw new Error(`document.css failed to build:\n${run.stderr.toString()}`);
  return run.stdout.toString();
}
