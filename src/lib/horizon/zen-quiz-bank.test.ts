import { describe, it, expect } from 'vitest';
import {
  canonicalizeSubtopic,
  hashQuizItem,
  hashSubtopicCard,
  normalizeSubtopicKey,
  normalizeSubtopicLabel,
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
    // Scope memisahkan hash bank Active Recall dari bank Zen/legacy tanpa
    // mengubah hash default (kompatibel dengan baris existing).
    expect(hashQuizItem('mcq', 'apa itu?', 'active-recall')).not.toBe(
      hashQuizItem('mcq', 'apa itu?')
    );
    expect(hashQuizItem('mcq', 'apa itu?', 'active-recall')).toBe(
      hashQuizItem('mcq', '  APA   ITU? ', 'active-recall')
    );
  });
});

describe('Subtopic card helpers (Active Recall per subtopik)', () => {
  it('hashSubtopicCard stabil terhadap kapitalisasi & spasi, beda dari hash soal', () => {
    expect(hashSubtopicCard('State & Hooks')).toBe(
      hashSubtopicCard('  state   &  hooks ')
    );
    expect(hashSubtopicCard('State')).not.toBe(hashQuizItem('mcq', 'State'));
    expect(hashSubtopicCard('A')).not.toBe(hashSubtopicCard('B'));
  });

  it('normalizeSubtopicLabel merapatkan spasi, key memakai lowercase', () => {
    expect(normalizeSubtopicLabel('  Konsolidasi   Memori  ')).toBe(
      'Konsolidasi Memori'
    );
    expect(normalizeSubtopicKey('  Konsolidasi   Memori  ')).toBe(
      'konsolidasi memori'
    );
    expect(normalizeSubtopicKey('ABC')).toBe('abc');
  });

  it('canonicalizeSubtopic hanya menerima kecocokan persis dengan daftar resmi', () => {
    const allowed = ['State & useState hook', 'Hooks'];
    expect(canonicalizeSubtopic('  state & USESTATE hook ', allowed)).toBe(
      'State & useState hook'
    );
    // Kandidat karangan / tidak ada di daftar → null (jangan dilekatkan).
    expect(canonicalizeSubtopic('Redux', allowed)).toBeNull();
    expect(canonicalizeSubtopic('', allowed)).toBeNull();
    expect(canonicalizeSubtopic(null, allowed)).toBeNull();
    expect(canonicalizeSubtopic('State', null)).toBeNull();
  });
});
