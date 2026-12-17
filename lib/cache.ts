/**
 * Production-grade in-memory LRU + TTL cache backed by a JavaScript Map.
 *
 * Map maintains insertion order in O(1), which allows O(1) LRU tracking by
 * deleting and re-inserting accessed keys.
 *
 * IMPORTANT: Never cache API keys, credentials, private conversation histories,
 * or personalized AI responses globally.
 */

export type CacheCategory = 'realtime' | 'search' | 'static' | 'computation';

export const CACHE_TTL_MS: Record<CacheCategory, number> = {
  realtime: 20_000, // 20s for live quotes/weather/scores
  search: 60_000, // 60s for general web search results
  static: 300_000, // 5m for reference/static computations
  computation: 120_000, // 2m for reusable computations
};

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  createdAt: number;
  category: CacheCategory;
}

export interface CacheStats {
  size: number;
  maxSize: number;
  hits: number;
  misses: number;
  evictions: number;
  sets: number;
  hitRate: number;
}

export class LRUCache<T = unknown> {
  private readonly store = new Map<string, CacheEntry<T>>();
  private readonly maxSize: number;
  private readonly defaultTtlMs: number;
  private hits = 0;
  private misses = 0;
  private evictions = 0;
  private sets = 0;

  constructor(options?: { maxSize?: number; defaultTtlMs?: number }) {
    this.maxSize = Math.max(1, options?.maxSize ?? 500);
    this.defaultTtlMs = Math.max(100, options?.defaultTtlMs ?? CACHE_TTL_MS.search);
  }

  get(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) {
      this.misses += 1;
      return undefined;
    }

    if (Date.now() >= entry.expiresAt) {
      this.store.delete(key);
      this.misses += 1;
      return undefined;
    }

    // Refresh LRU recency by moving key to the end of Map iteration order.
    this.store.delete(key);
    this.store.set(key, entry);
    this.hits += 1;
    return entry.value;
  }

  set(
    key: string,
    value: T,
    options?: { ttlMs?: number; category?: CacheCategory }
  ): void {
    const category = options?.category ?? 'search';
    const ttlMs = options?.ttlMs ?? CACHE_TTL_MS[category] ?? this.defaultTtlMs;

    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxSize) {
      this.evictExpired();
      if (this.store.size >= this.maxSize) {
        const oldestKey = this.store.keys().next().value;
        if (oldestKey !== undefined) {
          this.store.delete(oldestKey);
          this.evictions += 1;
        }
      }
    }

    const now = Date.now();
    this.store.set(key, {
      value,
      createdAt: now,
      expiresAt: now + Math.max(100, ttlMs),
      category,
    });
    this.sets += 1;
  }

  invalidate(key: string): boolean {
    return this.store.delete(key);
  }

  invalidatePrefix(prefix: string): number {
    let removed = 0;
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  evictExpired(): number {
    const now = Date.now();
    let removed = 0;
    for (const [key, entry] of this.store.entries()) {
      if (now >= entry.expiresAt) {
        this.store.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  clear(): void {
    this.store.clear();
  }

  getStats(): CacheStats {
    this.evictExpired();
    const totalLookups = this.hits + this.misses;
    return {
      size: this.store.size,
      maxSize: this.maxSize,
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
      sets: this.sets,
      hitRate: totalLookups > 0 ? Number((this.hits / totalLookups).toFixed(4)) : 0,
    };
  }
}

const globalForCache = globalThis as typeof globalThis & {
  __chatbotSharedCache?: LRUCache<unknown>;
};

export const sharedCache: LRUCache<unknown> =
  globalForCache.__chatbotSharedCache ??
  new LRUCache<unknown>({
    maxSize: Number(process.env.CACHE_MAX_SIZE ?? 500),
    defaultTtlMs: CACHE_TTL_MS.search,
  });

if (process.env.NODE_ENV !== 'production') {
  globalForCache.__chatbotSharedCache = sharedCache;
}
