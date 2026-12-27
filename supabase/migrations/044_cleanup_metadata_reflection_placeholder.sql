-- ==============================================================================
-- 044_cleanup_metadata_reflection_placeholder.sql
--
-- Menghapus baris refleksi palsu yang dulu dibuat otomatis oleh
-- healTopicProgressSync saat Modul 01 lulus tanpa refleksi pembelajar:
--   '[Refleksi Metadata] Refleksi materi dan persiapan eksekusi karya fisik.'
--
-- Baris itu dihitung sebagai tahap 02 padahal bukan refleksi yang ditulis
-- pembelajar. Kini tahap 02 hanya terpenuhi oleh refleksi asli.
-- ==============================================================================
BEGIN;

DELETE FROM reflections
WHERE reflection_notes = '[Refleksi Metadata] Refleksi materi dan persiapan eksekusi karya fisik.';

COMMIT;
