import type {
  ForgeRequest,
  ForgeResponse,
  RequestInterceptor,
  ResponseInterceptor,
} from './types';

/**
 * Run the request-interceptor chain in registration order. Each
 * interceptor receives the (possibly already mutated) request and may
 * return a replacement; returning `void` keeps the existing reference.
 */
export async function runRequestChain(
  chain: ReadonlyArray<RequestInterceptor>,
  req: ForgeRequest,
): Promise<ForgeRequest> {
  let current = req;
  for (const fn of chain) {
    const out = await fn(current);
    if (out) current = out;
  }
  return current;
}

/**
 * Run the response-interceptor chain in registration order.
 *
 * If an interceptor returns a new {@link ForgeResponse}, subsequent
 * interceptors observe the replacement. Throwing rejects the entire
 * pipeline.
 */
export async function runResponseChain(
  chain: ReadonlyArray<ResponseInterceptor>,
  res: ForgeResponse,
  req: ForgeRequest,
): Promise<ForgeResponse> {
  let current = res;
  for (const fn of chain) {
    const out = await fn(current, req);
    if (out) current = out;
  }
  return current;
}
