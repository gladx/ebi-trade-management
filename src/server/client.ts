import { basename, resolve } from 'node:path';

import type { HTMLBundle } from 'bun';

type ClientRoute = HTMLBundle | ((req: Request) => Response);

const IMMUTABLE = 'public, max-age=31536000, immutable';

/**
 * Routes that serve the client. In development the HTML bundle goes to Bun.serve as is (built on demand,
 * with HMR). Built ahead of time (the executable, build:js) it lists its files, and they are served here
 * so caching is explicit, which matters behind a CDN:
 *
 * - hashed files (JS, CSS, icon) are immutable for a year;
 * - index.html answers every app URL and must be revalidated (`no-cache`), so a deploy shows at once;
 * - any other URL with a file extension is a 404 that nothing may cache. Bun's fallback would answer it
 *   with index.html and a 200, which a CDN keeps under the .js URL when a request for a new script reaches
 *   the server mid-deploy, and then serves to everyone as that script.
 *
 * The page is read once at start, so it always names the files this process serves. `base` is where the
 * listed relative paths start (the JS bundle's folder); the executable's paths are absolute.
 */
export async function clientRoutes(bundle: HTMLBundle, base = import.meta.dir) {
  if (!bundle.files) return { '/*': bundle } satisfies Record<string, ClientRoute>;
  const routes: Record<string, ClientRoute> = {};
  let page: Response | null = null;
  for (const f of bundle.files) {
    const path = resolve(base, f.path);
    if (f.loader === 'html') {
      page = new Response(await Bun.file(path).bytes(), {
        headers: { ...f.headers, 'cache-control': 'no-cache' },
      });
      continue;
    }
    const headers = { ...f.headers, 'cache-control': IMMUTABLE };
    routes[`/${basename(f.path)}`] = () => new Response(Bun.file(path), { headers });
  }
  if (!page) throw new Error('The client bundle has no index.html');
  const html = page;
  routes['/*'] = (req) => {
    if (/\.[^/]*$/.test(new URL(req.url).pathname)) {
      return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
    }
    if (req.headers.get('if-none-match') === html.headers.get('etag')) {
      return new Response(null, { status: 304, headers: html.headers });
    }
    return html.clone();
  };
  return routes;
}
