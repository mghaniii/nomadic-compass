-- ==============================================================================
-- 🧭 NOMADIC COMPASS: DAILY COMPASS QUOTES — Quote Harian Berbasis Kondisi
-- Migration: 040_daily_compass_quotes.sql
-- Description:
--   Menyimpan satu quote Cakrawala Batin per learner per hari. Sebelumnya kartu
--   dashboard membaca baris reflections terakhir — yang ditulis ulang setiap
--   giliran chat — sehingga quote berubah setiap pesan dan menampilkan komentar
--   AI, bukan renungan pengguna. Tabel ini menahan generasi ke maks 1× sehari
--   lewat UNIQUE (learner_id, quote_date).
--
--   trigger_event ('morning_slot' | 'friction_streak') disimpan untuk kalibrasi
--   ambang sinyal negatif beberapa minggu ke depan.
-- ==============================================================================

BEGIN;

-- 1. Tabel daily_compass_quotes
CREATE TABLE IF NOT EXISTS daily_compass_quotes (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  learner_id UUID NOT NULL REFERENCES learners(id) ON DELETE CASCADE,
  quote_date DATE NOT NULL,
  quote TEXT NOT NULL,
  attribution TEXT NOT NULL,
  theme TEXT NOT NULL,                                  -- 'fresh' | 'stuck' | 'lelah' | 'overwhelmed'
  trigger_event TEXT,                                   -- 'morning_slot' | 'friction_streak'
  provider TEXT,                                        -- nama provider AI | 'daily-quote-fallback'
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Penegak maks 1 quote baru per hari (anti-flapping, level database)
CREATE UNIQUE INDEX IF NOT EXISTS idx_daily_quotes_learner_date
  ON daily_compass_quotes (learner_id, quote_date);

-- 3. RLS gaya migration 025: learner hanya bisa membaca barisnya sendiri.
--    Penulisan hanya dari API route dengan service role (supabaseAdmin),
--    yang melewati RLS — tidak ada policy INSERT untuk client anon/auth.
ALTER TABLE daily_compass_quotes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Learners can view own daily compass quotes" ON daily_compass_quotes;
CREATE POLICY "Learners can view own daily compass quotes"
  ON daily_compass_quotes FOR SELECT
  USING (learner_id = current_learner_id());

COMMIT;
