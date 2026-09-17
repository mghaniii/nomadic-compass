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
  matchThreshold?: number; // Default: 0.25
  maxResults?: number; // Default: 5
  forceExternal?: boolean; // If true, skips Tier 1 internal RAG
  internalOnly?: boolean; // If true, never falls back to Tier 2 (Tavily) or Tier 3 (DDGS)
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
   * Tier 1: Internal RAG Search via Supabase pgvector cosine similarity + Keyword Lexical Search
   */
  public async searchInternalRag(
    query: string,
    learnerId: string,
    supabase: SupabaseClient,
    threshold = 0.25,
    maxResults = 5
  ): Promise<SearchResultItem[]> {
    const resultsMap = new Map<string, SearchResultItem>();

    // 1. Vector semantic search via Azure OpenAI 1536D embedding and pgvector RPC
    if (isAzureEmbeddingConfigured()) {
      try {
        const queryEmbedding = await generateEmbedding(query);

        // First attempt: with learnerId filter if provided
        const rpcParams: Record<string, unknown> = {
          query_embedding: queryEmbedding,
          match_threshold: threshold,
          match_count: maxResults,
        };
        if (learnerId) {
          rpcParams.filter_learner_id = learnerId;
        }

        let { data, error } = await supabase.rpc("match_knowledge_chunks", rpcParams);

        // Fallback RPC attempt without learner filter if zero results and learner filter was used
        if ((error || !data || data.length === 0) && learnerId) {
          const fallbackRpc = await supabase.rpc("match_knowledge_chunks", {
            query_embedding: queryEmbedding,
            match_threshold: threshold,
            match_count: maxResults,
          });
          if (!fallbackRpc.error && Array.isArray(fallbackRpc.data) && fallbackRpc.data.length > 0) {
            data = fallbackRpc.data;
            error = null;
          }
        }

        if (!error && Array.isArray(data) && data.length > 0) {
          for (const row of data) {
            const item: SearchResultItem = {
              id: row.id,
              title: (row.metadata?.title as string) || `Knowledge Chunk #${(row.chunk_index ?? 0) + 1}`,
              content: row.content,
              score: Number(row.similarity?.toFixed(4) || 0.75),
              source: "internal_rag",
              metadata: {
                sourceId: row.source_id,
                chunkIndex: row.chunk_index,
                ...row.metadata,
              },
            };
            resultsMap.set(row.id, item);
          }
        }
      } catch (err: unknown) {
        console.warn("[Hybrid Search Tier 1] Vector search warning:", err instanceof Error ? err.message : String(err));
      }
    }

    // 2. Precision Content & Class Code Search (Prioritizes specific class/course terms)
    // Normalize spacing in class codes like "24 b" -> "24b" and "tif rp 24b"
    const normalizedQuery = query.toLowerCase().replace(/(\d{2})\s+([a-z])\b/gi, "$1$2");

    // Detect exact class code pattern (e.g. "TIF RP 24B", "TIF RP 24 B", "TI RP 22B", "DKV RM 22", "TIF 24B")
    const classCodeMatch = normalizedQuery.match(/\b([a-z]{2,4}(?:\s*(?:rp|rm|p|m|bli))?\s*\d{2}[a-z]?)\b/i);
    const rawClassCode = classCodeMatch ? classCodeMatch[1].trim().toLowerCase() : null;

    // Generate class code variants (e.g., "tif rp 24b", "tif rp 24 b", "tif rp 24", "24b")
    const targetClassVariants: string[] = [];
    if (rawClassCode) {
      targetClassVariants.push(rawClassCode);
      targetClassVariants.push(rawClassCode.replace(/\s+/g, " "));
      targetClassVariants.push(rawClassCode.replace(/\s+/g, ""));
      // If code does not specify RP or RM, add regular program variants for university schedule lookup
      if (!rawClassCode.includes("rp") && !rawClassCode.includes("rm")) {
        targetClassVariants.push(rawClassCode.replace(/([a-z]{2,4})\s*(\d{2}[a-z]?)/i, "$1 rp $2"));
        targetClassVariants.push(rawClassCode.replace(/([a-z]{2,4})\s*(\d{2}[a-z]?)/i, "$1 rm $2"));
      }
      const baseCodeMatch = rawClassCode.match(/([a-z]{2,4}\s*(?:rp|rm|p|m|bli)?\s*\d{2})/i);
      if (baseCodeMatch) {
        targetClassVariants.push(baseCodeMatch[1]);
      }
    }

    // Stop words to distinguish specific queries ("TIF", "RP", "24B", "Statistika") from generic filler
    const stopWords = new Set([
      "jadwal", "kuliah", "untuk", "kelas", "pada", "dari", "yang", "dan", "atau",
      "apa", "hari", "jam", "ruang", "dokumen", "file", "tolong", "bantu", "cari", "semester"
    ]);

    const rawTokens = normalizedQuery
      .replace(/[^\w\s]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length > 0);

    // Exclude stop words and standalone 1-character tokens to avoid matching arbitrary letters like wildcard "b"
    const specificTerms = rawTokens.filter((t) => !stopWords.has(t) && t.length >= 2);
    const searchTargetTerms = specificTerms.length > 0 ? specificTerms : rawTokens.filter((t) => t.length >= 2);

    // List of known short prodi codes that need word-boundary protection against substrings like "kreatif"
    const knownProdiCodes = new Set(["tif", "dkv", "ti", "si", "mi", "ts", "te", "tk", "mb"]);

    const candidateScanLimit = Math.max(80, maxResults * 10);

    if (searchTargetTerms.length > 0 || targetClassVariants.length > 0) {
      // 2a. Precision Content Search: Find chunks containing the specific terms or exact class variants
      try {
        let queryBuilder = supabase
          .from("knowledge_chunks")
          .select("id, source_id, chunk_index, content, metadata")
          .limit(candidateScanLimit);

        if (learnerId) {
          queryBuilder = queryBuilder.eq("learner_id", learnerId);
        }

        const orClauses: string[] = [];
        // Add class code variants first for maximum matching priority
        for (const variant of targetClassVariants.slice(0, 3)) {
          orClauses.push(`content.ilike.%${variant}%`);
        }
        for (const term of searchTargetTerms) {
          orClauses.push(`content.ilike.%${term}%`);
        }

        const orFilters = Array.from(new Set(orClauses)).join(",");
        queryBuilder = queryBuilder.or(orFilters);

        let { data: textData } = await queryBuilder;

        // If no results with learnerId filter, retry without learner filter in local/dev environment
        if ((!textData || textData.length === 0) && learnerId) {
          const fallbackText = await supabase
            .from("knowledge_chunks")
            .select("id, source_id, chunk_index, content, metadata")
            .or(orFilters)
            .limit(candidateScanLimit);
          if (fallbackText.data && fallbackText.data.length > 0) {
            textData = fallbackText.data;
          }
        }

        if (Array.isArray(textData)) {
          for (const row of textData) {
            const lowerContent = (row.content || "").toLowerCase();

            // Word-boundary check function to prevent "kreatif" matching "tif"
            const matchesTermSafely = (term: string) => {
              if (knownProdiCodes.has(term)) {
                return new RegExp(`\\b${term}\\b`, "i").test(lowerContent);
              }
              return lowerContent.includes(term);
            };

            const matchedCount = searchTargetTerms.filter((t) => matchesTermSafely(t)).length;

            // Count class occurrences in chunk for scheduling table density
            let classOccurrences = 0;
            for (const variant of targetClassVariants) {
              const matches = lowerContent.split(variant).length - 1;
              if (matches > classOccurrences) classOccurrences = matches;
            }
            const hasExactClass = classOccurrences > 0;

            // Chunks matching the exact class code get top-tier score (0.97 - 0.999), prioritizing chunks with full schedules and specific tokens (e.g. "rp" vs "rm")
            let lexicalScore = 0.50;
            if (hasExactClass) {
              const termBonus = searchTargetTerms.length > 0 ? (matchedCount / searchTargetTerms.length) * 0.009 : 0.004;
              lexicalScore = Math.min(0.999, 0.97 + Math.min(0.02, classOccurrences * 0.004) + termBonus);
            } else if (matchedCount > 0) {
              lexicalScore = Math.min(0.95, 0.70 + (matchedCount / searchTargetTerms.length) * 0.25);
            } else {
              // If only matched by a substring trap (e.g. "kreatif" for "tif") and no other term, penalize heavily
              lexicalScore = 0.35;
            }

            resultsMap.set(row.id, {
              id: row.id,
              title: (row.metadata?.title as string) || `Knowledge Chunk #${(row.chunk_index ?? 0) + 1}`,
              content: row.content,
              score: Number(lexicalScore.toFixed(4)),
              source: "internal_rag",
              metadata: {
                sourceId: row.source_id,
                chunkIndex: row.chunk_index,
                ...row.metadata,
              },
            });
          }
        }
      } catch (lexErr: unknown) {
        console.warn("[Hybrid Search Tier 1] Precision content search warning:", lexErr instanceof Error ? lexErr.message : String(lexErr));
      }

      // 2b. Document Title Match Fallback: Only run if content search found fewer than maxResults
      if (resultsMap.size < maxResults) {
        try {
          const titleOrFilters = rawTokens.filter((t) => t.length >= 3).map((t) => `title.ilike.%${t}%`).join(",");
          if (titleOrFilters) {
            let sourceQuery: any = supabase.from("knowledge_sources").select("id, title");
            if (learnerId && typeof sourceQuery.eq === "function") {
              sourceQuery = sourceQuery.eq("learner_id", learnerId);
            }
            if (typeof sourceQuery.or === "function") {
              sourceQuery = sourceQuery.or(titleOrFilters);
            }

            let matchedSources: any[] | null = null;
            if (typeof sourceQuery.limit === "function") {
              const res = await sourceQuery.limit(2);
              matchedSources = res.data;
            }

            if ((!matchedSources || matchedSources.length === 0) && learnerId) {
              let fallbackSources: any = supabase.from("knowledge_sources").select("id, title");
              if (typeof fallbackSources.or === "function") {
                fallbackSources = fallbackSources.or(titleOrFilters);
              }
              if (typeof fallbackSources.limit === "function") {
                const fallbackRes = await fallbackSources.limit(2);
                if (fallbackRes.data && fallbackRes.data.length > 0) {
                  matchedSources = fallbackRes.data;
                }
              }
            }

            if (Array.isArray(matchedSources) && matchedSources.length > 0) {
              const sourceIds = matchedSources.map((s) => s.id);
              const { data: chunksFromSources } = await supabase
                .from("knowledge_chunks")
                .select("id, source_id, chunk_index, content, metadata")
                .in("source_id", sourceIds)
                .order("chunk_index", { ascending: true })
                .limit(maxResults - resultsMap.size);

              if (Array.isArray(chunksFromSources)) {
                for (const row of chunksFromSources) {
                  if (!resultsMap.has(row.id)) {
                    const parentSource = matchedSources.find((s) => s.id === row.source_id);
                    resultsMap.set(row.id, {
                      id: row.id,
                      title: parentSource?.title || (row.metadata?.title as string) || `Knowledge Chunk #${(row.chunk_index ?? 0) + 1}`,
                      content: row.content,
                      score: 0.70, // Lower score so specific content chunks always outrank title fallbacks
                      source: "internal_rag",
                      metadata: {
                        sourceId: row.source_id,
                        chunkIndex: row.chunk_index,
                        ...row.metadata,
                      },
                    });
                  }
                }
              }
            }
          }
        } catch (titleErr: unknown) {
          console.warn("[Hybrid Search Tier 1] Title matching warning:", titleErr instanceof Error ? titleErr.message : String(titleErr));
        }
      }
    }

    const merged = Array.from(resultsMap.values());
    merged.sort((a, b) => b.score - a.score);
    return merged.slice(0, maxResults);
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
    const matchThreshold = options.matchThreshold ?? 0.25;
    const timeoutMs = options.timeoutMs ?? 15_000;

    // ------------------------------------------------------------------------
    // TIER 1: Internal RAG Search (Vector + Lexical)
    // ------------------------------------------------------------------------
    if (!options.forceExternal) {
      const supabase = options.supabaseClient || getDefaultSupabaseClient();
      if (supabase) {
        const internalResults = await this.searchInternalRag(
          query,
          options.learnerId || "",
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

        // When internalOnly is requested (e.g. from Knowledge Vault Drawer),
        // NEVER fall back to DuckDuckGo or Tavily web search!
        if (options.internalOnly) {
          return {
            query,
            tier: 1,
            source: "internal_rag",
            results: [],
            latencyMs: Date.now() - startTime,
          };
        }
      }
    }

    if (options.internalOnly) {
      return {
        query,
        tier: 1,
        source: "internal_rag",
        results: [],
        latencyMs: Date.now() - startTime,
      };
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
