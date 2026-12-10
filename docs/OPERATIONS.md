# Operations and live review
## Local
Use `docker compose up --build`; wait for PostgreSQL health. API performs Prisma schema sync and idempotent seed on startup.
## Troubleshooting
- API readiness: `/api/ready`; FastAPI health: `/health`.
- Worker: `docker compose logs -f worker`.
- Redis: `docker compose exec redis redis-cli ping`.
- Reset demo database: `docker compose down -v` then `docker compose up --build`.
## Incident drills
1. Failed transcode: inspect job row and worker logs, retry from `POST /api/media/jobs/:id/retry`.
2. Entitlement mismatch: inspect subscription status/expiry; playback authorization must deny expired users.
3. Playback interruption: validate token, expiry and session row.
4. Storage outage: stop storage adapter, verify graceful failure, restore and retry.
5. High latency: inspect request IDs and API/DB/Redis health; use pagination and indexes.
## Production deployment checklist
Provision managed PostgreSQL/Redis, object storage and CDN; set secrets in secret manager; run migrations; deploy behind HTTPS reverse proxy; configure DNS, backups and restore drills, monitoring/alerts, worker resource limits and log retention. Do not expose PostgreSQL publicly.
