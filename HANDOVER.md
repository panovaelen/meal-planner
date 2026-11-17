# Meal Planner handover (Part A: what the repo must deliver)

Copied from the infra team's handover note (16 Nov 2026). The meal planner is a React app on top of Mealie. The code lives in this public GitHub repo; hosting is on k3s at `plan.mealie.kotah.ru`, behind Authentik forward-auth. This file is the contract between the app and the cluster.

## Architecture

```
Browser ── https://plan.mealie.kotah.ru ──▶ Traefik ─▶ Authentik forward-auth
                                                    ─▶ meal-planner container (one image)
                                                         ├── /        React build (static files)
                                                         ├── /api/*   backend routes
                                                         └── /healthz liveness
                                                    backend ─▶ Mealie API (token added server side)
```

- **One container, one origin.** The backend serves the built React files and its own `/api/*` routes on the same host and port. No separate API subdomain, no CORS config.
- **Browser never talks to Mealie directly.** All Mealie calls go through the backend, which adds `Authorization: Bearer <MEALIE_API_TOKEN>`.
- **The API is not public on its own.** Everything on the host, `/api` included, sits behind Authentik. Only logged-in household members reach it.
- **No auth code in the app.** No login screen, no users, no sessions. Authentik handles it. The backend may read `X-authentik-username` for display, but must not depend on it.

## Hard rules

1. **No secrets in the frontend bundle.** Never put the Mealie token in a `VITE_*` (or `REACT_APP_*`) variable: those are baked into public JS. The token lives only in backend env.
2. **Stateless.** No files written outside `/tmp`, no local DB, no state that matters in memory. Mealie is the only store. Verify it (see *Verify*). If state turns out to be needed: SQLite at `DATA_DIR` (default `/data`), tell the infra team, they add a volume.
3. **Config from env only, read at runtime,** not at build time. Same image runs locally and in the cluster.
4. **Fail fast:** exit with a clear error at startup if a required env var is missing.
5. **Runs as non-root,** listens on `PORT` (default `8080`), logs to stdout.
6. **Session expiry:** when the Authentik session expires, `/api` calls get redirected to the login page and `fetch` fails (redirect or CORS error). Wrap API calls: on 401, an opaque redirect, or a network `TypeError`, do `window.location.reload()` so Authentik can log the user back in.

## Env vars

| Var | Required | Local dev | Cluster |
|---|---|---|---|
| `MEALIE_URL` | yes | `https://mealie.kotah.ru` | `http://mealie.mealie.svc.cluster.local:9000` |
| `MEALIE_API_TOKEN` | yes, secret | own token in `.env` (gitignored) | k8s Secret |
| `PORT` | no, default `8080` | `8080` | `8080` |
| `TZ` | no | `Australia/Brisbane` | `Australia/Brisbane` |
| `DATA_DIR` | only if SQLite is added | `./data` | `/data` |

- Mealie token: Mealie, User Settings, API Tokens. It carries the user's full rights.
- Ship a `.env.example` with these names and no values. `.env` stays in `.gitignore`.
- Mealie is v2+ with households (group `Home`, household `Family`). Meal plans and shopping lists are household-scoped. Check the API at `MEALIE_URL/docs`.
- `TZ` matters: "today" and the week boundaries (planning week runs Thursday to Wednesday) must use Brisbane time, not UTC.

## Endpoints

- `GET /healthz`: returns 200 with no Mealie call (liveness). Never behind app logic that can hang.
- `GET /api/*`: app API. Any shape the app wants.
- Everything else: React app, with SPA fallback to `index.html` for client-side routes.

## Container image

- Multi-stage `Dockerfile`: build the React app, then a slim runtime with only the backend and built static files. Add a `.dockerignore`.
- **Must be multi-arch: `linux/amd64` and `linux/arm64`.** The cluster runs on an ARM64 VPS; an amd64-only image will not start.
- Registry: GHCR, `ghcr.io/<github-user>/<repo>`. **Set the package to Public** after the first push (Package settings, Change visibility), so the cluster pulls with no credentials.

## Release flow (GitHub Actions)

- Push to `main`: build only (catches broken builds), no push.
- Push a git tag `vX.Y.Z`: build both arches and push image tags `X.Y.Z` and `X.Y`. **Never push `latest`.** The cluster picks up new semver tags automatically (Flux, polls every 6h, deploys daily at 04:00 Brisbane).
- Releasing = `git tag v0.2.0 && git push --tags`.

The workflow is in `.github/workflows/release.yml`.

## Verify before handing over

1. `docker run --rm -p 8080:8080 --env-file .env --read-only --tmpfs /tmp <image>` works end to end. Passing with a read-only filesystem proves it is stateless.
2. `curl -f localhost:8080/healthz` returns 200.
3. Starting without `MEALIE_API_TOKEN` exits with a clear error.
4. `grep -r` the built `dist/` for the token value: no hits.
5. After the first tag: `docker buildx imagetools inspect ghcr.io/<user>/<repo>:0.1.0` lists both `linux/amd64` and `linux/arm64`, and `docker pull` works logged out.

## Tell the infra team

- Image path and first tag (for example `ghcr.io/<user>/<repo>:0.1.0`).
- Port, if not `8080`.
- Whether SQLite was needed (then `DATA_DIR` and expected size).
- Any new env vars.
