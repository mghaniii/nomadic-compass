import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

const generatorMocks = vi.hoisted(() => ({
  generateZenQuiz: vi.fn(),
  validateGeneratedZenQuiz: vi.fn(),
}));

vi.mock('@/lib/ai/zen-quiz-generator', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/lib/ai/zen-quiz-generator')>();
  return {
    ...actual,
    generateZenQuiz: generatorMocks.generateZenQuiz,
    validateGeneratedZenQuiz: generatorMocks.validateGeneratedZenQuiz,
  };
});

import {
  getQuizModeFromSourceRefs,
  getQuizScopeFromSourceRefs,
  isBankItemUsableForMode,
  isBankItemUsableForScope,
  QUIZ_MODE_SOURCE_TAG,
  QUIZ_SCOPE_SOURCE_TAG,
  resolveEligibleSubtopics,
  startZenFocusQuiz,
  ZenQuizStartError,
} from './zen-quiz-service';
import { verifyZenQuizAttemptToken } from './zen-quiz-attempt';
import {
  serializeEssayRubric,
  serializeMcqRubric,
} from './zen-quiz-bank';

const learnerId = '22222222-2222-4222-8222-222222222222';
const topicId = '33333333-3333-4333-8333-333333333333';
const ACTIVE_RECALL_TAGS = [QUIZ_MODE_SOURCE_TAG['active-recall']];
const ACTIVE_RECALL_SUBTOPIC_TAGS = [
  ...ACTIVE_RECALL_TAGS,
  QUIZ_SCOPE_SOURCE_TAG.subtopic,
];
const ACTIVE_RECALL_TOPIC_TAGS = [
  ...ACTIVE_RECALL_TAGS,
  QUIZ_SCOPE_SOURCE_TAG.topic,
];
const ZEN_TAGS = [QUIZ_MODE_SOURCE_TAG.zen];

function mcqRow(
  id: string,
  question: string,
  opts: {
    origin?: 'ai' | 'fallback';
    correctIndex?: number;
    subtopic?: string;
    retention?: number;
    lastReviewedAt?: string;
    sourceRefs?: string[];
  } = {}
) {
  return {
    id,
    learner_id: learnerId,
    topic_id: topicId,
    prompt: question,
    rubric: serializeMcqRubric(
      {
        id,
        question,
        options: ['A', 'B', 'C', 'D'],
        correctIndex: opts.correctIndex ?? 1,
        explanation: `Penjelasan ${question}`,
      },
      { origin: opts.origin ?? 'ai', subtopic: opts.subtopic ?? 'Subtopik' }
    ),
    item_type: 'mcq',
    subtopic: opts.subtopic ?? 'Subtopik',
    content_hash: `hash-${id}`,
    source_refs: opts.sourceRefs ?? [],
    retention_estimate: opts.retention ?? 0.5,
    stability_hours: 24,
    last_reviewed_at: opts.lastReviewedAt ?? null,
    created_at: '2026-12-01T00:00:00.000Z',
  };
}

function essayRow(
  id: string,
  prompt: string,
  origin: 'ai' | 'fallback' = 'ai',
  sourceRefs: string[] = []
) {
  return {
    id,
    learner_id: learnerId,
    topic_id: topicId,
    prompt,
    rubric: serializeEssayRubric(
      {
        id,
        question: prompt,
        rubric: 'Rubrik esai',
        sampleKeyPoints: ['Poin kunci 1', 'Poin kunci 2'],
      },
      { origin }
    ),
    item_type: 'essay',
    subtopic: 'Subtopik',
    content_hash: `hash-${id}`,
    source_refs: sourceRefs,
    retention_estimate: 0.5,
    stability_hours: 24,
    last_reviewed_at: null,
    created_at: '2026-12-01T00:00:00.000Z',
  };
}

function sufficientBank() {
  return [
    mcqRow('mcq-1', 'Soal 1'),
    mcqRow('mcq-2', 'Soal 2'),
    mcqRow('mcq-3', 'Soal 3'),
    essayRow('essay-1', 'Esai 1'),
  ];
}

interface FakeDbOptions {
  topic?: Record<string, unknown> | null;
  activeTopic?: Record<string, unknown> | null;
  latestTopic?: Record<string, unknown> | null;
  evalRow?: Record<string, unknown> | null;
  bank?: Array<Record<string, unknown>>;
  /** Kartu Active Recall quiz_pack yang sudah ada sebelumnya. */
  cards?: Array<Record<string, unknown>>;
  /** Simulasikan kegagalan query kartu quiz_pack (jalur fallback bank). */
  quizPackQueryThrows?: boolean;
  insertError?: { message: string } | null;
}

function makeFakeDb(opts: FakeDbOptions = {}) {
  const bank = [...(opts.bank ?? [])];
  const cards: Array<Record<string, unknown>> = [...(opts.cards ?? [])];
  let insertCount = 0;
  let latestTopicQueried = false;
  let idCounter = 0;

  const terminalChain = (result: { data: unknown; error: unknown }) => {
    const chain: Record<string, unknown> = {};
    for (const method of ['select', 'eq', 'order', 'limit', 'in', 'is']) {
      chain[method] = () => chain;
    }
    chain.maybeSingle = () => Promise.resolve(result);
    chain.then = (
      resolve: (value: unknown) => unknown,
      reject?: (error: unknown) => unknown
    ) => Promise.resolve(result).then(resolve, reject);
    return chain;
  };

  const from = vi.fn((table: string) => {
    if (table === 'topics') {
      const chain: Record<string, unknown> = {};
      let isLatest = false;
      let wantsActive = false;
      chain.select = () => chain;
      chain.eq = (column: string, value: unknown) => {
        if (column === 'status' && value === 'active') wantsActive = true;
        return chain;
      };
      chain.order = () => {
        isLatest = true;
        latestTopicQueried = true;
        return chain;
      };
      chain.limit = () => chain;
      chain.maybeSingle = () =>
        Promise.resolve({
          data: wantsActive
            ? opts.activeTopic ?? null
            : isLatest
              ? opts.latestTopic ?? null
              : opts.topic ?? null,
          error: null,
        });
      return chain;
    }
    if (table === 'module_evaluations') {
      return terminalChain({ data: opts.evalRow ?? null, error: null });
    }
    if (table === 'recall_items') {
      const selectChain = () => {
        const chain: Record<string, unknown> = {};
        let isQuizPackQuery = false;
        chain.select = () => chain;
        chain.eq = (column: string, value: unknown) => {
          if (column === 'item_type' && value === 'quiz_pack') {
            if (opts.quizPackQueryThrows) {
              throw new Error('quiz_pack query gagal');
            }
            isQuizPackQuery = true;
          }
          return chain;
        };
        for (const method of ['in', 'is', 'order', 'limit']) {
          chain[method] = () => chain;
        }
        chain.then = (
          resolve: (value: unknown) => unknown,
          reject?: (error: unknown) => unknown
        ) =>
          Promise.resolve({
            data: isQuizPackQuery ? cards : bank,
            error: null,
          }).then(resolve, reject);
        return chain;
      };
      return {
        ...selectChain(),
        select: selectChain,
        insert: (rows: Array<Record<string, unknown>>) => {
          if (rows.every((row) => row.item_type === 'quiz_pack')) {
            const created = rows.map((row) => {
              idCounter += 1;
              const id = `card-${idCounter}`;
              cards.push({ ...row, id });
              return { id, content_hash: row.content_hash };
            });
            return {
              select: () => Promise.resolve({ data: created, error: null }),
            };
          }
          insertCount += 1;
          const created = rows.map((row) => {
            idCounter += 1;
            const id =
              row.item_type === 'essay'
                ? `new-essay-${idCounter}`
                : `new-mcq-${idCounter}`;
            const stored = { ...row, id };
            bank.push(stored);
            return { id, content_hash: row.content_hash };
          });
          return {
            select: () =>
              Promise.resolve({
                data: opts.insertError ? null : created,
                error: opts.insertError ?? null,
              }),
          };
        },
      };
    }
    throw new Error(`Tabel tak terduga: ${table}`);
  });

  return {
    db: { from } as unknown as SupabaseClient,
    from,
    getInsertCount: () => insertCount,
    getCards: () => cards,
    getBankRows: () => bank,
    wasLatestTopicQueried: () => latestTopicQueried,
  };
}

describe('startZenFocusQuiz', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    generatorMocks.validateGeneratedZenQuiz.mockReturnValue({
      valid: true,
      errors: [],
    });
  });

  it('menolak topicId yang tidak ada / bukan milik learner', async () => {
    const fake = makeFakeDb({ topic: null });
    await expect(
      startZenFocusQuiz({
        db: fake.db,
        learnerId,
        topicId,
        fallbackToLatest: false,
      })
    ).rejects.toMatchObject({
      code: 'TOPIC_NOT_FOUND',
      status: 404,
    });
    expect(fake.getInsertCount()).toBe(0);
  });

  it('fallbackToLatest: false tidak pernah memakai topik terbaru', async () => {
    const fake = makeFakeDb({
      topic: null,
      latestTopic: { id: topicId, title: 'Topik Terbaru', ai_modules: [] },
    });
    await expect(
      startZenFocusQuiz({
        db: fake.db,
        learnerId,
        topicId: null,
        fallbackToLatest: false,
      })
    ).rejects.toBeInstanceOf(ZenQuizStartError);
    expect(fake.wasLatestTopicQueried()).toBe(false);
  });

  it('fallbackToLatest: true mengutamakan topik ACTIVE, bukan topik terbaru yang belum diaktifkan', async () => {
    const activeId = '55555555-5555-4555-8555-555555555555';
    const newerInactiveId = '66666666-6666-4666-8666-666666666666';
    const fake = makeFakeDb({
      activeTopic: { id: activeId, title: 'Topik Aktif', ai_modules: [] },
      latestTopic: {
        id: newerInactiveId,
        title: 'Topik Baru Belum Diaktifkan',
        ai_modules: [],
      },
      bank: sufficientBank(),
    });

    const result = await startZenFocusQuiz({
      db: fake.db,
      learnerId,
      topicId: null,
      fallbackToLatest: true,
    });

    expect(result.publicQuiz.topicId).toBe(activeId);
    expect(result.publicQuiz.topicTitle).toBe('Topik Aktif');
  });

  it('fallbackToLatest: true memilih topik terbaru untuk paritas GET', async () => {
    const fake = makeFakeDb({
      bank: sufficientBank(),
      latestTopic: {
        id: topicId,
        title: 'React Dasar',
        ai_modules: [],
      },
    });
    const result = await startZenFocusQuiz({
      db: fake.db,
      learnerId,
      topicId: null,
      fallbackToLatest: true,
    });
    expect(fake.wasLatestTopicQueried()).toBe(true);
    expect(result.publicQuiz.topicTitle).toBe('React Dasar');
    expect(result.publicQuiz.topicId).toBe(topicId);
  });

  it('bank cukup: tidak memanggil generator, tidak insert, payload tanpa kunci', async () => {
    const fake = makeFakeDb({
      topic: { id: topicId, title: 'React Dasar', ai_modules: [] },
      bank: sufficientBank(),
    });
    const result = await startZenFocusQuiz({
      db: fake.db,
      learnerId,
      topicId,
      fallbackToLatest: false,
    });

    expect(generatorMocks.generateZenQuiz).not.toHaveBeenCalled();
    expect(fake.getInsertCount()).toBe(0);

    const { publicQuiz, isFallback } = result;
    expect(isFallback).toBe(false);
    expect(publicQuiz.questions.mcqs).toHaveLength(3);
    expect(publicQuiz.questions.essays[0]).toBeTruthy();
    expect(publicQuiz.attemptToken).toBeTruthy();
    expect(publicQuiz.questions.mcqs[0]).not.toHaveProperty('correctIndex');
    expect(publicQuiz.questions.mcqs[0]).not.toHaveProperty('explanation');
    expect(publicQuiz.questions.essays[0]).not.toHaveProperty('sampleKeyPoints');

    const serialized = JSON.stringify(publicQuiz);
    expect(serialized).not.toContain('correctIndex');
    expect(serialized).not.toContain('sampleKeyPoints');
    expect(serialized).not.toContain('Penjelasan Soal');

    const payload = verifyZenQuizAttemptToken(publicQuiz.attemptToken);
    expect(payload).not.toBeNull();
    expect(payload?.learnerId).toBe(learnerId);
    expect(payload?.topicId).toBe(topicId);
    expect(payload?.itemIds).toHaveLength(4);
  });

  it('bank kurang: generate dipanggil dengan learnerId + adaptif, lalu insert dan pakai item baru', async () => {
    generatorMocks.generateZenQuiz.mockResolvedValue({
      origin: 'ai',
      mcqs: [
        {
          id: 'g1',
          question: 'Soal Gen 1',
          options: ['A', 'B', 'C', 'D'],
          correctIndex: 0,
          explanation: 'Gen 1',
        },
        {
          id: 'g2',
          question: 'Soal Gen 2',
          options: ['A', 'B', 'C', 'D'],
          correctIndex: 1,
          explanation: 'Gen 2',
        },
        {
          id: 'g3',
          question: 'Soal Gen 3',
          options: ['A', 'B', 'C', 'D'],
          correctIndex: 2,
          explanation: 'Gen 3',
        },
      ],
      essays: [{
        id: 'ge',
        question: 'Esai Gen',
        rubric: 'Rubrik gen',
        sampleKeyPoints: ['KP'],
      }],
    });

    const fake = makeFakeDb({
      topic: {
        id: topicId,
        title: 'React Dasar',
        ai_modules: [
          { moduleNumber: '01', subtopics: ['State & useState hook'] },
          { moduleNumber: '02', title: 'Bangun Aplikasi' },
        ],
      },
      evalRow: { result: null, deep_result: null },
      bank: [mcqRow('old-1', 'Lama 1')],
    });

    const result = await startZenFocusQuiz({
      db: fake.db,
      learnerId,
      topicId,
      fallbackToLatest: false,
    });

    expect(generatorMocks.generateZenQuiz).toHaveBeenCalledTimes(1);
    const genArgs = generatorMocks.generateZenQuiz.mock.calls[0];
    expect(genArgs[0]).toBe('React Dasar');
    expect(genArgs[3]).toMatchObject({ learnerId });
    expect(fake.getInsertCount()).toBe(1);

    expect(result.publicQuiz.questions.mcqs).toHaveLength(3);
    expect(
      result.publicQuiz.questions.mcqs.every((m) =>
        m.id.startsWith('new-mcq-')
      )
    ).toBe(true);
    expect(result.publicQuiz.questions.essays[0].id).toContain('new-essay-');
  });

  it('mode zen: mengirim budgetMs berupa durasi sisa (bukan deadlineMs epoch)', async () => {
    generatorMocks.generateZenQuiz.mockResolvedValue({
      origin: 'ai',
      mcqs: [0, 1, 2].map((idx) => ({
        id: `g${idx + 1}`,
        question: `Soal Gen ${idx + 1}`,
        options: ['A', 'B', 'C', 'D'],
        correctIndex: idx,
        explanation: `Gen ${idx + 1}`,
      })),
      essays: [{
        id: 'ge',
        question: 'Esai Gen',
        rubric: 'Rubrik gen',
        sampleKeyPoints: ['KP'],
      }],
    });

    const fake = makeFakeDb({
      topic: { id: topicId, title: 'React Dasar', ai_modules: [{ moduleNumber: '01', subtopics: ['Sub A'] }] },
      evalRow: { result: null, deep_result: null },
      bank: [],
    });

    await startZenFocusQuiz({
      db: fake.db,
      learnerId,
      topicId,
      fallbackToLatest: false,
    });

    expect(generatorMocks.generateZenQuiz).toHaveBeenCalledTimes(1);
    const genOptions = generatorMocks.generateZenQuiz.mock.calls[0][3];
    expect(genOptions.deadlineMs).toBeUndefined();
    expect(genOptions.budgetMs).toBeGreaterThan(21_000);
    expect(genOptions.budgetMs).toBeLessThanOrEqual(22_000);
  });

  it('mode active-recall: budgetMs tiap batch menyusut mengikuti shared deadline dan tetap >= 4 detik', async () => {
    const realNow = Date.now.bind(Date);
    let now = realNow();
    const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => now);

    try {
      generatorMocks.generateZenQuiz.mockImplementation(async (
        _title: string,
        _subs?: string[],
        _mission?: string,
        opts?: { targetSubtopics?: string[] }
      ) => {
        now += 10_000;
        const targets = opts?.targetSubtopics ?? [];
        return {
          origin: 'ai' as const,
          mcqs: targets.map((sub, idx) => ({
            id: `g-${sub}`,
            question: `Soal Gen ${sub}`,
            options: ['Opsi A', 'Opsi B', 'Opsi C', 'Opsi D'],
            correctIndex: idx % 4,
            explanation: `Penjelasan untuk ${sub}`,
            subtopic: sub,
          })),
          essays: [{
            id: 'ge',
            question: 'Esai Gen',
            rubric: 'Rubrik gen',
            sampleKeyPoints: ['Poin kunci'],
            subtopic: targets[0],
          }],
        };
      });

      const subtopics = Array.from({ length: 8 }, (_, idx) => `Subtopik ${idx + 1}`);
      const fake = makeFakeDb({
        topic: {
          id: topicId,
          title: 'React Dasar',
          ai_modules: [{ moduleNumber: '01', subtopics }],
        },
        evalRow: { result: { covered_subtopics: subtopics } },
        bank: [essayRow('essay-1', 'Esai 1', 'ai', ACTIVE_RECALL_SUBTOPIC_TAGS)],
      });

      await startZenFocusQuiz({
        db: fake.db,
        learnerId,
        topicId,
        mode: 'active-recall',
        fallbackToLatest: false,
      });

      expect(generatorMocks.generateZenQuiz).toHaveBeenCalledTimes(2);
      const budgets = generatorMocks.generateZenQuiz.mock.calls.map(
        (call) => (call[3] as { budgetMs?: number }).budgetMs
      );
      expect(budgets[0]).toBeGreaterThan(35_000);
      expect(budgets[0]).toBeLessThanOrEqual(36_000);
      expect(budgets[1]).toBeLessThan(budgets[0] as number);
      expect(budgets[1]).toBeGreaterThanOrEqual(4_000);
      for (const call of generatorMocks.generateZenQuiz.mock.calls) {
        expect((call[3] as { deadlineMs?: number }).deadlineMs).toBeUndefined();
      }
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('forceRegenerate mode zen: generator dipaksa, soal baru masuk bank dan soal lama tidak monopol kuis', async () => {
    generatorMocks.generateZenQuiz.mockResolvedValue({
      origin: 'ai',
      mcqs: [
        {
          id: 'g1',
          question: 'Soal Gen 1',
          options: ['A', 'B', 'C', 'D'],
          correctIndex: 0,
          explanation: 'Gen 1',
        },
        {
          id: 'g2',
          question: 'Soal Gen 2',
          options: ['A', 'B', 'C', 'D'],
          correctIndex: 1,
          explanation: 'Gen 2',
        },
        {
          id: 'g3',
          question: 'Soal Gen 3',
          options: ['A', 'B', 'C', 'D'],
          correctIndex: 2,
          explanation: 'Gen 3',
        },
      ],
      essays: [{
        id: 'ge',
        question: 'Esai Gen',
        rubric: 'Rubrik gen',
        sampleKeyPoints: ['KP'],
      }],
    });

    const fake = makeFakeDb({
      topic: { id: topicId, title: 'React Dasar', ai_modules: [{ moduleNumber: '01', subtopics: ['Sub A'] }] },
      evalRow: { result: null, deep_result: null },
      bank: [mcqRow('old-1', 'Lama 1', { subtopic: 'Sub Lain' })],
    });

    const result = await startZenFocusQuiz({
      db: fake.db,
      learnerId,
      topicId,
      forceRegenerate: true,
      fallbackToLatest: false,
    });

    expect(generatorMocks.generateZenQuiz).toHaveBeenCalledTimes(1);
    const genOptions = generatorMocks.generateZenQuiz.mock.calls[0][3];
    expect(typeof genOptions.requestNonce).toBe('string');
    expect(genOptions.requestNonce.length).toBeGreaterThan(0);
    // Soal baru harus disimpan ke bank agar "Acak Soal Baru" benar-benar menampilkan soal baru.
    expect(fake.getInsertCount()).toBeGreaterThan(0);
    const bankMcqs = fake.getBankRows().filter((r) => r.item_type === 'mcq');
    expect(
      bankMcqs.map((r) => r.prompt)
    ).toEqual(expect.arrayContaining(['Soal Gen 1', 'Soal Gen 2', 'Soal Gen 3']));

    const questions = result.publicQuiz.questions.mcqs.map((m) => m.question);
    expect(questions).toHaveLength(3);
    expect(result.publicQuiz.questions.essays[0].question).toBe('Esai Gen');
    // Kuis yang dikembalikan tidak boleh semuanya soal lama ('Lama 1').
    expect(questions.every((q) => q === 'Lama 1')).toBe(false);
  });

  it('forceRegenerate mode zen: dengan bank lama banyak, soal baru hasil AI tetap terpilih semua', async () => {
    generatorMocks.generateZenQuiz.mockResolvedValue({
      origin: 'ai',
      mcqs: [
        { id: 'n1', question: 'Soal Baru 1', options: ['A', 'B', 'C', 'D'], correctIndex: 0, explanation: 'Baru 1' },
        { id: 'n2', question: 'Soal Baru 2', options: ['A', 'B', 'C', 'D'], correctIndex: 1, explanation: 'Baru 2' },
        { id: 'n3', question: 'Soal Baru 3', options: ['A', 'B', 'C', 'D'], correctIndex: 2, explanation: 'Baru 3' },
      ],
      essays: [{ id: 'ne', question: 'Esai Baru 1', rubric: 'Rubrik baru', sampleKeyPoints: ['KP'] }],
    });

    const subtopicCycle = ['Sub A', 'Sub B', 'Sub C'];
    const oldMcqs = Array.from({ length: 9 }, (_, idx) =>
      mcqRow(`old-mcq-${idx + 1}`, `Soal Lama ${idx + 1}`, {
        subtopic: subtopicCycle[idx % subtopicCycle.length],
      })
    );
    const oldEssays = Array.from({ length: 6 }, (_, idx) =>
      essayRow(`old-essay-${idx + 1}`, `Esai Lama ${idx + 1}`)
    );

    const fake = makeFakeDb({
      topic: {
        id: topicId,
        title: 'React Dasar',
        ai_modules: [{ moduleNumber: '01', subtopics: subtopicCycle }],
      },
      evalRow: { result: null, deep_result: null },
      bank: [...oldMcqs, ...oldEssays],
    });

    const result = await startZenFocusQuiz({
      db: fake.db,
      learnerId,
      topicId,
      forceRegenerate: true,
      fallbackToLatest: false,
    });

    const questions = result.publicQuiz.questions.mcqs.map((m) => m.question).sort();
    expect(questions).toEqual(['Soal Baru 1', 'Soal Baru 2', 'Soal Baru 3']);
    expect(result.publicQuiz.questions.essays[0].question).toBe('Esai Baru 1');
  });

  it('forceRegenerate mode active-recall: tiap subtopik memakai soal baru hasil AI walau bank lama banyak', async () => {
    generatorMocks.generateZenQuiz.mockImplementation(
      async (
        _title: string,
        _subs?: string[],
        _mission?: string,
        opts?: { targetSubtopics?: string[] }
      ) => {
        const targets = opts?.targetSubtopics ?? [];
        return {
          origin: 'ai' as const,
          mcqs: targets.map((sub, idx) => ({
            id: `new-${sub}`,
            question: `Soal Baru ${sub}`,
            options: ['A', 'B', 'C', 'D'],
            correctIndex: idx % 4,
            explanation: `Penjelasan ${sub}`,
            subtopic: sub,
          })),
          essays: [{
            id: 'new-essay',
            question: 'Esai Baru AR',
            rubric: 'Rubrik baru AR',
            sampleKeyPoints: ['KP'],
            subtopic: targets[0],
          }],
        };
      }
    );

    const oldBank = [
      ...Array.from({ length: 4 }, (_, idx) =>
        mcqRow(`old-a-${idx}`, `Lama A ${idx}`, {
          subtopic: 'Sub A',
          sourceRefs: ACTIVE_RECALL_SUBTOPIC_TAGS,
        })
      ),
      ...Array.from({ length: 4 }, (_, idx) =>
        mcqRow(`old-b-${idx}`, `Lama B ${idx}`, {
          subtopic: 'Sub B',
          sourceRefs: ACTIVE_RECALL_SUBTOPIC_TAGS,
        })
      ),
      ...Array.from({ length: 4 }, (_, idx) =>
        essayRow(`old-essay-${idx}`, `Esai Lama AR ${idx}`, 'ai', ACTIVE_RECALL_SUBTOPIC_TAGS)
      ),
    ];

    const fake = makeFakeDb({
      topic: {
        id: topicId,
        title: 'React Dasar',
        ai_modules: [{ moduleNumber: '01', subtopics: ['Sub A', 'Sub B'] }],
      },
      evalRow: { result: { covered_subtopics: ['Sub A', 'Sub B'] } },
      bank: oldBank,
    });

    const result = await startZenFocusQuiz({
      db: fake.db,
      learnerId,
      topicId,
      mode: 'active-recall',
      forceRegenerate: true,
      fallbackToLatest: false,
    });

    const questions = result.publicQuiz.questions.mcqs.map((m) => m.question).sort();
    expect(questions).toEqual(['Soal Baru Sub A', 'Soal Baru Sub B']);
    expect(result.publicQuiz.questions.essays[0].question).toBe('Esai Baru AR');
  });

  it('generate gagal quality gate → fallback deterministik mengisi bank agar kuis tetap siap', async () => {
    generatorMocks.validateGeneratedZenQuiz.mockReturnValue({
      valid: false,
      errors: ['rusak'],
    });
    generatorMocks.generateZenQuiz.mockResolvedValue({
      origin: 'fallback',
      mcqs: [
        {
          id: 'g1',
          question: 'Soal Gen 1',
          options: ['A', 'B', 'C', 'D'],
          correctIndex: 0,
          explanation: 'Gen 1',
        },
      ],
      essays: [{
        id: 'ge',
        question: 'Esai Gen',
        rubric: 'Rubrik gen',
        sampleKeyPoints: [],
      }],
    });

    const fake = makeFakeDb({
      topic: { id: topicId, title: 'React Dasar', ai_modules: [] },
      bank: [],
    });

    const result = await startZenFocusQuiz({
      db: fake.db,
      learnerId,
      topicId,
      fallbackToLatest: false,
    });

    expect(result.publicQuiz.questions.mcqs).toHaveLength(3);
    expect(result.publicQuiz.questions.essays[0]).toBeTruthy();
    expect(result.isFallback).toBe(true);
    expect(fake.getInsertCount()).toBe(1);
  });

  it('menandai isFallback true bila item terpilih ber-origin fallback', async () => {
    const fake = makeFakeDb({
      topic: { id: topicId, title: 'React Dasar', ai_modules: [] },
      bank: [
        mcqRow('mcq-1', 'Soal 1', { origin: 'fallback' }),
        mcqRow('mcq-2', 'Soal 2'),
        mcqRow('mcq-3', 'Soal 3'),
        essayRow('essay-1', 'Esai 1'),
      ],
    });
    const result = await startZenFocusQuiz({
      db: fake.db,
      learnerId,
      topicId,
      fallbackToLatest: false,
    });
    expect(result.isFallback).toBe(true);
  });

  it('membuat kartu Active Recall quiz_pack untuk tiap subtopik topik target', async () => {
    const fake = makeFakeDb({
      topic: {
        id: topicId,
        title: 'React Dasar',
        ai_modules: [
          { moduleNumber: '01', subtopics: ['Sub A', 'Sub B'] },
        ],
      },
      bank: sufficientBank(),
    });
    await startZenFocusQuiz({
      db: fake.db,
      learnerId,
      topicId,
      fallbackToLatest: false,
    });

    const cards = fake.getCards();
    expect(cards).toHaveLength(2);
    for (const card of cards) {
      expect(card.item_type).toBe('quiz_pack');
      expect(card.status).toBe('fog');
      expect(card.retention_estimate).toBe(0.45);
    }
    expect(cards.map((c) => c.subtopic).sort()).toEqual(['Sub A', 'Sub B']);
    // Bank soal tidak ikut tersisip sebagai kartu.
    expect(fake.getBankRows().every((r) => r.item_type !== 'quiz_pack')).toBe(
      true
    );
  });

  it('ranking fokus memakai retensi kartu subtopik (meng-override bank)', async () => {
    generatorMocks.generateZenQuiz.mockResolvedValue({
      origin: 'ai',
      mcqs: [
        {
          id: 'g1',
          question: 'Soal Gen 1',
          options: ['A', 'B', 'C', 'D'],
          correctIndex: 0,
          explanation: 'Gen 1',
          subtopic: 'Sub A',
        },
        {
          id: 'g2',
          question: 'Soal Gen 2',
          options: ['A', 'B', 'C', 'D'],
          correctIndex: 1,
          explanation: 'Gen 2',
          subtopic: 'Sub B',
        },
        {
          id: 'g3',
          question: 'Soal Gen 3',
          options: ['A', 'B', 'C', 'D'],
          correctIndex: 2,
          explanation: 'Gen 3',
          subtopic: 'Sub A',
        },
      ],
      essays: [{
        id: 'ge',
        question: 'Esai Gen',
        rubric: 'Rubrik gen',
        sampleKeyPoints: ['KP'],
        subtopic: 'Sub B',
      }],
    });
    const nowIso = new Date().toISOString();
    const oldIso = new Date(Date.now() - 48 * 3_600_000).toISOString();
    const fake = makeFakeDb({
      topic: {
        id: topicId,
        title: 'React Dasar',
        ai_modules: [{ moduleNumber: '01', subtopics: ['Sub A', 'Sub B'] }],
      },
      // Bank menyatakan A kuat dan B lemah (kebalikan kartu) → kartu harus menang.
      bank: [
        {
          ...mcqRow('bank-a', 'Soal Bank A', {
            subtopic: 'Sub A',
            retention: 1.0,
            lastReviewedAt: nowIso,
          }),
          stability_hours: 72,
        },
        {
          ...essayRow('bank-b', 'Esai Bank B'),
          subtopic: 'Sub B',
          rubric: serializeEssayRubric(
            {
              id: 'bank-b',
              question: 'Esai Bank B',
              rubric: 'Rubrik',
              sampleKeyPoints: ['Poin'],
            },
            { subtopic: 'Sub B' }
          ),
          retention_estimate: 0.45,
          stability_hours: 24,
          last_reviewed_at: oldIso,
        },
      ],
      // Kartu: A rendah (terakhir diuji 48 jam lalu), B terjaga (baru diuji).
      cards: [
        {
          id: 'card-a',
          learner_id: learnerId,
          topic_id: topicId,
          prompt: 'Active Recall: Sub A',
          item_type: 'quiz_pack',
          subtopic: 'Sub A',
          retention_estimate: 0.45,
          stability_hours: 24,
          last_reviewed_at: oldIso,
          next_review_at: nowIso,
          status: 'fog',
          created_at: oldIso,
        },
        {
          id: 'card-b',
          learner_id: learnerId,
          topic_id: topicId,
          prompt: 'Active Recall: Sub B',
          item_type: 'quiz_pack',
          subtopic: 'Sub B',
          retention_estimate: 1.0,
          stability_hours: 72,
          last_reviewed_at: nowIso,
          next_review_at: nowIso,
          status: 'mastered',
          created_at: nowIso,
        },
      ],
    });

    await startZenFocusQuiz({
      db: fake.db,
      learnerId,
      topicId,
      fallbackToLatest: false,
    });

    expect(generatorMocks.generateZenQuiz).toHaveBeenCalledTimes(1);
    const adaptive = generatorMocks.generateZenQuiz.mock.calls[0][3].adaptive;
    // Kartu A lemah → paling prioritas; kartu B kuat → paling akhir.
    expect(adaptive.focusSubtopics).toEqual(['Sub A', 'Sub B']);
  });

  it('ensure gagal tidak menggagalkan kuis dan ranking fallback ke bank soal', async () => {
    generatorMocks.generateZenQuiz.mockResolvedValue({
      origin: 'ai',
      mcqs: [
        {
          id: 'g1',
          question: 'Soal Gen 1',
          options: ['A', 'B', 'C', 'D'],
          correctIndex: 0,
          explanation: 'Gen 1',
          subtopic: 'Sub A',
        },
        {
          id: 'g2',
          question: 'Soal Gen 2',
          options: ['A', 'B', 'C', 'D'],
          correctIndex: 1,
          explanation: 'Gen 2',
          subtopic: 'Sub B',
        },
        {
          id: 'g3',
          question: 'Soal Gen 3',
          options: ['A', 'B', 'C', 'D'],
          correctIndex: 2,
          explanation: 'Gen 3',
          subtopic: 'Sub A',
        },
      ],
      essays: [{
        id: 'ge',
        question: 'Esai Gen',
        rubric: 'Rubrik gen',
        sampleKeyPoints: ['KP'],
        subtopic: 'Sub B',
      }],
    });
    const nowIso = new Date().toISOString();
    const oldIso = new Date(Date.now() - 48 * 3_600_000).toISOString();
    const fake = makeFakeDb({
      topic: {
        id: topicId,
        title: 'React Dasar',
        ai_modules: [{ moduleNumber: '01', subtopics: ['Sub A', 'Sub B'] }],
      },
      quizPackQueryThrows: true,
      bank: [
        {
          ...mcqRow('bank-a', 'Soal Bank A', {
            subtopic: 'Sub A',
            retention: 1.0,
            lastReviewedAt: nowIso,
          }),
          stability_hours: 72,
        },
        {
          ...essayRow('bank-b', 'Esai Bank B'),
          subtopic: 'Sub B',
          rubric: serializeEssayRubric(
            {
              id: 'bank-b',
              question: 'Esai Bank B',
              rubric: 'Rubrik',
              sampleKeyPoints: ['Poin'],
            },
            { subtopic: 'Sub B' }
          ),
          retention_estimate: 0.45,
          stability_hours: 24,
          last_reviewed_at: oldIso,
        },
      ],
    });

    const result = await startZenFocusQuiz({
      db: fake.db,
      learnerId,
      topicId,
      fallbackToLatest: false,
    });

    expect(result.publicQuiz.questions.mcqs).toHaveLength(3);
    expect(generatorMocks.generateZenQuiz).toHaveBeenCalledTimes(1);
    const adaptive = generatorMocks.generateZenQuiz.mock.calls[0][3].adaptive;
    // Tanpa kartu, retensi bank dipakai: B lemah → prioritas, A kuat → akhir.
    expect(adaptive.focusSubtopics).toEqual(['Sub B', 'Sub A']);
  });

  it('soal hasil generate disimpan dengan subtopik dari generator (bukan round-robin)', async () => {
    generatorMocks.generateZenQuiz.mockResolvedValue({
      origin: 'ai',
      mcqs: [
        {
          id: 'g1',
          question: 'Soal Gen 1',
          options: ['A', 'B', 'C', 'D'],
          correctIndex: 0,
          explanation: 'Gen 1',
          subtopic: 'Sub B',
        },
        {
          id: 'g2',
          question: 'Soal Gen 2',
          options: ['A', 'B', 'C', 'D'],
          correctIndex: 1,
          explanation: 'Gen 2',
          subtopic: 'Sub A',
        },
        {
          id: 'g3',
          question: 'Soal Gen 3',
          options: ['A', 'B', 'C', 'D'],
          correctIndex: 2,
          explanation: 'Gen 3',
          subtopic: 'Sub B',
        },
      ],
      essays: [{
        id: 'ge',
        question: 'Esai Gen',
        rubric: 'Rubrik gen',
        sampleKeyPoints: ['KP'],
        subtopic: 'Sub A',
      }],
    });

    const fake = makeFakeDb({
      topic: {
        id: topicId,
        title: 'React Dasar',
        ai_modules: [
          { moduleNumber: '01', subtopics: ['Sub A', 'Sub B'] },
        ],
      },
      bank: [],
    });
    const result = await startZenFocusQuiz({
      db: fake.db,
      learnerId,
      topicId,
      fallbackToLatest: false,
    });

    expect(result.publicQuiz.questions.mcqs).toHaveLength(3);
    const insertedMcqs = fake
      .getBankRows()
      .filter((r) => r.item_type === 'mcq');
    expect(insertedMcqs.map((r) => r.subtopic)).toEqual([
      'Sub B',
      'Sub A',
      'Sub B',
    ]);
    const insertedEssay = fake.getBankRows().find((r) => r.item_type === 'essay');
    expect(insertedEssay?.subtopic).toBe('Sub A');
  });

  it('pickQuizItems mendiversifikasi MCQ lintas subtopik fokus', async () => {
    const nowIso = new Date().toISOString();
    const fake = makeFakeDb({
      topic: {
        id: topicId,
        title: 'React Dasar',
        ai_modules: [
          { moduleNumber: '01', subtopics: ['Sub A', 'Sub B'] },
        ],
      },
      bank: [
        mcqRow('mcq-a1', 'Soal A1', { subtopic: 'Sub A' }),
        mcqRow('mcq-a2', 'Soal A2', { subtopic: 'Sub A' }),
        mcqRow('mcq-a3', 'Soal A3', { subtopic: 'Sub A' }),
        mcqRow('mcq-b1', 'Soal B1', { subtopic: 'Sub B' }),
        essayRow('essay-1', 'Esai 1'),
      ],
      // Kartu A baru (45%) < kartu B terjaga → fokus: A dulu, lalu B.
      cards: [
        {
          id: 'card-a',
          learner_id: learnerId,
          topic_id: topicId,
          prompt: 'Active Recall: Sub A',
          item_type: 'quiz_pack',
          subtopic: 'Sub A',
          retention_estimate: 0.45,
          stability_hours: 24,
          last_reviewed_at: null,
          next_review_at: nowIso,
          status: 'fog',
          created_at: nowIso,
        },
        {
          id: 'card-b',
          learner_id: learnerId,
          topic_id: topicId,
          prompt: 'Active Recall: Sub B',
          item_type: 'quiz_pack',
          subtopic: 'Sub B',
          retention_estimate: 1.0,
          stability_hours: 72,
          last_reviewed_at: nowIso,
          next_review_at: nowIso,
          status: 'mastered',
          created_at: nowIso,
        },
      ],
    });
    const result = await startZenFocusQuiz({
      db: fake.db,
      learnerId,
      topicId,
      fallbackToLatest: false,
    });

    // Tanpa diversifikasi, 3 MCQ teratas semuanya 'Sub A' (fokus #1).
    // Dengan diversifikasi, 1 MCQ 'Sub B' wajib terwakili.
    const ids = result.publicQuiz.questions.mcqs.map((m) => m.id);
    expect(ids).toContain('mcq-b1');
    expect(ids.filter((id) => id.startsWith('mcq-a'))).toHaveLength(2);
  });

  it('mode active-recall: semua subtopik beres + bank cukup → 1 MCQ per subtopik (5) + 1 esai tanpa generator', async () => {
    const subtopics = ['Sub A', 'Sub B', 'Sub C', 'Sub D', 'Sub E'];
    const fake = makeFakeDb({
      topic: {
        id: topicId,
        title: 'React Dasar',
        ai_modules: [{ moduleNumber: '01', subtopics }],
      },
      evalRow: { result: { covered_subtopics: subtopics } },
      bank: [
        ...subtopics.map((sub, idx) =>
          mcqRow(`mcq-${idx + 1}`, `Soal ${sub}`, {
            subtopic: sub,
            sourceRefs: ACTIVE_RECALL_TAGS,
          })
        ),
        essayRow('essay-1', 'Esai 1', 'ai', ACTIVE_RECALL_TAGS),
      ],
    });

    const result = await startZenFocusQuiz({
      db: fake.db,
      learnerId,
      topicId,
      mode: 'active-recall',
      fallbackToLatest: false,
    });

    expect(generatorMocks.generateZenQuiz).not.toHaveBeenCalled();
    expect(fake.getInsertCount()).toBe(0);
    expect(result.publicQuiz.mode).toBe('active-recall');
    expect(result.publicQuiz.questions.mcqs).toHaveLength(5);
    expect(result.publicQuiz.questions.mcqs.map((m) => m.question)).toEqual(
      subtopics.map((sub) => `Soal ${sub}`)
    );
    expect(result.publicQuiz.questions.essays[0]).toBeTruthy();
    const payload = verifyZenQuizAttemptToken(result.publicQuiz.attemptToken);
    expect(payload?.itemIds).toHaveLength(6);
  });

  it('mode active-recall: semua beres + bank kurang → generate hanya subtopik yang kurang, lalu 5 MCQ + 1 esai', async () => {
    generatorMocks.generateZenQuiz.mockResolvedValue({
      origin: 'ai',
      mcqs: ['Sub C', 'Sub D', 'Sub E'].map((sub, idx) => ({
        id: `g-${idx}`,
        question: `Soal Gen ${sub}`,
        options: ['A', 'B', 'C', 'D'],
        correctIndex: idx,
        explanation: `Penjelasan ${sub}`,
        subtopic: sub,
      })),
      essays: [{
        id: 'ge',
        question: 'Esai Gen',
        rubric: 'Rubrik gen',
        sampleKeyPoints: ['KP'],
        subtopic: 'Sub A',
      }],
    });
    const subtopics = ['Sub A', 'Sub B', 'Sub C', 'Sub D', 'Sub E'];
    const fake = makeFakeDb({
      topic: {
        id: topicId,
        title: 'React Dasar',
        ai_modules: [{ moduleNumber: '01', subtopics }],
      },
      evalRow: { result: { covered_subtopics: subtopics } },
      bank: [
        mcqRow('mcq-a', 'Soal Sub A', {
          subtopic: 'Sub A',
          sourceRefs: ACTIVE_RECALL_TAGS,
        }),
        mcqRow('mcq-b', 'Soal Sub B', {
          subtopic: 'Sub B',
          sourceRefs: ACTIVE_RECALL_TAGS,
        }),
        essayRow('essay-1', 'Esai 1', 'ai', ACTIVE_RECALL_TAGS),
      ],
    });

    const result = await startZenFocusQuiz({
      db: fake.db,
      learnerId,
      topicId,
      mode: 'active-recall',
      fallbackToLatest: false,
    });

    expect(generatorMocks.generateZenQuiz).toHaveBeenCalledTimes(1);
    const genOptions = generatorMocks.generateZenQuiz.mock.calls[0][3];
    expect(genOptions.targetSubtopics).toEqual(['Sub C', 'Sub D', 'Sub E']);
    expect(generatorMocks.validateGeneratedZenQuiz).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        allowedSubtopics: ['Sub C', 'Sub D', 'Sub E'],
        expectedMcqCount: 3,
        requireEachSubtopic: true,
      })
    );
    expect(result.publicQuiz.mode).toBe('active-recall');
    expect(result.publicQuiz.questions.mcqs).toHaveLength(5);
    const subtopicSet = new Set(
      result.publicQuiz.questions.mcqs.map((m) => m.question)
    );
    for (const sub of subtopics) {
      expect(subtopicSet.has(`Soal ${sub}`) || subtopicSet.has(`Soal Gen ${sub}`)).toBe(true);
    }
  });

  it('mode active-recall: semua beres (8 subtopik) dipecah batch 6 + 2 dan lolos quality gate asli', async () => {
    const actual = await vi.importActual<
      typeof import('@/lib/ai/zen-quiz-generator')
    >('@/lib/ai/zen-quiz-generator');
    generatorMocks.validateGeneratedZenQuiz.mockImplementation(
      (quiz, options) => actual.validateGeneratedZenQuiz(quiz, options)
    );
    generatorMocks.generateZenQuiz.mockImplementation(
      (
        _title: string,
        _subs?: string[],
        _mission?: string,
        opts?: { targetSubtopics?: string[] }
      ) => {
        const targets: string[] = opts?.targetSubtopics ?? [];
        return Promise.resolve({
          origin: 'ai' as const,
          mcqs: targets.map((sub, idx) => ({
            id: `g-${sub}`,
            question: `Soal Gen ${sub}`,
            options: ['Opsi A', 'Opsi B', 'Opsi C', 'Opsi D'],
            correctIndex: idx % 4,
            explanation: `Penjelasan mendalam untuk ${sub}`,
            subtopic: sub,
          })),
          essays: [
            {
              id: 'ge-1',
              question: 'Esai Gen Sintesis 1',
              rubric: 'Rubrik gen yang jelas',
              sampleKeyPoints: ['Poin kunci 1'],
              subtopic: targets[0],
            },
            {
              id: 'ge-2',
              question: 'Esai Gen Sintesis 2',
              rubric: 'Rubrik gen yang jelas',
              sampleKeyPoints: ['Poin kunci 2'],
              subtopic: targets[0],
            },
            {
              id: 'ge-3',
              question: 'Esai Gen Sintesis 3',
              rubric: 'Rubrik gen yang jelas',
              sampleKeyPoints: ['Poin kunci 3'],
              subtopic: targets[0],
            },
            {
              id: 'ge-4',
              question: 'Esai Gen Sintesis 4',
              rubric: 'Rubrik gen yang jelas',
              sampleKeyPoints: ['Poin kunci 4'],
              subtopic: targets[0],
            },
            {
              id: 'ge-5',
              question: 'Esai Gen Sintesis 5',
              rubric: 'Rubrik gen yang jelas',
              sampleKeyPoints: ['Poin kunci 5'],
              subtopic: targets[0],
            },
          ],
        });
      }
    );

    const subtopics = Array.from({ length: 8 }, (_, idx) => `Subtopik ${idx + 1}`);
    const fake = makeFakeDb({
      topic: {
        id: topicId,
        title: 'React Dasar',
        ai_modules: [{ moduleNumber: '01', subtopics }],
      },
      evalRow: { result: { covered_subtopics: subtopics } },
      bank: [essayRow('essay-1', 'Esai 1', 'ai', ACTIVE_RECALL_SUBTOPIC_TAGS)],
    });

    const result = await startZenFocusQuiz({
      db: fake.db,
      learnerId,
      topicId,
      mode: 'active-recall',
      fallbackToLatest: false,
    });

    expect(generatorMocks.generateZenQuiz).toHaveBeenCalledTimes(2);
    expect(generatorMocks.generateZenQuiz.mock.calls.map((call) => call[3]?.targetSubtopics)).toEqual([
      subtopics.slice(0, 6),
      subtopics.slice(6, 8),
    ]);
    expect(result.publicQuiz.questions.mcqs).toHaveLength(8);
    expect(result.publicQuiz.mode).toBe('active-recall');
    const subtopicSet = new Set(
      result.publicQuiz.questions.mcqs.map((m) => m.question)
    );
    for (const sub of subtopics) {
      expect(subtopicSet.has(`Soal Gen ${sub}`)).toBe(true);
    }
  });

  it('mode active-recall: semua beres + AI gagal / semua batch ditolak gate → fallback deterministik tetap menghasilkan N MCQ + esai', async () => {
    const actual = await vi.importActual<
      typeof import('@/lib/ai/zen-quiz-generator')
    >('@/lib/ai/zen-quiz-generator');
    generatorMocks.validateGeneratedZenQuiz.mockImplementation(
      (quiz, options) => actual.validateGeneratedZenQuiz(quiz, options)
    );
    generatorMocks.generateZenQuiz.mockResolvedValue({
      origin: 'ai',
      mcqs: [],
      essays: [{
        id: 'ge',
        question: 'Esai Gen',
        rubric: 'Rubrik gen',
        sampleKeyPoints: ['KP'],
      }],
    });

    const subtopics = Array.from({ length: 8 }, (_, idx) => `Subtopik ${idx + 1}`);
    const fake = makeFakeDb({
      topic: {
        id: topicId,
        title: 'React Dasar',
        ai_modules: [{ moduleNumber: '01', subtopics }],
      },
      evalRow: { result: { covered_subtopics: subtopics } },
      bank: [],
    });

    const result = await startZenFocusQuiz({
      db: fake.db,
      learnerId,
      topicId,
      mode: 'active-recall',
      fallbackToLatest: false,
    });

    expect(result.publicQuiz.mode).toBe('active-recall');
    expect(result.publicQuiz.questions.mcqs).toHaveLength(8);
    expect(result.publicQuiz.questions.essays[0]).toBeTruthy();
    expect(result.isFallback).toBe(true);
    expect(result.usedFallbackThisRequest).toBe(true);
  });

  it('bank berisi soal fallback lama tanpa generate baru → isFallback true tetapi usedFallbackThisRequest false', async () => {
    const fake = makeFakeDb({
      topic: { id: topicId, title: 'React Dasar', ai_modules: [] },
      bank: [
        mcqRow('mcq-1', 'Soal 1', { origin: 'fallback' }),
        mcqRow('mcq-2', 'Soal 2', { origin: 'fallback' }),
        mcqRow('mcq-3', 'Soal 3', { origin: 'fallback' }),
        essayRow('essay-1', 'Esai 1', 'fallback'),
      ],
    });

    const result = await startZenFocusQuiz({
      db: fake.db,
      learnerId,
      topicId,
      fallbackToLatest: false,
    });

    expect(generatorMocks.generateZenQuiz).not.toHaveBeenCalled();
    expect(result.isFallback).toBe(true);
    expect(result.usedFallbackThisRequest).toBe(false);
  });

  it('mode active-recall: subtopik beres duplikat di ai_modules di-dedupe sebelum menentukan jumlah soal', async () => {
    const fake = makeFakeDb({
      topic: {
        id: topicId,
        title: 'React Dasar',
        ai_modules: [
          { moduleNumber: '01', subtopics: ['Sub A', 'sub a', 'Sub B', 'Sub B'] },
        ],
      },
      evalRow: { result: { covered_subtopics: ['Sub A', 'Sub B'] } },
      bank: [
        mcqRow('mcq-a', 'Soal Sub A', {
          subtopic: 'Sub A',
          sourceRefs: ACTIVE_RECALL_TAGS,
        }),
        mcqRow('mcq-b', 'Soal Sub B', {
          subtopic: 'Sub B',
          sourceRefs: ACTIVE_RECALL_TAGS,
        }),
        essayRow('essay-1', 'Esai 1', 'ai', ACTIVE_RECALL_TAGS),
      ],
    });

    const result = await startZenFocusQuiz({
      db: fake.db,
      learnerId,
      topicId,
      mode: 'active-recall',
      fallbackToLatest: false,
    });

    expect(generatorMocks.generateZenQuiz).not.toHaveBeenCalled();
    expect(result.publicQuiz.questions.mcqs).toHaveLength(2);
    expect(result.publicQuiz.questions.essays[0]).toBeTruthy();
  });

  it('mode active-recall: hanya 1 subtopik dicoret → tepat 1 MCQ subtopik itu, subtopik lain tidak ditanyakan', async () => {
    const subtopics = ['Sub A', 'Sub B', 'Sub C'];
    const fake = makeFakeDb({
      topic: {
        id: topicId,
        title: 'React Dasar',
        ai_modules: [{ moduleNumber: '01', subtopics }],
      },
      evalRow: { result: { covered_subtopics: ['Sub B'] } },
      bank: [
        mcqRow('mcq-a', 'Soal Sub A', {
          subtopic: 'Sub A',
          sourceRefs: ACTIVE_RECALL_SUBTOPIC_TAGS,
        }),
        mcqRow('mcq-b', 'Soal Sub B', {
          subtopic: 'Sub B',
          sourceRefs: ACTIVE_RECALL_SUBTOPIC_TAGS,
        }),
        mcqRow('mcq-c', 'Soal Sub C', {
          subtopic: 'Sub C',
          sourceRefs: ACTIVE_RECALL_SUBTOPIC_TAGS,
        }),
        essayRow('essay-1', 'Esai 1', 'ai', ACTIVE_RECALL_SUBTOPIC_TAGS),
      ],
    });

    const result = await startZenFocusQuiz({
      db: fake.db,
      learnerId,
      topicId,
      mode: 'active-recall',
      fallbackToLatest: false,
    });

    expect(generatorMocks.generateZenQuiz).not.toHaveBeenCalled();
    expect(result.publicQuiz.questions.mcqs.map((m) => m.question)).toEqual([
      'Soal Sub B',
    ]);
    expect(result.publicQuiz.questions.essays[0]).toBeTruthy();
  });

  it('mode active-recall: belum ada subtopik dicoret → 3 MCQ + 1 esai umum sesuai topik, tanpa tag subtopik', async () => {
    const subtopics = ['Sub A', 'Sub B', 'Sub C'];
    generatorMocks.generateZenQuiz.mockResolvedValue({
      origin: 'ai',
      mcqs: [0, 1, 2].map((idx) => ({
        id: `gt-${idx}`,
        question: `Soal Umum Topik ${idx + 1}`,
        options: ['A', 'B', 'C', 'D'],
        correctIndex: idx,
        explanation: `Penjelasan umum ${idx + 1}`,
      })),
      essays: [{
        id: 'gte',
        question: 'Esai Umum Topik',
        rubric: 'Rubrik umum',
        sampleKeyPoints: ['Poin'],
      }],
    });
    const fake = makeFakeDb({
      topic: {
        id: topicId,
        title: 'React Dasar',
        ai_modules: [{ moduleNumber: '01', subtopics }],
      },
      evalRow: { result: { covered_subtopics: [] } },
      bank: [],
    });

    const result = await startZenFocusQuiz({
      db: fake.db,
      learnerId,
      topicId,
      mode: 'active-recall',
      fallbackToLatest: false,
    });

    expect(generatorMocks.generateZenQuiz).toHaveBeenCalledTimes(1);
    expect(generatorMocks.generateZenQuiz.mock.calls[0][3]).toEqual(
      expect.objectContaining({ scope: 'topic', targetSubtopics: [] })
    );
    expect(generatorMocks.validateGeneratedZenQuiz).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        allowedSubtopics: [],
        expectedMcqCount: 3,
        expectedEssayCount: 1,
      })
    );
    expect(result.publicQuiz.mode).toBe('active-recall');
    expect(result.publicQuiz.questions.mcqs).toHaveLength(3);
    expect(result.publicQuiz.questions.essays).toHaveLength(1);
    const inserted = fake.getBankRows().filter((r) => String(r.id).startsWith('new-'));
    expect(inserted.length).toBe(4);
    for (const row of inserted) {
      expect(row.source_refs).toEqual(ACTIVE_RECALL_TOPIC_TAGS);
      expect(row.subtopic).toBeNull();
    }
  });

  it('mode active-recall: transisi covered=[] → [Sub A] tidak memakai bank soal umum lama', async () => {
    const subtopics = ['Sub A', 'Sub B'];
    const fake = makeFakeDb({
      topic: {
        id: topicId,
        title: 'React Dasar',
        ai_modules: [{ moduleNumber: '01', subtopics }],
      },
      evalRow: { result: { covered_subtopics: ['Sub A'] } },
      bank: [
        mcqRow('topic-1', 'Soal Umum Lama', {
          subtopic: 'Subtopik',
          sourceRefs: ACTIVE_RECALL_TOPIC_TAGS,
        }),
        mcqRow('ar-a', 'Soal Sub A', {
          subtopic: 'Sub A',
          sourceRefs: ACTIVE_RECALL_SUBTOPIC_TAGS,
        }),
        essayRow('ar-essay', 'Esai Sub A', 'ai', ACTIVE_RECALL_SUBTOPIC_TAGS),
      ],
    });

    const result = await startZenFocusQuiz({
      db: fake.db,
      learnerId,
      topicId,
      mode: 'active-recall',
      fallbackToLatest: false,
    });

    expect(result.publicQuiz.questions.mcqs.map((m) => m.question)).toEqual([
      'Soal Sub A',
    ]);
  });
});

describe('resolveEligibleSubtopics & scope bank', () => {
  it('mencocokkan covered_subtopics secara persis seperti line-through di UI, berurutan sesuai daftar resmi', () => {
    const signals = {
      coveredSubtopics: ['  sub B ', 'Tidak Ada', 'Sub A'],
      criticalMisconception: false,
      sentimentState: null,
    };
    expect(
      resolveEligibleSubtopics({
        subtopics: ['Sub A', 'Sub B', 'Sub C'],
        signals,
      })
    ).toEqual(['Sub A', 'Sub B']);
    expect(
      resolveEligibleSubtopics({
        subtopics: ['Sub A', 'Sub B'],
        signals: { ...signals, coveredSubtopics: ['sub a', 'SUB A'] },
      })
    ).toEqual(['Sub A']);
    expect(
      resolveEligibleSubtopics({ subtopics: ['Sub A'], signals: { ...signals, coveredSubtopics: [] } })
    ).toEqual([]);
  });

  it('memisahkan scope subtopic/topic dan menjaga kompatibilitas baris lama tanpa tag scope', () => {
    expect(getQuizScopeFromSourceRefs(ACTIVE_RECALL_SUBTOPIC_TAGS)).toBe('subtopic');
    expect(getQuizScopeFromSourceRefs(ACTIVE_RECALL_TOPIC_TAGS)).toBe('topic');
    expect(getQuizScopeFromSourceRefs([])).toBeNull();
    expect(isBankItemUsableForScope(ACTIVE_RECALL_TOPIC_TAGS, 'topic')).toBe(true);
    expect(isBankItemUsableForScope(ACTIVE_RECALL_TOPIC_TAGS, 'subtopic')).toBe(false);
    expect(isBankItemUsableForScope(ACTIVE_RECALL_SUBTOPIC_TAGS, 'subtopic')).toBe(true);
    expect(isBankItemUsableForScope(ACTIVE_RECALL_TAGS, 'subtopic')).toBe(true);
    expect(isBankItemUsableForScope(ACTIVE_RECALL_TAGS, 'topic')).toBe(false);
  });
});

describe('pemisahan bank soal per mode via source_refs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    generatorMocks.validateGeneratedZenQuiz.mockReturnValue({
      valid: true,
      errors: [],
    });
  });

  it('mengenali tag mode dan memberi perlakuan kompatibel pada data lama tanpa tag', () => {
    expect(getQuizModeFromSourceRefs(ACTIVE_RECALL_TAGS)).toBe('active-recall');
    expect(getQuizModeFromSourceRefs(ZEN_TAGS)).toBe('zen');
    expect(getQuizModeFromSourceRefs([])).toBeNull();
    expect(getQuizModeFromSourceRefs(null)).toBeNull();
    expect(getQuizModeFromSourceRefs(['lain'])).toBeNull();

    expect(isBankItemUsableForMode(ACTIVE_RECALL_TAGS, 'active-recall')).toBe(true);
    expect(isBankItemUsableForMode(ACTIVE_RECALL_TAGS, 'zen')).toBe(false);
    expect(isBankItemUsableForMode(ZEN_TAGS, 'zen')).toBe(true);
    expect(isBankItemUsableForMode(ZEN_TAGS, 'active-recall')).toBe(false);
    expect(isBankItemUsableForMode([], 'zen')).toBe(true);
    expect(isBankItemUsableForMode([], 'active-recall')).toBe(false);
  });

  it('active-recall tidak memakai soal bank Zen/legacy dan menandai soal barunya', async () => {
    const subtopics = ['Sub A', 'Sub B'];
    generatorMocks.generateZenQuiz.mockResolvedValue({
      origin: 'ai',
      mcqs: subtopics.map((sub, idx) => ({
        id: `g-${idx}`,
        question: `Soal Active ${sub}`,
        options: ['A', 'B', 'C', 'D'],
        correctIndex: idx,
        explanation: `Penjelasan ${sub}`,
        subtopic: sub,
      })),
      essays: [{
        id: 'ge',
        question: 'Esai Active Recall',
        rubric: 'Rubrik',
        sampleKeyPoints: ['Poin'],
        subtopic: 'Sub A',
      }],
    });

    const fake = makeFakeDb({
      topic: {
        id: topicId,
        title: 'React Dasar',
        ai_modules: [{ moduleNumber: '01', subtopics }],
      },
      evalRow: { result: { covered_subtopics: subtopics } },
      bank: [
        mcqRow('zen-legacy', 'Soal Zen Legacy', { subtopic: 'Sub A' }),
        mcqRow('zen-tagged', 'Soal Zen Tagged', {
          subtopic: 'Sub B',
          sourceRefs: ZEN_TAGS,
        }),
        essayRow('zen-essay', 'Esai Zen', 'ai', ZEN_TAGS),
      ],
    });

    const result = await startZenFocusQuiz({
      db: fake.db,
      learnerId,
      topicId,
      mode: 'active-recall',
      fallbackToLatest: false,
    });

    expect(result.publicQuiz.questions.mcqs.map((m) => m.question)).toEqual([
      'Soal Active Sub A',
      'Soal Active Sub B',
    ]);
    expect(result.publicQuiz.questions.essays[0].question).toBe('Esai Active Recall');
    const inserted = fake.getBankRows().filter((r) => String(r.id).startsWith('new-'));
    expect(inserted.length).toBeGreaterThan(0);
    for (const row of inserted) {
      expect(row.source_refs).toEqual(ACTIVE_RECALL_SUBTOPIC_TAGS);
    }
  });

  it('zen tidak memakai soal ber-tag active-recall dan menandai soal barunya', async () => {
    generatorMocks.generateZenQuiz.mockResolvedValue({
      origin: 'ai',
      mcqs: [0, 1, 2].map((idx) => ({
        id: `gz-${idx}`,
        question: `Soal Zen Baru ${idx + 1}`,
        options: ['A', 'B', 'C', 'D'],
        correctIndex: idx,
        explanation: `Penjelasan Zen ${idx + 1}`,
      })),
      essays: [{
        id: 'gez',
        question: 'Esai Zen Baru',
        rubric: 'Rubrik Zen',
        sampleKeyPoints: ['Poin Zen'],
      }],
    });

    const fake = makeFakeDb({
      topic: { id: topicId, title: 'React Dasar', ai_modules: [] },
      bank: [
        mcqRow('ar-1', 'Soal AR 1', { sourceRefs: ACTIVE_RECALL_TAGS }),
        mcqRow('ar-2', 'Soal AR 2', { sourceRefs: ACTIVE_RECALL_TAGS }),
        mcqRow('ar-3', 'Soal AR 3', { sourceRefs: ACTIVE_RECALL_TAGS }),
        essayRow('ar-essay', 'Esai AR', 'ai', ACTIVE_RECALL_TAGS),
      ],
    });

    const result = await startZenFocusQuiz({
      db: fake.db,
      learnerId,
      topicId,
      mode: 'zen',
      fallbackToLatest: false,
    });

    expect(result.publicQuiz.questions.mcqs.map((m) => m.question)).toEqual([
      'Soal Zen Baru 1',
      'Soal Zen Baru 2',
      'Soal Zen Baru 3',
    ]);
    expect(result.publicQuiz.questions.essays[0].question).toBe('Esai Zen Baru');
    const inserted = fake.getBankRows().filter((r) => String(r.id).startsWith('new-'));
    expect(inserted).toHaveLength(4);
    for (const row of inserted) {
      expect(row.source_refs).toEqual(ZEN_TAGS);
    }
  });
});
