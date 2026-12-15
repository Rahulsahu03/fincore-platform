"""FinCore Financial Calculations Module (Strictly Decimal, never binary float)."""

from dataclasses import dataclass
from decimal import Decimal, ROUND_HALF_EVEN, ROUND_HALF_UP, InvalidOperation
from typing import Iterable, List, Optional


SUPPORTED_CURRENCIES = {"USD": 2, "EUR": 2, "GBP": 2, "INR": 2}


def parse_decimal(value: str | int | Decimal, field_name: str = "amount") -> Decimal:
    if isinstance(value, float):
        raise ValueError(f"{field_name} must not be passed as binary float; use string, int, or Decimal")
    try:
        dec = Decimal(str(value))
    except (InvalidOperation, ValueError) as exc:
        raise ValueError(f"Invalid decimal value for {field_name}: {value}") from exc
    if not dec.is_finite():
        raise ValueError(f"{field_name} must be finite")
    return dec


def quantize_currency(amount: Decimal, currency: str = "USD", rounding: str = ROUND_HALF_EVEN) -> Decimal:
    if currency not in SUPPORTED_CURRENCIES:
        raise ValueError(f"Unsupported currency: {currency}")
    places = SUPPORTED_CURRENCIES[currency]
    quantum = Decimal("1").scaleb(-places)
    return amount.quantize(quantum, rounding=rounding)


def calculate_fee(
    amount: Decimal,
    rate_bps: int = 100,
    min_fee: Decimal = Decimal("0.50"),
    max_fee: Decimal = Decimal("50.00"),
    currency: str = "USD",
) -> dict:
    """Calculates transfer fee using exact Decimal math and banker's rounding (ROUND_HALF_EVEN)."""
    if amount <= Decimal("0"):
        raise ValueError("Transfer amount must be positive")
    if rate_bps < 0 or rate_bps > 10000:
        raise ValueError("rate_bps must be between 0 and 10000")

    raw_fee = (amount * Decimal(rate_bps)) / Decimal("10000")
    rounded_fee = quantize_currency(raw_fee, currency=currency, rounding=ROUND_HALF_EVEN)
    bounded_fee = max(min_fee, min(max_fee, rounded_fee))
    net_amount = quantize_currency(amount + bounded_fee, currency=currency)

    return {
        "principal": str(quantize_currency(amount, currency)),
        "fee": str(bounded_fee),
        "total_debit": str(net_amount),
        "currency": currency,
        "rounding_rule": "ROUND_HALF_EVEN",
    }


def calculate_interest(
    principal: Decimal,
    annual_rate_percent: Decimal,
    days: int,
    compounding_periods_per_year: int = 12,
    currency: str = "USD",
) -> dict:
    """Calculates simulated interest using exact Decimal arithmetic."""
    if principal < Decimal("0"):
        raise ValueError("Principal cannot be negative")
    if annual_rate_percent < Decimal("0") or annual_rate_percent > Decimal("100"):
        raise ValueError("Annual rate percent must be between 0 and 100")
    if days < 0 or days > 3660:
        raise ValueError("Days must be between 0 and 3660")
    if compounding_periods_per_year <= 0:
        raise ValueError("Compounding periods must be positive")

    rate = annual_rate_percent / Decimal("100")
    if days == 0 or principal == Decimal("0") or rate == Decimal("0"):
        zero = quantize_currency(Decimal("0"), currency)
        return {
            "principal": str(quantize_currency(principal, currency)),
            "interest": str(zero),
            "ending_balance": str(quantize_currency(principal, currency)),
            "currency": currency,
            "rounding_rule": "ROUND_HALF_UP",
        }

    # Exact fractional period compounding: A = P * (1 + r/n)^(n * days/365) using Decimal ln/exp
    n = Decimal(compounding_periods_per_year)
    t = Decimal(days) / Decimal("365")
    base = Decimal("1") + (rate / n)
    exponent = n * t
    factor = (base.ln() * exponent).exp()
    ending_raw = principal * factor
    ending = quantize_currency(ending_raw, currency=currency, rounding=ROUND_HALF_UP)
    interest = quantize_currency(ending - principal, currency=currency, rounding=ROUND_HALF_UP)

    return {
        "principal": str(quantize_currency(principal, currency)),
        "interest": str(interest),
        "ending_balance": str(ending),
        "currency": currency,
        "rounding_rule": "ROUND_HALF_UP",
    }


@dataclass(frozen=True)
class StatementLine:
    direction: str  # "CREDIT" or "DEBIT"
    amount: Decimal


def calculate_statement_summary(
    opening_balance: Decimal,
    lines: Iterable[StatementLine],
    currency: str = "USD",
) -> dict:
    credits = Decimal("0")
    debits = Decimal("0")
    count = 0
    for line in lines:
        if line.amount <= Decimal("0"):
            raise ValueError("Statement entry amount must be positive")
        if line.direction == "CREDIT":
            credits += line.amount
        elif line.direction == "DEBIT":
            debits += line.amount
        else:
            raise ValueError(f"Invalid direction: {line.direction}")
        count += 1

    closing = quantize_currency(opening_balance + credits - debits, currency)
    return {
        "opening_balance": str(quantize_currency(opening_balance, currency)),
        "total_credits": str(quantize_currency(credits, currency)),
        "total_debits": str(quantize_currency(debits, currency)),
        "closing_balance": str(closing),
        "entry_count": count,
        "currency": currency,
    }


def reconcile_amounts(
    records: List[dict],
    currency: str = "USD",
) -> dict:
    matched = 0
    mismatched = []
    total_variance = Decimal("0")

    for rec in records:
        internal_amt = parse_decimal(rec["internal_amount"], "internal_amount")
        provider_amt = parse_decimal(rec["provider_amount"], "provider_amount")
        diff = quantize_currency(internal_amt - provider_amt, currency)
        if diff == Decimal("0"):
            matched += 1
        else:
            total_variance += abs(diff)
            mismatched.append({
                "reference_id": rec["reference_id"],
                "internal_amount": str(internal_amt),
                "provider_amount": str(provider_amt),
                "variance": str(diff),
            })

    return {
        "total_checked": len(records),
        "matched": matched,
        "mismatched_count": len(mismatched),
        "total_abs_variance": str(quantize_currency(total_variance, currency)),
        "mismatches": mismatched,
        "currency": currency,
    }
