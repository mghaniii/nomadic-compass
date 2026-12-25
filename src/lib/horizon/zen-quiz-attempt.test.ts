import { describe, it, expect } from 'vitest';
import {
  createZenQuizAttemptToken,
  verifyZenQuizAttemptToken,
} from './zen-quiz-attempt';

describe('Zen quiz attempt token', () => {
  const secret = 'test-secret-123';
  const base = {
    attemptId: '11111111-1111-4111-8111-111111111111',
    learnerId: '22222222-2222-4222-8222-222222222222',
    topicId: '33333333-3333-4333-8333-333333333333',
    itemIds: ['a', 'b', 'c', 'd'],
  };

  it('round-trips a valid signed token', () => {
    const token = createZenQuizAttemptToken(base, { secret, nowMs: 1_000 });
    const verified = verifyZenQuizAttemptToken(token, { secret, nowMs: 2_000 });
    expect(verified).not.toBeNull();
    expect(verified?.attemptId).toBe(base.attemptId);
    expect(verified?.itemIds).toEqual(base.itemIds);
  });

  it('rejects tampered payload or signature', () => {
    const token = createZenQuizAttemptToken(base, { secret, nowMs: 1_000 });
    const parts = token.split('.');
    parts[1] = Buffer.from(
      JSON.stringify({ ...base, itemIds: ['x'] }),
      'utf8'
    ).toString('base64url');
    expect(verifyZenQuizAttemptToken(parts.join('.'), { secret, nowMs: 2_000 })).toBeNull();
    expect(verifyZenQuizAttemptToken(`${token}x`, { secret, nowMs: 2_000 })).toBeNull();
  });

  it('rejects expired tokens and wrong secret', () => {
    const token = createZenQuizAttemptToken(
      { ...base, ttlMs: 500 },
      { secret, nowMs: 1_000 }
    );
    expect(verifyZenQuizAttemptToken(token, { secret, nowMs: 1_600 })).toBeNull();
    expect(
      verifyZenQuizAttemptToken(token, { secret: 'other-secret', nowMs: 1_200 })
    ).toBeNull();
  });
});
