import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const createMock = vi.hoisted(() => vi.fn());

vi.mock('openai', () => ({
  default: class {
    chat = { completions: { create: createMock } };
  },
}));

import { FreeLlmApiAdapter } from './providers';

describe('FreeLlmApiAdapter JSON mode compat', () => {
  beforeEach(() => {
    vi.stubEnv('FREELLMAPI_BASE_URL', 'http://203.0.113.10:3001/v1');
    vi.stubEnv('FREELLMAPI_API_KEY', 'freellmapi-test-key');
    createMock.mockReset();
    createMock.mockReturnValue({
      withResponse: () =>
        Promise.resolve({
          data: {
            choices: [{ message: { content: '{"mcqs":[]}' } }],
            usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
          },
          response: { status: 200, headers: new Headers() },
        }),
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('tidak mengirim response_format=json_object ke router (upstream gratis sering menolaknya)', async () => {
    const adapter = new FreeLlmApiAdapter();
    const result = await adapter.chat({
      messages: [{ role: 'user', content: 'Buat JSON' }],
      requiredCapability: 'json',
      responseFormat: { type: 'json_object' },
    });

    expect(createMock).toHaveBeenCalledTimes(1);
    expect(createMock.mock.calls[0][0]).not.toHaveProperty('response_format');
    expect(result.content).toBe('{"mcqs":[]}');
  });
});
