import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

const generatorMocks = vi.hoisted(() => ({
  generateZenQuiz: vi.fn(),
  validateGeneratedZenQuiz: vi.fn(),
}));

vi.mock('@/lib/ai/zen-quiz-generator', () => ({
  generateZenQuiz: generatorMocks.generateZenQuiz,
  validateGeneratedZenQuiz: generatorMocks.validateGeneratedZenQuiz,
}));

import {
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

function mcqRow(
  id: string,
  question: string,
  opts: {
    origin?: 'ai' | 'fallback';
    correctIndex?: number;
    subtopic?: string;
    retention?: number;
    lastReviewedAt?: string;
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
    retention_estimate: opts.retention ?? 0.5,
    stability_hours: 24,
    last_reviewed_at: opts.lastReviewedAt ?? null,
    created_at: '2026-12-01T00:00:00.000Z',
  };
}

function essayRow(id: string, prompt: string, origin: 'ai' | 'fallback' = 'ai') {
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
      for (const method of ['select', 'eq']) {
        chain[method] = () => chain;
      }
      chain.order = () => {
        isLatest = true;
        latestTopicQueried = true;
        return chain;
      };
      chain.limit = () => chain;
      chain.maybeSingle = () =>
        Promise.resolve({
          data: isLatest ? opts.latestTopic ?? null : opts.topic ?? null,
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
    expect(publicQuiz.questions.essay).toBeTruthy();
    expect(publicQuiz.attemptToken).toBeTruthy();
    expect(publicQuiz.questions.mcqs[0]).not.toHaveProperty('correctIndex');
    expect(publicQuiz.questions.mcqs[0]).not.toHaveProperty('explanation');
    expect(publicQuiz.questions.essay).not.toHaveProperty('sampleKeyPoints');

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
      essay: {
        id: 'ge',
        question: 'Esai Gen',
        rubric: 'Rubrik gen',
        sampleKeyPoints: ['KP'],
      },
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
    expect(result.publicQuiz.questions.essay.id).toContain('new-essay-');
  });

  it('generate gagal quality gate dan bank tetap kurang → QUIZ_BANK_UNAVAILABLE', async () => {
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
      essay: {
        id: 'ge',
        question: 'Esai Gen',
        rubric: 'Rubrik gen',
        sampleKeyPoints: [],
      },
    });

    const fake = makeFakeDb({
      topic: { id: topicId, title: 'React Dasar', ai_modules: [] },
      bank: [],
    });

    await expect(
      startZenFocusQuiz({
        db: fake.db,
        learnerId,
        topicId,
        fallbackToLatest: false,
      })
    ).rejects.toMatchObject({ code: 'QUIZ_BANK_UNAVAILABLE' });
    expect(fake.getInsertCount()).toBe(0);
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
      essay: {
        id: 'ge',
        question: 'Esai Gen',
        rubric: 'Rubrik gen',
        sampleKeyPoints: ['KP'],
        subtopic: 'Sub B',
      },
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
      essay: {
        id: 'ge',
        question: 'Esai Gen',
        rubric: 'Rubrik gen',
        sampleKeyPoints: ['KP'],
        subtopic: 'Sub B',
      },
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
      essay: {
        id: 'ge',
        question: 'Esai Gen',
        rubric: 'Rubrik gen',
        sampleKeyPoints: ['KP'],
        subtopic: 'Sub A',
      },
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
});
