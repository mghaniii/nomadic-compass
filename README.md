# Nomadic Compass

**Personal Learning Command Center & Agentic Heutagogy System**

Nomadic Compass membantu pembelajar mengubah tujuan menjadi pemahaman, ingatan yang kuat, aksi nyata, dan bukti belajar. Alur intinya adalah **Ngerti → Ngroso → Nglakoni**, dengan web dashboard **The Horizon** dan WhatsApp sebagai dua kanal belajar yang saling terhubung.

Project ini dibangun dengan merefactor codebase open-source [wacrm](https://github.com/ArnasDon/wacrm). Fokusnya adalah pembelajaran mandiri, bukan CRM atau pemasaran.

## Fitur yang tersedia

- **The Horizon (`/dashboard`)** — ringkasan arah belajar, topik aktif, recall, misi, refleksi, dan knowledge vault.
- **Learning Paths (`/learning-paths`)** — penyusunan kurikulum, pemecahan topik menjadi modul, active sprint, backlog, dan arsip. Generator menerima teks/JSON serta dokumen PDF, TXT, atau MD hingga 4 MiB.
- **Ruang Dialog Sokratis (`/inbox`)** — dialog berbasis topik dengan persona Sokratis, Santai, Coach Pedas, dan Lecture Mode. Riwayat web dan WhatsApp menggunakan aliran percakapan yang sama.
- **Active Recall** — kuis pilihan ganda dan esai dengan estimasi retensi berbasis kurva Ebbinghaus sebagai heuristik pembelajaran.
- **Nglakoni (`/pipelines`)** — papan aksi nyata, unggahan bukti ke storage privat, validasi berkas, analisis vision/OCR, pertanyaan konfirmasi Sokratis, dan galeri bukti.
- **Knowledge Vault dan Hybrid Search** — ingestion PDF, chunking, pencarian internal learner-scoped, embedding vektor opsional, serta pencarian eksternal sebagai fallback.
- **Supabase Auth, Postgres, RLS, Storage, dan Realtime** — menjadi fondasi identitas, data, otorisasi, dan berkas privat.
- **WhatsApp Cloud API Gateway** — verifikasi signature HMAC-SHA256, deduplikasi event, durable jobs, transactional outbox, retry, dan pengiriman balasan.
- **AI Gateway multi-provider** — Cloudflare Workers AI, Gemini, Groq, xKIRO, dan router FreeLLMAPI self-hosted sebagai fallback terakhir, dengan capability routing, circuit breaker, quota guard, failover, serta graceful degradation.
- **Hermes Deep Evaluation opsional** — worker terpisah untuk evaluasi Sokratis mendalam. Fitur ini nonaktif secara default dan memerlukan Docker serta kredensial tambahan.

## Status implementasi

| Area                                            | Status                               |
| ----------------------------------------------- | ------------------------------------ |
| Dashboard, Learning Paths, Inbox, dan Pipelines | Tersedia                             |
| Autentikasi email Supabase dan RLS inti         | Tersedia                             |
| Dialog web serta WhatsApp                       | Tersedia sesuai konfigurasi provider |
| Active recall dan refleksi                      | Tersedia                             |
| Alur bukti Nglakoni berbasis unggahan web       | Tersedia                             |
| WhatsApp webhook, jobs, dan outbox              | Tersedia                             |
| Hermes deep evaluation                          | Opsional; nonaktif secara default    |
| Admin/team management                           | Tidak termasuk                       |
| Proof WhatsApp dan voice-to-schedule end-to-end | Belum tersedia                       |
| Excalidraw/live canvas dan `book-to-skill`      | Di luar scope Phase 1                |

Nomadic Compass masih berada dalam tahap Phase 1 MVP. Ketersediaan fitur AI bergantung pada kredensial provider, dan beberapa alur masih eksperimen. Jangan menganggap repository ini sebagai sistem production-ready tanpa audit keamanan dan pengujian deployment sendiri.

## Arsitektur singkat

```text
Browser The Horizon        WhatsApp Cloud API
          |                       |
          +-------- Next.js -------+
                       |
        Supabase: Auth / Postgres / RLS / Storage
                       |
          Domain services + durable jobs + outbox
                       |
          +------------+----------------+
          |                             |
   Fast-path AI Gateway          Hermes Bridge (opsional)
   Cloudflare / Gemini / Groq    Official Hermes Agent
          |                             |
          +-------- Supabase ----------+
                    fenced finalizer
```

Browser tidak memanggil Hermes secara langsung. LLM memberikan usulan; domain service, database, dan RLS tetap menjadi pihak yang menentukan izin serta perubahan state.

## Tech stack

- **Frontend:** Next.js 16 App Router, React 19, TypeScript, Tailwind CSS v4
- **Backend:** Next.js route handlers dan domain services TypeScript
- **Database:** Supabase PostgreSQL, Auth, RLS, Storage, Realtime, dan `pgvector`
- **Messaging:** Meta WhatsApp Business Cloud API
- **AI:** Cloudflare Workers AI, Google Gemini, Groq, xKIRO, dan Azure OpenAI Embeddings
- **Background processing:** PostgreSQL-backed jobs, transactional outbox, dan endpoint cron
- **Deep evaluation:** Python bridge serta NousResearch Hermes Agent melalui Docker
- **Testing:** Vitest untuk TypeScript dan `pytest` untuk kontrak bridge Python

## Struktur repository

```text
src/
  app/                 # Halaman, route handlers, webhook, dan cron
  components/          # UI Horizon, inbox, learning paths, recall, dan proof
  lib/
    ai/                # Gateway, provider, quota, circuit breaker, dan RAG
    durable-jobs/      # Queue, dispatcher, dan transactional outbox
    nglakoni/          # Alur bukti dan resolusi job
    whatsapp/          # Meta API, signature, enkripsi, dan inbound processor
supabase/
  migrations/          # Skema dan RLS, diterapkan berurutan
hermes-engine/
  bridge/              # Worker deep evaluation dan kontrak Hermes
  skills/              # Skill prompt-only untuk Hermes
scripts/
  dev-worker.mjs       # Polling cron untuk development lokal
```

## Prasyarat

- Node.js **20.9 atau lebih baru**; CI menggunakan Node.js 20
- npm dan akses ke internet untuk dependensi serta provider eksternal
- Project Supabase
- Minimal satu kredensial provider AI untuk fitur dialog/generasi
- Meta WhatsApp Business Cloud API jika kanal WhatsApp digunakan
- Docker hanya jika Hermes deep evaluation diaktifkan

## Quick start

### 1. Clone dan install

```bash
git clone https://github.com/mghaniii/nomadic-compass.git
cd nomadic-compass
npm ci
```

Di Windows Command Prompt, salin environment template dengan:

```bat
copy .env.example .env.local
```

Di Git Bash atau shell Unix:

```bash
cp .env.example .env.local
```

### 2. Konfigurasi Supabase

1. Buat project Supabase.
2. Aktifkan autentikasi email/password.
3. Atur Site URL dan redirect URL ke `<NEXT_PUBLIC_APP_URL>/auth/callback`.
4. Terapkan seluruh migrasi di `supabase/migrations/` **secara berurutan dari `001` sampai `038`** melalui SQL Editor Supabase.
5. Pastikan ekstensi `uuid-ossp` dan `vector` tersedia.

Migrasi membuat tabel inti, RLS, storage bucket, trigger, dan fungsi queue yang dibutuhkan aplikasi.

### 3. Lengkapi environment

Isi `.env.local` sesuai kredensial yang tersedia. Detail lengkap ada di [`.env.example`](./.env.example), tetapi ada beberapa variabel penting yang belum tercantum di template:

```dotenv
ENCRYPTION_KEY=64_karakter_hex_yang_stabil
META_APP_SECRET=app_secret_dari_meta
```

`ENCRYPTION_KEY` dapat dibuat dengan:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Gunakan nilai yang sama secara konsisten. Jangan commit `.env.local` atau kredensial runtime.

### 4. Jalankan aplikasi

```bash
npm run dev
```

Buka `http://localhost:3000`, lalu buat akun melalui `/signup` atau masuk melalui `/login`.

Untuk memproses WhatsApp inbound job dan outbox secara lokal, jalankan terminal kedua:

```bash
npm run dev:worker
```

`dev:worker` hanya untuk development. Script ini akan menolak berjalan ketika `NODE_ENV=production`.

## Environment variables

### Inti

| Variabel                        | Keterangan                                                |
| ------------------------------- | --------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`      | URL project Supabase                                      |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public anon key Supabase                                  |
| `SUPABASE_SERVICE_ROLE_KEY`     | Service-role key; server-only, jangan diekspos ke browser |
| `ENCRYPTION_KEY`                | Key AES-256-GCM berbentuk 64 karakter hex; harus stabil   |
| `NEXT_PUBLIC_APP_URL`           | URL publik aplikasi, termasuk `/auth/callback`            |
| `CRON_SECRET`                   | Secret kuat untuk endpoint cron; wajib di produksi        |

### Provider AI

| Variabel                                                | Keterangan                                                |
| ------------------------------------------------------- | --------------------------------------------------------- |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`         | Kredensial Cloudflare Workers AI                          |
| `CLOUDFLARE_AI_MODEL`, `CLOUDFLARE_VISION_MODEL`        | Model teks dan vision Cloudflare                          |
| `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_VISION_MODEL` | Kredensial dan model Gemini                               |
| `GROQ_API_KEY`, `GROQ_MODEL`, `GROQ_STT_MODEL`          | Kredensial teks dan Whisper STT Groq                      |
| `XKIRO_API_KEY`, `XKIRO_BASE_URL`                       | Kredensial xKIRO opsional                                 |
| `FREELLMAPI_BASE_URL`, `FREELLMAPI_API_KEY`             | Router FreeLLMAPI self-hosted (fallback terakhir); wajib untuk memakai VPS sebagai fallback |
| `FREELLMAPI_MODEL`, `FREELLMAPI_VISION_MODEL`           | Model router untuk percakapan (tier kualitas), default `auto` |
| `FREELLMAPI_FAST_MODEL`                                 | Tier cepat untuk tugas JSON struktural (pemotongan kurikulum), default `auto:fast` |
| `AI_DAILY_LIMIT_*`                                      | Batas kuota harian gateway                                |
| `ALLOW_PAID_LLM_FALLBACK`                               | Biarkan `false` untuk mencegah fallback berbayar otomatis |

Template saat ini masih memuat `NGLAKONI_DAILY_LIMIT_*`, tetapi gateway membaca `AI_DAILY_LIMIT_*`. Gunakan nama variabel yang sesuai dengan kode.

### Azure OpenAI Embeddings

| Variabel                                 | Keterangan                      |
| ---------------------------------------- | ------------------------------- |
| `AZURE_OPENAI_API_KEY`                   | API key deployment Azure OpenAI |
| `AZURE_OPENAI_ENDPOINT`                  | Endpoint Azure OpenAI           |
| `AZURE_OPENAI_EMBEDDING_DEPLOYMENT_NAME` | Nama deployment embedding       |
| `AZURE_OPENAI_API_VERSION`               | Versi API Azure OpenAI          |

Embedding bersifat opsional untuk alur web dasar, tetapi diperlukan untuk pipeline vektor penuh. Model dan dimensi embedding harus konsisten untuk seluruh corpus.

### WhatsApp Cloud API

| Variabel                      | Keterangan                                             |
| ----------------------------- | ------------------------------------------------------ |
| `META_APP_SECRET`             | App Secret Meta untuk verifikasi `X-Hub-Signature-256` |
| `META_WA_PHONE_NUMBER_ID`     | Phone Number ID pengirim                               |
| `META_WA_ACCESS_TOKEN`        | Access token WhatsApp Cloud API                        |
| `META_WA_BUSINESS_ACCOUNT_ID` | WhatsApp Business Account ID                           |
| `META_WA_VERIFY_TOKEN`        | Token verifikasi webhook Meta                          |

Alias `WHATSAPP_*` masih didukung sebagai fallback, tetapi `META_WA_*` memiliki prioritas.

### Hermes opsional

| Variabel                | Keterangan                                                |
| ----------------------- | --------------------------------------------------------- |
| `HERMES_API_URL`        | URL gateway Hermes; default lokal `http://127.0.0.1:8642` |
| `HERMES_API_KEY`        | Bearer key gateway Hermes                                 |
| `HERMES_WORKER_ENABLED` | Aktifkan bridge deep evaluation; default `false`          |
| `HERMES_CONFIG_PATH`    | Path config Hermes untuk health probe                     |
| `HERMES_SKILLS_PATH`    | Path skill Hermes untuk health probe                      |

Ketika `HERMES_WORKER_ENABLED=false`, jawaban dialog dapat tetap disimpan, tetapi deep evaluation tidak diproses dan modul berikutnya tidak terbuka melalui jalur evaluasi tersebut.

## Konfigurasi WhatsApp

1. Siapkan Meta App dan WhatsApp Business Cloud API.
2. Isi `META_APP_SECRET`, `META_WA_PHONE_NUMBER_ID`, `META_WA_ACCESS_TOKEN`, `META_WA_BUSINESS_ACCOUNT_ID`, dan `META_WA_VERIFY_TOKEN`.
3. Gunakan URL webhook HTTPS:

   ```text
   <NEXT_PUBLIC_APP_URL>/api/whatsapp/webhook
   ```

4. Masukkan verify token yang sama dengan `META_WA_VERIFY_TOKEN`.
5. Subscribe event pesan yang dibutuhkan.
6. Jalankan aplikasi dan worker/scheduler agar inbound job serta outbox diproses.

Webhook menolak request tanpa signature Meta yang valid. `META_APP_SECRET` bukan hal yang sama dengan verify token.

## Hermes deep evaluation opsional

Deep evaluation berjalan terpisah dari fast-path AI Gateway:

1. Siapkan konfigurasi runtime Hermes di `hermes-engine/.hermes-data/`.
2. Siapkan kredensial bridge di `hermes-engine/bridge/.env`; file ini tidak boleh di-commit.
3. Isi kredensial Supabase server-side dan Hermes API pada bridge.
4. Jalankan service Docker:

   ```bash
   docker compose up -d --build
   ```

5. Aktifkan `HERMES_WORKER_ENABLED=true` pada environment Next.js setelah gateway dan bridge siap.

Kontrak bridge dan batas keamanannya dijelaskan di [`hermes-engine/bridge/README.md`](./hermes-engine/bridge/README.md). Skill Hermes tidak boleh menerima Supabase service-role key atau bearer key gateway.

## Script yang tersedia

| Script                 | Fungsi                                           |
| ---------------------- | ------------------------------------------------ |
| `npm run dev`          | Menjalankan Next.js development server           |
| `npm run dev:worker`   | Polling cron jobs/outbox untuk development lokal |
| `npm run build`        | Build produksi Next.js                           |
| `npm start`            | Menjalankan hasil build produksi                 |
| `npm run lint`         | Menjalankan ESLint                               |
| `npm run typecheck`    | Menjalankan TypeScript tanpa emit                |
| `npm test`             | Menjalankan test suite Vitest                    |
| `npm run test:watch`   | Menjalankan Vitest dalam mode watch              |
| `npm run format:check` | Memeriksa formatting dengan Prettier             |
| `npm run format`       | Memformat repository dengan Prettier             |

Catatan: script `test:nglakoni-db` masih menunjuk file yang belum tersedia, sehingga jangan dijadikan gate verifikasi saat ini.

## Testing

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

Test kontrak bridge Python dapat dijalankan terpisah:

```bash
python -m pip install -r hermes-engine/bridge/requirements.txt pytest
python -m pytest hermes-engine/bridge/test_contracts.py
```

Workflow CI pada `.github/workflows/ci.yml` menjalankan lint, typecheck, test, dan build untuk branch `main`.

## Deployment

Aplikasi dapat dijalankan pada host Node.js atau VPS:

```bash
npm ci
npm run build
npm start
```

Hal yang perlu disiapkan:

- Environment produksi lengkap dan secret yang kuat
- HTTPS, terutama untuk webhook Meta
- Scheduler eksternal untuk `GET /api/cron/jobs` dan `GET /api/cron/outbox`
- Header `Authorization: Bearer <CRON_SECRET>` pada request scheduler
- Worker Hermes terpisah jika deep evaluation digunakan
- Monitoring provider, quota, job, dan outbox

Repository ini belum menyertakan konfigurasi jadwal Vercel Cron. Jika menggunakan Vercel, konfigurasikan scheduler kedua endpoint tersebut secara terpisah. Jangan menjalankan `npm run dev:worker` di produksi.

Sebelum go-live, lakukan audit terhadap CSP yang masih report-only, rate limiting in-memory, isolasi RLS, retry provider, serta seluruh alur otorisasi.

## Batasan scope

Phase 1 tidak mencakup:

- Excalidraw atau live collaborative canvas
- `book-to-skill`
- Modul sales, broadcast marketing, flow builder, atau team/admin CRM
- Klaim diagnosis kesehatan mental atau medis

Spesifikasi produk dan arsitektur target ada di [`PRD.md`](./PRD.md). Repository aktual tetap menjadi sumber kebenaran untuk implementasi yang tersedia.

## Kredit dan lisensi

Nomadic Compass merupakan pengembangan dari [wacrm](https://github.com/ArnasDon/wacrm) karya **Arnas Donauskas**.

- Kode upstream tetap menggunakan lisensi MIT.
- Nomadic Compass modifications and additions: **Copyright (c) 2026 Muhammad Ghani (mghaniii)**.
- Teks lisensi lengkap dan kedua copyright notice tersedia di [`LICENSE`](./LICENSE).
- Dependensi pihak ketiga tetap mengikuti lisensi masing-masing.
