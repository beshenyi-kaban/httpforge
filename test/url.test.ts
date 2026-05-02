import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { resolveUrl, appendQuery, encodeSegment, sanitizeUrl } from '../src/url';

test('resolveUrl returns absolute paths verbatim', () => {
  assert.equal(resolveUrl('https://x.test', 'https://y.test/a'), 'https://y.test/a');
});

test('resolveUrl joins base and relative path with a single slash', () => {
  assert.equal(resolveUrl('https://x.test/', '/users'), 'https://x.test/users');
  assert.equal(resolveUrl('https://x.test', 'users'), 'https://x.test/users');
  assert.equal(resolveUrl('https://x.test/api/', '/v2/users'), 'https://x.test/api/v2/users');
});

test('appendQuery preserves existing query string', () => {
  const out = appendQuery('https://x.test/?a=1', { b: 2 });
  assert.equal(out, 'https://x.test/?a=1&b=2');
});

test('appendQuery handles arrays and skips null values', () => {
  const out = appendQuery('https://x.test/', { tag: ['a', 'b'], skip: null });
  assert.equal(out, 'https://x.test/?tag=a&tag=b');
});

test('encodeSegment percent-encodes reserved characters', () => {
  assert.equal(encodeSegment('hello world'), 'hello%20world');
  assert.equal(encodeSegment('a&b=c'), 'a%26b%3Dc');
});

test('sanitizeUrl strips userinfo and query string', () => {
  assert.equal(
    sanitizeUrl('https://user:pass@x.test/path?token=abc'),
    'https://x.test/path',
  );
});
