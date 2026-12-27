import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

const toolMocks = vi.hoisted(() => ({
  getHermesToolDefinitions: vi.fn(() => [
    {
      type: 'function',
      function: {
        name: 'start_zen_focus_quiz',
        description: 'test',
        parameters: { type: 'object', properties: {} },
      },
    },
  ]),
  getMaxHermesToolCalls: vi.fn(() => 2),
  runHermesToolCalls: vi.fn(),
}));

vi.mock('./tools', () => toolMocks);

import { continueSocraticDialogue } from './socratic-evaluator';
import { aiGateway } from './gateway';

const learnerId = 'learner-1';
const activeTopicId = '33333333-3333-4333-8333-333333333333';

const quizArtifact = {
  toolName: 'start_zen_focus_quiz' as const,
  isFallback: false,
  publicQuiz: {
    topicId: activeTopicId,
    topicTitle: 'React Dasar',
    attemptToken: 'secret-token',
    retentionEstimate: 0.5,
    questions: {
      mcqs: [
        { id: 'm1', question: 'Q1', options: ['A', 'B', 'C', 'D'] },
        { id: 'm2', question: 'Q2', options: ['A', 'B', 'C', 'D'] },
        { id: 'm3', question: 'Q3', options: ['A', 'B', 'C', 'D'] },
      ],
      essay: { id: 'e1', question: 'Essay', rubric: 'Rubrik' },
    },
  },
};

function toolInput(overrides: Record<string, unknown> = {}) {
  return {
    topicTitle: 'React Dasar',
    history: [],
    latestAnswer: 'buatkan kuis',
    turnCount: 1,
    learnerId,
    supabaseClient: {} as SupabaseClient,
    zenFocusTool: {
      enabled: true,
      context: {
        db: {} as SupabaseClient,
        learnerId,
        activeTopicId,
        activeTopicTitle: 'React Dasar',
      },
      learnerTopics: [
        { id: activeTopicId, title: 'React Dasar', status: 'active' },
        { id: '44444444-4444-4444-8444-444444444444', title: 'CSS Dasar', status: 'active' },
      ],
    },
    ...overrides,
  };
}

const toolCall = {
  id: 'call-1',
  type: 'function' as const,
  function: { name: 'start_zen_focus_quiz', arguments: '{}' },
};

describe('continueSocraticDialogue — zenFocusTool', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    toolMocks.runHermesToolCalls.mockReset();
    toolMocks.getHermesToolDefinitions.mockClear();
    toolMocks.getMaxHermesToolCalls.mockClear();
  });

  it('memanggil tool lalu memparse balasan konfirmasi dan mengisi quizStarted', async () => {
    toolMocks.runHermesToolCalls.mockResolvedValue({
      processedCalls: [toolCall],
      toolMessages: [
        {
          role: 'tool',
          tool_call_id: 'call-1',
          content: JSON.stringify({
            ok: true,
            topicId: activeTopicId,
            topicTitle: 'React Dasar',
            mcqCount: 3,
            essayCount: 1,
          }),
        },
      ],
      quizStarted: quizArtifact,
    });

    const chatSpy = vi.spyOn(aiGateway, 'chat').mockResolvedValueOnce({
      content: '',
      toolCalls: [toolCall],
      provider: 'groq',
      model: 'llama',
      latencyMs: 10,
    });
    chatSpy.mockResolvedValueOnce({
      content: JSON.stringify({
        hermesReply: 'Kuis React Dasar sudah siap dikerjakan di jendela kuis.',
      }),
      provider: 'groq',
      model: 'llama',
      latencyMs: 10,
    });

    const result = await continueSocraticDialogue(
      toolInput() as Parameters<typeof continueSocraticDialogue>[0]
    );

    expect(toolMocks.runHermesToolCalls).toHaveBeenCalledTimes(1);
    expect(chatSpy).toHaveBeenCalledTimes(2);

    const firstCall = chatSpy.mock.calls[0][0];
    expect(firstCall.requiredCapability).toBe('tools');
    expect(firstCall.tools).toHaveLength(1);
    expect(firstCall.responseFormat).toBeUndefined();
    expect(String(firstCall.messages[0].content)).toContain('ALAT KUIS ZEN FOCUS');

    const secondCall = chatSpy.mock.calls[1][0];
    expect(secondCall.requiredCapability).toBe('json');
    expect(secondCall.responseFormat).toEqual({ type: 'json_object' });
    expect(secondCall.maxTokens).toBe(500);
    expect(secondCall.timeoutMs).toBe(10_000);
    const toolMsg = secondCall.messages.find((m) => m.role === 'tool');
    expect(toolMsg).toBeTruthy();
    expect(String(toolMsg?.content)).not.toContain('secret-token');

    expect(result.isToolTurn).toBe(true);
    expect(result.quizStarted?.publicQuiz.attemptToken).toBe('secret-token');
    expect(result.hermesReply).toContain('Kuis React Dasar sudah siap');
    expect(result.newlyCoveredSubtopics).toEqual([]);
    expect(result.isCompleted).toBe(false);
    expect(result.sentiment?.state).toBe('Tenang');
  });

  it('balasan konfirmasi non-JSON → fallback deterministik, quizStarted tetap terisi', async () => {
    toolMocks.runHermesToolCalls.mockResolvedValue({
      processedCalls: [toolCall],
      toolMessages: [
        { role: 'tool', tool_call_id: 'call-1', content: '{"ok":true}' },
      ],
      quizStarted: quizArtifact,
    });
    const chatSpy = vi.spyOn(aiGateway, 'chat');
    chatSpy.mockResolvedValueOnce({
      content: '',
      toolCalls: [toolCall],
      provider: 'groq',
      model: 'llama',
      latencyMs: 10,
    });
    chatSpy.mockResolvedValueOnce({
      content: 'bukan json {{{',
      provider: 'groq',
      model: 'llama',
      latencyMs: 10,
    });

    const result = await continueSocraticDialogue(
      toolInput() as Parameters<typeof continueSocraticDialogue>[0]
    );

    expect(result.quizStarted).toBeTruthy();
    expect(result.isToolTurn).toBe(true);
    expect(result.hermesReply).toContain('Kuis Zen Focus untuk topik "React Dasar"');
    expect(result.hermesReply).toContain('3 soal pilihan ganda dan 1 soal esai');
  });

  it('panggilan konfirmasi gagal (kuota) → tetap pakai fallback deterministik', async () => {
    toolMocks.runHermesToolCalls.mockResolvedValue({
      processedCalls: [toolCall],
      toolMessages: [
        { role: 'tool', tool_call_id: 'call-1', content: '{"ok":true}' },
      ],
      quizStarted: quizArtifact,
    });
    const chatSpy = vi.spyOn(aiGateway, 'chat');
    chatSpy.mockResolvedValueOnce({
      content: '',
      toolCalls: [toolCall],
      provider: 'groq',
      model: 'llama',
      latencyMs: 10,
    });
    chatSpy.mockResolvedValueOnce({
      content: '',
      isQuotaExceeded: true,
      provider: 'groq',
      model: 'quota',
      latencyMs: 0,
    });

    const result = await continueSocraticDialogue(
      toolInput() as Parameters<typeof continueSocraticDialogue>[0]
    );
    expect(result.quizStarted).toBeTruthy();
    expect(result.hermesReply).toContain('sudah siap');
  });

  it('tool error (topik tidak ditemukan) → balasan informatif, quizStarted undefined', async () => {
    toolMocks.runHermesToolCalls.mockResolvedValue({
      processedCalls: [toolCall],
      toolMessages: [
        {
          role: 'tool',
          tool_call_id: 'call-1',
          content: JSON.stringify({
            ok: false,
            code: 'TOPIC_NOT_FOUND',
            message: 'Topik tidak ditemukan atau bukan milik akun ini.',
          }),
        },
      ],
      quizStarted: undefined,
    });
    const chatSpy = vi.spyOn(aiGateway, 'chat');
    chatSpy.mockResolvedValueOnce({
      content: '',
      toolCalls: [toolCall],
      provider: 'groq',
      model: 'llama',
      latencyMs: 10,
    });
    chatSpy.mockResolvedValueOnce({
      content: 'rusak',
      provider: 'groq',
      model: 'llama',
      latencyMs: 10,
    });

    const result = await continueSocraticDialogue(
      toolInput() as Parameters<typeof continueSocraticDialogue>[0]
    );
    expect(result.quizStarted).toBeUndefined();
    expect(result.isToolTurn).toBe(true);
    expect(result.hermesReply).toContain('Topik tidak ditemukan');
  });

  it('tanpa toolCalls tetapi JSON Sokratis valid → pakai respons yang sama (tanpa panggilan kedua)', async () => {
    const chatSpy = vi.spyOn(aiGateway, 'chat').mockResolvedValueOnce({
      content: JSON.stringify({
        isCompleted: false,
        score: 0.6,
        hermesReply: 'Mari kita bahas state React.',
        feedback: 'Baik.',
        critical_misconception: false,
        newlyCoveredSubtopics: ['State & useState hook'],
        sentiment: {
          state: 'Tenang',
          calm_score: 85,
          cognitive_friction_detected: false,
        },
      }),
      provider: 'groq',
      model: 'llama',
      latencyMs: 10,
    });

    const result = await continueSocraticDialogue(
      toolInput() as Parameters<typeof continueSocraticDialogue>[0]
    );

    expect(chatSpy).toHaveBeenCalledTimes(1);
    expect(result.isToolTurn).toBeUndefined();
    expect(result.quizStarted).toBeUndefined();
    expect(result.hermesReply).toBe('Mari kita bahas state React.');
    expect(result.score).toBe(0.6);
  });

  it('provider tools graceful fallback → jalur JSON lama dipanggil', async () => {
    const chatSpy = vi.spyOn(aiGateway, 'chat');
    chatSpy.mockResolvedValueOnce({
      content: '',
      isGracefulFallback: true,
      provider: 'groq',
      model: 'none',
      latencyMs: 0,
    });
    chatSpy.mockResolvedValueOnce({
      content: JSON.stringify({
        isCompleted: false,
        score: 0.55,
        hermesReply: 'Jalur JSON lama berjalan.',
        feedback: 'OK',
        critical_misconception: false,
        newlyCoveredSubtopics: [],
        sentiment: {
          state: 'Tenang',
          calm_score: 85,
          cognitive_friction_detected: false,
        },
      }),
      provider: 'groq',
      model: 'llama',
      latencyMs: 10,
    });

    const result = await continueSocraticDialogue(
      toolInput() as Parameters<typeof continueSocraticDialogue>[0]
    );
    expect(chatSpy).toHaveBeenCalledTimes(2);
    expect(chatSpy.mock.calls[1][0].requiredCapability).toBe('json');
    expect(result.hermesReply).toBe('Jalur JSON lama berjalan.');
  });

  it('pesan singkat "kuis React" tidak terkena pre-check terlalu singkat saat gate aktif', async () => {
    toolMocks.runHermesToolCalls.mockResolvedValue({
      processedCalls: [toolCall],
      toolMessages: [
        { role: 'tool', tool_call_id: 'call-1', content: '{"ok":true}' },
      ],
      quizStarted: quizArtifact,
    });
    const chatSpy = vi.spyOn(aiGateway, 'chat');
    chatSpy.mockResolvedValueOnce({
      content: '',
      toolCalls: [toolCall],
      provider: 'groq',
      model: 'llama',
      latencyMs: 10,
    });
    chatSpy.mockResolvedValueOnce({
      content: JSON.stringify({ hermesReply: 'Kuis siap.' }),
      provider: 'groq',
      model: 'llama',
      latencyMs: 10,
    });

    const result = await continueSocraticDialogue(
      toolInput({ latestAnswer: 'kuis React' }) as Parameters<
        typeof continueSocraticDialogue
      >[0]
    );
    expect(result.hermesReply).not.toContain('terlalu singkat');
    expect(toolMocks.runHermesToolCalls).toHaveBeenCalledTimes(1);
  });
});
