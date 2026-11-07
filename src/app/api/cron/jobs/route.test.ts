import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GET } from './route';
import * as dispatcher from '@/lib/durable-jobs/dispatcher';

vi.mock('@/lib/durable-jobs/dispatcher', () => ({
  runJobBatch: vi.fn(),
}));

// The route builds a service-role client to claim with; stub the client
// factory so the test never initializes a real Supabase/Realtime socket.
vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn().mockReturnValue({}),
}));

function buildRequest(headers: Record<string, string> = {}) {
  return new Request('http://localhost:3000/api/cron/jobs', { headers });
}

describe('GET /api/cron/jobs', () => {
  beforeEach(() => {
    // clearMocks:true in the vitest config wipes mock return values between
    // tests, so re-stub env and the default batch result every time.
    vi.stubEnv('CRON_SECRET', 'test-secret');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service-role-key');
    vi.mocked(dispatcher.runJobBatch).mockResolvedValue({
      claimed: 0,
      succeeded: 0,
      failed: 0,
      skipped: 0,
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('rejects requests without the cron secret', async () => {
    const res = await GET(buildRequest());
    expect(res.status).toBe(401);
    expect(dispatcher.runJobBatch).not.toHaveBeenCalled();
  });

  it('rejects the wrong secret', async () => {
    const res = await GET(buildRequest({ authorization: 'Bearer wrong-secret' }));
    expect(res.status).toBe(401);
  });

  it('accepts the secret and reports the batch outcome', async () => {
    vi.mocked(dispatcher.runJobBatch).mockResolvedValue({
      claimed: 2,
      succeeded: 1,
      failed: 1,
      skipped: 0,
    });

    const res = await GET(buildRequest({ authorization: 'Bearer test-secret' }));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json).toEqual({ success: true, claimed: 2, succeeded: 1, failed: 1, skipped: 0 });
  });

  it('returns 500 when supabase credentials are missing', async () => {
    vi.unstubAllEnvs();
    vi.stubEnv('CRON_SECRET', 'test-secret');

    const res = await GET(buildRequest({ authorization: 'Bearer test-secret' }));

    expect(res.status).toBe(500);
    expect(dispatcher.runJobBatch).not.toHaveBeenCalled();
  });

  it('returns 500 when the batch itself throws', async () => {
    vi.mocked(dispatcher.runJobBatch).mockRejectedValue(new Error('rpc down'));

    const res = await GET(buildRequest({ authorization: 'Bearer test-secret' }));

    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.error).toBe('rpc down');
  });
});
