-- ==============================================================================
-- ACTIVE RECALL PER SUBTOPIK
-- Migration: 045_active_recall_subtopic.sql
--
-- Melanjutkan 043_zen_quiz_module02_gate.sql:
--   1. recall_items.last_review_source (opsional, additive) untuk menandai
--      apakah kartu terakhir diperbarui lewat Kuis Zen Focus atau quick
--      Active Recall.
--   2. zen_quiz_finalize(+ p_subtopics JSONB DEFAULT '[]') — signature 9 arg.
--      Seluruh perilaku 043 dipertahankan (idempotensi attempt_id, update item,
--      recall_events, gate Modul 02, refleksi resmi, unlock Modul 03) dan
--      ditambah loop update/insert kartu subtopik (item_type='quiz_pack').
--   3. active_recall_review_finalize — update atomik satu kartu subtopik +
--      insert recall_events (attempt_id NULL) untuk quick Active Recall.
--
-- Non-destruktif terhadap data: hanya ADD COLUMN IF NOT EXISTS + DROP/CREATE
-- FUNCTION + GRANT. Tidak menyentuh 044_cleanup_metadata_reflection_placeholder.sql.
-- ==============================================================================
BEGIN;

ALTER TABLE recall_items
  ADD COLUMN IF NOT EXISTS last_review_source TEXT;

-- Signature berubah (8 -> 9 argumen). Drop signature lama agar tidak ada
-- overload ganda yang membuat pemanggilan 8 argumen ambigu.
DROP FUNCTION IF EXISTS zen_quiz_finalize(
  UUID, UUID, UUID, DOUBLE PRECISION, BOOLEAN, TEXT, TEXT, JSONB
);

CREATE OR REPLACE FUNCTION zen_quiz_finalize(
  p_learner_id UUID,
  p_topic_id UUID,
  p_attempt_id UUID,
  p_final_score DOUBLE PRECISION,
  p_passed BOOLEAN,
  p_feedback TEXT,
  p_reflection_notes TEXT,
  p_items JSONB,
  p_subtopics JSONB DEFAULT '[]'::jsonb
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

  sub_entry JSONB;
  sub_label TEXT;
  sub_hash TEXT;
  sub_card_id UUID;
  sub_prompt TEXT;
  sub_rubric TEXT;
  sub_stability DOUBLE PRECISION;
  sub_retention DOUBLE PRECISION;
  sub_status TEXT;
  sub_next_review TIMESTAMPTZ;
BEGIN
  IF p_learner_id IS NULL OR p_attempt_id IS NULL
     OR p_final_score IS NULL OR p_final_score < 0 OR p_final_score > 1 THEN
    RAISE EXCEPTION 'Invalid quiz finalize payload' USING ERRCODE = '23514';
  END IF;

  IF jsonb_typeof(COALESCE(p_items, '[]'::jsonb)) IS DISTINCT FROM 'array'
     OR jsonb_array_length(COALESCE(p_items, '[]'::jsonb)) = 0 THEN
    RAISE EXCEPTION 'Quiz items are required' USING ERRCODE = '23514';
  END IF;

  IF p_subtopics IS NOT NULL
     AND jsonb_typeof(p_subtopics) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Subtopic updates must be an array' USING ERRCODE = '23514';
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

  -- Idempotensi: retry attempt yang sama tidak boleh menggandakan event/refleksi
  -- maupun update kartu subtopik.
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

  -- Loop kartu Active Recall per subtopik (item_type='quiz_pack').
  FOR sub_entry IN
    SELECT value FROM jsonb_array_elements(COALESCE(p_subtopics, '[]'::jsonb))
  LOOP
    sub_label := NULLIF(btrim(COALESCE(sub_entry->>'subtopic', '')), '');
    IF sub_label IS NULL THEN
      CONTINUE;
    END IF;

    sub_hash := NULLIF(btrim(COALESCE(sub_entry->>'contentHash', '')), '');
    sub_stability := GREATEST(
      1.0,
      COALESCE((sub_entry->>'postStability')::DOUBLE PRECISION, 24.0)
    );
    sub_retention := LEAST(
      1.0,
      GREATEST(0.05, COALESCE((sub_entry->>'postRetention')::DOUBLE PRECISION, 0.45))
    );
    sub_status := CASE WHEN sub_retention >= 0.70 THEN 'mastered' ELSE 'fog' END;
    sub_next_review := COALESCE(
      NULLIF(sub_entry->>'nextReviewAt', '')::TIMESTAMPTZ,
      now_ts
    );
    sub_prompt := COALESCE(
      NULLIF(btrim(COALESCE(sub_entry->>'prompt', '')), ''),
      'Active Recall: ' || sub_label
    );
    sub_rubric := COALESCE(
      NULLIF(btrim(COALESCE(sub_entry->>'rubric', '')), ''),
      'Kartu Active Recall subtopik "' || sub_label ||
        '". Jelaskan konsep ini dengan bahasamu sendiri tanpa melihat catatan.'
    );

    sub_card_id := NULL;
    -- Prioritas 1: cocok via content_hash (deterministik, tidak ambigu).
    IF sub_hash IS NOT NULL THEN
      SELECT id INTO sub_card_id
        FROM recall_items
       WHERE learner_id = p_learner_id
         AND topic_id IS NOT DISTINCT FROM p_topic_id
         AND COALESCE(item_type, 'quiz_pack') = 'quiz_pack'
         AND content_hash = sub_hash
       FOR UPDATE
       LIMIT 1;
    END IF;
    -- Prioritas 2: fallback via lower(subtopic), hanya bila subtopik tidak kosong
    -- dan content_hash belum pernah cocok (hindari match data lama ambigu).
    IF sub_card_id IS NULL AND sub_label <> '' THEN
      SELECT id INTO sub_card_id
        FROM recall_items
       WHERE learner_id = p_learner_id
         AND topic_id IS NOT DISTINCT FROM p_topic_id
         AND COALESCE(item_type, 'quiz_pack') = 'quiz_pack'
         AND content_hash IS DISTINCT FROM sub_hash
         AND subtopic IS NOT NULL
         AND btrim(subtopic) <> ''
         AND lower(subtopic) = lower(sub_label)
       FOR UPDATE
       LIMIT 1;
    END IF;

    IF sub_card_id IS NOT NULL THEN
      UPDATE recall_items
         SET retention_estimate = sub_retention,
             stability_hours = sub_stability,
             status = sub_status,
             last_reviewed_at = now_ts,
             next_review_at = sub_next_review,
             last_review_source = 'zen_quiz',
             updated_at = now_ts
       WHERE id = sub_card_id AND learner_id = p_learner_id;
    ELSE
      BEGIN
        INSERT INTO recall_items (
          learner_id,
          topic_id,
          prompt,
          rubric,
          item_type,
          subtopic,
          content_hash,
          source_refs,
          retention_estimate,
          stability_hours,
          status,
          last_reviewed_at,
          next_review_at,
          last_review_source,
          created_at,
          updated_at
        ) VALUES (
          p_learner_id,
          p_topic_id,
          sub_prompt,
          sub_rubric,
          'quiz_pack',
          sub_label,
          sub_hash,
          '[]'::jsonb,
          sub_retention,
          sub_stability,
          sub_status,
          now_ts,
          sub_next_review,
          'zen_quiz',
          now_ts,
          now_ts
        );
      EXCEPTION WHEN unique_violation THEN
        -- Balapan dengan ensureSubtopicRecallCards: kartu sudah dibuat request lain.
        -- unique_violation hanya bisa berasal dari content_hash (index partial
        -- WHERE content_hash IS NOT NULL), jadi update via content_hash dulu.
        IF sub_hash IS NOT NULL THEN
          UPDATE recall_items
             SET retention_estimate = sub_retention,
                 stability_hours = sub_stability,
                 status = sub_status,
                 last_reviewed_at = now_ts,
                 next_review_at = sub_next_review,
                 last_review_source = 'zen_quiz',
                 updated_at = now_ts
           WHERE learner_id = p_learner_id
             AND topic_id IS NOT DISTINCT FROM p_topic_id
             AND COALESCE(item_type, 'quiz_pack') = 'quiz_pack'
             AND content_hash = sub_hash;
        ELSE
          -- Fallback defensif bila content_hash kosong: match lower(subtopic).
          UPDATE recall_items
             SET retention_estimate = sub_retention,
                 stability_hours = sub_stability,
                 status = sub_status,
                 last_reviewed_at = now_ts,
                 next_review_at = sub_next_review,
                 last_review_source = 'zen_quiz',
                 updated_at = now_ts
           WHERE learner_id = p_learner_id
             AND topic_id IS NOT DISTINCT FROM p_topic_id
             AND COALESCE(item_type, 'quiz_pack') = 'quiz_pack'
             AND subtopic IS NOT NULL
             AND btrim(subtopic) <> ''
             AND lower(subtopic) = lower(sub_label);
        END IF;
      END;
    END IF;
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
  UUID, UUID, UUID, DOUBLE PRECISION, BOOLEAN, TEXT, TEXT, JSONB, JSONB
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION zen_quiz_finalize(
  UUID, UUID, UUID, DOUBLE PRECISION, BOOLEAN, TEXT, TEXT, JSONB, JSONB
) TO service_role;

-- ------------------------------------------------------------------------------
-- Quick Active Recall per subtopik: update satu kartu quiz_pack + event.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION active_recall_review_finalize(
  p_learner_id UUID,
  p_recall_item_id UUID,
  p_score DOUBLE PRECISION,
  p_user_answer TEXT,
  p_feedback TEXT,
  p_pre_retention DOUBLE PRECISION,
  p_post_stability DOUBLE PRECISION,
  p_post_retention DOUBLE PRECISION,
  p_next_review_at TIMESTAMPTZ
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  now_ts TIMESTAMPTZ := NOW();
  card_row recall_items;
  safe_score DOUBLE PRECISION;
  safe_pre_retention DOUBLE PRECISION;
  safe_post_stability DOUBLE PRECISION;
  safe_post_retention DOUBLE PRECISION;
  safe_next_review TIMESTAMPTZ;
  card_status TEXT;
BEGIN
  IF p_learner_id IS NULL OR p_recall_item_id IS NULL THEN
    RAISE EXCEPTION 'Invalid active recall payload' USING ERRCODE = '23514';
  END IF;

  IF p_score IS NULL OR p_score < 0 OR p_score > 1 THEN
    RAISE EXCEPTION 'Invalid active recall score' USING ERRCODE = '23514';
  END IF;

  SELECT * INTO card_row
    FROM recall_items
   WHERE id = p_recall_item_id AND learner_id = p_learner_id
   FOR UPDATE;

  IF card_row.id IS NULL THEN
    RAISE EXCEPTION 'Recall card not found' USING ERRCODE = 'P0002';
  END IF;

  -- Bank soal (mcq/essay) tidak boleh di-update lewat jalur Active Recall.
  IF COALESCE(card_row.item_type, 'quiz_pack') <> 'quiz_pack' THEN
    RAISE EXCEPTION 'Recall item is not an Active Recall card' USING ERRCODE = '23514';
  END IF;

  safe_score := LEAST(1.0, GREATEST(0.0, p_score));
  safe_pre_retention := LEAST(1.0, GREATEST(0.0, COALESCE(p_pre_retention, 0.45)));
  safe_post_stability := GREATEST(1.0, COALESCE(p_post_stability, 24.0));
  safe_post_retention := LEAST(1.0, GREATEST(0.05, COALESCE(p_post_retention, safe_score)));
  safe_next_review := COALESCE(p_next_review_at, now_ts);
  card_status := CASE WHEN safe_score >= 0.70 THEN 'mastered' ELSE 'fog' END;

  UPDATE recall_items
     SET retention_estimate = safe_post_retention,
         stability_hours = safe_post_stability,
         status = card_status,
         last_reviewed_at = now_ts,
         next_review_at = safe_next_review,
         last_review_source = 'active_recall',
         updated_at = now_ts
   WHERE id = p_recall_item_id AND learner_id = p_learner_id;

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
    p_recall_item_id,
    p_learner_id,
    COALESCE(p_user_answer, ''),
    safe_score,
    COALESCE(p_feedback, ''),
    safe_pre_retention,
    safe_post_stability,
    'gateway',
    NULL,
    NULL,
    NULL,
    now_ts
  );

  RETURN jsonb_build_object(
    'ok', true,
    'itemId', p_recall_item_id,
    'postStability', safe_post_stability,
    'postRetention', safe_post_retention,
    'nextReviewAt', safe_next_review
  );
END;
$$;

REVOKE ALL ON FUNCTION active_recall_review_finalize(
  UUID, UUID, DOUBLE PRECISION, TEXT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TIMESTAMPTZ
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION active_recall_review_finalize(
  UUID, UUID, DOUBLE PRECISION, TEXT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TIMESTAMPTZ
) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
