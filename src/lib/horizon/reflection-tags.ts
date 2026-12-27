/**
 * Penanda baris `reflections` sistem (bukan refleksi belajar mandiri).
 * Dipisah dari service.ts agar bisa dipakai lapisan server tanpa menarik
 * dependensi dashboard.
 */

export const ZEN_QUIZ_REFLECTION_PREFIX = '[Refleksi Kuis Zen Focus]';
export const METADATA_ONLY_REFLECTION_PREFIX = '[Refleksi Metadata]';

function hasReflectionSentinel(notes: string, sentinel: string): boolean {
  // Toleransi tag bracket yang disisipkan di depan sentinel (mis. "[Kondisi: Tenang] ")
  // oleh reflect route — startsWith biasa akan gagal mendeteksi baris seperti itu.
  const escaped = sentinel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^(?:\\[[^\\]]*\\]\\s*)*${escaped}`).test(notes.trim());
}

export function isZenQuizReflection(notes: unknown): boolean {
  return typeof notes === 'string' && hasReflectionSentinel(notes, ZEN_QUIZ_REFLECTION_PREFIX);
}

export function isMetadataOnlyReflection(notes: unknown): boolean {
  return typeof notes === 'string' && hasReflectionSentinel(notes, METADATA_ONLY_REFLECTION_PREFIX);
}

/** Refleksi yang benar-benar ditulis pembelajar (bukan metadata/kuis sistem). */
export function isGenuineReflection(notes: unknown): boolean {
  return !isMetadataOnlyReflection(notes) && !isZenQuizReflection(notes);
}
