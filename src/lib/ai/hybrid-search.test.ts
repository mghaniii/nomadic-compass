import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { HybridSearchEngine } from "./hybrid-search";
import type { SupabaseClient } from "@supabase/supabase-js";

describe("HybridSearchEngine (3-Tier Search Orchestration)", () => {
  let engine: HybridSearchEngine;
  let mockSupabase: Partial<SupabaseClient>;
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    engine = new HybridSearchEngine();

    mockSupabase = {
      rpc: vi.fn(),
    };
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.restoreAllMocks();
  });

  it("handles empty query cleanly", async () => {
    const res = await engine.search({ query: "" });
    expect(res.results).toEqual([]);
    expect(res.tier).toBe(3);
  });

  it("prioritizes Tier 1 (Internal RAG) when learnerId is provided and matches exist", async () => {
    // Mock internal RAG
    vi.spyOn(engine, "searchInternalRag").mockResolvedValueOnce([
      {
        id: "chunk-1",
        title: "Konsep Heutagogi",
        content: "Heutagogi adalah studi tentang pembelajaran mandiri.",
        score: 0.88,
        source: "internal_rag",
      },
    ]);

    const res = await engine.search({
      query: "Apa itu heutagogi?",
      learnerId: "learner-uuid-1",
      supabaseClient: mockSupabase as SupabaseClient,
    });

    expect(res.tier).toBe(1);
    expect(res.source).toBe("internal_rag");
    expect(res.results).toHaveLength(1);
    expect(res.results[0].title).toBe("Konsep Heutagogi");
  });

  it("falls back to Tier 2 (Tavily Search) when internal RAG finds no matches", async () => {
    // Tier 1 returns empty
    vi.spyOn(engine, "searchInternalRag").mockResolvedValueOnce([]);

    // Mock Tier 2 Tavily
    vi.spyOn(engine, "searchTavily").mockResolvedValueOnce({
      answer: "Heutagogi menekankan otonomi belajar.",
      results: [
        {
          title: "Heutagogy Overview",
          content: "Web search result from Tavily.",
          url: "https://example.com/heutagogy",
          score: 0.92,
          source: "tavily_web",
        },
      ],
    });

    const res = await engine.search({
      query: "Apa itu heutagogi?",
      learnerId: "learner-uuid-1",
      supabaseClient: mockSupabase as SupabaseClient,
    });

    expect(res.tier).toBe(2);
    expect(res.source).toBe("tavily_web");
    expect(res.answer).toBe("Heutagogi menekankan otonomi belajar.");
    expect(res.results).toHaveLength(1);
  });

  it("falls back to Tier 3 (DDGS) when Tier 1 is empty and Tavily is unavailable", async () => {
    // Tier 1 returns empty
    vi.spyOn(engine, "searchInternalRag").mockResolvedValueOnce([]);
    // Tier 2 returns null (e.g. key missing)
    vi.spyOn(engine, "searchTavily").mockResolvedValueOnce(null);
    // Tier 3 returns fallback
    vi.spyOn(engine, "searchDdgsFallback").mockResolvedValueOnce([
      {
        title: "Pencarian Mandiri: Heutagogi",
        content: "Hasil pencarian alternatif.",
        score: 0.75,
        source: "ddgs_fallback",
      },
    ]);

    const res = await engine.search({
      query: "Heutagogi",
      learnerId: "learner-uuid-1",
      supabaseClient: mockSupabase as SupabaseClient,
    });

    expect(res.tier).toBe(3);
    expect(res.source).toBe("ddgs_fallback");
    expect(res.results).toHaveLength(1);
  });

  it("skips Tier 1 when forceExternal is true", async () => {
    const internalSpy = vi.spyOn(engine, "searchInternalRag");

    vi.spyOn(engine, "searchTavily").mockResolvedValueOnce({
      results: [
        {
          title: "External Only",
          content: "Content",
          score: 0.9,
          source: "tavily_web",
        },
      ],
    });

    const res = await engine.search({
      query: "Global news",
      learnerId: "learner-uuid-1",
      forceExternal: true,
    });

    expect(internalSpy).not.toHaveBeenCalled();
    expect(res.tier).toBe(2);
    expect(res.source).toBe("tavily_web");
  });
});
