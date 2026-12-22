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
  private embeddingUsage: DailyUsage = { date: "", requests: 0, tokens: 0 };
  private readonly defaultLimits: Record<AiProvider, number> = {
    cloudflare: 10_000, // Workers AI free tier generous allowance
    gemini: 1_500,      // Gemini API free tier RPD
    groq: 14_400,       // Groq free tier limit
    xkiro: 10_000,      // xkiro free tier allowance
    freellmapi: 10_000, // self-hosted router aggregating free tiers (final fallback)
  };
  private readonly defaultEmbeddingTokenLimit = 100_000; // 100k tokens/day (~$0.002 on Azure)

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

  private getEmbeddingUsageInternal(): DailyUsage {
    const today = this.getTodayUtc();
    if (this.embeddingUsage.date !== today) {
      this.embeddingUsage = { date: today, requests: 0, tokens: 0 };
    }
    return this.embeddingUsage;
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
   * Get configured daily token limit for Azure OpenAI Embedding
   */
  public getEmbeddingDailyLimit(): number {
    const envVal = process.env.AI_DAILY_LIMIT_AZURE_EMBEDDING;
    if (envVal) {
      const parsed = parseInt(envVal, 10);
      if (!isNaN(parsed) && parsed > 0) return parsed;
    }
    return this.defaultEmbeddingTokenLimit;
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
   * Check whether Azure OpenAI Embedding is within its daily token budget.
   */
  public checkEmbeddingQuota(estimatedTokens = 0): boolean {
    const usage = this.getEmbeddingUsageInternal();
    const limit = this.getEmbeddingDailyLimit();
    return (usage.tokens + Math.max(0, estimatedTokens)) <= limit;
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
   * Consume token budget for Azure OpenAI Embedding.
   */
  public consumeEmbeddingQuota(tokens = 0): void {
    const usage = this.getEmbeddingUsageInternal();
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
   * Return current token usage status for Azure OpenAI Embedding
   */
  public getEmbeddingUsage(): { date: string; requests: number; tokens: number; limit: number; remainingTokens: number } {
    const usage = this.getEmbeddingUsageInternal();
    const limit = this.getEmbeddingDailyLimit();
    return {
      date: usage.date,
      requests: usage.requests,
      tokens: usage.tokens,
      limit,
      remainingTokens: Math.max(0, limit - usage.tokens),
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
      this.embeddingUsage = { date: "", requests: 0, tokens: 0 };
    }
  }

  public resetEmbedding(): void {
    this.embeddingUsage = { date: "", requests: 0, tokens: 0 };
  }
}

// Global default singleton instance
export const globalQuotaGuard = new QuotaGuard();
