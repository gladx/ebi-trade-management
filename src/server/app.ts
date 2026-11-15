import { createRouter, type Deps, errorResponse } from './http';
import { registerRoutes } from './routes';

/** API routes for Bun.serve. The HTML/client routes are added by index.ts. */
export function createApi(deps: Deps) {
  const router = createRouter(deps);
  registerRoutes(router);
  return {
    routes: router.routes,
    notFound: () => errorResponse(404, 'NOT_FOUND', 'پیدا نشد.'),
  };
}
