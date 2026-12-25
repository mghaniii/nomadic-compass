/**
 * Kuota token per-learner per jendela 12 jam WIB (00:00–11:59 / 12:00–23:59).
 *
 * Penegakan dilakukan AiGateway melalui `ChatCompletionOptions.learnerId`:
 * reserve SEBELUM panggilan provider, settle SESUDAHnya dengan token aktual
 * (delta boleh negatif = pengembalian). Helper ini sengaja fail-open: kalau
 * database tidak terjangkau, AI tetap dipanggil (ketersediaan chat lebih
 * penting daripada akurasi kuota); pengaman biaya tetap di QuotaGuard
 * provider-level. `supabaseAdmin()` dipanggil di dalam fungsi supaya modul
 * aman diimpor pada test tanpa menyentuh konfigurasi.
 */

import { supabaseAdmin } from "@/lib/supabase/admin";

export const USER_QUOTA_WINDOW_HOURS = 12;

export type AiUsageStatus = "success" | "fallback" | "failed" | "quota_exceeded";

export interface UserUsageRecord {
  provider: string;
  model: string;
  capability: string;
  totalTokens: number;
  latencyMs?: number;
  status: AiUsageStatus;
  correlationId?: string;
  errorDetails?: string;
}

export interface UserTokenUsageInfo {
  tokensUsed: number;
  requests: number;
  limit: number;
  remaining: number;
  windowStart: string;
  resetAt: string;
}

export function getUserTokenLimit(): number {
  const parsed = Number(process.env.USER_TOKEN_LIMIT_HALF_DAY);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 30_000;
}

export function isLearnerQuotaExempt(learnerId: string | null | undefined): boolean {
  if (!learnerId) return false;
  const raw = process.env.QUOTA_EXEMPT_LEARNER_IDS;
  if (!raw) return false;
  return raw
    .split(",")
    .map((id) => id.trim().toLowerCase())
    .filter(Boolean)
    .includes(learnerId.trim().toLowerCase());
}

export interface ReserveResult {
  allowed: boolean;
  /** ISO instan jendela berikutnya (hanya relevan saat allowed false) */
  resetAt?: string;
  /** Sisa token di jendela saat ini (saat allowed false) */
  remaining?: number;
}

/**
 * Pesan token dari jendela saat ini secara atomik (ON CONFLICT + row lock).
 * `allowed: false` berarti learner melampaui batas dan provider TIDAK boleh
 * dipanggil. Kegagalan DB -> allowed: true (fail-open) + log.
 */
export async function reserveUserTokens(learnerId: string, tokens: number): Promise<ReserveResult> {
  try {
    const { data, error } = await supabaseAdmin().rpc("consume_user_tokens", {
      p_learner_id: learnerId,
      p_tokens: tokens,
      p_limit: getUserTokenLimit(),
    });
    if (error) throw error;
    if (data === true) return { allowed: true };

    const usage = await getUserTokenUsage(learnerId);
    return { allowed: false, resetAt: usage?.resetAt, remaining: usage?.remaining };
  } catch (err) {
    console.warn(
      `[user-quota] reserve gagal untuk learner ${learnerId} (fail-open): ${
        err instanceof Error ? err.message : String(err)
      }`
    );
    return { allowed: true };
  }
}

/**
 * Rekonsiliasi estimasi reservasi vs token aktual (delta = actual - reserved,
 * boleh negatif = pengembalian). Best-effort: gagal hanya di-log.
 */
export async function settleUserTokens(
  learnerId: string,
  reserved: number,
  actualTokens: number
): Promise<void> {
  const delta = actualTokens - reserved;
  if (delta === 0) return;
  try {
    const { error } = await supabaseAdmin().rpc("adjust_user_tokens", {
      p_learner_id: learnerId,
      p_tokens: delta,
    });
    if (error) throw error;
  } catch (err) {
    console.warn(
      `[user-quota] settle ${delta} untuk learner ${learnerId} gagal: ${
        err instanceof Error ? err.message : String(err)
      }`
    );
  }
}

/**
 * Tulis satu baris audit ke `ai_usage_events` (tabel sudah ada sejak migrasi
 * 024 tetapi belum pernah diisi aplikasi). Best-effort: tidak pernah throw.
 */
export async function recordUserTokenUsage(learnerId: string, record: UserUsageRecord): Promise<void> {
  try {
    const { error } = await supabaseAdmin()
      .from("ai_usage_events")
      .insert({
        learner_id: learnerId,
        provider: record.provider,
        model: record.model,
        capability: record.capability,
        total_tokens: record.totalTokens,
        latency_ms: record.latencyMs ?? null,
        status: record.status,
        error_details: record.errorDetails ?? null,
        correlation_id: record.correlationId ?? null,
      });
    if (error) throw error;
  } catch (err) {
    console.warn(
      `[user-quota] audit ai_usage_events gagal untuk learner ${learnerId}: ${
        err instanceof Error ? err.message : String(err)
      }`
    );
  }
}

/**
 * Kuota learner di jendela saat ini. Null bila belum ada pemakaian tercatat.
 */
export async function getUserTokenUsage(learnerId: string): Promise<UserTokenUsageInfo | null> {
  try {
    const { data, error } = await supabaseAdmin().rpc("get_user_token_usage", {
      p_learner_id: learnerId,
    });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : null;
    if (!row) return null;

    const limit = getUserTokenLimit();
    const windowStart = new Date(row.window_start as string);
    const resetAt = new Date(windowStart.getTime() + USER_QUOTA_WINDOW_HOURS * 60 * 60 * 1000);
    return {
      tokensUsed: row.tokens_used as number,
      requests: row.requests as number,
      limit,
      remaining: Math.max(0, limit - (row.tokens_used as number)),
      windowStart: windowStart.toISOString(),
      resetAt: resetAt.toISOString(),
    };
  } catch (err) {
    console.warn(
      `[user-quota] baca kuota learner ${learnerId} gagal: ${
        err instanceof Error ? err.message : String(err)
      }`
    );
    return null;
  }
}

export function secondsUntilReset(resetAt: string | undefined): number | undefined {
  if (!resetAt) return undefined;
  const ms = new Date(resetAt).getTime() - Date.now();
  return Math.max(0, Math.ceil(ms / 1000));
}
