CREATE TABLE IF NOT EXISTS contemplation_quotes (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  quote TEXT NOT NULL,                     -- "Bumi ini luas, kamu tidak sendirian. Belajar adalah perjalanan pribadi, bukan ajang kompetisi media sosial."
  sub_quote TEXT,                          -- "Kebermaknaan pemahaman tidak pernah ditentukan oleh kecepatan orang lain, melainkan kedalaman hadirmu..."
  category TEXT NOT NULL DEFAULT 'detox_ego' CHECK (category IN ('detox_ego', 'fokus', 'resiliensi', 'sirkadian', 'sokratis')),
  target_emotion TEXT CHECK (target_emotion IN ('Lelah', 'Overwhelmed', 'Stuck', 'Tenang')), -- Jika null, kutipan berlaku universal
  author_or_source TEXT DEFAULT 'Catatan Peziarah Pengetahuan',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- 1. Index untuk pencarian super cepat
CREATE INDEX IF NOT EXISTS idx_contemplation_quotes_emotion 
ON contemplation_quotes(target_emotion, is_active);

-- 2. Izin baca (RLS) untuk pengguna web
ALTER TABLE contemplation_quotes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow read access to active contemplation quotes"
  ON contemplation_quotes FOR SELECT
  USING (is_active = true);

-- 3. Kurasi Data Awal (Seed Baseline Quotes)
INSERT INTO contemplation_quotes (target_emotion, category, quote, sub_quote, author_or_source)
VALUES
  (
    'Stuck',
    'sokratis',
    'Kebuntuan nalar bukanlah kegagalan; itu adalah tanda bahwa peta lamamu sudah habis, dan pikiranmu sedang bersiap membentuk pemahaman baru yang lebih mendalam.',
    'Dekomposisi masalah besar menjadi bagian-bagian kecil yang dapat diuji satu per satu tanpa terburu-buru.',
    'Catatan Peziarah Pengetahuan • Ruang Hening'
  ),
  (
    'Lelah',
    'sirkadian',
    'Berhenti sejenak bukanlah kekalahan; itu adalah cara otak menganyam pemahaman menjadi kebijaksanaan sejati.',
    'Tutup layar gawai, tatap horizon kejauhan, biarkan Default Mode Network merapikan ingatanmu.',
    'Catatan Peziarah Pengetahuan • Ruang Hening'
  ),
  (
    'Overwhelmed',
    'fokus',
    'Tutup sepuluh tab yang berisik. Fokuslah pada satu hembusan nafas dan satu baris penalaran yang ada di hadapanmu saat ini.',
    'Kebermaknaan pemahaman tidak ditentukan oleh kecepatan orang lain, melainkan kedalaman hadirmu.',
    'Catatan Peziarah Pengetahuan • Ruang Hening'
  ),
  (
    'Tenang',
    'detox_ego',
    'Bumi ini luas, kamu tidak sendirian. Belajar adalah perjalanan pribadi menemukan pijakan diri, bukan ajang kompetisi media sosial.',
    'Pertahankan ketenangan batin ini untuk meresapi intisari konsep secara utuh dan berkesadaran.',
    'Catatan Peziarah Pengetahuan • Ruang Hening'
  )
ON CONFLICT DO NOTHING;
