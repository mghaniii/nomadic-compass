import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  generateZenQuiz,
  evaluateZenQuizEssay,
  validateGeneratedZenQuiz,
  isEnglishQuiz,
} from './zen-quiz-generator';

const chatMock = vi.hoisted(() => vi.fn());

vi.mock('./gateway', () => ({
  AiGateway: class {
    chat = chatMock;
  },
}));

function validAiQuizResponse() {
  return {
    content: JSON.stringify({
      mcqs: [0, 1, 2].map((idx) => ({
        id: `mcq-${idx + 1}`,
        question: `Manakah prinsip konseptual yang tepat untuk kasus nomor ${idx + 1}?`,
        options: [
          'Penalaran kausal yang terverifikasi secara empiris.',
          'Hafalan statis tanpa pengujian konteks.',
          'Aproksimasi acak tanpa validasi logis.',
          'Asumsi mutlak tanpa observasi.',
        ],
        correctIndex: idx,
        explanation: 'Prinsip kausalitas teruji menjadi dasar pemahaman konseptual.',
      })),
      essay: {
        id: 'essay-1',
        question: 'Jelaskan bagaimana Anda menerapkan konsep tersebut pada kasus nyata?',
        rubric: 'Memuat contoh konkret, mekanisme, dan refleksi singkat.',
        sampleKeyPoints: ['Contoh konkret', 'Refleksi mekanisme'],
      },
    }),
  };
}

describe('Zen Focus Quiz Generator & Evaluator (PRD §7.3)', () => {
  beforeEach(() => {
    chatMock.mockReset();
  });

  it('generates fallback quiz structure with origin=fallback when AI is offline', async () => {
    chatMock.mockResolvedValue({ isGracefulFallback: true, content: '' });

    const quiz = await generateZenQuiz('Arsitektur Event-Driven & Microservices', [
      'Event Bus & Message Broker',
      'Idempotency & Retry Pattern',
    ]);

    expect(quiz.origin).toBe('fallback');
    expect(quiz.mcqs).toHaveLength(3);
    expect(quiz.essay).toBeDefined();
    quiz.mcqs.forEach((mcq) => {
      expect(mcq.question).toBeTruthy();
      expect(mcq.options).toHaveLength(4);
      expect(mcq.correctIndex).toBeGreaterThanOrEqual(0);
      expect(mcq.correctIndex).toBeLessThan(4);
      expect(mcq.explanation).toBeTruthy();
    });
    expect(quiz.essay.question).toContain('Arsitektur Event-Driven');
    expect(validateGeneratedZenQuiz(quiz).valid).toBe(true);
  });

  it('accepts valid AI output and includes bounded adaptive context + learnerId', async () => {
    chatMock.mockResolvedValue(validAiQuizResponse());

    const quiz = await generateZenQuiz(
      'Arsitektur Event-Driven',
      ['Event Bus', 'Idempotency'],
      'Misi',
      {
        learnerId: 'learner-1',
        adaptive: {
          signals: {
            coveredSubtopics: ['Event Bus'],
            criticalMisconception: true,
            sentimentState: 'Stuck',
          },
          focusSubtopics: ['Idempotency'],
        },
      }
    );

    expect(quiz.origin).toBe('ai');
    expect(quiz.mcqs[0].correctIndex).toBe(0);
    const callArg = chatMock.mock.calls[0][0];
    expect(callArg.learnerId).toBe('learner-1');
    const prompt = callArg.messages[1].content as string;
    expect(prompt).toContain('Prioritas subtopik untuk diuji');
    expect(prompt).toContain('Miskonsepsi kritis terdeteksi: YA');
    expect(prompt).not.toContain('dialogue_history');
  });

  it('rejects invalid or English quiz via deterministic quality gate', async () => {
    chatMock.mockResolvedValueOnce({
      content: JSON.stringify({
        mcqs: [],
        essay: { question: 'Apa?', rubric: 'x', sampleKeyPoints: [] },
      }),
    });
    const fallback = await generateZenQuiz('Topik', ['Subtopik']);
    expect(fallback.origin).toBe('fallback');

    const englishQuiz = {
      mcqs: [0, 1, 2].map((idx) => ({
        question: `Which of the following is correct for case ${idx}?`,
        options: ['A', 'B', 'C', 'D'],
        correctIndex: idx,
        explanation: 'According to the principle, this is correct.',
      })),
      essay: {
        question: 'Explain how the concept works in practice.',
        rubric: 'Explain according to the theory.',
        sampleKeyPoints: ['Point'],
      },
    };
    expect(isEnglishQuiz(englishQuiz)).toBe(true);
    expect(validateGeneratedZenQuiz(englishQuiz).valid).toBe(false);
  });

  it('evaluates short essay answers with penalty if answer is too brief', async () => {
    const result = await evaluateZenQuizEssay(
      'Jelaskan perbedaan synchronous dan asynchronous!',
      'Rubrik pemahaman konseptual',
      'pendek'
    );

    expect(result.score).toBeLessThan(0.5);
    expect(result.feedback).toContain('terlalu singkat');
    expect(chatMock).not.toHaveBeenCalled();
  });

  it('fails closed when AI evaluator is unavailable (never grants heuristic pass)', async () => {
    chatMock.mockResolvedValue({ isGracefulFallback: true, content: '' });

    const result = await evaluateZenQuizEssay(
      'Jelaskan mekanisme idempotency pada event-driven architecture!',
      'Rubrik pemahaman dan penanganan duplikasi',
      'Dalam arsitektur event-driven, pengirim pesan tidak menunggu pemrosesan selesai (non-blocking). Komponen berkomunikasi melalui broker pesan terdistribusi dengan memanfaatkan mekanisme idempotency key untuk memastikan duplikasi pesan tidak merusak konsistensi data database.'
    );

    expect(result.score).toBe(0);
    expect(result.evaluationUnavailable).toBe(true);
  });

  it('evaluates comprehensive essay answers properly when AI returns valid JSON', async () => {
    chatMock.mockResolvedValue({
      content: JSON.stringify({
        score: 0.86,
        feedback: 'Analisis idempotency Anda runut dan menghubungkan broker dengan konsistensi data.',
        keyStrengths: ['Menjelaskan non-blocking', 'Mengaitkan idempotency key'],
        suggestions: 'Tambahkan contoh konkret skenario retry.',
      }),
    });

    const comprehensiveAnswer =
      'Dalam arsitektur event-driven, pengirim pesan tidak menunggu pemrosesan selesai (non-blocking). Komponen berkomunikasi melalui broker pesan terdistribusi dengan memanfaatkan mekanisme idempotency key untuk memastikan duplikasi pesan tidak merusak konsistensi data database.';

    const result = await evaluateZenQuizEssay(
      'Jelaskan mekanisme idempotency pada event-driven architecture!',
      'Rubrik pemahaman dan penanganan duplikasi',
      comprehensiveAnswer,
      { learnerId: 'learner-1' }
    );

    expect(result.score).toBeGreaterThanOrEqual(0.7);
    expect(result.feedback).toBeTruthy();
    expect(result.keyStrengths.length).toBeGreaterThan(0);
    expect(result.evaluationUnavailable).toBeUndefined();
    expect(chatMock.mock.calls[0][0].learnerId).toBe('learner-1');
  });

  it('fails closed on malformed AI evaluator output', async () => {
    chatMock.mockResolvedValue({ content: '"score": "sembilan"' });

    const result = await evaluateZenQuizEssay(
      'Pertanyaan esai yang cukup panjang?',
      'Rubrik penilaian yang jelas',
      'Jawaban esai yang cukup panjang untuk melewati batas minimal karakter.'
    );
    expect(result.score).toBe(0);
    expect(result.evaluationUnavailable).toBe(true);
  });
});
