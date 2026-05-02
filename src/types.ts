/**
 * Core public types for httpforge.
 *
 * These mirror a subset of the WHATWG fetch types but are deliberately
 * decoupled so we can ship a stable surface across runtimes (Node ≥ 18,
 * browsers, Bun, Deno) without leaking lib.dom.d.ts globals.
 */

export type HttpMethod =
  | 'GET'
  | 'HEAD'
  | 'POST'
  | 'PUT'
  | 'PATCH'
  | 'DELETE'
  | 'OPTIONS';

/** Methods that the retry policy considers idempotent by default. */
export const IDEMPOTENT_METHODS: ReadonlySet<HttpMethod> = new Set([
  'GET',
  'HEAD',
  'PUT',
  'DELETE',
  'OPTIONS',
]);

export type QueryValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | Array<string | number | boolean>;

export type QueryParams =
  | Record<string, QueryValue>
  | URLSearchParams
  | Array<[string, string]>;

export interface RetryOptions {
  /** Maximum number of attempts (including the initial request). */
  attempts: number;
  /** Methods eligible for retry. Defaults to {@link IDEMPOTENT_METHODS}. */
  methods?: HttpMethod[];
  /** Base delay in ms for exponential backoff. */
  baseDelayMs?: number;
  /** Upper bound on the per-attempt delay in ms. */
  maxDelayMs?: number;
  /** Status codes that should trigger a retry. */
  retryStatus?: number[];
  /** Override predicate; takes precedence over {@link retryStatus}. */
  shouldRetry?: (res: Response | null, err: unknown, attempt: number) => boolean;
}

export interface CacheEntry {
  status: number;
  headers: Record<string, string>;
  body: ArrayBuffer;
  storedAt: number;
  expiresAt: number;
}

export interface ResponseCache {
  get(key: string): Promise<CacheEntry | null> | CacheEntry | null;
  set(key: string, entry: CacheEntry): Promise<void> | void;
  delete(key: string): Promise<void> | void;
}

export interface AuthProvider {
  /** Mutate the outgoing request to attach credentials. */
  apply(req: ForgeRequest): Promise<void> | void;
  /** Optionally refresh credentials when a 401 is received. */
  refresh?: (req: ForgeRequest, res: Response) => Promise<boolean>;
}

export interface RequestInterceptor {
  (req: ForgeRequest): Promise<ForgeRequest | void> | ForgeRequest | void;
}

export interface ResponseInterceptor {
  (res: ForgeResponse, req: ForgeRequest):
    | Promise<ForgeResponse | void>
    | ForgeResponse
    | void;
}

export interface ClientOptions {
  baseUrl?: string;
  headers?: Record<string, string>;
  /** Per-request timeout in ms; 0 disables. */
  timeout?: number;
  retry?: RetryOptions;
  cache?: ResponseCache;
  cacheKey?: (req: ForgeRequest) => string;
  auth?: AuthProvider;
  /** Default `fetch` implementation; used for testing. */
  fetch?: typeof fetch;
}

export interface RequestOptions {
  method?: HttpMethod;
  headers?: Record<string, string>;
  query?: QueryParams;
  body?: unknown;
  /** Override the client-level timeout for this request. */
  timeout?: number;
  signal?: AbortSignal;
  /** Skip cache lookup but still write the response back. */
  bypassCache?: boolean;
  /** Override retry options for this call. */
  retry?: Partial<RetryOptions>;
}

/** A normalised, mutable request that flows through the interceptor chain. */
export interface ForgeRequest {
  url: string;
  method: HttpMethod;
  headers: Map<string, string>;
  body: BodyInit | null;
  signal: AbortSignal | null;
  /** Free-form bag for interceptors to share state. */
  context: Record<string, unknown>;
}

/** A normalised response with helpers for body decoding. */
export interface ForgeResponse {
  status: number;
  statusText: string;
  headers: Map<string, string>;
  url: string;
  ok: boolean;
  raw: Response;
  text(): Promise<string>;
  json<T = unknown>(): Promise<T>;
  arrayBuffer(): Promise<ArrayBuffer>;
}
