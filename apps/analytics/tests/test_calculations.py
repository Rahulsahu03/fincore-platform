import time
from decimal import Decimal
import pytest

from app.calculations import (
    StatementLine,
    calculate_fee,
    calculate_interest,
    calculate_statement_summary,
    parse_decimal,
    reconcile_amounts,
)


def test_rejects_binary_float_and_preserves_decimal_exactness():
    with pytest.raises(ValueError):
        parse_decimal(0.1)  # binary float must be rejected

    d1 = parse_decimal("0.10")
    d2 = parse_decimal("0.20")
    assert d1 + d2 == Decimal("0.30")


def test_fee_calculation_rounding_and_bounds():
    # Minimum fee $0.50 on $10.00 (1% = $0.10 -> clamped to $0.50)
    res_min = calculate_fee(Decimal("10.00"))
    assert res_min["fee"] == "0.50"
    assert res_min["total_debit"] == "10.50"

    # Banker's rounding ROUND_HALF_EVEN boundary: 1% of $123.45 = 1.2345 -> 1.23; 1% of $123.50 = 1.235 -> 1.24 (even)
    res_even = calculate_fee(Decimal("123.50"))
    assert res_even["fee"] == "1.24"

    # Maximum fee $50.00 on $10,000.00
    res_max = calculate_fee(Decimal("10000.00"))
    assert res_max["fee"] == "50.00"


def test_interest_statement_and_reconciliation():
    interest = calculate_interest(Decimal("1000.00"), Decimal("5.00"), days=365)
    assert Decimal(interest["interest"]) > Decimal("50.00")

    stmt = calculate_statement_summary(
        Decimal("100.00"),
        [
            StatementLine(direction="CREDIT", amount=Decimal("250.55")),
            StatementLine(direction="DEBIT", amount=Decimal("50.10")),
        ],
    )
    assert stmt["closing_balance"] == "300.45"

    recon = reconcile_amounts([
        {"reference_id": "tx-1", "internal_amount": "100.00", "provider_amount": "100.00"},
        {"reference_id": "tx-2", "internal_amount": "100.00", "provider_amount": "95.50"},
    ])
    assert recon["matched"] == 1
    assert recon["mismatched_count"] == 1
    assert recon["total_abs_variance"] == "4.50"


def test_decimal_fee_benchmark_1000_iterations():
    start = time.perf_counter()
    for i in range(1, 1001):
        calculate_fee(Decimal(f"{i}.25"))
    elapsed = time.perf_counter() - start
    assert elapsed < 1.0
