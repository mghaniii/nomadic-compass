import { describe, it, expect, vi, beforeAll } from 'vitest';
import { NextResponse } from 'next/server';

const LEARNER_A = '00000000-0000-0000-0000-00000000000a';
const AUTH_USER = '00000000-0000-0000-0000-0000000000u1';

const mockLearningSession = vi.fn();

vi.mock('@/lib/nglakoni/server', () => ({
  learningSession: mockLearningSession,
  learningFailure: (error: unknown) =>
    NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'failed',
      },
      { status: 401 }
    ),
}));

function fakeAdminWithUpdate(row: unknown) {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: row, error: null }),
        }),
      }),
      update: () => ({
        eq: () => ({
          select: () => ({
            single: async () => ({ data: row, error: null }),
          }),
        }),
      }),
    }),
  };
}

async function callLearnerGet() {
  const { GET } = await import('./route');
  const req = new Request('http://localhost:3000/api/horizon/learner', {
    method: 'GET',
  });
  const res = await GET(req);
  return { status: res.status, json: await res.json() };
}

async function callLearnerPatch(body: unknown) {
  const { PATCH } = await import('./route');
  const req = new Request('http://localhost:3000/api/horizon/learner', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const res = await PATCH(req);
  return { status: res.status, json: await res.json() };
}

describe('/api/horizon/learner', () => {
  const sampleLearner = {
    id: LEARNER_A,
    display_name: 'Alex Pratama',
    timezone: 'Asia/Jakarta',
    locale: 'id-ID',
    persona_mode: 'sokratis',
    scheduler_mode: 'hybrid',
    active_start_time: '07:00:00',
    active_end_time: '22:00:00',
    dnd_start_time: '22:00:00',
    dnd_end_time: '07:00:00',
  };

  beforeAll(() => {
    mockLearningSession.mockResolvedValue({
      userId: AUTH_USER,
      learnerId: LEARNER_A,
      accountId: 'account-1',
      db: fakeAdminWithUpdate(sampleLearner),
    });
  });

  describe('GET', () => {
    it('returns the learner bound to the session with scheduler fields', async () => {
      const { status, json } = await callLearnerGet();

      expect(status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.id).toBe(LEARNER_A);
      expect(json.data.display_name).toBe('Alex Pratama');
      expect(json.data.scheduler_mode).toBe('hybrid');
      expect(json.data.active_start_time).toBe('07:00:00');
      expect(json.data.dnd_start_time).toBe('22:00:00');
    });

    it('reports 404 when the learners row is missing', async () => {
      mockLearningSession.mockResolvedValueOnce({
        userId: AUTH_USER,
        learnerId: LEARNER_A,
        accountId: 'account-1',
        db: fakeAdminWithUpdate(null),
      });

      const { status, json } = await callLearnerGet();

      expect(status).toBe(404);
      expect(json.success).toBe(false);
    });

    it('rejects unauthenticated callers', async () => {
      mockLearningSession.mockRejectedValueOnce(
        new Error('Silakan masuk terlebih dahulu.')
      );

      const { status, json } = await callLearnerGet();

      expect(status).toBe(401);
      expect(json.success).toBe(false);
    });
  });

  describe('PATCH', () => {
    const validPayload = {
      displayName: 'Alex Baru',
      timezone: 'Asia/Singapore',
      schedulerMode: 'fixed',
      activeStartTime: '08:00',
      activeEndTime: '20:00',
      dndStartTime: '21:00',
      dndEndTime: '06:00',
    };

    it('updates learner profile and scheduler settings', async () => {
      mockLearningSession.mockResolvedValueOnce({
        userId: AUTH_USER,
        learnerId: LEARNER_A,
        accountId: 'account-1',
        db: fakeAdminWithUpdate({
          ...sampleLearner,
          display_name: 'Alex Baru',
          timezone: 'Asia/Singapore',
          scheduler_mode: 'fixed',
          active_start_time: '08:00:00',
          active_end_time: '20:00:00',
          dnd_start_time: '21:00:00',
          dnd_end_time: '06:00:00',
        }),
      });

      const { status, json } = await callLearnerPatch(validPayload);

      expect(status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.display_name).toBe('Alex Baru');
      expect(json.data.timezone).toBe('Asia/Singapore');
      expect(json.data.scheduler_mode).toBe('fixed');
    });

    it('updates only the persona for the current learner', async () => {
      const db = fakeAdminWithUpdate({ ...sampleLearner, persona_mode: 'santai' });
      const table = db.from();
      const update = vi.spyOn(table, 'update');
      mockLearningSession.mockResolvedValueOnce({ learnerId: LEARNER_A, db: { from: () => table } });
      const { status, json } = await callLearnerPatch({ personaMode: 'santai' });
      expect(status).toBe(200);
      expect(json.data.persona_mode).toBe('santai');
      expect(update).toHaveBeenCalledWith({ persona_mode: 'santai', updated_at: expect.any(String) });
    });

    it('rejects an unsupported persona or a mixed payload', async () => {
      expect((await callLearnerPatch({ personaMode: 'lecture' })).status).toBe(400);
      expect((await callLearnerPatch({ personaMode: 'santai', ...validPayload })).status).toBe(400);
    });

    it('rejects empty display name', async () => {
      const { status, json } = await callLearnerPatch({
        ...validPayload,
        displayName: '   ',
      });

      expect(status).toBe(400);
      expect(json.success).toBe(false);
      expect(json.error).toContain('Display name tidak boleh kosong');
    });

    it('rejects unsupported timezone', async () => {
      const { status, json } = await callLearnerPatch({
        ...validPayload,
        timezone: 'Mars/Phobos',
      });

      expect(status).toBe(400);
      expect(json.success).toBe(false);
      expect(json.error).toContain('Timezone tidak didukung');
    });

    it('rejects invalid scheduler mode', async () => {
      const { status, json } = await callLearnerPatch({
        ...validPayload,
        schedulerMode: 'quantum',
      });

      expect(status).toBe(400);
      expect(json.success).toBe(false);
      expect(json.error).toContain('Mode scheduler tidak valid');
    });

    it('rejects invalid time format', async () => {
      const { status, json } = await callLearnerPatch({
        ...validPayload,
        activeStartTime: '25:99',
      });

      expect(status).toBe(400);
      expect(json.success).toBe(false);
      expect(json.error).toContain('Format jam aktif mulai harus HH:mm');
    });

    it('rejects unauthenticated PATCH callers', async () => {
      mockLearningSession.mockRejectedValueOnce(
        new Error('Silakan masuk terlebih dahulu.')
      );

      const { status, json } = await callLearnerPatch(validPayload);

      expect(status).toBe(401);
      expect(json.success).toBe(false);
    });
  });
});
