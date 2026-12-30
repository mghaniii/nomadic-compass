-- Bersihkan deal yatim sisa hard-delete topik lama (sebelum commit 5a24011).
-- Topik sudah terhapus -> missions.topic_id menjadi NULL (FK ON DELETE SET NULL),
-- tetapi deal masih menempel ke mission tersebut dan muncul di Kanban.
--
-- Hanya menghapus deal misi belajar Nglakoni (nglakoni_physical_proof) yang
-- tidak punya topik dan tidak punya catatan kategori misi manual.
-- Deal manual (mission_id NULL) dan misi manual ([Kategori: ...]) tidak disentuh.
DELETE FROM deals d
USING missions m
WHERE d.mission_id = m.id
  AND m.mission_type = 'nglakoni_physical_proof'
  AND m.topic_id IS NULL
  AND (d.notes IS NULL OR d.notes NOT LIKE '%[Kategori:%');
