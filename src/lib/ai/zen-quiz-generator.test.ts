import { describe, it, expect, vi } from 'vitest';
import { generateZenQuiz, evaluateZenQuizEssay } from './zen-quiz-generator';

describe('Zen Focus Quiz Generator & Evaluator (PRD §7.3)', () => {
  it('generates fallback quiz structure with 3 MCQs and 1 Essay when AI is offline', async () => {
    const quiz = await generateZenQuiz('Arsitektur Event-Driven & Microservices', [
      'Event Bus & Message Broker',
      'Idempotency & Retry Pattern',
    ]);

    expect(quiz).toBeDefined();
    expect(quiz.mcqs).toHaveLength(3);
    expect(quiz.essay).toBeDefined();

    // Check MCQ structure
    quiz.mcqs.forEach((mcq, idx) => {
      expect(mcq.question).toBeTruthy();
      expect(mcq.options).toHaveLength(4);
      expect(mcq.correctIndex).toBeGreaterThanOrEqual(0);
      expect(mcq.correctIndex).toBeLessThan(4);
      expect(mcq.explanation).toBeTruthy();
    });

    // Check Essay structure
    expect(quiz.essay.question).toContain('Arsitektur Event-Driven');
    expect(quiz.essay.rubric).toBeTruthy();
    expect(Array.isArray(quiz.essay.sampleKeyPoints)).toBe(true);
  });

  it('evaluates short essay answers with penalty if answer is too brief', async () => {
    const result = await evaluateZenQuizEssay(
      'Jelaskan perbedaan synchronous dan asynchronous!',
      'Rubrik pemahaman konseptual',
      'pendek'
    );

    expect(result.score).toBeLessThan(0.5);
    expect(result.feedback).toContain('terlalu singkat');
  });

  it('evaluates comprehensive essay answers properly', async () => {
    const comprehensiveAnswer =
      'Dalam arsitektur event-driven, pengirim pesan tidak menunggu pemrosesan selesai (non-blocking). Komponen berkomunikasi melalui broker pesan terdistribusi dengan memanfaatkan mekanisme idempotency key untuk memastikan duplikasi pesan tidak merusak konsistensi data database.';

    const result = await evaluateZenQuizEssay(
      'Jelaskan mekanisme idempotency pada event-driven architecture!',
      'Rubrik pemahaman dan penanganan duplikasi',
      comprehensiveAnswer
    );

    expect(result.score).toBeGreaterThanOrEqual(0.6);
    expect(result.feedback).toBeTruthy();
    expect(result.keyStrengths.length).toBeGreaterThan(0);
  });
});
