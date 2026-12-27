import { describe, it, expect } from 'vitest';
import {
  ACTIVE_RECALL_CONFIG,
  calculateEbbinghausRetention,
  calculateNextReviewAt,
  calculateNextReviewDelayHours,
  calculateNextStability,
} from './ebbinghaus';

describe('Ebbinghaus Decay Engine (PRD §4.6 Heuristic)', () => {
  const ONE_HOUR_MS = 60 * 60 * 1000;

  it('calculates 100% retention immediately at elapsed = 0', () => {
    const now = Date.now();
    const result = calculateEbbinghausRetention({
      lastReviewedAt: new Date(now).toISOString(),
      stabilityHours: 24,
      baseRetention: 1.0,
      referenceNowMs: now,
    });

    expect(result.retention).toBe(1.0);
    expect(result.retentionPercent).toBe(100);
    expect(result.isPreserved).toBe(true);
    expect(result.isMemoryFog).toBe(false);
  });

  it('correctly calculates exponential decay after 24 hours with 24h stability (e^-1 ≈ 0.3679)', () => {
    const now = Date.now();
    const result = calculateEbbinghausRetention({
      lastReviewedAt: new Date(now - 24 * ONE_HOUR_MS).toISOString(),
      stabilityHours: 24,
      baseRetention: 1.0,
      referenceNowMs: now,
    });

    // R = e^(-24 / 24) = e^(-1) ≈ 0.3679
    expect(result.retention).toBeCloseTo(0.3679, 2);
    expect(result.retentionPercent).toBe(37);
    expect(result.isPreserved).toBe(false);
    expect(result.isMemoryFog).toBe(true); // < 0.60
  });

  it('keeps high retention within first 8 hours after 72h mastered review', () => {
    const now = Date.now();
    const result = calculateEbbinghausRetention({
      lastReviewedAt: new Date(now - 8 * ONE_HOUR_MS).toISOString(),
      stabilityHours: 72,
      baseRetention: 1.0,
      referenceNowMs: now,
    });

    // R = e^(-8 / 72) = e^(-0.1111) ≈ 0.8948
    expect(result.retention).toBeGreaterThan(0.85);
    expect(result.isPreserved).toBe(true);
    expect(result.isMemoryFog).toBe(false);
  });

  it('triggers memory fog when retention drops below 60% (PRD §4.6)', () => {
    const now = Date.now();
    // With 72h stability, 60% occurs around -36.7 hours: e^(-37/72) ≈ 0.598
    const result = calculateEbbinghausRetention({
      lastReviewedAt: new Date(now - 38 * ONE_HOUR_MS).toISOString(),
      stabilityHours: 72,
      baseRetention: 1.0,
      referenceNowMs: now,
    });

    expect(result.retention).toBeLessThan(0.60);
    expect(result.isMemoryFog).toBe(true);
    expect(result.isPreserved).toBe(false);
  });

  it('enforces minimum retention floor (never drops to 0)', () => {
    const now = Date.now();
    // 100 days elapsed (2400 hours)
    const result = calculateEbbinghausRetention({
      lastReviewedAt: new Date(now - 2400 * ONE_HOUR_MS).toISOString(),
      stabilityHours: 24,
      baseRetention: 1.0,
      referenceNowMs: now,
    });

    expect(result.retention).toBe(ACTIVE_RECALL_CONFIG.MIN_RETENTION_FLOOR);
    expect(result.retentionPercent).toBe(5);
    expect(result.isMemoryFog).toBe(true);
  });

  it('calculates next stability with multiplier 2.2x on successive passes', () => {
    // 1. First pass promotion: 24 -> 72
    const firstPass = calculateNextStability(24, 0.85, true);
    expect(firstPass).toBe(72);

    // 2. Successive pass: 72 * 2.2 = 158.4
    const secondPass = calculateNextStability(72, 0.90, false);
    expect(secondPass).toBe(158.4);

    // 3. Failure drops stability with penalty
    const failedReview = calculateNextStability(158.4, 0.45, false);
    expect(failedReview).toBeLessThan(158.4);
    expect(failedReview).toBeGreaterThanOrEqual(ACTIVE_RECALL_CONFIG.DEFAULT_STABILITY_HOURS);
  });

  it('calculates next review delay at the 70% preserved threshold (D9)', () => {
    // t = S * ln(1/0.70): 72h -> ~25.68 jam; 158.4h -> ~56.5 jam
    expect(calculateNextReviewDelayHours(72)).toBeCloseTo(
      72 * Math.log(1 / ACTIVE_RECALL_CONFIG.PRESERVED_THRESHOLD),
      1
    );
    expect(calculateNextReviewDelayHours(72)).toBeGreaterThan(25);
    expect(calculateNextReviewDelayHours(72)).toBeLessThan(26);
    expect(calculateNextReviewDelayHours(158.4)).toBeCloseTo(
      158.4 * Math.log(1 / ACTIVE_RECALL_CONFIG.PRESERVED_THRESHOLD),
      1
    );
  });

  it('enforces minimum 1 hour delay for tiny/invalid stability values', () => {
    expect(calculateNextReviewDelayHours(0.1)).toBe(1);
    expect(calculateNextReviewDelayHours(null)).toBe(
      calculateNextReviewDelayHours(ACTIVE_RECALL_CONFIG.DEFAULT_STABILITY_HOURS)
    );
  });

  it('returns nextReviewAt as a future ISO timestamp derived from stability', () => {
    const nowMs = Date.now();
    const iso = calculateNextReviewAt(72, nowMs);
    const parsed = new Date(iso);
    expect(parsed.getTime()).toBeGreaterThan(nowMs);
    const deltaHours = (parsed.getTime() - nowMs) / (1000 * 60 * 60);
    expect(deltaHours).toBeCloseTo(
      calculateNextReviewDelayHours(72),
      1
    );
  });

  it('sanity: at nextReviewAt the predicted retention touches the preserved threshold', () => {
    const stability = 72;
    const delayHours = calculateNextReviewDelayHours(stability);
    const atSchedule = calculateEbbinghausRetention({
      lastReviewedAt: new Date(Date.now() - delayHours * ONE_HOUR_MS).toISOString(),
      stabilityHours: stability,
      baseRetention: 1.0,
    });
    // Retensi tepat di sekitar ambang 70% (±1 poin persen).
    expect(atSchedule.retentionPercent).toBeGreaterThanOrEqual(69);
    expect(atSchedule.retentionPercent).toBeLessThanOrEqual(71);
  });
});
