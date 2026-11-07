import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  enqueueOutboxEvent: vi.fn().mockResolvedValue({ id: 'outbox-1' }),
  continueSocraticDialogue: vi.fn(),
  update: vi.fn(),
}));

vi.mock('@/lib/ai', () => ({
  continueSocraticDialogue: mocks.continueSocraticDialogue,
}));

vi.mock('@/lib/ai/socratic-evaluator', () => ({
  getSubtopicsForTopic: vi.fn().mockReturnValue(['Area 1', 'Area 2']),
}));

vi.mock('@/lib/durable-jobs/outbox', () => ({
  enqueueOutboxEvent: mocks.enqueueOutboxEvent,
}));

vi.mock('@/lib/whatsapp/encryption', () => ({
  decrypt: vi.fn((val) => val),
}));

vi.mock('@/lib/horizon/circadian-guard', () => ({
  evaluateCircadianSchedule: vi.fn().mockReturnValue({ isQuietHours: false, canDispatchSocratic: true }),
  getQuietHoursSoftReply: vi.fn().mockReturnValue('Soft reply'),
}));

vi.mock('@/lib/auth/wa-challenge', () => ({
  handleInboundAuthChallenge: vi.fn().mockResolvedValue(false),
}));

vi.mock('@/lib/document-engine', () => ({
  addDocumentToSession: vi.fn(),
  prepareDocumentAction: vi.fn(),
  executeDocumentAction: vi.fn(),
  cancelDocumentAction: vi.fn(),
}));

const mockEvaluation = {
  id: 'eval-123',
  status: 'awaiting_answer',
  question: 'Jelaskan konsep X?',
  answer: 'Jawaban lama',
  feedback: null,
  result: {
    dialogue_history: [
      { role: 'hermes', text: 'Jelaskan konsep X?', timestamp: '2026-10-10T00:00:00.000Z' },
    ],
    covered_subtopics: ['Area 1'],
  },
  topic_id: 'topic-456',
  dialogue_version: 3,
};

const mockTopic = {
  id: 'topic-456',
  title: 'Topik Arsitektur',
  status: 'active',
  ai_modules: [
    { id: 'm-1', moduleNumber: '01', status: 'active' },
    { id: 'm-2', moduleNumber: '02', status: 'locked' },
  ],
  updated_at: '2026-10-10T10:00:00.000Z',
  last_activated_at: '2026-10-10T10:00:00.000Z',
};

function createMockSupabaseAdmin() {
  const queryBuilder = (table: string) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const builder: any = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      like: vi.fn().mockReturnThis(),
      ilike: vi.fn().mockReturnThis(),
      or: vi.fn().mockReturnThis(),
      in: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      update: vi.fn().mockImplementation((val) => {
        mocks.update(table, val);
        return {
          eq: vi.fn().mockResolvedValue({ error: null, count: 1 }),
        };
      }),
      insert: vi.fn().mockReturnThis(),
      single: vi.fn().mockImplementation(() => {
        if (table === 'contacts') return Promise.resolve({ data: { id: 'contact-1', phone_number: '628123456789' }, error: null });
        return Promise.resolve({ data: { id: 'id-1' }, error: null });
      }),
      maybeSingle: vi.fn().mockImplementation(() => {
        if (table === 'whatsapp_identities') return Promise.resolve({ data: { learner_id: 'learner-789' }, error: null });
        if (table === 'learners') return Promise.resolve({ data: { id: 'learner-789' }, error: null });
        if (table === 'module_evaluations') return Promise.resolve({ data: mockEvaluation, error: null });
        if (table === 'whatsapp_config') return Promise.resolve({ data: [{ access_token: 'token', phone_number_id: 'pn-1' }], error: null });
        if (table === 'conversations') return Promise.resolve({ data: { id: 'conv-1' }, error: null });
        if (table === 'contacts') return Promise.resolve({ data: { id: 'contact-1', phone_number: '628123456789' }, error: null });
        return Promise.resolve({ data: null, error: null });
      }),
      then: (resolve: (val: unknown) => void) => {
        if (table === 'module_evaluations') {
          return Promise.resolve(resolve({ data: [mockEvaluation], error: null }));
        }
        if (table === 'topics') {
          return Promise.resolve(resolve({ data: [mockTopic], error: null }));
        }
        if (table === 'profiles') {
          return Promise.resolve(resolve({ data: [{ id: 'prof-1', user_id: 'user-1' }], error: null }));
        }
        return Promise.resolve(resolve({ data: [], error: null }));
      },
    };
    return builder;
  };

  return {
    from: vi.fn((table: string) => queryBuilder(table)),
    rpc: mocks.rpc,
  };
}

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => createMockSupabaseAdmin()),
}));

import { processInboundWebhook, type WhatsAppWebhookEntry } from './inbound-message-processor';

function makeWebhookPayload(msgId: string, text: string): { entry: WhatsAppWebhookEntry[] } {
  return {
    entry: [
      {
        id: 'entry-1',
        changes: [
          {
            field: 'messages',
            value: {
              messaging_product: 'whatsapp',
              metadata: {
                display_phone_number: '123456789',
                phone_number_id: 'pn-1',
              },
              contacts: [{ wa_id: '628123456789', profile: { name: 'Learner Test' } }],
              messages: [
                {
                  id: msgId,
                  from: '628123456789',
                  type: 'text',
                  text: { body: text },
                  timestamp: '1700000000',
                },
              ],
            },
          },
        ],
      },
    ],
  };
}

describe('WhatsApp Inbound Socratic Deep Evaluation Parity', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.META_WA_ACCESS_TOKEN = 'test-token-meta';
    process.env.HERMES_WORKER_ENABLED = 'true';
    mocks.rpc.mockResolvedValue({ data: { attemptId: 'eval-123', dialogueVersion: 4 }, error: null });
  });

  it('mengantrekan job evaluasi mendalam dan TIDAK meng-unlock ai_modules secara manual saat completion', async () => {
    mocks.continueSocraticDialogue.mockResolvedValue({
      isCompleted: true,
      score: 0.85,
      hermesReply: 'Pemahamanmu komprehensif.',
      feedback: 'Bagus sekali',
      critical_misconception: false,
      covered_subtopics: ['Area 1', 'Area 2'],
      newlyCoveredSubtopics: ['Area 2'],
      sentiment: { state: 'Tenang', calm_score: 90, cognitive_friction_detected: false },
    });

    const payload = makeWebhookPayload('msg-1', 'Ini jawaban analitis saya untuk area kedua');
    await processInboundWebhook(payload);

    // 1. Verifikasi RPC socratic_record_turn_learner dipanggil dengan p_enqueue_deep: true
    expect(mocks.rpc).toHaveBeenCalledWith(
      'socratic_record_turn_learner',
      expect.objectContaining({
        p_learner: 'learner-789',
        p_topic_id: 'topic-456',
        p_expected_version: 3, // Mengambil dialogue_version yang di-select dari DB (Blocker 1 resolved)
        p_enqueue_deep: true,
        p_source: 'whatsapp_socratic_flow',
      })
    );

    // 2. Verifikasi TIDAK ADA update langsung ke topics.ai_modules (kebocoran tertutup)
    const topicUpdates = mocks.update.mock.calls.filter((call) => call[0] === 'topics');
    expect(topicUpdates.length).toBe(0);

    // 3. Verifikasi balasan WhatsApp menyatakan status kandidat dan menunggu evaluasi mendalam
    expect(mocks.enqueueOutboxEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        payload: expect.objectContaining({
          text: expect.stringContaining('Jawaban ini menjadi kandidat dan sedang menunggu validasi mendalam Hermes'),
        }),
      })
    );
  });

  it('tidak mengantrekan job evaluasi mendalam dan memberi peringatan saat HERMES_WORKER_ENABLED=false', async () => {
    process.env.HERMES_WORKER_ENABLED = 'false';

    mocks.continueSocraticDialogue.mockResolvedValue({
      isCompleted: true,
      score: 0.85,
      hermesReply: 'Analisis baik.',
      feedback: 'Bagus',
      critical_misconception: false,
      covered_subtopics: ['Area 1', 'Area 2'],
      newlyCoveredSubtopics: ['Area 2'],
      sentiment: { state: 'Tenang', calm_score: 90, cognitive_friction_detected: false },
    });

    const payload = makeWebhookPayload('msg-2', 'Jawaban saya saat worker offline');
    await processInboundWebhook(payload);

    // Verifikasi p_enqueue_deep: false
    expect(mocks.rpc).toHaveBeenCalledWith(
      'socratic_record_turn_learner',
      expect.objectContaining({
        p_enqueue_deep: false,
      })
    );

    // Verifikasi balasan memberitahu worker dinonaktifkan
    expect(mocks.enqueueOutboxEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        payload: expect.objectContaining({
          text: expect.stringContaining('Validasi mendalam Hermes sedang dinonaktifkan'),
        }),
      })
    );
  });

  it('menangani error 40001 (Stale Version) dengan respon ramah', async () => {
    mocks.continueSocraticDialogue.mockResolvedValue({
      isCompleted: false,
      score: 0.5,
      hermesReply: 'Mari kita teliti kembali.',
      feedback: 'Lanjut',
      critical_misconception: false,
      covered_subtopics: ['Area 1'],
      newlyCoveredSubtopics: [],
    });

    // Simulasi stale version 40001
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { code: '40001', message: 'Stale dialogue version' },
    });

    const payload = makeWebhookPayload('msg-3', 'Tanggapan dengan versi kedaluwarsa');
    await processInboundWebhook(payload);

    expect(mocks.enqueueOutboxEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        payload: expect.objectContaining({
          text: expect.stringContaining('Sesi dialog Anda telah diperbarui dari perangkat lain'),
        }),
      })
    );
  });

  it('memproses tag-only start (#sokratis) secara aman via persistSocraticTurn tanpa memanggil RPC (Blocker 2)', async () => {
    mocks.continueSocraticDialogue.mockResolvedValue({
      isCompleted: false,
      score: 0.0,
      hermesReply: 'Mari kita mulai eksplorasi Topik Arsitektur.',
      feedback: 'Inisialisasi',
      critical_misconception: false,
      covered_subtopics: [],
      newlyCoveredSubtopics: [],
    });

    const payload = makeWebhookPayload('msg-4', '#sokratis');
    await processInboundWebhook(payload);

    // Verifikasi bahwa RPC socratic_record_turn_learner TIDAK dipanggil karena answerToProcess adalah null
    expect(mocks.rpc).not.toHaveBeenCalledWith(
      'socratic_record_turn_learner',
      expect.anything()
    );

    // Verifikasi modul evaluations diupdate via persistSocraticTurn (tabel module_evaluations)
    const evalUpdates = mocks.update.mock.calls.filter((call) => call[0] === 'module_evaluations');
    expect(evalUpdates.length).toBeGreaterThan(0);
  });
});
