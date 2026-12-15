-- FinCore Migration 003: pgvector Index & Tenant/Role-Aware Retrieval Guardrails

CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_embedding_hnsw
  ON knowledge_chunks
  USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

CREATE INDEX IF NOT EXISTS idx_knowledge_documents_acl
  ON knowledge_documents (tenant_id, owner_user_id, revoked_at, retention_until);
