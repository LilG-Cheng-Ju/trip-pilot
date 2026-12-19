# Tripilot Agent Guide

Mobile-first, agent-native travel platform (`apps/web` Angular 22 PWA + `apps/api` FastAPI + Remote MCP).

## Sub-Guides & Gates
- **Backend (`apps/api`)**: [apps/api/AGENTS.md](apps/api/AGENTS.md)
- **Frontend (`apps/web`)**: [apps/web/AGENTS.md](apps/web/AGENTS.md)
- **Design System Gate**: [DESIGN.md](DESIGN.md) (mandatory before UI/CSS edits)
- **Cloud Deployment**: [docs/DEPLOY.md](docs/DEPLOY.md)
- **Repo Skills**: [.agents/skills/tripilot/SKILL.md](.agents/skills/tripilot/SKILL.md), [.agents/skills/tripilot-release/SKILL.md](.agents/skills/tripilot-release/SKILL.md)

## Spec-Driven Development (SDD)
- **System Overview**: [docs/specs/overview_spec.md](docs/specs/overview_spec.md)
- **Architecture Decisions**: [docs/specs/decisions.md](docs/specs/decisions.md)
- **Domain Spec Index**: [docs/specs/INDEX.md](docs/specs/INDEX.md)
- Read the relevant domain spec and `decisions.md` before changing behavior; keep `<domain>_spec.md` and `<domain>_test.md` synchronized with code/test edits.

## Verified Commands
- **Docker Dev Stack (repo root)**: `cp .env.example .env && docker compose up --build`
- **Backend (`apps/api/`)**: `uv sync --frozen --extra dev && uv run ruff check . && uv run mypy app tests && uv run pytest -q`
- **Frontend (`apps/web/`)**: `npm ci && npx tsc -p tsconfig.app.json --noEmit && npx tsc -p tsconfig.spec.json --noEmit && npm run lint && npx ng test --watch=false && npm run build`
- **Release Notes Sync Check (repo root)**: `node scripts/sync-releases.mjs --check`

## Repo Rules
- Never hand-edit `CHANGELOG.md`, `apps/web/src/app/core/config/*.generated.ts`, or `apps/web/ngsw-config.json` release metadata; update `releases.json` and run `node scripts/sync-releases.mjs`.
- Keep REST endpoints, `apps/api/app/api/v1/mcp/`, `/llms.txt`, `/gpt-openapi.json`, and `.agents/skills/tripilot/SKILL.md` in parity.
