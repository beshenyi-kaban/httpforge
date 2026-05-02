import type { QueryParams, QueryValue } from './types';
import { ConfigurationError } from './errors';

/**
 * Resolve a request `path` against an optional `baseUrl`.
 *
 * If `path` is already absolute it is returned verbatim. Otherwise it is
 * concatenated with `baseUrl` ensuring exactly one `/` between them. Any
 * pre-existing query string on `baseUrl` is preserved.
 */
export function resolveUrl(baseUrl: string | undefined, path: string): string {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(path)) {
    return path;
  }
  if (!baseUrl) {
    if (path.startsWith('/')) {
      return path;
    }
    throw new ConfigurationError(
      `Cannot resolve relative path "${path}" without a baseUrl`,
    );
  }

  // Strip a single trailing slash from base, leading slash from path.
  const base = baseUrl.replace(/\/+$/, '');
  const rel = path.replace(/^\/+/, '');
  return `${base}/${rel}`;
}

/**
 * Append the given `params` to a URL string, preserving any existing query
 * string. Repeated keys produce repeated parameters (`?a=1&a=2`).
 *
 * `null` values are dropped; `undefined` values are emitted as empty strings
 * so that "tag" parameters (`?dryRun=`) remain expressible.
 */
export function appendQuery(url: string, params: QueryParams | undefined): string {
  if (!params) return url;

  const search = new URLSearchParams();
  if (params instanceof URLSearchParams) {
    for (const [k, v] of params) search.append(k, v);
  } else if (Array.isArray(params)) {
    for (const [k, v] of params) search.append(k, v);
  } else {
    for (const key of Object.keys(params)) {
      const value = (params as Record<string, QueryValue>)[key];
      if (value == null) continue;
      if (Array.isArray(value)) {
        for (const item of value) search.append(key, String(item));
      } else {
        search.append(key, String(value));
      }
    }
  }

  const qs = search.toString();
  if (!qs) return url;

  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}${qs}`;
}

/**
 * Encode a single path segment according to RFC 3986. Useful for building
 * URLs from user input without risking path traversal:
 *
 * ```ts
 * `/users/${encodeSegment(userId)}/orders`
 * ```
 */
export function encodeSegment(value: string | number): string {
  return encodeURIComponent(String(value)).replace(/%2F/g, '/');
}

/**
 * Strip the userinfo and query string from a URL, returning the canonical
 * origin + path. Intended for log/metric labels.
 */
export function sanitizeUrl(url: string): string {
  try {
    const u = new URL(url);
    u.username = '';
    u.password = '';
    u.search = '';
    return u.toString();
  } catch {
    return url;
  }
}
