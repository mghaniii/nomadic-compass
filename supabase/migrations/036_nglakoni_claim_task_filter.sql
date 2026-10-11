-- ==============================================================================
-- 🧭 NOMADIC COMPASS: nglakoni_claim TASK_TYPE WHITELIST FILTER
-- Migration: 036_nglakoni_claim_task_filter.sql
-- Description: nglakoni_claim now scopes its candidate jobs to the 5 task types
--              handled by the Next.js inline worker (jobs-resolver.ts).
--              Prevents the inline worker from stealing socratic-deep-evaluation
--              jobs that belong to the Python bridge (claimed via hermes_nous_claim),
--              which would otherwise lock the job for 180s and burn attempt quota.
-- ==============================================================================

CREATE OR REPLACE FUNCTION nglakoni_claim(p_worker TEXT) RETURNS SETOF jobs
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  RETURN QUERY WITH candidate AS (
    SELECT id FROM jobs
    WHERE queue_name='nglakoni'
      AND task_type IN ('module-question','module-answer','proof-vision','proof-upload','proof-answer')
      AND run_at<=now()
      AND (status IN ('queued','retry') OR (status='processing' AND lock_until<now()))
    ORDER BY run_at,created_at LIMIT 1 FOR UPDATE SKIP LOCKED
  ) UPDATE jobs j SET status='processing',locked_by=p_worker,lock_until=now()+interval '180 seconds',attempts=attempts+1,updated_at=now()
    FROM candidate c WHERE j.id=c.id RETURNING j.*;
END $$;

REVOKE ALL ON FUNCTION nglakoni_claim(TEXT) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION nglakoni_claim(TEXT) TO service_role;
