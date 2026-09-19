import { describe, it, expect, vi, beforeAll } from 'vitest';
import { NextResponse } from 'next/server';

import { makeFakeAdmin, type TestState } from '@/lib/horizon/wa-test-client';
import { waIdHashFromPhone } from '@/lib/horizon/wa-identity';

const LEARNER_A = '00000000-0000-0000-0000-00000000000a';
const LEARNER_B = '00000000-0000-0000-0000-00000000000b';
const AUTH_USER = '00000000-0000-0000-0000-0000000000u1';

const mockLearningSession = vi.fn();
const mockSupabaseAdmin = vi.fn();

vi.mock('@/lib/nglakoni/server', () => ({
  learningSession: mockLearningSession,
  learningFailure: (error: unknown) =>
    NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'failed' },
      { status: 401 }
    ),
}));

vi.mock('@/lib/supabase/admin', () => ({
  supabaseAdmin: mockSupabaseAdmin,
}));

function stateWith(overrides: Partial<TestState> = {}): TestState {
  return {
    links: [],
    identities: [],
    emails: { [AUTH_USER]: 'real@example.com' },
    ...overrides,
  };
}

async function callStatus() {
  const { GET } = await import('./route');
  const req = new Request('http://localhost:3000/api/horizon/whatsapp/status', {
    method: 'GET',
  });
  const res = await GET(req);
  return { status: res.status, json: await res.json() };
}

describe('GET /api/horizon/whatsapp/status', () => {
  beforeAll(() => {
    mockLearningSession.mockResolvedValue({
      userId: AUTH_USER,
      learnerId: LEARNER_A,
      accountId: 'account-1',
    });
  });

  it('reports connected when the session learner owns an identity', async () => {
    const state = stateWith({
      links: [{ auth_user_id: AUTH_USER, learner_id: LEARNER_A, verified_at: '2026-09-01T00:00:00Z', revoked_at: null }],
      identities: [
        { id: 'i1', learner_id: LEARNER_A, wa_id_hash: waIdHashFromPhone('6281234567890'), phone_number: '+6281234567890', verified_at: '2026-09-01T00:00:00Z', created_at: '2026-09-01T00:00:00Z' },
      ],
    });
    mockSupabaseAdmin.mockReturnValue(makeFakeAdmin(state));

    const { status, json } = await callStatus();

    expect(status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.data.connected).toBe(true);
    expect(json.data.phoneNumber).toBe('+6281234567890');
  });

  it('reports unlinked when no identity exists and no phone hint is available', async () => {
    const state = stateWith({
      links: [{ auth_user_id: AUTH_USER, learner_id: LEARNER_A, verified_at: '2026-09-01T00:00:00Z', revoked_at: null }],
    });
    mockSupabaseAdmin.mockReturnValue(makeFakeAdmin(state));

    const { status, json } = await callStatus();

    expect(status).toBe(200);
    expect(json.data.connected).toBe(false);
    expect(json.data.learnerId).toBe(LEARNER_A);
  });

  it('repairs a misfiled identity using the linked phone hint', async () => {
    const state = stateWith({
      links: [{ auth_user_id: AUTH_USER, learner_id: LEARNER_A, verified_at: '2026-09-01T00:00:00Z', revoked_at: null }],
      identities: [
        { id: 'i1', learner_id: LEARNER_B, wa_id_hash: waIdHashFromPhone('6281234567890'), phone_number: '+6281234567890', verified_at: null, created_at: '2026-01-01T00:00:00Z' },
      ],
      metadata: { [AUTH_USER]: { phone_number: '+6281234567890' } },
    });
    mockSupabaseAdmin.mockReturnValue(makeFakeAdmin(state));

    const { status, json } = await callStatus();

    expect(status).toBe(200);
    expect(json.data.connected).toBe(true);
    expect(json.data.reconciled).toBe(true);
    expect(state.identities[0].learner_id).toBe(LEARNER_A);
  });

  it('rejects unauthenticated callers', async () => {
    mockLearningSession.mockRejectedValueOnce(new Error('Silakan masuk terlebih dahulu.'));

    const { status, json } = await callStatus();

    expect(status).toBe(401);
    expect(json.success).toBe(false);
  });
});
