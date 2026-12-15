import json
from pathlib import Path
from app.pipeline import run_knowledge_pipeline


def test_knowledge_pipeline_dedup_malformed_and_versioned_dataset():
    dataset_path = Path(__file__).resolve().parent.parent / "app" / "data" / "fincore_knowledge_v1.json"
    dataset = json.loads(dataset_path.read_text(encoding="utf-8"))

    # Add duplicate + malformed empty item
    batch = [
        *dataset,
        dataset[0],  # duplicate
        {"source_id": "bad-empty", "tenant_id": "tenant-fincore-sim", "allowed_roles": ["CUSTOMER"], "title": "Empty", "content": "   "},
    ]

    result = run_knowledge_pipeline(batch)
    assert result.processed_count == 2
    assert result.skipped_duplicates == 1
    assert result.failed_count == 1
    assert result.failed_items[0]["source_id"] == "bad-empty"
    assert len(result.chunks) >= 2
    assert result.checkpoint_last_source_id == "ds-ops-002"
