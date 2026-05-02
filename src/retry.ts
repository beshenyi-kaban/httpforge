import type { ForgeRequest, RetryOptions } from './types';
import { IDEMPOTENT_METHODS } from './types';

const DEFAULT_RETRY_STATUS = [408, 425, 429, 500, 502, 503, 504];

export const DEFAULT_RETRY: Required<Omit<RetryOptions, 'shouldRetry'>> & {
  shouldRetry?: RetryOptions['shouldRetry'];
} = {
  attempts: 1,
  methods: Array.from(IDEMPOTENT_METHODS),
  baseDelayMs: 100,
  maxDelayMs: 30_000,
  retryStatus: DEFAULT_RETRY_STATUS,
};

/**
 * Resolve user-provided options against the library defaults.
 *
 * `attempts` is treated as the *total* number of attempts, including
 * the initial one — so `attempts: 3` means at most two retries on top
 * of the initial request.
 */
export function resolveRetry(
  base: RetryOptions | undefined,
  override: Partial<RetryOptions> | undefined,
): Required<Omit<RetryOptions, 'shouldRetry'>> & {
  shouldRetry?: RetryOptions['shouldRetry'];
} {
  return {
    attempts: override?.attempts ?? base?.attempts ?? DEFAULT_RETRY.attempts,
    methods: override?.methods ?? base?.methods ?? DEFAULT_RETRY.methods,
    baseDelayMs:
      override?.baseDelayMs ?? base?.baseDelayMs ?? DEFAULT_RETRY.baseDelayMs,
    maxDelayMs:
      override?.maxDelayMs ?? base?.maxDelayMs ?? DEFAULT_RETRY.maxDelayMs,
    retryStatus:
      override?.retryStatus ?? base?.retryStatus ?? DEFAULT_RETRY.retryStatus,
    shouldRetry: override?.shouldRetry ?? base?.shouldRetry,
  };
}

/**
 * Compute the delay before the next retry using full-jitter exponential
 * backoff (AWS Architecture Blog, "Exponential Backoff and Jitter").
 *
 *   delay = random(0, min(maxDelay, baseDelay * 2^attempt))
 *
 * `attempt` is the *zero-based* index of the upcoming attempt (so the
 * first retry uses `attempt=1`).
 */
export function backoffDelay(
  attempt: number,
  baseDelayMs: number,
  maxDelayMs: number,
): number {
  const exp = baseDelayMs * Math.pow(2, attempt);
  const cap = Math.min(maxDelayMs, exp);
  return Math.floor(Math.random() * cap);
}

/** Honour `Retry-After` if the server provided one. */
export function retryAfterDelay(headerValue: string | undefined): number | null {
  if (!headerValue) return null;
  // Numeric form: seconds.
  const seconds = Number(headerValue);
  if (Number.isFinite(seconds)) return seconds * 1000;
  // HTTP-date form.
  const date = Date.parse(headerValue);
  if (!Number.isNaN(date)) return Math.max(0, date - Date.now());
  return null;
}

/**
 * Decide whether the failed attempt should be retried.
 *
 * The default policy retries on:
 *   - network errors (`err` is non-null)
 *   - configured `retryStatus` codes
 *   - methods that appear in `methods` (or the idempotent-methods default)
 *
 * A custom `shouldRetry` predicate, if provided, takes precedence over
 * the built-in checks but does not override the `attempts` cap.
 */
export function shouldRetryRequest(
  req: ForgeRequest,
  res: Response | null,
  err: unknown,
  attempt: number,
  opts: ReturnType<typeof resolveRetry>,
): boolean {
  if (attempt >= opts.attempts) return false;

  if (opts.shouldRetry) {
    return opts.shouldRetry(res, err, attempt);
  }

  const methodAllowed = opts.methods.includes(req.method);
  if (!methodAllowed) return false;

  if (err != null) return true;
  if (res && opts.retryStatus.includes(res.status)) return true;
  return false;
}

export function delay(ms: number, signal?: AbortSignal | null): Promise<void> {
  return new Promise((resolve, reject) => {
    if (ms <= 0) return resolve();
    const t = setTimeout(resolve, ms);
    if (signal) {
      signal.addEventListener('abort', () => {
        clearTimeout(t);
        reject(new Error('aborted'));
      });
    }
  });
}
