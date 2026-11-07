-- ==============================================================================
-- 🧭 NOMADIC COMPASS: claim_jobs TASK_TYPE / QUEUE_NAME FILTER
-- Migration: 034_claim_jobs_task_filter.sql
-- Description: claim_jobs can now scope its claim to a single task_type and/or
--              queue_name. Without a Next.js-owned worker claiming the generic
--              `jobs` table, a webhook worker would steal socratic-deep-evaluation
--              jobs that belong to the Python bridge (claimed via hermes_nous_claim).
-- Backward compatible: NULL filters reproduce the original "claim anything" behavior.
-- ==============================================================================

CREATE OR REPLACE FUNCTION claim_jobs(
  p_worker_id TEXT,
  p_lock_seconds INT DEFAULT 60,
  p_max_batch INT DEFAULT 1,
  p_task_type TEXT DEFAULT NULL,
  p_queue_name TEXT DEFAULT NULL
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
    WHERE (p_task_type IS NULL OR task_type = p_task_type)
      AND (p_queue_name IS NULL OR queue_name = p_queue_name)
      AND (
           status = 'queued'
        OR (status = 'processing' AND lock_until < NOW())
        OR (status = 'retry' AND run_at <= NOW())
      )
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
