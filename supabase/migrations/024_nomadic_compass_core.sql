-- ==============================================================================
-- 🧭 NOMADIC COMPASS: CORE DATA MODEL & AGENTIC HEUTAGOGY SYSTEM
-- Migration: 024_nomadic_compass_core.sql
-- Description: Idempotent migration for Nomadic Compass Phase 1 MVP entities,
--              Postgres-backed Durable Job Queue, Transactional Outbox,
--              WA-to-Web Auth Bridges, pgvector 1536D RAG, and Spaced Recall.
-- Baseline: PRD v2.5.0 Master Specification
-- ==============================================================================

-- 1. Enable Required Postgres Extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "vector";

-- ------------------------------------------------------------------------------
-- 2. LEARNERS (Center of Heutagogy System)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS learners (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  display_name TEXT NOT NULL,
  locale TEXT NOT NULL DEFAULT 'id-ID',
  timezone TEXT NOT NULL DEFAULT 'Asia/Jakarta',
  persona_mode TEXT NOT NULL DEFAULT 'sokratis' CHECK (persona_mode IN ('sokratis', 'santai', 'sarkas')),
  scheduler_mode TEXT NOT NULL DEFAULT 'hybrid' CHECK (scheduler_mode IN ('fixed', 'adaptive', 'hybrid')),
  active_start_time TIME NOT NULL DEFAULT '07:00:00',
  active_end_time TIME NOT NULL DEFAULT '22:00:00',
  dnd_start_time TIME NOT NULL DEFAULT '22:00:00',
  dnd_end_time TIME NOT NULL DEFAULT '07:00:00',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 3. WA-TO-WEB IDENTITY & AUTHENTICATION BRIDGES
-- ------------------------------------------------------------------------------
-- Hubungan antara Supabase auth.users (Browser Session) dengan profil Learner
CREATE TABLE IF NOT EXISTS learner_auth_links (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  auth_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  learner_id UUID NOT NULL REFERENCES learners(id) ON DELETE CASCADE,
  verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(auth_user_id, learner_id)
);

CREATE INDEX IF NOT EXISTS idx_learner_auth_links_user ON learner_auth_links(auth_user_id);
CREATE INDEX IF NOT EXISTS idx_learner_auth_links_learner ON learner_auth_links(learner_id);

-- Identitas nomor WhatsApp (Server-only, hash SHA-256 tersimpan aman)
CREATE TABLE IF NOT EXISTS whatsapp_identities (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  learner_id UUID NOT NULL REFERENCES learners(id) ON DELETE CASCADE,
  wa_id_hash TEXT NOT NULL UNIQUE,
  phone_number TEXT NOT NULL,
  verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_identities_hash ON whatsapp_identities(wa_id_hash);
CREATE INDEX IF NOT EXISTS idx_whatsapp_identities_learner ON whatsapp_identities(learner_id);

-- Challenge token acak 256-bit entropy untuk menghubungkan Browser session ke WhatsApp
CREATE TABLE IF NOT EXISTS login_challenges (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  auth_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'consumed', 'expired', 'cancelled')),
  expires_at TIMESTAMPTZ NOT NULL,
  verified_at TIMESTAMPTZ,
  consumed_at TIMESTAMPTZ,
  invalid_attempts INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_login_challenges_hash ON login_challenges(token_hash);
CREATE INDEX IF NOT EXISTS idx_login_challenges_status_expires ON login_challenges(status, expires_at);

-- Helper function: Menemukan learner_id dari auth.uid() sesi browser saat ini
CREATE OR REPLACE FUNCTION current_learner_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT learner_id
  FROM learner_auth_links
  WHERE auth_user_id = auth.uid()
    AND (revoked_at IS NULL OR revoked_at > NOW())
  ORDER BY verified_at DESC
  LIMIT 1;
$$;

-- ------------------------------------------------------------------------------
-- 4. RELIABILITY: WEBHOOK EVENTS, DURABLE JOBS & TRANSACTIONAL OUTBOX
-- ------------------------------------------------------------------------------
-- Ingestion Webhook Meta dengan jaminan Fast ACK dan Idempotensi
CREATE TABLE IF NOT EXISTS webhook_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  provider TEXT NOT NULL DEFAULT 'meta',
  dedupe_key TEXT NOT NULL UNIQUE,
  provider_message_id TEXT,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'completed', 'failed')),
  attempts INT NOT NULL DEFAULT 0,
  error_message TEXT,
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_webhook_events_dedupe ON webhook_events(dedupe_key);
CREATE INDEX IF NOT EXISTS idx_webhook_events_status ON webhook_events(status);

-- PostgreSQL-backed Durable Job Queue (Worker atomic claim via FOR UPDATE SKIP LOCKED)
CREATE TABLE IF NOT EXISTS jobs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  queue_name TEXT NOT NULL DEFAULT 'default',
  task_type TEXT NOT NULL,
  payload JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'completed', 'retry', 'failed')),
  attempts INT NOT NULL DEFAULT 0,
  max_attempts INT NOT NULL DEFAULT 3,
  lock_until TIMESTAMPTZ,
  locked_by TEXT,
  run_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  failed_at TIMESTAMPTZ,
  error_details JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_jobs_status_run_at ON jobs(status, run_at);
CREATE INDEX IF NOT EXISTS idx_jobs_lock ON jobs(locked_by, lock_until);

-- Transactional Outbox Pattern untuk pengiriman pesan ke Meta WhatsApp
CREATE TABLE IF NOT EXISTS outbox_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  event_type TEXT NOT NULL,
  aggregate_type TEXT NOT NULL,
  aggregate_id UUID,
  destination TEXT NOT NULL DEFAULT 'whatsapp',
  payload JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'published', 'failed')),
  attempts INT NOT NULL DEFAULT 0,
  published_at TIMESTAMPTZ,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_outbox_events_status ON outbox_events(status, created_at);

-- ------------------------------------------------------------------------------
-- 5. TOPICS & HEUTAGOGY CURRICULUM
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS topics (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  learner_id UUID NOT NULL REFERENCES learners(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  desired_outcome TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'mastered', 'archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_topics_learner_status ON topics(learner_id, status);

-- ------------------------------------------------------------------------------
-- 6. ACTIVE RECALL & SPACED REVIEW HEURISTIC MODEL
-- ------------------------------------------------------------------------------
-- Item materi hafalan/pemahaman dengan retensi exp(-elapsed_hours / stability_hours)
CREATE TABLE IF NOT EXISTS recall_items (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  learner_id UUID NOT NULL REFERENCES learners(id) ON DELETE CASCADE,
  topic_id UUID REFERENCES topics(id) ON DELETE SET NULL,
  prompt TEXT NOT NULL,
  rubric TEXT,
  stability_hours DOUBLE PRECISION NOT NULL DEFAULT 24.0,
  retention_estimate DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  last_reviewed_at TIMESTAMPTZ,
  next_review_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'fog', 'mastered', 'paused')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_recall_items_due ON recall_items(learner_id, next_review_at);
CREATE INDEX IF NOT EXISTS idx_recall_items_status ON recall_items(learner_id, status);

-- Riwayat uji pemanggilan memori (Append-only audit log)
CREATE TABLE IF NOT EXISTS recall_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  recall_item_id UUID NOT NULL REFERENCES recall_items(id) ON DELETE CASCADE,
  learner_id UUID NOT NULL REFERENCES learners(id) ON DELETE CASCADE,
  user_answer TEXT,
  score DOUBLE PRECISION NOT NULL, -- 0.0 s/d 1.0
  feedback TEXT,
  pre_retention DOUBLE PRECISION,
  post_stability DOUBLE PRECISION,
  evaluated_by_provider TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_recall_events_item ON recall_events(recall_item_id);
CREATE INDEX IF NOT EXISTS idx_recall_events_learner ON recall_events(learner_id);

-- ------------------------------------------------------------------------------
-- 7. PROACTIVE MISSIONS & DELIVERIES
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS missions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  learner_id UUID NOT NULL REFERENCES learners(id) ON DELETE CASCADE,
  topic_id UUID REFERENCES topics(id) ON DELETE SET NULL,
  mission_type TEXT NOT NULL CHECK (mission_type IN (
    'memory_fog_salvage', 
    'nglakoni_physical_proof', 
    'circadian_recalibration', 
    'tri_pusat_social_sync'
  )),
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN (
    'draft', 
    'scheduled', 
    'queued', 
    'sent', 
    'in_progress', 
    'awaiting_proof', 
    'awaiting_reflection', 
    'completed', 
    'cancelled', 
    'failed'
  )),
  idempotency_key TEXT UNIQUE,
  scheduled_at TIMESTAMPTZ,
  due_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_missions_learner_status ON missions(learner_id, status);
CREATE INDEX IF NOT EXISTS idx_missions_scheduled_at ON missions(scheduled_at);

CREATE TABLE IF NOT EXISTS mission_deliveries (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  mission_id UUID NOT NULL REFERENCES missions(id) ON DELETE CASCADE,
  channel TEXT NOT NULL DEFAULT 'whatsapp',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'delivered', 'read', 'failed')),
  sent_at TIMESTAMPTZ,
  provider_message_id TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mission_deliveries_mission ON mission_deliveries(mission_id);

-- ------------------------------------------------------------------------------
-- 8. 3-LAYER PROOF ATTEMPTS (Nglakoni Action Verification)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS proof_attempts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  mission_id UUID NOT NULL REFERENCES missions(id) ON DELETE CASCADE,
  learner_id UUID NOT NULL REFERENCES learners(id) ON DELETE CASCADE,
  version INT NOT NULL DEFAULT 1,
  media_url TEXT NOT NULL,
  media_type TEXT NOT NULL DEFAULT 'image',
  ocr_text TEXT,
  ocr_provider TEXT,
  rubric_evaluation JSONB,
  socratic_question TEXT,
  socratic_answer TEXT,
  status TEXT NOT NULL DEFAULT 'uploaded' CHECK (status IN (
    'uploaded', 
    'scanning', 
    'vision_processing', 
    'awaiting_answer', 
    'verified', 
    'rejected', 
    'inconclusive', 
    'failed'
  )),
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_proof_attempts_mission ON proof_attempts(mission_id);
CREATE INDEX IF NOT EXISTS idx_proof_attempts_learner ON proof_attempts(learner_id);

-- ------------------------------------------------------------------------------
-- 9. KNOWLEDGE VAULT & AZURE OPENAI RAG (1536 DIMENSIONS)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS knowledge_sources (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  learner_id UUID NOT NULL REFERENCES learners(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('pdf', 'web', 'note')),
  file_path TEXT,
  source_url TEXT,
  content_hash TEXT NOT NULL,
  trust_state TEXT NOT NULL DEFAULT 'unverified' CHECK (trust_state IN ('trusted', 'unverified', 'rejected')),
  embedding_provider TEXT NOT NULL DEFAULT 'azure_openai',
  embedding_model TEXT NOT NULL DEFAULT 'text-embedding-3-small',
  embedding_dimensions INT NOT NULL DEFAULT 1536,
  embedding_version TEXT NOT NULL DEFAULT 'v1',
  ingestion_status TEXT NOT NULL DEFAULT 'pending' CHECK (ingestion_status IN ('pending', 'processing', 'indexed', 'failed')),
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_knowledge_sources_learner ON knowledge_sources(learner_id);
CREATE INDEX IF NOT EXISTS idx_knowledge_sources_hash ON knowledge_sources(content_hash);

CREATE TABLE IF NOT EXISTS knowledge_chunks (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  source_id UUID NOT NULL REFERENCES knowledge_sources(id) ON DELETE CASCADE,
  learner_id UUID NOT NULL REFERENCES learners(id) ON DELETE CASCADE,
  chunk_index INT NOT NULL,
  content TEXT NOT NULL,
  token_count INT,
  embedding vector(1536), -- Sesuai standar Azure OpenAI text-embedding-3-small
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_source ON knowledge_chunks(source_id);
CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_learner ON knowledge_chunks(learner_id);

-- HNSW Vector Index untuk Similarity Search berkecepatan tinggi
CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_embedding 
ON knowledge_chunks 
USING hnsw (embedding vector_cosine_ops);

-- RPC Function: Pencarian kemiripan vector semantik terisolasi per learner
CREATE OR REPLACE FUNCTION match_knowledge_chunks (
  query_embedding vector(1536),
  match_threshold double precision,
  match_count int,
  filter_learner_id uuid
)
RETURNS TABLE (
  id uuid,
  source_id uuid,
  chunk_index int,
  content text,
  metadata jsonb,
  similarity double precision
)
LANGUAGE plpgsql
STABLE
AS $$
BEGIN
  RETURN QUERY
  SELECT
    kc.id,
    kc.source_id,
    kc.chunk_index,
    kc.content,
    kc.metadata,
    1 - (kc.embedding <=> query_embedding) AS similarity
  FROM knowledge_chunks kc
  WHERE kc.learner_id = filter_learner_id
    AND 1 - (kc.embedding <=> query_embedding) > match_threshold
  ORDER BY kc.embedding <=> query_embedding
  LIMIT match_count;
END;
$$;

-- ------------------------------------------------------------------------------
-- 10. REFLECTIONS (Ngroso Pillar)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS reflections (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  learner_id UUID NOT NULL REFERENCES learners(id) ON DELETE CASCADE,
  topic_id UUID REFERENCES topics(id) ON DELETE SET NULL,
  difficulty_rating INT CHECK (difficulty_rating BETWEEN 1 AND 5),
  confidence_rating INT CHECK (confidence_rating BETWEEN 1 AND 5),
  energy_level INT CHECK (energy_level BETWEEN 1 AND 5),
  reflection_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reflections_learner ON reflections(learner_id);

-- ------------------------------------------------------------------------------
-- 11. AI USAGE & QUOTA AUDIT EVENTS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ai_usage_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  learner_id UUID REFERENCES learners(id) ON DELETE SET NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  capability TEXT NOT NULL,
  prompt_tokens INT DEFAULT 0,
  completion_tokens INT DEFAULT 0,
  total_tokens INT DEFAULT 0,
  latency_ms INT,
  status TEXT NOT NULL DEFAULT 'success' CHECK (status IN ('success', 'fallback', 'failed', 'quota_exceeded')),
  error_details TEXT,
  correlation_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_events_learner ON ai_usage_events(learner_id);
CREATE INDEX IF NOT EXISTS idx_ai_usage_events_provider ON ai_usage_events(provider, created_at);
