import { describe, expect, it } from 'vitest';
import { resolveRecallQuizTopicId } from './quiz-topic-selection';

describe('resolveRecallQuizTopicId', () => {
  it('mengutamakan topicId item yang diklik di bilah kanan', () => {
    expect(
      resolveRecallQuizTopicId({
        clickedTopicId: 'topic-B',
        activeTopicId: 'topic-A',
      })
    ).toBe('topic-B');
  });

  it('jatuh ke topik aktif dashboard bila kartu lama tidak punya topic_id', () => {
    expect(
      resolveRecallQuizTopicId({
        clickedTopicId: null,
        activeTopicId: 'topic-A',
      })
    ).toBe('topic-A');
  });

  it('mengembalikan undefined bila keduanya kosong agar server memilih topik aktif', () => {
    expect(
      resolveRecallQuizTopicId({
        clickedTopicId: undefined,
        activeTopicId: null,
      })
    ).toBeUndefined();
  });
});
