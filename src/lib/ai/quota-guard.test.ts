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
});
