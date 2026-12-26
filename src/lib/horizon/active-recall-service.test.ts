import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ACTIVE_RECALL_CONFIG,
  calculateNextReviewDelayHours,
  calculateNextReviewAt,
} from './ebbinghaus';
import {
  hashSubtopicCard,
  normalizeSubtopicKey,
} from './zen-quiz-bank';
import {
  aggregateSubtopicUpdates,
  calculateActiveRecallUpdate,
  computeActiveRecallCounts,
  computeRecallDue,
  ensureSubtopicRecallCards,
  extractTopicSubtopics,
  listActiveRecallCardsForTopic,
  mapCardToPublic,
  resolveCardSubtopic,
  reviewActiveRecallCard,
  SUBTOPIC_CARD_FALLBACK_SUBTOPIC,
  toPublicSubtopicUpdate,
  toRpcSubtopicPayload,
  type ActiveRecallCardRow,
} from './active-recall-service';

const learnerId = '11111111-1111-4111-8111-111111111111';
const topicId = '22222222-2222-4222-8222-222222222222';

interface FakeRecallDbOptions {
  cards?: Array<Record<string, unknown>>;
  insertError?: { code?: string; message: string } | null;
}

/**
 * Fake Supabase khusus recall_items:
 * - select dengan .eq('item_type','quiz_pack') mengembalikan daftar kartu;
 * - insert kartu quiz_pack tercatat (untuk menghitung pemanggilan).
 */
function makeRecallDb(opts: FakeRecallDbOptions = {}) {
  const cards: Array<Record<string, unknown>> = [...(opts.cards ?? [])];
  const inserts: Array<Array<Record<string, unknown>>> = [];

  const recallChain = () => {
    const chain: Record<string, unknown> = {};
    chain.select = () => chain;
    chain.eq = () => chain;
    chain.order = () => chain;
    chain.limit = () => chain;
    chain.then = (
      resolve: (value: unknown) => unknown,
      reject?: (error: unknown) => unknown
    ) => Promise.resolve({ data: cards, error: null }).then(resolve, reject);
    return chain;
  };

  const from = vi.fn((table: string) => {
    if (table === 'recall_items') {
      return {
        ...recallChain(),
        select: recallChain,
        insert: (rows: Array<Record<string, unknown>>) => {
          inserts.push(rows);
          const error = opts.insertError ?? null;
          if (!error) {
            rows.forEach((row, idx) => {
              cards.push({
                ...row,
                id: `inserted-${inserts.length}-${idx}`,
                created_at: '2026-12-01T00:00:00.000Z',
              });
            });
          }
          return {
            then: (
              resolve: (value: unknown) => unknown,
              reject?: (error: unknown) => unknown
            ) =>
              Promise.resolve({ data: null, error }).then(resolve, reject),
          };
        },
      };
    }
    throw new Error(`Tabel tak terduga: ${table}`);
  });

  const rpc = vi.fn(async () =>
    ({ data: null, error: null } as { data: null; error: { message: string } | null })
  );
  return {
    db: { from, rpc } as unknown as SupabaseClient,
    cards,
    inserts,
    rpc,
  };
}

describe('extractTopicSubtopics', () => {
  it('memakai subtopik Modul 01 dari ai_modules (maks 12, tanpa duplikat)', () => {
    const subtopics = Array.from({ length: 15 }, (_, i) => `Subtopik ${i + 1}`);
    subtopics.push(' subtopik 1 ');
    const result = extractTopicSubtopics({
      ai_modules: [
        { moduleNumber: '02', subtopics: ['Bukan ini'] },
        { moduleNumber: '01', subtopics },
      ],
    });
    expect(result).toHaveLength(12);
    expect(result[0]).toBe('Subtopik 1');
    expect(result.filter((s) => normalizeSubtopicKey(s) === 'subtopik 1')).toHaveLength(1);
  });

  it('fallback default bila topik tanpa subtopik', () => {
    const result = extractTopicSubtopics({ ai_modules: [] });
    expect(result.length).toBeGreaterThan(0);
    const resultNull = extractTopicSubtopics(null);
    expect(resultNull).toEqual(result);
  });
});

describe('resolveCardSubtopic', () => {
  it('kolom subtopic menang, fallback prompt tanpa prefix, lalu Konsep Umum', () => {
    expect(resolveCardSubtopic({ subtopic: ' State ', prompt: 'x' })).toBe('State');
    expect(
      resolveCardSubtopic({ subtopic: null, prompt: 'Active Recall: Closure' })
    ).toBe('Closure');
    expect(
      resolveCardSubtopic({ subtopic: null, prompt: 'Zen Focus Active Recall: Closure' })
    ).toBe('Closure');
    expect(resolveCardSubtopic({ subtopic: null, prompt: '  ' })).toBe(
      SUBTOPIC_CARD_FALLBACK_SUBTOPIC
    );
  });
});

describe('ensureSubtopicRecallCards', () => {
  const topic = {
    id: topicId,
    title: 'React Dasar',
    ai_modules: [
      { moduleNumber: '01', subtopics: ['State', 'Hooks', 'State'] },
    ],
  };

  it('membuat 1 kartu per subtopik unik dengan state awal fog + due', async () => {
    const fake = makeRecallDb();
    const nowMs = Date.now();
    await ensureSubtopicRecallCards(fake.db, learnerId, topic, { nowMs });

    expect(fake.inserts).toHaveLength(1);
    const rows = fake.inserts[0];
    expect(rows).toHaveLength(2); // 'State' duplikat dirapatkan
    for (const row of rows) {
      expect(row.item_type).toBe('quiz_pack');
      expect(row.retention_estimate).toBe(0.45);
      expect(row.stability_hours).toBe(ACTIVE_RECALL_CONFIG.DEFAULT_STABILITY_HOURS);
      expect(row.status).toBe('fog');
      expect(row.last_reviewed_at).toBeNull();
      expect(row.next_review_at).toBe(new Date(nowMs).toISOString());
    }
    const stateRow = rows.find((r) => r.subtopic === 'State')!;
    expect(stateRow.prompt).toBe('Active Recall: State');
    expect(stateRow.content_hash).toBe(hashSubtopicCard('State'));
  });

  it('idempotent: pemanggilan kedua tidak insert lagi', async () => {
    const fake = makeRecallDb();
    await ensureSubtopicRecallCards(fake.db, learnerId, topic);
    await ensureSubtopicRecallCards(fake.db, learnerId, topic);
    expect(fake.inserts).toHaveLength(1);
  });

  it('insert kena unique violation (race) → baca ulang, tidak throw', async () => {
    const fake = makeRecallDb({
      insertError: { code: '23505', message: 'duplicate' },
    });
    const result = await ensureSubtopicRecallCards(fake.db, learnerId, topic);
    expect(fake.inserts).toHaveLength(1);
    expect(result).toEqual(fake.cards); // kartu lama dikembalikan
  });

  it('tanpa topic.id → array kosong', async () => {
    const fake = makeRecallDb();
    const result = await ensureSubtopicRecallCards(fake.db, learnerId, null);
    expect(result).toEqual([]);
    expect(fake.inserts).toHaveLength(0);
  });
});

describe('computeRecallDue & mapCardToPublic', () => {
  it('kartu belum terjaga selalu due; kartu terjaga due saat jadwal lewat', () => {
    const nowMs = Date.now();
    expect(computeRecallDue({ isPreserved: false, nextReviewAt: null })).toBe(true);
    expect(
      computeRecallDue({
        isPreserved: true,
        nextReviewAt: new Date(nowMs + 3_600_000).toISOString(),
        nowMs,
      })
    ).toBe(false);
    expect(
      computeRecallDue({
        isPreserved: true,
        nextReviewAt: new Date(nowMs - 1_000).toISOString(),
        nowMs,
      })
    ).toBe(true);
  });

  it('mapping kartu publik tanpa rubric + statusCategory preserved/fading/fog', () => {
    const nowMs = Date.now();
    const preserved = mapCardToPublic(
      {
        id: 'c1',
        learner_id: learnerId,
        topic_id: topicId,
        prompt: 'Active Recall: State',
        rubric: 'RAHASIA',
        item_type: 'quiz_pack',
        subtopic: 'State',
        content_hash: hashSubtopicCard('State'),
        retention_estimate: 1.0,
        stability_hours: 72,
        last_reviewed_at: new Date(nowMs).toISOString(),
        next_review_at: new Date(nowMs + 1_000_000).toISOString(),
        status: 'mastered',
        created_at: new Date(nowMs).toISOString(),
      },
      nowMs
    );
    expect(preserved.subtopic).toBe('State');
    expect(preserved.statusCategory).toBe('preserved');
    expect(preserved.isDue).toBe(false);
    expect(JSON.stringify(preserved)).not.toContain('RAHASIA');
    expect(JSON.stringify(preserved)).not.toContain('rubric');

    const fogCard = mapCardToPublic(
      {
        id: 'c2',
        learner_id: learnerId,
        topic_id: topicId,
        prompt: 'Active Recall: Hooks',
        item_type: 'quiz_pack',
        subtopic: 'Hooks',
        retention_estimate: 0.45,
        stability_hours: 24,
        last_reviewed_at: null,
        next_review_at: null,
        status: 'fog',
        created_at: '2026-12-01T00:00:00.000Z',
      },
      new Date('2026-12-20T00:00:00.000Z').getTime()
    );
    expect(fogCard.retentionPercent).toBeLessThan(60);
    expect(fogCard.statusCategory).toBe('memory_fog');
    expect(fogCard.isDue).toBe(true);
  });

  it('computeActiveRecallCounts menghitung total/preserved/fading/due', () => {
    expect(
      computeActiveRecallCounts(
        [
          { isPreserved: true, isDue: false },
          { isPreserved: false, isDue: true },
          { isPreserved: false, isDue: false },
        ] as unknown as import('./active-recall-types').ActiveRecallCardPublic[]
      )
    ).toEqual({ total: 3, preserved: 1, fading: 2, due: 1 });
  });
});

describe('calculateActiveRecallUpdate', () => {
  const nowMs = new Date('2026-12-26T00:00:00.000Z').getTime();

  it('lulus pertama kali → stability 72h, retention 1.0, next review ~25.7 jam', () => {
    const update = calculateActiveRecallUpdate(
      { retentionEstimate: 0.45, stabilityHours: 24, lastReviewedAt: null, createdAt: null },
      0.9,
      nowMs
    );
    expect(update.status).toBe('mastered');
    expect(update.postStability).toBe(ACTIVE_RECALL_CONFIG.FIRST_PASS_STABILITY_HOURS);
    expect(update.postRetention).toBe(1.0);
    const delayHours = calculateNextReviewDelayHours(update.postStability);
    expect(delayHours).toBeCloseTo(72 * Math.log(1 / 0.7), 1);
    expect(update.nextReviewAt).toBe(calculateNextReviewAt(update.postStability, nowMs));
  });

  it('gagal → stability dipangkas (min 24h), retention = skor (di atas floor)', () => {
    const update = calculateActiveRecallUpdate(
      { retentionEstimate: 0.9, stabilityHours: 158, lastReviewedAt: null, createdAt: null },
      0.4,
      nowMs
    );
    expect(update.status).toBe('fog');
    expect(update.postStability).toBeCloseTo(158 * 0.6, 1);
    expect(update.postRetention).toBe(0.4);
  });

  it('skor di bawah floor → retention dibatasi MIN_RETENTION_FLOOR', () => {
    const update = calculateActiveRecallUpdate(
      { retentionEstimate: 0.5, stabilityHours: 24, lastReviewedAt: null, createdAt: null },
      0.01,
      nowMs
    );
    expect(update.postRetention).toBe(ACTIVE_RECALL_CONFIG.MIN_RETENTION_FLOOR);
  });
});

describe('aggregateSubtopicUpdates', () => {
  const nowMs = new Date('2026-12-26T00:00:00.000Z').getTime();

  const card = (subtopic: string, state: Partial<ActiveRecallCardRow> = {}): ActiveRecallCardRow => ({
    id: `card-${normalizeSubtopicKey(subtopic)}`,
    learner_id: learnerId,
    topic_id: topicId,
    prompt: `Active Recall: ${subtopic}`,
    rubric: `Rubrik ${subtopic}`,
    item_type: 'quiz_pack',
    subtopic,
    content_hash: hashSubtopicCard(subtopic),
    retention_estimate: 0.45,
    stability_hours: 24,
    last_reviewed_at: null,
    next_review_at: null,
    status: 'fog',
    created_at: '2026-12-01T00:00:00.000Z',
    ...state,
  });

  it('beberapa item satu subtopik dirata-rata; item tanpa subtopik → Konsep Umum', () => {
    const updates = aggregateSubtopicUpdates(
      [
        { subtopic: 'State', score: 1 },
        { subtopic: 'state ', score: 0.6 },
        { subtopic: null, score: 1 },
      ],
      [card('State')],
      nowMs
    );
    expect(updates).toHaveLength(2);
    const state = updates.find((u) => u.subtopic === 'State')!;
    expect(state.score).toBeCloseTo(0.8, 3);
    expect(state.status).toBe('mastered');
    expect(state.retention).toBe(1.0);
    expect(state.contentHash).toBe(hashSubtopicCard('State'));
    const umum = updates.find((u) => u.subtopic === SUBTOPIC_CARD_FALLBACK_SUBTOPIC)!;
    expect(umum).toBeTruthy();
  });

  it('gagal → stability penalti 0.6x, retention = skor, status fog', () => {
    const updates = aggregateSubtopicUpdates(
      [{ subtopic: 'Hooks', score: 0.3 }],
      [card('Hooks', { stability_hours: 100, last_reviewed_at: '2026-12-20T00:00:00.000Z' })],
      nowMs
    );
    expect(updates).toHaveLength(1);
    expect(updates[0].stabilityHours).toBeCloseTo(60, 1);
    expect(updates[0].status).toBe('fog');
    expect(updates[0].retention).toBe(0.3);
    // 0.3 < ambang Memory Fog (0.60) → kategori memory_fog, bukan sekadar fading.
    expect(updates[0].statusCategory).toBe('memory_fog');
  });

  it('payload RPC hanya berisi field yang dibutuhkan DB', () => {
    const updates = aggregateSubtopicUpdates(
      [{ subtopic: 'State', score: 1 }],
      [card('State')],
      nowMs
    );
    const payload = toRpcSubtopicPayload(updates);
    expect(payload).toHaveLength(1);
    expect(Object.keys(payload[0]).sort()).toEqual(
      ['contentHash', 'nextReviewAt', 'postRetention', 'postStability', 'prompt', 'rubric', 'subtopic'].sort()
    );
    const pub = toPublicSubtopicUpdate(updates[0]);
    expect(pub.subtopic).toBe('State');
    expect(pub).not.toHaveProperty('contentHash');
    expect(pub).not.toHaveProperty('rubric');
  });
});

describe('listActiveRecallCardsForTopic', () => {
  it('mapping + sort (due & retensi terendah lebih dulu) tanpa rubric', async () => {
    const nowMs = Date.now();
    const topic = {
      id: topicId,
      title: 'React Dasar',
      ai_modules: [{ moduleNumber: '01', subtopics: ['Alpha', 'Beta'] }],
    };
    const fake = makeRecallDb({
      cards: [
        {
          id: 'c-beta',
          learner_id: learnerId,
          topic_id: topicId,
          prompt: 'Active Recall: Beta',
          rubric: 'rahasia',
          item_type: 'quiz_pack',
          subtopic: 'Beta',
          retention_estimate: 1.0,
          stability_hours: 72,
          last_reviewed_at: new Date(nowMs).toISOString(),
          next_review_at: new Date(nowMs + 86_400_000).toISOString(),
          status: 'mastered',
          created_at: new Date(nowMs).toISOString(),
        },
        // Baris bank soal tidak boleh ikut sebagai kartu.
        { id: 'c-mcq', item_type: 'mcq', learner_id: learnerId, topic_id: topicId, prompt: 'Soal' },
      ],
    });
    const { cards, counts } = await listActiveRecallCardsForTopic(
      fake.db,
      learnerId,
      topic,
      { nowMs }
    );
    // ensure akan menambah kartu 'Alpha' (Belum ada) lalu baca ulang.
    expect(cards.map((c) => c.subtopic)).toEqual(['Alpha', 'Beta']);
    expect(cards[0].isDue).toBe(true);
    expect(JSON.stringify(cards)).not.toContain('rahasia');
    expect(counts.total).toBe(2);
    expect(counts.preserved).toBe(1);
    expect(counts.due).toBe(1);
  });

  it('tanpa topic → kosong', async () => {
    const fake = makeRecallDb();
    const { cards, counts } = await listActiveRecallCardsForTopic(
      fake.db,
      learnerId,
      null
    );
    expect(cards).toEqual([]);
    expect(counts).toEqual({ total: 0, preserved: 0, fading: 0, due: 0 });
  });
});

describe('reviewActiveRecallCard', () => {
  const baseCard: ActiveRecallCardRow = {
    id: 'c-review',
    learner_id: learnerId,
    topic_id: topicId,
    prompt: 'Active Recall: State',
    rubric: 'Rubrik',
    item_type: 'quiz_pack',
    subtopic: 'State',
    content_hash: hashSubtopicCard('State'),
    retention_estimate: 0.45,
    stability_hours: 24,
    last_reviewed_at: null,
    next_review_at: null,
    status: 'fog',
    created_at: '2026-12-01T00:00:00.000Z',
  };

  it('sukses → RPC dipanggil dengan skor/state dan kartu terbaru dikembalikan', async () => {
    const fake = makeRecallDb();
    const nowMs = Date.now();
    const result = await reviewActiveRecallCard({
      db: fake.db,
      learnerId,
      card: baseCard,
      score: 0.85,
      answer: 'Jawaban panjang pembelajar',
      feedback: 'Bagus',
      nowMs,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(fake.rpc).toHaveBeenCalledTimes(1);
    const args = (fake.rpc.mock.calls as unknown as Array<[string, Record<string, unknown>]>)[0][1];
    expect(args.p_learner_id).toBe(learnerId);
    expect(args.p_recall_item_id).toBe('c-review');
    expect(args.p_score).toBe(0.85);
    expect(args.p_post_stability).toBe(ACTIVE_RECALL_CONFIG.FIRST_PASS_STABILITY_HOURS);
    expect(result.card.lastReviewSource).toBe('active_recall');
    expect(result.card.isPreserved).toBe(true);
  });

  it('RPC error → ok false, tidak ada state berubah', async () => {
    const fake = makeRecallDb();
    fake.rpc.mockResolvedValue({ data: null, error: { message: 'boom' } });
    const result = await reviewActiveRecallCard({
      db: fake.db,
      learnerId,
      card: baseCard,
      score: 0.9,
      answer: 'Jawaban',
      feedback: 'Bagus',
    });
    expect(result.ok).toBe(false);
  });
});
