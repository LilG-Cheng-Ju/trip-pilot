# Tripilot Spec Index (`docs/specs/INDEX.md`)

Registry of Tripilot's living Spec-Driven Development (SDD) artifacts. Every specification reflects the **current As-Is system state**; update the relevant `<domain>_spec.md` and `<domain>_test.md` alongside any behavioral change.

## Foundation Docs
- **System Overview**: [overview_spec.md](./overview_spec.md) — System boundaries, core entities, and global non-goals.
- **Architectural Decisions**: [decisions.md](./decisions.md) — Verified trade-offs (`ADR-01`..`ADR-07`).
- **Design System Gate**: [../../DESIGN.md](../../DESIGN.md) — Editorial Travel & Precision Aviation tokens, Light/Dark sibling scopes, UI bans.

## Domain Specifications
| Domain | Spec | Test Spec | Primary Code Scope | Status |
|---|---|---|---|---|
| `auth_and_admin` | [auth_and_admin_spec.md](./auth_and_admin/auth_and_admin_spec.md) | [auth_and_admin_test.md](./auth_and_admin/auth_and_admin_test.md) | `me.py`, `admin.py`, `core/auth.py`, `models/{user,system}.py`, `features/{auth,profile,admin}`, `state/{auth,announcement,admin}` | `Draft (Reverse-Engineered As-Is)` (`31R` / `44T`) |
| `trips_and_itinerary` | [trips_and_itinerary_spec.md](./trips_and_itinerary/trips_and_itinerary_spec.md) | [trips_and_itinerary_test.md](./trips_and_itinerary/trips_and_itinerary_test.md) | `trips.py`, `places.py`, `airports.py`, `links.py`, `models/trip.py`, `services/trip_service/*`, `features/{trips,itinerary}`, `state/{trip,itinerary}` | `Draft (Reverse-Engineered As-Is)` (`21R` / `38T`) |
| `expenses_and_fx` | [expenses_and_fx_spec.md](./expenses_and_fx/expenses_and_fx_spec.md) | [expenses_and_fx_test.md](./expenses_and_fx/expenses_and_fx_test.md) | `expenses.py`, `fx.py`, `stats.py`, `services/{expense,fx,stats}_service.py`, `split_math.py`, `features/{expenses,stats}`, `state/{expense,stats}` | `Draft (Reverse-Engineered As-Is)` (`18R` / `29T`) |
| `checklists` | [checklists_spec.md](./checklists/checklists_spec.md) | [checklists_test.md](./checklists/checklists_test.md) | `checklists.py`, `mcp/tools_checklists.py`, `models/checklist.py`, `services/checklist_{service,presets}.py`, `state/checklist`, `features/itinerary/{trip-brief-page,*checklist*}` | `Draft (Reverse-Engineered As-Is)` (`18R` / `33T`) |
| `public_sharing` | [public_sharing_spec.md](./public_sharing/public_sharing_spec.md) | [public_sharing_test.md](./public_sharing/public_sharing_test.md) | `public.py`, share routes in `trips.py`, `services/trip_service/shares.py`, `features/share`, `trip-share-modal`, `state/itinerary/itinerary-shares.feature.ts` | `Draft (Reverse-Engineered As-Is)` (`14R` / `23T`) |
| `mcp_and_openapi` | [mcp_and_openapi_spec.md](./mcp_and_openapi/mcp_and_openapi_spec.md) | [mcp_and_openapi_test.md](./mcp_and_openapi/mcp_and_openapi_test.md) | `api/v1/mcp/*`, `main.py` (`/healthz`, `/readyz`, middleware), `core/{http_client,rate_limit,net_safety,logging}.py`, `SKILL.md` parity | `Draft (Reverse-Engineered As-Is)` (`34R` / `35T`) |
