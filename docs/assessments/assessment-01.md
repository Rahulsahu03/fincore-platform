# Assessment 01 – Financial Customer Frontend (& AI-Assisted User Experience)

## Objective
Build responsive customer and operations dashboards for simulated balances, beneficiaries, transfers, transaction history, disputes, financial reports, and an integrated streaming AI assistant.

## Implementation Details
- Built with Next.js 15 App Router, React 19, TypeScript, Tailwind CSS, TanStack Query, React Hook Form + Zod.
- Every view displays the prominent **SIMULATED FINTECH ENVIRONMENT** banner and formats all balances using pure integer minor-unit math (`formatMinorUnits` in `apps/web/src/lib/format.ts`).
- Integrated streaming SSE AI assistant (`apps/web/src/app/assistant/page.tsx`) with progressive token rendering, cancellation (`AbortController`), source citations, feedback/correction buttons, and graceful fallback notice when the AI provider is unavailable.

## Files & Modules
- `apps/web/src/app/page.tsx` (Landing, Login + MFA 2-step, Register, synthetic persona switcher)
- `apps/web/src/app/dashboard/page.tsx`, `wallets/page.tsx`, `transfer/page.tsx`, `beneficiaries/page.tsx`, `payments/page.tsx`, `transactions/page.tsx`, `disputes/page.tsx`, `notifications/page.tsx`, `settings/page.tsx`, `assistant/page.tsx`
- `apps/web/src/app/operations/*` (Ops Command Center, Ledger Explorer, Reconciliation, Risk Alerts, Dispute Desk, Audit & Incident Simulator)
- `apps/web/src/components/AppShell.tsx`, `CashflowChart.tsx`, `Providers.tsx`

## Test Cases & Actual Results
- **Unit/Component Tests (`apps/web/src/__tests__/format_and_components.test.tsx`)**: 3/3 passed via Jest + React Testing Library (`formatMinorUnits`, `getStatusBadgeClass`, `CashflowChart`).
- **Typecheck**: `tsc --noEmit` passed with 0 errors.
- **E2E Spec**: `apps/web/e2e/fincore.spec.ts` (Playwright spec created; live browser E2E not executed locally).

## Known Limitations
- Playwright browser execution was not run in this environment; UI logic was verified via React Testing Library and Next.js TypeScript compilation.
