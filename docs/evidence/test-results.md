# FinCore Automated Verification Evidence

All commands below were executed directly in the workspace after the final source edits:

| Check | Command | Outcome | Observed Result |
| --- | --- | --- | --- |
| TypeScript Typecheck (all 6 workspaces) | `npm run typecheck` | PASS | 0 errors across `web`, `api`, `worker`, `config`, `shared-types`, `validation` |
| Validation Unit Tests | `npm --workspace=packages/validation test` | PASS | 1 suite, 4/4 tests passed |
| Express API & Security Integration Tests | `npm --workspace=apps/api test` | PASS | 4 suites, 14/14 tests passed |
| Next.js Frontend Component Tests | `npm --workspace=apps/web test` | PASS | 1 suite, 3/3 tests passed |
| Background Worker Tests | `npm --workspace=apps/worker test` | PASS | 1 suite, 2/2 tests passed |
| Python FastAPI & Decimal Tests | `python -m pytest apps/analytics/tests -v` | PASS | 3 files, 8/8 tests passed |
| AI Deterministic Golden Eval | `npm run eval:ai` | PASS | 5/5 cases passed (100% pass rate, prompt `v1.2.0`) |

## External Dependencies Not Executed Locally
- **Docker / PostgreSQL / Redis**: Docker, `psql`, and `redis-server` are not installed on this Windows host, so containerized `docker compose up`, live PostgreSQL migration execution, and Playwright browser E2E against a live multi-container stack were not run locally.
