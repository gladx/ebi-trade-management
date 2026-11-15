import { networkInterfaces } from 'node:os';

import index from '../client/index.html';
import { createApi } from './app';
import { purgeExpiredSessions } from './auth';
import { clientRoutes } from './client';
import { openDb } from './db';
import { createDocumentRenderer } from './documents';
import { createRateLimiter } from './rate-limit';
import { tlsFromEnv } from './tls';

const production = process.env.NODE_ENV === 'production';
const port = Number(process.env.PORT ?? 3100);
/** Development listens on every interface, so a phone on the same network can open it; HOST overrides. */
const hostname = process.env.HOST || (production ? undefined : '0.0.0.0');

/** HTTPS when TLS_CERT + TLS_KEY are set (see tls.ts); otherwise plain HTTP. */
let tls: Bun.TLSOptions | null;
try {
  tls = tlsFromEnv();
} catch (err) {
  console.error(`trade-management: ${(err as Error).message}`);
  process.exit(1);
}
const scheme = tls ? 'https' : 'http';
const appOrigin = process.env.APP_ORIGIN ?? `${scheme}://localhost:${port}`;

const db = openDb();
purgeExpiredSessions(db);
const api = createApi({
  db,
  loginLimiter: createRateLimiter({ max: 10, windowMs: 15 * 60 * 1000 }),
  ipLimiter: createRateLimiter({ max: 60, windowMs: 15 * 60 * 1000 }),
  renderer: createDocumentRenderer(),
  appOrigin,
  secureCookies: !!tls || appOrigin.startsWith('https://'),
});

const server = Bun.serve({
  port,
  ...(hostname ? { hostname } : {}),
  ...(tls ? { tls } : {}),
  development: production ? false : { hmr: true, console: true },
  routes: {
    ...api.routes,
    '/api/*': api.notFound,
    ...(await clientRoutes(index)),
  },
});

const everywhere = hostname === '0.0.0.0' || hostname === '::';
console.info(
  `trade-management listening on ${everywhere ? `${scheme}://localhost:${server.port}/` : server.url}`,
);
if (everywhere) {
  for (const address of lanAddresses())
    console.info(`  on this network: ${scheme}://${address}:${server.port}/`);
}

/** This machine's IPv4 addresses on its networks (not loopback, not virtual machine/container bridges). */
function lanAddresses() {
  return Object.entries(networkInterfaces())
    .filter(([name]) => !/^(docker|br-|veth|virbr|incusbr|lxdbr|vmnet|vboxnet)/.test(name))
    .flatMap(([, infos]) => infos ?? [])
    .filter((info) => info.family === 'IPv4' && !info.internal)
    .map((info) => info.address);
}
