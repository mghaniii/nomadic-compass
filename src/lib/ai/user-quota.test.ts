import { describe, it, expect, beforeEach, vi } from "vitest";

const { mockRpc, mockInsert } = vi.hoisted(() => ({
  mockRpc: vi.fn(),
  mockInsert: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({
  supabaseAdmin: () => ({
    rpc: (...args: unknown[]) => mockRpc(...args),
    from: (table: string) => ({ insert: (row: unknown) => mockInsert(table, row) }),
  }),
}));

import {
  getUserTokenLimit,
  getUserTokenUsage,
  isLearnerQuotaExempt,
  recordUserTokenUsage,
  reserveUserTokens,
  secondsUntilReset,
  settleUserTokens,
} from "./user-quota";

const LEARNER = "11111111-1111-1111-1111-111111111111";
const WINDOW_START = "2026-12-24T00:00:00+07:00";

describe("user-quota", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    mockRpc.mockResolvedValue({ data: true, error: null });
    mockInsert.mockResolvedValue({ error: null });
  });

  describe("getUserTokenLimit", () => {
    it("defaults to 30000 tokens", () => {
      expect(getUserTokenLimit()).toBe(30_000);
    });

    it("honours USER_TOKEN_LIMIT_HALF_DAY override", () => {
      vi.stubEnv("USER_TOKEN_LIMIT_HALF_DAY", "15000");
      expect(getUserTokenLimit()).toBe(15_000);
    });

    it("ignores invalid override", () => {
      vi.stubEnv("USER_TOKEN_LIMIT_HALF_DAY", "bukan-angka");
      expect(getUserTokenLimit()).toBe(30_000);
    });
  });

  describe("isLearnerQuotaExempt", () => {
    it("is false without QUOTA_EXEMPT_LEARNER_IDS", () => {
      expect(isLearnerQuotaExempt(LEARNER)).toBe(false);
    });

    it("matches comma-separated ids case-insensitively", () => {
      vi.stubEnv("QUOTA_EXEMPT_LEARNER_IDS", `  ${LEARNER.toUpperCase()} ,22222222-2222  `);
      expect(isLearnerQuotaExempt(LEARNER)).toBe(true);
    });

    it("is false for an unlisted learner", () => {
      vi.stubEnv("QUOTA_EXEMPT_LEARNER_IDS", LEARNER);
      expect(isLearnerQuotaExempt("99999999-9999-9999-9999-999999999999")).toBe(false);
      expect(isLearnerQuotaExempt(null)).toBe(false);
      expect(isLearnerQuotaExempt(undefined)).toBe(false);
    });
  });

  describe("reserveUserTokens", () => {
    it("is allowed when the RPC accepts the reservation", async () => {
      const result = await reserveUserTokens(LEARNER, 1200);

      expect(result.allowed).toBe(true);
      expect(mockRpc).toHaveBeenCalledWith("consume_user_tokens", {
        p_learner_id: LEARNER,
        p_tokens: 1200,
        p_limit: 30_000,
      });
    });

    it("is denied with resetAt when the learner is over the limit", async () => {
      mockRpc
        .mockResolvedValueOnce({ data: false, error: null })
        .mockResolvedValueOnce({
          data: [{ tokens_used: 31_000, requests: 12, window_start: WINDOW_START }],
          error: null,
        });

      const result = await reserveUserTokens(LEARNER, 1200);

      expect(result.allowed).toBe(false);
      // 00:00 WIB + 12 jam = 12:00 WIB = 05:00 UTC
      expect(result.resetAt).toBe("2026-12-24T05:00:00.000Z");
      expect(result.remaining).toBe(0);
    });

    it("fails open (allowed) when the database is unreachable", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      mockRpc.mockRejectedValue(new Error("connection refused"));

      const result = await reserveUserTokens(LEARNER, 1200);

      expect(result.allowed).toBe(true);
      expect(warn).toHaveBeenCalled();
      warn.mockRestore();
    });
  });

  describe("settleUserTokens", () => {
    it("sends the difference between actual and reserved tokens", async () => {
      await settleUserTokens(LEARNER, 1200, 500);

      expect(mockRpc).toHaveBeenCalledWith("adjust_user_tokens", {
        p_learner_id: LEARNER,
        p_tokens: -700,
      });
    });

    it("does not call the RPC when the delta is zero", async () => {
      await settleUserTokens(LEARNER, 1200, 1200);

      expect(mockRpc).not.toHaveBeenCalledWith(
        "adjust_user_tokens",
        expect.anything()
      );
    });

    it("swallows errors (best-effort)", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      mockRpc.mockRejectedValue(new Error("connection refused"));

      await expect(settleUserTokens(LEARNER, 1200, 400)).resolves.toBeUndefined();
      expect(warn).toHaveBeenCalled();
      warn.mockRestore();
    });
  });

  describe("recordUserTokenUsage", () => {
    it("writes one audit row to ai_usage_events", async () => {
      await recordUserTokenUsage(LEARNER, {
        provider: "freellmapi",
        model: "deepseek/deepseek-v4.1-flash-1214-free",
        capability: "json",
        totalTokens: 512,
        latencyMs: 1234,
        status: "success",
        correlationId: "corr-1",
      });

      expect(mockInsert).toHaveBeenCalledTimes(1);
      const [table, payload] = mockInsert.mock.calls[0] as [string, Record<string, unknown>];
      expect(table).toBe("ai_usage_events");
      expect(payload).toMatchObject({
        learner_id: LEARNER,
        provider: "freellmapi",
        total_tokens: 512,
        status: "success",
        correlation_id: "corr-1",
      });
    });

    it("never throws when the audit write fails", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      mockInsert.mockRejectedValue(new Error("insert failed"));

      await expect(
        recordUserTokenUsage(LEARNER, {
          provider: "groq",
          model: "llama-3.3-70b-versatile",
          capability: "text",
          totalTokens: 0,
          status: "quota_exceeded",
        })
      ).resolves.toBeUndefined();
      expect(warn).toHaveBeenCalled();
      warn.mockRestore();
    });
  });

  describe("getUserTokenUsage", () => {
    it("computes remaining tokens and the next reset instant (+12h WIB)", async () => {
      mockRpc.mockResolvedValueOnce({
        data: [{ tokens_used: 10_000, requests: 4, window_start: WINDOW_START }],
        error: null,
      });

      const usage = await getUserTokenUsage(LEARNER);

      expect(usage).not.toBeNull();
      expect(usage!.tokensUsed).toBe(10_000);
      expect(usage!.remaining).toBe(20_000);
      // 00:00 WIB + 12 jam = 12:00 WIB hari yang sama, ekuivalen 05:00 UTC
      expect(usage!.resetAt).toBe("2026-12-24T05:00:00.000Z");
    });

    it("returns null when the learner has no recorded usage", async () => {
      mockRpc.mockResolvedValueOnce({ data: [], error: null });

      expect(await getUserTokenUsage(LEARNER)).toBeNull();
    });
  });

  describe("secondsUntilReset", () => {
    it("is undefined without a reset instant", () => {
      expect(secondsUntilReset(undefined)).toBeUndefined();
    });

    it("counts seconds and never goes negative", () => {
      const future = new Date(Date.now() + 90_000).toISOString();
      const seconds = secondsUntilReset(future);
      expect(seconds).toBeGreaterThan(80);
      expect(seconds).toBeLessThanOrEqual(90);

      expect(secondsUntilReset(new Date(Date.now() - 10_000).toISOString())).toBe(0);
    });
  });
});
