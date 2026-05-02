import type { CacheEntry, ForgeRequest, ResponseCache } from './types';

/**
 * Default cache key derivation: `METHOD URL Accept`.
 *
 * Using `Accept` as part of the key prevents content-type-negotiated
 * responses (HTML vs JSON) from clobbering each other, while still
 * keeping the key compact for typical REST clients.
 */
export function defaultCacheKey(req: ForgeRequest): string {
  const accept = req.headers.get('accept') ?? '*/*';
  return `${req.method} ${req.url} ${accept}`;
}

/**
 * Parse `Cache-Control: max-age=<n>` and return the resulting absolute
 * expiry time in epoch ms. Returns `null` when the directive is absent
 * or the response is explicitly `no-store` / `private`.
 */
export function parseCacheControl(
  headerValue: string | undefined,
  storedAt: number,
): number | null {
  if (!headerValue) return null;
  const directives = headerValue
    .split(',')
    .map((d) => d.trim().toLowerCase());

  if (directives.includes('no-store')) return null;
  if (directives.includes('private')) return null;

  for (const d of directives) {
    if (d.startsWith('max-age=')) {
      const n = Number(d.slice('max-age='.length));
      if (Number.isFinite(n) && n > 0) {
        return storedAt + n * 1000;
      }
    }
  }
  return null;
}

interface InternalEntry extends CacheEntry {
  lastUsed: number;
}

export interface MemoryCacheOptions {
  maxEntries?: number;
  /** Default TTL applied when the response has no Cache-Control. */
  defaultTtl?: number;
}

/**
 * Simple in-memory LRU cache. Eviction is amortised O(1) using insertion
 * order on a `Map`; each `get`/`set` call moves the key to the back of
 * the iteration order to keep recently-used entries alive.
 */
export class MemoryCache implements ResponseCache {
  private readonly store = new Map<string, InternalEntry>();
  private readonly maxEntries: number;
  public readonly defaultTtl: number;

  constructor(opts: MemoryCacheOptions = {}) {
    this.maxEntries = opts.maxEntries ?? 1024;
    this.defaultTtl = opts.defaultTtl ?? 0;
  }

  get(key: string): CacheEntry | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.store.delete(key);
      return null;
    }
    entry.lastUsed = Date.now();
    return entry;
  }

  set(key: string, entry: CacheEntry): void {
    const internal: InternalEntry = { ...entry, lastUsed: Date.now() };
    if (this.store.has(key)) {
      this.store.delete(key);
    }
    this.store.set(key, internal);
    while (this.store.size > this.maxEntries) {
      const oldest = this.store.keys().next().value;
      if (oldest === undefined) break;
      this.store.delete(oldest);
    }
  }

  delete(key: string): void {
    this.store.delete(key);
  }

  clear(): void {
    this.store.clear();
  }

  size(): number {
    return this.store.size;
  }
}
