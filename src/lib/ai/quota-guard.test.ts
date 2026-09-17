import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { QuotaGuard } from "./quota-guard";

describe("QuotaGuard (Free-Tier-First Cost Control)", () => {
  let guard: QuotaGuard;
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    guard = new QuotaGuard();
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("checks quota and allows execution under limit", () => {
    expect(guard.checkQuota("cloudflare")).toBe(true);
    expect(guard.checkQuota("gemini")).toBe(true);
    expect(guard.checkQuota("groq")).toBe(true);
  });

  it("tracks requests and token consumption accurately", () => {
    guard.consumeQuota("cloudflare", 150);
    guard.consumeQuota("cloudflare", 250);

    const usage = guard.getUsage("cloudflare");
    expect(usage.requests).toBe(2);
    expect(usage.tokens).toBe(400);
    expect(usage.remaining).toBe(usage.limit - 2);
  });

  it("denies requests when configured limit is reached", () => {
    process.env.AI_DAILY_LIMIT_GEMINI = "3";
    const customGuard = new QuotaGuard();

    expect(customGuard.checkQuota("gemini")).toBe(true);
    customGuard.consumeQuota("gemini", 100);
    customGuard.consumeQuota("gemini", 100);
    customGuard.consumeQuota("gemini", 100);

    expect(customGuard.getUsage("gemini").requests).toBe(3);
    expect(customGuard.checkQuota("gemini")).toBe(false);
  });

  it("enforces ALLOW_PAID_LLM_FALLBACK=false by default", () => {
    delete process.env.ALLOW_PAID_LLM_FALLBACK;
    expect(guard.isPaidFallbackAllowed()).toBe(false);

    process.env.ALLOW_PAID_LLM_FALLBACK = "false";
    expect(guard.isPaidFallbackAllowed()).toBe(false);

    process.env.ALLOW_PAID_LLM_FALLBACK = "true";
    expect(guard.isPaidFallbackAllowed()).toBe(true);
  });

  it("resets quota on reset()", () => {
    guard.consumeQuota("groq", 500);
    expect(guard.getUsage("groq").requests).toBe(1);

    guard.reset("groq");
    expect(guard.getUsage("groq").requests).toBe(0);
  });

  describe("Azure OpenAI Embedding Token Budget", () => {
    it("allows embedding requests within default 100k token limit", () => {
      expect(guard.checkEmbeddingQuota(1000)).toBe(true);
      expect(guard.getEmbeddingDailyLimit()).toBe(100_000);
    });

    it("tracks embedding requests and token consumption accurately", () => {
      guard.consumeEmbeddingQuota(500);
      guard.consumeEmbeddingQuota(1500);

      const usage = guard.getEmbeddingUsage();
      expect(usage.requests).toBe(2);
      expect(usage.tokens).toBe(2000);
      expect(usage.remainingTokens).toBe(98_000);
    });

    it("denies embedding when token limit is exceeded", () => {
      process.env.AI_DAILY_LIMIT_AZURE_EMBEDDING = "2000";
      const customGuard = new QuotaGuard();

      expect(customGuard.checkEmbeddingQuota(1500)).toBe(true);
      customGuard.consumeEmbeddingQuota(1500);

      // Now 1500 tokens used out of 2000 limit. Asking for 600 more should fail.
      expect(customGuard.checkEmbeddingQuota(600)).toBe(false);
      // Asking for 500 should pass
      expect(customGuard.checkEmbeddingQuota(500)).toBe(true);
    });

    it("resets embedding usage on resetEmbedding() or full reset()", () => {
      guard.consumeEmbeddingQuota(5000);
      expect(guard.getEmbeddingUsage().tokens).toBe(5000);

      guard.resetEmbedding();
      expect(guard.getEmbeddingUsage().tokens).toBe(0);

      guard.consumeEmbeddingQuota(3000);
      guard.reset();
      expect(guard.getEmbeddingUsage().tokens).toBe(0);
    });
  });
});
