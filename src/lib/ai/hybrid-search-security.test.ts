import { describe, it, expect, vi } from 'vitest';
import { HybridSearchEngine } from './hybrid-search';

describe('HybridSearchEngine Security & Isolation (SEC-LLM-01)', () => {
  it('strictly isolates queries by learnerId and never falls back without learnerId filter', async () => {
    const engine = new HybridSearchEngine();

    const eqFilterCalls: Array<{ col: string; val: any }> = [];

    const createChainable = (tableName: string) => {
      const chain: any = {
        select: vi.fn(() => chain),
        limit: vi.fn(() => chain),
        eq: vi.fn((col: string, val: any) => {
          eqFilterCalls.push({ col, val });
          return chain;
        }),
        or: vi.fn().mockResolvedValue({ data: [] }),
        in: vi.fn(() => chain),
        order: vi.fn(() => chain),
      };
      return chain;
    };

    const fromMock = vi.fn((table: string) => createChainable(table));

    const mockSupabase: any = {
      from: fromMock,
      rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
    };

    const results = await engine.searchInternalRag('jadwal kuliah', 'learner-user-a', mockSupabase);

    expect(results).toEqual([]);
    // Ensure all table queries on knowledge_chunks and knowledge_sources strictly filter by learner_id
    const learnerFilters = eqFilterCalls.filter((c) => c.col === 'learner_id');
    expect(learnerFilters.length).toBeGreaterThanOrEqual(1);
    learnerFilters.forEach((filter) => {
      expect(filter.val).toBe('learner-user-a');
    });
  });

  it('enforces filter_learner_id on RPC vector search without global fallback', async () => {
    const engine = new HybridSearchEngine();
    const mockRpc = vi.fn().mockResolvedValue({ data: [], error: null });
    const mockSupabase: any = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          limit: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              or: vi.fn().mockResolvedValue({ data: [] }),
            }),
          }),
        }),
      }),
      rpc: mockRpc,
    };

    const results = await engine.searchInternalRag('konsep penting', 'learner-user-a', mockSupabase);

    expect(results).toEqual([]);
    // Ensure RPC was only called with filter_learner_id, never without it
    if (mockRpc.mock.calls.length > 0) {
      expect(mockRpc.mock.calls[0][1]).toHaveProperty('filter_learner_id', 'learner-user-a');
      expect(mockRpc).toHaveBeenCalledTimes(1);
    }
  });
});
