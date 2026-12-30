/**
 * Simple in-memory fixed-window rate limiter for the customer lookup endpoint.
 * Callers pass `nowMs` explicitly so tests never need fake timers.
 *
 * Good enough for a single-process app; behind multiple instances this would
 * move to Redis.
 */
export const TRACK_RATE_LIMIT_MAX = 10;
export const TRACK_RATE_LIMIT_WINDOW_MS = 60_000;

export type RateLimitDecision = { allowed: true } | { allowed: false; retryAfterSeconds: number };

interface Bucket {
  count: number;
  resetAtMs: number;
}

export function createRateLimiter(maxRequests: number, windowMs: number) {
  const buckets = new Map<string, Bucket>();

  function prune(nowMs: number) {
    for (const [key, bucket] of buckets) {
      if (nowMs >= bucket.resetAtMs) buckets.delete(key);
    }
  }

  return {
    check(key: string, nowMs: number): RateLimitDecision {
      prune(nowMs);
      const current = buckets.get(key);
      if (!current) {
        buckets.set(key, { count: 1, resetAtMs: nowMs + windowMs });
        return { allowed: true };
      }
      if (current.count >= maxRequests) {
        return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((current.resetAtMs - nowMs) / 1000)) };
      }
      current.count += 1;
      return { allowed: true };
    },
    reset() {
      buckets.clear();
    },
  };
}

export const trackRateLimiter = createRateLimiter(TRACK_RATE_LIMIT_MAX, TRACK_RATE_LIMIT_WINDOW_MS);

export function clientKeyFromRequest(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const firstIp = forwarded.split(',')[0]?.trim();
    if (firstIp) return firstIp;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'local';
}
