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

function validAiQuizResponse(mcqCount: number = 5, essayCount: number = 5, subtopics?: string[]) {
  return {
    content: JSON.stringify({
      mcqs: Array.from({ length: mcqCount }, (_, idx) => ({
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
        ...(subtopics ? { subtopic: subtopics[idx % subtopics.length] } : {}),
      })),
      essays: Array.from({ length: essayCount }, (_, idx) => ({
        id: `essay-${idx + 1}`,
        question: `Jelaskan bagaimana Anda menerapkan konsep tersebut pada kasus nyata ${idx + 1}?`,
        rubric: 'Memuat contoh konkret, mekanisme, dan refleksi singkat.',
        sampleKeyPoints: ['Contoh konkret', 'Refleksi mekanisme'],
      })),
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
    expect(quiz.essays).toBeDefined();
    expect(quiz.essays).toHaveLength(1);
    quiz.mcqs.forEach((mcq) => {
      expect(mcq.question).toBeTruthy();
      expect(mcq.options).toHaveLength(4);
      expect(mcq.correctIndex).toBeGreaterThanOrEqual(0);
      expect(mcq.correctIndex).toBeLessThan(4);
      expect(mcq.explanation).toBeTruthy();
    });
    expect(quiz.essays[0].question).toContain('Arsitektur Event-Driven');
    expect(validateGeneratedZenQuiz(quiz, { expectedEssayCount: 1 }).valid).toBe(true);
  });

  it('accepts valid AI output and includes bounded adaptive context + learnerId', async () => {
    chatMock.mockResolvedValue(validAiQuizResponse(2, 5, ['Event Bus', 'Idempotency']));

    const quiz = await generateZenQuiz(
      'Arsitektur Event-Driven',
      ['Event Bus', 'Idempotency'],
      'Misi',
      {
        learnerId: 'learner-1',
        targetSubtopics: ['Event Bus', 'Idempotency'],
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

  it('mode zen: meneruskan budgetMs sebagai timeoutMs (bukan 4 detik) dengan policy auto-escalate', async () => {
    chatMock.mockResolvedValue(validAiQuizResponse(3, 1));

    const quiz = await generateZenQuiz(
      'Arsitektur Event-Driven',
      ['Event Bus', 'Idempotency'],
      'Misi',
      { budgetMs: 20_000 }
    );

    expect(quiz.origin).toBe('ai');
    const callArg = chatMock.mock.calls[0][0];
    expect(callArg.timeoutMs).toBe(20_000);
    expect(callArg.providerPolicy).toEqual({
      freellmapi: { mode: 'auto-escalate' },
    });
  });

  it('mode zen: clamp budgetMs ke rentang 4-22 detik', async () => {
    chatMock.mockResolvedValue(validAiQuizResponse(3, 1));

    await generateZenQuiz('Topik', ['Sub'], 'Misi', { budgetMs: 1_000 });
    expect(chatMock.mock.calls[0][0].timeoutMs).toBe(4_000);

    await generateZenQuiz('Topik', ['Sub'], 'Misi', { budgetMs: 30_000 });
    expect(chatMock.mock.calls[1][0].timeoutMs).toBe(22_000);

    await generateZenQuiz('Topik', ['Sub'], 'Misi');
    expect(chatMock.mock.calls[2][0].timeoutMs).toBe(22_000);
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
    expect(chatMock.mock.calls[0][0].providerPolicy).toEqual({
      freellmapi: { mode: 'auto-escalate' },
    });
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

  it('mode active-recall: targetSubtopics 5 menghasilkan prompt TEPAT 5 MCQ dan meloloskan output 1 MCQ/subtopik', async () => {
    const targets = [
      'Konsep Dasar',
      'State Hook',
      'Effect Hook',
      'Context API',
      'Optimasi Render',
    ];
    chatMock.mockResolvedValue({
      content: JSON.stringify({
        mcqs: targets.map((subtopic, idx) => ({
          id: `mcq-${idx + 1}`,
          question: `Manakah penerapan yang paling tepat untuk subtopik ${subtopic} pada kasus nomor ${idx + 1}?`,
          options: [
            `Penerapan prinsip ${subtopic} secara terukur dan terverifikasi.`,
            'Hafalan statis tanpa pengujian konteks.',
            'Aproksimasi acak tanpa validasi logis.',
            'Asumsi mutlak tanpa observasi.',
          ],
          correctIndex: idx % 4,
          explanation: `Penjelasan mendalam mengapa penerapan ${subtopic} tersebut benar.`,
          subtopic,
        })),
        essays: targets.map((_, idx) => ({
          id: `essay-${idx + 1}`,
          question: `Jelaskan bagaimana Anda mensintesiskan ${targets.length} subtopik tersebut pada kasus nyata?`,
          rubric: 'Memuat contoh konkret, mekanisme, dan refleksi singkat.',
          sampleKeyPoints: ['Contoh konkret', 'Refleksi mekanisme'],
          subtopic: targets[0],
        })),
      }),
    });

    const quiz = await generateZenQuiz('React Dasar', targets, 'Misi', {
      targetSubtopics: targets,
    });

    // AI output should pass validation with 5 MCQs + 5 essays
    expect(quiz.mcqs).toHaveLength(5);
    expect(quiz.mcqs.map((m) => m.subtopic)).toEqual(targets);
    expect(quiz.essays).toHaveLength(5);
    const prompt = chatMock.mock.calls[0][0].messages[1].content as string;
    expect(prompt).toContain('TEPAT 5 soal Pilihan Ganda');
    expect(prompt).toContain('Optimasi Render');
    expect(validateGeneratedZenQuiz(quiz, {
      allowedSubtopics: targets,
      expectedMcqCount: 5,
      expectedEssayCount: 5,
      requireEachSubtopic: true,
    }).valid).toBe(true);
  });

  it('mode active-recall: output AI kurang dari N subtopik ditolak → fallback N MCQ + 1 esai', async () => {
    const targets = ['Sub A', 'Sub B', 'Sub C', 'Sub D', 'Sub E'];
    chatMock.mockResolvedValue(validAiQuizResponse(1, 1));

    const quiz = await generateZenQuiz('Topik', targets, 'Misi', {
      targetSubtopics: targets,
    });

    expect(quiz.origin).toBe('fallback');
    expect(quiz.mcqs).toHaveLength(5);
    expect(quiz.mcqs.map((m) => m.subtopic)).toEqual(targets);
    expect(
      validateGeneratedZenQuiz(quiz, {
        allowedSubtopics: targets,
        expectedMcqCount: 5,
        expectedEssayCount: 5,
        requireEachSubtopic: true,
      }).valid
    ).toBe(true);
  });

  it('mode active-recall scope topic (belum ada subtopik beres) → prompt 3 MCQ + 1 esai umum topik tanpa tag subtopik', async () => {
    chatMock.mockResolvedValue(validAiQuizResponse(3, 1));

    const quiz = await generateZenQuiz('React Dasar', ['Sub A', 'Sub B'], 'Misi', {
      scope: 'topic',
    });

    expect(quiz.origin).toBe('ai');
    expect(quiz.mcqs).toHaveLength(3);
    expect(quiz.essays).toHaveLength(1);
    quiz.mcqs.forEach((m) => expect(m.subtopic).toBeUndefined());
    quiz.essays.forEach((e) => expect(e.subtopic).toBeUndefined());
    const prompt = chatMock.mock.calls[0][0].messages[1].content as string;
    expect(prompt).toContain('TEPAT 3 soal Pilihan Ganda');
    expect(prompt).toContain('belum ada area materi yang dinyatakan beres');
    expect(prompt).toContain('JANGAN mengisi field "subtopic"');
    expect(prompt).not.toContain('Optimasi Render');
    expect(
      validateGeneratedZenQuiz(quiz, {
        allowedSubtopics: [],
        expectedMcqCount: 3,
        expectedEssayCount: 1,
      }).valid
    ).toBe(true);
  });

  it('validateGeneratedZenQuiz menolak bila satu subtopik tidak terwakili', () => {
    const target = ['Sub A', 'Sub B'];
    const quiz = {
      mcqs: [
        {
          question: 'Pertanyaan valid pertama untuk subtopik A?',
          options: ['A1', 'B1', 'C1', 'D1'],
          correctIndex: 0,
          explanation: 'Penjelasan valid.',
          subtopic: 'Sub A',
        },
        {
          question: 'Pertanyaan valid kedua untuk subtopik A?',
          options: ['A2', 'B2', 'C2', 'D2'],
          correctIndex: 1,
          explanation: 'Penjelasan valid.',
          subtopic: 'Sub A',
        },
      ],
      essay: {
        question: 'Pertanyaan esai yang cukup panjang untuk validasi?',
        rubric: 'Rubrik penilaian yang jelas.',
        sampleKeyPoints: ['Poin kunci'],
        subtopic: 'Sub A',
      },
    };
    const result = validateGeneratedZenQuiz(quiz, {
      allowedSubtopics: target,
      expectedMcqCount: 2,
      requireEachSubtopic: true,
    });
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes('Sub B'))).toBe(true);
  });
});
