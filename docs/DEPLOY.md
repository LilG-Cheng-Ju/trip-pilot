# Deploying Tripilot (Firebase + Cloud Run + Supabase)

Tripilot is designed for a zero-to-low-cost cloud stack:
- **Database**: Supabase PostgreSQL (either a dedicated project or a shared Postgres instance using `DB_SCHEMA=tripilot`)
- **Backend (`apps/api`)**: Google Cloud Run (Docker `prod` stage)
- **Frontend (`apps/web`)**: Firebase Hosting (Angular SPA + PWA) or Cloud Run Nginx container
- **Authentication**: Firebase Auth (Google/Email Sign-In) + in-process MCP OAuth 2.1 (`tp_oat_*`) + Personal API Tokens (`tp_pat_*`) for MCP/REST agents

---

## Step 1: Supabase PostgreSQL

1. Use an existing Supabase project (or create a second free-tier project).
2. If sharing an existing Supabase database (e.g., alongside `fiance-dashboard`), run once in the Supabase SQL Editor:
   ```sql
   CREATE SCHEMA IF NOT EXISTS tripilot;
   ```
3. Copy your async PostgreSQL connection string (Transaction Pooler on port `6543` is supported out of the box with `statement_cache_size=0`):
   ```text
   postgresql+asyncpg://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres
   ```
4. Apply the initial Alembic schema migration:
   ```bash
   cd apps/api
   DATABASE_URL="postgresql+asyncpg://..." DB_SCHEMA=tripilot alembic upgrade head
   ```

---

## Step 2: Deploy Backend (`apps/api`) to Google Cloud Run

From `apps/api/`:

```bash
gcloud run deploy tripilot-api \
  --source . \
  --region asia-east1 \
  --allow-unauthenticated \
  --set-env-vars "APP_ENV=PROD,DB_SCHEMA=tripilot,CORS_ORIGINS=https://<your-web-domain>,PUBLIC_BASE_URL=https://<your-api-domain>,FRONTEND_BASE_URL=https://<your-web-domain>" \
  --set-secrets "DATABASE_URL=tripilot-db-url:latest,GOOGLE_PLACES_API_KEY=tripilot-places-key:latest"
```

> [!IMPORTANT]
> Set both **`PUBLIC_BASE_URL`** and **`FRONTEND_BASE_URL`** on Cloud Run in production:
> - **`PUBLIC_BASE_URL`** (required in `PROD`; canonical API origin without trailing slash or path, e.g. `https://tripilot-api-xxxxx-de.a.run.app`): locks the OAuth 2.1 `issuer`, RFC 9728 `resource`, `WWW-Authenticate` `resource_metadata` URL, and RFC 9207 `iss` callback parameter to a single canonical origin. When unset in `PROD`, OAuth discovery (`/.well-known/oauth-*`), `GET /oauth/authorize`, and `POST /oauth/token` fail closed with HTTP `503` (instead of trusting request `Host` headers) and `POST /mcp` `401` challenges omit `resource_metadata`.
> - **`FRONTEND_BASE_URL`** (Firebase Hosting web origin, e.g. `https://<your-web-domain>`): tells `GET /oauth/authorize` where to redirect browsers for interactive `/oauth/consent`. If unset in `PROD`, Tripilot falls back to the first `https://` origin in `CORS_ORIGINS` and fails closed with HTTP `503` if none is configured.

> [!NOTE]
> `apps/api/Dockerfile` installs `fastapi-core` (`v0.3.0`) directly from its GitHub Release wheel (no `git` required in Docker stages), defaults to the `prod` stage, runs as a non-root user, and binds dynamically to Cloud Run's `$PORT` (`8080`).

Ensure Cloud Run's service account has access to verify Firebase ID tokens (automatic when deployed in the same GCP project as Firebase, or provide `FIREBASE_CREDENTIALS_PATH`).

---

## Step 3: Enable Firebase Auth & Configure Frontend (`apps/web`)

1. In Firebase Console (`tripilot-515515` or your Firebase project):
   - Enable **Authentication -> Sign-in method -> Google**.
   - Register a **Web App** and copy its `firebaseConfig`.
2. Create `apps/web/public/runtime-config.js` (loaded before Angular boots, never needs a rebuild to change endpoints):
   ```js
   window.__TRIPILOT_CONFIG__ = {
     apiBaseUrl: 'https://tripilot-api-xxxxx-de.a.run.app',
     firebase: {
       apiKey: '...',
       authDomain: 'tripilot-515515.firebaseapp.com',
       projectId: 'tripilot-515515',
     },
   };
   ```
3. Build and deploy to Firebase Hosting:
   ```bash
   cd apps/web
   npm run build
   firebase deploy --only hosting
   ```

---

## Step 4: Connect AI Assistants via Remote MCP

Tripilot supports three ways to connect MCP clients and AI agents to `https://<your-api-domain>/mcp`:

### Option A: One-Click OAuth 2.1 with Auto-Discovery & DCR (Recommended)
Works out of the box with OAuth 2.1 MCP clients (Claude, ChatGPT, VS Code, MCP Inspector, etc.):
1. Add the Remote MCP URL in your AI client:
   - **MCP URL**: `https://<your-api-domain>/mcp`
2. On first connect, `POST /mcp` responds with `401` and `WWW-Authenticate: Bearer resource_metadata="https://<your-api-domain>/.well-known/oauth-protected-resource/mcp"`.
3. The client automatically discovers `/.well-known/oauth-authorization-server`, registers via `POST /oauth/register` (RFC 7591), and opens Tripilot's `/oauth/consent` page in your browser to sign in and approve scopes (PKCE `S256` + automatic refresh token rotation).
4. Review or revoke connected AI apps anytime in Tripilot **Settings (`Profile`) -> Connected AI Apps**.

### Option B: Pre-Registered Static OAuth Client (Gemini Enterprise / Team or Fixed-Credential Platforms)
For platforms that require a pre-registered `client_id` + `client_secret` instead of Dynamic Client Registration:
1. As an `ADMIN` or `OWNER` signed in via Firebase, create a static client via `POST /api/v1/admin/oauth/clients`:
   ```bash
   curl -X POST "https://<your-api-domain>/api/v1/admin/oauth/clients" \
     -H "Authorization: Bearer <FIREBASE_ID_TOKEN>" \
     -H "Content-Type: application/json" \
     -d '{
       "client_name": "Gemini Enterprise",
       "redirect_uris": ["https://<platform-oauth-callback-url>"],
       "token_endpoint_auth_method": "client_secret_post"
     }'
   ```
   Save the returned `client_id` (`tp_cid_...`) and one-time `client_secret` (`tp_ocs_...`) immediately (`client_secret_basic` is also supported; use `DELETE /api/v1/admin/oauth/clients/{client_id}` to deactivate a client and revoke all its grants/tokens).
2. Enter the OAuth endpoints in the platform's connector settings:
   - **MCP URL**: `https://<your-api-domain>/mcp`
   - **Authorization URL**: `https://<your-api-domain>/oauth/authorize`
   - **Token URL**: `https://<your-api-domain>/oauth/token`
   - **Revocation URL**: `https://<your-api-domain>/oauth/revoke`
   - **Scopes**: `trips:read trips:write expenses:read expenses:write stats:read`

### Option C: Personal API Token (PAT — for CLIs, Scripts, and Custom GPT Actions)
1. Sign in to your deployed Tripilot web app -> **Settings (`Profile`)** -> generate a **Personal API Token** (`tp_pat_...`).
2. Copy the Remote MCP URL and quick-start prompt directly from **Settings -> MCP Connection**, or configure your client via Streamable HTTP:
   - **URL**: `https://<your-api-domain>/mcp`
   - **Header**: `Authorization: Bearer tp_pat_...`
   - **Agent Skill**: [`.agents/skills/tripilot/SKILL.md`](../.agents/skills/tripilot/SKILL.md) and public `GET /llms.txt`

