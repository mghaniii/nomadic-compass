/**
 * Metadata label opsional untuk modul kurikulum Tri-Nga.
 *
 * Dipakai oleh route breakdown (normalisasi output AI) dan route persistensi
 * (`POST /api/horizon/learning-paths`) agar label seperti estimasi waktu,
 * prasyarat, dan teks tunggu tersanitasi dengan batas panjang yang sama.
 */

export const MODULE_LABEL_LIMITS = {
  durationLabel: 120,
  prerequisiteLabel: 200,
  waitingLabel: 200,
} as const;

export type ModuleMetadata = Partial<Record<keyof typeof MODULE_LABEL_LIMITS, string>>;

// C0/C1 (kecuali tab/baris baru), zero-width, soft hyphen, dan bidi override.
const CONTROL_CHARS =
  /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u00AD\u200B-\u200F\u2028\u2029\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF]/g;

/** Bersihkan label satu baris; nilai non-string/kosong menghasilkan undefined. */
export function sanitizeOptionalModuleLabel(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const cleaned = value
    .replace(CONTROL_CHARS, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength)
    .trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

/** Ambil tiga label metadata modul dengan validasi & batas panjang seragam. */
export function pickModuleMetadata(input: Record<string, unknown> | null | undefined): ModuleMetadata {
  if (!input || typeof input !== 'object') return {};
  return {
    durationLabel: sanitizeOptionalModuleLabel(
      input.durationLabel,
      MODULE_LABEL_LIMITS.durationLabel
    ),
    prerequisiteLabel: sanitizeOptionalModuleLabel(
      input.prerequisiteLabel,
      MODULE_LABEL_LIMITS.prerequisiteLabel
    ),
    waitingLabel: sanitizeOptionalModuleLabel(
      input.waitingLabel,
      MODULE_LABEL_LIMITS.waitingLabel
    ),
  };
}
