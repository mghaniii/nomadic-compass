import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const state = vi.hoisted(() => ({
  instances: [] as Array<{ timeout?: number; maxRetries?: number }>,
  create: vi.fn(),
}));

vi.mock('openai', () => ({
  default: class {
    chat = { completions: { create: state.create } };
    constructor(opts: { timeout?: number; maxRetries?: number }) {
      state.instances.push(opts);
    }
  },
}));

import { FreeLlmApiAdapter } from './providers';

function okResponse(content = '{"ok":true}') {
  return {
    withResponse: () =>
      Promise.resolve({
        data: {
          choices: [{ message: { content } }],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        },
        response: { status: 200, headers: new Headers() },
      }),
  };
}

function failResponse(err: Error) {
  return {
    withResponse: () => Promise.reject(err),
  };
}

describe('FreeLlmApiAdapter fast escalation on slow auto tier', () => {
  beforeEach(() => {
    vi.stubEnv('FREELLMAPI_BASE_URL', 'http://203.0.113.10:3001/v1');
    vi.stubEnv('FREELLMAPI_API_KEY', 'freellmapi-test-key');
    vi.stubEnv('FREELLMAPI_MODEL', 'auto');
    vi.stubEnv('FREELLMAPI_FAST_MODEL', 'auto:fast');
    vi.stubEnv('FREELLMAPI_SOFT_TIMEOUT_MS', '15000');
    vi.stubEnv('FREELLMAPI_FAST_TIMEOUT_MS', '10000');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'info').mockImplementation(() => {});
    state.instances = [];
    state.create.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('mengalihkan auto → auto:fast dengan timeout pendek setelah timeout', async () => {
    state.create
      .mockReturnValueOnce(failResponse(new Error('Request timed out.')))
      .mockReturnValueOnce(okResponse());

    const adapter = new FreeLlmApiAdapter();
    const result = await adapter.chat({
      messages: [{ role: 'user', content: 'Buat JSON' }],
      requiredCapability: 'json',
      timeoutMs: 40_000,
    });

    expect(state.create).toHaveBeenCalledTimes(2);
    expect(state.create.mock.calls[0][0].model).toBe('auto');
    expect(state.create.mock.calls[1][0].model).toBe('auto:fast');
    expect(state.instances.map((i) => i.timeout)).toEqual([15_000, 10_000]);
    expect(state.instances.every((i) => i.maxRetries === 0)).toBe(true);
    expect(result.model).toBe('auto:fast');
    expect(result.content).toBe('{"ok":true}');
  });

  it('tidak eskalasi pada error non-transient (401/403/400)', async () => {
    const err = Object.assign(new Error('Unauthorized'), { status: 401 });
    state.create.mockReturnValueOnce(failResponse(err));

    const adapter = new FreeLlmApiAdapter();
    await expect(
      adapter.chat({ messages: [{ role: 'user', content: 'Halo' }], timeoutMs: 40_000 })
    ).rejects.toThrow('Unauthorized');
    expect(state.create).toHaveBeenCalledTimes(1);
  });

  it('tidak menimpa model konkret yang diminta pemanggil', async () => {
    state.create.mockReturnValueOnce(failResponse(new Error('Request timed out.')));

    const adapter = new FreeLlmApiAdapter();
    await expect(
      adapter.chat({
        messages: [{ role: 'user', content: 'Halo' }],
        model: 'qwen/qwen3.7-flash',
        timeoutMs: 40_000,
      })
    ).rejects.toThrow('Request timed out');
    expect(state.create).toHaveBeenCalledTimes(1);
    expect(state.instances[0].timeout).toBe(40_000);
  });

  it('policy eksplisit auto-escalate: auto -> auto:fast memakai timeout policy/env', async () => {
    state.create
      .mockReturnValueOnce(failResponse(new Error('Request timed out.')))
      .mockReturnValueOnce(okResponse());

    const adapter = new FreeLlmApiAdapter();
    const result = await adapter.chat({
      messages: [{ role: 'user', content: 'Buat JSON' }],
      requiredCapability: 'json',
      timeoutMs: 22_000,
      providerPolicy: { freellmapi: { mode: 'auto-escalate' } },
    });

    expect(state.create).toHaveBeenCalledTimes(2);
    expect(state.create.mock.calls[0][0].model).toBe('auto');
    expect(state.create.mock.calls[1][0].model).toBe('auto:fast');
    expect(state.instances.map((i) => i.timeout)).toEqual([15_000, 10_000]);
    expect(result.model).toBe('auto:fast');
  });

  it('policy eksplisit auto-escalate: softTimeoutMs/fastTimeoutMs menimpa env', async () => {
    state.create
      .mockReturnValueOnce(failResponse(new Error('Request timed out.')))
      .mockReturnValueOnce(okResponse());

    const adapter = new FreeLlmApiAdapter();
    await adapter.chat({
      messages: [{ role: 'user', content: 'Buat JSON' }],
      timeoutMs: 22_000,
      providerPolicy: {
        freellmapi: {
          mode: 'auto-escalate',
          softTimeoutMs: 5_000,
          fastTimeoutMs: 4_000,
        },
      },
    });

    expect(state.instances.map((i) => i.timeout)).toEqual([5_000, 4_000]);
  });

  it('policy eksplisit direct: tidak eskalasi walau model auto dan error transient', async () => {
    state.create.mockReturnValueOnce(failResponse(new Error('Request timed out.')));

    const adapter = new FreeLlmApiAdapter();
    await expect(
      adapter.chat({
        messages: [{ role: 'user', content: 'Halo' }],
        timeoutMs: 22_000,
        providerPolicy: { freellmapi: { mode: 'direct' } },
      })
    ).rejects.toThrow('Request timed out');
    expect(state.create).toHaveBeenCalledTimes(1);
    expect(state.instances[0].timeout).toBe(22_000);
  });

  it('regresi tombol modul: auto:fast + timeout 30s tanpa policy = satu panggilan tanpa eskalasi', async () => {
    state.create.mockReturnValueOnce(failResponse(new Error('Request timed out.')));

    const adapter = new FreeLlmApiAdapter();
    await expect(
      adapter.chat({
        messages: [{ role: 'user', content: 'Buat 3 modul Tri-Nga' }],
        model: 'auto:fast',
        timeoutMs: 30_000,
      })
    ).rejects.toThrow('Request timed out');
    expect(state.create).toHaveBeenCalledTimes(1);
    expect(state.create.mock.calls[0][0].model).toBe('auto:fast');
    expect(state.instances[0].timeout).toBe(30_000);
  });

  it('tidak eskalasi bila sisa anggaran waktu terlalu kecil', async () => {
    state.create.mockReturnValueOnce(failResponse(new Error('Request timed out.')));

    const adapter = new FreeLlmApiAdapter();
    await expect(
      adapter.chat({ messages: [{ role: 'user', content: 'Halo' }], timeoutMs: 2_000 })
    ).rejects.toThrow('Request timed out');
    expect(state.create).toHaveBeenCalledTimes(1);
    expect(state.instances[0].timeout).toBe(2_000);
  });
});
