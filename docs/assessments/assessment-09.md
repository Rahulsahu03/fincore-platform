# Assessment 09 – Containerized Financial Stack (& Containerized AI Runtime)

## Objective
Containerize Next.js frontend, Express API, Python FastAPI analytics/AI service, BullMQ worker, PostgreSQL + pgvector, and Redis with non-root execution, private networking, health checks, persistent storage, and externalized secrets.

## Files & Modules
- `docker-compose.yml` (`fincore_private` internal network + `fincore_edge` bridge, resource limits, healthchecks, persistent `pgdata` and `redisdata` volumes)
- `infrastructure/docker/Dockerfile.api`, `Dockerfile.web`, `Dockerfile.analytics`, `Dockerfile.worker` (all run as non-root `fincore` user, zero baked-in credentials)
- `.env.example` (placeholder configuration for local, staging, production, and AI mock/live switching)

## Known Limitations & External Dependencies
- Docker Engine is not installed on this evaluation host, so `docker compose build` / `docker compose up` was not executed locally. Container definitions follow multi-stage non-root best practices and are validated in `.github/workflows/ci.yml`.
