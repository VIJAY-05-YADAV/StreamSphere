# StreamSphere — OTT Streaming Platform

A runnable educational OTT platform built from the supplied Project 14 handbook. It includes a Next.js dashboard, Express REST API, FastAPI recommendations/media-processing service, PostgreSQL, Redis, Docker Compose, tests, OpenAPI docs, and CI.

## Quick start
1. Install Docker Desktop / Docker Engine + Compose.
2. Copy `.env.example` to `.env`.
3. Run `docker compose up --build`.
4. Open:
   - Web app: http://localhost:3000
   - Express API: http://localhost:4000/api/health
   - Swagger UI (Express): http://localhost:4000/api-docs
   - FastAPI docs: http://localhost:8000/docs

Seeded demo accounts (password: `Password123!`):
- admin@streamsphere.test (administrator)
- editor@streamsphere.test (content editor)
- viewer@streamsphere.test (viewer)
- ops@streamsphere.test (media operations engineer)
- support@streamsphere.test (subscription support)

The application uses synthetic catalog data and a local test-media asset. Payment, CDN, email, and transcoding integrations are explicitly sandbox/mock adapters, as required by the handbook. Do not use real payment credentials or copyrighted media.

## Main capabilities
- Catalog browsing, search, categories, title detail and HTML5 playback.
- Auth with JWT, refresh token, role checks, subscription entitlements, short-lived playback tokens and session/device limits.
- Watch progress, playlists, subscription plans and account screens.
- Admin content create/publish, media upload, processing job queue, retry and job status.
- FastAPI recommendations with cold-start fallback, media metadata validation and analytics.
- PostgreSQL persistence, Redis caching/queue primitives, audit-friendly events.
- Health/readiness endpoints, request IDs, structured error responses, pagination.
- Docker Compose, unit/API tests, GitHub Actions, OpenAPI and Postman collection.

## Useful commands
```bash
docker compose up --build
docker compose down
docker compose down -v              # deletes local database data
docker compose logs -f api
docker compose exec api npm test
docker compose exec recommendations pytest -q
```

## Architecture and ownership
- `web`: Next.js UI only; all business rules live in APIs.
- `api`: Express owns users, catalog metadata, assets, subscriptions, entitlements, playback sessions, progress and playlists.
- `recommendations`: FastAPI owns recommendation ranking and media-analysis computations; it reads request payloads and does not duplicate authoritative business records.
- PostgreSQL: system of record.
- Redis: cache and asynchronous job coordination.
- `worker`: processes media jobs with retry-safe job IDs. FFmpeg is used when available; demo metadata processing works without it.

## Important demo notes
- Upload accepts safe media files into the local `uploads` volume. The mock transcoder records processing status and produces thumbnail placeholders; configure FFmpeg for actual renditions.
- Playback uses a bundled public-domain sample video hosted by MDN. Protected playback is gated by a server-issued, expiring token; this is a learning sandbox, not a production DRM/CDN.
- Billing is a sandbox subscription toggle, not a real payment integration.
- Email and CDN are adapters/logged mock integrations. Configure real providers only after security and legal review.

## Project map
- `apps/web` — Next.js App Router + TypeScript + Tailwind.
- `services/api` — Express + Prisma + PostgreSQL + BullMQ + Swagger.
- `services/recommendations` — FastAPI + Pydantic + pytest.
- `services/api/prisma` — schema and seed.
- `infra` — Docker and CI.

## Assessment coverage
All 15 handbook assessments are mapped in `docs/ASSESSMENT-MATRIX.md`. See `docs/ARCHITECTURE.md`, `docs/OPERATIONS.md`, and `docs/SECURITY.md`.
