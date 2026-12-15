# Assessment 05 – Python Financial Calculations (& AI Knowledge Pipeline)

## Objective
Implement fee, interest, statement, and reconciliation calculations using Python `Decimal` (rejecting binary floats) plus a reproducible Python AI data ingestion & chunking pipeline.

## Implementation Details
- `apps/analytics/app/calculations.py`: Exact `Decimal` arithmetic (`ROUND_HALF_EVEN` for fees, `ROUND_HALF_UP` for interest), explicit float rejection (`parse_decimal`), currency quantization, statement aggregation, and reconciliation variance calculation.
- `apps/analytics/app/pipeline.py`: Typed Pydantic ingestion (`RawKnowledgeItem`), whitespace normalization, SHA-256 deduplication, overlapping chunking, deterministic embeddings, malformed/empty item isolation, and resumable checkpoints over versioned dataset `fincore_knowledge_v1.json`.

## Test Cases & Actual Results
- `python -m pytest apps/analytics/tests -v`: 8/8 passed (`test_calculations.py` including 1,000-iteration benchmark < 1.0s, `test_pipeline_and_ai.py`).
