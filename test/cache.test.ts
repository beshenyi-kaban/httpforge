import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { MemoryCache, parseCacheControl, defaultCacheKey } from '../src/cache';
import type { ForgeRequest } from '../src/types';

const enc = new TextEncoder();

function entry(body: string, expiresAt: number) {
  return {
    status: 200,
    headers: { 'content-type': 'text/plain' },
    body: enc.encode(body).buffer as ArrayBuffer,
    storedAt: Date.now(),
    expiresAt,
  };
}

test('MemoryCache returns stored entries before expiry', () => {
  const c = new MemoryCache();
  c.set('a', entry('hello', Date.now() + 60_000));
  const got = c.get('a');
  assert.ok(got);
  assert.equal(got!.status, 200);
});

test('MemoryCache evicts expired entries on get', () => {
  const c = new MemoryCache();
  c.set('a', entry('stale', Date.now() - 1));
  assert.equal(c.get('a'), null);
  assert.equal(c.size(), 0);
});

test('MemoryCache enforces maxEntries', () => {
  const c = new MemoryCache({ maxEntries: 2 });
  c.set('a', entry('1', Date.now() + 60_000));
  c.set('b', entry('2', Date.now() + 60_000));
  c.set('c', entry('3', Date.now() + 60_000));
  assert.equal(c.size(), 2);
  assert.equal(c.get('a'), null);
});

test('parseCacheControl returns null on no-store', () => {
  assert.equal(parseCacheControl('no-store, max-age=60', 0), null);
});

test('parseCacheControl extracts max-age', () => {
  const t = parseCacheControl('public, max-age=120', 1_000);
  assert.equal(t, 1_000 + 120 * 1000);
});

test('defaultCacheKey produces a stable key', () => {
  const req: ForgeRequest = {
    url: 'https://x.test/users',
    method: 'GET',
    headers: new Map([['accept', 'application/json']]),
    body: null,
    signal: null,
    context: {},
  };
  assert.equal(defaultCacheKey(req), 'GET https://x.test/users application/json');
});
