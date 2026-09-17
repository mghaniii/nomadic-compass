import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  health: vi.fn(),
  enabled: vi.fn(),
}));

vi.mock('@/lib/hermes-health', () => ({
  checkHermesApiHealth: mocks.health,
  isHermesWorkerEnabled: mocks.enabled,
}));

vi.mock('@/lib/nglakoni/server', () => ({
  learningSession: mocks.session,
  learningFailure: (error: { status?: number; message?: string }) =>
    Response.json(
      { success: false, error: error.message || 'Layanan gagal' },
      { status: error.status || 500 }
    ),
}));

import { GET } from './route';

const topicId = '550e8400-e29b-41d4-a716-446655440000';

describe('GET /api/horizon/hermes-status', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.enabled.mockReturnValue(true);
    mocks.health.mockResolvedValue({ status: 'online', checkedAt: '2026-09-15T12:00:00.000Z' });
  });

  it('menolak sesi yang tidak terautentikasi', async () => {
    mocks.session.mockRejectedValue({ status: 401, message: 'Silakan masuk terlebih dahulu.' });
    const response = await GET(new Request(`https://app.test/api/horizon/hermes-status?topicId=${topicId}`));
    expect(response.status).toBe(401);
    expect(mocks.health).not.toHaveBeenCalled();
  });

  it('menolak topicId yang tidak valid sebelum membaca status', async () => {
    const rpc = vi.fn();
    mocks.session.mockResolvedValue({ userId: 'user-1', db: { rpc } });
    const response = await GET(new Request('https://app.test/api/horizon/hermes-status?topicId=lain'));
    expect(response.status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('meminta status yang terikat user dan topik lalu menyaring respons publik', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: {
        evaluationStatus: 'queued',
        dialogueVersion: 4,
        pendingJobs: 1,
        processingJobs: 0,
        failedJobs: 0,
        lastHeartbeatAt: new Date().toISOString(),
        secret: 'tidak-boleh-keluar',
      },
      error: null,
    });
    mocks.session.mockResolvedValue({ userId: 'user-1', db: { rpc } });

    const response = await GET(new Request(`https://app.test/api/horizon/hermes-status?topicId=${topicId}`));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith('socratic_status', {
      p_user: 'user-1',
      p_topic_id: topicId,
    });
    expect(body.data.workerStatus).toBe('healthy');
    expect(body.data.evaluationStatus).toBe('queued');
    expect(body.data.secret).toBeUndefined();
  });

  it('menandai layanan nonaktif tanpa memanggil health endpoint', async () => {
    mocks.enabled.mockReturnValue(false);
    mocks.session.mockResolvedValue({
      userId: 'user-1',
      db: { rpc: vi.fn().mockResolvedValue({ data: {}, error: null }) },
    });
    const response = await GET(new Request(`https://app.test/api/horizon/hermes-status?topicId=${topicId}`));
    const body = await response.json();
    expect(body.data.workerStatus).toBe('disabled');
    expect(body.data.evaluationStatus).toBe('disabled');
    expect(mocks.health).not.toHaveBeenCalled();
  });
});
