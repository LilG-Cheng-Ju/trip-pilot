# Tripilot

**Mobile-First, Agent-Native Travel Itinerary Platform.**

Tripilot pairs a calm, editorial mobile PWA (see [DESIGN.md](DESIGN.md) and [`tokens.css`](apps/web/src/styles/tokens.css)) with a structured travel data model and first-class Remote & Local MCP integration.

## Highlights

- **Multi-Trip Overview**: Manage domestic and international trips across `Upcoming` and `Completed` tabs with searchable multi-country selection (50+ countries), 180-day departure countdowns, and flexible return dates (`End Date`, `Trip Length`, or `Decide Later` + `+ Add Day`).
- **Two-Layer Plan Alternatives**:
  - **Whole-Day Variants (`DayOption`)**: Clean single-plan view by default; add `Plan B` from blank or cloned from the current plan, rename any plan inline, and safely delete backups (guarded so the last remaining plan cannot be removed).
  - **Slot-Level Multi-Choice (`choice_group_id`)**: Keep multiple candidates for a single slot with 0ms optimistic switching that updates map pins and route distance.
- **Split Transit Model & Smart Places**: Boarding-pass `FLIGHT` cards (auto Great-Circle distance & airport pin), `RESERVED_TRANSIT`, slim `LOCAL_TRANSIT` connectors, `STAY` cards with automatic cross-day basecamp inheritance on the map, `SPOT` & `FOOD` cards with **Google Places API (New)** search, safe Google Maps URL resolution, editable route/address field, cloud attachment links, and one-tap local-language name copy (`local_name`).
- **Interactive Maps & Privacy-First Sharing**: Lazy-loaded **MapLibre GL JS** with semantic pin colors synced 1:1 with card dots, always-on desktop split view, mobile thumb-zone bottom sheet + floating preview card, and read-only share links (`/s/:token`) with backend-enforced privacy policies.
- **Zero-Friction Expenses & Travel Stats**: 1-tap quick expense logging with live cached FX rates, multi-currency totals, and annual/lifetime travel dashboard (`All | Domestic | International`) without double-counting backup options.
- **Agent-Native Remote MCP & OAuth 2.1**: In-process Streamable HTTP MCP endpoint (`POST /mcp`) with standards-compliant MCP OAuth 2.1 Authorization Server (RFC 9728 / 8414 / 7591 / 7636 / 8707 / 9207 / 7009), public `/llms.txt`, pruned `/gpt-openapi.json`, and agent `SKILL.md`, supporting both one-click OAuth 2.1 (`tp_oat_*`) and scoped Personal API Tokens (`tp_pat_*`).

## Monorepo Architecture

```text
trip-pilot/
├── apps/
│   ├── web/          # Angular 22 PWA (Standalone, Signals, NgRx SignalStore, MapLibre GL, i18n en/zh-TW)
│   └── api/          # FastAPI + SQLAlchemy 2.x (async) + Alembic + Remote /mcp, OAuth 2.1 & /llms.txt
├── .agents/
│   └── skills/       # Agent skills (`tripilot/SKILL.md`, `tripilot-release/SKILL.md`)
├── docs/
│   └── DEPLOY.md     # Firebase Hosting + Google Cloud Run + Supabase deployment guide
├── DESIGN.md         # Editorial Travel & Precision Aviation design system
└── docker-compose.yaml
```

## MCP OAuth 2.1 & Core Infrastructure

Tripilot's backend (`apps/api`) builds on [`fastapi-core`](https://github.com/LilG-Cheng-Ju/fastapi-core) (`v0.3.0`, installed from its GitHub Release wheel) for reusable, framework-native FastAPI primitives:

- **In-Process MCP OAuth 2.1 Authorization Server (`fastapi_core.oauth`)**: Zero-sidecar OAuth 2.1 server supporting RFC 9728 Protected Resource Metadata (`/.well-known/oauth-protected-resource/mcp`), RFC 8414 Authorization Server Metadata (`/.well-known/oauth-authorization-server`), RFC 7591 Dynamic Client Registration (`POST /oauth/register`), Admin-provisioned static confidential clients, PKCE `S256`, RFC 8707 `resource` binding, RFC 9207 `iss`, rotating refresh tokens with reuse revocation, RFC 7009 revocation, and an interactive Angular `/oauth/consent` + Connected AI Apps management UI.
- **Security & Edge Hardening (`fastapi_core.security`)**: Pure ASGI `EdgeSecurityMiddleware` (`X-Request-ID`, `CSP`, `Permissions-Policy`, `Cache-Control: no-store`, unhandled `500` masking), canonical HTTP origin validation & `PROD` fail-closed resolution (`origin`), outbound SSRF guards (`ssrf`), and bounded sliding-window rate limiting (`ratelimit`).
- **Resilience, Observability & AI Discovery (`fastapi_core.{resilience,observability,openapi}`)**: Shared `httpx.AsyncClient` with retries & circuit breakers (`resilience.http`), request-correlated JSON/dev logging with automatic `Bearer` / `?token=` / `tp_*` secret redaction (`observability.logging`), `/healthz` & `/readyz` probes (`observability.health`), and pruned Custom GPT OpenAPI schema generation (`openapi.prune`).

## Quick Start (Docker)

1. Copy `.env.example` to `.env` (optionally add `GOOGLE_PLACES_API_KEY`):
   ```bash
   cp .env.example .env
   ```
2. Launch both containers with live hot reload:
   ```bash
   docker compose up --build
   ```
3. Open:
   - **Web App**: `http://localhost:4200`
   - **API Swagger Docs**: `http://localhost:8000/api/v1/docs`

## Testing

```bash
# Backend (FastAPI)
docker run --rm -v "$PWD/apps/api:/app" tripilot-api:dev sh -c "ruff check . && pytest -q -p no:cacheprovider"

# Frontend (Angular 22 + Vitest)
docker run --rm -v "$PWD/apps/web:/app" -v /app/node_modules tripilot-web:dev sh -c "npx ng test --watch=false && npm run build"
```

## Cloud Deployment

See [docs/DEPLOY.md](docs/DEPLOY.md) for deploying to **Firebase Hosting + Google Cloud Run + Supabase PostgreSQL** (including shared `DB_SCHEMA` isolation and Transaction Pooler port `6543`).
