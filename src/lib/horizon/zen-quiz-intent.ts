/**
 * Deteksi intent kuis Zen Focus.
 *
 * Pendekatan hybrid agar tidak kaku (deteksi keyword mentah diganti LLM router):
 * 1. Pre-filter keyword murah (tidak memakai LLM kalau tidak ada kata kunci sama sekali).
 * 2. Jika cocok keyword, klasifikasi dengan LLM (few-shot) untuk membedakan
 *    "meminta kuis" dari "membicarakan kuis".
 * 3. Confidence threshold untuk menyaring hasil ambigu.
 * 4. Fallback ke behavior lama jika LLM gagal atau tidak tersedia.
 */

import { aiGateway } from '@/lib/ai/gateway';

export interface IntentClassification {
  intent: 'quiz' | 'chat';
  confidence: number; // 0.0 - 1.0
  reason: string;
}

const DEFAULT_CONFIDENCE_THRESHOLD = 0.7;

/** Kata kunci pre-filter: cepat, murah, tapi cukup kaku. Digunakan sebagai saringan awal. */
export const ZEN_QUIZ_INTENT_KEYWORDS = [
  'kuis',
  'quiz',
  'uji pemahaman',
  'tes pemahaman',
  'uji nalar',
  'latihan soal',
  'zen focus',
  'mulai kuis',
  'buatkan kuis',
];

export function hasQuizKeyword(message: string): boolean {
  if (typeof message !== 'string') return false;
  const normalized = message.toLowerCase().replace(/\s+/g, ' ').trim();
  if (!normalized) return false;
  return ZEN_QUIZ_INTENT_KEYWORDS.some((kw) => normalized.includes(kw));
}

/**
 * Sinkron (behavior lama): true bila pesan mengandung kata kunci kuis.
 * Dipakai sebagai fallback bila LLM tidak tersedia.
 */
export function isZenQuizIntentMessage(text: string | null | undefined): boolean {
  return hasQuizKeyword(text ?? '');
}

/**
 * Few-shot prompt untuk klasifikasi intent oleh LLM.
 */
function buildIntentPrompt(message: string): string {
  return `
Klasifikasikan intent pembelajar menjadi "quiz" atau "chat".

quiz (pembelajar MEMINTA kuis/soal untuk dikerjakan):
- "buatkan saya kuis" → quiz
- "uji pemahaman saya" → quiz
- "latihan soal zen focus" → quiz
- "mulai kuis untuk topik ini" → quiz
- "buatkan kuis tentang idempotency" → quiz

chat (pembelajar hanya MEMBICARAKAN kuis, tidak meminta kuis):
- "bagaimana cara membuat kuis yang bagus?" → chat
- "apa itu kuis zen focus?" → chat
- "tolong jelaskan materi kuis" → chat
- "buatkan saya makan siang" → chat
- "kuis itu bagus atau tidak?" → chat

Balas HANYA dalam JSON murni tanpa markdown:
{"intent": "quiz" | "chat", "confidence": 0.0 - 1.0, "reason": "alasan singkat"}

Pesan pembelajar: "${message}"
`;
}

function parseIntentResponse(content: string): IntentClassification | null {
  try {
    const cleaned = content
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
    const parsed = JSON.parse(cleaned);
    if (
      parsed &&
      typeof parsed === 'object' &&
      (parsed.intent === 'quiz' || parsed.intent === 'chat') &&
      typeof parsed.confidence === 'number'
    ) {
      return {
        intent: parsed.intent,
        confidence: Math.max(0, Math.min(1, parsed.confidence)),
        reason: typeof parsed.reason === 'string' ? parsed.reason : '',
      };
    }
  } catch {
    // abaikan
  }
  return null;
}

/**
 * Klasifikasi intent pembelajar menggunakan LLM dengan few-shot prompting.
 *
 * Alur:
 * 1. Pre-filter keyword: kalau tidak ada kata kunci sama sekali → chat (hemat biaya).
 * 2. Kalau cocok keyword → panggil LLM untuk klasifikasi.
 * 3. Terima quiz hanya bila confidence >= threshold.
 * 4. Jika LLM gagal → fallback ke behavior lama (keyword match = quiz).
 */
export async function classifyIntent(
  message: string,
  opts?: { learnerId?: string | null; confidenceThreshold?: number }
): Promise<IntentClassification> {
  const threshold = opts?.confidenceThreshold ?? DEFAULT_CONFIDENCE_THRESHOLD;

  // 1. Pre-filter murah
  if (!hasQuizKeyword(message)) {
    return { intent: 'chat', confidence: 1.0, reason: 'no keyword match' };
  }

  // 2. Klasifikasi dengan LLM
  try {
    const aiResponse = await aiGateway.chat({
      messages: [
        {
          role: 'system',
          content:
            'Anda adalah klasifikasi intent. Balas HANYA dengan JSON valid tanpa markdown, tanpa komentar tambahan.',
        },
        { role: 'user', content: buildIntentPrompt(message) },
      ],
      requiredCapability: 'json',
      responseFormat: { type: 'json_object' },
      maxTokens: 200,
      temperature: 0.1,
      preferredProvider: 'groq',
      learnerId: opts?.learnerId ?? null,
      timeoutMs: 15_000,
    });

    if (
      aiResponse.isQuotaExceeded ||
      aiResponse.isGracefulFallback ||
      !aiResponse.content
    ) {
      // Fallback ke keyword bila LLM tidak tersedia
      return {
        intent: 'quiz',
        confidence: 0.6,
        reason: 'llm unavailable, keyword fallback',
      };
    }

    const classified = parseIntentResponse(aiResponse.content);
    if (!classified) {
      return {
        intent: 'quiz',
        confidence: 0.6,
        reason: 'llm parse failed, keyword fallback',
      };
    }

    // 3. Terapkan confidence threshold
    if (classified.confidence < threshold) {
      return {
        ...classified,
        intent: 'chat',
        reason: `${classified.reason} | confidence di bawah threshold (${classified.confidence.toFixed(2)} < ${threshold.toFixed(2)})`,
      };
    }

    return classified;
  } catch (error) {
    console.warn(
      '[zen-quiz-intent] LLM classification failed, falling back to keyword:',
      error
    );
    return {
      intent: 'quiz',
      confidence: 0.6,
      reason: 'llm error, keyword fallback',
    };
  }
}
