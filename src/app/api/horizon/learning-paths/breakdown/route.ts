import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { AiGateway } from '@/lib/ai/gateway';
import { getSubtopicsForTopic } from '@/lib/ai/socratic-evaluator';
import type { LearningPathModule } from '@/lib/horizon/types';

const breakdownPayloadSchema = z.object({
  title: z.string().trim().min(3, 'Topik terlalu singkat').max(300),
  mode: z.enum(['socratic', 'lecture']).default('socratic'),
});

// Prompt generator for AI curriculum breakdown
function buildBreakdownPrompt(title: string, mode: 'socratic' | 'lecture'): string {
  const modeInstruction =
    mode === 'socratic'
      ? 'Gunakan metode Sokratis: bimbing dengan pertanyaan pemantik dan dialog nalar reflektif.'
      : 'Gunakan metode Direct Lecture: penjelasan langsung, sistematis, dan komprehensif.';

  return `Anda adalah perancang kurikulum heutagogi berbasis Tri-Nga (Ngerti → Ngroso → Nglakoni) dari filosofi Ki Hadjar Dewantara.

Topik yang diminta: "${title}"
Mode pembelajaran: ${modeInstruction}

Tugas Anda: Rancang TEPAT 3 modul pembelajaran mikro (bukan lebih, bukan kurang) dalam format JSON.

Aturan wajib:
- Modul 01 (SINTESIS KONSEP): status "active" — fokus pemahaman konsep esensial, sertakan 3 checklist langkah pemahaman konkret DAN 5–8 sub-topik wajib untuk dialog Sokratis Hermes
- Modul 02 (AKSI NYATA / NGLAKONI): status "locked" — proyek fisik verifiable, sertakan 3 checklist langkah implementasi konkret
- Modul 03 (RETENSI NALAR): status "locked" — active recall dan evaluasi pemahaman, sertakan 3 checklist langkah sintesis & evaluasi nalar

Panduan sub-topik (field "subtopics" di Modul 01):
- Tulis 5–8 sub-topik SPESIFIK untuk topik ini yang WAJIB dicakup dalam dialog Sokratis Hermes
- Gunakan frasa DESKRIPTIF (bukan sekadar nama), contoh: "Perbedaan var/let/const dan implikasi di lexical scope"
- Urutkan dari konsep paling fundamental ke yang lebih lanjut
- Sub-topik harus mencerminkan area ujian nyata — bukan hanya daftar materi

Kembalikan HANYA JSON valid tanpa penjelasan tambahan, dengan format persis:
{
  "topicSummary": "<ringkasan 1 kalimat>",
  "estimatedTotalHours": <angka 1-8>,
  "modules": [
    {
      "moduleNumber": "01",
      "moduleType": "course",
      "typeLabel": "MODUL 01 • SINTESIS KONSEP",
      "title": "<judul spesifik dan actionable>",
      "description": "<penjelasan 2-3 kalimat: apa yang dipelajari dan mengapa penting>",
      "status": "active",
      "statusLabel": "Siap Dimulai",
      "durationLabel": "<estimasi, contoh: 45 Menit Refleksi>",
      "subtopics": [
        "<sub-topik wajib 1: frasa deskriptif spesifik topik ini>",
        "<sub-topik wajib 2>",
        "<sub-topik wajib 3>",
        "<sub-topik wajib 4>",
        "<sub-topik wajib 5>"
      ],
      "checklist": [
        { "id": "chk-01-1", "text": "<langkah eksplorasi/pemahaman konsep kunci 1>", "isCompleted": false },
        { "id": "chk-01-2", "text": "<langkah analisis pola atau studi kasus 2>", "isCompleted": false },
        { "id": "chk-01-3", "text": "<langkah refleksi dan persiapan uji Sokratis 3>", "isCompleted": false }
      ]
    },
    {
      "moduleNumber": "02",
      "moduleType": "project",
      "typeLabel": "MODUL 02 • AKSI NYATA (NGLAKONI)",
      "title": "<judul proyek fisik spesifik yang bisa dieksekusi>",
      "description": "<instruksi proyek nyata: apa yang dibuat, diuji, dan dibuktikan>",
      "status": "locked",
      "statusLabel": "Terkunci",
      "durationLabel": "<estimasi, contoh: 60 Menit Proyek>",
      "prerequisiteLabel": "Prasyarat: Selesaikan Modul 01",
      "waitingLabel": "Menunggu Modul 01 selesai",
      "checklist": [
        { "id": "chk-1", "text": "<langkah konkret 1>", "isCompleted": false },
        { "id": "chk-2", "text": "<langkah konkret 2>", "isCompleted": false },
        { "id": "chk-3", "text": "<langkah konkret 3 dengan verifikasi fisik>", "isCompleted": false }
      ]
    },
    {
      "moduleNumber": "03",
      "moduleType": "review",
      "typeLabel": "MODUL 03 • RETENSI NALAR",
      "title": "<judul active recall spesifik>",
      "description": "<penjelasan: cara evaluasi nalar dan verifikasi pemahaman jangka panjang>",
      "status": "locked",
      "statusLabel": "Terkunci",
      "durationLabel": "<estimasi, contoh: 20 Menit Kuis>",
      "prerequisiteLabel": "Prasyarat: Selesaikan Modul 02",
      "waitingLabel": "Menunggu verifikasi Aksi Nyata",
      "checklist": [
        { "id": "chk-03-1", "text": "<langkah korelasi konsep teori dengan artefak fisik Modul 02>", "isCompleted": false },
        { "id": "chk-03-2", "text": "<analisis batasan/optimasi/trade-off pada karya nyata>", "isCompleted": false },
        { "id": "chk-03-3", "text": "<langkah formulasi sintesis nalar mandiri untuk active recall>", "isCompleted": false }
      ]
    }
  ]
}
`;
}

// Fallback modules when AI fails
function buildFallbackModules(title: string): LearningPathModule[] {
  return [
    {
      id: `mod-${Date.now()}-1`,
      moduleNumber: '01',
      moduleType: 'course',
      typeLabel: 'MODUL 01 • SINTESIS KONSEP',
      title: `Pahami Prinsip Esensial: ${title}`,
      description: 'Eksplorasi konsep dasar bersama AI Sokratis melalui dialog nalar reflektif. Bangun fondasi pemahaman yang kuat sebelum aksi nyata.',
      status: 'active',
      statusLabel: 'Siap Dimulai',
      durationLabel: '45 Menit Refleksi',
      subtopics: getSubtopicsForTopic(title),
      checklist: [
        { id: 'chk-01-1', text: `Pelajari konsep kunci dan arsitektur dasar ${title}`, isCompleted: false },
        { id: 'chk-01-2', text: `Catat poin-poin kritis dan pola pemecahan masalah ${title}`, isCompleted: false },
        { id: 'chk-01-3', text: `Siapkan pemahaman nalar untuk Uji Sokratis bersama Hermes`, isCompleted: false },
      ],
    },
    {
      id: `mod-${Date.now()}-2`,
      moduleNumber: '02',
      moduleType: 'project',
      typeLabel: 'MODUL 02 • AKSI NYATA (NGLAKONI)',
      title: `Proyek Fisik: Implementasi ${title}`,
      description: 'Terapkan pemahaman dalam bentuk karya fisik yang dapat diverifikasi: kode, dokumen, atau artefak nyata yang bisa dibagikan.',
      status: 'locked',
      statusLabel: 'Terkunci',
      durationLabel: '60 Menit Proyek',
      prerequisiteLabel: 'Prasyarat: Selesaikan Modul 01',
      waitingLabel: 'Menunggu Modul 01 selesai',
      checklist: [
        { id: 'chk-1', text: 'Rancang arsitektur atau outline solusi', isCompleted: false },
        { id: 'chk-2', text: 'Implementasikan dan uji solusi secara lokal', isCompleted: false },
        { id: 'chk-3', text: 'Dokumentasikan hasil dan ambil bukti tangkapan layar', isCompleted: false },
      ],
    },
    {
      id: `mod-${Date.now()}-3`,
      moduleNumber: '03',
      moduleType: 'review',
      typeLabel: 'MODUL 03 • RETENSI NALAR',
      title: `Active Recall & Evaluasi: ${title}`,
      description: 'Uji ingatan jangka panjang melalui kuis nalar Sokratis. Terbuka otomatis setelah Aksi Nyata terverifikasi via WhatsApp bot.',
      status: 'locked',
      statusLabel: 'Terkunci',
      durationLabel: '20 Menit Kuis',
      prerequisiteLabel: 'Prasyarat: Selesaikan Modul 02',
      waitingLabel: 'Menunggu verifikasi Aksi Nyata',
      checklist: [
        { id: 'chk-03-1', text: `Korelasikan konsep esensial ${title} dengan artefak yang dibuat di Modul 02`, isCompleted: false },
        { id: 'chk-03-2', text: `Evaluasi batasan solusi, trade-off, dan proteksi error/kualitas`, isCompleted: false },
        { id: 'chk-03-3', text: `Rumuskan sintesis nalar jangka panjang dengan bahasa sendiri`, isCompleted: false },
      ],
    },
  ];
}

export async function POST(request: Request) {
  try {
    // Auth check
    const supabase = await createClient();
    const {
      data: { user },
      error: userErr,
    } = await supabase.auth.getUser();

    if (userErr || !user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    // Validate body
    const body = await request.json();
    const parsed = breakdownPayloadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || 'Invalid payload' },
        { status: 400 }
      );
    }

    const { title, mode } = parsed.data;

    // Attempt AI generation
    try {
      const gateway = new AiGateway();
      const prompt = buildBreakdownPrompt(title, mode);

      const aiResponse = await gateway.chat({
        messages: [
          {
            role: 'system',
            content:
              'Anda adalah perancang kurikulum heutagogi. Selalu balas HANYA dengan JSON valid, tanpa markdown, tanpa komentar, tanpa penjelasan.',
          },
          { role: 'user', content: prompt },
        ],
        requiredCapability: 'json',
        responseFormat: { type: 'json_object' },
        maxTokens: 3000,
        temperature: 0.3,
        timeoutMs: 30_000,
        // Prefer Groq for speed on JSON tasks
        preferredProvider: 'groq',
      });

      if (aiResponse.isGracefulFallback) {
        // AI unavailable — return structured fallback
        return NextResponse.json({
          success: true,
          modules: buildFallbackModules(title),
          source: 'fallback',
          warning: 'AI tidak tersedia saat ini. Modul template digunakan.',
        });
      }

      // Parse AI JSON output with markdown fence stripping
      let parsed: { modules?: unknown; topicSummary?: string };
      try {
        let clean = aiResponse.content.trim();
        if (clean.startsWith('```')) {
          clean = clean.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
        }
        parsed = JSON.parse(clean);
      } catch {
        return NextResponse.json({
          success: true,
          modules: buildFallbackModules(title),
          source: 'fallback',
          warning: 'Output AI tidak valid, menggunakan modul template.',
        });
      }

      // Persisting a learning target requires exactly the three Tri-Nga modules.
      if (!Array.isArray(parsed.modules) || parsed.modules.length === 0) {
        return NextResponse.json({
          success: true,
          modules: buildFallbackModules(title),
          source: 'fallback',
          warning: 'Struktur modul AI tidak valid, menggunakan modul template.',
        });
      }

      const rawModulesList = parsed.modules as Array<Record<string, unknown>>;
      const extractModuleNumber = (m: Record<string, unknown>, fallbackIdx: number): string => {
        const candidate = m.moduleNumber ?? m.module_number ?? m.id ?? m.number;
        if (candidate !== undefined && candidate !== null) {
          const numStr = String(candidate).replace(/\D/g, '');
          if (numStr) return numStr.padStart(2, '0');
        }
        return `0${fallbackIdx + 1}`;
      };

      const moduleByNumber = new Map<string, Record<string, unknown>>();
      rawModulesList.forEach((mod, idx) => {
        const num = extractModuleNumber(mod, idx);
        moduleByNumber.set(num, mod);
      });

      const fallbackMods = buildFallbackModules(title);
      const normalizedModules = ['01', '02', '03'].map((num, idx) => {
        return moduleByNumber.get(num) ?? rawModulesList[idx] ?? fallbackMods[idx];
      });

      // Assign stable IDs to AI modules
      const timestamp = Date.now();
      const typeLabels = ['MODUL 01 • SINTESIS KONSEP', 'MODUL 02 • AKSI NYATA (NGLAKONI)', 'MODUL 03 • RETENSI NALAR'];
      const moduleTypes: Array<LearningPathModule['moduleType']> = ['course', 'project', 'review'];
      const fallbackChecklists = [
        [
          { id: 'chk-01-1', text: `Pahami konsep esensial dan pola berpikir ${title}`, isCompleted: false },
          { id: 'chk-01-2', text: `Urai studi kasus nyata dan skenario implementasi`, isCompleted: false },
          { id: 'chk-01-3', text: `Uji nalar kritis bersama AI Sokratis Hermes`, isCompleted: false },
        ],
        [
          { id: 'chk-1', text: `Rancang rancangan arsitektur atau sketsa aksi nyata`, isCompleted: false },
          { id: 'chk-2', text: `Eksekusi implementasi proyek fisik hingga dapat diuji`, isCompleted: false },
          { id: 'chk-3', text: `Dokumentasikan bukti karya untuk verifikasi`, isCompleted: false },
        ],
        [
          { id: 'chk-03-1', text: `Sintesis korelasi konsep modul 01 dengan karya modul 02`, isCompleted: false },
          { id: 'chk-03-2', text: `Refleksikan tantangan dan solusi yang diterapkan`, isCompleted: false },
          { id: 'chk-03-3', text: `Kunci retensi memori jangka panjang`, isCompleted: false },
        ],
      ];

      const modules: LearningPathModule[] = normalizedModules.map(
        (module, idx) => {
          const m = module as unknown as LearningPathModule & { sub_topics?: unknown; topics?: unknown };
          const rawSub = m?.subtopics ?? m?.sub_topics ?? m?.topics;
          const cleanSubtopics = Array.isArray(rawSub)
            ? (rawSub as unknown[]).filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
            : [];
          const subtopics = cleanSubtopics.length > 0
            ? cleanSubtopics.slice(0, 8)
            : idx === 0 ? getSubtopicsForTopic(title) : undefined;

          const rawCheck = m?.checklist;
          const checklist = Array.isArray(rawCheck) && rawCheck.length > 0
            ? rawCheck.map((c: any, cIdx: number) => {
                const text = typeof c === 'object' && c && 'text' in c ? String(c.text).trim() : String(c || '').trim();
                return {
                  id: `chk-0${idx + 1}-${cIdx + 1}`,
                  text: text || `Langkah ${cIdx + 1}`,
                  isCompleted: false,
                };
              })
            : fallbackChecklists[idx];

          return {
            ...m,
            id: `mod-ai-${timestamp}-${idx + 1}`,
            moduleNumber: `0${idx + 1}` as LearningPathModule['moduleNumber'],
            moduleType: m?.moduleType || moduleTypes[idx],
            typeLabel: m?.typeLabel || typeLabels[idx],
            title: m?.title || `Modul 0${idx + 1}: ${title}`,
            description: m?.description || `Panduan pembelajaran Modul 0${idx + 1} untuk topik ${title}.`,
            status: idx === 0 ? 'active' : 'locked',
            statusLabel: idx === 0 ? 'Siap Dimulai' : 'Terkunci',
            subtopics,
            checklist,
          };
        }
      );

      return NextResponse.json({
        success: true,
        modules,
        topicSummary: parsed.topicSummary || '',
        source: aiResponse.provider,
        latencyMs: aiResponse.latencyMs,
      });
    } catch (aiErr) {
      console.warn('[breakdown] AI generation failed, using fallback:', aiErr);
      return NextResponse.json({
        success: true,
        modules: buildFallbackModules(title),
        source: 'fallback',
        warning: 'AI sementara tidak tersedia. Modul default digunakan.',
      });
    }
  } catch (err) {
    console.error('[breakdown] Unexpected error:', err);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}
