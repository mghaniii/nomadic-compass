import { describe, expect, it, vi } from 'vitest';
import { resolvePendingNglakoniJobs } from './jobs-resolver';

const evidenceMocks = vi.hoisted(() => ({
  evaluateImageEvidence: vi.fn(),
  evaluateTextEvidence: vi.fn(),
  fetchProjectLinkEvidence: vi.fn(),
}));

vi.mock('@/lib/ai/socratic-evaluator', () => ({
  generateSocraticQuestion: vi.fn().mockResolvedValue({
    question: 'Pertanyaan uji Sokratis?',
    provider: 'xkiro',
    model: 'hermes-3-llama-3.1-8b',
  }),
  getSubtopicsForTopic: vi.fn().mockReturnValue(['Subtopik A']),
}));

vi.mock('@/lib/ai/proof-evidence-evaluator', () => ({
  evaluateImageEvidence: evidenceMocks.evaluateImageEvidence,
  evaluateTextEvidence: evidenceMocks.evaluateTextEvidence,
}));

vi.mock('./link-evidence', () => ({
  fetchProjectLinkEvidence: evidenceMocks.fetchProjectLinkEvidence,
}));

describe('resolvePendingNglakoniJobs - Job Isolation & Unclaim Defense', () => {
  it('unclaims unrecognized task_type (e.g. socratic-deep-evaluation) and restores attempts without delay', async () => {
    const updateSpy = vi.fn().mockReturnThis();
    const eqSpy = vi.fn().mockReturnThis();
    updateSpy.mockReturnValue({ eq: eqSpy });

    const alienJob = {
      id: 'job-deep-eval-123',
      task_type: 'socratic-deep-evaluation',
      attempts: 1,
      payload: { topicId: 'topic-123' },
    };

    const mockSession = {
      db: {
        rpc: vi.fn().mockImplementation((fnName: string) => {
          if (fnName === 'nglakoni_claim') {
            return Promise.resolve({
              data: [alienJob],
              error: null,
            });
          }
          return Promise.resolve({ data: null, error: null });
        }),
        from: vi.fn().mockImplementation((table: string) => {
          if (table === 'jobs') {
            return {
              update: updateSpy,
            };
          }
          return {};
        }),
      },
    };

    await resolvePendingNglakoniJobs(mockSession);

    // Verify jobs.update was called with status 'queued' and restored attempts
    expect(mockSession.db.from).toHaveBeenCalledWith('jobs');
    expect(updateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'queued',
        locked_by: null,
        lock_until: null,
        attempts: 0, // 1 - 1 = 0
      })
    );

    // Verify it targeted the right job ID
    expect(eqSpy).toHaveBeenCalledWith('id', 'job-deep-eval-123');

    // Verify guard eq('locked_by', workerId) was called
    expect(eqSpy).toHaveBeenCalledWith(
      'locked_by',
      expect.stringMatching(/^nextjs-inline-worker-/)
    );

    // nglakoni_finish must NOT be called for unowned job
    expect(mockSession.db.rpc).not.toHaveBeenCalledWith(
      'nglakoni_finish',
      expect.anything()
    );
  });

  it('restores attempts correctly when attempts > 1', async () => {
    const updateSpy = vi.fn().mockReturnThis();
    const eqSpy = vi.fn().mockReturnThis();
    updateSpy.mockReturnValue({ eq: eqSpy });

    const alienJob = {
      id: 'job-deep-eval-retry',
      task_type: 'socratic-deep-evaluation',
      attempts: 3,
      payload: {},
    };

    const mockSession = {
      db: {
        rpc: vi.fn().mockImplementation((fnName: string) => {
          if (fnName === 'nglakoni_claim') {
            return Promise.resolve({
              data: [alienJob],
              error: null,
            });
          }
          return Promise.resolve({ data: null, error: null });
        }),
        from: vi.fn().mockReturnValue({
          update: updateSpy,
        }),
      },
    };

    await resolvePendingNglakoniJobs(mockSession);

    expect(updateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'queued',
        locked_by: null,
        lock_until: null,
        attempts: 2, // 3 - 1 = 2
      })
    );
  });

  it('exits quietly when claim returns no jobs or errors', async () => {
    const mockSession = {
      db: {
        rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
        from: vi.fn(),
      },
    };

    await resolvePendingNglakoniJobs(mockSession);
    expect(mockSession.db.from).not.toHaveBeenCalled();
  });

  it('meneruskan provider dan model riil ke nglakoni_finish pada task module-question', async () => {
    const questionJob = {
      id: 'job-q-123',
      task_type: 'module-question',
      attempts: 1,
      payload: { attemptId: 'attempt-123' },
    };

    const finishRpcSpy = vi.fn().mockResolvedValue({ data: true, error: null });

    const mockSession = {
      db: {
        rpc: vi.fn().mockImplementation((fnName: string, args: Record<string, unknown>) => {
          if (fnName === 'nglakoni_claim') {
            return Promise.resolve({ data: [questionJob], error: null });
          }
          if (fnName === 'nglakoni_finish') {
            return finishRpcSpy(fnName, args);
          }
          return Promise.resolve({ data: null, error: null });
        }),
        from: vi.fn().mockImplementation((table: string) => {
          if (table === 'module_evaluations') {
            return {
              select: vi.fn().mockReturnThis(),
              eq: vi.fn().mockReturnThis(),
              maybeSingle: vi.fn().mockResolvedValue({
                data: { id: 'attempt-123', topic_id: 'topic-123', feedback: 'Bagus' },
                error: null,
              }),
            };
          }
          if (table === 'topics') {
            return {
              select: vi.fn().mockReturnThis(),
              eq: vi.fn().mockReturnThis(),
              maybeSingle: vi.fn().mockResolvedValue({
                data: { id: 'topic-123', title: 'JavaScript Dasar' },
                error: null,
              }),
            };
          }
          return {};
        }),
      },
    };

    await resolvePendingNglakoniJobs(mockSession);

    expect(finishRpcSpy).toHaveBeenCalledWith(
      'nglakoni_finish',
      expect.objectContaining({
        p_job: 'job-q-123',
        p_result: {
          status: 'awaiting_answer',
          question: 'Pertanyaan uji Sokratis?',
          provider: 'xkiro',
          model: 'hermes-3-llama-3.1-8b',
        },
      })
    );
  });
});

describe('resolvePendingNglakoniJobs - mode demo bukti karya', () => {
  function proofEvidenceSession(proofAttempt: Record<string, unknown>) {
    const job = {
      id: 'job-proof-123',
      task_type: 'proof-evidence',
      attempts: 1,
      payload: { proofAttemptId: 'proof-123', version: 1 },
    };
    const finishRpcSpy = vi.fn().mockResolvedValue({ data: true, error: null });
    const rows: Record<string, Record<string, unknown>> = {
      proof_attempts: proofAttempt,
      missions: { id: 'mission-123', title: 'Misi Karya', description: 'Buat karya nyata', topic_id: 'topic-123' },
      topics: { id: 'topic-123', title: 'Topik Karya' },
    };
    const session = {
      db: {
        rpc: vi.fn().mockImplementation((fnName: string, args: Record<string, unknown>) => {
          if (fnName === 'nglakoni_claim') return Promise.resolve({ data: [job], error: null });
          if (fnName === 'nglakoni_finish') return finishRpcSpy(fnName, args);
          return Promise.resolve({ data: null, error: null });
        }),
        from: vi.fn().mockImplementation((table: string) => ({
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn().mockResolvedValue({ data: rows[table] ?? null, error: null }),
        })),
      },
    };
    return { session, finishRpcSpy };
  }

  it.each([
    ['link', { evidence_kind: 'link', source_url: 'https://example.com/proyek', storage_path: null }],
    ['pdf', { evidence_kind: 'pdf', source_url: null, storage_path: 'learner/mission/file' }],
    ['image', { evidence_kind: 'image', source_url: null, storage_path: 'learner/mission/file' }],
  ])('langsung verified untuk bukti %s tanpa memanggil AI/fetcher', async (_kind, extra) => {
    const { session, finishRpcSpy } = proofEvidenceSession({
      id: 'proof-123',
      mission_id: 'mission-123',
      version: 1,
      status: 'uploaded',
      verification_mode: 'evidence',
      ...extra,
    });

    await resolvePendingNglakoniJobs(session);

    expect(evidenceMocks.fetchProjectLinkEvidence).not.toHaveBeenCalled();
    expect(evidenceMocks.evaluateImageEvidence).not.toHaveBeenCalled();
    expect(evidenceMocks.evaluateTextEvidence).not.toHaveBeenCalled();
    expect(finishRpcSpy).toHaveBeenCalledWith(
      'nglakoni_finish',
      expect.objectContaining({
        p_job: 'job-proof-123',
        p_result: expect.objectContaining({
          status: 'verified',
          provider: 'demo-upload',
          rubric: expect.objectContaining({
            relevance: 1,
            confidence: 1,
            missing_requirements: [],
          }),
        }),
      })
    );
  });
});
