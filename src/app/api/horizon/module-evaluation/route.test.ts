import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextResponse } from 'next/server';

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  command: vi.fn(),
  boardContext: vi.fn(),
  healTopicProgressSync: vi.fn(),
  resolvePendingNglakoniJobs: vi.fn(),
}));

vi.mock('@/lib/nglakoni/server', () => ({
  learningSession: mocks.session,
  readBody: async (req: Request) => req.json(),
  uuid: (v: string) => v,
  command: mocks.command,
  boardContext: mocks.boardContext,
  healTopicProgressSync: mocks.healTopicProgressSync,
  learningFailure: (error: unknown) =>
    NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Gagal',
      },
      { status: (error as { status?: number }).status ?? 500 }
    ),
}));

vi.mock('@/lib/nglakoni/jobs-resolver', () => ({
  resolvePendingNglakoniJobs: mocks.resolvePendingNglakoniJobs,
}));

import { PATCH } from './route';

const attemptId = '550e8400-e29b-41d4-a716-446655440000';

describe('PATCH /api/horizon/module-evaluation (Fase 3 Deep Evaluation)', () => {
  const originalWorkerEnv = process.env.HERMES_WORKER_ENABLED;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.HERMES_WORKER_ENABLED = 'true';
  });

  afterAll(() => {
    process.env.HERMES_WORKER_ENABLED = originalWorkerEnv;
  });

  function setupSession(rpcResult: { data: unknown; error: unknown }) {
    const rpcMock = vi.fn().mockResolvedValue(rpcResult);
    const selectMock = vi.fn().mockReturnThis();
    const eqMock = vi.fn().mockReturnThis();
    const maybeSingleMock = vi.fn().mockResolvedValue({
      data: {
        id: attemptId,
        topic_id: 'topic-123',
        status: 'evaluating',
      },
      error: null,
    });

    const mockDb = {
      rpc: rpcMock,
      from: vi.fn().mockReturnValue({
        select: selectMock,
        eq: eqMock,
        maybeSingle: maybeSingleMock,
      }),
    };

    mocks.session.mockResolvedValue({ db: mockDb });
    return { rpcMock, mockDb };
  }

  it('submits answer and enqueues deep evaluation with modulePassed=false when worker is enabled', async () => {
    const { rpcMock } = setupSession({
      data: { attemptId, dialogueVersion: 1, evaluationStatus: 'queued', jobId: 'job-1' },
      error: null,
    });

    const request = new Request('http://localhost:3000/api/horizon/module-evaluation', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        attemptId,
        answer: 'Ini adalah jawaban yang cukup panjang dan mendalam tentang konsep terkait.',
      }),
    });

    const response = await PATCH(request);
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.modulePassed).toBe(false);
    expect(rpcMock).toHaveBeenCalledWith('socratic_submit_module_answer', {
      p_attempt: attemptId,
      p_answer: 'Ini adalah jawaban yang cukup panjang dan mendalam tentang konsep terkait.',
      p_worker_enabled: true,
    });
    // Never calls inline command('module-answer')
    expect(mocks.command).not.toHaveBeenCalled();
  });

  it('returns 503 Service Unavailable when HERMES_WORKER_ENABLED is false', async () => {
    process.env.HERMES_WORKER_ENABLED = 'false';
    const { rpcMock } = setupSession({
      data: { attemptId, dialogueVersion: 0, evaluationStatus: 'disabled' },
      error: null,
    });

    const request = new Request('http://localhost:3000/api/horizon/module-evaluation', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        attemptId,
        answer: 'Jawaban saat worker nonaktif.',
      }),
    });

    const response = await PATCH(request);
    const json = await response.json();

    expect(response.status).toBe(503);
    expect(json.success).toBe(false);
    expect(json.error).toContain('Validasi mendalam Hermes sedang dinonaktifkan');
    expect(rpcMock).toHaveBeenCalledWith('socratic_submit_module_answer', {
      p_attempt: attemptId,
      p_answer: 'Jawaban saat worker nonaktif.',
      p_worker_enabled: false,
    });
  });

  it('maps PostgreSQL 23514 (validation error) to HTTP 422', async () => {
    setupSession({
      data: null,
      error: { code: '23514', message: 'Invalid answer' },
    });

    const request = new Request('http://localhost:3000/api/horizon/module-evaluation', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        attemptId,
        answer: 'pendek', // < 10 chars
      }),
    });

    const response = await PATCH(request);
    expect(response.status).toBe(422);
  });

  it('maps PostgreSQL 40001 (content changed / conflict) to HTTP 409', async () => {
    setupSession({
      data: null,
      error: { code: '40001', message: 'Module content changed' },
    });

    const request = new Request('http://localhost:3000/api/horizon/module-evaluation', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        attemptId,
        answer: 'Jawaban ketika topic content hash telah berubah.',
      }),
    });

    const response = await PATCH(request);
    const json = await response.json();

    expect(response.status).toBe(409);
    expect(json.error).toContain('Evaluasi telah berubah');
  });

  it('maps PostgreSQL P0002 (not found) to HTTP 404', async () => {
    setupSession({
      data: null,
      error: { code: 'P0002', message: 'Attempt not found' },
    });

    const request = new Request('http://localhost:3000/api/horizon/module-evaluation', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        attemptId,
        answer: 'Jawaban untuk attempt id yang tidak ada.',
      }),
    });

    const response = await PATCH(request);
    expect(response.status).toBe(404);
  });
});
