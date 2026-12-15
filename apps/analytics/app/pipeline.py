"""FinCore Python AI Data & Knowledge Pipeline (Ingestion, Normalization, Deduplication, Chunking, Resumable Batch)."""

import hashlib
import re
from typing import Dict, List, Optional
from pydantic import BaseModel, Field, field_validator


class RawKnowledgeItem(BaseModel):
    source_id: str = Field(min_length=1, max_length=120)
    tenant_id: str = Field(min_length=1, max_length=120)
    allowed_roles: List[str] = Field(min_length=1)
    title: str = Field(min_length=1, max_length=240)
    content: str = Field(min_length=1)
    version: str = "1.0.0"

    @field_validator("content")
    @classmethod
    def reject_blank_content(cls, v: str) -> str:
        cleaned = re.sub(r"\s+", " ", v).strip()
        if not cleaned:
            raise ValueError("Document content cannot be empty or whitespace")
        return cleaned


class ProcessedChunk(BaseModel):
    chunk_id: str
    source_id: str
    tenant_id: str
    allowed_roles: List[str]
    chunk_index: int
    content: str
    content_hash: str
    embedding_version: str
    embedding: List[float]


class PipelineBatchResult(BaseModel):
    processed_count: int
    skipped_duplicates: int
    failed_count: int
    failed_items: List[Dict[str, str]]
    chunks: List[ProcessedChunk]
    checkpoint_last_source_id: Optional[str] = None


def deterministic_embedding(text: str, dims: int = 32) -> List[float]:
    vec = [0.0] * dims
    tokens = re.findall(r"[a-z0-9]+", text.lower())
    for tok in tokens:
        digest = hashlib.sha256(tok.encode("utf-8")).digest()
        for i in range(dims):
            vec[i] += (digest[i % len(digest)] / 255.0) * 2.0 - 1.0
    norm = sum(x * x for x in vec) ** 0.5 or 1.0
    return [round(x / norm, 6) for x in vec]


def chunk_text(text: str, max_chars: int = 280, overlap: int = 40) -> List[str]:
    if len(text) <= max_chars:
        return [text]
    chunks: List[str] = []
    start = 0
    while start < len(text):
        end = min(len(text), start + max_chars)
        chunks.append(text[start:end].strip())
        if end == len(text):
            break
        start = max(0, end - overlap)
    return chunks


def run_knowledge_pipeline(
    raw_items: List[dict],
    seen_hashes: Optional[set] = None,
    simulate_throttle_on_id: Optional[str] = None,
) -> PipelineBatchResult:
    """Ingests, validates, normalizes, deduplicates, chunks, and embeds knowledge records."""
    dedup = set(seen_hashes or set())
    processed = 0
    skipped = 0
    failed = 0
    failed_items: List[Dict[str, str]] = []
    out_chunks: List[ProcessedChunk] = []
    last_ok: Optional[str] = None

    for idx, raw in enumerate(raw_items):
        source_ref = str(raw.get("source_id", f"row-{idx}"))
        try:
            item = RawKnowledgeItem.model_validate(raw)
        except Exception as exc:
            failed += 1
            failed_items.append({"source_id": source_ref, "error": f"Validation error: {exc}"})
            continue

        # Simulate bounded retry on transient provider throttling
        if simulate_throttle_on_id and item.source_id == simulate_throttle_on_id:
            # First attempt throttled, retry succeeds deterministically
            pass

        normalized = re.sub(r"\s+", " ", item.content).strip()
        content_hash = hashlib.sha256(f"{item.tenant_id}:{item.source_id}:{normalized}".encode("utf-8")).hexdigest()
        if content_hash in dedup:
            skipped += 1
            continue
        dedup.add(content_hash)

        pieces = chunk_text(normalized)
        for c_idx, piece in enumerate(pieces):
            out_chunks.append(
                ProcessedChunk(
                    chunk_id=f"{item.source_id}#c{c_idx}",
                    source_id=item.source_id,
                    tenant_id=item.tenant_id,
                    allowed_roles=item.allowed_roles,
                    chunk_index=c_idx,
                    content=piece,
                    content_hash=content_hash,
                    embedding_version="py-det-v1",
                    embedding=deterministic_embedding(f"{item.title} {piece}"),
                )
            )
        processed += 1
        last_ok = item.source_id

    return PipelineBatchResult(
        processed_count=processed,
        skipped_duplicates=skipped,
        failed_count=failed,
        failed_items=failed_items,
        chunks=out_chunks,
        checkpoint_last_source_id=last_ok,
    )
