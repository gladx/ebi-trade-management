/**
 * Production builds of the server (with the bundled client).
 *
 *   bun run build          → dist/trade               standalone executable for this machine
 *   bun run build:linux    → dist/trade-linux-x64     standalone executable for Linux x86-64 (glibc)
 *   bun run build:js       → dist/bun/index.js        JavaScript for the Bun runtime: `bun dist/bun/index.js`
 *   bun scripts/build.ts [--target=bun-linux-arm64] [--js] [outfile or outdir]
 *
 * Executables: `bun build ./src/server/index.ts --compile --aot --bytecode --minify [--target …]`.
 * JS bundle:   `bun build ./src/server/index.ts --target=bun --minify --outdir dist/bun` (no source maps).
 * Both go through the Bun.build API because the CLI can't load the Tailwind plugin the client CSS needs.
 * Macros inline the migrations and the PDF/PNG stylesheet; the client (HTML, JS, CSS with inlined fonts),
 * the document fonts and Takumi's WebAssembly are embedded in the executable, or written next to index.js.
 * Nothing needs installing where the server runs.
 */
import tailwind from 'bun-plugin-tailwind';

const args = process.argv.slice(2);
const js = args.includes('--js');
const target = args.find((a) => a.startsWith('--target='))?.slice('--target='.length) as
  Bun.Build.CompileTarget | undefined;
const out = args.find((a) => !a.startsWith('--'));

const shared = {
  entrypoints: ['./src/server/index.ts'],
  minify: true,
  plugins: [tailwind],
  // takumi-js only loads its native backend when no WebAssembly module is passed, which never happens here.
  external: ['@takumi-rs/core'],
  define: { 'process.env.NODE_ENV': '"production"' },
} satisfies Partial<Bun.BuildConfig>;

function fail(result: Bun.BuildOutput) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

if (js) {
  const outdir = out ?? 'dist/bun';
  const result = await Bun.build({
    ...shared,
    target: 'bun',
    format: 'esm',
    outdir,
    // Flat output: the server entry is index.js and the client's index.html sits next to it (without
    // this, ../client/index.html would be written to a `_.._/client/` folder).
    naming: { entry: '[name].[ext]', chunk: '[name]-[hash].[ext]', asset: '[name]-[hash].[ext]' },
    // No `publicPath`: it would also turn the server's file imports (Takumi's WebAssembly, fonts) into
    // `/name.ext`, which resolve to the filesystem root. Deep links work through <base href="/"> in index.html.
  });
  if (!result.success) fail(result);
  const entry = result.outputs.find((o) => o.kind === 'entry-point');
  const total = result.outputs.reduce((sum, o) => sum + o.size, 0);
  console.info(
    `Built ${entry?.path ?? outdir} + ${result.outputs.length - 1} client files (${mb(total)} in ${outdir}).`,
  );
  console.info(`Run it with Bun from any directory: bun ${outdir}/index.js`);
} else {
  const outfile = out ?? (target ? `dist/${target.replace(/^bun-/, 'trade-')}` : 'dist/trade');
  // `aot` = `--aot` (machine code at build time). Experimental and not in stable Bun 1.4.4 yet, which
  // accepts it but builds the usual JIT executable. AOT only builds for this machine, so cross-target
  // builds turn it off. Kept in a variable because 1.4.4's types lack `aot`.
  // `target` must be absent (not undefined) for a host build.
  const compile = { outfile, ...(target ? { target } : {}), aot: !target, autoloadBunfig: false };
  const result = await Bun.build({
    ...shared,
    compile,
    // Precompiled JavaScriptCore bytecode (`--bytecode`): faster cold start, larger file. ESM is kept
    // explicitly; without `format` Bun would switch a bytecode build to CommonJS.
    bytecode: true,
    format: 'esm',
  });
  if (!result.success) fail(result);
  console.info(`Built ${outfile} for ${target ?? 'this machine'} (${mb(Bun.file(outfile).size)}).`);
}
