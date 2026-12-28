import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextResponse } from 'next/server';

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  rateLimit: vi.fn(),
  dialogue: vi.fn(),
}));

vi.mock('@/lib/nglakoni/server', () => ({
  learningSession: mocks.session,
  // Faithful stand-in for the shared error mapper: an error carrying a `status`
  // (as `LearningError` does) keeps it, everything else becomes 500.
  learningFailure: (error: unknown) =>
    NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Gagal',
      },
      { status: (error as { status?: number }).status ?? 500 }
    ),
}));
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: mocks.rateLimit }));
vi.mock('@/lib/ai/socratic-evaluator', () => ({
  continueSocraticDialogue: mocks.dialogue,
  getSubtopicsForTopic: () => ['Konsep inti'],
}));

import { GET, POST } from './route';
import { calculateEbbinghausRetention } from '@/lib/horizon/ebbinghaus';

const topicId = '550e8400-e29b-41d4-a716-446655440000';

function queryChain(data: unknown) {
  const chain: Record<string, unknown> = {};
  for (const method of ['select', 'eq', 'order', 'limit']) {
    chain[method] = vi.fn(() => chain);
  }
  chain.maybeSingle = vi.fn().mockResolvedValue({ data, error: null });
  chain.then = (
    resolve: (value: unknown) => unknown,
    reject?: (error: unknown) => unknown
  ) => Promise.resolve({ data, error: null }).then(resolve, reject);
  return chain;
}

function sessionWithRpc(
  rpc: ReturnType<typeof vi.fn>,
  historyLength = 0,
  customProfile?: Record<string, unknown>,
  customHistory?: Array<Record<string, unknown>>
) {
  const topic = {
    id: topicId,
    title: 'JavaScript Dasar',
    description: 'Dasar bahasa',
    status: 'active',
    ai_modules: [
      {
        id: 'module-1',
        moduleNumber: '01',
        title: 'Dasar',
        subtopics: ['Konsep inti'],
      },
    ],
  };
  const evaluation = {
    id: 'attempt-1',
    dialogue_version: 2,
    question: 'Apa konsep intinya?',
    result: {
      dialogue_history:
        customHistory ??
        Array.from({ length: historyLength }, (_, i) => ({
          role: i % 2 === 0 ? 'hermes' : 'learner',
          text: `turn-${i}`,
          timestamp: '2026-09-20T00:00:00.000Z',
        })),
      covered_subtopics: [],
    },
  };
  const reflectionInsert = vi.fn().mockResolvedValue({ error: null });
  const messageInsert = vi.fn().mockResolvedValue({ error: null });
  const learnerProfile = customProfile ?? {
    timezone: 'Asia/Jakarta',
    dnd_start_time: '22:00:00',
    active_start_time: '07:00:00',
    scheduler_mode: 'adhoc',
  };
  // Jalur quiet-hours & turn tool memperbarui baris evaluasi langsung (bukan via RPC).
  const updateChain = () => {
    const chain: Record<string, unknown> = {};
    chain.eq = vi.fn(() => chain);
    chain.select = vi.fn(() =>
      Promise.resolve({ data: [{ id: 'attempt-1' }], error: null })
    );
    chain.then = (
      resolve: (value: unknown) => unknown,
      reject?: (error: unknown) => unknown
    ) => Promise.resolve({ error: null }).then(resolve, reject);
    return chain;
  };
  const evaluationUpdate = vi.fn<(payload: Record<string, unknown>) => unknown>(
    () => updateChain()
  );
  const from = vi.fn((table: string) => {
    if (table === 'topics') return queryChain(topic);
    if (table === 'module_evaluations') {
      const chain = queryChain(evaluation);
      chain.update = evaluationUpdate;
      return chain;
    }
    if (table === 'conversations') return queryChain(null);
    if (table === 'reflections') return { insert: reflectionInsert };
    if (table === 'messages') return { insert: messageInsert };
    if (table === 'learners') return queryChain(learnerProfile);
    throw new Error(`Tabel tidak diduga: ${table}`);
  });
  return {
    userId: 'user-1',
    learnerId: 'learner-1',
    accountId: 'account-1',
    db: { from, rpc },
    evaluationUpdate,
    reflectionInsert,
  };
}

function request(message = 'JavaScript mengatur interaksi di browser.') {
  return new Request('https://app.test/api/horizon/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      topicId,
      message,
      persona: 'sokratis',
    }),
  });
}

const quizArtifact = {
  toolName: 'start_zen_focus_quiz' as const,
  isFallback: false,
  publicQuiz: {
    topicId,
    topicTitle: 'JavaScript Dasar',
    attemptToken: 'signed-attempt-token',
    retentionEstimate: 0.5,
    questions: {
      mcqs: [
        { id: 'm1', question: 'Q1', options: ['A', 'B', 'C', 'D'] },
        { id: 'm2', question: 'Q2', options: ['A', 'B', 'C', 'D'] },
        { id: 'm3', question: 'Q3', options: ['A', 'B', 'C', 'D'] },
      ],
      essay: { id: 'e1', question: 'Essay', rubric: 'Rubrik' },
    },
  },
};

describe('POST /api/horizon/chat durable evaluation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.rateLimit.mockReturnValue({ success: true });
    process.env.HERMES_WORKER_ENABLED = 'true';
  });

  it('menyimpan pesan biasa tanpa membuat deep-evaluation job', async () => {
    mocks.dialogue.mockResolvedValue({
      isCompleted: false,
      score: 0.55,
      hermesReply: 'Mari lanjutkan ke konsep berikutnya.',
      feedback: 'Belum menjadi kandidat.',
      critical_misconception: false,
      newlyCoveredSubtopics: [],
      provider: 'groq',
      model: 'test',
    });
    const rpc = vi.fn().mockResolvedValue({
      data: {
        dialogueVersion: 3,
        evaluationStatus: 'idle',
        isCompleted: false,
      },
      error: null,
    });
    mocks.session.mockResolvedValue(sessionWithRpc(rpc));

    const response = await POST(request());
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith(
      'socratic_record_turn',
      expect.objectContaining({ p_enqueue_deep: false })
    );
    expect(body.data.evaluation.status).toBe('awaiting_answer');
    expect(body.data.isCompleted).toBe(false);
  });

  it('mengantrekan kandidat tetapi tidak membuka Modul 02 sebelum worker selesai', async () => {
    mocks.dialogue.mockResolvedValue({
      isCompleted: true,
      score: 0.9,
      hermesReply: 'Menunggu validasi mendalam Hermes.',
      feedback: 'Kandidat.',
      critical_misconception: false,
      newlyCoveredSubtopics: ['Konsep inti'],
      provider: 'groq',
      model: 'test',
    });
    const rpc = vi.fn().mockResolvedValue({
      data: {
        dialogueVersion: 3,
        evaluationStatus: 'queued',
        jobId: 'job-1',
        isCompleted: false,
      },
      error: null,
    });
    mocks.session.mockResolvedValue(sessionWithRpc(rpc));

    const response = await POST(request());
    const body = await response.json();
    expect(rpc).toHaveBeenCalledWith(
      'socratic_record_turn',
      expect.objectContaining({ p_enqueue_deep: true })
    );
    expect(body.data.evaluation).toMatchObject({
      status: 'queued',
      jobId: 'job-1',
      authoritative: false,
    });
    expect(body.data.isCompleted).toBe(false);
  });

  it('gagal eksplisit saat kandidat muncul tetapi worker dinonaktifkan', async () => {
    process.env.HERMES_WORKER_ENABLED = 'false';
    mocks.dialogue.mockResolvedValue({
      isCompleted: true,
      score: 0.9,
      hermesReply: 'Menunggu validasi.',
      feedback: 'Kandidat.',
      critical_misconception: false,
      newlyCoveredSubtopics: ['Konsep inti'],
    });
    const rpc = vi.fn().mockResolvedValue({
      data: {
        dialogueVersion: 3,
        evaluationStatus: 'disabled',
        isCompleted: false,
      },
      error: null,
    });
    mocks.session.mockResolvedValue(sessionWithRpc(rpc));

    const response = await POST(request());
    const body = await response.json();
    expect(response.status).toBe(503);
    expect(rpc).toHaveBeenCalledWith(
      'socratic_record_turn',
      expect.objectContaining({ p_enqueue_deep: false })
    );
    expect(body.data.evaluation.authoritative).toBe(false);
  });

  it('mengembalikan 401 (bukan 500) ketika sesi tidak valid', async () => {
    const authError = Object.assign(
      new Error('Silakan masuk terlebih dahulu.'),
      {
        status: 401,
      }
    );
    mocks.session.mockRejectedValue(authError);

    const response = await POST(request());
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body.error).toBe('Silakan masuk terlebih dahulu.');
  });

  it('memangkas dialogue_history ke <= 24 sebelum memanggil RPC', async () => {
    mocks.dialogue.mockResolvedValue({
      isCompleted: false,
      score: 0.55,
      hermesReply: 'Balasan Hermes.',
      feedback: 'Belum kandidat.',
      critical_misconception: false,
      newlyCoveredSubtopics: [],
      provider: 'xkiro',
      model: 'qwen/qwen3.8-max:free',
    });
    const rpc = vi.fn().mockResolvedValue({
      data: {
        dialogueVersion: 27,
        evaluationStatus: 'idle',
        isCompleted: false,
      },
      error: null,
    });
    // 24 entri tersimpan + seed + 1 jawaban + 1 balasan = 27 > batas RPC 029.
    mocks.session.mockResolvedValue(sessionWithRpc(rpc, 24));

    const response = await POST(request());

    expect(response.status).toBe(200);
    const payload = rpc.mock.calls[0][1] as {
      p_dialogue_history: Array<{ role: string }>;
    };
    expect(payload.p_dialogue_history.length).toBeLessThanOrEqual(24);
    // Giliran pembuka tetap di posisi pertama; balasan terbaru tetap terakhir.
    expect(payload.p_dialogue_history[0]).toMatchObject({ text: 'turn-0' });
    expect(
      payload.p_dialogue_history[payload.p_dialogue_history.length - 1]
    ).toMatchObject({
      role: 'hermes',
      text: 'Balasan Hermes.',
    });
  });

  it('mengembalikan respons soft-mode saat quiet hours aktif', async () => {
    const quietProfile = {
      timezone: 'Asia/Jakarta',
      dnd_start_time: '00:00:00',
      active_start_time: '23:59:00',
      scheduler_mode: 'hybrid',
    };
    const rpc = vi.fn();
    const session = sessionWithRpc(rpc, 0, quietProfile);
    mocks.session.mockResolvedValueOnce(session);

    const response = await POST(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.softMode).toBe(true);
    expect(body.data.status).toBe('quiet_hours');
    expect(body.data.reply).toContain('Sudah larut malam, Pembelajar.');
    expect(rpc).not.toHaveBeenCalled();
    expect(session.evaluationUpdate).toHaveBeenCalled();
  });

  it('mencatat pasangan quiet-hours ke dialogue_history tanpa RPC, reflections, dan dialogue_version', async () => {
    const quietProfile = {
      timezone: 'Asia/Jakarta',
      dnd_start_time: '00:00:00',
      active_start_time: '23:59:00',
      scheduler_mode: 'hybrid',
    };
    const rpc = vi.fn();
    const session = sessionWithRpc(rpc, 0, quietProfile);
    mocks.session.mockResolvedValueOnce(session);

    const response = await POST(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(rpc).not.toHaveBeenCalled();
    expect(session.reflectionInsert).not.toHaveBeenCalled();

    // Update hanya menulis result + updated_at — dialog_version, status,
    // answer, feedback, question, dan deep-eval semuanya tak tersentuh.
    const updatePayload = session.evaluationUpdate.mock.calls[0][0] as Record<
      string,
      unknown
    >;
    expect(Object.keys(updatePayload).sort()).toEqual([
      'result',
      'updated_at',
    ]);
    const result = updatePayload.result as {
      dialogue_history: Array<Record<string, unknown>>;
      covered_subtopics: unknown[];
    };
    expect(result.covered_subtopics).toEqual([]);
    expect(result.dialogue_history).toHaveLength(2);
    expect(result.dialogue_history[0]).toMatchObject({
      role: 'learner',
      channel: 'web',
      soft_mode: true,
      text: 'JavaScript mengatur interaksi di browser.',
    });
    expect(result.dialogue_history[1]).toMatchObject({
      role: 'hermes',
      channel: 'web',
      soft_mode: true,
    });
    expect(
      String(result.dialogue_history[1].text)
    ).toContain('Sudah larut malam, Pembelajar.');
    expect(body.data.reply).toContain('Sudah larut malam, Pembelajar.');
  });

  it('tetap mengirim soft reply walau baris evaluasi belum ada (topik baru)', async () => {
    const quietProfile = {
      timezone: 'Asia/Jakarta',
      dnd_start_time: '00:00:00',
      active_start_time: '23:59:00',
      scheduler_mode: 'hybrid',
    };
    const rpc = vi.fn();
    const session = sessionWithRpc(rpc, 0, quietProfile);
    // module_evaluations kosong → tidak ada tempat menempel, balasan tetap jalan
    const originalFrom = session.db.from;
    (session.db as { from: unknown }).from = (table: string) =>
      table === 'module_evaluations' ? queryChain(null) : originalFrom(table);
    mocks.session.mockResolvedValueOnce(session);

    const response = await POST(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.softMode).toBe(true);
    expect(session.evaluationUpdate).not.toHaveBeenCalled();
  });

  it('giliran soft yang tersimpan tidak ikut dievaluasi setelah jam tenang berakhir', async () => {
    mocks.dialogue.mockResolvedValue({
      isCompleted: false,
      score: 0.5,
      hermesReply: 'Mari lanjutkan。',
      feedback: 'Belum kandidat.',
      critical_misconception: false,
      newlyCoveredSubtopics: [],
      provider: 'groq',
      model: 'test',
    });
    const rpc = vi.fn().mockResolvedValue({
      data: { dialogueVersion: 3, evaluationStatus: 'idle', isCompleted: false },
      error: null,
    });
    // Profil default 'adhoc' → quiet hours nonaktif. Riwayat memuat sepasang
    // giliran soft-mode di antara giliran biasa.
    const session = sessionWithRpc(
      rpc,
      0,
      undefined,
      [
        { role: 'hermes', text: 'turn-0', timestamp: '2026-09-20T00:00:00Z' },
        { role: 'learner', text: 'turn-1', timestamp: '2026-09-20T00:01:00Z' },
        {
          role: 'learner',
          text: 'Saya masih bingung, malam ini.',
          timestamp: '2026-09-21T23:30:00Z',
          channel: 'web',
          soft_mode: true,
        },
        {
          role: 'hermes',
          text: 'Sudah larut malam, Pembelajar.',
          timestamp: '2026-09-21T23:30:05Z',
          channel: 'web',
          soft_mode: true,
        },
      ]
    );
    mocks.session.mockResolvedValueOnce(session);

    const response = await POST(request());

    expect(response.status).toBe(200);
    expect(mocks.dialogue).toHaveBeenCalledOnce();
    const evaluatorArg = mocks.dialogue.mock.calls[0][0] as {
      history: Array<Record<string, unknown>>;
      turnCount: number;
    };
    // History yang dikirim ke evaluator bebas dari giliran "waktu tidur".
    expect(
      evaluatorArg.history.every((t) => t.text !== 'Sudah larut malam, Pembelajar.')
    ).toBe(true);
    expect(evaluatorArg.history).toHaveLength(2); // seed + turn-1; giliran baru di-slice
    // 2 learner turn biasa: turn-1 lama + pesan yang baru saja dikirim.
    // Giliran 'Saya masih bingung, malam ini.' (soft) tidak terhitung.
    expect(evaluatorArg.turnCount).toBe(2);
  });
});

describe('POST /api/horizon/chat — mulai kuis Zen Focus dari chat', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.rateLimit.mockReturnValue({ success: true });
    process.env.HERMES_WORKER_ENABLED = 'true';
  });

  it('tool turn sukses: data.quiz dikirim, tanpa RPC/reflections, riwayat non_scoring', async () => {
    mocks.dialogue.mockResolvedValue({
      isCompleted: false,
      score: 0,
      hermesReply: 'Kuis JavaScript Dasar sudah siap di jendela kuis.',
      feedback: 'Kuis disiapkan.',
      critical_misconception: false,
      newlyCoveredSubtopics: [],
      provider: 'groq',
      model: 'test',
      sentiment: { state: 'Tenang', calm_score: 80, cognitive_friction_detected: false },
      isToolTurn: true,
      quizStarted: quizArtifact,
    });
    const rpc = vi.fn();
    const session = sessionWithRpc(rpc);
    mocks.session.mockResolvedValueOnce(session);

    const response = await POST(request('Buatkan kuis'));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.quiz).toMatchObject({
      topicId,
      topicTitle: 'JavaScript Dasar',
      attemptToken: 'signed-attempt-token',
    });
    expect(body.data.quiz.questions.mcqs).toHaveLength(3);
    expect(body.data.quiz.questions.essay).toBeTruthy();
    expect(body.data.toolAction).toBe('start_zen_focus_quiz');
    expect(JSON.stringify(body.data.quiz)).not.toContain('correctIndex');
    expect(JSON.stringify(body.data.quiz)).not.toContain('sampleKeyPoints');

    expect(rpc).not.toHaveBeenCalled();
    expect(session.reflectionInsert).not.toHaveBeenCalled();

    const dialogueArg = mocks.dialogue.mock.calls[0][0] as {
      zenFocusTool?: {
        enabled: boolean;
        context: { activeTopicId: string; learnerId: string };
        learnerTopics: Array<{ id: string; title: string }>;
      };
    };
    expect(dialogueArg.zenFocusTool?.enabled).toBe(true);
    expect(dialogueArg.zenFocusTool?.context.activeTopicId).toBe(topicId);
    expect(dialogueArg.zenFocusTool?.context.learnerId).toBe('learner-1');
    expect(
      dialogueArg.zenFocusTool?.learnerTopics.some((t) => t.id === topicId)
    ).toBe(true);

    expect(session.evaluationUpdate).toHaveBeenCalledTimes(1);
    const updatePayload = session.evaluationUpdate.mock.calls[0][0] as Record<
      string,
      unknown
    >;
    expect(Object.keys(updatePayload).sort()).toEqual(['result', 'updated_at']);
    const history = (updatePayload.result as { dialogue_history: Array<Record<string, unknown>> })
      .dialogue_history;
    expect(history).toHaveLength(2);
    expect(history[0]).toMatchObject({
      role: 'learner',
      non_scoring: true,
      turn_kind: 'tool_action',
      soft_mode: false,
      text: 'Buatkan kuis',
    });
    expect(history[1]).toMatchObject({
      role: 'hermes',
      non_scoring: true,
      turn_kind: 'tool_action',
      soft_mode: false,
    });
  });

  it('race optimistic guard: update riwayat gagal tidak menggagalkan response kuis', async () => {
    mocks.dialogue.mockResolvedValue({
      isCompleted: false,
      score: 0,
      hermesReply: 'Kuis siap.',
      feedback: 'Kuis disiapkan.',
      critical_misconception: false,
      newlyCoveredSubtopics: [],
      provider: 'groq',
      model: 'test',
      isToolTurn: true,
      quizStarted: quizArtifact,
    });
    const rpc = vi.fn();
    const session = sessionWithRpc(rpc);
    const baseFrom = session.db.from as (table: string) => Record<string, unknown>;
    let updateAttempts = 0;
    (session.db as { from: unknown }).from = (table: string) => {
      const chain = baseFrom(table);
      if (table === 'module_evaluations') {
        chain.update = vi.fn(() => {
          updateAttempts += 1;
          const updateChain: Record<string, unknown> = {};
          updateChain.eq = vi.fn(() => updateChain);
          updateChain.select = vi.fn(() =>
            Promise.resolve({ data: [], error: null })
          );
          updateChain.then = (
            resolve: (value: unknown) => unknown,
            reject?: (error: unknown) => unknown
          ) => Promise.resolve({ error: null }).then(resolve, reject);
          return updateChain;
        });
      }
      return chain;
    };
    mocks.session.mockResolvedValueOnce(session);

    const response = await POST(request('Buatkan kuis'));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.quiz.attemptToken).toBe('signed-attempt-token');
    expect(updateAttempts).toBe(2);
  });

  it('tool error (topik tidak ditemukan): non-belajar tanpa data.quiz, balasan informatif', async () => {
    mocks.dialogue.mockResolvedValue({
      isCompleted: false,
      score: 0,
      hermesReply:
        'Topik itu tidak ditemukan di daftar topik Anda. Silakan pilih topik yang tersedia.',
      feedback: 'Permintaan kuis Zen Focus belum berhasil disiapkan.',
      critical_misconception: false,
      newlyCoveredSubtopics: [],
      provider: 'groq',
      model: 'test',
      isToolTurn: true,
    });
    const rpc = vi.fn();
    const session = sessionWithRpc(rpc);
    mocks.session.mockResolvedValueOnce(session);

    const response = await POST(request('Buatkan kuis topik fiktif'));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.quiz).toBeUndefined();
    expect(body.data.toolAction).toBeUndefined();
    expect(body.data.reply).toContain('tidak ditemukan');
    expect(body.data.evaluation).toMatchObject({
      status: 'awaiting_answer',
      authoritative: false,
    });
    expect(rpc).not.toHaveBeenCalled();
    expect(session.reflectionInsert).not.toHaveBeenCalled();
    expect(session.evaluationUpdate).toHaveBeenCalledTimes(1);
  });

  it('pesan biasa tidak mengaktifkan gate tool (zenFocusTool undefined)', async () => {
    mocks.dialogue.mockResolvedValue({
      isCompleted: false,
      score: 0.55,
      hermesReply: 'Lanjut.',
      feedback: 'Belum kandidat.',
      critical_misconception: false,
      newlyCoveredSubtopics: [],
      provider: 'groq',
      model: 'test',
    });
    const rpc = vi.fn().mockResolvedValue({
      data: { dialogueVersion: 3, evaluationStatus: 'idle', isCompleted: false },
      error: null,
    });
    mocks.session.mockResolvedValueOnce(sessionWithRpc(rpc));

    const response = await POST(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.quiz).toBeUndefined();
    const dialogueArg = mocks.dialogue.mock.calls[0][0] as {
      zenFocusTool?: unknown;
    };
    expect(dialogueArg.zenFocusTool).toBeUndefined();
    expect(rpc).toHaveBeenCalled();
  });
});

describe('GET /api/horizon/chat — metrik ngroso dari kartu subtopik', () => {
  const HOUR = 3_600_000;

  function recallRows(now: number) {
    return [
      {
        id: 'card-a',
        item_type: 'quiz_pack',
        subtopic: 'Sub A',
        prompt: 'Active Recall: Sub A',
        retention_estimate: 1.0,
        stability_hours: 72,
        last_reviewed_at: new Date(now - 8 * HOUR).toISOString(),
        created_at: new Date(now - 8 * HOUR).toISOString(),
        next_review_at: new Date(now + HOUR).toISOString(),
        status: 'mastered',
      },
      {
        id: 'card-b',
        item_type: 'quiz_pack',
        subtopic: 'Sub B',
        prompt: 'Active Recall: Sub B',
        retention_estimate: 1.0,
        stability_hours: 24,
        last_reviewed_at: new Date(now - 24 * HOUR).toISOString(),
        created_at: new Date(now - 24 * HOUR).toISOString(),
        next_review_at: new Date(now - 1000).toISOString(),
        status: 'mastered',
      },
      // Bank soal TIDAK boleh masuk metrik Active Recall.
      {
        id: 'mcq-1',
        item_type: 'mcq',
        prompt: 'Soal MCQ',
        retention_estimate: 1.0,
        stability_hours: 24,
        last_reviewed_at: new Date(now).toISOString(),
        created_at: new Date(now).toISOString(),
        next_review_at: new Date(now + 24 * HOUR).toISOString(),
      },
      {
        id: 'essay-1',
        item_type: 'essay',
        prompt: 'Soal Esai',
        retention_estimate: 0.9,
        stability_hours: 24,
        last_reviewed_at: new Date(now).toISOString(),
        created_at: new Date(now).toISOString(),
        next_review_at: new Date(now + 24 * HOUR).toISOString(),
      },
    ];
  }

  function sessionForGet(opts: { ensureThrows?: boolean } = {}) {
    const now = Date.now();
    const topic = {
      id: topicId,
      title: 'JavaScript Dasar',
      description: 'Dasar bahasa',
      status: 'active',
      updated_at: new Date(now).toISOString(),
      ai_modules: [
        {
          id: 'module-1',
          moduleNumber: '01',
          title: 'Dasar',
          status: 'active',
          subtopics: ['Sub A', 'Sub B'],
        },
      ],
    };

    // Penangkap rantai query per tabel untuk assertions non-invasif.
    const recallChains: Record<string, unknown>[] = [];
    const topicsChains: Record<string, unknown>[] = [];

    const from = vi.fn((table: string) => {
      if (table === 'topics') {
        const chain: Record<string, unknown> = {};
        topicsChains.push(chain);
        for (const method of ['select', 'eq', 'order', 'limit']) {
          chain[method] = vi.fn(() => chain);
        }
        chain.maybeSingle = vi
          .fn()
          .mockResolvedValue({ data: topic, error: null });
        chain.then = (
          resolve: (value: unknown) => unknown,
          reject?: (error: unknown) => unknown
        ) => Promise.resolve({ data: [topic], error: null }).then(resolve, reject);
        return chain;
      }
      if (table === 'module_evaluations') return queryChain(null);
      if (table === 'missions') return queryChain(null);
      if (table === 'reflections') return queryChain([]);
      if (table === 'recall_items') {
        const chain: Record<string, unknown> = {};
        recallChains.push(chain);
        chain.select = vi.fn(() => chain);
        chain.eq = vi.fn((column: string, value: unknown) => {
          if (column === 'item_type' && value === 'quiz_pack') {
            if (opts.ensureThrows) throw new Error('ensure gagal');
          }
          return chain;
        });
        chain.then = (
          resolve: (value: unknown) => unknown,
          reject?: (error: unknown) => unknown
        ) =>
          Promise.resolve({ data: recallRows(now), error: null }).then(
            resolve,
            reject
          );
        chain.insert = vi.fn(() => ({
          then: (
            resolve: (value: unknown) => unknown,
            reject?: (error: unknown) => unknown
          ) => Promise.resolve({ data: null, error: null }).then(resolve, reject),
        }));
        return chain;
      }
      throw new Error(`Tabel tidak diduga: ${table}`);
    });
    return {
      userId: 'user-1',
      learnerId: 'learner-1',
      accountId: 'account-1',
      db: { from, rpc: vi.fn() },
      __recallChains: recallChains,
      __topicsChains: topicsChains,
    };
  }

  it('menghitung ngroso hanya dari kartu quiz_pack dengan decay Ebbinghaus', async () => {
    mocks.session.mockResolvedValue(sessionForGet());

    const response = await GET(
      new Request(`https://app.test/api/horizon/chat?topicId=${topicId}`)
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.activeTopic.id).toBe(topicId);

    const ngroso = body.data.pedagogicalFlow.ngroso;
    // Bank soal (mcq/essay) tidak dihitung sebagai kartu.
    expect(ngroso.activeRecallCount).toBe(2);

    // retentionRate = rata-rata decay Ebbinghaus kartu, bukan nilai mentah.
    const now = Date.now();
    const rows = recallRows(now).filter(
      (r) => (r.item_type ?? 'quiz_pack') === 'quiz_pack'
    );
    const expected = Math.round(
      rows.reduce(
        (acc, r) =>
          acc +
          calculateEbbinghausRetention({
            lastReviewedAt: r.last_reviewed_at as string,
            createdAt: r.created_at as string,
            stabilityHours: r.stability_hours as number,
            baseRetention: r.retention_estimate as number,
            referenceNowMs: now,
          }).retentionPercent,
        0
      ) / rows.length
    );
    expect(expected).toBeLessThan(90); // bukan rata-rata mentah ~97%
    expect(ngroso.retentionRate).toBe(expected);

    // Kartu B (decay ~37%, terakhir diuji 24 jam lalu) due; kartu A tidak.
    expect(ngroso.dueReviewCount).toBe(1);
  });

  it('kegagalan ensure kartu subtopik tidak menggagalkan GET', async () => {
    mocks.session.mockResolvedValue(sessionForGet({ ensureThrows: true }));

    const response = await GET(
      new Request(`https://app.test/api/horizon/chat?topicId=${topicId}`)
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.pedagogicalFlow.ngroso.activeRecallCount).toBe(2);
  });

  it('mode penuh: baca recall_items 1x tanpa insert saat kartu sudah lengkap', async () => {
    const session = sessionForGet();
    mocks.session.mockResolvedValue(session);

    const response = await GET(
      new Request(`https://app.test/api/horizon/chat?topicId=${topicId}`)
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.pedagogicalFlow.ngroso.activeRecallCount).toBe(2);

    // recall_items dibaca 1x (via ensureSubtopicRecallCards), tidak ada insert.
    const recallFromCalls = session.db.from.mock.calls.filter(
      (c) => c[0] === 'recall_items'
    );
    expect(recallFromCalls).toHaveLength(1);
    const recallChain = session.__recallChains[0] as {
      insert: ReturnType<typeof vi.fn>;
    };
    expect(recallChain.insert).not.toHaveBeenCalled();

    // topics dibaca 2x (daftar semua + topik spesifik).
    const topicsFromCalls = session.db.from.mock.calls.filter(
      (c) => c[0] === 'topics'
    );
    expect(topicsFromCalls).toHaveLength(2);
  });

  it('mode poll=1: lewati daftar topics dan ensure, baca recall_items ringan 1x', async () => {
    const session = sessionForGet();
    mocks.session.mockResolvedValue(session);

    const response = await GET(
      new Request(
        `https://app.test/api/horizon/chat?topicId=${topicId}&poll=1`
      )
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.pedagogicalFlow.ngroso.activeRecallCount).toBe(2);
    expect(body.data.pedagogicalFlow.ngroso.dueReviewCount).toBe(1);

    // topics dibaca 1x (hanya topik spesifik), tanpa order daftar semua.
    const topicsFromCalls = session.db.from.mock.calls.filter(
      (c) => c[0] === 'topics'
    );
    expect(topicsFromCalls).toHaveLength(1);
    const topicsChain = session.__topicsChains[0] as {
      order: ReturnType<typeof vi.fn>;
    };
    expect(topicsChain.order).not.toHaveBeenCalled();

    // recall_items dibaca 1x, tanpa filter quiz_pack, tanpa insert, select bukan '*'.
    const recallFromCalls = session.db.from.mock.calls.filter(
      (c) => c[0] === 'recall_items'
    );
    expect(recallFromCalls).toHaveLength(1);
    const recallChain = session.__recallChains[0] as {
      select: ReturnType<typeof vi.fn>;
      eq: ReturnType<typeof vi.fn>;
      insert: ReturnType<typeof vi.fn>;
    };
    expect(recallChain.select).toHaveBeenCalledTimes(1);
    expect(recallChain.select.mock.calls[0][0]).not.toBe('*');
    expect(recallChain.eq).not.toHaveBeenCalledWith(
      'item_type',
      'quiz_pack'
    );
    expect(recallChain.insert).not.toHaveBeenCalled();
  });

  it('fallback ensureThrows: baca recall_items 2x (gagal ensure + fallback)', async () => {
    const session = sessionForGet({ ensureThrows: true });
    mocks.session.mockResolvedValue(session);

    const response = await GET(
      new Request(`https://app.test/api/horizon/chat?topicId=${topicId}`)
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.pedagogicalFlow.ngroso.activeRecallCount).toBe(2);

    // recall_items dibaca 2x: 1x gagal di ensure, 1x sukses di fallback.
    const recallFromCalls = session.db.from.mock.calls.filter(
      (c) => c[0] === 'recall_items'
    );
    expect(recallFromCalls).toHaveLength(2);
  });
});
