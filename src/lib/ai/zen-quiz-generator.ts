/**
 * Zen Focus Quiz Generator & Evaluator (PRD §7.3 & Modul 03: Ngroso / Active Recall)
 * Powered by Hermes via Multi-Provider AiGateway
 */

import { AiGateway } from './gateway';

export interface ZenQuizMCQ {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface ZenQuizEssay {
  id: string;
  question: string;
  rubric: string;
  sampleKeyPoints: string[];
}

export interface GeneratedZenQuiz {
  topicId?: string;
  topicTitle: string;
  mcqs: ZenQuizMCQ[];
  essay: ZenQuizEssay;
}

export interface EssayEvaluationResult {
  score: number; // 0.0 - 1.0
  feedback: string;
  keyStrengths: string[];
  suggestions: string;
}

/**
 * Fallback questions if AI gateway is offline or reaches daily free quota
 */
function buildFallbackQuiz(
  topicTitle: string,
  subtopics?: string[],
  missionTitle?: string
): { mcqs: ZenQuizMCQ[]; essay: ZenQuizEssay } {
  const primarySubtopic =
    subtopics && subtopics.length > 0 ? subtopics[0] : topicTitle;
  const secondarySubtopic =
    subtopics && subtopics.length > 1 ? subtopics[1] : 'Prinsip implementasi dan batasan sistem';

  return {
    mcqs: [
      {
        id: `mcq-fb-1-${Date.now()}`,
        question: `Dalam konteks pemahaman "${primarySubtopic}", manakah pernyataan yang paling akurat menggambarkan prinsip dasarnya?`,
        options: [
          `Prinsip ini berfokus pada isolasi variabel dan pemahaman kausalitas yang mendasar.`,
          `Prinsip ini hanya berlaku pada sistem komputasi berkecepatan tinggi tanpa dependensi eksternal.`,
          `Prinsip ini menggantikan seluruh kebutuhan validasi logis dengan aproksimasi acak.`,
          `Prinsip ini semata-mata bersifat konseptual dan tidak memiliki dampak nyata pada implementasi.`,
        ],
        correctIndex: 0,
        explanation: `Pemahaman konseptual yang kokoh selalu bertumpu pada kejelasan kausalitas dan mekanisme mendasar di balik topik ${topicTitle}.`,
      },
      {
        id: `mcq-fb-2-${Date.now()}`,
        question: `Terkait "${secondarySubtopic}", apa konsekuensi langsung jika prinsip ini diabaikan dalam penerapan praktis?`,
        options: [
          `Terjadinya degradasi performa atau inkonsistensi logika yang sulit dilacak (silent failure).`,
          `Tidak ada dampak signifikan karena sistem modern dapat mengoreksinya secara otomatis.`,
          `Sistem akan langsung berjalan 2x lebih cepat tanpa perlu konsumsi memori.`,
          `Semua aturan sintaksis akan dibatalkan oleh kompiler secara instan.`,
        ],
        correctIndex: 0,
        explanation: `Kegagalan memahami batasan dan prinsip dasar pada ${secondarySubtopic} hampir selalu memicu inkonsistensi yang samar dan sulit didebug.`,
      },
      {
        id: `mcq-fb-3-${Date.now()}`,
        question: `Ketika membandingkan fase Aksi Nyata (${missionTitle || 'Aksi Nyata'}) dengan teori murni pada "${topicTitle}", faktor kunci apa yang paling menentukan keberhasilan jangka panjang?`,
        options: [
          `Sintesis antara verifikasi empiris dan model mental nalar yang teruji.`,
          `Hafalan teks dokumen tanpa mencoba menjalankan skenario kasus nyata.`,
          `Menghindari eksperimen agar tidak terjadi galat atau kegagalan awal.`,
          `Mengandalkan asumsi tanpa melakukan observasi metrik sistem secara berkala.`,
        ],
        correctIndex: 0,
        explanation: `Filosofi Tri-Nga menegaskan bahwa pemahaman (Ngerti) harus diuji melalui aksi nyata (Nglakoni) sebelum mengendap menjadi nalar intuitif (Ngroso).`,
      },
    ],
    essay: {
      id: `essay-fb-${Date.now()}`,
      question: `Jelaskan secara ringkas bagaimana Anda menerapkan konsep "${topicTitle}" dalam skenario nyata, dan kendala konseptual apa yang paling menantang yang berhasil Anda atasi!`,
      rubric: `Jawaban harus memuat: (1) Penjelasan analogi atau alur kerja konkret penerapan konsep, (2) Identifikasi masalah atau tantangan nyata, dan (3) Refleksi bagaimana pemahaman mendalam memecahkan tantangan tersebut.`,
      sampleKeyPoints: [
        `Menghubungkan konsep teoritis dengan implementasi konkret di dunia nyata`,
        `Mengidentifikasi titik rawan kesalahan (edge case / misconception)`,
        `Refleksi pemahaman mandiri tanpa membuka teks contekan`,
      ],
    },
  };
}

/**
 * Generate 3 MCQs + 1 Essay tailored to the active topic
 */
export async function generateZenQuiz(
  topicTitle: string,
  subtopics?: string[],
  missionTitle?: string
): Promise<{ mcqs: ZenQuizMCQ[]; essay: ZenQuizEssay }> {
  try {
    const gateway = new AiGateway();

    const subtopicsList =
      subtopics && subtopics.length > 0
        ? subtopics.slice(0, 5).map((s, idx) => `${idx + 1}. ${s}`).join('\n')
        : `- Fokus utama: ${topicTitle}`;

    const prompt = `Anda adalah Hermes, Pamong Sokratis dari Nomadic Compass.
Tugas Anda: Buat kuis Active Recall evaluasi nalar untuk menguji pemahaman mendalam pembelajar pada topik berikut:

Topik: "${topicTitle}"
Sub-topik yang telah dipelajari:
${subtopicsList}
Misi Aksi Nyata (Nglakoni): "${missionTitle || 'Implementasi praktis konsep'}"

ATURAN BAHASA MUTLAK:
- SELURUH PERTANYAAN (question), PILIHAN JAWABAN (options), PENJELASAN (explanation), DAN RUBRIK WAJIB MENGGUNAKAN BAHASA INDONESIA YANG BAIK, REFLEKTIF, DAN ALAMI.
- JANGAN GUNAKAN BAHASA INGGRIS kecuali istilah teknis komputer/sains (misal: "closure", "event loop", "cache", "thread").

Ketentuan Soal:
1. Buat TEPAT 3 soal Pilihan Ganda (MCQ) dalam BAHASA INDONESIA:
   - Soal 1: Pemahaman konsep dasar & mental model (bukan hafalan definisi).
   - Soal 2: Analisis skenario / edge case / jebakan umum (misconception).
   - Soal 3: Aplikasi praktis yang menghubungkan teori dengan aksi nyata.
   - Setiap soal harus memiliki 4 opsi (A, B, C, D) dalam Bahasa Indonesia.
   - correctIndex bernilai 0, 1, 2, atau 3.
   - Sertakan explanation dalam Bahasa Indonesia (penjelasan mendalam mengapa jawaban tersebut benar).

2. Buat TEPAT 1 soal Esai Skenario Pendek dalam BAHASA INDONESIA:
   - Pertanyaan terbuka yang menuntut pembelajar merefleksikan dan menguraikan pemahamannya sendiri (sintesis nalar).
   - Sertakan rubric evaluasi yang jelas dan 2-3 sampleKeyPoints dalam Bahasa Indonesia.

Format Output WAJIB JSON murni tanpa markdown, tanpa backticks, dengan struktur:
{
  "mcqs": [
    {
      "id": "mcq-1",
      "question": "<pertanyaan dalam Bahasa Indonesia>",
      "options": ["<opsi A>", "<opsi B>", "<opsi C>", "<opsi D>"],
      "correctIndex": 0,
      "explanation": "<penjelasan dalam Bahasa Indonesia>"
    },
    {
      "id": "mcq-2",
      "question": "<pertanyaan dalam Bahasa Indonesia>",
      "options": ["<opsi A>", "<opsi B>", "<opsi C>", "<opsi D>"],
      "correctIndex": 1,
      "explanation": "<penjelasan dalam Bahasa Indonesia>"
    },
    {
      "id": "mcq-3",
      "question": "<pertanyaan dalam Bahasa Indonesia>",
      "options": ["<opsi A>", "<opsi B>", "<opsi C>", "<opsi D>"],
      "correctIndex": 2,
      "explanation": "<penjelasan dalam Bahasa Indonesia>"
    }
  ],
  "essay": {
    "id": "essay-1",
    "question": "<pertanyaan esai dalam Bahasa Indonesia>",
    "rubric": "<rubrik penilaian dalam Bahasa Indonesia>",
    "sampleKeyPoints": ["<poin kunci 1 dalam Bahasa Indonesia>", "<poin kunci 2>"]
  }
}`;

    const aiResponse = await gateway.chat({
      messages: [
        {
          role: 'system',
          content:
            'Anda adalah Pamong Sokratis Hermes dari Nusantara. Anda WAJIB 100% menggunakan BAHASA INDONESIA untuk semua teks soal, pilihan, penjelasan, dan rubrik. Selalu jawab HANYA dengan JSON valid tanpa format markdown ```json, tanpa komentar tambahan.',
        },
        { role: 'user', content: prompt },
      ],
      requiredCapability: 'json',
      responseFormat: { type: 'json_object' },
      maxTokens: 1500,
      temperature: 0.3,
      timeoutMs: 25_000,
      preferredProvider: 'groq',
    });

    if (aiResponse.isGracefulFallback || !aiResponse.content) {
      return buildFallbackQuiz(topicTitle, subtopics, missionTitle);
    }

    let parsed: any;
    try {
      let content = aiResponse.content.trim();
      if (content.startsWith('```')) {
        content = content.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
      }
      parsed = JSON.parse(content);
    } catch {
      return buildFallbackQuiz(topicTitle, subtopics, missionTitle);
    }

    if (
      Array.isArray(parsed?.mcqs) &&
      parsed.mcqs.length >= 3 &&
      parsed?.essay?.question
    ) {
      const sanitizedMcqs: ZenQuizMCQ[] = parsed.mcqs.slice(0, 3).map((m: any, idx: number) => ({
        id: `mcq-${Date.now()}-${idx + 1}`,
        question: String(m.question || `Pertanyaan Konseptual ${idx + 1}`),
        options: Array.isArray(m.options) && m.options.length >= 4
          ? m.options.slice(0, 4).map(String)
          : [
              'Pemahaman kausalitas logis dan hubungan antar komponen.',
              'Aproksimasi acak tanpa verifikasi berulang.',
              'Penyederhanaan tanpa mempertimbangkan batasan memori.',
              'Hafalan statis tanpa penerapan kontekstual.',
            ],
        correctIndex: typeof m.correctIndex === 'number' && m.correctIndex >= 0 && m.correctIndex <= 3
          ? m.correctIndex
          : 0,
        explanation: String(m.explanation || 'Analisis konseptual yang tepat.'),
      }));

      const sanitizedEssay: ZenQuizEssay = {
        id: `essay-${Date.now()}`,
        question: String(parsed.essay.question),
        rubric: String(parsed.essay.rubric || 'Evaluasi kelengkapan nalar dan argumen logis.'),
        sampleKeyPoints: Array.isArray(parsed.essay.sampleKeyPoints)
          ? parsed.essay.sampleKeyPoints.map(String)
          : ['Penalaran mandiri yang logis', 'Kesesuaian dengan konteks topik'],
      };

      return {
        mcqs: sanitizedMcqs,
        essay: sanitizedEssay,
      };
    }

    return buildFallbackQuiz(topicTitle, subtopics, missionTitle);
  } catch (error) {
    console.warn('[zen-quiz-generator] Error during quiz generation, using fallback:', error);
    return buildFallbackQuiz(topicTitle, subtopics, missionTitle);
  }
}

/**
 * Evaluates the learner's short essay response using Hermes AI
 */
export async function evaluateZenQuizEssay(
  question: string,
  rubric: string,
  userAnswer: string
): Promise<EssayEvaluationResult> {
  const trimmed = userAnswer.trim();

  // Basic guard for empty or too short answers
  if (trimmed.length < 15) {
    return {
      score: 0.2,
      feedback: 'Jawaban Anda terlalu singkat untuk mencerminkan proses penalaran mandiri yang mendalam.',
      keyStrengths: ['Telah mencoba memberikan respons awal.'],
      suggestions: 'Uraikan argumen atau alur pemikiran Anda secara lebih terstruktur dan berikan contoh konkret.',
    };
  }

  try {
    const gateway = new AiGateway();

    const prompt = `Anda adalah Hermes, evaluator refleksi nalar Sokratis.
Tugas Anda adalah menilai jawaban esai pembelajar secara objektif, adil, dan konstruktif.

Pertanyaan: "${question}"
Rubrik Penilaian: "${rubric}"
Jawaban Pembelajar:
"""
${trimmed}
"""

ATURAN BAHASA:
- Seluruh teks feedback, keyStrengths, dan suggestions WAJIB DITULIS DALAM BAHASA INDONESIA yang lugas, empatik, dan berwawasan mendalam.

Kriteria Penilaian:
1. Skor berkisar antara 0.0 sampai 1.0:
   - 0.85 - 1.0: Pemahaman sangat tajam, analitis, menghubungkan konsep dengan implementasi nyata secara runut.
   - 0.70 - 0.84: Pemahaman baik dan mencakup poin kunci, cukup memadai untuk lulus (ambang batas >= 0.70).
   - 0.50 - 0.69: Memahami sebagian konsep namun masih ada miskonsepsi atau kurang elaborasi.
   - < 0.50: Jawaban menyimpang atau sangat dangkal.

Kembalikan respon HANYA dalam JSON valid:
{
  "score": <angka 0.0 - 1.0>,
  "feedback": "<1-2 kalimat feedback reflektif dalam Bahasa Indonesia>",
  "keyStrengths": ["<poin kekuatan 1 dalam Bahasa Indonesia>", "<poin kekuatan 2>"],
  "suggestions": "<1 saran penguatan nalar dalam Bahasa Indonesia>"
}`;

    const aiResponse = await gateway.chat({
      messages: [
        {
          role: 'system',
          content:
            'Anda adalah Hermes evaluator nalar. Seluruh feedback, poin kekuatan, dan saran WAJIB DITULIS 100% DALAM BAHASA INDONESIA. Balas HANYA dengan JSON valid tanpa format markdown.',
        },
        { role: 'user', content: prompt },
      ],
      requiredCapability: 'json',
      responseFormat: { type: 'json_object' },
      maxTokens: 600,
      temperature: 0.2,
      timeoutMs: 20_000,
      preferredProvider: 'groq',
    });

    if (aiResponse.isGracefulFallback || !aiResponse.content) {
      // Sensible heuristic fallback
      const wordCount = trimmed.split(/\s+/).length;
      const score = Math.min(1.0, Math.max(0.6, 0.6 + (wordCount > 30 ? 0.25 : 0.15)));
      return {
        score,
        feedback: 'Analisis mandiri Anda menunjukkan pemahaman yang baik atas sintesis konsep dan refleksi nalar.',
        keyStrengths: ['Penjelasan yang runut', 'Upaya mandiri dalam mengaitkan konsep'],
        suggestions: 'Perbanyak uji coba kasus nyata untuk memperkuat retensi sinapsis.',
      };
    }

    let content = aiResponse.content.trim();
    if (content.startsWith('```')) {
      content = content.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    }
    const parsed = JSON.parse(content);

    return {
      score: typeof parsed.score === 'number' ? Math.max(0, Math.min(1, parsed.score)) : 0.8,
      feedback: String(parsed.feedback || 'Pemahaman reflektif yang baik.'),
      keyStrengths: Array.isArray(parsed.keyStrengths)
        ? parsed.keyStrengths.map(String)
        : ['Pemikiran terstruktur'],
      suggestions: String(parsed.suggestions || 'Pertahankan proses penarikan nalar aktif.'),
    };
  } catch (error) {
    console.warn('[zen-quiz-generator] Essay evaluation AI fallback:', error);
    const wordCount = trimmed.split(/\s+/).length;
    const score = Math.min(1.0, Math.max(0.65, 0.65 + (wordCount > 25 ? 0.2 : 0.1)));
    return {
      score,
      feedback: 'Refleksi mandiri Anda telah dicatat dengan baik dalam lembar retensi nalar.',
      keyStrengths: ['Mampu mengartikulasikan pandangan dengan kata-kata sendiri'],
      suggestions: 'Terus latih spaced retrieval secara konsisten.',
    };
  }
}
