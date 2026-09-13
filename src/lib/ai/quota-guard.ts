/**
 * Nomadic Compass: In-Memory Quota Guard & Cost Safety
 * Master Specification v2.5.0 - Section 3.1.5
 * 
 * Enforces Free-Tier-First policy:
 * - Default: ALLOW_PAID_LLM_FALLBACK=false
 * - Tracks daily requests & token usage per provider
 * - Strictly prevents silent activation of paid APIs
 */

import { AiProvider } from "./types";

interface DailyUsage {
  date: string; // YYYY-MM-DD UTC
  requests: number;
  tokens: number;
}

export interface QuotaLimits {
  dailyRequests?: number;
}

export class QuotaGuard {
  private readonly usage: Map<AiProvider, DailyUsage> = new Map();
  private readonly defaultLimits: Record<AiProvider, number> = {
    cloudflare: 10_000, // Workers AI free tier generous allowance
    gemini: 1_500,      // Gemini API free tier RPD
    groq: 14_400,       // Groq free tier limit
  };

  private getTodayUtc(): string {
    return new Date().toISOString().slice(0, 10);
  }

  private getUsageInternal(provider: AiProvider): DailyUsage {
    const today = this.getTodayUtc();
    let current = this.usage.get(provider);
    if (!current || current.date !== today) {
      current = { date: today, requests: 0, tokens: 0 };
      this.usage.set(provider, current);
    }
    return current;
  }

  /**
   * Get configured daily limit for a provider (env override or default)
   */
  public getDailyLimit(provider: AiProvider): number {
    const envVarName = `AI_DAILY_LIMIT_${provider.toUpperCase()}`;
    const envVal = process.env[envVarName];
    if (envVal) {
      const parsed = parseInt(envVal, 10);
      if (!isNaN(parsed) && parsed > 0) return parsed;
    }
    return this.defaultLimits[provider];
  }

  /**
   * Check whether a provider is still within its daily free quota.
   */
  public checkQuota(provider: AiProvider): boolean {
    const usage = this.getUsageInternal(provider);
    const limit = this.getDailyLimit(provider);
    return usage.requests < limit;
  }

  /**
   * Consume quota when a request succeeds.
   */
  public consumeQuota(provider: AiProvider, tokens = 0): void {
    const usage = this.getUsageInternal(provider);
    usage.requests += 1;
    usage.tokens += Math.max(0, tokens);
  }

  /**
   * Return current usage status for a provider
   */
  public getUsage(provider: AiProvider): { date: string; requests: number; tokens: number; limit: number; remaining: number } {
    const usage = this.getUsageInternal(provider);
    const limit = this.getDailyLimit(provider);
    return {
      date: usage.date,
      requests: usage.requests,
      tokens: usage.tokens,
      limit,
      remaining: Math.max(0, limit - usage.requests),
    };
  }

  /**
   * Cost Control Rule: ALLOW_PAID_LLM_FALLBACK is FALSE by default.
   * Never switch to paid billing unless explicitly enabled in configuration.
   */
  public isPaidFallbackAllowed(): boolean {
    return process.env.ALLOW_PAID_LLM_FALLBACK === "true";
  }

  /**
   * Reset quota counter (useful for unit testing)
   */
  public reset(provider?: AiProvider): void {
    if (provider) {
      this.usage.delete(provider);
    } else {
      this.usage.clear();
    }
  }
}

// Global default singleton instance
export const globalQuotaGuard = new QuotaGuard();
