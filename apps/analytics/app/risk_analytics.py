"""FinCore Risk Analytics & Velocity Scoring (Decision-Support Indicators Only)."""

from decimal import Decimal
from typing import List
from pydantic import BaseModel, Field


class TransactionObservation(BaseModel):
    transaction_id: str
    user_id: str
    amount: str
    currency: str = "USD"
    beneficiary_id: str
    minutes_since_prev_tx: int = Field(ge=0)
    is_new_beneficiary: bool = False


class RiskAnalysisResult(BaseModel):
    user_id: str
    velocity_count_window: int
    total_volume: str
    average_amount: str
    risk_score: int
    severity: str
    flags: List[str]
    is_decision_support: bool = True
    disclaimer: str = "Decision-support indicator only; not proof of fraud."


def analyze_user_risk(user_id: str, observations: List[TransactionObservation]) -> RiskAnalysisResult:
    if not observations:
        return RiskAnalysisResult(
            user_id=user_id,
            velocity_count_window=0,
            total_volume="0.00",
            average_amount="0.00",
            risk_score=0,
            severity="LOW",
            flags=[],
        )

    amounts = [Decimal(o.amount) for o in observations]
    total_vol = sum(amounts, Decimal("0"))
    avg_amt = (total_vol / Decimal(len(amounts))).quantize(Decimal("0.01"))
    max_amt = max(amounts)

    flags: List[str] = []
    score = 10

    rapid_count = sum(1 for o in observations if o.minutes_since_prev_tx <= 5)
    if rapid_count >= 3:
        flags.append("RAPID_VELOCITY_BURST")
        score += 35

    if max_amt >= Decimal("1000.00"):
        flags.append("HIGH_VALUE_THRESHOLD")
        score += 25

    if len(amounts) >= 2 and max_amt > avg_amt * Decimal("3"):
        flags.append("AMOUNT_OUTLIER_SPIKE")
        score += 20

    if any(o.is_new_beneficiary and Decimal(o.amount) >= Decimal("500.00") for o in observations):
        flags.append("NEW_BENEFICIARY_LARGE_TRANSFER")
        score += 15

    score = min(100, score)
    if score >= 80:
        severity = "CRITICAL"
    elif score >= 60:
        severity = "HIGH"
    elif score >= 35:
        severity = "MEDIUM"
    else:
        severity = "LOW"

    return RiskAnalysisResult(
        user_id=user_id,
        velocity_count_window=len(observations),
        total_volume=str(total_vol.quantize(Decimal("0.01"))),
        average_amount=str(avg_amt),
        risk_score=score,
        severity=severity,
        flags=flags,
    )
