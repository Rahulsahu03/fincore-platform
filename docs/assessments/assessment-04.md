# Assessment 04 – Financial Identity and Authorization (& AI Security)

## Objective
Implement secure sessions, MFA simulation, RBAC across 5 roles, refresh token rotation with replay detection, sensitive-action re-authentication, audit trails, and AI prompt/retrieval/tool security boundaries.

## Implementation Details
- PBKDF2-SHA512 salted password hashing + timing-safe verification (`apps/api/src/utils/crypto.ts`).
- 2-step MFA login challenge + 6-digit sandbox verification (`apps/api/src/services/authService.ts`).
- Refresh token rotation with `tokenFamily` reuse detection (replaying a rotated token revokes the entire session family).
- Server-side `requirePermission()` middleware across all 5 roles (`CUSTOMER`, `SUPPORT_AGENT`, `OPERATIONS_ANALYST`, `FINANCE_ADMIN`, `PLATFORM_ADMIN`) and `requireRecentReauth()` (5-minute TTL) for refunds/reversals.
- Prompt-injection detector, indirect document injection filter, PII/secret redactor, and tool allowlists (`apps/api/src/ai/security.ts`, `tools.ts`).

## Test Cases & Actual Results
- `apps/api/src/__tests__/auth_rbac.test.ts`: Passed (MFA flow, refresh reuse family revocation, cross-customer 403 isolation, role boundary enforcement).
- `apps/api/src/__tests__/ai_agent_security.test.ts`: Passed (prompt injection refusal, cross-tenant/role isolation, SQL/URL tool blocking).
