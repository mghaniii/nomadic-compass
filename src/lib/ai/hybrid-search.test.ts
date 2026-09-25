import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { HybridSearchEngine, sanitizePostgrestFilterTerm } from "./hybrid-search";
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

  it("uses lexical keyword fallback on knowledge_chunks when vector RPC returns empty", async () => {
    const mockFrom = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        limit: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            or: vi.fn().mockResolvedValue({
              data: [
                {
                  id: "chunk-stat-1",
                  source_id: "src-1",
                  chunk_index: 0,
                  content: "Modul rencana statistika untuk analisis data inferensial.",
                  metadata: { title: "Modul Statistika.pdf" },
                },
              ],
              error: null,
            }),
          }),
        }),
        or: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue({ data: [], error: null }),
        }),
      }),
    });

    const clientWithTable = {
      rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
      from: mockFrom,
    } as unknown as SupabaseClient;

    const results = await engine.searchInternalRag(
      "rencana statistika",
      "learner-uuid-1",
      clientWithTable,
      0.25,
      5
    );

    expect(results).toHaveLength(1);
    expect(results[0].content).toContain("rencana statistika");
    expect(results[0].source).toBe("internal_rag");
  });

  it("strictly enforces internalOnly: true and never falls back to web when internal matches are empty", async () => {
    vi.spyOn(engine, "searchInternalRag").mockResolvedValueOnce([]);
    const tavilySpy = vi.spyOn(engine, "searchTavily");
    const ddgsSpy = vi.spyOn(engine, "searchDdgsFallback");

    const res = await engine.search({
      query: "Topik bahasan yang tidak ada",
      learnerId: "learner-uuid-1",
      supabaseClient: mockSupabase as SupabaseClient,
      internalOnly: true,
    });

    expect(res.tier).toBe(1);
    expect(res.source).toBe("internal_rag");
    expect(res.results).toEqual([]);
    expect(tavilySpy).not.toHaveBeenCalled();
    expect(ddgsSpy).not.toHaveBeenCalled();
  });

  describe("Security & Hardening (SEC-VAULT-02 & SEC-VAULT-03)", () => {
    it("fails closed and immediately returns [] when learnerId is empty or whitespace without querying database", async () => {
      const mockRpc = vi.fn();
      const mockFrom = vi.fn();
      const client = { rpc: mockRpc, from: mockFrom } as unknown as SupabaseClient;

      expect(await engine.searchInternalRag("query", "", client)).toEqual([]);
      expect(await engine.searchInternalRag("query", "   ", client)).toEqual([]);
      expect(await engine.searchInternalRag("query", null as any, client)).toEqual([]);
      expect(await engine.searchInternalRag("query", undefined as any, client)).toEqual([]);

      expect(mockRpc).not.toHaveBeenCalled();
      expect(mockFrom).not.toHaveBeenCalled();
    });

    it("sanitizes PostgREST filter terms by stripping SQL LIKE wildcard _ and capping length at 64", () => {
      expect(sanitizePostgrestFilterTerm("RPS_2024")).toBe("RPS 2024");
      expect(sanitizePostgrestFilterTerm("test,term(injection).attack")).toBe("test term injection attack");
      expect(sanitizePostgrestFilterTerm("a".repeat(100))).toHaveLength(64);
    });

    it("regression test: maps class-code query 'kuis statistika TIF RP 24B' into precise variants in database query", async () => {
      let capturedOrClause = "";
      let capturedLearnerFilter = "";

      const mockFrom = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          limit: vi.fn().mockReturnValue({
            eq: vi.fn().mockImplementation((col: string, val: string) => {
              if (col === "learner_id") capturedLearnerFilter = val;
              return {
                or: vi.fn().mockImplementation((clause: string) => {
                  capturedOrClause = clause;
                  return Promise.resolve({ data: [], error: null });
                }),
              };
            }),
          }),
          or: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue({ data: [], error: null }),
          }),
        }),
      });

      const client = {
        rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
        from: mockFrom,
      } as unknown as SupabaseClient;

      await engine.searchInternalRag(
        "kuis statistika TIF RP 24B",
        "learner-uuid-1",
        client,
        0.25,
        5
      );

      expect(capturedLearnerFilter).toBe("learner-uuid-1");
      expect(capturedOrClause).toContain("content.ilike.%tif rp 24b%");
      expect(capturedOrClause).toContain("content.ilike.%24b%");
      expect(capturedOrClause).toContain("content.ilike.%statistika%");
    });
  });
});
