-- ==============================================================================
-- Discriminative test for migration 034 (claim_jobs task_type/queue_name filter)
--
-- Purpose: prove the SQL filter actually isolates queues at the DB level, not
-- just that the TS caller passes p_task_type (that is already covered by
-- queue.test.ts, which only asserts the mock was CALLED with the argument).
--
-- Scenario (the A/B/C case):
--   job A  task_type = process_inbound_webhook   (owned by Next.js worker)
--   job B  task_type = socratic-deep-evaluation (owned by the Python bridge)
--   job C  task_type = process_inbound_webhook   (owned by Next.js worker)
--
-- claim_jobs(p_task_type := 'process_inbound_webhook') MUST claim A and C and
-- MUST NOT touch B. If B is claimed, the migration does not isolate queues and
-- the Python bridge's socratic-deep-evaluation jobs would be silently skipped
-- by the Next.js dispatcher (dispatcher.ts marks unknown task types 'skipped',
-- not 'failed' — so the failure is invisible: the job simply vanishes).
--
-- Run:
--   supabase db reset --local            # applies all migrations incl. 034
--   psql "$DATABASE_URL" -f scripts/test-claim-jobs-filter.sql
--
-- or against a remote DB (VPS / Supabase project), or via supabase:
--   supabase db execute --file scripts/test-claim-jobs-filter.sql
--
-- Expected last line: PASS
-- Any line containing FAIL -> migration 034 does not isolate queues. Do not
-- deploy the dispatcher against this DB until it passes.
--
-- Idempotent-ish: it cleans up its own jobs at the end, and uses fixed
-- idempotency-style ids so re-running drops/creates cleanly.
-- ==============================================================================

BEGIN;

\set ON_ERROR_STOP on

-- ---------------------------------------------------------------- setup ----
-- Fixed UUIDs so repeated runs are deterministic.
DELETE FROM jobs
 WHERE id IN ('aaaaaaaa-0000-4000-8000-00000000000A'
            , 'bbbbbbbb-0000-4000-8000-00000000000B'
            , 'cccccccc-0000-4000-8000-00000000000C');

INSERT INTO jobs (id, queue_name, task_type, payload, status, run_at)
VALUES
  ('aaaaaaaa-0000-4000-8000-00000000000A', 'whatsapp_inbound', 'process_inbound_webhook',   '{"test":"A"}', 'queued', NOW()),
  ('bbbbbbbb-0000-4000-8000-00000000000B', 'nglakoni',         'socratic-deep-evaluation',   '{"test":"B"}', 'queued', NOW()),
  ('cccccccc-0000-4000-8000-00000000000C', 'whatsapp_inbound', 'process_inbound_webhook',   '{"test":"C"}', 'queued', NOW());

-- ------------------------------------------------- 1. scoped claim (A,C) ----
-- The exact call the Next.js dispatcher makes (dispatcher.ts:96, queue.ts:64).
SELECT id, task_type, status, locked_by
FROM claim_jobs(
      p_worker_id  := 'nextjs-worker-test'
    , p_lock_seconds := 5
    , p_max_batch := 10
    , p_task_type := 'process_inbound_webhook'
    , p_queue_name := NULL
    );

DO $$
DECLARE
  v_claimed_count INT;
  v_B_status TEXT;
  v_B_locked_by TEXT;
  v_A_locked_by TEXT;
  v_C_locked_by TEXT;
BEGIN
  SELECT count(*) INTO v_claimed_count
    FROM jobs
   WHERE id IN ('aaaaaaaa-0000-4000-8000-00000000000A'
              , 'cccccccc-0000-4000-8000-00000000000C')
     AND locked_by = 'nextjs-worker-test';

  SELECT status, locked_by INTO v_B_status, v_B_locked_by
    FROM jobs WHERE id = 'bbbbbbbb-0000-4000-8000-00000000000B';

  SELECT locked_by INTO v_A_locked_by
    FROM jobs WHERE id = 'aaaaaaaa-0000-4000-8000-00000000000A';
  SELECT locked_by INTO v_C_locked_by
    FROM jobs WHERE id = 'cccccccc-0000-4000-8000-00000000000C';

  RAISE NOTICE 'A claimed by : %', v_A_locked_by;
  RAISE NOTICE 'B claimed by : %', v_B_locked_by;
  RAISE NOTICE 'C claimed by : %', v_C_locked_by;

  IF v_claimed_count <> 2 THEN
    RAISE EXCEPTION 'FAIL scoped claim: expected A and C claimed by nextjs-worker-test, got %', v_claimed_count;
  END IF;

  IF v_B_status <> 'queued' OR v_B_locked_by IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL isolation: job B (socratic-deep-evaluation) was touched: status=% locked_by=%', v_B_status, v_B_locked_by;
  END IF;

  RAISE NOTICE 'PASS';
END $$;

-- --------------------------------------- 2. backward compatibility check ----
-- A legacy caller passing NO filter must still claim anything (NULL filters
-- reproduce the original behaviour). This proves 034 did not break the
-- Python bridge's unfiltered claim path.
SELECT count(*) AS legacy_claim_any
  FROM claim_jobs(
        p_worker_id := 'legacy-bridge-test'
      , p_lock_seconds := 5
      , p_max_batch := 10
      , p_task_type := NULL
      , p_queue_name := NULL
      )
 WHERE task_type = 'socratic-deep-evaluation';

DO $$
DECLARE
  v_legacy_count INT;
BEGIN
  SELECT count(*) INTO v_legacy_count
    FROM jobs
   WHERE task_type = 'socratic-deep-evaluation'
     AND locked_by = 'legacy-bridge-test';

  IF v_legacy_count <> 1 THEN
    RAISE EXCEPTION 'FAIL backward-compat: unfiltered claim should have picked up B, got %', v_legacy_count;
  END IF;

  RAISE NOTICE 'PASS legacy unfiltered claim still claims anything';
END $$;

-- ------------------------------------------------------- 3. cleanup -------
DELETE FROM jobs
 WHERE id IN ('aaaaaaaa-0000-4000-8000-00000000000A'
            , 'bbbbbbbb-0000-4000-8000-00000000000B'
            , 'cccccccc-0000-4000-8000-00000000000C');

COMMIT;
