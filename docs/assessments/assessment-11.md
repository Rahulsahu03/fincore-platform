# Assessment 11 – Secure Financial CI/CD (& AI Quality Gates)

## Objective
Build automated GitHub Actions pipelines running lint/typecheck, unit/integration tests, Python pytest, secret/dependency scans, SQL migration invariant checks, deterministic AI golden evaluation gate, Docker build, and staging approval gates.

## Files & Modules
- `.github/workflows/ci.yml`

## Verification
- All local stages corresponding to `node-quality-and-tests`, `python-analytics-tests`, and `eval:ai` were executed and passed 100% locally.
- GitHub Actions cloud runner execution requires pushing to a GitHub remote repository.
