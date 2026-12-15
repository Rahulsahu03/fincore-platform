"""FinCore Python FastAPI Financial Calculations, Risk Analytics & AI Service."""

import asyncio
import json
import logging
import os
import time
import uuid
from decimal import Decimal
from typing import Any, Dict, List, Optional

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from pydantic import BaseModel, Field

from app.calculations import (
    StatementLine,
    calculate_fee,
    calculate_interest,
    calculate_statement_summary,
    parse_decimal,
    reconcile_amounts,
)
from app.pipeline import run_knowledge_pipeline
from app.risk_analytics import TransactionObservation, analyze_user_risk

logging.basicConfig(level=logging.INFO, format="%(message)s")
logger = logging.getLogger("fincore-analytics")

SERVICE_SHARED_SECRET = os.getenv("SERVICE_SHARED_SECRET", "fincore-dev-internal-service-secret")
AI_SEMAPHORE = asyncio.Semaphore(int(os.getenv("ANALYTICS_AI_CONCURRENCY", "4")))
METRICS = {"requests_total": 0, "errors_total": 0, "ai_fallbacks_total": 0}

app = FastAPI(
    title="FinCore Financial Analytics & AI Service",
    version="1.0.0",
    description="Decimal-exact financial calculations, decision-support risk analytics, and Python AI knowledge pipeline.",
)


@app.middleware("http")
async def structured_logging_middleware(request: Request, call_next):
    request_id = request.headers.get("x-correlation-id") or str(uuid.uuid4())
    start = time.perf_counter()
    METRICS["requests_total"] += 1
    try:
        response = await call_next(request)
        latency_ms = round((time.perf_counter() - start) * 1000, 2)
        response.headers["X-Correlation-Id"] = request_id
        logger.info(
            json.dumps({
                "level": "INFO",
                "service": "fincore-analytics",
                "request_id": request_id,
                "method": request.method,
                "path": request.url.path,
                "status_code": response.status_code,
                "latency_ms": latency_ms,
            })
        )
        return response
    except Exception:
        METRICS["errors_total"] += 1
        raise


def verify_service_secret(x_service_secret: Optional[str] = Header(default=None)):
    if x_service_secret != SERVICE_SHARED_SECRET:
        raise HTTPException(status_code=401, detail="Invalid or missing X-Service-Secret")


@app.get("/health")
def health():
    return {"status": "ok", "service": "fincore-analytics", "simulated": True}


@app.get("/ready")
def ready():
    # Verify Decimal precision invariant as readiness gate
    check = Decimal("0.1") + Decimal("0.2") == Decimal("0.3")
    return {"ready": check, "decimal_exact": check}


@app.get("/metrics")
def metrics():
    return METRICS


class FeeRequest(BaseModel):
    amount: str
    rate_bps: int = Field(default=100, ge=0, le=10000)
    currency: str = "USD"


class InterestRequest(BaseModel):
    principal: str
    annual_rate_percent: str
    days: int = Field(ge=0, le=3660)
    compounding_periods_per_year: int = Field(default=12, ge=1, le=365)
    currency: str = "USD"


class StatementEntryInput(BaseModel):
    direction: str
    amount: str


class StatementRequest(BaseModel):
    opening_balance: str
    entries: List[StatementEntryInput]
    currency: str = "USD"


class ReconcileRequest(BaseModel):
    records: List[Dict[str, str]]
    currency: str = "USD"


class RiskAnalyzeRequest(BaseModel):
    user_id: str
    observations: List[TransactionObservation]


class PipelineIngestRequest(BaseModel):
    items: List[Dict[str, Any]]
    seen_hashes: Optional[List[str]] = None


class AnomalyExplainRequest(BaseModel):
    user_id: str
    observations: List[TransactionObservation]
    simulate_model_outage: bool = False


@app.post("/api/v1/calculate/fee", dependencies=[Depends(verify_service_secret)])
def api_calculate_fee(payload: FeeRequest):
    try:
        amt = parse_decimal(payload.amount, "amount")
        return calculate_fee(amt, rate_bps=payload.rate_bps, currency=payload.currency)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/v1/calculate/interest", dependencies=[Depends(verify_service_secret)])
def api_calculate_interest(payload: InterestRequest):
    try:
        p = parse_decimal(payload.principal, "principal")
        r = parse_decimal(payload.annual_rate_percent, "annual_rate_percent")
        return calculate_interest(
            p,
            r,
            days=payload.days,
            compounding_periods_per_year=payload.compounding_periods_per_year,
            currency=payload.currency,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/v1/calculate/statement", dependencies=[Depends(verify_service_secret)])
def api_calculate_statement(payload: StatementRequest):
    try:
        opening = parse_decimal(payload.opening_balance, "opening_balance")
        lines = [
            StatementLine(direction=e.direction, amount=parse_decimal(e.amount, "entry.amount"))
            for e in payload.entries
        ]
        return calculate_statement_summary(opening, lines, currency=payload.currency)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/v1/calculate/reconcile", dependencies=[Depends(verify_service_secret)])
def api_reconcile(payload: ReconcileRequest):
    try:
        return reconcile_amounts(payload.records, currency=payload.currency)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/v1/risk/analyze", dependencies=[Depends(verify_service_secret)])
def api_risk_analyze(payload: RiskAnalyzeRequest):
    return analyze_user_risk(payload.user_id, payload.observations)


@app.post("/api/v1/pipeline/ingest", dependencies=[Depends(verify_service_secret)])
def api_pipeline_ingest(payload: PipelineIngestRequest):
    return run_knowledge_pipeline(payload.items, seen_hashes=set(payload.seen_hashes or []))


@app.post("/api/v1/ai/explain-anomaly", dependencies=[Depends(verify_service_secret)])
async def api_explain_anomaly(payload: AnomalyExplainRequest):
    async with AI_SEMAPHORE:
        risk = analyze_user_risk(payload.user_id, payload.observations)
        if payload.simulate_model_outage:
            METRICS["ai_fallbacks_total"] += 1
            return {
                "user_id": payload.user_id,
                "risk_score": risk.risk_score,
                "severity": risk.severity,
                "flags": risk.flags,
                "explanation": f"Fallback deterministic explanation: {len(risk.flags)} flags observed ({', '.join(risk.flags) or 'none'}).",
                "is_verified_fact": False,
                "degraded_fallback": True,
                "confidence": 0.72,
            }

        return {
            "user_id": payload.user_id,
            "risk_score": risk.risk_score,
            "severity": risk.severity,
            "flags": risk.flags,
            "explanation": (
                f"Advisory Decision-Support Summary: Observed {risk.velocity_count_window} transactions "
                f"totaling {risk.total_volume}. Triggered indicators: {', '.join(risk.flags) or 'none'}. "
                f"Score {risk.risk_score}/100 is decision support only and not proof of fraud."
            ),
            "is_verified_fact": False,
            "degraded_fallback": False,
            "confidence": 0.89,
        }
