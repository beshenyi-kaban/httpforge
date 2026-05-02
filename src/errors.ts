import type { ForgeRequest, ForgeResponse } from './types';

/**
 * Base class for all httpforge errors. We intentionally extend `Error`
 * rather than a custom class so that consumers can use plain
 * `instanceof Error` checks in addition to the more specific subclasses.
 */
export class ForgeError extends Error {
  constructor(message: string, public readonly cause?: unknown) {
    super(message);
    this.name = 'ForgeError';
  }
}

/** Thrown when the server returns a non-2xx response after all retries. */
export class HttpError extends ForgeError {
  constructor(
    public readonly status: number,
    public readonly statusText: string,
    public readonly response: ForgeResponse,
    public readonly request: ForgeRequest,
  ) {
    super(`HTTP ${status} ${statusText} for ${request.method} ${request.url}`);
    this.name = 'HttpError';
  }
}

/** Thrown when a request fails before reaching the server (DNS, TCP, TLS). */
export class NetworkError extends ForgeError {
  constructor(message: string, cause?: unknown) {
    super(message, cause);
    this.name = 'NetworkError';
  }
}

/** Thrown when a request is aborted via `AbortSignal` or a timeout. */
export class AbortError extends ForgeError {
  constructor(message = 'The operation was aborted') {
    super(message);
    this.name = 'AbortError';
  }
}

/** Thrown for client misconfiguration (bad URL, unsupported body type). */
export class ConfigurationError extends ForgeError {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigurationError';
  }
}

/**
 * Best-effort branding so that errors thrown across module boundaries
 * (e.g. when httpforge is duplicated in a monorepo) still match.
 */
export function isForgeError(value: unknown): value is ForgeError {
  if (value instanceof ForgeError) return true;
  return (
    typeof value === 'object' &&
    value !== null &&
    'name' in value &&
    typeof (value as { name: unknown }).name === 'string' &&
    (value as { name: string }).name.startsWith('Forge')
  );
}
