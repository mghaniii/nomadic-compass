import { describe, it, expect, vi } from 'vitest';
import { evaluateHermesEthicalDecision } from './hermes-circadian-evaluator';

describe('Hermes Circadian Ethical Evaluator', () => {
  it('allows immediate dispatch when within active hours and mind is fresh', async () => {
    // 14:00 WIB (UTC 07:00)
    const activeDate = new Date('2026-09-16T07:00:00.000Z');

    const decision = await evaluateHermesEthicalDecision({
      topicTitle: 'JavaScript Dasar',
      screenTimeMinutes: 45,
      frictionState: 'Tenang',
      targetDate: activeDate,
      learnerProfile: {
        timezone: 'Asia/Jakarta',
        dndStartTime: '22:00:00',
        activeStartTime: '07:00:00',
      },
    });

    expect(decision.shouldHold).toBe(false);
    expect(decision.status).toBe('active');
  });

  it('holds dispatch gracefully and produces ethical advice when in quiet hours', async () => {
    const decision = await evaluateHermesEthicalDecision({
      topicTitle: 'Next.js App Router',
      screenTimeMinutes: 130,
      frictionState: 'Lelah',
      learnerProfile: {
        timezone: 'Asia/Jakarta',
        dndStartTime: '22:00:00',
        activeStartTime: '07:00:00',
      },
    });

    expect(decision.shouldHold).toBe(true);
    expect(decision.ethicalReasoning).toBeDefined();
    expect(decision.restRecommendation).toBeDefined();
    expect(decision.actionAdvice).toBeDefined();
  });
});
