import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { FreeLlmApiAdapter, resolveFreeLlmApiBase } from "./providers";

describe("FreeLlmApiAdapter", () => {
  beforeEach(() => {
    vi.stubEnv("FREELLMAPI_BASE_URL", "http://203.0.113.10:3001/v1");
    vi.stubEnv("FREELLMAPI_API_KEY", "freellmapi-test-key");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe("resolveFreeLlmApiBase", () => {
    it("keeps a URL that already ends with /v1", () => {
      expect(resolveFreeLlmApiBase("http://203.0.113.10:3001/v1")).toBe(
        "http://203.0.113.10:3001/v1"
      );
    });

    it("appends /v1 when missing", () => {
      expect(resolveFreeLlmApiBase("http://203.0.113.10:3001")).toBe(
        "http://203.0.113.10:3001/v1"
      );
    });

    it("trims trailing slashes before appending /v1", () => {
      expect(resolveFreeLlmApiBase("http://203.0.113.10:3001/")).toBe(
        "http://203.0.113.10:3001/v1"
      );
      expect(resolveFreeLlmApiBase("https://proxy.example/freellmapi///")).toBe(
        "https://proxy.example/freellmapi/v1"
      );
    });

    it("leaves reverse-proxy subpaths intact", () => {
      expect(resolveFreeLlmApiBase("https://proxy.example/freellmapi/v1")).toBe(
        "https://proxy.example/freellmapi/v1"
      );
    });
  });

  describe("isConfigured", () => {
    it("returns true when base URL and API key are set", () => {
      expect(new FreeLlmApiAdapter().isConfigured()).toBe(true);
    });

    it("returns false when the API key is missing", () => {
      vi.stubEnv("FREELLMAPI_API_KEY", "");
      expect(new FreeLlmApiAdapter().isConfigured()).toBe(false);
    });

    it("returns false when the base URL is missing", () => {
      vi.stubEnv("FREELLMAPI_BASE_URL", "");
      expect(new FreeLlmApiAdapter().isConfigured()).toBe(false);
    });
  });

  describe("chat credentials guard", () => {
    it("rejects without touching the network when credentials are missing", async () => {
      vi.stubEnv("FREELLMAPI_API_KEY", "");
      const adapter = new FreeLlmApiAdapter();
      await expect(
        adapter.chat({ messages: [{ role: "user", content: "Halo" }] })
      ).rejects.toThrow("FreeLLMAPI router credentials missing");
    });
  });

  describe("model defaults", () => {
    it("routes to 'auto' by default (text and vision)", () => {
      const adapter = new FreeLlmApiAdapter();
      expect(adapter.defaultTextModel).toBe("auto");
      expect(adapter.defaultVisionModel).toBe("auto");
    });

    it("honours FREELLMAPI_MODEL / FREELLMAPI_VISION_MODEL overrides", () => {
      vi.stubEnv("FREELLMAPI_MODEL", "auto:fast");
      vi.stubEnv("FREELLMAPI_VISION_MODEL", "auto:smart");
      const adapter = new FreeLlmApiAdapter();
      expect(adapter.defaultTextModel).toBe("auto:fast");
      expect(adapter.defaultVisionModel).toBe("auto:smart");
    });
  });

  describe("supports", () => {
    it("supports text, vision, json, and tools but never stt", () => {
      const adapter = new FreeLlmApiAdapter();
      expect(adapter.supports("text")).toBe(true);
      expect(adapter.supports("vision")).toBe(true);
      expect(adapter.supports("json")).toBe(true);
      expect(adapter.supports("tools")).toBe(true);
      expect(adapter.supports("stt")).toBe(false);
    });
  });
});
