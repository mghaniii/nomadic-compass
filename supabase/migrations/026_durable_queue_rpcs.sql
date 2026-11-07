-- ==============================================================================
-- 🧭 NOMADIC COMPASS: DURABLE JOB QUEUE & OUTBOX RPCS
-- Migration: 026_durable_queue_rpcs.sql
-- Description: Atomic claim mechanisms using FOR UPDATE SKIP LOCKED for
--              PostgreSQL-backed durable jobs and transactional outbox.
-- Baseline: PRD v2.5.0 §3.8 (Durable Jobs) & §3.9 (Transactional Outbox)
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. ENHANCE OUTBOX_EVENTS FOR CONCURRENT CLAIM & LOCK TIMEOUT
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  -- Tambahkan kolom lock jika belum ada
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'outbox_events' AND column_name = 'locked_by'
  ) THEN
    ALTER TABLE outbox_events ADD COLUMN locked_by TEXT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'outbox_events' AND column_name = 'lock_until'
  ) THEN
    ALTER TABLE outbox_events ADD COLUMN lock_until TIMESTAMPTZ;
  END IF;
END $$;

-- Perbarui check constraint status outbox agar mendukung status 'processing'
ALTER TABLE outbox_events DROP CONSTRAINT IF EXISTS outbox_events_status_check;
ALTER TABLE outbox_events ADD CONSTRAINT outbox_events_status_check 
  CHECK (status IN ('pending', 'processing', 'published', 'failed'));

CREATE INDEX IF NOT EXISTS idx_outbox_events_claim 
  ON outbox_events(status, lock_until, created_at);

-- ------------------------------------------------------------------------------
-- 2. DURABLE JOBS ATOMIC CLAIM (FOR UPDATE SKIP LOCKED)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION claim_jobs(
  p_worker_id TEXT,
  p_lock_seconds INT DEFAULT 60,
  p_max_batch INT DEFAULT 1
)
RETURNS SETOF jobs
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  RETURN QUERY
  WITH claimable AS (
    SELECT id
    FROM jobs
    WHERE status = 'queued'
       OR (status = 'processing' AND lock_until < NOW())
       OR (status = 'retry' AND run_at <= NOW())
    ORDER BY run_at ASC, created_at ASC
    LIMIT p_max_batch
    FOR UPDATE SKIP LOCKED
  )
  UPDATE jobs
  SET
    status = 'processing',
    locked_by = p_worker_id,
    lock_until = NOW() + (p_lock_seconds || ' seconds')::interval,
    attempts = attempts + 1,
    updated_at = NOW()
  FROM claimable
  WHERE jobs.id = claimable.id
  RETURNING jobs.*;
END;
$$;

-- ------------------------------------------------------------------------------
-- 3. JOB COMPLETION & RETRY/FAIL RPCS
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION complete_job(
  p_job_id UUID,
  p_result_details JSONB DEFAULT '{}'::jsonb
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE jobs
  SET
    status = 'completed',
    completed_at = NOW(),
    error_details = p_result_details,
    locked_by = NULL,
    lock_until = NULL,
    updated_at = NOW()
  WHERE id = p_job_id;
END;
$$;

CREATE OR REPLACE FUNCTION fail_or_retry_job(
  p_job_id UUID,
  p_error_details JSONB DEFAULT '{}'::jsonb,
  p_retry_delay_seconds INT DEFAULT 60
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_attempts INT;
  v_max_attempts INT;
BEGIN
  SELECT attempts, max_attempts INTO v_attempts, v_max_attempts
  FROM jobs
  WHERE id = p_job_id;

  IF v_attempts >= v_max_attempts THEN
    UPDATE jobs
    SET
      status = 'failed',
      failed_at = NOW(),
      error_details = p_error_details,
      locked_by = NULL,
      lock_until = NULL,
      updated_at = NOW()
    WHERE id = p_job_id;
  ELSE
    UPDATE jobs
    SET
      status = 'retry',
      run_at = NOW() + (p_retry_delay_seconds || ' seconds')::interval,
      error_details = p_error_details,
      locked_by = NULL,
      lock_until = NULL,
      updated_at = NOW()
    WHERE id = p_job_id;
  END IF;
END;
$$;

-- ------------------------------------------------------------------------------
-- 4. TRANSACTIONAL OUTBOX ATOMIC CLAIM & DISPATCH RPCS
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION claim_outbox_events(
  p_worker_id TEXT,
  p_lock_seconds INT DEFAULT 60,
  p_max_batch INT DEFAULT 10
)
RETURNS SETOF outbox_events
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  RETURN QUERY
  WITH claimable AS (
    SELECT id
    FROM outbox_events
    WHERE status = 'pending'
       OR (status = 'processing' AND lock_until < NOW())
    ORDER BY created_at ASC
    LIMIT p_max_batch
    FOR UPDATE SKIP LOCKED
  )
  UPDATE outbox_events
  SET
    status = 'processing',
    locked_by = p_worker_id,
    lock_until = NOW() + (p_lock_seconds || ' seconds')::interval,
    attempts = attempts + 1
  FROM claimable
  WHERE outbox_events.id = claimable.id
  RETURNING outbox_events.*;
END;
$$;

CREATE OR REPLACE FUNCTION complete_outbox_event(
  p_event_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE outbox_events
  SET
    status = 'published',
    published_at = NOW(),
    locked_by = NULL,
    lock_until = NULL
  WHERE id = p_event_id;
END;
$$;

CREATE OR REPLACE FUNCTION fail_outbox_event(
  p_event_id UUID,
  p_error_message TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE outbox_events
  SET
    status = 'failed',
    error_message = p_error_message,
    locked_by = NULL,
    lock_until = NULL
  WHERE id = p_event_id;
END;
$$;
