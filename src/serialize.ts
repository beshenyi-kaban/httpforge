/**
 * Body serialisation.
 *
 * httpforge auto-detects the appropriate `Content-Type` and serialises
 * the request body when the consumer passes a plain object, an array
 * or a `URLSearchParams`. Anything else (Buffer, ArrayBuffer, Blob,
 * stream, FormData, string) is forwarded untouched.
 */

import { ConfigurationError } from './errors';

const JSON_CT = 'application/json; charset=utf-8';
const FORM_CT = 'application/x-www-form-urlencoded; charset=utf-8';

export interface SerializedBody {
  body: BodyInit | null;
  contentType: string | null;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  if (v === null || typeof v !== 'object') return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

function isBinary(v: unknown): boolean {
  if (typeof Buffer !== 'undefined' && v instanceof Buffer) return true;
  if (v instanceof ArrayBuffer) return true;
  if (ArrayBuffer.isView(v)) return true;
  if (typeof Blob !== 'undefined' && v instanceof Blob) return true;
  return false;
}

/** JSON.stringify replacer that handles common non-JSON types. */
function jsonReplacer(_key: string, value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Map) return Object.fromEntries(value);
  if (value instanceof Set) return Array.from(value);
  return value;
}

/**
 * Serialise an arbitrary user-provided body to something `fetch` accepts.
 * Returns the serialised body and the content-type that should be set
 * (when the user has not already specified one).
 */
export function serializeBody(
  body: unknown,
  declaredContentType: string | null,
): SerializedBody {
  if (body === undefined || body === null) {
    return { body: null, contentType: null };
  }

  if (typeof body === 'string') {
    return { body, contentType: declaredContentType ?? 'text/plain; charset=utf-8' };
  }

  if (isBinary(body)) {
    return { body: body as BodyInit, contentType: declaredContentType };
  }

  if (typeof FormData !== 'undefined' && body instanceof FormData) {
    // Let fetch set the multipart boundary automatically.
    return { body, contentType: null };
  }

  if (body instanceof URLSearchParams) {
    return { body, contentType: declaredContentType ?? FORM_CT };
  }

  if (
    typeof ReadableStream !== 'undefined' &&
    body instanceof ReadableStream
  ) {
    return { body: body as BodyInit, contentType: declaredContentType };
  }

  if (Array.isArray(body) || isPlainObject(body)) {
    if (declaredContentType && declaredContentType.includes('x-www-form-urlencoded')) {
      const sp = new URLSearchParams();
      for (const [k, v] of Object.entries(body as Record<string, unknown>)) {
        if (v == null) continue;
        sp.append(k, String(v));
      }
      return { body: sp, contentType: FORM_CT };
    }
    return {
      body: JSON.stringify(body, jsonReplacer),
      contentType: declaredContentType ?? JSON_CT,
    };
  }

  throw new ConfigurationError(
    `Unsupported body type: ${Object.prototype.toString.call(body)}`,
  );
}
