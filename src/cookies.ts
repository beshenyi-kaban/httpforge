/**
 * A small RFC 6265-flavoured cookie jar.
 *
 * The jar stores cookies in memory and supports:
 *   - `Domain` / `Path` matching for outgoing requests
 *   - `Expires` / `Max-Age` expiration
 *   - `Secure` (https-only) attribute
 *   - `HttpOnly` (preserved on storage, ignored for matching)
 *
 * It does **not** implement the public-suffix list; consumers that need
 * proper sub-domain isolation should bring their own jar.
 */

export interface Cookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  expiresAt: number; // epoch ms; Number.POSITIVE_INFINITY for session cookies
  secure: boolean;
  httpOnly: boolean;
  sameSite?: 'Strict' | 'Lax' | 'None';
}

export class CookieJar {
  private readonly cookies: Cookie[] = [];

  /**
   * Parse a single `Set-Cookie` header value and store the result.
   * Returns the parsed cookie or `null` if the header was malformed.
   */
  setCookie(header: string, requestUrl: string): Cookie | null {
    const url = new URL(requestUrl);
    const parts = header.split(';').map((p) => p.trim());
    const [first, ...attrs] = parts;
    const eq = first.indexOf('=');
    if (eq <= 0) return null;

    const name = first.slice(0, eq).trim();
    const value = first.slice(eq + 1).trim();

    let domain = url.hostname;
    let path = '/';
    let expiresAt = Number.POSITIVE_INFINITY;
    let secure = false;
    let httpOnly = false;
    let sameSite: Cookie['sameSite'] | undefined;

    for (const a of attrs) {
      const [rawKey, ...rest] = a.split('=');
      const key = rawKey.toLowerCase();
      const v = rest.join('=').trim();
      switch (key) {
        case 'domain':
          if (v) domain = v.replace(/^\./, '');
          break;
        case 'path':
          if (v) path = v;
          break;
        case 'expires': {
          const t = Date.parse(v);
          if (!Number.isNaN(t)) expiresAt = t;
          break;
        }
        case 'max-age': {
          const sec = Number(v);
          if (Number.isFinite(sec)) expiresAt = Date.now() + sec * 1000;
          break;
        }
        case 'secure':
          secure = true;
          break;
        case 'httponly':
          httpOnly = true;
          break;
        case 'samesite':
          if (v === 'Strict' || v === 'Lax' || v === 'None') sameSite = v;
          break;
      }
    }

    const cookie: Cookie = {
      name,
      value,
      domain,
      path,
      expiresAt,
      secure,
      httpOnly,
      sameSite,
    };

    // Replace any existing cookie with the same name+domain+path.
    const idx = this.cookies.findIndex(
      (c) => c.name === name && c.domain === domain && c.path === path,
    );
    if (idx >= 0) this.cookies[idx] = cookie;
    else this.cookies.push(cookie);
    return cookie;
  }

  /**
   * Build a `Cookie` header for the given URL, or null if no cookies match.
   * Expired cookies are pruned as a side effect.
   */
  cookieHeader(requestUrl: string): string | null {
    const url = new URL(requestUrl);
    const now = Date.now();
    const matched: Cookie[] = [];

    for (let i = this.cookies.length - 1; i >= 0; i--) {
      const c = this.cookies[i];
      if (c.expiresAt < now) {
        this.cookies.splice(i, 1);
        continue;
      }
      if (!domainMatches(url.hostname, c.domain)) continue;
      if (!pathMatches(url.pathname, c.path)) continue;
      if (c.secure && url.protocol !== 'https:') continue;
      matched.push(c);
    }

    if (matched.length === 0) return null;
    // Longer paths take precedence per RFC 6265 §5.4.
    matched.sort((a, b) => b.path.length - a.path.length);
    return matched.map((c) => `${c.name}=${c.value}`).join('; ');
  }

  clear(): void {
    this.cookies.length = 0;
  }

  size(): number {
    return this.cookies.length;
  }
}

function domainMatches(host: string, cookieDomain: string): boolean {
  if (host === cookieDomain) return true;
  return host.endsWith(`.${cookieDomain}`);
}

function pathMatches(requestPath: string, cookiePath: string): boolean {
  if (requestPath === cookiePath) return true;
  if (requestPath.startsWith(cookiePath)) {
    if (cookiePath.endsWith('/')) return true;
    return requestPath[cookiePath.length] === '/';
  }
  return false;
}
