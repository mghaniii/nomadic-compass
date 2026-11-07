Tentu! Berikut adalah **Rencana Detail Technical & Functional Specification** untuk **Module Detail (Completed State) Workspace** dalam arsitektur _Slide-over Drawer_ (`WorkspaceDrawer.tsx`).

Rencana ini disusun secara sistematis agar bisa langsung Anda gunakan sebagai bahan diskusi atau dipasangkan langsung ke **AI Vibe Coding** (seperti Cursor, Claude Code, V0, atau Copilot).

---

# 🚀 Rencana Detail: Module Detail (Completed State) Workspace

## 1. Konsep & Arsitektur Komponen (React / Next.js 14)

Komponen ini tidak dibuat sebagai halaman terpisah, melainkan sebagai **Kondisi UI (_UI State_)** di dalam komponen `WorkspaceDrawer.tsx` saat properti `status === 'VERIFIED_COMPLETED'`.

```tsx
// Struktur Hirarki Komponen di Next.js
components/
└── workspace/
    ├── WorkspaceDrawer.tsx            // Parent Container (Slide-over Sheet)
    ├── WorkspaceActiveState.tsx       // UI saat modul sedang dikerjakan (In Progress)
    └── WorkspaceCompletedState.tsx    // UI saat modul SUDAH TUNTAS (Completed State)
```

---

## 2. Struktur Visual & Komponen UI (Layar Completed State)

Saat pengguna mengeklik modul yang berstatus **Tuntas 🟢**, `WorkspaceCompletedState.tsx` akan merender komponen-komponen berikut:

### 🏆 A. Celebration Hero Banner (Header Atas)

- **Visual:** Card transparan _glassmorphism_ dengan _border gradient_ hijau lembut.
- **Elemen UI:**
  - **Status Badge:** `🟢 TUNTAS & TERVERIFIKASI` (Progress Ring 100%).
  - **Headline:** _"🎉 Misi Aksi Nyata Berhasil Diselesaikan!"_
  - **Pencairan XP:** Badge khusus `+150 XP Nglakoni Dicairkan 🌟`.
  - **Tombol Navigasi Utama:** `[ 🚀 Lanjut ke Modul Berikutnya ]` _(otomatis beralih ke modul berikutnya tanpa menutup drawer)_.

---

### 📚 B. Kolom Kiri (65% Width): Historical Step Breakdown

Menampilkan rekam jejak langkah belajar yang semuanya sudah berstatus **Centang Hijau 🟢**:

1. **Step 1 (Teori Sokratis):**
   - Badge: `🟢 Selesai`
   - Ringkasan: Materi microlearning & konsep dasar yang telah dipahami.
2. **Step 2 (Diskusi/Kuis WA Hermes):**
   - Badge: `🟢 Selesai`
   - **Log Percakapan Ringkas:** Menampilkan kutipan ringkas pertanyaan Sokratis dari Hermes & jawaban terverifikasi pengguna.
3. **Step 3 (Aksi Fisik Nglakoni):**
   - Badge: `🟢 Terverifikasi Vision AI`
   - Menampilkan tanggal penyelesaian & bukti eksekusi.

---

### 📸 C. Kolom Kanan (35% Width): Verified Proof & Retention Gauge

1. **Card Galeri Bukti Fisik (_Verified Proof Preview_):**
   - **Preview Foto:** Menampilkan _thumbnail_ foto sketsa kertas/screenshot terminal VPS yang diunggah pengguna.
   - **Stempel Verifikasi:** Badge `🟢 VERIFIED BY VISION AI & HERMES WA`.
   - **Hasil Rubrik:** Nilai kesesuaian visual (contoh: _Skor Rubrik: 95/100_).
   - **Tautan Galeri:** Tombol `[ 🖼️ Lihat di Wall of Action ]`.

2. **Card Kebugaran Ingatan (_Memory Retention Refreshed_):**
   - **Gauge Retention:** Lingkaran indikator ingatan naik menjadi `100% 🟢 (Kondisi Maksimal)`.
   - **Pembersihan Memory Fog:** Notifikasi `🌫️ Memory Fog Berhasil Dibersihkan`.
   - **Penjadwalan Spaced Repetition:** Keterangan waktu ulasan WhatsApp berikutnya (contoh: _"Review WA berikutnya: 3 Hari Lagi"_).

---

## 3. Skema Data & Payload Supabase (Backend State)

Saat modul berstatus `VERIFIED_COMPLETED`, database Supabase menyimpan data berikut pada tabel `user_modules`:

```json
{
  "module_id": "mod_deploy_webhook_vps",
  "user_id": "usr_981237",
  "status": "VERIFIED_COMPLETED",
  "progress_percentage": 100,
  "xp_awarded": 150,
  "completed_at": "2026-09-14T21:00:00Z",
  "proof_data": {
    "image_url": "https://supabase.storage/proofs/vps_terminal.png",
    "rubric_score": 95,
    "ocr_detected_text": "docker compose up -d fastapi-agent",
    "socratic_qa_log": {
      "question": "Mengapa kamu memilih Docker Compose daripada run langsung di host?",
      "answer": "Agar isolasi environment aman dan gampang di-restart kalau crash."
    }
  },
  "retention_data": {
    "current_score": 1.0,
    "last_reviewed": "2026-09-14T21:00:00Z",
    "next_review_due": "2026-09-17T21:00:00Z"
  }
}
```

---

## 💻 4. Teks Instruksi Koding (Prompt Directives untuk Vibe Coding)

Salin teks di bawah ini dan berikan langsung ke AI Coding Assistant (Cursor / Claude Code):

```text
Prompt Directive for Vibe Coding AI:

Tolong buatkan komponen React `WorkspaceCompletedState.tsx` untuk menampilkan Tampilan Modul Tuntas (Completed State) di dalam Slide-over Drawer `WorkspaceDrawer.tsx` berdasarkan spesifikasi berikut:

1. Props Component:
   - `moduleData`: Objek berisi title, category, completed_at, proof_data, dan retention_data.
   - `onNextModule`: Callback function saat pengguna mengeklik tombol "Lanjut ke Modul Berikutnya".

2. Layout & UI Structure (Tailwind CSS):
   - Hero Celebration Banner: Render card glassmorphism ber-border hijau lembut. Tampilkan badge "+150 XP Nglakoni", judul ucapan selamat, dan tombol `[ 🚀 Lanjut ke Modul Berikutnya ]`.
   - Left Column (65% Width):
     * Accordion list 3 langkah (Step 1, 2, 3) yang semuanya bertanda Centang Hijau 🟢.
     * Tampilkan ringkasan Q&A Sokratis dari `proof_data.socratic_qa_log`.
   - Right Column (35% Width):
     * Card Preview Foto Bukti Fisik: Tampilkan gambar dari `proof_data.image_url` dengan overlay stempel "🟢 VERIFIED BY VISION AI".
     * Card Retention Gauge: Render indikator nilai ingatan 100% dan tanggal jadwal review WA berikutnya.

3. Interactions:
   - Saat tombol `onNextModule` diklik, kirim event untuk memuat modul berikutnya tanpa me-reload halaman atau menutup drawer.
```

---

Dengan rencana detail ini, alur koding untuk **Completed State Workspace** menjadi sangat jelas, rapi, dan siap didiskusikan serta dieksekusi oleh AI Vibe Coding Anda! 🚀
