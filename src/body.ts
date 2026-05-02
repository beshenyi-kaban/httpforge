import type { ForgeResponse } from './types';
import { fromFetchHeaders } from './headers';

/**
 * Wrap a WHATWG `Response` so it conforms to {@link ForgeResponse}.
 *
 * The body is only consumed lazily; calling any of the helpers more than
 * once will throw because the underlying stream is single-use, but the
 * cached `arrayBuffer` view on `ForgeResponse` allows safe re-reads.
 */
export function wrapResponse(raw: Response, requestUrl: string): ForgeResponse {
  let cachedBuffer: ArrayBuffer | null = null;

  async function buffer(): Promise<ArrayBuffer> {
    if (cachedBuffer !== null) return cachedBuffer;
    cachedBuffer = await raw.arrayBuffer();
    return cachedBuffer;
  }

  return {
    status: raw.status,
    statusText: raw.statusText,
    headers: fromFetchHeaders(raw.headers),
    url: raw.url || requestUrl,
    ok: raw.ok,
    raw,

    async text(): Promise<string> {
      const buf = await buffer();
      return new TextDecoder('utf-8').decode(buf);
    },

    async json<T = unknown>(): Promise<T> {
      const txt = await this.text();
      // Defensive: some endpoints return an empty body with a 2xx.
      if (txt.length === 0) return undefined as T;
      return JSON.parse(txt) as T;
    },

    async arrayBuffer(): Promise<ArrayBuffer> {
      return buffer();
    },
  };
}

/**
 * Build a {@link ForgeResponse} from a cached entry. The cached body is
 * already a buffer, so all helpers can be served synchronously.
 */
export function fromCacheEntry(
  status: number,
  headers: Record<string, string>,
  body: ArrayBuffer,
  url: string,
): ForgeResponse {
  const headerMap = new Map<string, string>();
  for (const k of Object.keys(headers)) {
    headerMap.set(k.toLowerCase(), headers[k]);
  }
  const fakeRaw = new Response(body, { status, headers });
  return {
    status,
    statusText: '',
    headers: headerMap,
    url,
    ok: status >= 200 && status < 300,
    raw: fakeRaw,
    async text() {
      return new TextDecoder('utf-8').decode(body);
    },
    async json<T = unknown>() {
      const txt = new TextDecoder('utf-8').decode(body);
      if (txt.length === 0) return undefined as T;
      return JSON.parse(txt) as T;
    },
    async arrayBuffer() {
      return body;
    },
  };
}
