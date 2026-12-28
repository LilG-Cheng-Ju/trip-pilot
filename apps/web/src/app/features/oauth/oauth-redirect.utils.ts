import { InjectionToken } from '@angular/core';

export type ExternalRedirectFn = (url: string) => void;

/** Injectable external browser redirect wrapper so OAuth consent redirects stay testable in Vitest. */
export const OAUTH_EXTERNAL_REDIRECT = new InjectionToken<ExternalRedirectFn>(
  'OAUTH_EXTERNAL_REDIRECT',
  {
    providedIn: 'root',
    factory: () => (url: string) => {
      window.location.assign(url);
    },
  },
);

const BLOCKED_PROTOCOLS = new Set([
  'javascript:',
  'data:',
  'file:',
  'vbscript:',
  'blob:',
  'about:',
]);

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

function isLoopbackHttp(parsed: URL): boolean {
  return parsed.protocol === 'http:' && LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
}

/**
 * Validate an OAuth `redirect_to` URL returned by `POST /api/v1/oauth/authorize/decision`.
 *
 * Defense-in-depth checks:
 * - Rejects malformed URLs, surrounding whitespace, control characters, fragments, and userinfo.
 * - Unconditionally blocks dangerous schemes (`javascript:`, `data:`, `file:`, `vbscript:`, `blob:`, `about:`).
 * - Rejects non-loopback `http://` URLs.
 * - When `expectedRedirectUri` (from the server-validated preview) is provided, requires exact
 *   scheme + host + port + path equality (and preserves any static query parameters) so both
 *   `https://`, loopback `http://`, and private-use desktop schemes (e.g. `cursor://`) work safely
 *   without permitting open redirects.
 */
export function isSafeOAuthRedirectUrl(
  rawUrl: string | null | undefined,
  expectedRedirectUri?: string | null,
): boolean {
  if (!rawUrl || rawUrl !== rawUrl.trim() || hasControlChar(rawUrl) || rawUrl.includes('#')) {
    return false;
  }

  let target: URL;
  try {
    target = new URL(rawUrl);
  } catch {
    return false;
  }

  if (BLOCKED_PROTOCOLS.has(target.protocol) || target.hash || target.username || target.password) {
    return false;
  }

  if (target.protocol === 'http:' && !isLoopbackHttp(target)) {
    return false;
  }

  if (target.protocol === 'https:' && !target.hostname) {
    return false;
  }

  if (expectedRedirectUri !== undefined && expectedRedirectUri !== null) {
    if (
      !expectedRedirectUri ||
      expectedRedirectUri !== expectedRedirectUri.trim() ||
      hasControlChar(expectedRedirectUri) ||
      expectedRedirectUri.includes('#')
    ) {
      return false;
    }

    let expected: URL;
    try {
      expected = new URL(expectedRedirectUri);
    } catch {
      return false;
    }

    if (
      BLOCKED_PROTOCOLS.has(expected.protocol) ||
      expected.hash ||
      expected.username ||
      expected.password
    ) {
      return false;
    }

    if (expected.protocol === 'http:' && !isLoopbackHttp(expected)) {
      return false;
    }

    if (
      target.protocol !== expected.protocol ||
      target.hostname.toLowerCase() !== expected.hostname.toLowerCase() ||
      target.port !== expected.port ||
      target.pathname !== expected.pathname
    ) {
      return false;
    }

    // Preserve any static query parameters registered on expected redirect_uri.
    for (const [key, value] of expected.searchParams.entries()) {
      if (!target.searchParams.getAll(key).includes(value)) {
        return false;
      }
    }

    return true;
  }

  // Standalone fallback without preview context: strictly https:// or loopback http://.
  return target.protocol === 'https:' || isLoopbackHttp(target);
}
