-- ==============================================================================
-- 🧭 NOMADIC COMPASS: CIRCADIAN PLANS — Penyimpanan Rutinitas & Rekomendasi AI
-- Migration: 039_circadian_plans.sql
-- Description:
--   Menyimpan input rutinitas harian (template, kegiatan, durasi mikro, target
--   tidur) beserta snapshot rekomendasi AI Hermes (slot belajar + health guards)
--   dalam satu baris. Hanya satu plan aktif per learner; RPC upsert_circadian_plan
--   menjaga invariant tersebut secara atomik.
--
--   Catatan penting: kolom dnd_start_time di tabel learners TIDAK ditimpa. Sumber
--   tunggal DND tetap form Settings; scheduler nanti membaca kedua sumber dan
--   mengambil jam tenang yang paling ketat.
-- ==============================================================================

BEGIN;

-- 1. Tabel circadian_plans
CREATE TABLE IF NOT EXISTS circadian_plans (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  learner_id UUID NOT NULL REFERENCES learners(id) ON DELETE CASCADE,
  is_active BOOLEAN NOT NULL DEFAULT false,
  template TEXT NOT NULL,
  activities JSONB NOT NULL DEFAULT '[]',              -- [{name, start, end}]
  micro_duration_minutes INT NOT NULL DEFAULT 15,
  sleep_target TIME NOT NULL DEFAULT '22:00:00',
  recommended_slots JSONB NOT NULL DEFAULT '[]',       -- [{label, start, end}]
  health_guards JSONB NOT NULL DEFAULT '[]',           -- [{time, label}]
  provider_used TEXT,                                   -- 'nous-hermes-gateway' | 'circadian-planner-local'
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Hanya satu plan aktif per learner + daftar plan per learner
CREATE UNIQUE INDEX IF NOT EXISTS idx_circadian_plans_active
  ON circadian_plans (learner_id) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_circadian_plans_learner
  ON circadian_plans (learner_id);

-- 3. updated_at otomatis (fungsi bersama dari migration 001)
DROP TRIGGER IF EXISTS set_updated_at ON circadian_plans;
CREATE TRIGGER set_updated_at BEFORE UPDATE ON circadian_plans
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 4. RPC upsert_circadian_plan (jalur server-side: API route / worker)
--    Menonaktifkan plan aktif lama lalu menyisipkan plan baru sebagai aktif
--    dalam satu transaksi, sehingga race condition tidak bisa meninggalkan
--    dua plan aktif sekaligus.
CREATE OR REPLACE FUNCTION upsert_circadian_plan(
  p_learner UUID,
  p_template TEXT,
  p_activities JSONB,
  p_micro_duration_minutes INT,
  p_sleep_target TEXT,
  p_recommended_slots JSONB,
  p_health_guards JSONB,
  p_provider_used TEXT DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sleep TIME;
  v_plan_id UUID;
BEGIN
  IF p_learner IS NULL THEN
    RAISE EXCEPTION 'Verified learner required' USING ERRCODE = '42501';
  END IF;

  IF length(trim(coalesce(p_template, ''))) NOT BETWEEN 1 AND 60 THEN
    RAISE EXCEPTION 'Invalid template' USING ERRCODE = '23514';
  END IF;

  IF jsonb_typeof(p_activities) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_activities) > 10 THEN
    RAISE EXCEPTION 'Invalid activities payload' USING ERRCODE = '23514';
  END IF;

  IF p_micro_duration_minutes NOT BETWEEN 5 AND 90 THEN
    RAISE EXCEPTION 'Invalid micro duration' USING ERRCODE = '23514';
  END IF;

  BEGIN
    v_sleep := p_sleep_target::TIME;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'Invalid sleep target (expected HH:MM)' USING ERRCODE = '23514';
  END;

  IF jsonb_typeof(p_recommended_slots) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_recommended_slots) > 4 THEN
    RAISE EXCEPTION 'Invalid recommended slots' USING ERRCODE = '23514';
  END IF;

  IF jsonb_typeof(p_health_guards) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Invalid health guards' USING ERRCODE = '23514';
  END IF;

  -- Nonaktifkan plan aktif lama milik learner ini
  UPDATE circadian_plans SET is_active = false
  WHERE learner_id = p_learner AND is_active = true;

  INSERT INTO circadian_plans (
    learner_id, is_active, template, activities,
    micro_duration_minutes, sleep_target,
    recommended_slots, health_guards, provider_used
  ) VALUES (
    p_learner, true, p_template, p_activities,
    p_micro_duration_minutes, v_sleep,
    p_recommended_slots, p_health_guards, p_provider_used
  ) RETURNING id INTO v_plan_id;

  RETURN v_plan_id;
END;
$$;

-- 5. Batasi eksekusi RPC ke service_role (API routes berjalan dengan admin client)
REVOKE EXECUTE ON FUNCTION upsert_circadian_plan(
  UUID, TEXT, JSONB, INT, TEXT, JSONB, JSONB, TEXT
) FROM PUBLIC, anon, authenticated;

COMMIT;
