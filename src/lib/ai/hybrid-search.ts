/**
 * Nomadic Compass: 3-Tier Hybrid Search Engine
 * Master Specification v2.5.0 - Section 3.1.3 & 3.1.4
 * 
 * Hierarchy:
 * Tier 1: Internal RAG (Supabase pgvector match_knowledge_chunks, 1536D)
 * Tier 2: External Web Search via Tavily (TAVILY_API_KEY)
 * Tier 3: Zero-API-Key Best-Effort Web Search (DDGS Fallback)
 */

import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { generateEmbedding, isAzureEmbeddingConfigured } from "./azure-embedding";

export type SearchSource = "internal_rag" | "tavily_web" | "ddgs_fallback";

export interface SearchResultItem {
  id?: string;
  title: string;
  content: string;
  url?: string;
  score: number;
  source: SearchSource;
  metadata?: Record<string, unknown>;
}

export interface HybridSearchResponse {
  query: string;
  tier: 1 | 2 | 3;
  source: SearchSource;
  answer?: string;
  results: SearchResultItem[];
  latencyMs: number;
}

export interface HybridSearchOptions {
  query: string;
  learnerId?: string;
  supabaseClient?: SupabaseClient;
  matchThreshold?: number; // Default: 0.65
  maxResults?: number; // Default: 5
  forceExternal?: boolean; // If true, skips Tier 1 internal RAG
  searchDepth?: "basic" | "advanced"; // For Tavily
  timeoutMs?: number; // Default: 15_000 ms
}

// Lazy admin client fallback
let _defaultSupabaseClient: SupabaseClient | null = null;
function getDefaultSupabaseClient(): SupabaseClient | null {
  if (_defaultSupabaseClient) return _defaultSupabaseClient;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  _defaultSupabaseClient = createClient(url, key);
  return _defaultSupabaseClient;
}

export class HybridSearchEngine {
  /**
   * Tier 1: Internal RAG Search via Supabase pgvector cosine similarity
   */
  public async searchInternalRag(
    query: string,
    learnerId: string,
    supabase: SupabaseClient,
    threshold = 0.65,
    maxResults = 5
  ): Promise<SearchResultItem[]> {
    if (!isAzureEmbeddingConfigured()) {
      return [];
    }

    try {
      const queryEmbedding = await generateEmbedding(query);

      const { data, error } = await supabase.rpc("match_knowledge_chunks", {
        query_embedding: queryEmbedding,
        match_threshold: threshold,
        match_count: maxResults,
        filter_learner_id: learnerId,
      });

      if (error || !data || !Array.isArray(data)) {
        if (error) {
          console.warn("[Hybrid Search Tier 1] match_knowledge_chunks RPC error:", error.message);
        }
        return [];
      }

      return data.map((row: {
        id: string;
        source_id: string;
        chunk_index: number;
        content: string;
        metadata?: Record<string, unknown>;
        similarity: number;
      }) => ({
        id: row.id,
        title: (row.metadata?.title as string) || `Knowledge Chunk #${row.chunk_index + 1}`,
        content: row.content,
        score: Number(row.similarity.toFixed(4)),
        source: "internal_rag" as const,
        metadata: {
          sourceId: row.source_id,
          chunkIndex: row.chunk_index,
          ...row.metadata,
        },
      }));
    } catch (err: unknown) {
      console.warn("[Hybrid Search Tier 1] Internal RAG search failed:", err instanceof Error ? err.message : String(err));
      return [];
    }
  }

  /**
   * Tier 2: External Search via Tavily Search API
   */
  public async searchTavily(
    query: string,
    maxResults = 5,
    searchDepth: "basic" | "advanced" = "basic",
    timeoutMs = 10_000
  ): Promise<{ results: SearchResultItem[]; answer?: string } | null> {
    const apiKey = process.env.TAVILY_API_KEY;
    if (!apiKey) {
      return null;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: apiKey,
          query,
          max_results: maxResults,
          search_depth: searchDepth,
          include_answer: true,
        }),
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (!response.ok) {
        console.warn(`[Hybrid Search Tier 2] Tavily API returned HTTP ${response.status}`);
        return null;
      }

      const data = await response.json();
      const rawResults = data.results || [];

      const results: SearchResultItem[] = rawResults.map((item: {
        title?: string;
        url?: string;
        content?: string;
        score?: number;
      }) => ({
        title: item.title || "Hasil Pencarian Web",
        content: item.content || "",
        url: item.url,
        score: typeof item.score === "number" ? Number(item.score.toFixed(4)) : 0.8,
        source: "tavily_web" as const,
      }));

      return {
        results,
        answer: data.answer || undefined,
      };
    } catch (err: unknown) {
      clearTimeout(timer);
      console.warn("[Hybrid Search Tier 2] Tavily search error:", err instanceof Error ? err.message : String(err));
      return null;
    }
  }

  /**
   * Tier 3: Zero-API-Key Best-Effort Web Search Fallback (DDGS / DuckDuckGo Lite)
   */
  public async searchDdgsFallback(
    query: string,
    maxResults = 5,
    timeoutMs = 8_000
  ): Promise<SearchResultItem[]> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      // 1. Coba DuckDuckGo Instant Answer API terlebih dahulu (JSON response)
      const instantUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
      const res = await fetch(instantUrl, {
        headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) NomadicCompass/1.0" },
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (res.ok) {
        const data = await res.json();
        const items: SearchResultItem[] = [];

        if (data.AbstractText) {
          items.push({
            title: data.Heading || "Ikhtisar Utama",
            content: data.AbstractText,
            url: data.AbstractURL || undefined,
            score: 0.85,
            source: "ddgs_fallback",
          });
        }

        // Related topics
        if (Array.isArray(data.RelatedTopics)) {
          for (const topic of data.RelatedTopics) {
            if (items.length >= maxResults) break;
            if (topic.Text) {
              items.push({
                title: topic.FirstURL ? topic.FirstURL.split("/").pop() || "Topik Terkait" : "Topik Terkait",
                content: topic.Text,
                url: topic.FirstURL || undefined,
                score: 0.75,
                source: "ddgs_fallback",
              });
            }
          }
        }

        if (items.length > 0) {
          return items.slice(0, maxResults);
        }
      }
    } catch (err: unknown) {
      clearTimeout(timer);
      console.warn("[Hybrid Search Tier 3] DDGS Instant Answer fetch failed:", err instanceof Error ? err.message : String(err));
    }

    // Jika Instant Answer kosong atau error, return graceful informative stub
    return [
      {
        title: `Pencarian Mandiri: "${query}"`,
        content: `Tidak ditemukan hasil pencarian langsung untuk "${query}". Anda dapat memperluas kata kunci atau mencari di literatur terkait.`,
        score: 0.5,
        source: "ddgs_fallback",
      },
    ];
  }

  /**
   * Main Search Orchestrator (Tier 1 -> Tier 2 -> Tier 3)
   */
  public async search(options: HybridSearchOptions): Promise<HybridSearchResponse> {
    const startTime = Date.now();
    const query = options.query?.trim();

    if (!query) {
      return {
        query: "",
        tier: 3,
        source: "ddgs_fallback",
        results: [],
        latencyMs: 0,
      };
    }

    const maxResults = options.maxResults ?? 5;
    const matchThreshold = options.matchThreshold ?? 0.65;
    const timeoutMs = options.timeoutMs ?? 15_000;

    // ------------------------------------------------------------------------
    // TIER 1: Internal RAG Search
    // ------------------------------------------------------------------------
    if (!options.forceExternal && options.learnerId) {
      const supabase = options.supabaseClient || getDefaultSupabaseClient();
      if (supabase) {
        const internalResults = await this.searchInternalRag(
          query,
          options.learnerId,
          supabase,
          matchThreshold,
          maxResults
        );

        if (internalResults.length > 0) {
          return {
            query,
            tier: 1,
            source: "internal_rag",
            results: internalResults,
            latencyMs: Date.now() - startTime,
          };
        }
      }
    }

    // ------------------------------------------------------------------------
    // TIER 2: External Tavily Search
    // ------------------------------------------------------------------------
    const tavilyData = await this.searchTavily(
      query,
      maxResults,
      options.searchDepth ?? "basic",
      timeoutMs
    );

    if (tavilyData && tavilyData.results.length > 0) {
      return {
        query,
        tier: 2,
        source: "tavily_web",
        answer: tavilyData.answer,
        results: tavilyData.results,
        latencyMs: Date.now() - startTime,
      };
    }

    // ------------------------------------------------------------------------
    // TIER 3: Best-Effort DDGS Fallback
    // ------------------------------------------------------------------------
    const ddgsResults = await this.searchDdgsFallback(query, maxResults, timeoutMs);

    return {
      query,
      tier: 3,
      source: "ddgs_fallback",
      results: ddgsResults,
      latencyMs: Date.now() - startTime,
    };
  }
}

// Global default singleton instance
export const hybridSearchEngine = new HybridSearchEngine();
export const hybridSearch = (options: HybridSearchOptions) => hybridSearchEngine.search(options);
