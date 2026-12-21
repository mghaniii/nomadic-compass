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

import { POST } from './route';

const topicId = '550e8400-e29b-41d4-a716-446655440000';

function queryChain(data: unknown) {
  const chain: Record<string, ReturnType<typeof vi.fn>> = {};
  for (const method of ['select', 'eq', 'order', 'limit']) {
    chain[method] = vi.fn(() => chain);
  }
  chain.maybeSingle = vi.fn().mockResolvedValue({ data, error: null });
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
  // Jalur quiet-hours memperbarui baris evaluasi langsung (bukan via RPC).
  const evaluationUpdate = vi.fn<(payload: Record<string, unknown>) => { eq: unknown }>(
    () => ({
      eq: vi.fn().mockResolvedValue({ error: null }),
    })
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

function request() {
  return new Request('https://app.test/api/horizon/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      topicId,
      message: 'JavaScript mengatur interaksi di browser.',
      persona: 'sokratis',
    }),
  });
}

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
