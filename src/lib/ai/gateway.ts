/**
 * Nomadic Compass: Multi-Provider AI Gateway Orchestrator
 * Master Specification v2.5.0 - Section 3.1 & 3.2
 * 
 * Free-Tier-First Failover Policy:
 * Provider A (Cloudflare) -> Provider B (Gemini) -> Provider C (Groq) -> Provider E (FreeLLMAPI router) -> Graceful Degradation
 */

import {
  AiCapability,
  AiProvider,
  AiResponse,
  ChatCompletionOptions,
  SttOptions,
  SttResponse,
} from "./types";
import {
  CloudflareAdapter,
  GeminiAdapter,
  GroqAdapter,
  XKiroAdapter,
  FreeLlmApiAdapter,
  ProviderAdapter,
} from "./providers";
import { CircuitBreaker, globalCircuitBreaker } from "./circuit-breaker";
import { QuotaGuard, globalQuotaGuard } from "./quota-guard";
import { sanitizeAiText } from "./sanitize";
import {
  getUserTokenLimit,
  isLearnerQuotaExempt,
  recordUserTokenUsage,
  reserveUserTokens,
  settleUserTokens,
} from "./user-quota";

// Estimasi token yang dipesan bila pemanggil tidak menentukan maxTokens.
// Sengaja lebih kecil dari output umum (biasanya 600-1500) supaya tidak
// menyikat kuota pembelajar dengan cadangan yang berlebihan.
const USER_QUOTA_RESERVE_DEFAULT = 1200;

/**
 * Anggaran wall-clock seluruh failover dalam satu panggilan AiGateway.
 * Mencegah 5 provider lambat berurutan melewati batas waktu serverless
 * (mis. 60s di Vercel Hobby) sehingga respons di-cancel sebelum fallback.
 */
const DEFAULT_GATEWAY_WALL_CLOCK_MS = 45_000;
const MIN_PROVIDER_ATTEMPT_MS = 2_000;
const GRACEFUL_FALLBACK_RESERVE_MS = 1_500;

export class AllAiProvidersFailedError extends Error {
  public readonly errors: Record<string, string>;

  constructor(message: string, errors: Record<string, string>) {
    super(message);
    this.name = "AllAiProvidersFailedError";
    this.errors = errors;
  }
}

export interface GatewayDependencies {
  circuitBreaker?: CircuitBreaker;
  quotaGuard?: QuotaGuard;
  adapters?: Map<AiProvider, ProviderAdapter>;
}

export class AiGateway {
  private readonly circuitBreaker: CircuitBreaker;
  private readonly quotaGuard: QuotaGuard;
  private readonly adapters: Map<AiProvider, ProviderAdapter>;

  // Default priority order
  private readonly defaultPriorityOrder: AiProvider[] = ["xkiro", "cloudflare", "gemini", "groq", "freellmapi"];

  constructor(deps: GatewayDependencies = {}) {
    this.circuitBreaker = deps.circuitBreaker ?? globalCircuitBreaker;
    this.quotaGuard = deps.quotaGuard ?? globalQuotaGuard;

    if (deps.adapters) {
      this.adapters = deps.adapters;
    } else {
      this.adapters = new Map<AiProvider, ProviderAdapter>([
        ["xkiro", new XKiroAdapter()],
        ["cloudflare", new CloudflareAdapter()],
        ["gemini", new GeminiAdapter()],
        ["groq", new GroqAdapter()],
        ["freellmapi", new FreeLlmApiAdapter()],
      ]);
    }
  }

  /**
   * Get eligible providers for a required capability in priority order
   */
  public getEligibleProviders(
    capability: AiCapability = "text",
    preferred?: AiProvider
  ): AiProvider[] {
    const hasXkiro = Boolean(process.env.XKIRO_BASE_URL || process.env.XKIRO_API_KEY);
    const priorityOrder: AiProvider[] =
      capability === "vision"
        ? ["xkiro", "gemini", "cloudflare", "freellmapi"]
        : hasXkiro
        ? ["xkiro", "groq", "gemini", "cloudflare", "freellmapi"]
        : ["cloudflare", "gemini", "groq", "xkiro", "freellmapi"];

    const candidates = priorityOrder.filter((provider) => {
      const adapter = this.adapters.get(provider);
      return adapter ? adapter.supports(capability) : false;
    });

    if (preferred && candidates.includes(preferred)) {
      return [preferred, ...candidates.filter((p) => p !== preferred)];
    }

    return candidates;
  }

  /**
   * Main completion method with automatic failover and circuit breaker protection
   */
  public async chat(options: ChatCompletionOptions): Promise<AiResponse> {
    const capability: AiCapability = options.requiredCapability ?? "text";
    const candidates = this.getEligibleProviders(capability, options.preferredProvider);

    const failureDetails: Record<string, string> = {};
    const envBudget = Number(process.env.AI_GATEWAY_WALL_CLOCK_MS);
    const wallClockBudget = Math.max(
      5_000,
      Math.min(
        options.timeoutMs ?? DEFAULT_GATEWAY_WALL_CLOCK_MS,
        Number.isFinite(envBudget) && envBudget > 0 ? envBudget : DEFAULT_GATEWAY_WALL_CLOCK_MS
      )
    );
    const deadlineMs =
      Date.now() + wallClockBudget - GRACEFUL_FALLBACK_RESERVE_MS;

    // Kuota per-learner: reserve SEBELUM provider dipanggil. Learner di
    // QUOTA_EXEMPT_LEARNER_IDS (pemilik project) tetap dicatat tapi tidak dibatasi.
    const learnerId = options.learnerId || null;
    const quotaExempt = isLearnerQuotaExempt(learnerId);
    let reservedTokens = 0;
    if (learnerId && !quotaExempt) {
      reservedTokens = options.maxTokens ?? USER_QUOTA_RESERVE_DEFAULT;
      const reservation = await reserveUserTokens(learnerId, reservedTokens);
      if (!reservation.allowed) {
        await recordUserTokenUsage(learnerId, {
          provider: "none",
          model: "quota-exceeded",
          capability,
          totalTokens: 0,
          status: "quota_exceeded",
          errorDetails: `Limit ${getUserTokenLimit()} token per jendela 12 jam WIB tercapai`,
        });
        return {
          content:
            "Kuota AI kamu untuk periode ini sudah habis. Progres dan catatan belajarmu tetap tersimpan dengan aman. Silakan coba lagi setelah kuota ter-reset.",
          provider: "cloudflare", // nominal
          model: "quota-exceeded",
          isQuotaExceeded: true,
          quotaResetAt: reservation.resetAt,
          quotaRemaining: reservation.remaining,
          latencyMs: 0,
        };
      }
    }

    for (const provider of candidates) {
      const adapter = this.adapters.get(provider);
      if (!adapter) continue;

      // 1. Check if configured
      if (!adapter.isConfigured()) {
        failureDetails[provider] = "Provider credentials not configured";
        continue;
      }

      // 2. Check Quota Guard (Free-Tier-First)
      if (!this.quotaGuard.checkQuota(provider)) {
        if (!this.quotaGuard.isPaidFallbackAllowed()) {
          console.warn(`[AI Gateway] Provider ${provider} exceeded daily free quota. Skipping to preserve zero-cost policy.`);
          failureDetails[provider] = "Daily free quota exhausted (ALLOW_PAID_LLM_FALLBACK=false)";
          continue;
        }
      }

      // 3. Check Circuit Breaker
      if (!this.circuitBreaker.canExecute(provider)) {
        const status = this.circuitBreaker.getStatus(provider);
        console.warn(`[AI Gateway] Circuit breaker for ${provider} is ${status.state}. Skipping.`);
        failureDetails[provider] = `Circuit breaker is ${status.state}`;
        continue;
      }

      // 4. Attempt Request — jangan mulai provider baru bila sisa wall-clock
      // tidak cukup; teruskan sisa anggaran bila pemanggil menetapkan timeoutMs.
      const remainingMs = deadlineMs - Date.now();
      if (remainingMs < MIN_PROVIDER_ATTEMPT_MS) {
        failureDetails[provider] = "Wall-clock budget exhausted before attempt";
        console.warn(`[AI Gateway] Wall-clock budget exhausted before ${provider}; going to graceful fallback.`);
        break;
      }
      const attemptOptions: ChatCompletionOptions =
        options.timeoutMs !== undefined
          ? { ...options, timeoutMs: Math.min(options.timeoutMs, remainingMs) }
          : options;

      try {
        const response = await adapter.chat(attemptOptions);

        // Record success
        this.circuitBreaker.recordSuccess(provider);
        const tokens = response.usage?.totalTokens ?? 0;
        this.quotaGuard.consumeQuota(provider, tokens);

        if (learnerId) {
          await recordUserTokenUsage(learnerId, {
            provider,
            model: response.model,
            capability,
            totalTokens: tokens,
            latencyMs: response.latencyMs,
            status: "success",
          });
          // Settle hanya bila provider melaporkan token aktual; bila tidak,
          // reservasi tetap dipakai (jangan mengembalikan apa yang tak terukur).
          if (!quotaExempt && response.usage?.totalTokens !== undefined) {
            await settleUserTokens(learnerId, reservedTokens, tokens);
          }
        }

        // Bersihkan tanda pisah tipografis (em dash/en dash) yang sering
        // disisipkan LLM sebelum konten keluar ke chat, WhatsApp, atau JSON.
        return {
          ...response,
          content: sanitizeAiText(response.content),
        };
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        console.warn(`[AI Gateway Failover] Provider ${provider} failed: ${message}`);
        this.circuitBreaker.recordFailure(provider, err);
        failureDetails[provider] = message;
      }
    }

    // 5. Audit + kembalikan reservasi: tidak ada provider yang melayani, jadi
    // permintaan ini tidak boleh memakan jatah pembelajar.
    if (learnerId && reservedTokens > 0 && !quotaExempt) {
      await settleUserTokens(learnerId, reservedTokens, 0);
    }
    if (learnerId) {
      await recordUserTokenUsage(learnerId, {
        provider: "none",
        model: "graceful-fallback",
        capability,
        totalTokens: 0,
        status: "fallback",
        errorDetails:
          Object.entries(failureDetails)
            .map(([provider, message]) => `${provider}: ${message}`)
            .join("; ") || "all providers failed",
      });
    }

    // 6. All providers failed - apply Graceful Degradation (PRD §3.1.4 & §3.1.5)
    if (options.throwOnError) {
      throw new AllAiProvidersFailedError(
        "Semua penyedia AI gagal merespons atau kuota habis.",
        failureDetails
      );
    }

    // Graceful response tailored to capability
    let fallbackContent: string;
    if (capability === "vision") {
      fallbackContent =
        "Maaf, analisis gambar saat ini tidak dapat diselesaikan karena kendala pada penyedia model visual kami. Mohon kirim ulang gambar atau gunakan deskripsi teks.";
    } else {
      fallbackContent =
        "Sistem sedang mengalami kendala sementara pada jaringan penyedia AI. Seluruh progres dan catatan belajarmu tetap tersimpan dengan aman. Mohon tunggu sejenak atau tanyakan kembali beberapa saat lagi.";
    }

    return {
      content: fallbackContent,
      provider: "cloudflare", // nominal
      model: "graceful-fallback",
      isGracefulFallback: true,
      latencyMs: 0,
    };
  }

  /**
   * Speech-To-Text transcription via Groq Whisper Turbo
   */
  public async transcribe(options: SttOptions): Promise<SttResponse> {
    const groqAdapter = this.adapters.get("groq");
    if (!groqAdapter || !groqAdapter.transcribe) {
      throw new Error("Provider STT (Groq) tidak tersedia dalam sistem.");
    }

    if (!groqAdapter.isConfigured()) {
      throw new Error("Kredensial Groq untuk STT belum dikonfigurasi (GROQ_API_KEY).");
    }

    if (!this.circuitBreaker.canExecute("groq")) {
      throw new Error("Layanan transkripsi suara Groq sedang dalam status circuit breaker OPEN.");
    }

    try {
      const response = await groqAdapter.transcribe(options);
      this.circuitBreaker.recordSuccess("groq");
      this.quotaGuard.consumeQuota("groq", 0);
      return response;
    } catch (err: unknown) {
      this.circuitBreaker.recordFailure("groq", err);
      const msg = err instanceof Error ? err.message : String(err);
      throw new Error(`Gagal mentranskripsi audio pesan suara: ${msg}`);
    }
  }

  /**
   * Direct access to sub-components for testing/monitoring
   */
  public getCircuitBreaker(): CircuitBreaker {
    return this.circuitBreaker;
  }

  public getQuotaGuard(): QuotaGuard {
    return this.quotaGuard;
  }
}

// Global default singleton instance
export const aiGateway = new AiGateway();
