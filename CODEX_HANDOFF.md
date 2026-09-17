# AI Agent Codex — Handoff Instructions
## Proyek: wacrm / Nomadic Compass Phase 1 MVP
## Dibuat oleh: Antigravity | Tanggal: 2026-09-15

---

## STRUKTUR PROYEK INTI

```
src/
  app/
    (dashboard)/
      inbox/page.tsx                 <- Halaman dialog Sokratis + WhatsApp CRM
      learning-paths/page.tsx        <- Halaman kurikulum & target belajar
    api/horizon/
      chat/route.ts                  <- API utama dialog Hermes (GET + POST)
      learning-paths/route.ts        <- CRUD target kurikulum
  components/
    inbox/
      socratic-dialog-view.tsx       <- Komponen utama dialog Sokratis (1400+ baris)
      learning-context-sidebar.tsx
    learning-paths/
      active-sprint-card.tsx
  lib/
    ai/socratic-evaluator.ts         <- Engine evaluasi Hermes NousResearch
    nglakoni/server.ts               <- Session, DB helper
hermes-engine/skills/nomadic_socratic/  <- Persona directive Hermes
supabase/migrations/                    <- SQL migrations
PRD.md                                  <- Product Requirements Document
```

---

## GUARDRAILS WAJIB

1. Buat rencana/task list tertulis sebelum menulis kode apapun.
2. DILARANG membaca atau mengedit .env asli. Gunakan .env.example.
3. Fokus Phase 1 MVP: jangan sentuh Excalidraw Canvas atau Book-to-Skill (Phase 2).
4. Jalankan setelah setiap perubahan:
   - npx tsc --noEmit  (harus: 0 error)
   - npm test          (harus: 548 passed, 0 failed)
5. Semua komentar kode dan respons dalam Bahasa Indonesia.

---

## PRINSIP KODE — LANDASAN WAJIB

### 1. Explicit Over Silent — Tidak Ada Fallback Diam-diam

DILARANG — fallback diam-diam load topik yang salah:
  if (!activeTopic) {
    activeTopic = await db.from("topics").eq("status","active").maybeSingle();
  }

WAJIB — gagal dengan error yang jelas:
  if (!activeTopic) {
    return NextResponse.json(
      { error: "topicId wajib disertakan. Buka dialog dari modul kurikulum aktif." },
      { status: 400 }
    );
  }

### 2. Cache Isolation Per Entity

DILARANG — satu key global untuk semua topik:
  localStorage.setItem("wacrm:socratic:messages", JSON.stringify(msgs));

WAJIB — satu key per topikId:
  const getMessagesKey = (topicId) =>
    topicId ? `wacrm:socratic:messages:${topicId}` : null;
  const key = getMessagesKey(topicId);
  if (key) localStorage.setItem(key, JSON.stringify(msgs));

### 3. URL sebagai Sumber Kebenaran untuk Navigasi

Saat navigasi ke dialog topik tertentu, SELALU bawa topicId di URL:
  <Link href={`/inbox?topicId=${encodeURIComponent(topicId)}`}>
    Uji Pemahaman Sokratis
  </Link>

### 4. Validasi Zod di Semua API Endpoint

  const schema = z.object({
    topicId: z.string().uuid("topicId harus UUID valid"),
    message: z.string().max(1500),
    persona: z.enum(["sokratis","santai","sarkas","lecture"]).default("sokratis"),
  });

### 5. Persona Hermes — 4 Mode Resmi

  sokratis -> Pamong reflektif, tanya-balik  | /sokratis
  santai   -> Teman ngopi kasual             | /santai
  sarkas   -> Coach pedas, no-excuses        | /sarkas
  lecture  -> Kuliah langsung tuntas         | /kuliah

### 6. Supabase — Pola Konsisten

Selalu gunakan session dari learningSession(), JANGAN buat client baru:
  import { learningSession } from "@/lib/nglakoni/server";
  const session = await learningSession(req);
  // session.db        -> Supabase client
  // session.learnerId -> UUID learner

### 7. WISDEM Collision Prevention

Sebelum menambahkan handler baru di src/app/api/whatsapp/webhook/route.ts,
cari komentar "// WISDEM" dan pastikan tidak ada tabrakan logika.

---

## SUDAH SELESAI (Jangan dikerjakan ulang)

1. Multi-Persona Hermes (sokratis/santai/sarkas/lecture) — DONE
2. Fix Desinkronisasi Topik Bug — DONE 2026-09-15
   - Cache per topik (getMessagesKey)
   - URL binding ?topicId=
   - active-sprint-card.tsx -> Link ke /inbox?topicId=
   - chat/route.ts: strict topicId, listOnly, hapus silent fallback

---

## BACKLOG — Yang Belum Dikerjakan (Mulai dari HIGH PRIORITY)

### HIGH PRIORITY

1. Switch Topic Update URL
   File: src/components/inbox/socratic-dialog-view.tsx
   Problem: Pilih topik dari dropdown -> URL tidak berubah -> refresh hilang state
   Solusi: Di handleSwitchTopic, tambahkan:
     import { useRouter } from "next/navigation";
     router.replace(`/inbox?topicId=${topicId}`, { scroll: false });

2. Error Boundary Topik Tidak Ditemukan
   File: src/components/inbox/socratic-dialog-view.tsx
   Tambahkan state topicError: string | null
   Tampilkan banner merah jika fetchHistory dapat 404, dengan tombol "Pilih Topik Lain"

3. WA Webhook Routing ke Topik yang Tepat
   File: src/app/api/whatsapp/webhook/route.ts
   Investigasi: Apakah contacts/whatsapp_sessions bisa simpan active_topic_id per nomor HP?

### MEDIUM PRIORITY

4. Motivasi AI-Generated di Kanban Mission Button
   PRD: Pasal 4.6 Mission Motivation
   Hermes generate motivasi personal saat user klik tombol misi
   API baru: POST /api/horizon/mission-motivation

5. Field Durasi Fokus — Sembunyikan jika Kategori Pengingat Aktif
   Jika category = "pengingat" -> disable/hide field "durasi menit fokus"

6. Flow Aktivitas Button Tambah Misi
   3 kategori: belajar | bertindak | pengingat
   Form berbeda per kategori (pengingat: TANPA field durasi)

---

## DATABASE TABLES

  topics             -> Topik kurikulum per learner
  module_evaluations -> Riwayat dialog Sokratis per topik
  missions           -> Misi aksi nyata per topik
  proof_attempts     -> Bukti karya dari learner
  reflections        -> Refleksi & rating setelah modul
  recall_items       -> Kartu active recall spaced repetition

## API ROUTES PATTERN

  GET  /api/horizon/chat?topicId=<uuid>          -> Load dialog + pedagogical flow
  GET  /api/horizon/chat?listOnly=true           -> Hanya daftar topik
  POST /api/horizon/chat {topicId,message,persona} -> Kirim pesan ke Hermes
  POST /api/horizon/chat {action:"switch_topic"} -> Ganti topik aktif

## CARA VERIFIKASI

  npx tsc --noEmit && npm test && npm run dev
  Buka /learning-paths -> klik "Uji Pemahaman Sokratis"
  URL harus: /inbox?topicId=<uuid>
  Pamong harus membahas topik yang dipilih, bukan topik lain

---

## PESAN DARI ANTIGRAVITY

Kunci proyek ini: tidak ada state yang ambigu.
Setiap komponen harus tahu persis konteks apa yang aktif.
topicId mana, persona siapa, cache milik siapa.
Jika tidak tahu -> gagal dengan jelas, JANGAN diam-diam pakai data entitas lain.
Inilah yang membedakan sistem belajar yang benar-benar membimbing
dengan sistem yang hanya terlihat membimbing.
