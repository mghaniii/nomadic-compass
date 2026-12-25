-- ==============================================================================
-- ZEN FOCUS QUIZ: GATE MODUL 02 (NGLAKONI) + REFLEKSI RESMI
-- Migration: 043_zen_quiz_module02_gate.sql
--
-- Melanjutkan 042_zen_quiz_bank.sql:
--   1. Modul 03 (Ngroso) hanya boleh disahkan (completed) bila Modul 02
--      (Nglakoni) sudah terverifikasi untuk topik tersebut.
--   2. Attempt yang belum memenuhi gate (atau latihan/fallback) tetap
--      menyimpan progres item & recall_events, tetapi tidak menulis baris
--      reflections dan tidak mengubah topics.ai_modules.
--   3. Jawaban esai attempt latihan tetap tersimpan pada recall_events.
--
-- Non-destruktif: CREATE OR REPLACE FUNCTION + GRANT saja.
-- ==============================================================================
BEGIN;

CREATE OR REPLACE FUNCTION zen_quiz_finalize(
  p_learner_id UUID,
  p_topic_id UUID,
  p_attempt_id UUID,
  p_final_score DOUBLE PRECISION,
  p_passed BOOLEAN,
  p_feedback TEXT,
  p_reflection_notes TEXT,
  p_items JSONB
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  item JSONB;
  item_uuid UUID;
  chosen_idx INTEGER;
  correct_flag BOOLEAN;
  item_score DOUBLE PRECISION;
  pre_retention DOUBLE PRECISION;
  post_stability DOUBLE PRECISION;
  post_retention DOUBLE PRECISION;
  item_status TEXT;
  next_review TIMESTAMPTZ;
  now_ts TIMESTAMPTZ := NOW();
  topic_row topics;
  nglakoni_verified BOOLEAN := false;
  official_passed BOOLEAN := false;
BEGIN
  IF p_learner_id IS NULL OR p_attempt_id IS NULL
     OR p_final_score IS NULL OR p_final_score < 0 OR p_final_score > 1 THEN
    RAISE EXCEPTION 'Invalid quiz finalize payload' USING ERRCODE = '23514';
  END IF;

  IF jsonb_typeof(COALESCE(p_items, '[]'::jsonb)) IS DISTINCT FROM 'array'
     OR jsonb_array_length(COALESCE(p_items, '[]'::jsonb)) = 0 THEN
    RAISE EXCEPTION 'Quiz items are required' USING ERRCODE = '23514';
  END IF;

  -- Topic harus milik learner yang sama.
  IF p_topic_id IS NOT NULL THEN
    SELECT * INTO topic_row
      FROM topics
     WHERE id = p_topic_id AND learner_id = p_learner_id
     FOR UPDATE;
    IF topic_row.id IS NULL THEN
      RAISE EXCEPTION 'Topic not found' USING ERRCODE = 'P0002';
    END IF;

    -- Gate Modul 02 (Nglakoni): misi selesai atau bukti karya terverifikasi.
    SELECT (
      EXISTS (
        SELECT 1 FROM missions m
         WHERE m.topic_id = p_topic_id
           AND m.learner_id = p_learner_id
           AND m.status = 'completed'
      )
      OR EXISTS (
        SELECT 1
          FROM missions m
          JOIN proof_attempts p ON p.mission_id = m.id
         WHERE m.topic_id = p_topic_id
           AND m.learner_id = p_learner_id
           AND p.learner_id = p_learner_id
           AND p.status = 'verified'
           AND p.verifier_version = 'nglakoni-v1'
      )
    ) INTO nglakoni_verified;
  END IF;

  official_passed := COALESCE(p_passed, false) AND nglakoni_verified;

  -- Idempotensi: retry attempt yang sama tidak boleh menggandakan event/refleksi.
  IF EXISTS (
    SELECT 1 FROM recall_events
     WHERE learner_id = p_learner_id AND attempt_id = p_attempt_id
  ) THEN
    RETURN jsonb_build_object(
      'finalized', true,
      'idempotent', true,
      'attemptId', p_attempt_id,
      'nglakoniVerified', nglakoni_verified,
      'officialPassed', official_passed,
      'practiceOnly', NOT official_passed
    );
  END IF;

  FOR item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    item_uuid := (item->>'itemId')::uuid;
    IF item_uuid IS NULL THEN
      RAISE EXCEPTION 'Invalid quiz item id' USING ERRCODE = '23514';
    END IF;

    -- Ownership check: item harus milik learner.
    PERFORM 1 FROM recall_items
      WHERE id = item_uuid AND learner_id = p_learner_id
      FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Recall item not found' USING ERRCODE = 'P0002';
    END IF;

    chosen_idx := CASE
      WHEN item ? 'chosenIndex' AND (item->>'chosenIndex') ~ '^\d+$'
        THEN (item->>'chosenIndex')::INTEGER
      ELSE NULL
    END;
    correct_flag := CASE
      WHEN item ? 'isCorrect' AND (item->>'isCorrect') IN ('true', 'false')
        THEN (item->>'isCorrect')::BOOLEAN
      ELSE NULL
    END;

    item_score := LEAST(1.0, GREATEST(0.0, COALESCE((item->>'score')::DOUBLE PRECISION, 0.0)));
    pre_retention := LEAST(1.0, GREATEST(0.0, COALESCE((item->>'preRetention')::DOUBLE PRECISION, 0.45)));
    post_stability := GREATEST(1.0, COALESCE((item->>'postStability')::DOUBLE PRECISION, 24.0));
    post_retention := LEAST(1.0, GREATEST(0.05, COALESCE((item->>'postRetention')::DOUBLE PRECISION, item_score)));
    item_status := CASE WHEN item_score >= 0.70 THEN 'mastered' ELSE 'fog' END;
    next_review := now_ts + make_interval(secs => (post_stability * 3600)::DOUBLE PRECISION);

    UPDATE recall_items
       SET retention_estimate = post_retention,
           stability_hours = post_stability,
           status = item_status,
           last_reviewed_at = now_ts,
           next_review_at = next_review,
           updated_at = now_ts
     WHERE id = item_uuid AND learner_id = p_learner_id;

    INSERT INTO recall_events (
      recall_item_id,
      learner_id,
      user_answer,
      score,
      feedback,
      pre_retention,
      post_stability,
      evaluated_by_provider,
      attempt_id,
      chosen_index,
      is_correct,
      created_at
    ) VALUES (
      item_uuid,
      p_learner_id,
      COALESCE(item->>'userAnswer', ''),
      item_score,
      COALESCE(item->>'feedback', ''),
      pre_retention,
      post_stability,
      COALESCE(item->>'provider', 'gateway'),
      p_attempt_id,
      chosen_idx,
      correct_flag,
      now_ts
    );
  END LOOP;

  -- Refleksi esai hanya untuk attempt resmi lulus (Modul 02 terverifikasi).
  -- Attempt latihan/gagal tidak boleh menambah baris reflections karena baris
  -- tersebut dipakai sebagai syarat pada alur Nglakoni.
  IF official_passed
     AND p_reflection_notes IS NOT NULL
     AND length(trim(p_reflection_notes)) > 0 THEN
    INSERT INTO reflections (
      learner_id,
      topic_id,
      reflection_notes,
      confidence_rating,
      difficulty_rating,
      energy_level
    ) VALUES (
      p_learner_id,
      p_topic_id,
      p_reflection_notes,
      GREATEST(1, LEAST(5, ROUND(p_final_score * 5)::INT)),
      3,
      4
    );
  END IF;

  -- Sahkan Modul 03 hanya bila lulus resmi (sudah termasuk gate Modul 02).
  IF official_passed AND p_topic_id IS NOT NULL THEN
    UPDATE topics
       SET ai_modules = (
         SELECT COALESCE(jsonb_agg(
           CASE WHEN entry.value->>'moduleNumber' = '03'
             THEN entry.value || '{"status":"completed","statusLabel":"Selesai & Tervalidasi"}'::jsonb
             ELSE entry.value
           END
           ORDER BY entry.ordinality
         ), '[]'::jsonb)
         FROM jsonb_array_elements(COALESCE(topic_row.ai_modules, '[]'::jsonb))
           WITH ORDINALITY AS entry(value, ordinality)
       ),
       updated_at = now_ts
     WHERE id = p_topic_id AND learner_id = p_learner_id;
  END IF;

  RETURN jsonb_build_object(
    'finalized', true,
    'idempotent', false,
    'attemptId', p_attempt_id,
    'nglakoniVerified', nglakoni_verified,
    'officialPassed', official_passed,
    'practiceOnly', NOT official_passed
  );
END;
$$;

REVOKE ALL ON FUNCTION zen_quiz_finalize(
  UUID, UUID, UUID, DOUBLE PRECISION, BOOLEAN, TEXT, TEXT, JSONB
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION zen_quiz_finalize(
  UUID, UUID, UUID, DOUBLE PRECISION, BOOLEAN, TEXT, TEXT, JSONB
) TO service_role;

COMMIT;
