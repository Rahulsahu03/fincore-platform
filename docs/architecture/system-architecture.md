# FinCore System Architecture & Data Flow

## System Architecture Diagram

```mermaid
flowchart LR
  User["Customer / Staff Browser"] -->|HTTPS| Nginx["Nginx TLS Reverse Proxy"]
  Nginx --> Web["Next.js App Router (apps/web)"]
  Web -->|REST / SSE + JWT| API["Express Core API (apps/api)"]
  API -->|SQL / Prisma + pgvector| PG["PostgreSQL 16 + pgvector"]
  API -->|X-Service-Secret| Analytics["FastAPI Decimal & Risk Service (apps/analytics)"]
  API -->|Enqueue Jobs| Redis["Redis 7 + BullMQ"]
  Redis --> Worker["Background Worker (apps/worker)"]
  API -->|Server-side AI Provider| LLM["Mock or OpenAI-Compatible Provider"]
  Provider["Sandbox Payment Webhook"] -->|HMAC-SHA256| API
```

## Authentication & Sensitive Re-Authentication Flow

```mermaid
sequenceDiagram
  participant C as Client
  participant API as Express API
  participant DB as Session & MFA Store
  C->>API: POST /api/v1/auth/login (email, password)
  API->>DB: Verify PBKDF2-SHA512 hash & issue MFA challenge
  API-->>C: { mfaRequired: true, challengeToken }
  C->>API: POST /api/v1/auth/mfa/verify (challengeToken, code)
  API->>DB: Verify code & create session tokenFamily
  API-->>C: { accessToken (15m), refreshToken (7d) }
  Note over C,API: On refresh replay, entire tokenFamily is revoked immediately
  C->>API: POST /api/v1/auth/reauthenticate (before refund/reversal)
  API->>DB: Stamp session.reauthenticatedAt
```

## Transfer Lifecycle & Concurrency Strategy

```mermaid
stateDiagram-v2
  [*] --> HELD: createTransfer(holdBeforeSettle=true)
  [*] --> SETTLED: createTransfer(holdBeforeSettle=false)
  HELD --> SETTLED: confirmHeldTransfer()
  HELD --> CANCELLED: cancelHeldTransfer()
  SETTLED --> REVERSED: reverseTransfer() [Finance Admin + Reauth]
```

### Concurrency Control & Locking Strategy
- **PostgreSQL**: Uses `READ COMMITTED` / `SERIALIZABLE` transactions with row-level `SELECT ... FOR UPDATE` on `financial_accounts` ordered deterministically by `account_id` to eliminate deadlocks, paired with optimistic `version` increment and `UNIQUE(idempotency_key)` constraints.
- **Deterministic Memory Store (Test/Local Fallback)**: Serializes write transactions via a chained promise mutex (`runInTransaction`) with full state-snapshot rollback on any failure.
