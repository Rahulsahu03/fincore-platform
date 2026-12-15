# Assessment 06 – FastAPI Risk Analytics (& Model/Retrieval Service)

## Objective
Build a separately deployable Python FastAPI service for transaction velocity analytics, unusual pattern detection, decision-support risk scoring, operations reporting, and AI anomaly explanation with bounded concurrency and fallback.

## Implementation Details
- `apps/analytics/app/risk_analytics.py`: Analyzes rapid velocity bursts, high-value thresholds, outlier spikes, and new-beneficiary large transfers; explicitly marks outputs `is_decision_support=True` ("not proof of fraud").
- `apps/analytics/app/main.py`: FastAPI service with `/health`, `/ready`, `/metrics`, `X-Service-Secret` dependency injection, structured JSON logging, `asyncio.Semaphore` bounded concurrency, and graceful AI fallback.

## Test Cases & Actual Results
- `apps/analytics/tests/test_risk_and_api.py`: 3/3 HTTPX TestClient tests passed (service auth 401 enforcement, Decimal endpoint validation, velocity burst risk flags, and AI fallback mode).
