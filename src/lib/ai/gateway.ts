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

      // 4. Attempt Request
      try {
        const response = await adapter.chat(options);

        // Record success
        this.circuitBreaker.recordSuccess(provider);
        const tokens = response.usage?.totalTokens ?? 0;
        this.quotaGuard.consumeQuota(provider, tokens);

        return response;
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        console.warn(`[AI Gateway Failover] Provider ${provider} failed: ${message}`);
        this.circuitBreaker.recordFailure(provider, err);
        failureDetails[provider] = message;
      }
    }

    // 5. All providers failed - apply Graceful Degradation (PRD §3.1.4 & §3.1.5)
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
