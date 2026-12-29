import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  db: vi.fn(),
  evaluateEssay: vi.fn(),
  startQuiz: vi.fn(),
  getOrCreateLearnerId: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    ...(mocks.db() as object),
    auth: {
      getUser: async () => ({ data: { user: null } }),
    },
  })),
}));

vi.mock('@/lib/supabase/admin', () => ({
  supabaseAdmin: vi.fn(() => mocks.db()),
}));

vi.mock('@/lib/horizon/service', () => ({
  getOrCreateLearnerId: mocks.getOrCreateLearnerId,
  ZEN_QUIZ_REFLECTION_PREFIX: '[Refleksi Kuis Zen Focus]',
}));

vi.mock('@/lib/ai/zen-quiz-generator', () => ({
  evaluateZenQuizEssay: mocks.evaluateEssay,
  generateZenQuiz: vi.fn(),
  validateGeneratedZenQuiz: vi.fn(),
}));

vi.mock('@/lib/horizon/zen-quiz-service', async (importOriginal) => {
  const actual = await importOriginal<
    typeof import('@/lib/horizon/zen-quiz-service')
  >();
  return {
    ...actual,
    startZenFocusQuiz: mocks.startQuiz,
  };
});

import { GET, POST } from './route';
import { createZenQuizAttemptToken } from '@/lib/horizon/zen-quiz-attempt';
import {
  serializeEssayRubric,
  serializeMcqRubric,
} from '@/lib/horizon/zen-quiz-bank';

const learnerId = '22222222-2222-4222-8222-222222222222';
const topicId = '33333333-3333-4333-8333-333333333333';

function mcqRow(id: string, question: string, correctIndex = 0) {
  return {
    id,
    learner_id: learnerId,
    topic_id: topicId,
    prompt: question,
    rubric: serializeMcqRubric({
      id,
      question,
      options: ['Pilihan A', 'Pilihan B', 'Pilihan C', 'Pilihan D'],
      correctIndex,
      explanation: `Penjelasan ${question}`,
    }),
    item_type: 'mcq',
    subtopic: 'Sub',
    retention_estimate: 0.5,
    stability_hours: 24,
    last_reviewed_at: null,
    created_at: '2026-12-01T00:00:00.000Z',
  };
}

function essayRow(id: string, prompt: string) {
  return {
    id,
    learner_id: learnerId,
    topic_id: topicId,
    prompt,
    rubric: serializeEssayRubric({
      id,
      question: prompt,
      rubric: 'Rubrik esai',
      sampleKeyPoints: ['Poin kunci satu', 'Poin kunci dua'],
    }),
    item_type: 'essay',
    subtopic: 'Sub',
    retention_estimate: 0.5,
    stability_hours: 24,
    last_reviewed_at: null,
    created_at: '2026-12-01T00:00:00.000Z',
  };
}

function makeDb(opts: {
  rows?: Array<Record<string, unknown>>;
  mission?: Record<string, unknown> | null;
  topic?: Record<string, unknown> | null;
}) {
  const rows = opts.rows ?? [];
  // Kartu Active Recall quiz_pack dibuat ensureSubtopicRecallCards di sini,
  // terpisah dari bank soal (mcq/essay) supaya query ensure teruji.
  const cards: Array<Record<string, unknown>> = [];
  let cardCounter = 0;
  const from = vi.fn((table: string) => {
    if (table === 'recall_items') {
      const selectChain = () => {
        const chain: Record<string, unknown> = {};
        let isQuizPackQuery = false;
        chain.select = () => chain;
        chain.in = () => chain;
        chain.eq = (column: string, value: unknown) => {
          if (column === 'item_type' && value === 'quiz_pack') {
            isQuizPackQuery = true;
          }
          return chain;
        };
        for (const m of ['order', 'limit', 'is']) {
          chain[m] = () => chain;
        }
        chain.then = (
          resolve: (value: unknown) => unknown,
          reject?: (error: unknown) => unknown
        ) =>
          Promise.resolve({
            data: isQuizPackQuery ? cards : rows,
            error: null,
          }).then(resolve, reject);
        return chain;
      };
      return {
        ...selectChain(),
        select: selectChain,
        insert: (insertRows: Array<Record<string, unknown>>) => {
          const created = insertRows.map((row) => {
            cardCounter += 1;
            const stored = { ...row, id: `card-${cardCounter}` };
            cards.push(stored);
            return stored;
          });
          return {
            select: () =>
              Promise.resolve({ data: created, error: null }),
            then: (
              resolve: (value: unknown) => unknown,
              reject?: (error: unknown) => unknown
            ) =>
              Promise.resolve({ data: null, error: null }).then(
                resolve,
                reject
              ),
          };
        },
      };
    }
    if (table === 'topics') {
      const chain: Record<string, unknown> = {};
      for (const m of ['select', 'eq', 'order', 'limit', 'neq']) {
        chain[m] = () => chain;
      }
      chain.maybeSingle = () =>
        Promise.resolve({
          data:
            opts.topic === undefined
              ? {
                  id: topicId,
                  title: 'React Dasar',
                  ai_modules: [{ moduleNumber: '01', subtopics: ['Sub', 'Lain'] }],
                }
              : opts.topic,
          error: null,
        });
      return chain;
    }
    if (table === 'missions') {
      const chain: Record<string, unknown> = {};
      for (const m of ['select', 'eq', 'order', 'limit']) {
        chain[m] = () => chain;
      }
      chain.maybeSingle = () =>
        Promise.resolve({
          data: opts.mission === undefined
            ? { id: 'mission-1', status: 'completed' }
            : opts.mission,
          error: null,
        });
      return chain;
    }
    if (table === 'proof_attempts') {
      const chain: Record<string, unknown> = {};
      for (const m of ['select', 'eq', 'order', 'limit']) {
        chain[m] = () => chain;
      }
      chain.maybeSingle = () => Promise.resolve({ data: null, error: null });
      return chain;
    }
    throw new Error(`Tabel tak terduga: ${table}`);
  });
  return {
    from,
    rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
    cards,
  };
}

describe('POST /api/horizon/recall legacy closure', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOrCreateLearnerId.mockResolvedValue(learnerId);
    mocks.db.mockReturnValue(makeDb({}));
  });

  it('rejects client-scored recall submissions with 410', async () => {
    const req = new Request('http://localhost/api/horizon/recall', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        topicId: '00000000-0000-0000-0000-000000000001',
        itemId: '00000000-0000-0000-0000-000000000001',
        userAnswer: 'Jawaban sintesis manual',
        score: 0.95,
        feedback: 'Klaim lulus dari client',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(410);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.code).toBe('LEGACY_RECALL_DISABLED');
  });
});

describe('GET /api/horizon/recall', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOrCreateLearnerId.mockResolvedValue(learnerId);
    mocks.db.mockReturnValue(makeDb({}));
  });

  it('mengembalikan bentuk response lama tanpa kunci/penjelasan/review', async () => {
    mocks.startQuiz.mockResolvedValue({
      publicQuiz: {
        topicId,
        topicTitle: 'React Dasar',
        attemptToken: 'signed-token',
        retentionEstimate: 0.5,
        questions: {
          mcqs: [
            { id: 'm1', question: 'Q1', options: ['A', 'B', 'C', 'D'] },
            { id: 'm2', question: 'Q2', options: ['A', 'B', 'C', 'D'] },
            { id: 'm3', question: 'Q3', options: ['A', 'B', 'C', 'D'] },
          ],
          essay: { id: 'e1', question: 'Essay', rubric: 'Rubrik' },
        },
        adaptive: {
          focusSubtopics: [],
          coveredSubtopics: [],
          criticalMisconception: false,
          sentimentState: null,
        },
      },
      isFallback: false,
      usedFallbackThisRequest: false,
    });

    const res = await GET(
      new Request(
        `http://localhost/api/horizon/recall?topicId=${topicId}&regenerate=true`
      )
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toMatchObject({
      success: true,
      topicId,
      topicTitle: 'React Dasar',
      attemptToken: 'signed-token',
      isFallback: false,
      usedFallbackThisRequest: false,
    });
    expect(body.questions.mcqs).toHaveLength(3);
    const serialized = JSON.stringify(body);
    for (const forbidden of [
      'correctIndex',
      'explanation',
      'sampleKeyPoints',
      'mcqReview',
      'essayReview',
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
    expect(mocks.startQuiz).toHaveBeenCalledWith(
      expect.objectContaining({
        learnerId,
        topicId,
        mode: 'zen',
        fallbackToLatest: false,
        forceRegenerate: true,
      })
    );
  });

  it('meneruskan mode=active-recall ke startZenFocusQuiz', async () => {
    mocks.startQuiz.mockResolvedValue({
      publicQuiz: {
        topicId,
        topicTitle: 'React Dasar',
        attemptToken: 'signed-token',
        mode: 'active-recall',
        retentionEstimate: 0.5,
        questions: {
          mcqs: [
            { id: 'm1', question: 'Q1', options: ['A', 'B', 'C', 'D'] },
            { id: 'm2', question: 'Q2', options: ['A', 'B', 'C', 'D'] },
            { id: 'm3', question: 'Q3', options: ['A', 'B', 'C', 'D'] },
            { id: 'm4', question: 'Q4', options: ['A', 'B', 'C', 'D'] },
            { id: 'm5', question: 'Q5', options: ['A', 'B', 'C', 'D'] },
          ],
          essay: { id: 'e1', question: 'Essay', rubric: 'Rubrik' },
        },
        adaptive: {
          focusSubtopics: [],
          coveredSubtopics: [],
          criticalMisconception: false,
          sentimentState: null,
        },
      },
      isFallback: false,
    });

    const res = await GET(
      new Request(
        `http://localhost/api/horizon/recall?topicId=${topicId}&mode=active-recall`
      )
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.mode).toBe('active-recall');
    expect(body.questions.mcqs).toHaveLength(5);
    expect(mocks.startQuiz).toHaveBeenCalledWith(
      expect.objectContaining({
        learnerId,
        topicId,
        mode: 'active-recall',
        fallbackToLatest: false,
      })
    );
  });

  it('tanpa topicId: fallbackToLatest true agar resolver topik aktif yang dipakai', async () => {
    mocks.startQuiz.mockResolvedValue({
      publicQuiz: {
        topicId,
        topicTitle: 'Topik Aktif',
        attemptToken: 'signed-token',
        mode: 'active-recall',
        retentionEstimate: 0.5,
        questions: {
          mcqs: [{ id: 'm1', question: 'Q1', options: ['A', 'B', 'C', 'D'] }],
          essay: { id: 'e1', question: 'Essay', rubric: 'Rubrik' },
        },
        adaptive: {
          focusSubtopics: [],
          coveredSubtopics: [],
          criticalMisconception: false,
          sentimentState: null,
        },
      },
      isFallback: false,
    });

    const res = await GET(
      new Request('http://localhost/api/horizon/recall?mode=active-recall')
    );
    expect(res.status).toBe(200);
    expect(mocks.startQuiz).toHaveBeenCalledWith(
      expect.objectContaining({
        topicId: null,
        fallbackToLatest: true,
        mode: 'active-recall',
      })
    );
  });
});

describe('POST /api/horizon/recall — review jawaban setelah submit', () => {
  const itemIds = ['m1', 'm2', 'm3', 'e1'];
  let rows: Array<Record<string, unknown>>;
  let db: ReturnType<typeof makeDb>;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOrCreateLearnerId.mockResolvedValue(learnerId);
    rows = [
      mcqRow('m1', 'Soal satu', 0),
      mcqRow('m2', 'Soal dua', 1),
      mcqRow('m3', 'Soal tiga', 2),
      essayRow('e1', 'Esai satu'),
    ];
    db = makeDb({ rows });
    mocks.db.mockReturnValue(db);
    mocks.evaluateEssay.mockResolvedValue({
      score: 0.8,
      feedback: 'Esai cukup baik.',
      keyStrengths: ['Penalaran runtut'],
      suggestions: 'Tambahkan contoh nyata.',
      evaluationUnavailable: false,
    });
  });

  it('mengembalikan mcqReview dan essayReview tanpa mengubah penilaian', async () => {
    const token = createZenQuizAttemptToken({
      attemptId: '11111111-1111-4111-8111-111111111111',
      learnerId,
      topicId,
      itemIds,
    });

    const res = await POST(
      new Request('http://localhost/api/horizon/recall', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          attemptToken: token,
          mcqAnswers: [0, 0, -1],
          essayAnswers: ['Jawaban esai saya.'],
        }),
      })
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.mcqCorrectCount).toBe(1);
    expect(body.mcqScore).toBeCloseTo(1 / 3, 5);
    expect(body.finalScore).toBeCloseTo(0.2 + 0.32, 5);
    expect(body.evaluationUnavailable).toBe(false);

    expect(body.mcqReview).toHaveLength(3);
    expect(body.mcqReview[0]).toMatchObject({
      itemId: 'm1',
      chosenIndex: 0,
      correctIndex: 0,
      isCorrect: true,
      explanation: 'Penjelasan Soal satu',
    });
    expect(body.mcqReview[1]).toMatchObject({
      itemId: 'm2',
      chosenIndex: 0,
      correctIndex: 1,
      isCorrect: false,
    });
    expect(body.mcqReview[2]).toMatchObject({
      itemId: 'm3',
      chosenIndex: -1,
      correctIndex: 2,
      isCorrect: false,
    });
    expect(body.mcqReview[0].options).toEqual([
      'Pilihan A',
      'Pilihan B',
      'Pilihan C',
      'Pilihan D',
    ]);

    expect(body.essayReview).toMatchObject({
      question: 'Esai satu',
      keyPoints: ['Poin kunci satu', 'Poin kunci dua'],
      feedback: 'Esai cukup baik.',
      keyStrengths: ['Penalaran runtut'],
      suggestions: 'Tambahkan contoh nyata.',
    });
  });

  it('attemptToken tidak valid → 401 tanpa review/kunci', async () => {
    const res = await POST(
      new Request('http://localhost/api/horizon/recall', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          attemptToken: 'token-palsu',
          mcqAnswers: [0, 0, 0],
          essayAnswers: ['Jawaban.'],
        }),
      })
    );
    const body = await res.json();
    expect(res.status).toBe(401);
    expect(body.success).toBe(false);
    expect(body.mcqReview).toBeUndefined();
    expect(body.essayReview).toBeUndefined();
  });

  it('item bukan milik learner → 400 tanpa review/kunci', async () => {
    db = makeDb({ rows: [rows[0], rows[1], rows[2]] }); // esai tidak dikembalikan
    mocks.db.mockReturnValue(db);
    const token = createZenQuizAttemptToken({
      attemptId: '11111111-1111-4111-8111-111111111111',
      learnerId,
      topicId,
      itemIds,
    });

    const res = await POST(
      new Request('http://localhost/api/horizon/recall', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          attemptToken: token,
          mcqAnswers: [0, 0, 0],
          essayAnswers: ['Jawaban.'],
        }),
      })
    );
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.mcqReview).toBeUndefined();
    expect(body.essayReview).toBeUndefined();
  });

  it('mengirim agregasi p_subtopics ke RPC + subtopicUpdates di respons', async () => {
    const token = createZenQuizAttemptToken({
      attemptId: '11111111-1111-4111-8111-111111111111',
      learnerId,
      topicId,
      itemIds,
    });

    const res = await POST(
      new Request('http://localhost/api/horizon/recall', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          attemptToken: token,
          mcqAnswers: [0, 0, -1],
          essayAnswers: ['Jawaban esai saya.'],
        }),
      })
    );
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.success).toBe(true);

    // RPC zen_quiz_finalize dipanggil dengan p_subtopics hasil agregasi.
    expect(db.rpc).toHaveBeenCalledWith(
      'zen_quiz_finalize',
      expect.objectContaining({ p_learner_id: learnerId })
    );
    const rpcArgs = (db.rpc.mock.calls as unknown as Array<[string, Record<string, unknown>]>)[0][1];
    const subtopics = rpcArgs.p_subtopics as Array<Record<string, unknown>>;
    expect(Array.isArray(subtopics)).toBe(true);
    expect(subtopics).toHaveLength(1);

    // Semua item kuis bertopik 'Sub': MCQ 1/0/0 + esai 0.8 → rata-rata 0.45.
    const sub = subtopics[0];
    expect(sub.subtopic).toBe('Sub');
    expect(sub.postRetention).toBeCloseTo(0.45, 3);
    expect(sub.postStability).toBe(24); // gagal → penalti dibatasi default 24h
    expect(sub.nextReviewAt).toBeTruthy();
    expect(sub.contentHash).toBeTruthy();
    expect(sub.prompt).toBe('Active Recall: Sub');
    // Payload RPC tidak membawa kunci jawaban kuis.
    expect(JSON.stringify(subtopics)).not.toContain('correctIndex');
    expect(JSON.stringify(subtopics)).not.toContain('sampleKeyPoints');

    // Respons memuat ringkasan publik tanpa field internal.
    expect(body.subtopicUpdates).toHaveLength(1);
    expect(body.subtopicUpdates[0]).toMatchObject({
      subtopic: 'Sub',
      score: 0.45,
      retentionPercent: 45,
      status: 'fog',
    });
    expect(body.subtopicUpdates[0]).not.toHaveProperty('contentHash');
    expect(body.subtopicUpdates[0]).not.toHaveProperty('rubric');
    // Penilaian utama tidak berubah.
    expect(body.finalScore).toBeCloseTo(0.2 + 0.32, 5);
  });

  it('item tanpa subtopik (soal scope topic) → tidak membuat kartu Konsep Umum di p_subtopics', async () => {
    const bareRows = [
      { ...mcqRow('m1', 'Soal satu', 0), subtopic: null },
      { ...mcqRow('m2', 'Soal dua', 1), subtopic: null },
      { ...mcqRow('m3', 'Soal tiga', 2), subtopic: null },
      { ...essayRow('e1', 'Esai satu'), subtopic: null },
    ];
    db = makeDb({ rows: bareRows });
    mocks.db.mockReturnValue(db);
    const token = createZenQuizAttemptToken({
      attemptId: '11111111-1111-4111-8111-111111111111',
      learnerId,
      topicId,
      itemIds,
    });

    const res = await POST(
      new Request('http://localhost/api/horizon/recall', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          attemptToken: token,
          mcqAnswers: [0, 1, -1],
          essayAnswers: ['Jawaban esai saya.'],
        }),
      })
    );
    expect(res.status).toBe(200);

    const rpcArgs = (db.rpc.mock.calls as unknown as Array<[string, Record<string, unknown>]>)[0][1];
    const subtopics = rpcArgs.p_subtopics as Array<Record<string, unknown>>;
    expect(subtopics).toHaveLength(0);
    expect(subtopics.some((s) => s.subtopic === 'Konsep Umum')).toBe(false);
  });

  it('mode active-recall: 5 MCQ + 1 esai dinilai dinamis (mcqScore = benar/5, totalMcqs = 5)', async () => {
    const activeRows = [
      mcqRow('m1', 'Soal satu', 0),
      mcqRow('m2', 'Soal dua', 1),
      mcqRow('m3', 'Soal tiga', 2),
      mcqRow('m4', 'Soal empat', 0),
      mcqRow('m5', 'Soal lima', 1),
      essayRow('e1', 'Esai satu'),
    ];
    db = makeDb({ rows: activeRows });
    mocks.db.mockReturnValue(db);
    const token = createZenQuizAttemptToken({
      attemptId: '11111111-1111-4111-8111-111111111111',
      learnerId,
      topicId,
      itemIds: ['m1', 'm2', 'm3', 'm4', 'm5', 'e1'],
    });

    const res = await POST(
      new Request('http://localhost/api/horizon/recall', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          attemptToken: token,
          mcqAnswers: [0, 1, 0, 0, 3], // benar: m1, m2, m4 → 3 dari 5
          essayAnswers: ['Jawaban esai saya.'],
        }),
      })
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.totalMcqs).toBe(5);
    expect(body.mcqCorrectCount).toBe(3);
    expect(body.mcqScore).toBeCloseTo(3 / 5, 5);
    expect(body.finalScore).toBeCloseTo(0.36 + 0.32, 5);
    expect(body.mcqReview).toHaveLength(5);
  });

  it('menolak jumlah mcqAnswers yang tidak sama dengan jumlah MCQ di attempt', async () => {
    const activeRows = [
      mcqRow('m1', 'Soal satu', 0),
      mcqRow('m2', 'Soal dua', 1),
      mcqRow('m3', 'Soal tiga', 2),
      mcqRow('m4', 'Soal empat', 0),
      mcqRow('m5', 'Soal lima', 1),
      essayRow('e1', 'Esai satu'),
    ];
    db = makeDb({ rows: activeRows });
    mocks.db.mockReturnValue(db);
    const token = createZenQuizAttemptToken({
      attemptId: '11111111-1111-4111-8111-111111111111',
      learnerId,
      topicId,
      itemIds: ['m1', 'm2', 'm3', 'm4', 'm5', 'e1'],
    });

    const res = await POST(
      new Request('http://localhost/api/horizon/recall', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          attemptToken: token,
          mcqAnswers: [0, 1, 2],
          essayAnswers: ['Jawaban esai saya.'],
        }),
      })
    );
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
  });

  it('attempt practiceOnly tetap mengirim p_subtopics (retensi tetap terbarui)', async () => {
    db = makeDb({ rows, mission: null }); // Modul 02 belum terverifikasi
    mocks.db.mockReturnValue(db);
    const token = createZenQuizAttemptToken({
      attemptId: '11111111-1111-4111-8111-111111111111',
      learnerId,
      topicId,
      itemIds,
    });

    const res = await POST(
      new Request('http://localhost/api/horizon/recall', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          attemptToken: token,
          mcqAnswers: [0, 0, -1],
          essayAnswers: ['Jawaban esai saya.'],
        }),
      })
    );
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.practiceOnly).toBe(true);
    expect(body.passed).toBe(false);

    const rpcArgs = (db.rpc.mock.calls as unknown as Array<[string, Record<string, unknown>]>)[0][1];
    const subtopics = rpcArgs.p_subtopics as Array<Record<string, unknown>>;
    expect(subtopics.length).toBeGreaterThan(0);
    expect(body.subtopicUpdates).toHaveLength(subtopics.length);
  });
});
