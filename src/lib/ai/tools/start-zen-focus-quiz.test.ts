import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

const serviceMocks = vi.hoisted(() => ({
  startZenFocusQuiz: vi.fn(),
}));

vi.mock('@/lib/horizon/zen-quiz-service', () => ({
  startZenFocusQuiz: serviceMocks.startZenFocusQuiz,
  ZenQuizStartError: class ZenQuizStartError extends Error {
    code: string;
    status: number;
    constructor(code: string, message: string, status = 500) {
      super(message);
      this.code = code;
      this.status = status;
    }
  },
}));

import {
  executeStartZenFocusQuiz,
  startZenFocusQuizArgsSchema,
} from './start-zen-focus-quiz';
import {
  executeHermesToolCall,
  runHermesToolCalls,
} from './index';

const learnerId = '22222222-2222-4222-8222-222222222222';
const activeTopicId = '33333333-3333-4333-8333-333333333333';
const otherTopicId = '44444444-4444-4444-8444-444444444444';

interface DbOpts {
  topics?: Record<string, { id: string; title: string }> | null;
}

function makeDb(opts: DbOpts = {}) {
  const topics = opts.topics ?? null;
  const from = vi.fn((table: string) => {
    if (table !== 'topics') throw new Error(`Tabel tak terduga: ${table}`);
    const chain: Record<string, unknown> = {};
    let requestedId: string | null = null;
    chain.select = () => chain;
    chain.eq = (col: string, value: string) => {
      if (col === 'id') requestedId = value;
      return chain;
    };
    chain.maybeSingle = () =>
      Promise.resolve({
        data: requestedId && topics ? topics[requestedId] ?? null : null,
        error: null,
      });
    return chain;
  });
  return {
    db: { from } as unknown as SupabaseClient,
    from,
  };
}

function publicQuiz(overrides: Record<string, unknown> = {}) {
  return {
    publicQuiz: {
      topicId: activeTopicId,
      topicTitle: 'React Dasar',
      attemptToken: 'secret-attempt-token',
      retentionEstimate: 0.5,
      questions: {
        mcqs: [
          { id: 'm1', question: 'Q1', options: ['A', 'B', 'C', 'D'] },
          { id: 'm2', question: 'Q2', options: ['A', 'B', 'C', 'D'] },
          { id: 'm3', question: 'Q3', options: ['A', 'B', 'C', 'D'] },
        ],
        essay: { id: 'e1', question: 'Essay', rubric: 'Rubrik' },
      },
      ...overrides,
    },
    isFallback: false,
  };
}

describe('start_zen_focus_quiz args & executor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('Zod menolak topicId bukan UUID, topicTitle > 200, dan properti asing', () => {
    expect(
      startZenFocusQuizArgsSchema.safeParse({ topicId: 'bukan-uuid' }).success
    ).toBe(false);
    expect(
      startZenFocusQuizArgsSchema.safeParse({ topicTitle: 'x'.repeat(201) })
        .success
    ).toBe(false);
    expect(
      startZenFocusQuizArgsSchema.safeParse({ learnerId, extra: true } as Record<
        string,
        unknown
      >).success
    ).toBe(false);
  });

  it('topicId & topicTitle kosong → memakai activeTopicId dari context', async () => {
    serviceMocks.startZenFocusQuiz.mockResolvedValue(publicQuiz());
    const fake = makeDb();
    const result = await executeStartZenFocusQuiz(
      {
        db: fake.db,
        learnerId,
        activeTopicId,
        activeTopicTitle: 'React Dasar',
      },
      {}
    );
    expect(serviceMocks.startZenFocusQuiz).toHaveBeenCalledWith(
      expect.objectContaining({
        learnerId,
        topicId: activeTopicId,
        fallbackToLatest: false,
      })
    );
    expect(result.artifact?.publicQuiz.attemptToken).toBe('secret-attempt-token');
    expect(result.forModel).toMatchObject({ ok: true, topicId: activeTopicId });
  });

  it('topicTitle cocok dengan topik aktif → memakai topik aktif', async () => {
    serviceMocks.startZenFocusQuiz.mockResolvedValue(publicQuiz());
    const fake = makeDb();
    const result = await executeStartZenFocusQuiz(
      {
        db: fake.db,
        learnerId,
        activeTopicId,
        activeTopicTitle: 'React Dasar',
      },
      { topicTitle: '  react dasar  ' }
    );
    expect(result.forModel).toMatchObject({ ok: true });
    expect(serviceMocks.startZenFocusQuiz).toHaveBeenCalledWith(
      expect.objectContaining({ topicId: activeTopicId })
    );
  });

  it('topicTitle berbeda dari topik aktif tanpa topicId → TOPIC_ID_REQUIRED tanpa memanggil service', async () => {
    const fake = makeDb();
    const result = await executeStartZenFocusQuiz(
      {
        db: fake.db,
        learnerId,
        activeTopicId,
        activeTopicTitle: 'React Dasar',
      },
      { topicTitle: 'CSS Dasar' }
    );
    expect(result.forModel).toMatchObject({ ok: false, code: 'TOPIC_ID_REQUIRED' });
    expect(result.artifact).toBeUndefined();
    expect(serviceMocks.startZenFocusQuiz).not.toHaveBeenCalled();
  });

  it('topicId valid milik learner → memakai judul dari DB, bukan argumen model', async () => {
    serviceMocks.startZenFocusQuiz.mockResolvedValue(
      publicQuiz({ topicId: otherTopicId, topicTitle: 'CSS Dasar' })
    );
    const fake = makeDb({
      topics: {
        [otherTopicId]: { id: otherTopicId, title: 'CSS Dasar' },
      },
    });
    const result = await executeStartZenFocusQuiz(
      {
        db: fake.db,
        learnerId,
        activeTopicId,
        activeTopicTitle: 'React Dasar',
      },
      {
        topicId: otherTopicId,
        // model mengarang judul; DB otoritatif
        topicTitle: 'Judul Karangan Model',
      }
    );
    expect(serviceMocks.startZenFocusQuiz).toHaveBeenCalledWith(
      expect.objectContaining({ topicId: otherTopicId, learnerId })
    );
    expect(result.forModel).toMatchObject({
      ok: true,
      topicTitle: 'CSS Dasar',
    });
  });

  it('topicId bukan milik learner → TOPIC_NOT_FOUND', async () => {
    const fake = makeDb({ topics: {} });
    const result = await executeStartZenFocusQuiz(
      { db: fake.db, learnerId, activeTopicId },
      { topicId: otherTopicId }
    );
    expect(result.forModel).toMatchObject({ ok: false, code: 'TOPIC_NOT_FOUND' });
    expect(serviceMocks.startZenFocusQuiz).not.toHaveBeenCalled();
  });

  it('forModel tidak memuat attemptToken/itemIds/kunci; artifact berisi publicQuiz lengkap', async () => {
    serviceMocks.startZenFocusQuiz.mockResolvedValue(publicQuiz());
    const fake = makeDb();
    const result = await executeStartZenFocusQuiz(
      { db: fake.db, learnerId, activeTopicId, activeTopicTitle: 'React Dasar' },
      {}
    );
    const modelJson = JSON.stringify(result.forModel);
    expect(modelJson).not.toContain('secret-attempt-token');
    expect(modelJson).not.toContain('correctIndex');
    expect(modelJson).not.toContain('sampleKeyPoints');
    expect(result.artifact?.publicQuiz.questions.mcqs).toHaveLength(3);
  });

  it('registry: argumen JSON rusak & tool tak dikenal → error terstruktur, tidak throw', async () => {
    const fake = makeDb();
    const ctx = { db: fake.db, learnerId, activeTopicId };
    const badJson = await executeHermesToolCall(
      'start_zen_focus_quiz',
      '{rusak',
      ctx
    );
    expect(badJson.forModel).toMatchObject({ ok: false, code: 'INVALID_ARGUMENTS' });

    const unknown = await executeHermesToolCall('drop_tables', '{}', ctx);
    expect(unknown.forModel).toMatchObject({ ok: false, code: 'UNKNOWN_TOOL' });
  });

  it('runHermesToolCalls menolak call duplikat dan menghormati maxCalls', async () => {
    serviceMocks.startZenFocusQuiz.mockResolvedValue(publicQuiz());
    const fake = makeDb();
    const ctx = { db: fake.db, learnerId, activeTopicId, activeTopicTitle: 'React Dasar' };
    const call = (id: string) => ({
      id,
      type: 'function' as const,
      function: { name: 'start_zen_focus_quiz', arguments: '{}' },
    });
    const run = await runHermesToolCalls([call('c1'), call('c2')], ctx, 2);
    expect(run.processedCalls).toHaveLength(2);
    expect(serviceMocks.startZenFocusQuiz).toHaveBeenCalledTimes(1);
    const second = JSON.parse(String(run.toolMessages[1].content));
    expect(second).toMatchObject({ ok: false, code: 'DUPLICATE_TOOL_CALL' });

    serviceMocks.startZenFocusQuiz.mockClear();
    const limited = await runHermesToolCalls(
      [call('c1'), call('c2'), call('c3')],
      ctx,
      1
    );
    expect(limited.processedCalls).toHaveLength(1);
  });
});
