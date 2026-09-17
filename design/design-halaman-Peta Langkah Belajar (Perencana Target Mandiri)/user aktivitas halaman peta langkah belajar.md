### 🔄 1\. Alur Aktivitas Pengguna (_User Activity Flow_) 5 Tahap

```
[ 1. Ingestion / Pemotongan Modul ] ──► [ 2. Aktivasi Target Sprint ]
                                                    │
                                                    ▼
[ 4. Unlock Recall &amp; Verification ] ◄── [ 3. Eksekusi Langkah Aktif ]
             │
             ▼
[ 5. Rotasi Backlog &amp; Progress Realtime ]

```

#### **Tahap 1: Ingestion &amp; AI Module Chunking ("Minta AI Potong Modul")** [cite: 149, 160, 232]

1. Pengguna memasukkan topik belajar, menempelkan silabus, atau mengunggah PDF dokumen di kotak masukan utama [cite: 149, 232].
2. Pengguna memilih mode pemotongan: `[ 📄 Unggah PDF/Silabus ]`, `[ 🔗 Teks / URL ]`, atau `[ 🎙️ Direct Lecture ]`, lalu menekan tombol `[ ✂️ Potong Modul via AI ]` [cite: 149, 232].
3. Backend FastAPI Agent Hermes memproses teks/PDF, memecahnya menjadi _Knowledge Nuggets_, dan menyusun peta urutan modul mikro [cite: 148, 151, 232].

#### **Tahap 2: Navigasi Target Utama Aktif ("Sprint #04")** [cite: 232]

1. Modul hasil pemotongan AI otomatis masuk ke area **Target Utama Aktif** (Kartu Sprint) [cite: 232].
2. Pengguna melihat ringkasan target:

- **Badge Status &amp; Level:** `Active Goal` | `Tingkat Menengah` | `Estimasi 8-12 Jam` [cite: 232].
- **Indikator Progres:** Bar persentase utama (contoh: `80%` — 3 dari 5 milestone selesai) [cite: 232].
- **Aksi Pintas:** Tombol `[ 💬 Chat WA Sokratis ]` untuk sinkronisasi ke WhatsApp dan `[ 🎴 Cetak Kartu ]` [cite: 232].

#### **Tahap 3: Eksekusi Langkah Aktif pada Modul Mikro (** **Active Milestone Execution** **)** [cite: 232]

Di dalam area Sprint, modul diurutkan secara vertikal berdasarkan status keterikatan (_dependencies_) [cite: 232]:

1. **Modul 01 (Status: Selesai 100% 🟢):** Menampilkan centang hijau dan tautan `[ 📖 Lihat Catatan Mindful ]` [cite: 232].
2. **Modul 02 (Status: Langkah Aktif Saat Ini 🟡):**

- Menampilkan **Ring Progress Circular** (contoh: `60% Level 2`) dan estimasi waktu fokus (`45 Menit`) [cite: 232].
- **Daftar Checkbox Tugas:** Pengguna mencentang sub-tugas yang telah dikerjakan (contoh: `[x] Buat Dockerfile`, `[ ] Jalankan docker-compose up`) [cite: 232].
- **Aksi Interaktif:** Pengguna dapat menekan tombol `[ 🎙️ Jawab Suara (Groq Whisper) ]` untuk memberikan konfirmasi verbal (&lt;300ms) atau `[ 🚀 Lanjut Workspace ]` [cite: 146, 232].

#### **Tahap 4: Penjelakan / Pembukaan Akses Modul Terkunci (** **Gated Lock Sequence** **)** [cite: 148, 232]

1. **Modul 03 (Status: Terkunci 🔒):** Modul kuis _Active Recall &amp; Memory Fog Test_ terkunci secara otomatis [cite: 148, 232].
2. Modul ini baru akan terbuka (_unlocked_) secara otomatis jika bukti fisik proyek di Modul 02 terverifikasi atau mendapatkan respon `200 OK` via WhatsApp Gateway [cite: 148, 232].

#### **Tahap 5: Manajemen Antrian Target Belajar (** **Backlog Cards** **)** [cite: 232]

1. Di bagian bawah, terdapat grid kartu **Target Belajar Berikutnya (Backlog)** [cite: 232].
2. Pengguna dapat melihat daftar kurikulum yang siap diaktifkan (contoh: _Optimasi Vector RAG Supabase_, _Arsitektur Multi-Provider LLM Gateway_) [cite: 153, 232].
3. Pengguna menekan tombol `[ Mulai Sekarang ]` pada kartu backlog untuk memindahkannya ke _Target Utama Aktif_ [cite: 232].

---

### 🎨 2\. Rincian Komponen UI Frontend (Next.js App Router &amp; Tailwind CSS)

Berdasarkan `ui learningpath.png`, susun komponen dalam berkas `src/components/learning-path/learning-path-view.tsx` [cite: 232]:

1. **Header Bar &amp; Indicator (Top Section):**

- Title Heading: _"Kurikulum &amp; Peta Langkah Belajar"_ \+ Subtitle Metodologi Nglakoni [cite: 147, 232].
- Pill Badges: `2 Target Aktif` dan status sinkronisasi `Sync via WA 🟢` [cite: 232].

2. **Ingestion Widget Card ("Minta AI Potong Modul Belajar Baru"):**

- Textarea input prompt / paste silabus [cite: 232].
- Action buttons: `Unggah PDF / Silabus`, `Teks / URL`, `Direct Lecture`, dan tombol pemicu utama `Potong Modul via AI` (Indigo/Slate Accent) [cite: 149, 232].
- Chip inspirasi cepat: `Dasar Pemrograman Rust`, `Optimasi SQL Indexing`, `System Design Redis Cache` [cite: 232].

3. **Active Sprint Card ("TARGET UTAMA AKTIF"):**

- Kartu kontainer utama dengan border aksen hijau/amber [cite: 232].
- Progress Bar &amp; Persentase Penyelesaian [cite: 232].
- List item bertingkat (Completed, Active Focus dengan Checkbox &amp; Circular Progress Ring, dan Locked Item dengan teks prasyarat) [cite: 232].

4. **Backlog Grid Section ("TARGET BELAJAR BERIKUTNYA"):**

- Responsive 3-Column Grid memuat kartu-kartu topik yang tersimpan di Supabase [cite: 146, 232].

5. **Footer Quote Banner:**

- Banner kutipan filosofi Nglakoni: _"Ilmu itu laksana binatang buruan — Pemahaman mendalam tidak lahir dari menimbun bacaan, melainkan dari mengeksekusi aksi nyata."_ [cite: 147, 232]
