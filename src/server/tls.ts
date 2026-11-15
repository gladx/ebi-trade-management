import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

type Env = Record<string, string | undefined>;

/**
 * HTTPS for Bun.serve from the environment:
 *
 *   TLS_CERT        PEM certificate (with the chain, e.g. Let's Encrypt fullchain.pem)
 *   TLS_KEY         PEM private key (e.g. privkey.pem)
 *   TLS_CA          optional extra CA bundle
 *   TLS_PASSPHRASE  optional passphrase for an encrypted key
 *
 * Returns null (plain HTTP) when neither TLS_CERT nor TLS_KEY is set. Throws a readable error for a
 * half-configured pair or a missing file, so a misconfigured server fails at start instead of serving HTTP.
 */
export function tlsFromEnv(env: Env = process.env): Bun.TLSOptions | null {
  // Absolute paths, so the error messages say exactly which file is missing.
  const abs = (p: string | undefined) => (p?.trim() ? resolve(p.trim()) : undefined);
  const cert = abs(env.TLS_CERT);
  const key = abs(env.TLS_KEY);
  const ca = abs(env.TLS_CA);
  if (!cert && !key) return null;
  if (!cert || !key) throw new Error('Set both TLS_CERT and TLS_KEY to serve HTTPS (or neither for HTTP).');
  for (const [name, path] of [
    ['TLS_CERT', cert],
    ['TLS_KEY', key],
    ['TLS_CA', ca],
  ] as const) {
    if (path && !existsSync(path)) throw new Error(`${name} file not found: ${path}`);
  }
  return {
    cert: Bun.file(cert),
    key: Bun.file(key),
    ...(ca ? { ca: Bun.file(ca) } : {}),
    ...(env.TLS_PASSPHRASE ? { passphrase: env.TLS_PASSPHRASE } : {}),
  };
}
