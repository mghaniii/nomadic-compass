-- ==============================================================================
-- 🧭 NOMADIC COMPASS: claim_jobs run_at RESPECT FOR QUEUED JOBS & SECURITY HARDENING
-- Migration: 035_mission_reminder_scheduling.sql
-- Description:
--   1. Drops legacy 3-parameter overload from migration 026 to prevent ambiguous
--      RPC resolution or fallback to the old scheduling logic.
--   2. Ensures claim_jobs respects run_at <= NOW() for 'queued' jobs, not just 'retry'.
--      Without this, durable jobs enqueued with a future run_at (such as mission_reminder)
--      are claimed immediately by the worker instead of waiting for their due time.
--   3. Sets explicit search_path = public, pg_temp (Supabase SECURITY DEFINER best practice).
--   4. Restricts EXECUTE privilege strictly to service_role (workers / cron endpoints).
-- ==============================================================================

-- 1. Drop legacy 3-arg overload from migration 026 if it exists
DROP FUNCTION IF EXISTS public.claim_jobs(TEXT, INT, INT);

-- 2. Create updated 5-arg claim_jobs with run_at gating on queued status and search_path hardening
CREATE OR REPLACE FUNCTION public.claim_jobs(
  p_worker_id TEXT,
  p_lock_seconds INT DEFAULT 60,
  p_max_batch INT DEFAULT 1,
  p_task_type TEXT DEFAULT NULL,
  p_queue_name TEXT DEFAULT NULL
)
RETURNS SETOF public.jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  RETURN QUERY
  WITH claimable AS (
    SELECT id
    FROM public.jobs
    WHERE (p_task_type IS NULL OR task_type = p_task_type)
      AND (p_queue_name IS NULL OR queue_name = p_queue_name)
      AND (
           (status = 'queued' AND run_at <= NOW())
        OR (status = 'processing' AND lock_until < NOW())
        OR (status = 'retry' AND run_at <= NOW())
      )
    ORDER BY run_at ASC, created_at ASC
    LIMIT p_max_batch
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.jobs
  SET
    status = 'processing',
    locked_by = p_worker_id,
    lock_until = NOW() + (p_lock_seconds || ' seconds')::interval,
    attempts = attempts + 1,
    updated_at = NOW()
  FROM claimable
  WHERE public.jobs.id = claimable.id
  RETURNING public.jobs.*;
END;
$$;

-- 3. Security hardening: Restrict execution to service_role only
REVOKE EXECUTE ON FUNCTION public.claim_jobs(TEXT, INT, INT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_jobs(TEXT, INT, INT, TEXT, TEXT) TO service_role;

COMMENT ON FUNCTION public.claim_jobs(TEXT, INT, INT, TEXT, TEXT) IS
  'Claims runnable jobs (queued with run_at <= NOW, retry, or expired processing locks) with row-level locks for authorized service_role workers.';
