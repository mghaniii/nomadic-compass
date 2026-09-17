import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  rateLimit: vi.fn(),
  dialogue: vi.fn(),
}));

vi.mock('@/lib/nglakoni/server', () => ({ learningSession: mocks.session }));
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

function sessionWithRpc(rpc: ReturnType<typeof vi.fn>) {
  const topic = {
    id: topicId,
    title: 'JavaScript Dasar',
    description: 'Dasar bahasa',
    status: 'active',
    ai_modules: [{ id: 'module-1', moduleNumber: '01', title: 'Dasar', subtopics: ['Konsep inti'] }],
  };
  const evaluation = {
    id: 'attempt-1',
    dialogue_version: 2,
    question: 'Apa konsep intinya?',
    result: { dialogue_history: [], covered_subtopics: [] },
  };
  const reflectionInsert = vi.fn().mockResolvedValue({ error: null });
  const messageInsert = vi.fn().mockResolvedValue({ error: null });
  const from = vi.fn((table: string) => {
    if (table === 'topics') return queryChain(topic);
    if (table === 'module_evaluations') return queryChain(evaluation);
    if (table === 'conversations') return queryChain(null);
    if (table === 'reflections') return { insert: reflectionInsert };
    if (table === 'messages') return { insert: messageInsert };
    throw new Error(`Tabel tidak diduga: ${table}`);
  });
  return { userId: 'user-1', learnerId: 'learner-1', accountId: 'account-1', db: { from, rpc } };
}

function request() {
  return new Request('https://app.test/api/horizon/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ topicId, message: 'JavaScript mengatur interaksi di browser.', persona: 'sokratis' }),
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
      data: { dialogueVersion: 3, evaluationStatus: 'idle', isCompleted: false },
      error: null,
    });
    mocks.session.mockResolvedValue(sessionWithRpc(rpc));

    const response = await POST(request());
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith('socratic_record_turn', expect.objectContaining({ p_enqueue_deep: false }));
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
      data: { dialogueVersion: 3, evaluationStatus: 'queued', jobId: 'job-1', isCompleted: false },
      error: null,
    });
    mocks.session.mockResolvedValue(sessionWithRpc(rpc));

    const response = await POST(request());
    const body = await response.json();
    expect(rpc).toHaveBeenCalledWith('socratic_record_turn', expect.objectContaining({ p_enqueue_deep: true }));
    expect(body.data.evaluation).toMatchObject({ status: 'queued', jobId: 'job-1', authoritative: false });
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
      data: { dialogueVersion: 3, evaluationStatus: 'disabled', isCompleted: false },
      error: null,
    });
    mocks.session.mockResolvedValue(sessionWithRpc(rpc));

    const response = await POST(request());
    const body = await response.json();
    expect(response.status).toBe(503);
    expect(rpc).toHaveBeenCalledWith('socratic_record_turn', expect.objectContaining({ p_enqueue_deep: false }));
    expect(body.data.evaluation.authoritative).toBe(false);
  });
});
