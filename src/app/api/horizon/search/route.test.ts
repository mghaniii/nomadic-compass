import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockSearch = vi.fn();

vi.mock('@/lib/ai/hybrid-search', () => ({
  hybridSearchEngine: {
    search: (...args: unknown[]) => mockSearch(...args),
  },
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn().mockResolvedValue({
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'test-user-id', email: 'test@example.com' } } }),
    },
  }),
}));

vi.mock('@/lib/automations/admin-client', () => ({
  supabaseAdmin: vi.fn().mockReturnValue({}),
}));

vi.mock('@/lib/horizon/service', () => ({
  getOrCreateLearnerId: vi.fn().mockResolvedValue('learner-test-uuid'),
}));

import { POST } from './route';

describe('POST /api/horizon/search', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('menolak query pencarian yang kosong dengan status 400', async () => {
    const req = new Request('https://app.test/api/horizon/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: '   ' }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(400);
    expect(json.success).toBe(false);
    expect(json.error).toContain('tidak boleh kosong');
    expect(mockSearch).not.toHaveBeenCalled();
  });

  it('menjalankan pencarian semantik dan mengembalikan hasil pencarian', async () => {
    mockSearch.mockResolvedValueOnce({
      query: 'docker networking',
      tier: 1,
      source: 'internal_rag',
      results: [
        {
          id: 'chunk-1',
          title: 'Docker Manual',
          content: 'Docker bridge network is the default network driver.',
          score: 0.89,
          source: 'internal_rag',
        },
      ],
      latencyMs: 120,
    });

    const req = new Request('https://app.test/api/horizon/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'docker networking' }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.tier).toBe(1);
    expect(json.results).toHaveLength(1);
    expect(json.results[0].title).toBe('Docker Manual');
    expect(mockSearch).toHaveBeenCalledWith(
      expect.objectContaining({
        query: 'docker networking',
        learnerId: 'learner-test-uuid',
      })
    );
  });
});
