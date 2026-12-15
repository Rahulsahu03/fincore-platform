# FinCore – Digital Wallet, Double-Entry Ledger & Payment Processing Platform

> **SIMULATED EDUCATIONAL PLATFORM**: FinCore uses synthetic accounts, balances, and sandbox payment/notification adapters. It never processes real money, real banking credentials, or live payment rails.

## 1. Architecture Overview

FinCore is a modular monorepo implementing a full-stack simulated FinTech platform across 15 mandatory assessments and AI/agentic engineering extensions:

| Service / Package | Path | Responsibility & Authoritative Data Ownership |
| --- | --- | --- |
| **Next.js Frontend** | `apps/web` | Customer & Operations UI (Next.js App Router, Tailwind CSS, TanStack Query, React Hook Form + Zod). Zero authoritative financial logic. |
| **Express Core API** | `apps/api` | Primary business API (`/api/v1`), JWT + MFA + RBAC, double-entry transfer consistency engine, payment intents, webhook verification, reconciliation, AI gateway & stateful agent orchestrator. |
| **Python Analytics** | `apps/analytics` | FastAPI service for `Decimal`-exact fee/interest/statement/reconciliation math, decision-support risk velocity scoring, and Python AI knowledge ingestion pipeline. |
| **Background Worker** | `apps/worker` | BullMQ + Redis idempotent worker for settlements, sandbox email/SMS notifications, scheduled reconciliation, and dead-letter recovery. |
| **Database Layer** | `database/` | PostgreSQL 16 + `pgvector` Prisma schema, SQL migrations (double-entry zero-sum & immutability triggers), and synthetic seeds. |
| **Shared Packages** | `packages/*` | `@fincore/shared-types`, `@fincore/config` (RBAC permission matrix), `@fincore/validation` (Zod schemas). |

## 2. Quick Start (Local Development)

### Prerequisites
- Node.js >= 20, npm >= 10
- Python >= 3.11
- Docker & Docker Compose (optional; needed for containerized PostgreSQL + `pgvector` + Redis stack)

### Environment Setup
```bash
cp .env.example .env
npm install
pip install -r apps/analytics/requirements.txt
```

### Build & Run Locally (Without Docker using Deterministic Memory Store)
```bash
npm --workspace=packages/shared-types run build
npm --workspace=packages/config run build
npm --workspace=packages/validation run build

# Terminal 1: Express API (http://localhost:4000, Swagger UI: http://localhost:4000/api/docs)
npm run dev:api

# Terminal 2: Python FastAPI Analytics (http://localhost:8000/docs)
uvicorn app.main:app --app-dir apps/analytics --port 8000

# Terminal 3: Next.js Web UI (http://localhost:3000)
npm run dev:web
```

### Run Full Containerized Stack (Docker Compose)
```bash
docker compose up --build
```

## 3. Running Automated Tests & AI Evaluation

```bash
# Run all Node.js workspace tests (validation, API Supertest, web RTL, worker)
npm test

# Run deterministic AI golden dataset evaluation
npm run eval:ai

# Run Python FastAPI & Decimal pytest suite
python -m pytest apps/analytics/tests -v

# Typecheck all TypeScript workspaces
npm run typecheck
```

## 4. Synthetic Demo Credentials

All seeded users use password `FinCoreDemo#2026` and simulated 6-digit MFA code `123456`:
- Customer: `alice.customer@fincore.simulated.local`
- Support Agent: `support@fincore.simulated.local`
- Operations Analyst: `ops@fincore.simulated.local`
- Finance Admin: `finance@fincore.simulated.local`
- Platform Admin: `admin@fincore.simulated.local`

## 5. Documentation Index
- [System Architecture & Diagrams](docs/architecture/system-architecture.md)
- [Database ER & Double-Entry Ledger Design](docs/architecture/database-er-and-ledger.md)
- [Deployment, HTTPS, Backup & Restore Guide](docs/architecture/deployment-and-recovery.md)
- [AI Architecture, Security & Prompt Governance](docs/ai/ai-architecture-and-governance.md)
- [Financial API Contracts](docs/api/financial-api-contracts.md)
- [Incident Response Playbook & Simulated Reports](docs/incidents/incident-reports.md)
- [Assessments 01–15 Tracking](docs/assessments/)
