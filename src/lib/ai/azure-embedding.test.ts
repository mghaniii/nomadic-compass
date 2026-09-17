import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  AZURE_EMBEDDING_DIMENSIONS,
  AzureEmbeddingError,
  EmbeddingDimensionMismatchError,
  MAX_EMBEDDING_INPUT_CHARS,
  generateEmbedding,
  generateBatchEmbeddings,
  getAzureEmbeddingConfig,
  isAzureEmbeddingConfigured,
  resetAzureEmbeddingCache,
  sanitizeInputText,
  validateEmbeddingVector,
} from "./azure-embedding";
import { globalQuotaGuard } from "./quota-guard";

// Helper to create dummy vector of given length
function makeDummyVector(length: number): number[] {
  return new Array(length).fill(0.0123);
}

describe("Azure OpenAI Embedding Client (Dedicated 1536D - PRD §3.1.1)", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    resetAzureEmbeddingCache();
    globalQuotaGuard.reset();
  });

  afterEach(() => {
    process.env = originalEnv;
    resetAzureEmbeddingCache();
    globalQuotaGuard.reset();
    vi.restoreAllMocks();
  });

  describe("Configuration & Readiness", () => {
    it("reports false when credentials missing", () => {
      delete process.env.AZURE_OPENAI_API_KEY;
      delete process.env.AZURE_OPENAI_ENDPOINT;
      expect(isAzureEmbeddingConfigured()).toBe(false);
    });

    it("reports true when key and endpoint exist", () => {
      process.env.AZURE_OPENAI_API_KEY = "test-azure-key";
      process.env.AZURE_OPENAI_ENDPOINT = "https://my-resource.openai.azure.com/";
      expect(isAzureEmbeddingConfigured()).toBe(true);
    });

    it("defaults to text-embedding-3-small and 1536 dimensions", () => {
      const config = getAzureEmbeddingConfig();
      expect(config.deployment).toBe("text-embedding-3-small");
      expect(config.dimensions).toBe(1536);
      expect(config.apiVersion).toBe("2024-02-01");
    });
  });

  describe("Input Sanitization & Dimension Validation", () => {
    it("sanitizes text properly", () => {
      expect(sanitizeInputText("  Halo dunia\r\nlagi  ")).toBe("Halo dunia\nlagi");
    });

    it("throws on empty or whitespace-only text", () => {
      expect(() => sanitizeInputText("   ")).toThrow(AzureEmbeddingError);
      expect(() => sanitizeInputText("")).toThrow(AzureEmbeddingError);
    });

    it("accepts valid 1536-dimensional vector", () => {
      const validVector = makeDummyVector(AZURE_EMBEDDING_DIMENSIONS);
      expect(() => validateEmbeddingVector(validVector)).not.toThrow();
    });

    it("throws EmbeddingDimensionMismatchError when dimension != 1536 (Anti-Corruption Rule)", () => {
      const smallVector = makeDummyVector(768);
      expect(() => validateEmbeddingVector(smallVector)).toThrow(EmbeddingDimensionMismatchError);

      const largeVector = makeDummyVector(3072);
      expect(() => validateEmbeddingVector(largeVector)).toThrow(EmbeddingDimensionMismatchError);
    });

    it("throws when input text exceeds maximum character limit", () => {
      const tooLongText = "a".repeat(MAX_EMBEDDING_INPUT_CHARS + 1);
      expect(() => sanitizeInputText(tooLongText)).toThrow(AzureEmbeddingError);
      expect(() => sanitizeInputText(tooLongText)).toThrow("terlalu panjang");
    });
  });

  describe("generateEmbedding (Single)", () => {
    it("throws if credentials are not configured", async () => {
      delete process.env.AZURE_OPENAI_API_KEY;
      delete process.env.AZURE_OPENAI_ENDPOINT;

      await expect(generateEmbedding("Prinsip Heutagogi")).rejects.toThrow(
        "Kredensial Azure OpenAI Embedding belum dikonfigurasi"
      );
    });

    it("generates 1536D embedding successfully", async () => {
      process.env.AZURE_OPENAI_API_KEY = "dummy-key";
      process.env.AZURE_OPENAI_ENDPOINT = "https://dummy.openai.azure.com/";

      const mockVector = makeDummyVector(1536);

      // Mock embeddings.create on OpenAI client
      const mockCreate = vi.fn().mockResolvedValue({
        data: [{ index: 0, embedding: mockVector }],
      });

      const { getAzureEmbeddingClient } = await import("./azure-embedding");
      const client = getAzureEmbeddingClient();
      client.embeddings.create = mockCreate as unknown as typeof client.embeddings.create;

      const result = await generateEmbedding("Konsep Active Recall dan Spaced Repetition");

      expect(result).toHaveLength(1536);
      expect(mockCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          input: "Konsep Active Recall dan Spaced Repetition",
          dimensions: 1536,
        }),
        expect.any(Object)
      );
    });

    it("throws dimension mismatch error if remote API returns wrong dimensions", async () => {
      process.env.AZURE_OPENAI_API_KEY = "dummy-key";
      process.env.AZURE_OPENAI_ENDPOINT = "https://dummy.openai.azure.com/";

      const corruptVector = makeDummyVector(512); // wrong dimension!

      const mockCreate = vi.fn().mockResolvedValue({
        data: [{ index: 0, embedding: corruptVector }],
      });

      const { getAzureEmbeddingClient } = await import("./azure-embedding");
      const client = getAzureEmbeddingClient();
      client.embeddings.create = mockCreate as unknown as typeof client.embeddings.create;

      await expect(generateEmbedding("Materi Uji")).rejects.toThrow(EmbeddingDimensionMismatchError);
    });

    it("strictly refuses to failover to other providers when Azure fails (PRD §3.1.1)", async () => {
      process.env.AZURE_OPENAI_API_KEY = "dummy-key";
      process.env.AZURE_OPENAI_ENDPOINT = "https://dummy.openai.azure.com/";

      const mockCreate = vi.fn().mockRejectedValue(new Error("Azure 429 Quota Exceeded"));

      const { getAzureEmbeddingClient } = await import("./azure-embedding");
      const client = getAzureEmbeddingClient();
      client.embeddings.create = mockCreate as unknown as typeof client.embeddings.create;

      // Must throw AzureEmbeddingError directly, NOT silently fall back to Gemini/Groq
      await expect(generateEmbedding("Materi Uji")).rejects.toThrow("Azure OpenAI Embedding gagal");
    });

    it("omits dimensions parameter when model deployment is text-embedding-ada-002", async () => {
      process.env.AZURE_OPENAI_API_KEY = "dummy-key";
      process.env.AZURE_OPENAI_ENDPOINT = "https://dummy.openai.azure.com/";
      process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT_NAME = "text-embedding-ada-002";

      const mockVector = makeDummyVector(1536);
      const mockCreate = vi.fn().mockResolvedValue({
        data: [{ index: 0, embedding: mockVector }],
      });

      const { getAzureEmbeddingClient } = await import("./azure-embedding");
      const client = getAzureEmbeddingClient();
      client.embeddings.create = mockCreate as unknown as typeof client.embeddings.create;

      const result = await generateEmbedding("Materi Uji Ada");
      expect(result).toHaveLength(1536);
      expect(mockCreate).toHaveBeenCalledWith(
        {
          model: "text-embedding-ada-002",
          input: "Materi Uji Ada",
        },
        expect.any(Object)
      );
    });

    it("automatically retries without dimensions if Azure API rejects the dimensions parameter", async () => {
      process.env.AZURE_OPENAI_API_KEY = "dummy-key";
      process.env.AZURE_OPENAI_ENDPOINT = "https://dummy.openai.azure.com/";
      process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT_NAME = "custom-embedding";

      const mockVector = makeDummyVector(1536);
      // First attempt fails with dimensions error, second attempt succeeds
      const mockCreate = vi
        .fn()
        .mockRejectedValueOnce(new Error("400 Unrecognized request argument supplied: dimensions"))
        .mockResolvedValueOnce({
          data: [{ index: 0, embedding: mockVector }],
        });

      const { getAzureEmbeddingClient } = await import("./azure-embedding");
      const client = getAzureEmbeddingClient();
      client.embeddings.create = mockCreate as unknown as typeof client.embeddings.create;

      const result = await generateEmbedding("Uji Auto Retry");
      expect(result).toHaveLength(1536);
      expect(mockCreate).toHaveBeenCalledTimes(2);
      expect(mockCreate).toHaveBeenNthCalledWith(
        2,
        {
          model: "custom-embedding",
          input: "Uji Auto Retry",
        },
        expect.any(Object)
      );
    });

    it("blocks embedding generation when daily quota is exhausted", async () => {
      process.env.AZURE_OPENAI_API_KEY = "dummy-key";
      process.env.AZURE_OPENAI_ENDPOINT = "https://dummy.openai.azure.com/";
      process.env.AI_DAILY_LIMIT_AZURE_EMBEDDING = "50";

      // Consume full quota
      globalQuotaGuard.consumeEmbeddingQuota(50);

      await expect(generateEmbedding("Uji kuota habis")).rejects.toThrow(
        "Kuota harian Azure OpenAI Embedding telah tercapai"
      );
    });
  });

  describe("generateBatchEmbeddings", () => {
    it("returns empty array when given empty list", async () => {
      const result = await generateBatchEmbeddings([]);
      expect(result).toEqual([]);
    });

    it("batches multiple inputs and maintains deterministic order", async () => {
      process.env.AZURE_OPENAI_API_KEY = "dummy-key";
      process.env.AZURE_OPENAI_ENDPOINT = "https://dummy.openai.azure.com/";

      const vec0 = makeDummyVector(1536);
      const vec1 = makeDummyVector(1536);
      vec0[0] = 0.111;
      vec1[0] = 0.222;

      const mockCreate = vi.fn().mockResolvedValue({
        data: [
          { index: 1, embedding: vec1 },
          { index: 0, embedding: vec0 }, // intentionally out of order
        ],
      });

      const { getAzureEmbeddingClient } = await import("./azure-embedding");
      const client = getAzureEmbeddingClient();
      client.embeddings.create = mockCreate as unknown as typeof client.embeddings.create;

      const results = await generateBatchEmbeddings(["Teks 1", "Teks 2"]);

      expect(results).toHaveLength(2);
      expect(results[0][0]).toBe(0.111);
      expect(results[1][0]).toBe(0.222);
    });

    it("blocks batch embedding when quota is insufficient", async () => {
      process.env.AZURE_OPENAI_API_KEY = "dummy-key";
      process.env.AZURE_OPENAI_ENDPOINT = "https://dummy.openai.azure.com/";
      process.env.AI_DAILY_LIMIT_AZURE_EMBEDDING = "5";

      globalQuotaGuard.consumeEmbeddingQuota(5);

      await expect(generateBatchEmbeddings(["Teks batch 1", "Teks batch 2"])).rejects.toThrow(
        "Kuota harian Azure OpenAI Embedding tidak mencukupi"
      );
    });
  });
});
