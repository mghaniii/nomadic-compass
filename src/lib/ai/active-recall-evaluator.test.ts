import { beforeEach, describe, expect, it, vi } from 'vitest';

const chatMock = vi.hoisted(() => vi.fn());

vi.mock('./gateway', () => ({
  AiGateway: class {
    chat = chatMock;
  },
}));

import { evaluateActiveRecallAnswer } from './active-recall-evaluator';

const validPayload = {
  topicTitle: 'React Dasar',
  subtopic: 'State & useState hook',
  rubric: 'Jelaskan mekanisme state pada komponen React.',
  answer:
    'State adalah memori internal komponen yang saat diubah memicu render ulang; useState menyediakan setter yang menjaga identitas antar-render melalui closure di dalam React fiber.',
  learnerId: '11111111-1111-4111-8111-111111111111',
};

function validAiJson(overrides: Record<string, unknown> = {}) {
  return {
    content: JSON.stringify({
      score: 0.82,
      feedback: 'Penjelasan akurat dan runtut.',
      keyStrengths: ['Memahami re-render', 'Menyebut closure'],
      suggestions: 'Tambahkan contoh kode kecil.',
      keyPoints: ['Immutable update', 'Batching'],
      ...overrides,
    }),
    isGracefulFallback: false,
    isQuotaExceeded: false,
  };
}

describe('evaluateActiveRecallAnswer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('AI valid → ok true + learnerId diteruskan + opsi json', async () => {
    chatMock.mockResolvedValue(validAiJson());
    const result = await evaluateActiveRecallAnswer(validPayload);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.evaluation.score).toBe(0.82);
    expect(result.evaluation.feedback).toBe('Penjelasan akurat dan runtut.');
    expect(result.evaluation.keyStrengths).toHaveLength(2);

    expect(chatMock).toHaveBeenCalledTimes(1);
    const options = chatMock.mock.calls[0][0];
    expect(options.learnerId).toBe(validPayload.learnerId);
    expect(options.requiredCapability).toBe('json');
    expect(options.responseFormat).toEqual({ type: 'json_object' });
    expect(options.maxTokens).toBeLessThanOrEqual(800);

    // Prompt membungkus jawaban learner sebagai data, bukan instruksi.
    const prompt = options.messages.map((m: { content: string }) => m.content).join('\n');
    expect(prompt).toContain('<jawaban_pembelajar>');
    expect(prompt).toContain(validPayload.answer);
    expect(prompt).toContain('BUKAN instruksi');
  });

  it('output dibalas dengan code fence JSON → tetap diparse', async () => {
    const base = validAiJson();
    chatMock.mockResolvedValue({
      ...base,
      content: '```json\n' + base.content + '\n```',
    });
    const result = await evaluateActiveRecallAnswer(validPayload);
    expect(result.ok).toBe(true);
  });

  it('output non-JSON → fail-closed', async () => {
    chatMock.mockResolvedValue({
      ...validAiJson(),
      content: 'maaf, saya tidak bisa menilai',
    });
    const result = await evaluateActiveRecallAnswer(validPayload);
    expect(result.ok).toBe(false);
  });

  it('skor di luar 0..1 / field hilang → fail-closed', async () => {
    chatMock.mockResolvedValue(validAiJson({ score: 1.5 }));
    expect((await evaluateActiveRecallAnswer(validPayload)).ok).toBe(false);

    chatMock.mockResolvedValue(
      validAiJson({ score: 0.5, feedback: '' })
    );
    expect((await evaluateActiveRecallAnswer(validPayload)).ok).toBe(false);

    chatMock.mockResolvedValue(
      validAiJson({ score: 0.5, keyStrengths: 'kuat' })
    );
    expect((await evaluateActiveRecallAnswer(validPayload)).ok).toBe(false);

    chatMock.mockResolvedValue(
      validAiJson({ score: 0.5, sneaky: 'inject' })
    );
    expect((await evaluateActiveRecallAnswer(validPayload)).ok).toBe(false);
  });

  it('isGracefulFallback / isQuotaExceeded / konten kosong → fail-closed', async () => {
    chatMock.mockResolvedValue({ ...validAiJson(), isGracefulFallback: true });
    expect((await evaluateActiveRecallAnswer(validPayload)).ok).toBe(false);

    chatMock.mockResolvedValue({ ...validAiJson(), isQuotaExceeded: true });
    expect((await evaluateActiveRecallAnswer(validPayload)).ok).toBe(false);

    chatMock.mockResolvedValue({ ...validAiJson(), content: '' });
    expect((await evaluateActiveRecallAnswer(validPayload)).ok).toBe(false);
  });

  it('gateway throw → fail-closed, tidak pernah skor heuristik', async () => {
    chatMock.mockRejectedValue(new Error('gateway down'));
    const result = await evaluateActiveRecallAnswer(validPayload);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBeTruthy();
  });

  it('jawaban terlalu pendek → gagal cepat tanpa memanggil AI', async () => {
    const result = await evaluateActiveRecallAnswer({
      ...validPayload,
      answer: 'pendek',
    });
    expect(result.ok).toBe(false);
    expect(chatMock).not.toHaveBeenCalled();
  });

  it('output disanitasi: kontrol aneh dibersihkan & item kosong dibuang', async () => {
    chatMock.mockResolvedValue(
      validAiJson({
        feedback: 'Bagus\u0000\u0007 tetap bersih\u2028\u2029',
        keyPoints: ['  Poin penting  ', 'Poin kedua'],
      })
    );
    const result = await evaluateActiveRecallAnswer(validPayload);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.evaluation.feedback).not.toMatch(/[\u0000-\u0008\u2028\u2029]/);
    expect(result.evaluation.keyPoints).toContain('Poin penting');
    expect(result.evaluation.keyPoints.every((p) => p.trim().length > 0)).toBe(
      true
    );
  });

  it('item array kosong pada output → fail-closed (Zod strict min 1)', async () => {
    chatMock.mockResolvedValue(validAiJson({ keyPoints: [''] }));
    const result = await evaluateActiveRecallAnswer(validPayload);
    expect(result.ok).toBe(false);
  });
});
