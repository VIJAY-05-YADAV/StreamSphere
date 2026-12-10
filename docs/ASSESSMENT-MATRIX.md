# Project 14 — 15-assessment traceability

| # | Handbook assessment | Implementation evidence |
|---|---|---|
| 01 | Streaming frontend | Next.js discovery, search, category, details, player, progress, lists, account/admin views |
| 02 | Streaming backend APIs | Express catalog, media, playback, subscription, playlist, history and admin routes |
| 03 | Media database | Prisma models for users, content, assets, jobs, subscriptions, entitlements-by-subscription, sessions, progress, playlists |
| 04 | Streaming security | JWT, RBAC, premium entitlement check, expiring playback token, device cap, admin role gates |
| 05 | Python media processing | FastAPI `/media/validate`; worker job adapter and retry |
| 06 | FastAPI recommendations | Personalized category ranking and cold-start fallback; analytics aggregation |
| 07 | Playback session engine | Server authorization, 10-minute token, validation, expiry, device/session policy, progress |
| 08 | Media integrations | Local upload storage, sandbox transcoding adapter, sample CDN URL, sandbox subscription, logged email/CDN placeholders |
| 09 | Docker media infrastructure | Compose services for web, API, worker, FastAPI, Postgres, Redis; persistent volumes and health checks |
| 10 | Git media workflow | Git-ready repo structure; recommended branch/PR/release workflow in operations docs |
| 11 | Streaming CI/CD | GitHub Actions tests and container build workflow |
| 12 | Streaming testing | Vitest contract tests and pytest recommendation/media tests; add full integration/E2E suite before production |
| 13 | Streaming API documentation | Swagger UI route placeholder, OpenAPI file, Postman collection |
| 14 | Streaming deployment | Compose production-like baseline; deployment, TLS, secrets, backup guidance |
| 15 | Incident simulation | Job failure/retry, structured errors/request IDs, health/readiness and runbook scenarios |

**Honest scope note:** this is a runnable educational implementation. Real DRM, commercial CDN, payment gateway, email provider, production FFmpeg renditions, and cloud deployment credentials are intentionally not fabricated. They require provider accounts and environment-specific setup.
