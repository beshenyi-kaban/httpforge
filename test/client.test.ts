import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { createClient, HttpError } from '../src/index';

function fakeFetch(handler: (req: Request) => Response | Promise<Response>): typeof fetch {
  const f: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : (input as Request).url;
    const req = new Request(url, init as RequestInit);
    return handler(req);
  };
  return f;
}

test('GET resolves the path against baseUrl', async () => {
  let seen = '';
  const api = createClient({
    baseUrl: 'https://api.test/v1',
    fetch: fakeFetch((req) => {
      seen = req.url;
      return new Response('{"ok":true}', { status: 200, headers: { 'content-type': 'application/json' } });
    }),
  });
  const res = await api.get('/ping');
  assert.equal(seen, 'https://api.test/v1/ping');
  assert.equal(res.status, 200);
});

test('POST with a plain object serialises to JSON', async () => {
  let body = '';
  let ct = '';
  const api = createClient({
    baseUrl: 'https://api.test',
    fetch: fakeFetch(async (req) => {
      body = await req.text();
      ct = req.headers.get('content-type') ?? '';
      return new Response('{}', { status: 200 });
    }),
  });
  await api.post('/items', { name: 'widget', qty: 3 });
  assert.match(ct, /application\/json/);
  assert.equal(body, '{"name":"widget","qty":3}');
});

test('non-2xx responses throw HttpError', async () => {
  const api = createClient({
    baseUrl: 'https://api.test',
    fetch: fakeFetch(() => new Response('nope', { status: 404, statusText: 'Not Found' })),
  });
  await assert.rejects(api.get('/missing'), (e: unknown) => {
    return e instanceof HttpError && (e as HttpError).status === 404;
  });
});

test('request interceptors run in order', async () => {
  const api = createClient({
    baseUrl: 'https://api.test',
    fetch: fakeFetch((req) => new Response(req.headers.get('x-trace') ?? '', { status: 200 })),
  });
  api.useRequest((r) => { r.headers.set('x-trace', 'a'); });
  api.useRequest((r) => { r.headers.set('x-trace', (r.headers.get('x-trace') ?? '') + 'b'); });
  const res = await api.get('/');
  assert.equal(await res.text(), 'ab');
});

test('query parameters are appended', async () => {
  let seen = '';
  const api = createClient({
    baseUrl: 'https://api.test',
    fetch: fakeFetch((req) => { seen = req.url; return new Response('', { status: 200 }); }),
  });
  await api.get('/search', { query: { q: 'hello world', page: 2 } });
  assert.equal(seen, 'https://api.test/search?q=hello+world&page=2');
});
