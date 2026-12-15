# Assessment 14 – Secure Deployment & Recovery (& AI Observability)

## Objective
Provide production-like HTTPS reverse proxy, restricted database network isolation, encrypted backups, restore drill scripts, Prometheus monitoring & alert rules, and AI observability metrics.

## Files & Modules
- `infrastructure/nginx/fincore.conf` (TLS 1.2/1.3, HSTS, security headers)
- `infrastructure/monitoring/prometheus.yml`, `alerts.yml` (alerts on `fincore_ledger_balanced == 0` and AI fallback rate spikes)
- `infrastructure/scripts/backup.sh`, `restore_drill.sh`
- `apps/api/src/app.ts` (`/health`, `/ready`, `/metrics`), `apps/api/src/routes/aiRoutes.ts` (`/api/v1/ai/metrics`)
- `docs/architecture/deployment-and-recovery.md`

## Known Limitations
- Live cloud VM deployment was not performed in this local workspace; all deployment manifests, TLS configs, and backup/restore scripts are ready for target infrastructure.
