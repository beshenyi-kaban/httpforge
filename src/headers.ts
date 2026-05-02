/**
 * Header utilities.
 *
 * httpforge stores headers as a `Map<string, string>` keyed by the
 * lower-cased header name. This makes header access case-insensitive
 * (per RFC 7230 §3.2) while remaining trivially serialisable to a plain
 * object.
 */

/** Headers that must never be forwarded across origins on a redirect. */
const SENSITIVE_HEADERS: ReadonlySet<string> = new Set([
  'authorization',
  'cookie',
  'proxy-authorization',
]);

/** Headers that may appear multiple times and require comma joining. */
const MULTI_VALUE_HEADERS: ReadonlySet<string> = new Set([
  'set-cookie',
  'accept',
  'accept-encoding',
  'accept-language',
  'cache-control',
  'vary',
]);

export function normalizeName(name: string): string {
  return name.toLowerCase();
}

export function fromObject(obj: Record<string, string> | undefined): Map<string, string> {
  const m = new Map<string, string>();
  if (!obj) return m;
  for (const k of Object.keys(obj)) {
    m.set(normalizeName(k), obj[k]);
  }
  return m;
}

/** Merge `b` into `a`, mutating and returning `a`. Values in `b` win. */
export function merge(a: Map<string, string>, b: Map<string, string>): Map<string, string> {
  for (const [k, v] of b) {
    a.set(k, v);
  }
  return a;
}

/**
 * Convert a {@link Headers} (whatwg `fetch` global) into our internal Map.
 * Multi-value headers are joined with `, ` to match the WHATWG getter
 * semantics.
 */
export function fromFetchHeaders(headers: Headers): Map<string, string> {
  const m = new Map<string, string>();
  headers.forEach((value, key) => {
    const k = normalizeName(key);
    const existing = m.get(k);
    if (existing !== undefined && MULTI_VALUE_HEADERS.has(k)) {
      m.set(k, `${existing}, ${value}`);
    } else {
      m.set(k, value);
    }
  });
  return m;
}

/** Convert our internal Map back into a fetch-compatible HeadersInit. */
export function toFetchHeaders(headers: Map<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of headers) {
    out[k] = v;
  }
  return out;
}

/**
 * Strip headers that should not be forwarded to a different origin
 * (e.g. on a 301/302 redirect). Mutates and returns the input map.
 */
export function stripSensitive(headers: Map<string, string>): Map<string, string> {
  for (const k of SENSITIVE_HEADERS) {
    headers.delete(k);
  }
  return headers;
}
