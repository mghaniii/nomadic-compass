import { describe, it, expect, beforeEach, vi } from "vitest";
import { AiGateway, AllAiProvidersFailedError } from "./gateway";
import { CircuitBreaker } from "./circuit-breaker";
import { QuotaGuard } from "./quota-guard";
import { ProviderAdapter } from "./providers";
import { AiProvider, ChatCompletionOptions, AiResponse } from "./types";

describe("AiGateway (Multi-Provider Orchestrator A -> B -> C)", () => {
  let circuitBreaker: CircuitBreaker;
  let quotaGuard: QuotaGuard;

  let mockCfAdapter: ProviderAdapter;
  let mockGeminiAdapter: ProviderAdapter;
  let mockGroqAdapter: ProviderAdapter;
  let mockFreeLlmAdapter: ProviderAdapter;
  let adapters: Map<AiProvider, ProviderAdapter>;
  let gateway: AiGateway;

  const sampleOptions: ChatCompletionOptions = {
    messages: [{ role: "user", content: "Halo Pamong" }],
    temperature: 0.4,
  };

  beforeEach(() => {
    circuitBreaker = new CircuitBreaker({ failureThreshold: 3, cooldownMs: 1000 });
    quotaGuard = new QuotaGuard();

    mockCfAdapter = {
      provider: "cloudflare",
      defaultTextModel: "@cf/zai-org/glm-4.7-flash",
      defaultVisionModel: "@cf/google/gemma-4-26b-a4b-it",
      supports: vi.fn((cap) => cap === "text" || cap === "vision" || cap === "json"),
      isConfigured: vi.fn(() => true),
      chat: vi.fn(async (): Promise<AiResponse> => ({
        content: "Halo dari Cloudflare!",
        provider: "cloudflare",
        model: "@cf/zai-org/glm-4.7-flash",
        latencyMs: 50,
      })),
    };

    mockGeminiAdapter = {
      provider: "gemini",
      defaultTextModel: "gemini-2.0-flash",
      defaultVisionModel: "gemini-2.0-flash",
      supports: vi.fn((cap) => cap === "text" || cap === "vision" || cap === "json" || cap === "tools"),
      isConfigured: vi.fn(() => true),
      chat: vi.fn(async (): Promise<AiResponse> => ({
        content: "Halo dari Gemini!",
        provider: "gemini",
        model: "gemini-2.0-flash",
        latencyMs: 75,
      })),
    };

    mockGroqAdapter = {
      provider: "groq",
      defaultTextModel: "llama-3.3-70b-versatile",
      defaultSttModel: "whisper-large-v3-turbo",
      // Groq does NOT support vision
      supports: vi.fn((cap) => cap === "text" || cap === "stt" || cap === "json" || cap === "tools"),
      isConfigured: vi.fn(() => true),
      chat: vi.fn(async (): Promise<AiResponse> => ({
        content: "Halo dari Groq!",
        provider: "groq",
        model: "llama-3.3-70b-versatile",
        latencyMs: 30,
      })),
      transcribe: vi.fn(async () => ({
        text: "Transkripsi suara",
        provider: "groq" as const,
        model: "whisper-large-v3-turbo",
        latencyMs: 120,
      })),
    };

    mockFreeLlmAdapter = {
      provider: "freellmapi",
      defaultTextModel: "auto",
      defaultVisionModel: "auto",
      supports: vi.fn((cap) => cap === "text" || cap === "vision" || cap === "json" || cap === "tools"),
      isConfigured: vi.fn(() => true),
      chat: vi.fn(async (): Promise<AiResponse> => ({
        content: "Halo dari FreeLLMAPI!",
        provider: "freellmapi",
        model: "auto",
        latencyMs: 200,
      })),
    };

    adapters = new Map<AiProvider, ProviderAdapter>([
      ["cloudflare", mockCfAdapter],
      ["gemini", mockGeminiAdapter],
      ["groq", mockGroqAdapter],
      ["freellmapi", mockFreeLlmAdapter],
    ]);

    gateway = new AiGateway({
      circuitBreaker,
      quotaGuard,
      adapters,
    });
  });

  it("prioritizes Provider A (Cloudflare) on healthy state", async () => {
    const res = await gateway.chat(sampleOptions);

    expect(res.provider).toBe("cloudflare");
    expect(res.content).toBe("Halo dari Cloudflare!");
    expect(mockCfAdapter.chat).toHaveBeenCalledTimes(1);
    expect(mockGeminiAdapter.chat).not.toHaveBeenCalled();
    expect(mockGroqAdapter.chat).not.toHaveBeenCalled();
  });

  it("fails over to Provider B (Gemini) when Cloudflare fails", async () => {
    vi.mocked(mockCfAdapter.chat).mockRejectedValueOnce(new Error("CF timeout 504"));

    const res = await gateway.chat(sampleOptions);

    expect(res.provider).toBe("gemini");
    expect(res.content).toBe("Halo dari Gemini!");
    expect(mockCfAdapter.chat).toHaveBeenCalledTimes(1);
    expect(mockGeminiAdapter.chat).toHaveBeenCalledTimes(1);
    expect(mockGroqAdapter.chat).not.toHaveBeenCalled();
  });

  it("fails over to Provider C (Groq) when Cloudflare and Gemini fail", async () => {
    vi.mocked(mockCfAdapter.chat).mockRejectedValueOnce(new Error("CF timeout 504"));
    vi.mocked(mockGeminiAdapter.chat).mockRejectedValueOnce(new Error("Gemini 429 quota"));

    const res = await gateway.chat(sampleOptions);

    expect(res.provider).toBe("groq");
    expect(res.content).toBe("Halo dari Groq!");
    expect(mockCfAdapter.chat).toHaveBeenCalledTimes(1);
    expect(mockGeminiAdapter.chat).toHaveBeenCalledTimes(1);
    expect(mockGroqAdapter.chat).toHaveBeenCalledTimes(1);
  });

  it("returns graceful degradation when ALL providers fail (default mode)", async () => {
    vi.mocked(mockCfAdapter.chat).mockRejectedValueOnce(new Error("CF down"));
    vi.mocked(mockGeminiAdapter.chat).mockRejectedValueOnce(new Error("Gemini down"));
    vi.mocked(mockGroqAdapter.chat).mockRejectedValueOnce(new Error("Groq down"));
    vi.mocked(mockFreeLlmAdapter.chat).mockRejectedValueOnce(new Error("Router VPS down"));

    const res = await gateway.chat(sampleOptions);

    expect(res.isGracefulFallback).toBe(true);
    expect(res.content).toContain("Sistem sedang mengalami kendala");
  });

  it("throws AllAiProvidersFailedError when throwOnError=true and all fail", async () => {
    vi.mocked(mockCfAdapter.chat).mockRejectedValueOnce(new Error("CF down"));
    vi.mocked(mockGeminiAdapter.chat).mockRejectedValueOnce(new Error("Gemini down"));
    vi.mocked(mockGroqAdapter.chat).mockRejectedValueOnce(new Error("Groq down"));
    vi.mocked(mockFreeLlmAdapter.chat).mockRejectedValueOnce(new Error("Router VPS down"));

    await expect(
      gateway.chat({ ...sampleOptions, throwOnError: true })
    ).rejects.toThrow(AllAiProvidersFailedError);
  });

  it("fails over to Provider E (FreeLLMAPI router) when A, B, and C all fail — final fallback", async () => {
    vi.mocked(mockCfAdapter.chat).mockRejectedValueOnce(new Error("CF down"));
    vi.mocked(mockGeminiAdapter.chat).mockRejectedValueOnce(new Error("Gemini down"));
    vi.mocked(mockGroqAdapter.chat).mockRejectedValueOnce(new Error("Groq down"));

    const res = await gateway.chat(sampleOptions);

    expect(res.provider).toBe("freellmapi");
    expect(res.content).toBe("Halo dari FreeLLMAPI!");
    expect(mockCfAdapter.chat).toHaveBeenCalledTimes(1);
    expect(mockGeminiAdapter.chat).toHaveBeenCalledTimes(1);
    expect(mockGroqAdapter.chat).toHaveBeenCalledTimes(1);
    expect(mockFreeLlmAdapter.chat).toHaveBeenCalledTimes(1);
  });

  it("enforces Vision Capability routing: NEVER routes vision to Groq (PRD §3.1.3)", async () => {
    const eligible = gateway.getEligibleProviders("vision");
    expect(eligible).toContain("cloudflare");
    expect(eligible).toContain("gemini");
    expect(eligible).toContain("freellmapi");
    expect(eligible).not.toContain("groq");

    // If CF fails on vision, Gemini is tried; FreeLLMAPI is the last vision resort;
    // Groq is skipped even if everyone else fails
    vi.mocked(mockCfAdapter.chat).mockRejectedValueOnce(new Error("CF vision error"));
    vi.mocked(mockGeminiAdapter.chat).mockRejectedValueOnce(new Error("Gemini vision error"));
    vi.mocked(mockFreeLlmAdapter.chat).mockRejectedValueOnce(new Error("Router vision error"));

    const res = await gateway.chat({
      ...sampleOptions,
      requiredCapability: "vision",
    });

    expect(mockCfAdapter.chat).toHaveBeenCalledTimes(1);
    expect(mockGeminiAdapter.chat).toHaveBeenCalledTimes(1);
    expect(mockFreeLlmAdapter.chat).toHaveBeenCalledTimes(1);
    expect(mockGroqAdapter.chat).not.toHaveBeenCalled();
    expect(res.isGracefulFallback).toBe(true);
    expect(res.content).toContain("analisis gambar saat ini tidak dapat diselesaikan");
  });

  it("skips provider when Circuit Breaker is OPEN", async () => {
    // Trip Cloudflare circuit breaker
    circuitBreaker.recordFailure("cloudflare");
    circuitBreaker.recordFailure("cloudflare");
    circuitBreaker.recordFailure("cloudflare");

    expect(circuitBreaker.canExecute("cloudflare")).toBe(false);

    const res = await gateway.chat(sampleOptions);

    // Should skip CF and call Gemini directly
    expect(res.provider).toBe("gemini");
    expect(mockCfAdapter.chat).not.toHaveBeenCalled();
    expect(mockGeminiAdapter.chat).toHaveBeenCalledTimes(1);
  });

  it("skips unconfigured providers", async () => {
    vi.mocked(mockCfAdapter.isConfigured).mockReturnValue(false);

    const res = await gateway.chat(sampleOptions);

    expect(res.provider).toBe("gemini");
    expect(mockCfAdapter.chat).not.toHaveBeenCalled();
    expect(mockGeminiAdapter.chat).toHaveBeenCalledTimes(1);
  });

  it("stops trying providers and degrades gracefully when wall-clock budget is exhausted", async () => {
    // Cloudflare hangs until its (short) timeout, then fails; the remaining
    // budget is too small for another provider attempt.
    vi.mocked(mockCfAdapter.chat).mockImplementationOnce(
      (opts?: { timeoutMs?: number }) =>
        new Promise((_resolve, reject) => {
          const wait = opts?.timeoutMs ?? 5_000;
          setTimeout(() => reject(new Error("CF timeout")), wait);
        })
    );

    const res = await gateway.chat({ ...sampleOptions, timeoutMs: 3_000 });

    expect(res.isGracefulFallback).toBe(true);
    expect(mockCfAdapter.chat).toHaveBeenCalledTimes(1);
    // Gemini/Groq/router never got a chance: budget was consumed by CF.
    expect(mockGeminiAdapter.chat).not.toHaveBeenCalled();
    expect(mockGroqAdapter.chat).not.toHaveBeenCalled();
    expect(mockFreeLlmAdapter.chat).not.toHaveBeenCalled();
  });

  it("caps per-provider timeout at the remaining wall-clock budget", async () => {
    vi.mocked(mockCfAdapter.chat).mockRejectedValueOnce(new Error("CF down"));

    const res = await gateway.chat({ ...sampleOptions, timeoutMs: 40_000 });

    expect(res.provider).toBe("gemini");
    const cfOptions = vi.mocked(mockCfAdapter.chat).mock.calls[0][0];
    const geminiOptions = vi.mocked(mockGeminiAdapter.chat).mock.calls[0][0];
    // Provider pertama: anggaran 40s dikurangi cadangan graceful 1.5s.
    expect(cfOptions.timeoutMs).toBeGreaterThanOrEqual(38_000);
    expect(cfOptions.timeoutMs).toBeLessThanOrEqual(38_500);
    // Provider berikutnya: sisa anggaran yang tersisa (selalu > 0, <= anggaran).
    expect(geminiOptions.timeoutMs).toBeLessThanOrEqual(38_500);
    expect(geminiOptions.timeoutMs).toBeGreaterThan(0);
  });

  it("transcribes audio via Groq Whisper", async () => {
    const res = await gateway.transcribe({
      audio: Buffer.from("fake-audio"),
      language: "id",
    });

    expect(res.text).toBe("Transkripsi suara");
    expect(res.provider).toBe("groq");
    expect(mockGroqAdapter.transcribe).toHaveBeenCalledTimes(1);
  });

  it("sanitizes em dash from provider content before returning it", async () => {
    vi.mocked(mockCfAdapter.chat).mockResolvedValueOnce({
      content: "Konsep utama — penjelasan singkat 2020–2025.",
      provider: "cloudflare",
      model: "@cf/zai-org/glm-4.7-flash",
      latencyMs: 40,
    });

    const res = await gateway.chat(sampleOptions);

    expect(res.content).toBe("Konsep utama - penjelasan singkat 2020-2025.");
    expect(res.content).not.toMatch(/[\u2012-\u2015]/);
  });
});
