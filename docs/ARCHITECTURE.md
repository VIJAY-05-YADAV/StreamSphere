# Architecture

```mermaid
flowchart LR
 Browser --> Next[Next.js UI]
 Next --> API[Express API]
 API --> DB[(PostgreSQL)]
 API --> Redis[(Redis / BullMQ)]
 Redis --> Worker[Media worker]
 Worker --> Storage[(Upload volume / object storage adapter)]
 Next --> Reco[FastAPI recommendations]
```

Express is the sole owner of business records. FastAPI receives bounded processing/analytics payloads and does not persist duplicate catalog state. PostgreSQL is authoritative; Redis is ephemeral coordination/cache. Upload processing is asynchronous. Job IDs are stable for initial enqueue, attempts are bounded, failures are stored for operator recovery.
