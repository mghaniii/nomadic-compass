-- =============================================================================
-- Nomadic Compass Phase 1: durable Socratic deep evaluation
-- Next.js records the fast turn and enqueues work atomically. Only the worker
-- may finalize a pass and unlock Module 02.
-- =============================================================================

BEGIN;

ALTER TABLE module_evaluations
  ADD COLUMN IF NOT EXISTS dialogue_version INTEGER NOT NULL DEFAULT 0 CHECK (dialogue_version >= 0),
  ADD COLUMN IF NOT EXISTS deep_evaluated_version INTEGER NOT NULL DEFAULT 0 CHECK (deep_evaluated_version >= 0),
  ADD COLUMN IF NOT EXISTS deep_evaluation_status TEXT NOT NULL DEFAULT 'idle'
    CHECK (deep_evaluation_status IN ('idle','queued','processing','completed','inconclusive','failed','disabled')),
  ADD COLUMN IF NOT EXISTS deep_result JSONB;

ALTER TABLE jobs ADD COLUMN IF NOT EXISTS idempotency_key TEXT;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS hermes_run_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS jobs_idempotency_key_unique
  ON jobs(idempotency_key) WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS jobs_socratic_deep_claim
  ON jobs(queue_name, task_type, status, run_at, lock_until);

CREATE TABLE IF NOT EXISTS worker_heartbeats (
  worker_kind TEXT PRIMARY KEY,
  worker_id TEXT NOT NULL,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);

ALTER TABLE worker_heartbeats ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON worker_heartbeats FROM PUBLIC, anon, authenticated;
GRANT ALL ON worker_heartbeats TO service_role;

CREATE OR REPLACE FUNCTION socratic_record_turn(
  p_user UUID,
  p_topic_id UUID,
  p_expected_version INTEGER,
  p_message TEXT,
  p_persona TEXT,
  p_dialogue_history JSONB,
  p_quick_result JSONB,
  p_enqueue_deep BOOLEAN DEFAULT false
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public
AS $$
DECLARE
  learner UUID;
  role_name TEXT;
  topic_record topics;
  evaluation module_evaluations;
  module_record JSONB;
  content_digest TEXT;
  next_version INTEGER;
  job_uuid UUID;
  deep_status TEXT;
BEGIN
  SELECT learner_id INTO learner
  FROM learner_auth_links
  WHERE auth_user_id=p_user AND revoked_at IS NULL
  ORDER BY verified_at DESC
  LIMIT 1;

  SELECT account_role::text INTO role_name FROM profiles WHERE user_id=p_user;
  IF learner IS NULL OR role_name IS NULL THEN
    RAISE EXCEPTION 'Verified learner required' USING ERRCODE='42501';
  END IF;
  IF role_name='viewer' THEN
    RAISE EXCEPTION 'Read-only account' USING ERRCODE='42501';
  END IF;
  IF p_expected_version < 0 THEN
    RAISE EXCEPTION 'Invalid dialogue version' USING ERRCODE='23514';
  END IF;
  IF length(trim(coalesce(p_message,''))) NOT BETWEEN 1 AND 1500 THEN
    RAISE EXCEPTION 'Invalid message' USING ERRCODE='23514';
  END IF;
  IF p_persona NOT IN ('sokratis','santai','sarkas','lecture') THEN
    RAISE EXCEPTION 'Invalid persona' USING ERRCODE='23514';
  END IF;
  IF jsonb_typeof(p_dialogue_history) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_dialogue_history) > 24
     OR jsonb_typeof(p_quick_result) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Invalid dialogue payload' USING ERRCODE='23514';
  END IF;

  SELECT * INTO topic_record FROM topics
  WHERE id=p_topic_id AND learner_id=learner
  FOR UPDATE;
  IF topic_record.id IS NULL THEN
    RAISE EXCEPTION 'Topic not found' USING ERRCODE='P0002';
  END IF;

  SELECT value INTO module_record
  FROM jsonb_array_elements(
    CASE WHEN jsonb_typeof(topic_record.ai_modules)='array'
      THEN topic_record.ai_modules ELSE '[]'::jsonb END
  )
  WHERE value->>'moduleNumber'='01'
  LIMIT 1;
  content_digest := nglakoni_module_hash(topic_record);
  IF module_record IS NULL OR content_digest IS NULL THEN
    RAISE EXCEPTION 'Module 01 is not initialized' USING ERRCODE='23514';
  END IF;

  SELECT * INTO evaluation
  FROM module_evaluations
  WHERE topic_id=topic_record.id AND learner_id=learner AND content_hash=content_digest
  ORDER BY created_at DESC, id DESC
  LIMIT 1
  FOR UPDATE;

  IF evaluation.id IS NULL THEN
    IF p_expected_version <> 0 THEN
      RAISE EXCEPTION 'Stale dialogue version' USING ERRCODE='40001';
    END IF;
    INSERT INTO module_evaluations(
      learner_id, topic_id, module_id, content_hash, status, question, result
    ) VALUES (
      learner, topic_record.id, module_record->>'id', content_digest,
      'awaiting_answer', p_quick_result->>'question', '{}'::jsonb
    ) RETURNING * INTO evaluation;
  ELSIF evaluation.dialogue_version <> p_expected_version THEN
    RAISE EXCEPTION 'Stale dialogue version' USING ERRCODE='40001';
  END IF;

  next_version := evaluation.dialogue_version + 1;
  deep_status := CASE
    WHEN p_enqueue_deep THEN 'queued'
    WHEN coalesce((p_quick_result->>'completionCandidate')::boolean, false) THEN 'disabled'
    ELSE 'idle'
  END;

  UPDATE module_evaluations
  SET answer=p_message,
      question=coalesce(p_quick_result->>'question',question),
      feedback=p_quick_result->>'feedback',
      status=CASE WHEN status='passed' THEN 'passed'
                  WHEN p_enqueue_deep THEN 'evaluating'
                  ELSE 'awaiting_answer' END,
      result=p_quick_result || jsonb_build_object(
        'dialogue_history', p_dialogue_history,
        'active_persona', p_persona,
        'source', 'web_socratic_flow'
      ),
      dialogue_version=next_version,
      deep_evaluation_status=deep_status,
      updated_at=now()
  WHERE id=evaluation.id
  RETURNING * INTO evaluation;

  IF p_enqueue_deep THEN
    INSERT INTO jobs(queue_name,task_type,payload,status,max_attempts,idempotency_key)
    VALUES(
      'nglakoni',
      'socratic-deep-evaluation',
      jsonb_build_object('attemptId',evaluation.id,'dialogueVersion',next_version),
      'queued',
      3,
      'socratic-deep:'||evaluation.id||':'||next_version
    )
    ON CONFLICT (idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING
    RETURNING id INTO job_uuid;

    IF job_uuid IS NULL THEN
      SELECT id INTO job_uuid FROM jobs
      WHERE idempotency_key='socratic-deep:'||evaluation.id||':'||next_version;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'attemptId',evaluation.id,
    'dialogueVersion',next_version,
    'evaluationStatus',deep_status,
    'jobId',job_uuid,
    'isCompleted',evaluation.status='passed'
  );
END;
$$;

CREATE OR REPLACE FUNCTION socratic_finish_evaluation(
  p_job UUID,
  p_worker TEXT,
  p_lease INTEGER,
  p_result JSONB,
  p_retry BOOLEAN DEFAULT false
) RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public
AS $$
DECLARE
  job_record jobs;
  evaluation module_evaluations;
  topic_record topics;
  passed BOOLEAN;
  result_status TEXT;
BEGIN
  SELECT * INTO job_record FROM jobs
  WHERE id=p_job AND queue_name='nglakoni' AND task_type='socratic-deep-evaluation'
  FOR UPDATE;

  IF job_record.id IS NULL
     OR job_record.status<>'processing'
     OR job_record.locked_by IS DISTINCT FROM p_worker
     OR job_record.attempts<>p_lease
     OR job_record.lock_until<now() THEN
    RETURN false;
  END IF;

  SELECT * INTO evaluation FROM module_evaluations
  WHERE id=(job_record.payload->>'attemptId')::uuid
  FOR UPDATE;
  IF evaluation.id IS NULL THEN
    UPDATE jobs SET status='failed',failed_at=now(),locked_by=NULL,lock_until=NULL,
      error_details='{"status":"failed","feedback":"Evaluation record missing"}'::jsonb,
      updated_at=now()
    WHERE id=job_record.id;
    RETURN true;
  END IF;

  IF p_retry AND job_record.attempts < job_record.max_attempts THEN
    UPDATE jobs SET status='retry',
      run_at=now()+make_interval(secs=>power(2,job_record.attempts)::int*10),
      locked_by=NULL,lock_until=NULL,error_details=p_result,updated_at=now()
    WHERE id=job_record.id;
    IF evaluation.dialogue_version=(job_record.payload->>'dialogueVersion')::int THEN
      UPDATE module_evaluations SET deep_evaluation_status='queued',updated_at=now()
      WHERE id=evaluation.id;
    END IF;
    RETURN true;
  END IF;

  IF evaluation.dialogue_version IS DISTINCT FROM (job_record.payload->>'dialogueVersion')::int THEN
    UPDATE jobs SET status='completed',completed_at=now(),locked_by=NULL,lock_until=NULL,
      error_details='{"status":"stale_ignored"}'::jsonb,updated_at=now()
    WHERE id=job_record.id;
    RETURN true;
  END IF;

  SELECT * INTO topic_record FROM topics WHERE id=evaluation.topic_id FOR UPDATE;
  IF topic_record.id IS NULL OR evaluation.content_hash IS DISTINCT FROM nglakoni_module_hash(topic_record) THEN
    UPDATE module_evaluations SET deep_evaluation_status='inconclusive',deep_result=p_result,updated_at=now()
    WHERE id=evaluation.id;
    UPDATE jobs SET status='completed',completed_at=now(),locked_by=NULL,lock_until=NULL,
      error_details='{"status":"content_changed"}'::jsonb,updated_at=now()
    WHERE id=job_record.id;
    RETURN true;
  END IF;

  result_status := CASE
    WHEN p_result->>'status' IN ('inconclusive','failed') THEN p_result->>'status'
    ELSE 'completed'
  END;
  passed := result_status='completed'
    AND coalesce((evaluation.result->>'completionCandidate')::boolean,false)
    AND coalesce((p_result->>'score')::numeric>=0.70,false)
    AND coalesce((p_result->>'confidence')::numeric>=0.70,false)
    AND coalesce((p_result->>'critical_misconception')::boolean=false,false);

  UPDATE module_evaluations
  SET status=CASE WHEN passed THEN 'passed' ELSE 'awaiting_answer' END,
      feedback=coalesce(p_result->>'feedback',feedback),
      deep_result=p_result,
      deep_evaluated_version=(job_record.payload->>'dialogueVersion')::int,
      deep_evaluation_status=result_status,
      updated_at=now()
  WHERE id=evaluation.id;

  IF passed THEN
    UPDATE topics SET ai_modules=(
      SELECT jsonb_agg(
        CASE WHEN item->>'id'=evaluation.module_id
          THEN item||'{"status":"completed","statusLabel":"Lulus evaluasi Hermes"}'::jsonb
        WHEN item->>'moduleNumber'='02'
          THEN item||'{"status":"active","statusLabel":"Siap Praktik"}'::jsonb
        ELSE item END
        ORDER BY ordinal
      )
      FROM jsonb_array_elements(ai_modules) WITH ORDINALITY entries(item,ordinal)
    ),updated_at=now()
    WHERE id=topic_record.id;
    PERFORM nglakoni_sync(topic_record.id);
  END IF;

  UPDATE jobs SET status='completed',completed_at=now(),locked_by=NULL,lock_until=NULL,
    error_details=p_result,updated_at=now()
  WHERE id=job_record.id;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION hermes_nous_claim(
  p_worker TEXT,
  p_lock_seconds INTEGER DEFAULT 300
) RETURNS SETOF jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public
AS $$
BEGIN
  IF length(trim(coalesce(p_worker,''))) NOT BETWEEN 1 AND 200
     OR p_lock_seconds NOT BETWEEN 60 AND 900 THEN
    RAISE EXCEPTION 'Invalid Hermes bridge claim parameters' USING ERRCODE='23514';
  END IF;

  RETURN QUERY
  WITH candidate AS (
    SELECT id
    FROM jobs
    WHERE queue_name='nglakoni'
      AND task_type='socratic-deep-evaluation'
      AND run_at<=now()
      AND (status IN ('queued','retry') OR (status='processing' AND lock_until<now()))
    ORDER BY run_at,created_at,id
    LIMIT 1
    FOR UPDATE SKIP LOCKED
  )
  UPDATE jobs j
  SET status='processing',locked_by=p_worker,
      lock_until=now()+make_interval(secs=>p_lock_seconds),
      attempts=attempts+1,updated_at=now()
  FROM candidate c
  WHERE j.id=c.id
  RETURNING j.*;
END;
$$;

CREATE OR REPLACE FUNCTION socratic_attach_run(
  p_job UUID,
  p_worker TEXT,
  p_run_id TEXT,
  p_lease INTEGER
) RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public
AS $$
DECLARE attached TEXT;
BEGIN
  IF p_run_id IS NULL OR length(trim(p_run_id)) NOT BETWEEN 1 AND 255 THEN
    RAISE EXCEPTION 'Invalid Hermes run id' USING ERRCODE='23514';
  END IF;
  UPDATE jobs
  SET hermes_run_id=coalesce(hermes_run_id,p_run_id),updated_at=now()
  WHERE id=p_job AND queue_name='nglakoni' AND task_type='socratic-deep-evaluation'
    AND status='processing' AND locked_by=p_worker AND attempts=p_lease
    AND lock_until>now() AND (hermes_run_id IS NULL OR hermes_run_id=p_run_id)
  RETURNING hermes_run_id INTO attached;
  RETURN attached=p_run_id;
END;
$$;

CREATE OR REPLACE FUNCTION socratic_renew_lease(
  p_job UUID,
  p_worker TEXT,
  p_lease INTEGER,
  p_lock_seconds INTEGER DEFAULT 300
) RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public
AS $$
BEGIN
  IF p_lock_seconds NOT BETWEEN 60 AND 900 THEN
    RAISE EXCEPTION 'Invalid Hermes lease duration' USING ERRCODE='23514';
  END IF;
  UPDATE jobs
  SET lock_until=now()+make_interval(secs=>p_lock_seconds),updated_at=now()
  WHERE id=p_job AND queue_name='nglakoni' AND task_type='socratic-deep-evaluation'
    AND status='processing' AND locked_by=p_worker AND attempts=p_lease
    AND lock_until>now();
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION hermes_worker_heartbeat(
  p_worker_id TEXT,
  p_metadata JSONB DEFAULT '{}'::jsonb
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public
AS $$
BEGIN
  IF length(trim(coalesce(p_worker_id,''))) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'Invalid worker id' USING ERRCODE='23514';
  END IF;
  INSERT INTO worker_heartbeats(worker_kind,worker_id,last_seen_at,metadata)
  VALUES('nglakoni',p_worker_id,now(),coalesce(p_metadata,'{}'::jsonb))
  ON CONFLICT(worker_kind) DO UPDATE
    SET worker_id=excluded.worker_id,last_seen_at=excluded.last_seen_at,metadata=excluded.metadata;
END;
$$;

CREATE OR REPLACE FUNCTION hermes_nous_heartbeat(
  p_worker_id TEXT,
  p_metadata JSONB DEFAULT '{}'::jsonb
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public
AS $$
BEGIN
  IF length(trim(coalesce(p_worker_id,''))) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'Invalid Hermes worker id' USING ERRCODE='23514';
  END IF;
  INSERT INTO worker_heartbeats(worker_kind,worker_id,last_seen_at,metadata)
  VALUES('hermes-nous',p_worker_id,now(),coalesce(p_metadata,'{}'::jsonb))
  ON CONFLICT(worker_kind) DO UPDATE
    SET worker_id=excluded.worker_id,last_seen_at=excluded.last_seen_at,metadata=excluded.metadata;
END;
$$;

CREATE OR REPLACE FUNCTION socratic_status(
  p_user UUID,
  p_topic_id UUID
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public
AS $$
DECLARE
  learner UUID;
  topic_record topics;
  evaluation module_evaluations;
  heartbeat TIMESTAMPTZ;
  pending_count INTEGER;
  processing_count INTEGER;
  failed_count INTEGER;
BEGIN
  SELECT learner_id INTO learner FROM learner_auth_links
  WHERE auth_user_id=p_user AND revoked_at IS NULL
  ORDER BY verified_at DESC LIMIT 1;
  IF learner IS NULL THEN
    RAISE EXCEPTION 'Verified learner required' USING ERRCODE='42501';
  END IF;
  SELECT * INTO topic_record FROM topics WHERE id=p_topic_id AND learner_id=learner;
  IF topic_record.id IS NULL THEN
    RAISE EXCEPTION 'Topic not found' USING ERRCODE='P0002';
  END IF;
  SELECT * INTO evaluation FROM module_evaluations
  WHERE topic_id=topic_record.id AND learner_id=learner
    AND content_hash=nglakoni_module_hash(topic_record)
  ORDER BY created_at DESC,id DESC LIMIT 1;
  SELECT last_seen_at INTO heartbeat FROM worker_heartbeats WHERE worker_kind='hermes-nous';

  IF evaluation.id IS NULL THEN
    pending_count:=0; processing_count:=0; failed_count:=0;
  ELSE
    SELECT
      count(*) FILTER (WHERE status IN ('queued','retry')),
      count(*) FILTER (WHERE status='processing'),
      count(*) FILTER (WHERE status='failed')
    INTO pending_count,processing_count,failed_count
    FROM jobs
    WHERE task_type='socratic-deep-evaluation'
      AND payload->>'attemptId'=evaluation.id::text;
  END IF;

  RETURN jsonb_build_object(
    'evaluationStatus',CASE
      WHEN evaluation.status='passed' THEN 'passed'
      WHEN evaluation.deep_evaluation_status='completed' THEN 'awaiting_answer'
      ELSE coalesce(evaluation.deep_evaluation_status,'idle') END,
    'dialogueVersion',coalesce(evaluation.dialogue_version,0),
    'lastHeartbeatAt',heartbeat,
    'pendingJobs',coalesce(pending_count,0),
    'processingJobs',coalesce(processing_count,0),
    'failedJobs',coalesce(failed_count,0)
  );
END;
$$;

REVOKE ALL ON FUNCTION socratic_record_turn(UUID,UUID,INTEGER,TEXT,TEXT,JSONB,JSONB,BOOLEAN),
  socratic_finish_evaluation(UUID,TEXT,INTEGER,JSONB,BOOLEAN),
  hermes_worker_heartbeat(TEXT,JSONB),hermes_nous_claim(TEXT,INTEGER),
  socratic_attach_run(UUID,TEXT,TEXT,INTEGER),socratic_renew_lease(UUID,TEXT,INTEGER,INTEGER),
  hermes_nous_heartbeat(TEXT,JSONB),socratic_status(UUID,UUID)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION socratic_record_turn(UUID,UUID,INTEGER,TEXT,TEXT,JSONB,JSONB,BOOLEAN),
  socratic_finish_evaluation(UUID,TEXT,INTEGER,JSONB,BOOLEAN),
  hermes_worker_heartbeat(TEXT,JSONB),hermes_nous_claim(TEXT,INTEGER),
  socratic_attach_run(UUID,TEXT,TEXT,INTEGER),socratic_renew_lease(UUID,TEXT,INTEGER,INTEGER),
  hermes_nous_heartbeat(TEXT,JSONB),socratic_status(UUID,UUID)
  TO service_role;

COMMIT;
