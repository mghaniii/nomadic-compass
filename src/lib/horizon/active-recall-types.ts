/**
 * Tipe publik Active Recall per subtopik — aman untuk client.
 *
 * Sengaja tanpa import node:crypto / modul server supaya bisa dipakai
 * bersama oleh API route, service server, dan komponen modal.
 * Tipe ini TIDAK memuat rubric, sampleKeyPoints, correctIndex, atau kunci lain.
 */

export type ActiveRecallStatusCategory = 'preserved' | 'fading' | 'memory_fog';

export type ActiveRecallLastSource = 'zen_quiz' | 'active_recall';

export interface ActiveRecallCardPublic {
  id: string;
  subtopic: string;
  prompt: string;
  retentionPercent: number;
  retention: number;
  stabilityHours: number;
  status: 'mastered' | 'fog';
  statusCategory: ActiveRecallStatusCategory;
  isPreserved: boolean;
  isDue: boolean;
  lastReviewedAt: string | null;
  nextReviewAt: string | null;
  /** Sumber pembaruan terakhir kartu (kuis Zen Focus atau quick Active Recall). */
  lastReviewSource?: ActiveRecallLastSource | null;
}

export interface ActiveRecallCounts {
  total: number;
  preserved: number;
  fading: number;
  due: number;
}

export interface ActiveRecallCardListResponse {
  success: true;
  topicId: string | null;
  topicTitle?: string | null;
  cards: ActiveRecallCardPublic[];
  counts: ActiveRecallCounts;
}

export interface ActiveRecallEvaluation {
  score: number;
  feedback: string;
  keyStrengths: string[];
  suggestions: string;
  keyPoints: string[];
}

export interface ActiveRecallReviewResponse {
  success: true;
  card: ActiveRecallCardPublic;
  evaluation: ActiveRecallEvaluation;
}

/** Ringkasan perubahan kartu subtopik setelah submit kuis Zen Focus. */
export interface SubtopicQuizUpdate {
  subtopic: string;
  score: number;
  retention: number;
  retentionPercent: number;
  stabilityHours: number;
  status: 'mastered' | 'fog';
  statusCategory: ActiveRecallStatusCategory;
  nextReviewAt: string | null;
}
