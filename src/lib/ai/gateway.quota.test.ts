import { describe, it, expect, beforeEach, vi } from "vitest";
import { AiGateway } from "./gateway";
import type { ProviderAdapter } from "./providers";
import type { AiProvider, AiResponse, ChatCompletionOptions } from "./types";

const {
  isLearnerQuotaExempt,
  reserveUserTokens,
  settleUserTokens,
  recordUserTokenUsage,
} = vi.hoisted(() => ({
  isLearnerQuotaExempt: vi.fn(),
  reserveUserTokens: vi.fn(),
  settleUserTokens: vi.fn(),
  recordUserTokenUsage: vi.fn(),
}));

vi.mock("./user-quota", () => ({
  getUserTokenLimit: () => 30_000,
  isLearnerQuotaExempt: (...args: unknown[]) => isLearnerQuotaExempt(...args),
  reserveUserTokens: (...args: unknown[]) => reserveUserTokens(...args),
  settleUserTokens: (...args: unknown[]) => settleUserTokens(...args),
  recordUserTokenUsage: (...args: unknown[]) => recordUserTokenUsage(...args),
}));

const LEARNER = "11111111-1111-1111-1111-111111111111";

describe("AiGateway per-learner quota", () => {
  let mockAdapter: ProviderAdapter;
  let gateway: AiGateway;
  const sampleOptions: ChatCompletionOptions = {
    messages: [{ role: "user", content: "Halo Pamong" }],
    learnerId: LEARNER,
    maxTokens: 1200,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    isLearnerQuotaExempt.mockReturnValue(false);
    reserveUserTokens.mockResolvedValue({ allowed: true });
    settleUserTokens.mockReset();
    recordUserTokenUsage.mockReset();

    mockAdapter = {
      provider: "cloudflare" as AiProvider,
      defaultTextModel: "test-model",
      supports: vi.fn((cap) => cap === "text" || cap === "json"),
      isConfigured: vi.fn(() => true),
      chat: vi.fn(async (): Promise<AiResponse> => ({
        content: "Halo!",
        provider: "cloudflare",
        model: "test-model",
        usage: { totalTokens: 500 },
        latencyMs: 30,
      })),
    };

    gateway = new AiGateway({ adapters: new Map([["cloudflare", mockAdapter]]) });
  });

  it("reserves tokens before calling any provider", async () => {
    await gateway.chat(sampleOptions);

    expect(reserveUserTokens).toHaveBeenCalledWith(LEARNER, 1200);
    expect(reserveUserTokens).toHaveBeenCalledBefore(mockAdapter.chat as unknown as ReturnType<typeof vi.fn>);
    expect(recordUserTokenUsage).toHaveBeenCalledWith(
      LEARNER,
      expect.objectContaining({ status: "success", totalTokens: 500 })
    );
    expect(settleUserTokens).toHaveBeenCalledWith(LEARNER, 1200, 500);
  });

  it("blocks the call and never touches a provider when the reservation is denied", async () => {
    reserveUserTokens.mockResolvedValue({ allowed: false, resetAt: "2026-12-24T12:00:00.000Z" });

    const res = await gateway.chat(sampleOptions);

    expect(mockAdapter.chat).not.toHaveBeenCalled();
    expect(res.isQuotaExceeded).toBe(true);
    expect(res.quotaResetAt).toBe("2026-12-24T12:00:00.000Z");
    expect(res.content).toContain("Kuota");
    expect(recordUserTokenUsage).toHaveBeenCalledWith(
      LEARNER,
      expect.objectContaining({ status: "quota_exceeded" })
    );
  });

  it("refunds the reservation when every provider fails (graceful fallback)", async () => {
    vi.mocked(mockAdapter.chat).mockRejectedValue(new Error("provider down"));

    const res = await gateway.chat(sampleOptions);

    expect(res.isGracefulFallback).toBe(true);
    expect(settleUserTokens).toHaveBeenCalledWith(LEARNER, 1200, 0);
    expect(recordUserTokenUsage).toHaveBeenCalledWith(
      LEARNER,
      expect.objectContaining({ status: "fallback" })
    );
  });

  it("keeps the reservation (no refund) when the provider reports no usage", async () => {
    vi.mocked(mockAdapter.chat).mockResolvedValueOnce({
      content: "Halo!",
      provider: "cloudflare",
      model: "test-model",
      latencyMs: 30,
    });

    await gateway.chat(sampleOptions);

    expect(settleUserTokens).not.toHaveBeenCalled();
    expect(recordUserTokenUsage).toHaveBeenCalledWith(
      LEARNER,
      expect.objectContaining({ status: "success", totalTokens: 0 })
    );
  });

  it("skips quota accounting for exempt learners but still audits usage", async () => {
    isLearnerQuotaExempt.mockReturnValue(true);

    await gateway.chat(sampleOptions);

    expect(reserveUserTokens).not.toHaveBeenCalled();
    expect(settleUserTokens).not.toHaveBeenCalled();
    expect(recordUserTokenUsage).toHaveBeenCalledWith(
      LEARNER,
      expect.objectContaining({ status: "success" })
    );
  });

  it("does not touch the quota layer at all without learnerId", async () => {
    await gateway.chat({ ...sampleOptions, learnerId: undefined });

    expect(reserveUserTokens).not.toHaveBeenCalled();
    expect(recordUserTokenUsage).not.toHaveBeenCalled();
  });
});
