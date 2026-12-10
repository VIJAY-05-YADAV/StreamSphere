# Security notes
- All business endpoints validate payloads with Zod/Pydantic.
- JWT access token expires after 2 hours; playback token is random, stored only as SHA-256 hash, and expires after 10 minutes.
- Premium content checks current subscription state on the server.
- Role gates protect content mutation, media jobs, user directory and analytics.
- Playback sessions enforce a three-active-device limit; revoke/expire records in the database.
- Helmet, rate limit on authentication, upload MIME/size checks, request IDs and safe error responses are enabled.
- Secrets belong in environment variables; `.env.example` contains placeholders only.
- Production TODOs: refresh-token rotation/revocation, password reset/MFA, CSRF strategy if cookie auth is adopted, antivirus scanning, signed object storage/CDN, DRM, audit log writes for every privileged mutation, stricter CORS, TLS termination and secrets manager.
