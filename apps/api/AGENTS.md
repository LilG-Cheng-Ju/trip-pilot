# Backend Guide (`apps/api`)

FastAPI + async SQLAlchemy 2.x + Alembic + in-process Streamable HTTP MCP server.

## Layering (`apps/api/app/`)
- `main.py`: `create_app()` factory, `install_edge_middleware` (pure ASGI `EdgeSecurityMiddleware` from `fastapi_core.security.headers`: `X-Request-ID`, security headers including `Permissions-Policy: geolocation=(), microphone=(), camera=()`, `Cache-Control: no-store` on private `/api/v1/*`, `/mcp`, `/oauth/*`, `Pragma: no-cache` on `/oauth/*`), `CORSMiddleware`, outermost pure ASGI `PublicOAuthCorsMiddleware` (`fastapi_core.oauth`), `FxRateUnavailableError -> 503` handler, `create_health_router` (`fastapi_core.observability.health`: `/healthz`, `/readyz` 2s DB probe), `configure_logging` (`fastapi_core.observability.logging`, with `tp_*` / `Bearer` / `?token=` secret redaction), and `close_shared_http_client` (`fastapi_core.resilience.http`).
- `api/v1/`: Thin REST routers (`me.py`, `admin.py`, `trips.py`, `places.py`, `airports.py`, `links.py`, `expenses.py`, `fx.py`, `stats.py`, `checklists.py`, `public.py`) and `mcp/` (`POST /mcp` with RFC 9728 `WWW-Authenticate` via `fastapi_core.oauth.build_bearer_challenge`, `GET /llms.txt`, `GET /gpt-openapi.json` via `fastapi_core.openapi.prune`).
- `core/`: `config.py` (fail-closed `APP_ENV=PROD`, `TRUSTED_PROXY_HOPS=1`, canonical origin validation/resolution via `fastapi_core.security.origin`), `auth.py` (`PAT tp_pat_*` -> OAuth `tp_oat_*` via `fastapi_core.oauth.OAuthService` -> `DEV` bypass -> Firebase ID token, RBAC `USER | FRIEND | ADMIN | OWNER`, PAT/OAuth scopes, human-only dependencies, `build_bearer_challenge`), `oauth_wiring.py` (wires `fastapi_core.oauth` `v0.3.0` with `tp_*` prefixes, `OAUTH_MODELS`, and `PUBLIC_BASE_URL` `PROD` fail-closed `503`), `database.py`, `rate_limit.py` (thin Tripilot auth/settings wrappers over `fastapi_core.security.ratelimit`). Shared SSRF (`fastapi_core.security.ssrf`), origin helpers (`fastapi_core.security.origin`), OpenAPI pruning (`fastapi_core.openapi.prune`), HTTP pool/circuit breaker (`fastapi_core.resilience.http`; Google Places `POST` passes `retry_non_idempotent=True`), secret-redacting logging, health probes, edge headers, and OAuth 2.1 come from `LilG-Cheng-Ju/fastapi-core` `v0.3.0` (GitHub Release wheel).
- `services/` & `repositories/`: Domain business logic (`trip_service/` mixins, `expense_service.py`, `split_math.py`, `fx_service.py`, `stats_service.py`, `checklist_service.py`, `checklist_presets.py`, `admin_service.py`, `places.py`, `routing.py`, `airport_service.py`) and `repositories/trip_repository.py` (`selectinload` loaders).
- `models/` & `schemas/`: SQLAlchemy ORM (`user.py`, `trip.py`, `checklist.py`, `system.py`, `oauth.py` via `create_oauth_models`, `enums.py`) and Pydantic v2 DTOs.

## Critical Gotchas
- **Pure Alembic DDL**: Schema evolution runs solely via `alembic/versions/`; never call `Base.metadata.create_all` at runtime. `alembic/env.py` uses `render_as_batch=True` on SQLite and `pg_advisory_xact_lock(84729105)` + optional `DB_SCHEMA` + `statement_cache_size=0` (Supabase PgBouncer `:6543`) on PostgreSQL.
- **SQLite / Cascade Parity**: `PRAGMA foreign_keys=ON` is enforced per connection (`core/database.py`); multi-cascade tables (`route_segments`, `expense_splits`, `trip_settlements`) require `__mapper_args__ = {"confirm_deleted_rows": False}`.
- **Fail-Closed FX & Decimal Money**: Persist currency amounts as `Numeric(12, 2)` / `Decimal` (`split_math.py`). Live FX lookups without a valid cache hit raise `FxRateUnavailableError` (`503` REST / `ToolError` MCP).
- **Agent Parity**: Keep `api/v1/trips.py` & `api/v1/checklists.py` aligned with `api/v1/mcp/tools_*.py`, `_EXCLUDED_GPT_OPENAPI_PREFIXES` in `api/v1/mcp/discovery.py`, `/llms.txt`, and `../../.agents/skills/tripilot/SKILL.md`.
- **Tests & Specs**: Check [../../docs/specs/INDEX.md](../../docs/specs/INDEX.md) and [../../docs/specs/decisions.md](../../docs/specs/decisions.md) before modifying rules.

## Verified Commands (run inside `apps/api/`)
```bash
uv sync --frozen --extra dev
uv run ruff check .
uv run mypy app tests
uv run pytest -q
rm -f ci_alembic.db
DATABASE_URL="sqlite+aiosqlite:///./ci_alembic.db" uv run alembic upgrade head
DATABASE_URL="sqlite+aiosqlite:///./ci_alembic.db" uv run alembic check
DATABASE_URL="sqlite+aiosqlite:///./ci_alembic.db" uv run alembic downgrade base
DATABASE_URL="sqlite+aiosqlite:///./ci_alembic.db" uv run alembic upgrade head
rm -f ci_alembic.db
```
