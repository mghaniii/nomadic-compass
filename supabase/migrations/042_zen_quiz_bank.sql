-- ==============================================================================
-- ZEN FOCUS QUIZ: BANK SOAL & ATTEMPT TRACKING TANPA TABEL BARU
-- Migration: 042_zen_quiz_bank.sql
--
-- Tujuan:
--   1. Memakai recall_items yang sudah ada sebagai bank soal (1 baris = 1 soal)
--      tanpa membuat tabel baru. Baris lama (format paket kuis utuh di rubric)
--      tetap dikenali lewat item_type = 'quiz_pack' (default).
--   2. recall_events menyimpan hasil per soal per attempt (attempt_id,
--      chosen_index, is_correct) untuk statistik item & idempotensi.
--   3. Kunci jawaban tetap di server. Policy client yang sebelumnya memberi
--      akses penuh ke recall_items (termasuk rubric berisi kunci) dicabut;
--      seluruh akses aplikasi lewat server (service_role).
--   4. Finalisasi attempt (update retensi, event, refleksi, unlock Modul 03)
--      dilakukan atomik dalam satu RPC.
--
-- Non-destruktif: hanya ADD COLUMN / CREATE INDEX / CREATE FUNCTION + policy
-- tightening. Tidak ada tabel baru, tidak ada DROP data.
-- ==============================================================================
BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Kolom tambahan pada tabel existing
-- ------------------------------------------------------------------------------
ALTER TABLE recall_items
  ADD COLUMN IF NOT EXISTS item_type TEXT NOT NULL DEFAULT 'quiz_pack'
    CHECK (item_type IN ('quiz_pack', 'mcq', 'essay')),
  ADD COLUMN IF NOT EXISTS subtopic TEXT,
  ADD COLUMN IF NOT EXISTS content_hash TEXT,
  ADD COLUMN IF NOT EXISTS source_refs JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE recall_events
  ADD COLUMN IF NOT EXISTS attempt_id UUID,
  ADD COLUMN IF NOT EXISTS chosen_index INTEGER,
  ADD COLUMN IF NOT EXISTS is_correct BOOLEAN;

CREATE INDEX IF NOT EXISTS idx_recall_items_bank
  ON recall_items(learner_id, topic_id, item_type);

-- Cegah duplikat soal dalam satu topik milik learner yang sama.
CREATE UNIQUE INDEX IF NOT EXISTS idx_recall_items_content_hash_unique
  ON recall_items(
    learner_id,
    COALESCE(topic_id, '00000000-0000-0000-0000-000000000000'::uuid),
    content_hash
  )
  WHERE content_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_recall_events_attempt
  ON recall_events(learner_id, attempt_id)
  WHERE attempt_id IS NOT NULL;

-- ------------------------------------------------------------------------------
-- 2. Kunci jawaban hanya boleh dibaca server.
--    Sebelumnya policy "FOR ALL" membuat client dengan JWT learner bisa
--    membaca recall_items.rubric (termasuk correctIndex) langsung via anon key.
--    Tidak ada policy pengganti: service_role bypass RLS untuk akses server.
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Learners can manage own recall items" ON recall_items;

-- ------------------------------------------------------------------------------
-- 3. Finalisasi attempt kuis secara atomik + idempotent per attempt_id.
--    Otoritas tetap di server: RPC hanya mengeksekusi hasil yang sudah dihitung
--    server (nilai per item dikirim oleh route setelah verifikasi ownership).
-- ------------------------------------------------------------------------------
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
  END IF;

  -- Idempotensi: retry attempt yang sama tidak boleh menggandakan event/refleksi.
  IF EXISTS (
    SELECT 1 FROM recall_events
     WHERE learner_id = p_learner_id AND attempt_id = p_attempt_id
  ) THEN
    RETURN jsonb_build_object('finalized', true, 'idempotent', true, 'attemptId', p_attempt_id);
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

  -- Refleksi esai (hanya bila route mengirim catatan bertag Zen Focus Quiz).
  IF p_reflection_notes IS NOT NULL AND length(trim(p_reflection_notes)) > 0 THEN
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

  -- Unlock Modul 03 hanya bila lulus.
  IF p_passed AND p_topic_id IS NOT NULL THEN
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
    'attemptId', p_attempt_id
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
