import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextResponse } from 'next/server';

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  readBody: vi.fn(),
  boardContext: vi.fn(),
  sendTextMessage: vi.fn(),
  attachPhoneToLearner: vi.fn(),
}));

vi.mock('@/lib/nglakoni/server', () => ({
  learningSession: mocks.session,
  readBody: mocks.readBody,
  boardContext: mocks.boardContext,
  uuid: (value: unknown) => String(value),
  LearningError: class LearningError extends Error {
    status: number;
    constructor(message: string, status = 400) {
      super(message);
      this.status = status;
    }
  },
  learningFailure: (error: unknown) =>
    NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'gagal' },
      { status: (error as { status?: number }).status ?? 500 }
    ),
}));

vi.mock('@/lib/whatsapp/meta-api', () => ({ sendTextMessage: mocks.sendTextMessage }));
vi.mock('@/lib/horizon/wa-identity', () => ({ attachPhoneToLearner: mocks.attachPhoneToLearner }));
// Fungsi murni ini tidak sedang diuji; dimock agar test fokus pada
// penyelesaian `content_hash` dan pemulihan error penulisan baris evaluasi.
vi.mock('@/lib/whatsapp/phone-utils', () => ({
  sanitizePhoneForMeta: (phone: string) => phone,
  isValidE164: () => true,
}));

import { POST } from './route';

const TOPIC_ID = 'topic-1';

/** Baris `topics` UTUH — `desired_outcome` wajib ada agar hash resmi cocok. */
const FULL_TOPIC_ROW = {
  id: TOPIC_ID,
  title: 'JavaScript Dasar',
  description: 'Dasar bahasa',
  desired_outcome: 'Membuat manipulasi DOM sederhana',
  ai_modules: [{ id: 'module-1', moduleNumber: '01', title: 'Dasar' }],
};

interface DbOptions {
  topicRow?: unknown;
  hash?: unknown;
  hashError?: { message: string } | null;
  existingEval?: unknown;
  insertError?: { message: string } | null;
  updateError?: { message: string } | null;
}

function makeDb(opts: DbOptions) {
  const inserted: Record<string, unknown>[] = [];
  const updated: Record<string, unknown>[] = [];

  const rpc = vi.fn().mockResolvedValue({ data: opts.hash ?? null, error: opts.hashError ?? null });

  const from = vi.fn((table: string) => {
    if (table === 'topics') {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () => Promise.resolve({ data: opts.topicRow ?? null, error: null }),
          }),
        }),
        update: (payload: Record<string, unknown>) => {
          updated.push(payload);
          return { eq: () => Promise.resolve({ error: null }) };
        },
      };
    }

    if (table === 'module_evaluations') {
      return {
        select: () => ({
          eq: () => ({
            eq: () => ({
              order: () => ({
                limit: () => ({
                  maybeSingle: () => Promise.resolve({ data: opts.existingEval ?? null, error: null }),
                }),
              }),
            }),
          }),
        }),
        insert: (payload: Record<string, unknown>) => {
          inserted.push(payload);
          return Promise.resolve({ error: opts.insertError ?? null });
        },
        update: (payload: Record<string, unknown>) => {
          updated.push(payload);
          return { eq: () => Promise.resolve({ error: opts.updateError ?? null }) };
        },
      };
    }

    throw new Error(`Tabel tidak diduga: ${table}`);
  });

  return { db: { from, rpc }, inserted, updated, rpc };
}

function sessionWith(db: unknown) {
  return { userId: 'user-1', learnerId: 'learner-1', accountId: 'account-1', db };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.readBody.mockResolvedValue({
    topicId: TOPIC_ID,
    phoneNumber: '+628123456789',
    // Lewati penjaga sirkadian agar test fokus pada penyelesaian hash & penulisan baris.
    forceSend: true,
  });
  mocks.boardContext.mockResolvedValue({
    topic: { id: TOPIC_ID, title: 'JavaScript Dasar', description: null, ai_modules: [] },
  });
  mocks.attachPhoneToLearner.mockResolvedValue(undefined);
  mocks.sendTextMessage.mockResolvedValue({ messageId: 'wamid.TEST' });
});

describe('POST /api/horizon/send-socratic — penyiapan baris evaluasi', () => {
  it('menghitung hash dari BARIS TOPIC UTUH, bukan dari context.topic', async () => {
    // Regresi: `nglakoni_module_hash` ikut memuat `topics.desired_outcome`, kolom
    // yang TIDAK ada di BoardContext. Memakai context.topic akan menghasilkan hash
    // berbeda dari hash resmi sistem.
    const { db, rpc } = makeDb({ topicRow: FULL_TOPIC_ROW, hash: 'hash-resmi' });
    mocks.session.mockResolvedValue(sessionWith(db));

    await POST(new Request('https://app.test/api/horizon/send-socratic', { method: 'POST' }));

    expect(rpc).toHaveBeenCalledWith('nglakoni_module_hash', { p_topic: FULL_TOPIC_ROW });
    const passedRow = rpc.mock.calls[0][1].p_topic as Record<string, unknown>;
    expect(passedRow.desired_outcome).toBe('Membuat manipulasi DOM sederhana');
  });

  it('menyertakan content_hash saat membuat baris baru, lalu mengirim seed WhatsApp', async () => {
    const { db, inserted } = makeDb({
      topicRow: FULL_TOPIC_ROW,
      hash: 'hash-resmi',
      existingEval: null,
    });
    mocks.session.mockResolvedValue(sessionWith(db));

    const response = await POST(
      new Request('https://app.test/api/horizon/send-socratic', { method: 'POST' })
    );

    expect(response.status).toBe(200);
    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toMatchObject({
      topic_id: TOPIC_ID,
      module_id: '01',
      content_hash: 'hash-resmi',
      status: 'awaiting_answer',
    });
    // Seed punya channel eksplisit + satu giliran Hermes di dialogue_history.
    const result = inserted[0].result as { dialogue_history: Array<{ role: string; channel?: string }> };
    expect(result.dialogue_history).toHaveLength(1);
    expect(result.dialogue_history[0]).toMatchObject({ role: 'hermes', channel: 'web' });
    expect(mocks.sendTextMessage).toHaveBeenCalledTimes(1);
  });

  it('tidak mengirim seed WhatsApp ketika hash modul tidak tersedia', async () => {
    // Tanpa hash, INSERT pasti gagal 23502 — jadi lebih baik menolak dan tidak
    // mengirim seed yang balasannya tidak akan pernah bisa masuk jalur Sokratis.
    const { db, inserted } = makeDb({ topicRow: FULL_TOPIC_ROW, hash: null });
    mocks.session.mockResolvedValue(sessionWith(db));

    const response = await POST(
      new Request('https://app.test/api/horizon/send-socratic', { method: 'POST' })
    );

    expect(response.status).toBe(409);
    expect(inserted).toHaveLength(0);
    expect(mocks.sendTextMessage).not.toHaveBeenCalled();
  });

  it('gagal jelas (500) ketika penyimpanan baris evaluasi ditolak — error tidak lagi diabaikan', async () => {
    const { db } = makeDb({
      topicRow: FULL_TOPIC_ROW,
      hash: 'hash-resmi',
      existingEval: null,
      insertError: { message: 'null value in column "content_hash"' },
    });
    mocks.session.mockResolvedValue(sessionWith(db));

    const response = await POST(
      new Request('https://app.test/api/horizon/send-socratic', { method: 'POST' })
    );

    expect(response.status).toBe(500);
    expect(mocks.sendTextMessage).not.toHaveBeenCalled();
  });

  it('menyetel ulang baris lama dengan content_hash terbaru', async () => {
    const { db, updated, inserted } = makeDb({
      topicRow: FULL_TOPIC_ROW,
      hash: 'hash-baru',
      existingEval: { id: 'eval-1', status: 'passed', result: {} },
    });
    mocks.session.mockResolvedValue(sessionWith(db));

    const response = await POST(
      new Request('https://app.test/api/horizon/send-socratic', { method: 'POST' })
    );

    expect(response.status).toBe(200);
    expect(inserted).toHaveLength(0);
    const resetPayload = updated.find((p) => 'content_hash' in p) as Record<string, unknown>;
    expect(resetPayload).toMatchObject({
      status: 'awaiting_answer',
      content_hash: 'hash-baru',
      answer: null,
      feedback: null,
    });
    expect(mocks.sendTextMessage).toHaveBeenCalledTimes(1);
  });
});