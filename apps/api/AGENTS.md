# Backend Guide (`apps/api`)

FastAPI + async SQLAlchemy 2.x + Alembic + in-process Streamable HTTP MCP server.

## Layering (`apps/api/app/`)
- `main.py`: `create_app()` factory, `X-Request-ID` & edge security headers middleware (`Cache-Control: no-store` on private `/api/v1/*` and `/mcp`), `FxRateUnavailableError -> 503` handler, `/healthz`, `/readyz` (2s DB probe).
- `api/v1/`: Thin REST routers (`me.py`, `admin.py`, `trips.py`, `places.py`, `airports.py`, `links.py`, `expenses.py`, `fx.py`, `stats.py`, `checklists.py`, `public.py`) and `mcp/` (`POST /mcp`, `GET /llms.txt`, `GET /gpt-openapi.json`).
- `core/`: `config.py` (fail-closed `APP_ENV=PROD` default), `auth.py` (`PAT tp_pat_*` -> `DEV` bypass -> Firebase ID token, RBAC `USER | FRIEND | ADMIN | OWNER`, PAT scopes, human-only dependencies), `database.py`, `net_safety.py` (SSRF IP/DNS check), `http_client.py` (`request_with_resilience`), `rate_limit.py`.
- `services/` & `repositories/`: Domain business logic (`trip_service/` mixins, `expense_service.py`, `split_math.py`, `fx_service.py`, `stats_service.py`, `checklist_service.py`, `checklist_presets.py`, `admin_service.py`, `places.py`, `routing.py`, `airport_service.py`) and `repositories/trip_repository.py` (`selectinload` loaders).
- `models/` & `schemas/`: SQLAlchemy ORM (`user.py`, `trip.py`, `checklist.py`, `system.py`, `enums.py`) and Pydantic v2 DTOs.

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
