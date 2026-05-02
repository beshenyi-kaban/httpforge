import type { AuthProvider, ForgeRequest } from './types';

/**
 * HTTP Basic authentication. The credentials are encoded once and
 * applied verbatim to each outgoing request; if you need to rotate
 * them, build a new client.
 */
export function basicAuth(username: string, password: string): AuthProvider {
  const token = Buffer.from(`${username}:${password}`, 'utf8').toString('base64');
  return {
    apply(req: ForgeRequest) {
      req.headers.set('authorization', `Basic ${token}`);
    },
  };
}

/** Static bearer token. */
export function bearerAuth(token: string): AuthProvider {
  return {
    apply(req: ForgeRequest) {
      req.headers.set('authorization', `Bearer ${token}`);
    },
  };
}

export interface OAuth2RefreshOptions {
  accessToken: string;
  refreshToken: string;
  /** Endpoint that accepts an `application/x-www-form-urlencoded` POST. */
  refreshUrl: string;
  /** Optional client credentials for the refresh call. */
  clientId?: string;
  clientSecret?: string;
  /** Notification hook fired after a successful refresh. */
  onRefresh?: (tokens: { accessToken: string; refreshToken: string }) => void;
  /** Override the fetch implementation used for the refresh call. */
  fetch?: typeof fetch;
}

interface OAuth2TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  token_type?: string;
}

/**
 * OAuth2 refresh-token authentication.
 *
 * Attaches the current access token to every request and, on 401,
 * exchanges the refresh token for a new access token and replays the
 * original request once. Concurrent in-flight requests share a single
 * refresh attempt so that we never burn through more than one
 * refresh-token rotation per failure window.
 */
export function oauth2Refresh(opts: OAuth2RefreshOptions): AuthProvider {
  let accessToken = opts.accessToken;
  let refreshToken = opts.refreshToken;
  let inflight: Promise<boolean> | null = null;

  const doRefresh = async (): Promise<boolean> => {
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    });
    if (opts.clientId) body.set('client_id', opts.clientId);
    if (opts.clientSecret) body.set('client_secret', opts.clientSecret);

    const fetchImpl = opts.fetch ?? fetch;
    const res = await fetchImpl(opts.refreshUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body,
    });
    if (!res.ok) return false;

    const tok = (await res.json()) as OAuth2TokenResponse;
    accessToken = tok.access_token;
    if (tok.refresh_token) refreshToken = tok.refresh_token;
    if (opts.onRefresh) {
      opts.onRefresh({ accessToken, refreshToken });
    }
    return true;
  };

  return {
    apply(req: ForgeRequest) {
      req.headers.set('authorization', `Bearer ${accessToken}`);
    },
    async refresh(_req, res): Promise<boolean> {
      if (res.status !== 401) return false;
      if (!inflight) {
        inflight = doRefresh().finally(() => {
          inflight = null;
        });
      }
      return inflight;
    },
  };
}
