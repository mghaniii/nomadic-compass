import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { AiResponse } from '@/lib/ai/types';
import {
  classifyIntent,
  hasQuizKeyword,
  isZenQuizIntentMessage,
} from './zen-quiz-intent';

const chatMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/ai/gateway', () => ({
  aiGateway: {
    chat: chatMock,
  },
}));

function mockIntentResponse(intent: 'quiz' | 'chat', confidence: number, reason = 'alasan') {
  chatMock.mockResolvedValue({
    content: JSON.stringify({ intent, confidence, reason }),
    provider: 'groq',
    model: 'test',
    latencyMs: 10,
    isQuotaExceeded: false,
    isGracefulFallback: false,
  } as AiResponse);
}

describe('zen-quiz-intent', () => {
  beforeEach(() => {
    chatMock.mockReset();
  });

  describe('hasQuizKeyword', () => {
    it('mengembalikan true untuk pesan yang mengandung kata kunci kuis', () => {
      expect(hasQuizKeyword('buatkan saya kuis')).toBe(true);
      expect(hasQuizKeyword('uji pemahaman saya')).toBe(true);
      expect(hasQuizKeyword('zen focus')).toBe(true);
    });

    it('mengembalikan false untuk pesan tanpa kata kunci kuis', () => {
      expect(hasQuizKeyword('buatkan saya makan siang')).toBe(false);
      expect(hasQuizKeyword('apa kabar?')).toBe(false);
      expect(hasQuizKeyword('')).toBe(false);
    });
  });

  describe('isZenQuizIntentMessage', () => {
    it('backward compatible dengan deteksi keyword mentah', () => {
      expect(isZenQuizIntentMessage('kuis')).toBe(true);
      expect(isZenQuizIntentMessage('bagaimana cara membuat kuis?')).toBe(true);
      expect(isZenQuizIntentMessage('buatkan saya makan siang')).toBe(false);
    });
  });

  describe('classifyIntent', () => {
    it('mengembalikan chat secepatnya bila tidak ada kata kunci (tanpa panggil LLM)', async () => {
      const result = await classifyIntent('buatkan saya makan siang');

      expect(result.intent).toBe('chat');
      expect(result.confidence).toBe(1.0);
      expect(chatMock).not.toHaveBeenCalled();
    });

    it('klasifikasi "buatkan saya kuis" sebagai quiz dengan confidence tinggi', async () => {
      mockIntentResponse('quiz', 0.95, 'pembelajar meminta kuis');

      const result = await classifyIntent('buatkan saya kuis', { learnerId: 'learner-1' });

      expect(result.intent).toBe('quiz');
      expect(result.confidence).toBe(0.95);
      expect(chatMock).toHaveBeenCalledTimes(1);
    });

    it('klasifikasi "bagaimana cara membuat kuis yang bagus?" sebagai chat (bukan quiz)', async () => {
      mockIntentResponse('chat', 0.9, 'hanya membicarakan kuis, tidak meminta');

      const result = await classifyIntent('bagaimana cara membuat kuis yang bagus?');

      expect(result.intent).toBe('chat');
      expect(result.confidence).toBe(0.9);
    });

    it('menurunkan intent menjadi chat bila confidence di bawah threshold', async () => {
      mockIntentResponse('quiz', 0.5, 'ambigu');

      const result = await classifyIntent('kuis');

      expect(result.intent).toBe('chat');
      expect(result.confidence).toBe(0.5);
      expect(result.reason).toContain('di bawah threshold');
    });

    it('fallback ke quiz bila LLM tidak tersedia (graceful fallback)', async () => {
      chatMock.mockResolvedValue({
        isGracefulFallback: true,
        content: '',
        provider: 'groq',
        model: 'test',
        latencyMs: 10,
      } as AiResponse);

      const result = await classifyIntent('buatkan kuis');

      expect(result.intent).toBe('quiz');
      expect(result.confidence).toBe(0.6);
      expect(result.reason).toContain('fallback');
    });

    it('fallback ke quiz bila LLM mengembalikan konten yang tidak bisa diparse', async () => {
      chatMock.mockResolvedValue({
        content: 'bukan json',
        provider: 'groq',
        model: 'test',
        latencyMs: 10,
        isQuotaExceeded: false,
        isGracefulFallback: false,
      } as AiResponse);

      const result = await classifyIntent('uji pemahaman');

      expect(result.intent).toBe('quiz');
      expect(result.reason).toContain('fallback');
    });
  });
});
