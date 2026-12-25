import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: async () => ({ data: { user: null } }),
    },
  })),
}));

vi.mock('@/lib/supabase/admin', () => ({
  supabaseAdmin: vi.fn(() => ({})),
}));

vi.mock('@/lib/horizon/service', () => ({
  getOrCreateLearnerId: vi.fn(async () => null),
  ZEN_QUIZ_REFLECTION_PREFIX: '[Refleksi Kuis Zen Focus]',
}));

import { POST } from './route';

describe('POST /api/horizon/recall legacy closure', () => {
  it('rejects client-scored recall submissions with 410', async () => {
    const req = new Request('http://localhost/api/horizon/recall', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        topicId: '00000000-0000-0000-0000-000000000001',
        itemId: '00000000-0000-0000-0000-000000000001',
        userAnswer: 'Jawaban sintesis manual',
        score: 0.95,
        feedback: 'Klaim lulus dari client',
      }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(410);
    expect(json.success).toBe(false);
    expect(json.code).toBe('LEGACY_RECALL_DISABLED');
  });
});
