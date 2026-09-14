## 🔄 1\. ALUR AKTIVITAS PENGGUNA (_USER JOURNEY STEP-BY-STEP_)

```
[ 1. Pilih Misi ] ──► [ 2. Eksekusi Fisik ] ──► [ 3. Unggah Bukti ] ──► [ 4. Verifikasi AI ] ──► [ 5. Tanya Sokratis WA ] ──► [ 6. Tuntas &amp; XP ]

```

### **Tahap 1: Inisiasi &amp; Membuka Misi Aksi**

1. Pengguna masuk ke Halaman **Papan Aksi Nyata (** **Nglakoni Board** **)**.
2. Pengguna melihat kartu proyek aktif, misalnya: **PROYEK: Deploy Webhook Next.js ke VPS 4GB**.
3. Pengguna membaca instruksi aksi fisik dunia nyata:

&gt; _"Ambil foto sketsa arsitektur kertas HVS milikmu ATAU foto screenshot terminal VPS yang sedang running."_

### **Tahap 2: Eksekusi Fisik &amp; Pengunggahan Bukti (** **Dual Channel** **)**

Pengguna dapat memilih salah satu cara untuk mengunggah foto bukti:

- **Jalur Web Dashboard:** Pengguna _drag-and-drop_ file foto (JPG/PNG/WebP) ke dalam box `📸 Unggah Foto Bukti Fisik`.
- **Jalur WhatsApp (Mobile On-The-Go):** Pengguna cukup memfoto sketsa/layar HP lalu mengirimkan foto tersebut langsung ke chat **WhatsApp Agent Hermes**.

### **Tahap 3: Pemrosesan Backend &amp;** **3-Layer Proof Safeguard**

Saat foto terunggah, UI menampilkan _loading state_ interaktif dengan _step checklist_:

1. **Layer 1 (Vision AI &amp; OCR Filter):** Gemini 2.0 Flash memindai foto untuk memastikan foto relevan (bukan gambar asal/blank). Membaca teks/kode pada foto via OCR.
2. **Layer 2 (Structured Rubric Checklist):** Vision AI mencocokkan foto dengan rubrik kelayakan proyek dan menghasilkan _Visual Match Score_ (&gt; 70%).

### **Tahap 4: Konfirmasi Reflektif Sokratis (** **Layer 3 Safeguard** **)**

1. Sistem mengirimkan pesan refleksi singkat otomatis ke **WhatsApp pengguna** berdasarkan isi foto yang baru diunggah.

- _Contoh Chat Hermes di WA:_

&gt; _"Foto sketsamu keren! Di gambar terlihat kamu pakai port 8000 untuk FastAPI. Mengapa kamu memilih Docker Compose daripada run langsung di VPS host?"_

1. Pengguna membalas pertanyaan tersebut di WhatsApp (bisa lewat Teks atau _Voice Note_ Groq Whisper).

### **Tahap 5: Verification Success &amp; Pencairan XP**

1. Setelah jawaban pengguna diverifikasi benar oleh Agent Hermes, status proyek di Web Dashboard otomatis berubah secara _real-time_ menjadi **Tuntas 🟢** (via Supabase Realtime).
2. Efek UI: Animasi perayaan singkat, poin **+150 XP Nglakoni** dicairkan, dan foto bukti otomatis masuk ke **Galeri Karya Terverifikasi (** **Wall of Action** **)**.

---

## ⚙️ 2\. STATE MACHINE DATA (STATUS LOGIKA KODING)

AI koding harus mengimplementasikan _State Machine_ berikut pada tabel `nglakoni_pipeline` di Supabase Database:

| Status (state_enum)   | Tampilan UI Web Dashboard                         | Aksi Sistem Backend                            |
| --------------------- | ------------------------------------------------- | ---------------------------------------------- |
| LOCKED 🔒             | Kartu terkunci, tombol upload _disabled_.         | Modul sebelumnya belum selesai.                |
| WAITING_PROOF 🟠      | Box Upload aktif dengan animasi _pulse_.          | Menunggu input gambar dari Web/WA.             |
| ANALYZING_VISION ⏳   | Loading bar + Checklist Layer 1 &amp; 2 berjalan. | FastAPI memanggil Gemini 2.0 Vision API.       |
| SOCRATIC_CHALLENGE 💬 | Badge "Cek WA Anda" + Kotak Pertanyaan WA.        | FastAPI mentrigger pesan WA via Meta Webhook.  |
| VERIFIED_COMPLETED 🟢 | Badge "Tuntas 🟢", XP bertambah, Masuk Galeri.    | Realtime Supabase Sync + Update User XP.       |
| REJECTED_RETRY 🔴     | Pesan saran perbaikan + Tombol "Unggah Ulang".    | Vision AI mendeteksi foto tidak sesuai rubrik. |
