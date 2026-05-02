export { createClient } from './client';
export type { HttpClient } from './client';

export {
  ForgeError,
  HttpError,
  NetworkError,
  AbortError,
  ConfigurationError,
  isForgeError,
} from './errors';

export { MemoryCache, defaultCacheKey, parseCacheControl } from './cache';
export type { MemoryCacheOptions } from './cache';

export { basicAuth, bearerAuth, oauth2Refresh } from './auth';
export type { OAuth2RefreshOptions } from './auth';

export { CookieJar } from './cookies';
export type { Cookie } from './cookies';

export { resolveUrl, appendQuery, encodeSegment, sanitizeUrl } from './url';

export type {
  HttpMethod,
  QueryParams,
  QueryValue,
  RetryOptions,
  CacheEntry,
  ResponseCache,
  AuthProvider,
  RequestInterceptor,
  ResponseInterceptor,
  ClientOptions,
  RequestOptions,
  ForgeRequest,
  ForgeResponse,
} from './types';

export { IDEMPOTENT_METHODS } from './types';
