-- Migration 038: Socratic Record Turn for Learner & WhatsApp Outbox Notification
-- Menutup kebocoran evaluasi Modul 02 di jalur WhatsApp webhook dengan RPC atomik
-- dan mengirimkan notifikasi kelulusan via transactional outbox.

BEGIN;

-- 1. RPC socratic_record_turn_learner (Khusus jalur server-side / WhatsApp webhook)
CREATE OR REPLACE FUNCTION socratic_record_turn_learner(
  p_learner UUID,
  p_topic_id UUID,
  p_expected_version INTEGER,
  p_message TEXT,
  p_persona TEXT,
  p_dialogue_history JSONB,
  p_quick_result JSONB,
  p_enqueue_deep BOOLEAN DEFAULT false,
  p_source TEXT DEFAULT 'whatsapp_socratic_flow'
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  topic_record topics;
  evaluation module_evaluations;
  module_record JSONB;
  content_digest TEXT;
  next_version INTEGER;
  job_uuid UUID;
  deep_status TEXT;
BEGIN
  IF p_learner IS NULL THEN
    RAISE EXCEPTION 'Verified learner required' USING ERRCODE = '42501';
  END IF;

  IF p_expected_version < 0 THEN
    RAISE EXCEPTION 'Invalid dialogue version' USING ERRCODE = '23514';
  END IF;

  IF length(trim(coalesce(p_message, ''))) NOT BETWEEN 1 AND 1500 THEN
    RAISE EXCEPTION 'Invalid message' USING ERRCODE = '23514';
  END IF;

  IF p_persona NOT IN ('sokratis', 'santai', 'sarkas', 'lecture') THEN
    RAISE EXCEPTION 'Invalid persona' USING ERRCODE = '23514';
  END IF;

  IF jsonb_typeof(p_dialogue_history) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_dialogue_history) > 24
     OR jsonb_typeof(p_quick_result) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Invalid dialogue payload' USING ERRCODE = '23514';
  END IF;

  SELECT * INTO topic_record FROM topics
  WHERE id = p_topic_id AND learner_id = p_learner
  FOR UPDATE;

  IF topic_record.id IS NULL THEN
    RAISE EXCEPTION 'Topic not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT value INTO module_record
  FROM jsonb_array_elements(
    CASE WHEN jsonb_typeof(topic_record.ai_modules) = 'array'
      THEN topic_record.ai_modules ELSE '[]'::jsonb END
  )
  WHERE value->>'moduleNumber' = '01'
  LIMIT 1;

  content_digest := nglakoni_module_hash(topic_record);
  IF module_record IS NULL OR content_digest IS NULL THEN
    RAISE EXCEPTION 'Module 01 is not initialized' USING ERRCODE = '23514';
  END IF;

  SELECT * INTO evaluation
  FROM module_evaluations
  WHERE topic_id = topic_record.id AND learner_id = p_learner AND content_hash = content_digest
  ORDER BY created_at DESC, id DESC
  LIMIT 1
  FOR UPDATE;

  IF evaluation.id IS NULL THEN
    IF p_expected_version <> 0 THEN
      RAISE EXCEPTION 'Stale dialogue version' USING ERRCODE = '40001';
    END IF;

    INSERT INTO module_evaluations (
      learner_id, topic_id, module_id, content_hash, status, question, result
    ) VALUES (
      p_learner, topic_record.id, module_record->>'id', content_digest,
      'awaiting_answer', p_quick_result->>'question', '{}'::jsonb
    ) RETURNING * INTO evaluation;
  ELSIF evaluation.dialogue_version <> p_expected_version THEN
    RAISE EXCEPTION 'Stale dialogue version' USING ERRCODE = '40001';
  END IF;

  next_version := evaluation.dialogue_version + 1;
  deep_status := CASE
    WHEN p_enqueue_deep THEN 'queued'
    WHEN coalesce((p_quick_result->>'completionCandidate')::boolean, false) THEN 'disabled'
    ELSE 'idle'
  END;

  UPDATE module_evaluations
  SET answer = p_message,
      question = coalesce(p_quick_result->>'question', question),
      feedback = p_quick_result->>'feedback',
      status = CASE
                 WHEN status = 'passed' THEN 'passed'
                 WHEN p_enqueue_deep THEN 'evaluating'
                 ELSE 'awaiting_answer'
               END,
      result = p_quick_result || jsonb_build_object(
        'dialogue_history', p_dialogue_history,
        'active_persona', p_persona,
        'source', p_source
      ),
      dialogue_version = next_version,
      deep_evaluation_status = deep_status,
      updated_at = now()
  WHERE id = evaluation.id
  RETURNING * INTO evaluation;

  IF p_enqueue_deep THEN
    INSERT INTO jobs (queue_name, task_type, payload, status, max_attempts, idempotency_key)
    VALUES (
      'nglakoni',
      'socratic-deep-evaluation',
      jsonb_build_object('attemptId', evaluation.id, 'dialogueVersion', next_version),
      'queued',
      3,
      'socratic-deep:' || evaluation.id || ':' || next_version
    )
    ON CONFLICT (idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING
    RETURNING id INTO job_uuid;

    IF job_uuid IS NULL THEN
      SELECT id INTO job_uuid FROM jobs
      WHERE idempotency_key = 'socratic-deep:' || evaluation.id || ':' || next_version;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'attemptId', evaluation.id,
    'dialogueVersion', next_version,
    'evaluationStatus', deep_status,
    'jobId', job_uuid,
    'isCompleted', evaluation.status = 'passed'
  );
END;
$$;

-- 2. Update socratic_finish_evaluation dengan Transactional Outbox untuk WhatsApp
CREATE OR REPLACE FUNCTION socratic_finish_evaluation(
  p_job UUID,
  p_worker TEXT,
  p_lease INTEGER,
  p_result JSONB,
  p_retry BOOLEAN DEFAULT false
) RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  job_record jobs;
  evaluation module_evaluations;
  topic_record topics;
  passed BOOLEAN;
  result_status TEXT;
  learner_phone TEXT;
BEGIN
  SELECT * INTO job_record FROM jobs
  WHERE id = p_job AND queue_name = 'nglakoni' AND task_type = 'socratic-deep-evaluation'
  FOR UPDATE;

  IF job_record.id IS NULL
     OR job_record.status <> 'processing'
     OR job_record.locked_by IS DISTINCT FROM p_worker
     OR job_record.attempts <> p_lease
     OR job_record.lock_until < now() THEN
    RETURN false;
  END IF;

  SELECT * INTO evaluation FROM module_evaluations
  WHERE id = (job_record.payload->>'attemptId')::uuid
  FOR UPDATE;

  IF evaluation.id IS NULL THEN
    UPDATE jobs SET status = 'failed', failed_at = now(), locked_by = NULL, lock_until = NULL,
      error_details = '{"status":"failed","feedback":"Evaluation record missing"}'::jsonb,
      updated_at = now()
    WHERE id = job_record.id;
    RETURN true;
  END IF;

  IF p_retry AND job_record.attempts < job_record.max_attempts THEN
    UPDATE jobs SET status = 'retry',
      run_at = now() + make_interval(secs => power(2, job_record.attempts)::int * 10),
      locked_by = NULL, lock_until = NULL, error_details = p_result, updated_at = now()
    WHERE id = job_record.id;

    IF evaluation.dialogue_version = (job_record.payload->>'dialogueVersion')::int THEN
      UPDATE module_evaluations SET deep_evaluation_status = 'queued', updated_at = now()
      WHERE id = evaluation.id;
    END IF;
    RETURN true;
  END IF;

  IF evaluation.dialogue_version IS DISTINCT FROM (job_record.payload->>'dialogueVersion')::int THEN
    UPDATE jobs SET status = 'completed', completed_at = now(), locked_by = NULL, lock_until = NULL,
      error_details = '{"status":"stale_ignored"}'::jsonb, updated_at = now()
    WHERE id = job_record.id;
    RETURN true;
  END IF;

  SELECT * INTO topic_record FROM topics WHERE id = evaluation.topic_id FOR UPDATE;
  IF topic_record.id IS NULL OR evaluation.content_hash IS DISTINCT FROM nglakoni_module_hash(topic_record) THEN
    UPDATE module_evaluations SET deep_evaluation_status = 'inconclusive', deep_result = p_result, updated_at = now()
    WHERE id = evaluation.id;
    UPDATE jobs SET status = 'completed', completed_at = now(), locked_by = NULL, lock_until = NULL,
      error_details = '{"status":"content_changed"}'::jsonb, updated_at = now()
    WHERE id = job_record.id;
    RETURN true;
  END IF;

  result_status := CASE
    WHEN p_result->>'status' IN ('inconclusive', 'failed') THEN p_result->>'status'
    ELSE 'completed'
  END;

  passed := result_status = 'completed'
    AND coalesce((evaluation.result->>'completionCandidate')::boolean, false)
    AND coalesce((p_result->>'score')::numeric >= 0.70, false)
    AND coalesce((p_result->>'confidence')::numeric >= 0.70, false)
    AND coalesce((p_result->>'critical_misconception')::boolean = false, false);

  UPDATE module_evaluations
  SET status = CASE WHEN passed THEN 'passed' ELSE 'awaiting_answer' END,
      feedback = coalesce(p_result->>'feedback', feedback),
      deep_result = p_result,
      deep_evaluated_version = (job_record.payload->>'dialogueVersion')::int,
      deep_evaluation_status = result_status,
      updated_at = now()
  WHERE id = evaluation.id;

  IF passed THEN
    UPDATE topics SET ai_modules = (
      SELECT jsonb_agg(
        CASE WHEN item->>'id' = evaluation.module_id
          THEN item || '{"status":"completed","statusLabel":"Lulus evaluasi Hermes"}'::jsonb
        WHEN item->>'moduleNumber' = '02'
          THEN item || '{"status":"active","statusLabel":"Siap Praktik"}'::jsonb
        ELSE item END
        ORDER BY ordinal
      )
      FROM jsonb_array_elements(ai_modules) WITH ORDINALITY entries(item, ordinal)
    ), updated_at = now()
    WHERE id = topic_record.id;

    PERFORM nglakoni_sync(topic_record.id);

    -- Transactional Outbox Notification jika pembelajar memiliki nomor WhatsApp terverifikasi
    SELECT phone_number INTO learner_phone
    FROM whatsapp_identities
    WHERE learner_id = evaluation.learner_id
    ORDER BY verified_at DESC
    LIMIT 1;

    IF learner_phone IS NOT NULL THEN
      INSERT INTO outbox_events (
        event_type,
        aggregate_type,
        aggregate_id,
        destination,
        payload,
        status
      ) VALUES (
        'socratic_module_unlocked',
        'module_evaluation',
        evaluation.id,
        'whatsapp',
        jsonb_build_object(
          'to', learner_phone,
          'text', '🎉 *Selamat! Evaluasi Mendalam Hermes Lulus!*' || E'\n\n' ||
                  'Pamong Hermes telah menuntaskan validasi nalar Anda untuk topik *' || coalesce(topic_record.title, 'Topik Pembelajaran') || '*.' || E'\n\n' ||
                  '🔓 *Modul 02 (Aksi Nyata Proyek) Kini Terbuka!*' || E'\n' ||
                  'Silakan akses Workspace web Anda atau ketik *#proyek* di WhatsApp untuk memulai aksi nyata.'
        ),
        'pending'
      );
    END IF;
  END IF;

  UPDATE jobs SET status = 'completed', completed_at = now(), locked_by = NULL, lock_until = NULL,
    error_details = p_result, updated_at = now()
  WHERE id = job_record.id;

  RETURN true;
END;
$$;

-- 3. Grants dan Izin Eksekusi
REVOKE ALL ON FUNCTION socratic_record_turn_learner(UUID, UUID, INTEGER, TEXT, TEXT, JSONB, JSONB, BOOLEAN, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION socratic_record_turn_learner(UUID, UUID, INTEGER, TEXT, TEXT, JSONB, JSONB, BOOLEAN, TEXT) TO service_role;

REVOKE ALL ON FUNCTION socratic_finish_evaluation(UUID, TEXT, INTEGER, JSONB, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION socratic_finish_evaluation(UUID, TEXT, INTEGER, JSONB, BOOLEAN) TO service_role;

COMMIT;
