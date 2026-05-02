# httpforge

A composable HTTP client for Node.js (≥ 18) and modern browsers, built on top
of the platform `fetch` API. httpforge is designed to be *small, predictable
and explicit*: it prefers a handful of well-documented primitives over a
sprawling configuration surface.

## Features

- Fluent client builder (`createClient`) with sensible defaults
- Request and response **interceptors** with proper error fan-out
- Configurable **retry policy** with full-jitter exponential backoff
- **Timeout** support that does *not* leak the underlying request
- Pluggable **authentication** (Basic, Bearer, OAuth2 refresh)
- Pluggable **response cache** (RFC-7234-ish; in-memory by default)
- Strongly-typed request and response bodies with content-type negotiation
- Cookie jar with `Path`/`Domain`/`Expires` honoured per RFC 6265
- Streaming response support and JSON parsing helpers
- Zero runtime dependencies

## Install

```bash
npm install httpforge
```

## Quick start

```ts
import { createClient } from 'httpforge';

const api = createClient({
  baseUrl: 'https://api.example.com/v2',
  headers: { 'User-Agent': 'my-service/1.4.2' },
  timeout: 5_000,
  retry: { attempts: 3, methods: ['GET', 'HEAD', 'PUT'] },
});

const res = await api.get('/users/42');
const user = await res.json<{ id: number; name: string }>();
```

## Interceptors

```ts
api.useRequest(async (req) => {
  req.headers.set('X-Trace-Id', crypto.randomUUID());
  return req;
});

api.useResponse(async (res, req) => {
  if (res.status === 401) {
    await refreshToken();
    return api.send(req); // retry with refreshed credentials
  }
  return res;
});
```

## Caching

```ts
import { MemoryCache } from 'httpforge';

const api = createClient({
  baseUrl: 'https://api.example.com',
  cache: new MemoryCache({ maxEntries: 1000, defaultTtl: 60_000 }),
});
```

The default cache keys responses by `method + url + Accept`; pass
`cacheKey: (req) => string` to override.

## Authentication

```ts
import { bearerAuth, oauth2Refresh } from 'httpforge';

const api = createClient({
  baseUrl: 'https://api.example.com',
  auth: oauth2Refresh({
    accessToken: 'eyJhb...',
    refreshToken: 'r3fr3sh',
    refreshUrl: 'https://auth.example.com/oauth/token',
    onRefresh: (tok) => persist(tok),
  }),
});
```

`oauth2Refresh` automatically refreshes the access token when a 401 is
received and replays the original request once.

## Errors

httpforge throws `HttpError` for any non-2xx response (after all retries are
exhausted). Network-level failures surface as `NetworkError`; aborted
requests surface as `AbortError`.

```ts
try {
  await api.get('/missing');
} catch (e) {
  if (e instanceof HttpError && e.status === 404) { /* ... */ }
}
```

## License

MIT
