/**
 * Prints the compiled document stylesheet (src/client/styles/document.css + Tailwind) to stdout.
 * Run by the documentCss() macro in a subprocess, because Bun.build can't run inside a macro.
 */
import tailwind from 'bun-plugin-tailwind';

const result = await Bun.build({
  entrypoints: [new URL('../src/client/styles/document.css', import.meta.url).pathname],
  plugins: [tailwind],
  minify: true,
});
const css = result.outputs.find((o) => o.path.endsWith('.css'));
if (!result.success || !css) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}
process.stdout.write(await css.text());
