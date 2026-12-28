"""FastAPI application entrypoint for Tripilot."""

import asyncio
import logging
import re
import uuid
from collections.abc import AsyncGenerator, Awaitable, Callable
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated

from fastapi import Depends, FastAPI, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.datastructures import MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app import models as _models  # noqa: F401
from app.api.v1 import admin as admin_router
from app.api.v1 import airports as airports_router
from app.api.v1 import checklists as checklists_router
from app.api.v1 import expenses as expenses_router
from app.api.v1 import fx as fx_router
from app.api.v1 import links as links_router
from app.api.v1 import mcp as mcp_router
from app.api.v1 import me as me_router
from app.api.v1 import places as places_router
from app.api.v1 import public as public_router
from app.api.v1 import stats as stats_router
from app.api.v1 import trips as trips_router
from app.core.config import Settings, get_settings
from app.core.database import get_db
from app.core.http_client import close_shared_http_client
from app.core.logging import configure_logging, request_id_ctx
from app.core.oauth_wiring import build_tripilot_oauth_routers
from app.services.fx_service import FxRateUnavailableError

logger = logging.getLogger(__name__)
_REQUEST_ID_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")
_READYZ_TIMEOUT_SECONDS = 2.0

_CORS_ALLOW_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]
_CORS_ALLOW_HEADERS = [
    "Authorization",
    "Content-Type",
    "X-Request-ID",
    "Accept",
    "Accept-Language",
    "Mcp-Session-Id",
    "MCP-Protocol-Version",
]
_CORS_EXPOSE_HEADERS = [
    "X-Request-ID",
    "Retry-After",
    "Mcp-Session-Id",
    "WWW-Authenticate",
]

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


class _PublicOAuthCorsMiddleware:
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


@asynccontextmanager
async def _lifespan(_: FastAPI) -> AsyncGenerator[None, None]:
    # Schema evolution is managed exclusively by Alembic migrations, never at runtime.
    async with mcp_router.mcp_lifespan():
        try:
            yield
        finally:
            await close_shared_http_client()


def _apply_security_headers(
    request: Request,
    response: Response,
    *,
    is_dev: bool,
) -> None:
    """Attach baseline API edge security headers to every HTTP response."""
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")

    path = request.url.path
    if is_dev and path in ("/api/v1/docs", "/api/v1/redoc"):
        response.headers.setdefault("Content-Security-Policy", "frame-ancestors 'none'")
    else:
        response.headers.setdefault(
            "Content-Security-Policy",
            "default-src 'none'; frame-ancestors 'none'",
        )

    # Public share tokens may carry booking refs or be soft-revoked at any time,
    # so only static airport lookups omit Cache-Control: no-store under /api/v1/.
    is_no_store_api = path.startswith("/api/v1/") and not path.startswith(
        "/api/v1/airports/"
    )
    is_mcp = path == "/mcp" or path.startswith("/mcp/")
    is_oauth = path.startswith("/oauth/")
    if is_no_store_api or is_mcp or is_oauth:
        response.headers.setdefault("Cache-Control", "no-store")
    if is_oauth:
        response.headers.setdefault("Pragma", "no-cache")


def create_app(settings_override: Settings | None = None) -> FastAPI:
    """Build and configure the FastAPI application instance."""
    settings = settings_override or get_settings()
    configure_logging(settings.is_dev)

    application = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        openapi_url="/api/v1/openapi.json" if settings.is_dev else None,
        docs_url="/api/v1/docs" if settings.is_dev else None,
        redoc_url="/api/v1/redoc" if settings.is_dev else None,
        lifespan=_lifespan,
    )

    @application.exception_handler(FxRateUnavailableError)
    async def handle_fx_unavailable(
        _request: Request, exc: FxRateUnavailableError
    ) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={"detail": str(exc)},
        )

    @application.middleware("http")
    async def attach_request_id(
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        incoming = request.headers.get("X-Request-ID", "").strip()
        req_id = (
            incoming if _REQUEST_ID_RE.fullmatch(incoming) else uuid.uuid4().hex[:16]
        )
        token = request_id_ctx.set(req_id)
        try:
            try:
                response = await call_next(request)
            except Exception as exc:
                logger.exception("Unhandled exception: %s", type(exc).__name__)
                response = JSONResponse(
                    status_code=500,
                    content={
                        "detail": "Internal server error",
                        "request_id": req_id,
                    },
                )
            response.headers["X-Request-ID"] = req_id
            _apply_security_headers(request, response, is_dev=settings.is_dev)
            return response
        finally:
            request_id_ctx.reset(token)

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=_CORS_ALLOW_METHODS,
        allow_headers=_CORS_ALLOW_HEADERS,
        expose_headers=_CORS_EXPOSE_HEADERS,
    )
    oauth_routers = build_tripilot_oauth_routers()
    # Registered after CORSMiddleware so it runs outermost for public OAuth/MCP paths.
    application.add_middleware(
        _PublicOAuthCorsMiddleware,
        allowed_paths=oauth_routers.public_cors_paths,
    )

    application.include_router(me_router.router, prefix="/api/v1")
    application.include_router(admin_router.router, prefix="/api/v1")
    application.include_router(oauth_routers.api_router, prefix="/api/v1")
    application.include_router(oauth_routers.admin_router, prefix="/api/v1")
    application.include_router(trips_router.router, prefix="/api/v1")
    application.include_router(public_router.router, prefix="/api/v1")
    application.include_router(airports_router.router, prefix="/api/v1")
    application.include_router(places_router.router, prefix="/api/v1")
    application.include_router(fx_router.router, prefix="/api/v1")
    application.include_router(links_router.router, prefix="/api/v1")
    application.include_router(expenses_router.router, prefix="/api/v1")
    application.include_router(checklists_router.router, prefix="/api/v1")
    application.include_router(stats_router.router, prefix="/api/v1")
    application.include_router(oauth_routers.public_router)
    application.include_router(mcp_router.router)

    @application.get("/healthz", tags=["system"])
    async def healthz(
        runtime_settings: Annotated[Settings, Depends(get_settings)],
    ) -> dict[str, str]:
        payload = {
            "status": "ok",
            "service": "tripilot-api",
        }
        if runtime_settings.is_dev:
            payload["env"] = runtime_settings.app_env
        return payload

    _icons_dir = Path(__file__).resolve().parent / "data" / "icons"
    _icon_routes: tuple[tuple[str, str, str], ...] = (
        ("/favicon.ico", "favicon.ico", "image/x-icon"),
        ("/favicon.svg", "favicon.svg", "image/svg+xml"),
        ("/apple-touch-icon.png", "apple-touch-icon.png", "image/png"),
        ("/icon.png", "icon-512.png", "image/png"),
        ("/icon-192.png", "icon-192.png", "image/png"),
    )
    for _route_path, _filename, _media_type in _icon_routes:
        _file_path = _icons_dir / _filename

        def _make_icon_handler(
            target: Path = _file_path, media_type: str = _media_type
        ) -> Callable[[], Awaitable[FileResponse]]:
            async def _serve_icon() -> FileResponse:
                return FileResponse(
                    target,
                    media_type=media_type,
                    headers={"Cache-Control": "public, max-age=86400"},
                )

            return _serve_icon

        application.add_api_route(
            _route_path,
            _make_icon_handler(),
            methods=["GET"],
            include_in_schema=False,
        )

    @application.get("/readyz", tags=["system"])
    async def readyz(
        db: Annotated[AsyncSession, Depends(get_db)],
    ) -> JSONResponse:
        """Verify live database connectivity with a bounded timeout."""
        try:
            await asyncio.wait_for(
                db.execute(text("SELECT 1")),
                timeout=_READYZ_TIMEOUT_SECONDS,
            )
        except Exception as exc:
            logger.warning("Readiness probe failed: %s", type(exc).__name__)
            return JSONResponse(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                content={
                    "status": "unavailable",
                    "service": "tripilot-api",
                    "database": "unavailable",
                },
            )
        return JSONResponse(
            status_code=status.HTTP_200_OK,
            content={
                "status": "ok",
                "service": "tripilot-api",
                "database": "ok",
            },
        )

    return application


app = create_app()
