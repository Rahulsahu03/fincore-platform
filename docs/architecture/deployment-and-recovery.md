# Deployment, HTTPS, Backup & Recovery Guide

## 1. Environment Separation
- **Local (`local`)**: Uses `.env` (gitignored), deterministic AI mock provider, and sandbox payment/notification adapters.
- **Staging (`staging`)**: Containerized stack behind Nginx HTTPS reverse proxy, private Docker bridge network (`fincore_private`) isolating PostgreSQL, Redis, and FastAPI Analytics from public internet.
- **Production-like (`production`)**: Requires TLS 1.2/1.3 certificates, managed secrets injection (environment/vault, never baked into images), non-root container UIDs, resource limits, and Prometheus alerting (`infrastructure/monitoring/alerts.yml`).

## 2. Encrypted Backup & Restore Drill
- Backup script: `infrastructure/scripts/backup.sh` (`pg_dump | gzip | openssl aes-256-cbc -pbkdf2`).
- Restore drill script: `infrastructure/scripts/restore_drill.sh` (decrypts into an isolated verification database and runs the global `SUM(DEBIT) == SUM(CREDIT)` ledger invariant query).

## 3. Rollback Strategy
1. Tag every release (`git tag -a v1.0.0 -m "Release v1.0.0"`).
2. Database migrations are additive/forward-safe; down-migrations are tested on staging snapshots before applying.
3. Container rollback: `docker compose down && git checkout <previous-release-tag> && docker compose up -d`.
4. Prompt/Agent rollback: Update `AI_PROMPT_VERSION=v1.1.0` in environment config without redeploying database schemas.

## 4. Managed PaaS Live Deployment (Vercel + Render)
1. **Backend, Analytics, PostgreSQL & Redis (Render Blueprint)**:
   - Open https://dashboard.render.com/blueprint/new and connect `Rahulsahu03/fincore-platform`.
   - Render detects `render.yaml` automatically and provisions `fincore-db`, `fincore-redis`, `fincore-analytics`, and `fincore-api` with auto-generated secrets.
   - Note the live `fincore-api` URL (e.g. `https://fincore-api.onrender.com`).
2. **Frontend (Vercel)**:
   - Open https://vercel.com/new and import `Rahulsahu03/fincore-platform`.
   - Set **Root Directory** to `apps/web` (`apps/web/vercel.json` handles monorepo package builds).
   - Set environment variable `NEXT_PUBLIC_API_URL=https://<your-render-api-domain>/api/v1` and deploy.
   - Update `CORS_ORIGIN` on `fincore-api` in Render to match your Vercel production URL (`https://<your-vercel-domain>.vercel.app`).
