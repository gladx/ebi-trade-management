export type RateLimiter = {
  /** Records an attempt; returns false when the key is over its limit. */
  hit(key: string): boolean;
  reset(key: string): void;
};

/** Fixed-window in-memory limiter. Enough for a single-process personal app. */
export function createRateLimiter({ max, windowMs }: { max: number; windowMs: number }): RateLimiter {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  return {
    hit(key) {
      const now = Date.now();
      let b = buckets.get(key);
      if (!b || b.resetAt <= now) {
        b = { count: 0, resetAt: now + windowMs };
        buckets.set(key, b);
      }
      b.count += 1;
      if (buckets.size > 10_000) {
        for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
      }
      return b.count <= max;
    },
    reset(key) {
      buckets.delete(key);
    },
  };
}
