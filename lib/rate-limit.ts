/**
 * In-memory sliding-window rate limiter backed by JavaScript Map.
 */

interface Bucket {
  timestamps: number[];
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
  retryAfterSeconds: number;
}

export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, Bucket>();
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private lastCleanup = Date.now();

  constructor(options?: { maxRequests?: number; windowMs?: number }) {
    this.maxRequests = Math.max(1, options?.maxRequests ?? 30);
    this.windowMs = Math.max(1000, options?.windowMs ?? 60_000);
  }

  check(key: string): RateLimitResult {
    const now = Date.now();
    this.maybeCleanup(now);

    const cutoff = now - this.windowMs;
    const bucket = this.buckets.get(key) ?? { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

    if (bucket.timestamps.length >= this.maxRequests) {
      const oldest = bucket.timestamps[0] ?? now;
      const resetAt = oldest + this.windowMs;
      const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - now) / 1000));
      this.buckets.set(key, bucket);
      return {
        allowed: false,
        limit: this.maxRequests,
        remaining: 0,
        resetAt,
        retryAfterSeconds,
      };
    }

    bucket.timestamps.push(now);
    this.buckets.set(key, bucket);

    const resetAt = (bucket.timestamps[0] ?? now) + this.windowMs;
    return {
      allowed: true,
      limit: this.maxRequests,
      remaining: Math.max(0, this.maxRequests - bucket.timestamps.length),
      resetAt,
      retryAfterSeconds: 0,
    };
  }

  private maybeCleanup(now: number): void {
    if (now - this.lastCleanup < 60_000) return;
    this.lastCleanup = now;
    const cutoff = now - this.windowMs;
    for (const [key, bucket] of this.buckets.entries()) {
      const active = bucket.timestamps.filter((t) => t > cutoff);
      if (active.length === 0) {
        this.buckets.delete(key);
      } else {
        bucket.timestamps = active;
      }
    }
  }
}

const globalForLimiter = globalThis as typeof globalThis & {
  __chatRateLimiter?: SlidingWindowRateLimiter;
  __searchRateLimiter?: SlidingWindowRateLimiter;
};

export const chatRateLimiter =
  globalForLimiter.__chatRateLimiter ??
  new SlidingWindowRateLimiter({
    maxRequests: Number(process.env.RATE_LIMIT_CHAT_PER_MIN ?? 30),
    windowMs: 60_000,
  });

export const searchRateLimiter =
  globalForLimiter.__searchRateLimiter ??
  new SlidingWindowRateLimiter({
    maxRequests: Number(process.env.RATE_LIMIT_SEARCH_PER_MIN ?? 40),
    windowMs: 60_000,
  });

if (process.env.NODE_ENV !== 'production') {
  globalForLimiter.__chatRateLimiter = chatRateLimiter;
  globalForLimiter.__searchRateLimiter = searchRateLimiter;
}

export function getClientIdentifier(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
  return req.headers.get('x-real-ip')?.trim() || 'local-client';
}
