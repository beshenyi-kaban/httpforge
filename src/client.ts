import type {
  ClientOptions,
  ForgeRequest,
  ForgeResponse,
  HttpMethod,
  RequestInterceptor,
  RequestOptions,
  ResponseInterceptor,
} from './types';
import {
  AbortError,
  ConfigurationError,
  HttpError,
  NetworkError,
} from './errors';
import { resolveUrl, appendQuery } from './url';
import { fromObject, merge, toFetchHeaders } from './headers';
import { serializeBody } from './serialize';
import { wrapResponse, fromCacheEntry } from './body';
import {
  backoffDelay,
  delay,
  resolveRetry,
  retryAfterDelay,
  shouldRetryRequest,
} from './retry';
import { withTimeout } from './timeout';
import { runRequestChain, runResponseChain } from './interceptors';
import { defaultCacheKey, parseCacheControl } from './cache';

const DEFAULT_TIMEOUT = 30_000;

export interface HttpClient {
  readonly options: Readonly<ClientOptions>;
  useRequest(fn: RequestInterceptor): this;
  useResponse(fn: ResponseInterceptor): this;
  send(req: ForgeRequest): Promise<ForgeResponse>;
  request(path: string, init?: RequestOptions): Promise<ForgeResponse>;
  get(path: string, init?: RequestOptions): Promise<ForgeResponse>;
  head(path: string, init?: RequestOptions): Promise<ForgeResponse>;
  post(path: string, body?: unknown, init?: RequestOptions): Promise<ForgeResponse>;
  put(path: string, body?: unknown, init?: RequestOptions): Promise<ForgeResponse>;
  patch(path: string, body?: unknown, init?: RequestOptions): Promise<ForgeResponse>;
  delete(path: string, init?: RequestOptions): Promise<ForgeResponse>;
}

class HttpClientImpl implements HttpClient {
  readonly options: ClientOptions;
  private readonly requestChain: RequestInterceptor[] = [];
  private readonly responseChain: ResponseInterceptor[] = [];
  private readonly fetchImpl: typeof fetch;

  constructor(options: ClientOptions) {
    this.options = options;
    this.fetchImpl = options.fetch ?? fetch;
  }

  useRequest(fn: RequestInterceptor): this {
    this.requestChain.push(fn);
    return this;
  }

  useResponse(fn: ResponseInterceptor): this {
    this.responseChain.push(fn);
    return this;
  }

  async request(path: string, init: RequestOptions = {}): Promise<ForgeResponse> {
    const req = this.buildRequest(path, init);
    return this.send(req);
  }

  get(path: string, init: RequestOptions = {}): Promise<ForgeResponse> {
    return this.request(path, { ...init, method: 'GET' });
  }
  head(path: string, init: RequestOptions = {}): Promise<ForgeResponse> {
    return this.request(path, { ...init, method: 'HEAD' });
  }
  post(path: string, body?: unknown, init: RequestOptions = {}): Promise<ForgeResponse> {
    return this.request(path, { ...init, method: 'POST', body });
  }
  put(path: string, body?: unknown, init: RequestOptions = {}): Promise<ForgeResponse> {
    return this.request(path, { ...init, method: 'PUT', body });
  }
  patch(path: string, body?: unknown, init: RequestOptions = {}): Promise<ForgeResponse> {
    return this.request(path, { ...init, method: 'PATCH', body });
  }
  delete(path: string, init: RequestOptions = {}): Promise<ForgeResponse> {
    return this.request(path, { ...init, method: 'DELETE', body: init.body });
  }

  /**
   * Build a normalised {@link ForgeRequest} ready for the interceptor
   * chain. The returned object is fully owned by the caller and may be
   * mutated freely.
   */
  buildRequest(path: string, init: RequestOptions): ForgeRequest {
    const method = (init.method ?? 'GET') as HttpMethod;
    const url = appendQuery(resolveUrl(this.options.baseUrl, path), init.query);

    const headers = fromObject(this.options.headers);
    if (init.headers) merge(headers, fromObject(init.headers));

    const declaredCt = headers.get('content-type') ?? null;
    const { body, contentType } = serializeBody(init.body, declaredCt);
    if (contentType && !headers.has('content-type')) {
      headers.set('content-type', contentType);
    }

    return {
      url,
      method,
      headers,
      body,
      signal: init.signal ?? null,
      context: {},
    };
  }

  /**
   * Send a fully-built request through the interceptor chain, retry
   * loop and (optional) response cache.
   */
  async send(req: ForgeRequest): Promise<ForgeResponse> {
    const opts = this.options;
    const retry = resolveRetry(opts.retry, undefined);
    const timeoutMs = opts.timeout ?? DEFAULT_TIMEOUT;

    // Apply auth before the request interceptors so that consumer
    // interceptors observe the canonical authorisation header.
    if (opts.auth) {
      await opts.auth.apply(req);
    }

    const finalReq = await runRequestChain(this.requestChain, req);

    // Cache lookup is keyed off the post-interceptor request so that
    // any per-request mutations (e.g. trace IDs) participate in the key.
    const cacheKeyFn = opts.cacheKey ?? defaultCacheKey;
    const cacheKey = opts.cache ? cacheKeyFn(finalReq) : null;
    if (opts.cache && cacheKey && finalReq.method === 'GET') {
      const cached = await opts.cache.get(cacheKey);
      if (cached) {
        const res = fromCacheEntry(cached.status, cached.headers, cached.body, finalReq.url);
        return runResponseChain(this.responseChain, res, finalReq);
      }
    }

    let lastErr: unknown = null;
    let lastRes: Response | null = null;

    for (let attempt = 1; attempt <= retry.attempts; attempt++) {
      const handle = withTimeout(timeoutMs, finalReq.signal);
      try {
        const fetchInit: RequestInit = {
          method: finalReq.method,
          headers: toFetchHeaders(finalReq.headers),
          body: finalReq.body,
          signal: handle.signal,
        };

        const raw = await this.fetchImpl(finalReq.url, fetchInit);
        lastRes = raw;

        // Retryable status: fall through to the retry decision.
        if (raw.ok || !retry.retryStatus.includes(raw.status)) {
          handle.dispose();

          if (opts.auth?.refresh && raw.status === 401) {
            const refreshed = await opts.auth.refresh(finalReq, raw);
            if (refreshed) {
              await opts.auth.apply(finalReq);
              return this.send(finalReq);
            }
          }

          let wrapped = wrapResponse(raw, finalReq.url);
          wrapped = await runResponseChain(this.responseChain, wrapped, finalReq);

          if (
            opts.cache &&
            cacheKey &&
            finalReq.method === 'GET' &&
            wrapped.ok
          ) {
            const cc = wrapped.headers.get('cache-control');
            const expiresAt =
              parseCacheControl(cc, Date.now()) ??
              (this.cacheDefaultTtl() > 0
                ? Date.now() + this.cacheDefaultTtl()
                : null);
            if (expiresAt) {
              const buf = await wrapped.arrayBuffer();
              await opts.cache.set(cacheKey, {
                status: wrapped.status,
                headers: Object.fromEntries(wrapped.headers),
                body: buf,
                storedAt: Date.now(),
                expiresAt,
              });
            }
          }

          if (!wrapped.ok) {
            throw new HttpError(wrapped.status, wrapped.statusText, wrapped, finalReq);
          }
          return wrapped;
        }

        // Retryable status -> decide whether to wait and try again.
        const retryAfter = retryAfterDelay(raw.headers.get('retry-after') ?? undefined);
        const wait =
          retryAfter ??
          backoffDelay(attempt, retry.baseDelayMs, retry.maxDelayMs);

        if (!shouldRetryRequest(finalReq, raw, null, attempt, retry)) {
          handle.dispose();
          let wrapped = wrapResponse(raw, finalReq.url);
          wrapped = await runResponseChain(this.responseChain, wrapped, finalReq);
          throw new HttpError(wrapped.status, wrapped.statusText, wrapped, finalReq);
        }
        handle.dispose();
        await delay(wait, finalReq.signal);
        continue;
      } catch (err) {
        handle.dispose();
        if (err instanceof HttpError) throw err;
        if (isAbort(err, finalReq.signal)) {
          throw new AbortError();
        }
        lastErr = err;
        if (!shouldRetryRequest(finalReq, lastRes, err, attempt, retry)) {
          throw new NetworkError(
            err instanceof Error ? err.message : String(err),
            err,
          );
        }
        const wait = backoffDelay(attempt, retry.baseDelayMs, retry.maxDelayMs);
        await delay(wait, finalReq.signal);
      }
    }

    throw new NetworkError(
      lastErr instanceof Error ? lastErr.message : 'Request failed',
      lastErr,
    );
  }

  private cacheDefaultTtl(): number {
    const c = this.options.cache as { defaultTtl?: number } | undefined;
    return c?.defaultTtl ?? 0;
  }
}

function isAbort(err: unknown, signal: AbortSignal | null): boolean {
  if (err instanceof AbortError) return true;
  if (signal && signal.aborted) return true;
  if (err instanceof Error && err.name === 'AbortError') return true;
  return false;
}

export function createClient(options: ClientOptions = {}): HttpClient {
  if (options.baseUrl !== undefined && typeof options.baseUrl !== 'string') {
    throw new ConfigurationError('baseUrl must be a string');
  }
  return new HttpClientImpl(options);
}
