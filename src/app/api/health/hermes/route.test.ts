import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  account: vi.fn(),
  stack: vi.fn(),
  rateLimit: vi.fn(),
}));

vi.mock('@/lib/auth/account', () => ({
  getCurrentAccount: mocks.account,
  toErrorResponse: (error: { status?: number; message?: string }) =>
    Response.json(
      { success: false, error: error.message || 'Silakan masuk terlebih dahulu.' },
      { status: error.status || 500 }
    ),
}));

vi.mock('@/lib/hermes-health', () => ({
  checkHermesStackHealth: mocks.stack,
}));

vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: mocks.rateLimit,
  rateLimitResponse: () =>
    Response.json({ error: 'Rate limit exceeded' }, { status: 429 }),
  RATE_LIMITS: { hermesHealth: { limit: 10, windowMs: 60_000 } },
}));

import { GET } from './route';

const HEALTHY_STACK = {
  checkedAt: '2026-09-22T12:00:00.000Z',
  service: 'healthy',
  docker: 'healthy',
  hermes: 'healthy',
  provider: {
    name: 'atria',
    model: 'Atria-Dawn-Preview',
    baseUrl: 'https://api.atria-asi.ai/v1',
    reachable: true,
    error: null,
  },
  skills: {
    nomadic_mission_mentor: true,
    nomadic_socratic: true,
    nomadic_project_evaluator: true,
    nomadic_knowledge_vault: true,
  },
  skillsRegistered: true,
};

describe('GET /api/health/hermes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.account.mockResolvedValue({ id: 'account-1', role: 'member' });
    mocks.rateLimit.mockReturnValue({ success: true, remaining: 9, limit: 10 });
  });

  it('menolak sesi yang tidak terautentikasi', async () => {
    mocks.account.mockRejectedValue({ status: 401, message: 'Silakan masuk terlebih dahulu.' });
    const response = await GET();
    expect(response.status).toBe(401);
    expect(mocks.stack).not.toHaveBeenCalled();
  });

  it('membatasi polling dengan rate limit 429', async () => {
    mocks.rateLimit.mockReturnValue({ success: false, remaining: 0, limit: 10 });
    const response = await GET();
    expect(response.status).toBe(429);
    expect(mocks.stack).not.toHaveBeenCalled();
  });

  it('mengembalikan 4 lapis sehat sebagai data diagnostik', async () => {
    mocks.stack.mockResolvedValue(HEALTHY_STACK);
    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.service).toBe('healthy');
    expect(body.data.docker).toBe('healthy');
    expect(body.data.hermes).toBe('healthy');
    expect(body.data.provider.name).toBe('atria');
    expect(body.data.provider.model).toBe('Atria-Dawn-Preview');
    expect(body.data.provider.baseUrl).toBe('https://api.atria-asi.ai/v1');
    expect(body.data.provider.reachable).toBe(true);
    expect(body.data.skills.nomadic_mission_mentor).toBe(true);
    expect(body.data.skillsRegistered).toBe(true);
  });

  it('tetap 200 (bukan 500) saat container tidak terjangkau', async () => {
    mocks.stack.mockResolvedValue({
      ...HEALTHY_STACK,
      service: 'unhealthy',
      docker: 'unhealthy',
      hermes: 'unhealthy',
      provider: {
        ...HEALTHY_STACK.provider,
        reachable: false,
        error: 'Hermes gateway offline',
      },
    });

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.service).toBe('unhealthy');
    expect(body.data.docker).toBe('unhealthy');
    expect(body.data.provider.reachable).toBe(false);
    expect(body.data.provider.error).toBe('Hermes gateway offline');
  });

  it('melaporkan degraded saat skills tidak lengkap', async () => {
    mocks.stack.mockResolvedValue({
      ...HEALTHY_STACK,
      service: 'degraded',
      skills: {
        ...HEALTHY_STACK.skills,
        nomadic_knowledge_vault: false,
      },
    });

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.service).toBe('degraded');
    expect(body.data.skills.nomadic_knowledge_vault).toBe(false);
  });
});
