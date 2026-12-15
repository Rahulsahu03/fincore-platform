-- FinCore Migration 001: Core Extensions & Initial Integrity Helpers
-- Target: PostgreSQL 16 + pgvector

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";

COMMENT ON EXTENSION vector IS 'pgvector extension for FinCore tenant- and role-aware AI retrieval';
