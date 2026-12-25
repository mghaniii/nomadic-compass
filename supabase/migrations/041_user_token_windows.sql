-- ==============================================================================
-- KUOTA TOKEN PER-LEARNER (RONDE 1: CHAT SOKRATIS)
--
-- Tujuan: membatasi pemakaian AI per pembelajar per JENDELA 12 JAM WIB:
--   Jendela 1: 00:00 – 11:59 WIB
--   Jendela 2: 12:00 – 23:59 WIB
-- Kuota direset otomatis pada 00:00 dan 12:00 WIB, BUKAN tengah malam UTC.
--
-- Penegakan ada di AiGateway (src/lib/ai/user-quota.ts): reserve SEBELUM
-- panggilan provider, settle SESUDAHnya dengan token aktual (delta boleh
-- negatif = pengembalian). QuotaGuard provider-level yang lama tetap berjalan
-- sebagai pengaman biaya — lapisan ini hanya per-learner.
--
-- Keamanan: SEMUA akses aplikasi lewat RPC SECURITY DEFINER di bawah dengan
-- pola REVOKE/GRANT yang sama dengan nglakoni_reserve_quota (028). Tanpa
-- REVOKE dari PUBLIC/anon/authenticated, RPC pengurang kuota bisa dipanggil
-- dari sisi klien untuk menghabiskan kuota pengguna lain.
--
-- Zona waktu: window_start wajib menunjuk ke instan WIB yang benar. Ekspresi
-- naive harus dibungkus AT TIME ZONE 'Asia/Jakarta' di luarnya — kalau tidak,
-- saat dimasukkan ke kolom TIMESTAMPTZ Postgres menafsirkannya ulang di
-- timezone sesi (UTC pada Supabase) dan reset bergeser 7 jam.
-- ==============================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS user_token_windows (
  learner_id   UUID        NOT NULL REFERENCES learners(id) ON DELETE CASCADE,
  window_start TIMESTAMPTZ NOT NULL,
  tokens_used  INTEGER     NOT NULL DEFAULT 0,
  requests     INTEGER     NOT NULL DEFAULT 0,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (learner_id, window_start)
);

ALTER TABLE user_token_windows ENABLE ROW LEVEL SECURITY;
-- Sengaja tanpa policy: anon/authenticated tidak membaca/menulis apa pun.
-- Hanya service_role (yang bypass RLS) yang mengakses tabel ini.

-- =============================================================================
-- Kunci jendela saat ini (00:00 atau 12:00 WIB sebagai TIMESTAMPTZ).
-- =============================================================================
CREATE OR REPLACE FUNCTION user_token_window_start() RETURNS TIMESTAMPTZ
LANGUAGE sql STABLE AS $$
  SELECT ((date_trunc('day', (NOW() AT TIME ZONE 'Asia/Jakarta'))
            + CASE WHEN EXTRACT(HOUR FROM (NOW() AT TIME ZONE 'Asia/Jakarta')) >= 12
                   THEN INTERVAL '12 hours' ELSE INTERVAL '0 hours' END)
          AT TIME ZONE 'Asia/Jakarta')
$$;

-- =============================================================================
-- Reservasi atomik: pesan token dari jendela saat ini.
-- False ketika melampaui p_limit atau input tidak valid. Upsert ini mengunci
-- baris (row-level lock) sehingga request bersamaan tetap aman — pola yang
-- sama dengan nglakoni_reserve_quota.
-- Catatan: request yang reserve di 11:59 lalu selesai di 12:01 direkonsiliasi
-- (adjust) ke jendela LAMA; kemiringan maksimum satu request, disengaja.
-- =============================================================================
CREATE OR REPLACE FUNCTION consume_user_tokens(p_learner_id UUID, p_tokens INTEGER, p_limit INTEGER)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE used INTEGER;
BEGIN
  IF p_limit <= 0 OR p_tokens <= 0 OR p_learner_id IS NULL THEN RETURN false; END IF;
  INSERT INTO user_token_windows (learner_id, window_start, tokens_used, requests)
  VALUES (p_learner_id, user_token_window_start(), p_tokens, 1)
  ON CONFLICT (learner_id, window_start) DO UPDATE
    SET tokens_used = user_token_windows.tokens_used + p_tokens,
        requests    = user_token_windows.requests + 1,
        updated_at  = NOW()
  WHERE user_token_windows.tokens_used + p_tokens <= p_limit
  RETURNING tokens_used INTO used;
  RETURN used IS NOT NULL;
END $$;

-- =============================================================================
-- Rekonsiliasi estimasi vs aktual setelah respons (delta boleh negatif =
-- pengembalian). settle ke jendela saat ini; lihat catatan di atas.
-- =============================================================================
CREATE OR REPLACE FUNCTION adjust_user_tokens(p_learner_id UUID, p_tokens INTEGER)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF p_learner_id IS NULL OR p_tokens = 0 THEN RETURN false; END IF;
  UPDATE user_token_windows
     SET tokens_used = GREATEST(0, tokens_used + p_tokens), updated_at = NOW()
   WHERE learner_id = p_learner_id AND window_start = user_token_window_start();
  RETURN FOUND;
END $$;

-- =============================================================================
-- Baca kuota learner di jendela saat ini (untuk sisa kuota & waktu reset).
-- =============================================================================
CREATE OR REPLACE FUNCTION get_user_token_usage(p_learner_id UUID)
RETURNS TABLE(tokens_used INTEGER, requests INTEGER, window_start TIMESTAMPTZ)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT t.tokens_used, t.requests, t.window_start
    FROM user_token_windows t
   WHERE t.learner_id = p_learner_id
     AND t.window_start = user_token_window_start();
$$;

REVOKE ALL ON FUNCTION user_token_window_start(), consume_user_tokens(UUID,INTEGER,INTEGER),
  adjust_user_tokens(UUID,INTEGER), get_user_token_usage(UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION user_token_window_start(), consume_user_tokens(UUID,INTEGER,INTEGER),
  adjust_user_tokens(UUID,INTEGER), get_user_token_usage(UUID) TO service_role;

COMMIT;
