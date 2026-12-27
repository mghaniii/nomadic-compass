/**
 * Nomadic Compass: Active Recall & Ebbinghaus Heuristic Engine
 * Sesuai PRD.md §4.6 & Database Migration 024 (Nomadic Compass Core).
 *
 * Formula kurva peluruhan eksponensial:
 * R = exp(-elapsed_hours / stability_hours)
 *
 * Di mana:
 * - R: Perkiraan retensi (skala 0.0 s/d 1.0)
 * - elapsed_hours: Waktu yang telah berlalu sejak peninjauan terakhir
 * - stability_hours: Daya tahan ingatan dalam jam (default 24h, lulus kuis 72h)
 * - Memory Fog: R < 0.60
 * - Terjaga (Preserved): R >= 0.70
 */

export const ACTIVE_RECALL_CONFIG = {
  /** Stabilitas awal konsep baru yang belum diuji secara mendalam (24 jam) */
  DEFAULT_STABILITY_HOURS: 24.0,

  /** Stabilitas awal setelah berhasil lulus kuis evaluasi pertama kali (72 jam) */
  FIRST_PASS_STABILITY_HOURS: 72.0,

  /** Pengali stabilitas saat lulus berturut-turut pada sesi tinjauan berikutnya (2.2x lipat) */
  STABILITY_MULTIPLIER_SUCCESS: 2.2,

  /** Faktor penalti stabilitas jika gagal pada ulasan berikutnya (0.6x lipat) */
  STABILITY_PENALTY_FAILURE: 0.6,

  /** Batas atas stabilitas maksimum untuk satu konsep (~180 hari / 4320 jam) */
  MAX_STABILITY_HOURS: 4320.0,

  /** Ambang batas Memory Fog sesuai PRD §4.6 (R < 0.60) */
  MEMORY_FOG_THRESHOLD: 0.60,

  /** Ambang batas status aman / Terjaga di dashboard UI (R >= 0.70) */
  PRESERVED_THRESHOLD: 0.70,

  /** Batas bawah retensi matematis agar tidak pernah 0 mutlak (5%) */
  MIN_RETENTION_FLOOR: 0.05,

  /** Skor minimum untuk dinyatakan lulus kuis komposit (70%) */
  PASSING_SCORE: 0.70,
} as const;

export interface EbbinghausRetentionParams {
  lastReviewedAt?: string | Date | null;
  createdAt?: string | Date | null;
  stabilityHours?: number | null;
  baseRetention?: number | null;
  referenceNowMs?: number;
}

/**
 * Menghitung estimasi retensi memori terkini menggunakan model peluruhan eksponensial.
 * R = baseRetention * exp(-elapsed_hours / stability_hours)
 */
export function calculateEbbinghausRetention({
  lastReviewedAt,
  createdAt,
  stabilityHours,
  baseRetention = 1.0,
  referenceNowMs = Date.now(),
}: EbbinghausRetentionParams): {
  retention: number;
  retentionPercent: number;
  elapsedHours: number;
  stabilityHours: number;
  isMemoryFog: boolean;
  isPreserved: boolean;
} {
  const timeString = lastReviewedAt || createdAt;
  const timeMs = timeString ? new Date(timeString).getTime() : referenceNowMs;
  const validTimeMs = Number.isNaN(timeMs) ? referenceNowMs : timeMs;

  const elapsedMs = Math.max(0, referenceNowMs - validTimeMs);
  const elapsedHours = Number((elapsedMs / (1000 * 60 * 60)).toFixed(2));

  const stability = Math.max(
    1.0,
    typeof stabilityHours === 'number' && !Number.isNaN(stabilityHours) && stabilityHours > 0
      ? stabilityHours
      : ACTIVE_RECALL_CONFIG.DEFAULT_STABILITY_HOURS
  );

  const base = Math.min(
    1.0,
    Math.max(
      ACTIVE_RECALL_CONFIG.MIN_RETENTION_FLOOR,
      typeof baseRetention === 'number' && !Number.isNaN(baseRetention) ? baseRetention : 1.0
    )
  );

  // R = base * exp(-elapsed_hours / stability)
  const rawRetention = base * Math.exp(-elapsedHours / stability);
  const retention = Number(
    Math.min(1.0, Math.max(ACTIVE_RECALL_CONFIG.MIN_RETENTION_FLOOR, rawRetention)).toFixed(4)
  );
  const retentionPercent = Math.round(retention * 100);

  const isMemoryFog = retention < ACTIVE_RECALL_CONFIG.MEMORY_FOG_THRESHOLD;
  const isPreserved = retention >= ACTIVE_RECALL_CONFIG.PRESERVED_THRESHOLD;

  return {
    retention,
    retentionPercent,
    elapsedHours,
    stabilityHours: stability,
    isMemoryFog,
    isPreserved,
  };
}

/**
 * Menghitung stabilitas ingatan baru setelah pengulangan (Active Recall event).
 * Sesuai PRD §4.6: "Successful recall increases stability. Failure decreases stability."
 */
export function calculateNextStability(
  currentStabilityHours: number | null | undefined,
  score: number,
  isFirstReview = false
): number {
  const current = Math.max(
    1.0,
    typeof currentStabilityHours === 'number' && currentStabilityHours > 0
      ? currentStabilityHours
      : ACTIVE_RECALL_CONFIG.DEFAULT_STABILITY_HOURS
  );

  const passed = score >= ACTIVE_RECALL_CONFIG.PASSING_SCORE;

  if (passed) {
    if (isFirstReview || current <= ACTIVE_RECALL_CONFIG.DEFAULT_STABILITY_HOURS) {
      return ACTIVE_RECALL_CONFIG.FIRST_PASS_STABILITY_HOURS;
    }
    // Pengulangan sukses berikutnya meningkatkan stabilitas sebesar 2.2x
    const next = current * ACTIVE_RECALL_CONFIG.STABILITY_MULTIPLIER_SUCCESS;
    return Number(Math.min(ACTIVE_RECALL_CONFIG.MAX_STABILITY_HOURS, next).toFixed(2));
  }

  // Jika gagal, stabilitas dipangkas
  const penalty = current * ACTIVE_RECALL_CONFIG.STABILITY_PENALTY_FAILURE;
  return Number(Math.max(ACTIVE_RECALL_CONFIG.DEFAULT_STABILITY_HOURS, penalty).toFixed(2));
}

/**
 * Jarak (jam) sampai retensi diperkirakan turun ke ambang Terjaga (70%).
 * R(t) = exp(-t / S) = PRESERVED_THRESHOLD  =>  t = S * ln(1 / threshold).
 * Minimal 1 jam agar kartu yang baru diuji tidak langsung due kembali.
 */
export function calculateNextReviewDelayHours(
  stabilityHours: number | null | undefined
): number {
  const stability =
    typeof stabilityHours === 'number' &&
    Number.isFinite(stabilityHours) &&
    stabilityHours > 0
      ? stabilityHours
      : ACTIVE_RECALL_CONFIG.DEFAULT_STABILITY_HOURS;
  const delay =
    stability * Math.log(1 / ACTIVE_RECALL_CONFIG.PRESERVED_THRESHOLD);
  return Math.max(1, Number(delay.toFixed(2)));
}

/**
 * Waktu tinjauan berikutnya (ISO string) berdasarkan stabilitas ingatan.
 * Lihat D9 rencana Active Recall per subtopik.
 */
export function calculateNextReviewAt(
  stabilityHours: number | null | undefined,
  fromMs: number = Date.now()
): string {
  const anchor = Number.isFinite(fromMs) ? fromMs : Date.now();
  const delayHours = calculateNextReviewDelayHours(stabilityHours);
  return new Date(anchor + delayHours * 60 * 60 * 1000).toISOString();
}
