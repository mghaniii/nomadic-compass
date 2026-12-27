import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  rateLimit: vi.fn(),
  listCards: vi.fn(),
  reviewCard: vi.fn(),
  evaluate: vi.fn(),
}));

vi.mock('@/lib/nglakoni/server', () => ({
  learningSession: mocks.session,
  learningFailure: (error: unknown) =>
    new Response(
      JSON.stringify({
        success: false,
        error: error instanceof Error ? error.message : 'Gagal',
      }),
      { status: (error as { status?: number }).status ?? 500 }
    ),
}));

vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: mocks.rateLimit,
  RATE_LIMITS: { activeRecall: { limit: 20, windowMs: 60_000 } },
}));

vi.mock('@/lib/ai/active-recall-evaluator', () => ({
  evaluateActiveRecallAnswer: mocks.evaluate,
}));

vi.mock('@/lib/horizon/active-recall-service', async (importOriginal) => {
  const actual = await importOriginal<
    typeof import('@/lib/horizon/active-recall-service')
  >();
  return {
    ...actual,
    listActiveRecallCardsForTopic: mocks.listCards,
    reviewActiveRecallCard: mocks.reviewCard,
  };
});

import { GET, POST } from './route';

const learnerId = '11111111-1111-4111-8111-111111111111';
const otherLearnerId = '99999999-9999-4999-8999-999999999999';
const topicId = '22222222-2222-4222-8222-222222222222';
const cardId = '33333333-3333-4333-8333-333333333333';

function fakeDb(opts: { card?: Record<string, unknown> | null } = {}) {
  const from = vi.fn((table: string) => {
    if (table === 'topics') {
      const chain: Record<string, unknown> = {};
      chain.select = () => chain;
      chain.eq = () => chain;
      chain.neq = () => chain;
      chain.order = () => chain;
      chain.limit = () => chain;
      chain.maybeSingle = () =>
        Promise.resolve({
          data: { id: topicId, title: 'React Dasar', ai_modules: [] },
          error: null,
        });
      return chain;
    }
    if (table === 'recall_items') {
      // Simulasikan filter .eq(): baris hanya dikembalikan bila semua
      // pasangan kolom=nilai cocok (mengikuti perilaku RLS server-side).
      const chain: Record<string, unknown> = {};
      const filters: Array<[string, unknown]> = [];
      chain.select = () => chain;
      chain.eq = (column: string, value: unknown) => {
        filters.push([column, value]);
        return chain;
      };
      chain.maybeSingle = () => {
        const card = opts.card ?? null;
        const matches =
          card !== null &&
          filters.every(([column, value]) => card[column] === value);
        return Promise.resolve({ data: matches ? card : null, error: null });
      };
      return chain;
    }
    throw new Error(`Tabel tak terduga: ${table}`);
  });
  return { from, rpc: vi.fn().mockResolvedValue({ data: null, error: null }) };
}

function quizPackCard(overrides: Record<string, unknown> = {}) {
  return {
    id: cardId,
    learner_id: learnerId,
    topic_id: topicId,
    prompt: 'Active Recall: State',
    rubric: 'Jelaskan state dengan bahasa sendiri.',
    item_type: 'quiz_pack',
    subtopic: 'State',
    content_hash: 'hash-state',
    retention_estimate: 0.45,
    stability_hours: 24,
    last_reviewed_at: null,
    next_review_at: null,
    status: 'fog',
    created_at: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

function publicCard(overrides: Record<string, unknown> = {}) {
  return {
    id: cardId,
    subtopic: 'State',
    prompt: 'Active Recall: State',
    retentionPercent: 100,
    retention: 1.0,
    stabilityHours: 72,
    status: 'mastered',
    statusCategory: 'preserved',
    isPreserved: true,
    isDue: false,
    lastReviewedAt: '2026-12-26T00:00:00.000Z',
    nextReviewAt: '2026-12-27T01:40:00.000Z',
    lastReviewSource: 'active_recall',
    ...overrides,
  };
}

const validEvaluation = {
  score: 0.85,
  feedback: 'Penjelasan akurat.',
  keyStrengths: ['Re-render dipahami'],
  suggestions: 'Tambahkan contoh.',
  keyPoints: ['Immutable update'],
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.session.mockResolvedValue({ learnerId, db: fakeDb() });
  mocks.rateLimit.mockReturnValue({
    success: true,
    limit: 20,
    remaining: 19,
    reset: Date.now() + 60_000,
  });
  mocks.listCards.mockResolvedValue({
    cards: [publicCard()],
    counts: { total: 1, preserved: 1, fading: 0, due: 0 },
  });
  mocks.reviewCard.mockResolvedValue({
    ok: true,
    card: publicCard(),
    update: {
      score: 0.85,
      preRetention: 0.45,
      postStability: 72,
      postRetention: 1.0,
      nextReviewAt: '2026-12-27T01:40:00.000Z',
      status: 'mastered',
    },
  });
  mocks.evaluate.mockResolvedValue({ ok: true, evaluation: validEvaluation });
});

describe('GET /api/horizon/recall/active', () => {
  it('mengembalikan kartu + counts tanpa rubric', async () => {
    const res = await GET(new Request('http://localhost/api/horizon/recall/active'));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.topicId).toBe(topicId);
    expect(json.topicTitle).toBe('React Dasar');
    expect(json.cards).toHaveLength(1);
    expect(JSON.stringify(json)).not.toContain('rubric');
    expect(JSON.stringify(json)).not.toContain('correctIndex');
    expect(mocks.listCards).toHaveBeenCalledTimes(1);
  });

  it('topicId milik learner lain / tidak ada → 404', async () => {
    const from = vi.fn((table: string) => {
      if (table === 'topics') {
        const chain: Record<string, unknown> = {};
        chain.select = () => chain;
        chain.eq = () => chain;
        chain.maybeSingle = () => Promise.resolve({ data: null, error: null });
        return chain;
      }
      throw new Error(`Tabel tak terduga: ${table}`);
    });
    mocks.session.mockResolvedValue({ learnerId, db: { from } });

    const res = await GET(
      new Request(
        `http://localhost/api/horizon/recall/active?topicId=${topicId}`
      )
    );
    expect(res.status).toBe(404);
    expect(mocks.listCards).not.toHaveBeenCalled();
  });

  it('tanpa sesi → error mapper (401/500), bukan sukses', async () => {
    mocks.session.mockRejectedValue(Object.assign(new Error('Sesi berakhir'), { status: 401 }));
    const res = await GET(new Request('http://localhost/api/horizon/recall/active'));
    expect(res.status).toBe(401);
  });
});

describe('POST /api/horizon/recall/active', () => {
  function postReq(body: unknown) {
    return new Request('http://localhost/api/horizon/recall/active', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
  }

  it('sukses: evaluasi AI → RPC finalize → kartu terbaru + evaluation', async () => {
    mocks.session.mockResolvedValue({
      learnerId,
      db: fakeDb({ card: quizPackCard() }),
    });

    const res = await POST(
      postReq({
        cardId,
        answer:
          'State adalah memori internal komponen; perubahan lewat setter memicu render ulang.',
      })
    );
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.card.subtopic).toBe('State');
    expect(json.evaluation.score).toBe(0.85);

    expect(mocks.evaluate).toHaveBeenCalledTimes(1);
    const evalArgs = mocks.evaluate.mock.calls[0][0];
    expect(evalArgs.learnerId).toBe(learnerId);
    expect(evalArgs.subtopic).toBe('State');
    expect(evalArgs.rubric).toBe('Jelaskan state dengan bahasa sendiri.');

    expect(mocks.reviewCard).toHaveBeenCalledTimes(1);
    const reviewArgs = mocks.reviewCard.mock.calls[0][0];
    expect(reviewArgs.learnerId).toBe(learnerId);
    expect(reviewArgs.score).toBe(0.85);
  });

  it('properti asing pada body → 400 INVALID_INPUT', async () => {
    const res = await POST(
      postReq({ cardId, answer: 'x'.repeat(40), score: 1, isAdmin: true })
    );
    const json = await res.json();
    expect(res.status).toBe(400);
    expect(json.code).toBe('INVALID_INPUT');
    expect(mocks.evaluate).not.toHaveBeenCalled();
    expect(mocks.reviewCard).not.toHaveBeenCalled();
  });

  it('jawaban < 20 karakter → 400 ANSWER_TOO_SHORT', async () => {
    const res = await POST(postReq({ cardId, answer: 'terlalu pendek' }));
    const json = await res.json();
    expect(res.status).toBe(400);
    expect(json.code).toBe('ANSWER_TOO_SHORT');
  });

  it('body bukan JSON → 400', async () => {
    const res = await POST(postReq('not-json{'));
    expect(res.status).toBe(400);
  });

  it('kartu bukan milik learner lain → 404 tanpa evaluasi', async () => {
    mocks.session.mockResolvedValue({
      learnerId,
      db: fakeDb({
        card: quizPackCard({ learner_id: otherLearnerId }),
      }),
    });
    const res = await POST(postReq({ cardId, answer: 'a'.repeat(40) }));
    expect(res.status).toBe(404);
    expect(mocks.evaluate).not.toHaveBeenCalled();
    expect(mocks.reviewCard).not.toHaveBeenCalled();
  });

  it('kartu bank soal (mcq) → 404 tanpa evaluasi', async () => {
    mocks.session.mockResolvedValue({
      learnerId,
      db: fakeDb({ card: quizPackCard({ item_type: 'mcq' }) }),
    });
    const res = await POST(postReq({ cardId, answer: 'a'.repeat(40) }));
    const json = await res.json();
    expect(res.status).toBe(404);
    expect(json.code).toBe('CARD_NOT_FOUND');
    expect(mocks.evaluate).not.toHaveBeenCalled();
  });

  it('AI fail-closed → 503 dan review finalize TIDAK dipanggil', async () => {
    mocks.session.mockResolvedValue({
      learnerId,
      db: fakeDb({ card: quizPackCard() }),
    });
    mocks.evaluate.mockResolvedValue({
      ok: false,
      reason: 'EVALUATION_UNAVAILABLE',
    });

    const res = await POST(postReq({ cardId, answer: 'a'.repeat(40) }));
    const json = await res.json();
    expect(res.status).toBe(503);
    expect(json.code).toBe('EVALUATION_UNAVAILABLE');
    expect(mocks.reviewCard).not.toHaveBeenCalled();
  });

  it('RPC gagal → 500 INTERNAL_ERROR', async () => {
    mocks.session.mockResolvedValue({
      learnerId,
      db: fakeDb({ card: quizPackCard() }),
    });
    mocks.reviewCard.mockResolvedValue({ ok: false, error: 'boom' });

    const res = await POST(postReq({ cardId, answer: 'a'.repeat(40) }));
    const json = await res.json();
    expect(res.status).toBe(500);
    expect(json.code).toBe('INTERNAL_ERROR');
  });

  it('rate limit terlampaui → 429 dengan header Retry-After', async () => {
    mocks.rateLimit.mockReturnValue({
      success: false,
      limit: 20,
      remaining: 0,
      reset: Date.now() + 30_000,
    });
    const res = await POST(postReq({ cardId, answer: 'a'.repeat(40) }));
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBeTruthy();
    expect(mocks.evaluate).not.toHaveBeenCalled();
  });
});
