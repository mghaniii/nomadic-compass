import { describe, it, expect, vi, beforeAll } from 'vitest';
import { NextResponse } from 'next/server';

const LEARNER_A = '00000000-0000-0000-0000-00000000000a';
const AUTH_USER = '00000000-0000-0000-0000-0000000000u1';

const mockLearningSession = vi.fn();

vi.mock('@/lib/nglakoni/server', () => ({
  learningSession: mockLearningSession,
  learningFailure: (error: unknown) =>
    NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'failed',
      },
      { status: 401 }
    ),
}));

function fakeAdminSummary() {
  return {
    from: (table: string) => {
      if (table === 'proof_attempts') {
        return {
          select: () => ({
            eq: () => ({
              eq: async () => ({ count: 5, error: null }),
            }),
          }),
        };
      }
      if (table === 'recall_items') {
        const cards: Array<Record<string, unknown>> = [
          {
            id: 'card-existing',
            topic_id: 'topic-1',
            prompt: 'Active Recall: Server Components',
            subtopic: 'Server Components',
            item_type: 'quiz_pack',
            last_reviewed_at: new Date().toISOString(),
            created_at: new Date().toISOString(),
            stability_hours: 48,
            retention_estimate: 0.9,
          },
        ];
        const chain: Record<string, unknown> = {};
        chain.select = () => chain;
        chain.eq = () => chain;
        chain.then = (
          resolve: (value: unknown) => unknown,
          reject?: (error: unknown) => unknown
        ) => Promise.resolve({ data: cards, error: null }).then(resolve, reject);
        chain.insert = (rows: Array<Record<string, unknown>>) => {
          const created = rows.map((row, idx) => {
            const stored = { ...row, id: `card-new-${idx}` };
            cards.push(stored);
            return stored;
          });
          return {
            select: () => Promise.resolve({ data: created, error: null }),
          };
        };
        return chain;
      }
      if (table === 'topics') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                order: () => ({
                  limit: () => ({
                    maybeSingle: async () => ({
                      data: {
                        id: 'topic-1',
                        title: 'Arsitektur Next.js 16',
                        desired_outcome: 'Membuat server-first app',
                        ai_modules: [
                          {
                            moduleNumber: '01',
                            subtopics: ['Server Components'],
                          },
                        ],
                      },
                      error: null,
                    }),
                  }),
                }),
              }),
            }),
          }),
        };
      }
      if (table === 'reflections') {
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                limit: async () => ({
                  data: [{ created_at: new Date().toISOString() }],
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      if (table === 'knowledge_sources') {
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                limit: async () => ({
                  data: [
                    {
                      id: 'src-1',
                      title: 'Panduan_Nextjs.pdf',
                      source_type: 'pdf',
                      ingestion_status: 'indexed',
                      embedding_model: 'text-embedding-3-small',
                      created_at: new Date().toISOString(),
                    },
                  ],
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      if (table === 'knowledge_chunks') {
        return {
          select: () => ({
            eq: async () => ({ count: 12, error: null }),
            in: async () => ({ data: [{ source_id: 'src-1' }], error: null }),
          }),
        };
      }
      return {
        select: () => ({
          eq: async () => ({ data: [], count: 0, error: null }),
        }),
      };
    },
  };
}

describe('GET /api/horizon/profile/summary', () => {
  beforeAll(() => {
    mockLearningSession.mockResolvedValue({
      userId: AUTH_USER,
      learnerId: LEARNER_A,
      accountId: 'account-1',
      db: fakeAdminSummary(),
    });
  });

  it('returns real stats, active topic, and indexed documents', async () => {
    const { GET } = await import('./route');
    const req = new Request(
      'http://localhost:3000/api/horizon/profile/summary'
    );
    const res = await GET(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.data.stats.verifiedProofs).toBe(5);
    expect(json.data.stats.indexedChunks).toBe(12);
    expect(json.data.activeTopic.title).toBe('Arsitektur Next.js 16');
    expect(json.data.sources).toHaveLength(1);
    expect(json.data.sources[0].title).toBe('Panduan_Nextjs.pdf');
  });

  it('rejects unauthenticated requests with 401', async () => {
    mockLearningSession.mockRejectedValueOnce(new Error('Sesi berakhir'));
    const { GET } = await import('./route');
    const req = new Request(
      'http://localhost:3000/api/horizon/profile/summary'
    );
    const res = await GET(req);

    expect(res.status).toBe(401);
  });
});
