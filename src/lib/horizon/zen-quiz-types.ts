/**
 * Tipe publik Zen Focus Quiz yang aman untuk client.
 *
 * Sengaja tanpa import node:crypto / modul server lain supaya bisa dipakai
 * bersama oleh API route, service server, tool AI, dan komponen modal.
 * Tipe ini TIDAK memuat kunci jawaban, penjelasan, maupun sampleKeyPoints.
 */

export type ZenQuizMode = 'zen' | 'active-recall';

export interface PublicQuizMCQ {
  id: string;
  question: string;
  options: string[];
}

export interface PublicQuizEssay {
  id: string;
  question: string;
  rubric: string;
}

export interface PublicZenQuizAdaptive {
  focusSubtopics: string[];
  coveredSubtopics: string[];
  criticalMisconception: boolean;
  sentimentState: string | null;
}

export interface PublicZenQuiz {
  topicId: string;
  topicTitle: string;
  attemptToken: string;
  /** Mode kuis: 'zen' = 3 MCQ + 1 esai, 'active-recall' = 1 MCQ per subtopik + 5 esai. */
  mode?: ZenQuizMode;
  retentionEstimate: number;
  questions: {
    mcqs: PublicQuizMCQ[];
    /** Array esai: 1 item untuk mode zen, 5 item untuk mode active-recall. */
    essays: PublicQuizEssay[];
  };
  adaptive?: PublicZenQuizAdaptive;
}

/**
 * Review satu soal MCQ — hanya dikirim di response POST setelah learner
 * mengirim jawaban. Tidak pernah ada di GET / data.quiz chat / konteks LLM.
 */
export interface PublicMcqReview {
  itemId: string;
  question: string;
  options: string[];
  /** -1 bila learner tidak memilih jawaban */
  chosenIndex: number;
  correctIndex: number;
  isCorrect: boolean;
  explanation: string;
}

/** Review esai — dikirim hanya di response POST setelah penilaian. */
export interface PublicEssayReview {
  question: string;
  keyPoints: string[];
  feedback: string;
  keyStrengths: string[];
  suggestions: string;
}

export type ZenQuizStartErrorCode =
  | 'INVALID_ARGUMENTS'
  | 'TOPIC_NOT_FOUND'
  | 'TOPIC_ID_REQUIRED'
  | 'QUIZ_BANK_UNAVAILABLE'
  | 'INTERNAL_ERROR';
