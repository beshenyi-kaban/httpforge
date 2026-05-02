import { AbortError } from './errors';

/**
 * Combine an optional user-supplied `AbortSignal` with a timeout.
 *
 * The returned signal aborts when *either* the user signal aborts or
 * the deadline elapses. The caller is responsible for invoking the
 * `dispose` callback once the request settles to avoid leaking the
 * timer or the listener.
 */
export interface TimeoutHandle {
  signal: AbortSignal;
  dispose: () => void;
}

export function withTimeout(
  timeoutMs: number,
  parent: AbortSignal | null,
): TimeoutHandle {
  if (timeoutMs <= 0 && !parent) {
    return { signal: new AbortController().signal, dispose: () => {} };
  }

  const ctrl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | null = null;

  if (timeoutMs > 0) {
    timer = setTimeout(() => {
      ctrl.abort(new AbortError(`Request timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  }

  const onParentAbort = () => {
    ctrl.abort(parent?.reason ?? new AbortError());
  };

  if (parent) {
    if (parent.aborted) {
      ctrl.abort(parent.reason ?? new AbortError());
    } else {
      parent.addEventListener('abort', onParentAbort);
    }
  }

  return {
    signal: ctrl.signal,
    dispose: () => {
      if (timer) clearTimeout(timer);
    },
  };
}
