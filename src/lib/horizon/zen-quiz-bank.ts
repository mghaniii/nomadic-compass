import { createHash } from 'node:crypto';
import type { ZenQuizMCQ, ZenQuizEssay } from '@/lib/ai/zen-quiz-generator';

export interface McqBankRubric {
  itemType: 'mcq';
  options: string[];
  correctIndex: number;
  explanation: string;
  subtopic?: string | null;
  origin?: 'ai' | 'fallback';
  version?: number;
}

export interface EssayBankRubric {
  itemType: 'essay';
  rubric: string;
  sampleKeyPoints: string[];
  subtopic?: string | null;
  origin?: 'ai' | 'fallback';
  version?: number;
}

export function hashQuizItem(itemType: 'mcq' | 'essay', question: string): string {
  const normalized = question.replace(/\s+/g, ' ').trim().toLowerCase();
  return createHash('sha256').update(`${itemType}:${normalized}`).digest('hex');
}

export function serializeMcqRubric(
  mcq: ZenQuizMCQ,
  meta: { subtopic?: string | null; origin?: 'ai' | 'fallback' } = {}
): string {
  const rubric: McqBankRubric = {
    itemType: 'mcq',
    options: mcq.options,
    correctIndex: mcq.correctIndex,
    explanation: mcq.explanation,
    subtopic: meta.subtopic ?? null,
    origin: meta.origin ?? 'ai',
    version: 1,
  };
  return JSON.stringify(rubric);
}

export function serializeEssayRubric(
  essay: ZenQuizEssay,
  meta: { subtopic?: string | null; origin?: 'ai' | 'fallback' } = {}
): string {
  const rubric: EssayBankRubric = {
    itemType: 'essay',
    rubric: essay.rubric,
    sampleKeyPoints: essay.sampleKeyPoints,
    subtopic: meta.subtopic ?? null,
    origin: meta.origin ?? 'ai',
    version: 1,
  };
  return JSON.stringify(rubric);
}

export function parseMcqRubric(raw: unknown): McqBankRubric | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<McqBankRubric> | null;
    if (!parsed || parsed.itemType !== 'mcq') return null;
    if (!Array.isArray(parsed.options) || parsed.options.length !== 4) return null;
    if (!parsed.options.every((o) => typeof o === 'string' && o.trim().length > 0)) return null;
    if (
      typeof parsed.correctIndex !== 'number' ||
      !Number.isInteger(parsed.correctIndex) ||
      parsed.correctIndex < 0 ||
      parsed.correctIndex > 3
    ) {
      return null;
    }
    if (typeof parsed.explanation !== 'string' || !parsed.explanation.trim()) return null;
    return {
      itemType: 'mcq',
      options: parsed.options as string[],
      correctIndex: parsed.correctIndex,
      explanation: parsed.explanation,
      subtopic: typeof parsed.subtopic === 'string' ? parsed.subtopic : null,
      origin: parsed.origin === 'fallback' ? 'fallback' : 'ai',
      version: typeof parsed.version === 'number' ? parsed.version : 1,
    };
  } catch {
    return null;
  }
}

export function parseEssayRubric(raw: unknown): EssayBankRubric | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<EssayBankRubric> | null;
    if (!parsed || parsed.itemType !== 'essay') return null;
    if (typeof parsed.rubric !== 'string' || !parsed.rubric.trim()) return null;
    const keyPoints = Array.isArray(parsed.sampleKeyPoints)
      ? parsed.sampleKeyPoints.filter((p): p is string => typeof p === 'string')
      : [];
    return {
      itemType: 'essay',
      rubric: parsed.rubric,
      sampleKeyPoints: keyPoints,
      subtopic: typeof parsed.subtopic === 'string' ? parsed.subtopic : null,
      origin: parsed.origin === 'fallback' ? 'fallback' : 'ai',
      version: typeof parsed.version === 'number' ? parsed.version : 1,
    };
  } catch {
    return null;
  }
}
