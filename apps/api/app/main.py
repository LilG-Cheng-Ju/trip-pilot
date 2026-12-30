"""FastAPI application entrypoint for Tripilot."""

from collections.abc import AsyncGenerator, Awaitable, Callable
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated

from fastapi import Depends, FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi_core.oauth import PublicOAuthCorsMiddleware
from fastapi_core.observability.health import create_health_router
from fastapi_core.observability.logging import configure_logging
from fastapi_core.resilience.http import close_shared_http_client
from fastapi_core.security.headers import install_edge_middleware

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
from app.core.oauth_wiring import build_tripilot_oauth_routers
from app.services.fx_service import FxRateUnavailableError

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


@asynccontextmanager
async def _lifespan(_: FastAPI) -> AsyncGenerator[None, None]:
    # Schema evolution is managed exclusively by Alembic migrations, never at runtime.
    async with mcp_router.mcp_lifespan():
        try:
            yield
        finally:
            await close_shared_http_client()


def _get_health_dev_env(
    runtime_settings: Annotated[Settings, Depends(get_settings)],
) -> str | None:
    """Expose APP_ENV in /healthz solely when running in DEV mode."""
    return runtime_settings.app_env if runtime_settings.is_dev else None


def create_app(settings_override: Settings | None = None) -> FastAPI:
    """Build and configure the FastAPI application instance."""
    settings = settings_override or get_settings()
    configure_logging(
        settings.is_dev,
        token_prefixes=("tp_pat_", "tp_oat_", "tp_ort_", "tp_ocs_", "tp_ocd_"),
    )
    mcp_router.configure_mcp_branding(settings)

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

    # Public share tokens may carry booking refs or be soft-revoked at any time,
    # so only static airport lookups omit Cache-Control: no-store under /api/v1/.
    install_edge_middleware(
        application,
        is_dev=settings.is_dev,
        no_store_prefixes=("/api/v1/", "/mcp", "/oauth/"),
        no_store_exclude_prefixes=("/api/v1/airports/",),
        pragma_no_cache_prefixes=("/oauth/",),
        relaxed_csp_paths=("/api/v1/docs", "/api/v1/redoc"),
        permissions_policy="geolocation=(), microphone=(), camera=()",
    )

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
        PublicOAuthCorsMiddleware,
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

    application.include_router(
        create_health_router(
            service_name="tripilot-api",
            get_db=get_db,
            get_dev_env=_get_health_dev_env,
        )
    )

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

    return application


app = create_app()
