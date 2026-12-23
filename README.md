# Meal planner

A week planner on top of [Mealie](https://mealie.io): shows the Thursday to Wednesday meal plan with photos and side dishes, and builds a shopping list from the week's recipes (with a "Copy for Keep" button).

Built with React, TypeScript, Tailwind CSS and [shadcn/ui](https://ui.shadcn.com). A small Node server (no extra dependencies) serves the app and talks to Mealie, so the Mealie token never reaches the browser.

## Run locally

Requires Node.js 24+.

```bash
npm install
cp .env.example .env   # then fill in MEALIE_URL and MEALIE_API_TOKEN
npm run dev            # http://localhost:5173
```

Production build:

```bash
npm run build
npm start              # http://localhost:8080
```

Server tests:

```bash
npm test
```

## Container

```bash
docker build -t meal-planner .
docker run --rm -p 8080:8080 --env-file .env --read-only --tmpfs /tmp meal-planner
```

Configuration is read from environment variables at runtime (see `.env.example`). Endpoints: `/` (app), `/api/*` (data from Mealie), `/healthz` (liveness).

## Releases

Push a tag `vX.Y.Z` to build a multi-arch image (`linux/amd64`, `linux/arm64`) and publish it to GHCR as `X.Y.Z` and `X.Y`. See [HANDOVER.md](HANDOVER.md) for the hosting contract.
