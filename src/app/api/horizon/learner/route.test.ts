import { describe, it, expect, vi, beforeAll } from 'vitest';
import { NextResponse } from 'next/server';

const LEARNER_A = '00000000-0000-0000-0000-00000000000a';
const AUTH_USER = '00000000-0000-0000-0000-0000000000u1';

const mockLearningSession = vi.fn();

vi.mock('@/lib/nglakoni/server', () => ({
  learningSession: mockLearningSession,
  learningFailure: (error: unknown) =>
    NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'failed' },
      { status: 401 }
    ),
}));

// Minimal fake admin client — this route only reads a single `learners` row,
// so it needs none of the links/identities machinery the WA-status fake carries.
// `learningSession` exposes the client as `db` directly (not as a factory), so
// the fake must be the client object itself.
function fakeAdminReturning(row: unknown) {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: row, error: null }),
        }),
      }),
    }),
  };
}

async function callLearner() {
  const { GET } = await import('./route');
  const req = new Request('http://localhost:3000/api/horizon/learner', {
    method: 'GET',
  });
  const res = await GET(req);
  return { status: res.status, json: await res.json() };
}

describe('GET /api/horizon/learner', () => {
  beforeAll(() => {
    mockLearningSession.mockResolvedValue({
      userId: AUTH_USER,
      learnerId: LEARNER_A,
      accountId: 'account-1',
      db: fakeAdminReturning({
        id: LEARNER_A,
        display_name: 'Alex Pratama',
        timezone: 'Asia/Jakarta',
        locale: 'id-ID',
        persona_mode: 'sokratis',
      }),
    });
  });

  it('returns the learner bound to the session', async () => {
    const { status, json } = await callLearner();

    expect(status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.data.id).toBe(LEARNER_A);
    expect(json.data.display_name).toBe('Alex Pratama');
    expect(json.data.persona_mode).toBe('sokratis');
  });

  it('reports 404 when the learners row is missing', async () => {
    mockLearningSession.mockResolvedValueOnce({
      userId: AUTH_USER,
      learnerId: LEARNER_A,
      accountId: 'account-1',
      db: fakeAdminReturning(null),
    });

    const { status, json } = await callLearner();

    expect(status).toBe(404);
    expect(json.success).toBe(false);
  });

  it('rejects unauthenticated callers', async () => {
    mockLearningSession.mockRejectedValueOnce(new Error('Silakan masuk terlebih dahulu.'));

    const { status, json } = await callLearner();

    expect(status).toBe(401);
    expect(json.success).toBe(false);
  });
});
