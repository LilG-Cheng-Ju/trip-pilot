import { isSafeOAuthRedirectUrl } from './oauth-redirect.utils';

describe('oauth-redirect.utils', () => {
  it('allows https and loopback http redirect URLs matching expected redirect_uri', () => {
    expect(
      isSafeOAuthRedirectUrl(
        'https://claude.ai/api/mcp/auth_callback?code=tp_ocd_123&state=xyz&iss=https%3A%2F%2Fapi.tripilot.app',
        'https://claude.ai/api/mcp/auth_callback',
      ),
    ).toBe(true);

    expect(
      isSafeOAuthRedirectUrl(
        'http://localhost:6274/oauth/callback?code=abc',
        'http://localhost:6274/oauth/callback',
      ),
    ).toBe(true);

    expect(
      isSafeOAuthRedirectUrl(
        'http://127.0.0.1:8080/cb?error=access_denied',
        'http://127.0.0.1:8080/cb',
      ),
    ).toBe(true);

    expect(
      isSafeOAuthRedirectUrl(
        'http://[::1]:5173/callback?code=123',
        'http://[::1]:5173/callback',
      ),
    ).toBe(true);
  });

  it('allows private-use desktop app schemes when matching expected redirect_uri', () => {
    expect(
      isSafeOAuthRedirectUrl(
        'cursor://anysphere.cursor-mcp/oauth/callback?code=tp_ocd_abc&state=s1',
        'cursor://anysphere.cursor-mcp/oauth/callback',
      ),
    ).toBe(true);

    expect(
      isSafeOAuthRedirectUrl(
        'com.example.mcp://auth/cb?mode=pkce&code=123',
        'com.example.mcp://auth/cb?mode=pkce',
      ),
    ).toBe(true);
  });

  it('rejects host, port, path, scheme, or static query mismatches against expected redirect_uri', () => {
    expect(
      isSafeOAuthRedirectUrl(
        'https://evil.example/api/mcp/auth_callback?code=123',
        'https://claude.ai/api/mcp/auth_callback',
      ),
    ).toBe(false);

    expect(
      isSafeOAuthRedirectUrl(
        'https://claude.ai/other/path?code=123',
        'https://claude.ai/api/mcp/auth_callback',
      ),
    ).toBe(false);

    expect(
      isSafeOAuthRedirectUrl(
        'http://localhost:9999/cb?code=123',
        'http://localhost:6274/cb',
      ),
    ).toBe(false);

    expect(
      isSafeOAuthRedirectUrl(
        'https://claude.ai/cb?code=123',
        'https://claude.ai/cb?tenant=required',
      ),
    ).toBe(false);
  });

  it('blocks dangerous schemes, non-loopback http, lookalike localhost hosts, userinfo, fragments, and control chars', () => {
    expect(isSafeOAuthRedirectUrl('javascript:alert(1)', 'javascript:alert(1)')).toBe(false);
    expect(isSafeOAuthRedirectUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeOAuthRedirectUrl('file:///etc/passwd', 'file:///etc/passwd')).toBe(false);
    expect(isSafeOAuthRedirectUrl('vbscript:msgbox(1)', 'vbscript:msgbox(1)')).toBe(false);
    expect(isSafeOAuthRedirectUrl('blob:https://example.com/123', 'blob:https://example.com/123')).toBe(false);

    expect(
      isSafeOAuthRedirectUrl('http://example.com/cb?code=1', 'http://example.com/cb'),
    ).toBe(false);
    expect(
      isSafeOAuthRedirectUrl('http://localhost.evil.com/cb?code=1', 'http://localhost.evil.com/cb'),
    ).toBe(false);
    expect(
      isSafeOAuthRedirectUrl('http://127.0.0.1.evil.com/cb?code=1', 'http://127.0.0.1.evil.com/cb'),
    ).toBe(false);

    expect(
      isSafeOAuthRedirectUrl(
        'https://user:pass@claude.ai/cb?code=1',
        'https://claude.ai/cb',
      ),
    ).toBe(false);
    expect(
      isSafeOAuthRedirectUrl(
        'https://claude.ai/cb?code=1#frag',
        'https://claude.ai/cb',
      ),
    ).toBe(false);
    expect(isSafeOAuthRedirectUrl(' https://claude.ai/cb?code=1 ', 'https://claude.ai/cb')).toBe(
      false,
    );
    expect(
      isSafeOAuthRedirectUrl('https://claude.ai/cb?code=1\r\n', 'https://claude.ai/cb'),
    ).toBe(false);
    expect(isSafeOAuthRedirectUrl('cursor://app/cb?code=1')).toBe(false);
  });
});
