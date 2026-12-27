/**
 * Gate intent kuis Zen Focus (deterministik, murah).
 *
 * Hanya dipakai untuk memilih jalur tool vs jalur JSON Sokratis lama di chat:
 * - true  → continueSocraticDialogue boleh mencoba pass native function calling
 *           (bila provider tidak mendukung / model tidak memanggil tool, jalur
 *           JSON Sokratis lama tetap berjalan seperti biasa).
 * - false → perilaku chat normal 100% tidak berubah.
 */
const ZEN_QUIZ_INTENT_KEYWORDS = [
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

export function isZenQuizIntentMessage(text: string | null | undefined): boolean {
  if (typeof text !== 'string') return false;
  const normalized = text.toLowerCase().replace(/\s+/g, ' ').trim();
  if (!normalized) return false;
  return ZEN_QUIZ_INTENT_KEYWORDS.some((kw) => normalized.includes(kw));
}
