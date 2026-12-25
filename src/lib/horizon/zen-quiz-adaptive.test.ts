import { describe, it, expect } from 'vitest';
import {
  extractAdaptiveSignals,
  rankFocusSubtopics,
  buildAdaptivePromptBlock,
} from './zen-quiz-adaptive';

describe('Zen Quiz adaptive signals', () => {
  it('extracts structured conversation signals without raw dialogue', () => {
    const signals = extractAdaptiveSignals(
      {
        covered_subtopics: ['Event Loop', '<script>alert(1)</script>', 'Event Loop'],
        sentiment: { state: 'Stuck', calm_score: 40 },
        dialogue_history: [{ role: 'learner', text: 'rahasia panjang' }],
      },
      { critical_misconception: true }
    );

    expect(signals.coveredSubtopics).toEqual(['Event Loop', 'script alert(1) /script']);
    expect(signals.criticalMisconception).toBe(true);
    expect(signals.sentimentState).toBe('Stuck');
    expect(JSON.stringify(signals)).not.toContain('rahasia panjang');
  });

  it('prioritizes uncovered and low-retention subtopics', () => {
    const ranked = rankFocusSubtopics({
      subtopics: ['Alpha', 'Beta', 'Gamma'],
      signals: {
        coveredSubtopics: ['Alpha'],
        criticalMisconception: false,
        sentimentState: null,
      },
      retentionBySubtopic: { alpha: 0.95, beta: 0.3 },
    });

    expect(ranked[0]).toBe('Beta');
    expect(ranked[1]).toBe('Gamma');
    expect(ranked[2]).toBe('Alpha');
  });

  it('builds bounded prompt block with clean labels', () => {
    const block = buildAdaptivePromptBlock({
      topicTitle: 'Topik <b>X</b>',
      subtopics: ['Satu', 'Dua'],
      signals: {
        coveredSubtopics: ['Satu'],
        criticalMisconception: true,
        sentimentState: 'Overwhelmed',
      },
      focusSubtopics: ['Dua'],
    });

    expect(block).toContain('Miskonsepsi kritis terdeteksi: YA');
    expect(block).toContain('Kondisi belajar terakhir: Overwhelmed');
    expect(block).not.toContain('<b>');
  });
});
