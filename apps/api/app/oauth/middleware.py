"""Scoped non-credentialed ASGI CORS middleware for public OAuth/MCP endpoints."""

from fastapi import Response, status
from starlette.datastructures import MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

_PUBLIC_OAUTH_ALLOW_HEADERS = (
    "Authorization, Content-Type, Accept, MCP-Protocol-Version, "
    "Mcp-Session-Id, X-Request-ID"
)
_PUBLIC_OAUTH_ALLOW_HEADERS_SET = frozenset(
    h.strip().lower() for h in _PUBLIC_OAUTH_ALLOW_HEADERS.split(",")
)
_PUBLIC_OAUTH_EXPOSE_HEADERS = (
    "WWW-Authenticate, Mcp-Session-Id, X-Request-ID, Retry-After"
)


def build_public_oauth_cors_paths(resource_path: str = "/mcp") -> dict[str, str]:
    """Return the path-to-methods map for public OAuth/MCP CORS handling."""
    normalized_resource_path = "/" + resource_path.strip("/")
    resource_metadata_path = (
        f"/.well-known/oauth-protected-resource{normalized_resource_path}"
    )
    return {
        "/.well-known/oauth-protected-resource": "GET, OPTIONS",
        resource_metadata_path: "GET, OPTIONS",
        "/.well-known/oauth-authorization-server": "GET, OPTIONS",
        "/oauth/register": "POST, OPTIONS",
        "/oauth/token": "POST, OPTIONS",
        "/oauth/revoke": "POST, OPTIONS",
        normalized_resource_path: "POST, OPTIONS",
    }


class PublicOAuthCorsMiddleware:
    """Outermost non-credentialed CORS handler scoped strictly to OAuth/MCP paths."""

    def __init__(self, app: ASGIApp, *, allowed_paths: dict[str, str]) -> None:
        self.app = app
        self.allowed_paths = allowed_paths

    async def __call__(
        self, scope: Scope, receive: Receive, send: Send
    ) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        path = scope.get("path", "")
        allowed_methods = self.allowed_paths.get(path)
        if allowed_methods is None:
            await self.app(scope, receive, send)
            return

        raw_headers = {
            k.decode("latin1").lower(): v.decode("latin1")
            for k, v in scope.get("headers", [])
        }
        if "origin" not in raw_headers:
            await self.app(scope, receive, send)
            return

        if scope.get("method") == "OPTIONS":
            req_headers = raw_headers.get("access-control-request-headers", "")
            requested = [
                h.strip().lower() for h in req_headers.split(",") if h.strip()
            ]
            if any(h not in _PUBLIC_OAUTH_ALLOW_HEADERS_SET for h in requested):
                resp = Response(
                    content="Disallowed CORS header",
                    status_code=status.HTTP_400_BAD_REQUEST,
                    media_type="text/plain",
                )
                await resp(scope, receive, send)
                return

            preflight = Response(
                status_code=status.HTTP_204_NO_CONTENT,
                headers={
                    "Access-Control-Allow-Origin": "*",
                    "Access-Control-Allow-Methods": allowed_methods,
                    "Access-Control-Allow-Headers": _PUBLIC_OAUTH_ALLOW_HEADERS,
                    "Access-Control-Max-Age": "600",
                },
            )
            await preflight(scope, receive, send)
            return

        async def _send_with_public_cors(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers["Access-Control-Allow-Origin"] = "*"
                headers["Access-Control-Expose-Headers"] = (
                    _PUBLIC_OAUTH_EXPOSE_HEADERS
                )
                if "access-control-allow-credentials" in headers:
                    del headers["access-control-allow-credentials"]
            await send(message)

        await self.app(scope, receive, _send_with_public_cors)
