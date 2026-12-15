# Financial API Contracts & Integration Guide

- **OpenAPI JSON**: `GET /api/openapi.json`
- **Interactive Swagger UI**: `GET /api/docs`
- **Postman Collection**: `postman/FinCore.postman_collection.json`

## Standard Response Envelope
```json
{
  "success": true,
  "data": {},
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-12-15T00:00:00.000Z",
    "simulated": true
  }
}
```

## Idempotency & Webhook Signatures
- Financial write endpoints (`POST /transfers`, `POST /payments/intents`, `POST /operations/refunds`, `POST /operations/reversals`, `POST /ai/agent/execute`) require `Idempotency-Key` (8–128 chars). Reusing the same key with the exact same parameters returns the original result safely without re-executing ledger postings; reusing it with mismatched parameters returns `409 IDEMPOTENCY_KEY_MISMATCH`.
- Sandbox webhooks (`POST /api/v1/payments/webhooks/sandbox`) validate `X-FinCore-Signature = HMAC_SHA256(secret, "${timestamp}.${rawBody}")` and deduplicate on `(providerName, providerEventId)`.
