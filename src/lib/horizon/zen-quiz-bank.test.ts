import { describe, it, expect } from 'vitest';
import {
  hashQuizItem,
  parseEssayRubric,
  parseMcqRubric,
  serializeEssayRubric,
  serializeMcqRubric,
} from './zen-quiz-bank';

describe('Zen quiz bank rubric helpers', () => {
  it('serializes and parses MCQ rubric with server-side answer key', () => {
    const raw = serializeMcqRubric(
      {
        id: 'm1',
        question: 'Pertanyaan contoh yang cukup panjang?',
        options: ['A', 'B', 'C', 'D'],
        correctIndex: 2,
        explanation: 'Penjelasan konsep.',
      },
      { subtopic: 'Subtopik A', origin: 'ai' }
    );
    const parsed = parseMcqRubric(raw);
    expect(parsed).not.toBeNull();
    expect(parsed?.correctIndex).toBe(2);
    expect(parsed?.subtopic).toBe('Subtopik A');
    expect(parsed?.origin).toBe('ai');
  });

  it('rejects malformed rubric payloads', () => {
    expect(parseMcqRubric('bukan json')).toBeNull();
    expect(
      parseMcqRubric(
        JSON.stringify({ itemType: 'mcq', options: ['A', 'B'], correctIndex: 0 })
      )
    ).toBeNull();
    expect(parseEssayRubric(JSON.stringify({ itemType: 'essay' }))).toBeNull();
  });

  it('serializes essay rubric and hashes normalized questions stably', () => {
    const raw = serializeEssayRubric(
      {
        id: 'e1',
        question: 'Pertanyaan esai?',
        rubric: 'Rubrik esai.',
        sampleKeyPoints: ['Poin satu'],
      },
      { origin: 'fallback' }
    );
    const parsed = parseEssayRubric(raw);
    expect(parsed?.origin).toBe('fallback');
    expect(parsed?.sampleKeyPoints).toEqual(['Poin satu']);

    expect(hashQuizItem('mcq', '  Apa   Itu? ')).toBe(
      hashQuizItem('mcq', 'apa itu?')
    );
    expect(hashQuizItem('mcq', 'apa itu?')).not.toBe(
      hashQuizItem('essay', 'apa itu?')
    );
  });
});
