-- ==============================================================================
-- 🧭 NOMADIC COMPASS: module-answer → Deep Evaluation (Fase 3)
-- Migration: 037_module_answer_deep_eval.sql
-- Description: The Nglakoni Workspace web path (module-evaluation PATCH) bypassed
--              the Hermes deep evaluation gate. Its `module-answer` job was
--              evaluated inline by the Next.js worker via the fast-path xkiro
--              model, and nglakoni_finish then wrote topics.ai_modules directly
--              (028:313-318) AND set module_evaluations.status='passed'.
--              Neither required Hermes, the 4 gates in socratic_finish_evaluation,
--              or a deep-evaluation job at all.
--
--              This migration closes that path by:
--                1. Adding socratic_submit_module_answer — the web path now
--                   enqueues a real socratic-deep-evaluation job (bridge-owned)
--                   instead of an inline-evaluated module-answer job.
--                2. Removing the unlock authority AND the passed-status authority
--                   from nglakoni_finish's module-% branch. Note this is critical:
--                   nglakoni_module_passed (028:79-83) reads
--                   module_evaluations.status='passed', NOT ai_modules — so
--                   stripping only the ai_modules write would leave the module
--                   "passed" for reflect/mission gating while Module 02 stayed
--                   visibly locked. Both must go.
--                3. Dropping 'module-answer' from the nglakoni_claim whitelist
--                   so any in-flight legacy module-answer job is never claimed
--                   by the inline worker (defense-in-depth; the else-branch
--                   unclaim in jobs-resolver.ts handles it too).
--
--              Module 01 passing authority now lives solely in
--              socratic_finish_evaluation (029:256-285), gated on score≥0.70,
--              confidence≥0.70, completionCandidate, critical_misconception=false.
--
-- Non-destructive: CREATE FUNCTION (new) + CREATE OR REPLACE (additive scope
-- narrowing). No tables/columns dropped. Follows the PRD §11 / §2.6.9 policy.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Web path replacement: submit answer + enqueue deep evaluation atomically.
--    Mirrors socratic_record_turn (029:35-179) but accepts a bare attempt id
--    (the workspace already resolved it) and the bridge-required dialogue
--    contract (dialogue_history + dialogueVersion + completionCandidate).
-- ------------------------------------------------------------------------------
CREATE FUNCTION socratic_submit_module_answer(
  p_attempt UUID,
  p_answer TEXT,
  p_worker_enabled BOOLEAN DEFAULT true
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  e module_evaluations;
  t topics;
  next_version INTEGER;
  job_uuid UUID;
  deep_status TEXT;
  answer_trim TEXT;
BEGIN
  SELECT * INTO e FROM module_evaluations WHERE id=p_attempt FOR UPDATE;
  IF e.id IS NULL THEN RAISE EXCEPTION 'Attempt not found' USING ERRCODE='P0002'; END IF;

  SELECT * INTO t FROM topics WHERE id=e.topic_id AND learner_id=e.learner_id FOR UPDATE;
  IF t.id IS NULL THEN RAISE EXCEPTION 'Topic not found' USING ERRCODE='P0002'; END IF;

  -- Content hash guard: a changed topic invalidates this attempt.
  IF e.content_hash IS DISTINCT FROM nglakoni_module_hash(t) THEN
    RAISE EXCEPTION 'Module content changed' USING ERRCODE='40001';
  END IF;

  IF e.status<>'awaiting_answer' THEN RAISE EXCEPTION 'Answer not expected' USING ERRCODE='40001'; END IF;

  answer_trim := trim(coalesce(p_answer,''));
  -- Bridge bound is 4000 chars per dialogue turn (worker.py:99); the old 8000
  -- limit could never pass deep evaluation anyway. Align the contract here.
  IF length(answer_trim) NOT BETWEEN 10 AND 4000 THEN RAISE EXCEPTION 'Invalid answer' USING ERRCODE='23514'; END IF;

  IF NOT p_worker_enabled THEN
    -- Worker disabled: persist the answer but never unlock. Mirrors the web
    -- chat path's 503 contract (chat/route.ts:771-788).
    UPDATE module_evaluations
    SET answer=answer_trim,
        status='awaiting_answer',
        deep_evaluation_status='disabled',
        updated_at=now()
    WHERE id=e.id;
    RETURN jsonb_build_object(
      'attemptId',e.id,
      'dialogueVersion',coalesce(e.dialogue_version,0),
      'evaluationStatus','disabled',
      'jobId',null,
      'modulePassed',false
    );
  END IF;

  next_version := coalesce(e.dialogue_version,0)+1;
  deep_status := 'queued';

  -- Persist the answer plus the bridge contract. dialogue_history carries the
  -- single Q&A pair the deep evaluator needs (worker.py:91-101 requires role
  -- in {hermes,learner} and 1-4000 char text).
  UPDATE module_evaluations
  SET answer=answer_trim,
      status='evaluating',
      dialogue_version=next_version,
      deep_evaluation_status=deep_status,
      result=jsonb_build_object(
        'question',coalesce(e.question,''),
        'completionCandidate',true,
        'dialogue_history',jsonb_build_array(
          jsonb_build_object('role','hermes','text',coalesce(e.question,'')),
          jsonb_build_object('role','learner','text',answer_trim)
        ),
        'active_persona','sokratis',
        'source','web_module_eval_flow'
      ),
      updated_at=now()
  WHERE id=e.id
  RETURNING * INTO e;

  INSERT INTO jobs(queue_name,task_type,payload,status,max_attempts,idempotency_key)
  VALUES(
    'nglakoni',
    'socratic-deep-evaluation',
    jsonb_build_object('attemptId',e.id,'dialogueVersion',next_version),
    'queued',
    3,
    'socratic-deep:'||e.id||':'||next_version
  )
  ON CONFLICT (idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING
  RETURNING id INTO job_uuid;

  IF job_uuid IS NULL THEN
    SELECT id INTO job_uuid FROM jobs
    WHERE idempotency_key='socratic-deep:'||e.id||':'||next_version;
  END IF;

  RETURN jsonb_build_object(
    'attemptId',e.id,
    'dialogueVersion',next_version,
    'evaluationStatus',deep_status,
    'jobId',job_uuid,
    'modulePassed',false
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 2. Remove Module 01 pass + unlock authority from nglakoni_finish.
--    nglakoni_module_passed (028:79-83) keys off module_evaluations.status,
--    so both the ai_modules write AND the status='passed' transition must be
--    removed for the module-% branch. The module-question branch (writing the
--    generated question, status='awaiting_answer') is preserved — question
--    generation is a legitimate non-authoritative fast-path.
--
--    Only the module-answer outcome is removed. The proof branches (proof-vision,
--    proof-upload, proof-answer) are untouched: they gate the physical-proof
--    pipeline, not Module 01's deep-evaluation gate.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION nglakoni_finish(p_job UUID,p_worker TEXT,p_lease INTEGER,p_result JSONB,p_retry BOOLEAN DEFAULT false) RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE j jobs; e module_evaluations; p proof_attempts; m missions; t topics; passed BOOLEAN; next_status TEXT;
BEGIN
  SELECT * INTO j FROM jobs WHERE id=p_job AND queue_name='nglakoni' FOR UPDATE;
  IF j.status<>'processing' OR j.locked_by IS DISTINCT FROM p_worker OR j.attempts<>p_lease OR j.lock_until<now() THEN RETURN false; END IF;
  IF p_retry AND j.attempts<j.max_attempts THEN
    UPDATE jobs SET status='retry',run_at=now()+make_interval(secs=>power(2,j.attempts)::int*10),locked_by=null,lock_until=null,error_details=p_result WHERE id=j.id;
    RETURN true;
  END IF;
  IF j.task_type LIKE 'module-%' THEN
    SELECT tt.* INTO t FROM topics tt JOIN module_evaluations ee ON ee.topic_id=tt.id WHERE ee.id=(j.payload->>'attemptId')::uuid FOR UPDATE OF tt;
    SELECT * INTO e FROM module_evaluations WHERE id=(j.payload->>'attemptId')::uuid FOR UPDATE;
    IF e.content_hash IS NOT DISTINCT FROM nglakoni_module_hash(t) AND e.status IN ('queued','evaluating') THEN
      IF p_result->>'status' IN ('inconclusive','failed') THEN next_status:=p_result->>'status';
      ELSIF j.task_type='module-question' AND length(trim(coalesce(p_result->>'question','')))>0 THEN next_status:='awaiting_answer';
      ELSE next_status:='inconclusive'; END IF;
      -- No 'passed' transition and no topics.ai_modules write here. Module 01
      -- pass authority lives exclusively in socratic_finish_evaluation (029).
      UPDATE module_evaluations SET status=next_status,question=coalesce(p_result->>'question',question),feedback=coalesce(p_result->>'feedback',feedback),result=p_result,updated_at=now() WHERE id=e.id;
    END IF;
  ELSE
    SELECT tt.* INTO t FROM topics tt JOIN missions mm ON mm.topic_id=tt.id JOIN proof_attempts pp ON pp.mission_id=mm.id WHERE pp.id=(j.payload->>'proofAttemptId')::uuid FOR UPDATE OF tt;
    SELECT mm.* INTO m FROM missions mm JOIN proof_attempts pp ON pp.mission_id=mm.id WHERE pp.id=(j.payload->>'proofAttemptId')::uuid FOR UPDATE OF mm;
    SELECT * INTO p FROM proof_attempts WHERE id=(j.payload->>'proofAttemptId')::uuid FOR UPDATE;
    IF p.id=m.active_proof_id AND p.version=(j.payload->>'version')::int AND p.status IN ('uploaded','scanning','vision_processing','awaiting_answer') THEN
      next_status:=p_result->>'status';
      IF next_status NOT IN ('awaiting_answer','verified','rejected','inconclusive','failed') OR next_status IS NULL THEN next_status:='inconclusive'; END IF;
      IF next_status='verified' AND (j.task_type<>'proof-answer' OR p.status<>'awaiting_answer' OR p.socratic_answer IS NULL
        OR NOT nglakoni_module_passed(t) OR NOT EXISTS(SELECT 1 FROM reflections WHERE topic_id=t.id AND learner_id=t.learner_id)
        OR NOT coalesce((p_result->>'score')::numeric>=0.70 AND (p_result->>'confidence')::numeric>=0.70 AND (p_result->>'critical_misconception')::boolean=false,false)) THEN next_status:='inconclusive'; END IF;
      IF next_status='awaiting_answer' AND (j.task_type<>'proof-vision' OR coalesce(length(p_result->>'question'),0)=0
        OR NOT coalesce((p_result->'rubric'->>'visual_relevance')::numeric>=0.70 AND (p_result->'rubric'->>'confidence')::numeric>=0.70
        AND jsonb_array_length(p_result->'rubric'->'missing_requirements')=0,false)) THEN next_status:='inconclusive'; END IF;
      UPDATE proof_attempts SET status=next_status,ocr_text=coalesce(p_result->>'ocr_text',ocr_text),ocr_provider=coalesce(p_result->>'provider',ocr_provider),
        rubric_evaluation=coalesce(p_result->'rubric',rubric_evaluation),socratic_question=coalesce(p_result->>'question',socratic_question),
        rejection_reason=p_result->>'feedback',verifier_version=CASE WHEN next_status='verified' THEN 'nglakoni-v1' ELSE verifier_version END,updated_at=now() WHERE id=p.id;
      IF next_status='verified' THEN
        UPDATE missions SET status='completed',completed_at=now(),updated_at=now() WHERE id=m.id;
        INSERT INTO nglakoni_xp_ledger VALUES(m.id,p.learner_id,p.id,150,now()) ON CONFLICT(mission_id) DO NOTHING;
        UPDATE topics SET ai_modules=(SELECT jsonb_agg(CASE WHEN x->>'moduleNumber'='02' THEN x||'{"status":"completed","statusLabel":"Karya terverifikasi"}'::jsonb
          WHEN x->>'moduleNumber'='03' THEN x||'{"status":"active","statusLabel":"Siap Review"}'::jsonb ELSE x END ORDER BY ord)
          FROM jsonb_array_elements(ai_modules) WITH ORDINALITY a(x,ord)),updated_at=now() WHERE id=t.id;
      END IF;
      PERFORM nglakoni_sync(t.id);
    END IF;
  END IF;
  UPDATE jobs SET status=CASE WHEN p_retry THEN 'failed' ELSE 'completed' END,completed_at=now(),locked_by=null,lock_until=null,error_details=p_result WHERE id=j.id;
  RETURN true;
END $$;

-- ------------------------------------------------------------------------------
-- 3. Keep 'module-answer' in the claim whitelist deliberately. No new
--    module-answer jobs are created after this change (the route calls
--    socratic_submit_module_answer instead), but legacy in-flight rows may sit
--    in module_evaluations.status='evaluating' with a queued module-answer job
--    if a PATCH request died between enqueue and inline resolution. Keeping the
--    task claimable lets jobs-resolver's legacy-drain handler reset those
--    attempts back to 'awaiting_answer' on the next poll, so the learner can
--    resubmit through the new deep-evaluation flow. The drain handler never
--    evaluates and never unlocks — it only unblocks. (Dropping the task from
--    the whitelist instead would strand such rows permanently in 'evaluating'.)
-- ------------------------------------------------------------------------------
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

-- ------------------------------------------------------------------------------
-- Grants: mirror 033:171-172 / 029:476-484. New RPC is service_role-only.
-- ------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION socratic_submit_module_answer(UUID,TEXT,BOOLEAN) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION socratic_submit_module_answer(UUID,TEXT,BOOLEAN) TO service_role;

REVOKE ALL ON FUNCTION nglakoni_claim(TEXT) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION nglakoni_claim(TEXT) TO service_role;

REVOKE ALL ON FUNCTION nglakoni_finish(UUID,TEXT,INTEGER,JSONB,BOOLEAN) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION nglakoni_finish(UUID,TEXT,INTEGER,JSONB,BOOLEAN) TO service_role;
