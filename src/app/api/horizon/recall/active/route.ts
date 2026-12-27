import { NextResponse } from 'next/server';
import { z } from 'zod';
import { learningSession, learningFailure } from '@/lib/nglakoni/server';
import { checkRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import {
  listActiveRecallCardsForTopic,
  resolveCardSubtopic,
  reviewActiveRecallCard,
  type ActiveRecallCardRow,
} from '@/lib/horizon/active-recall-service';
import { evaluateActiveRecallAnswer } from '@/lib/ai/active-recall-evaluator';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const activeRecallPayloadSchema = z
  .object({
    cardId: z.string().uuid('cardId harus UUID valid'),
    answer: z
      .string()
      .trim()
      .min(20, 'Jawaban minimal 20 karakter')
      .max(4000, 'Jawaban maksimal 4000 karakter'),
  })
  .strict();

/**
 * GET: daftar kartu Active Recall per subtopik untuk topik tertentu / topik
 * aktif. Payload tidak pernah memuat rubric, sampleKeyPoints, atau kunci.
 */
export async function GET(request: Request) {
  try {
    const session = await learningSession(request);
    const url = new URL(request.url);
    const requestedTopicId = url.searchParams.get('topicId');

    let topic: { id: string; title?: string | null; ai_modules?: unknown } | null =
      null;

    if (requestedTopicId) {
      if (!UUID_REGEX.test(requestedTopicId)) {
        return NextResponse.json(
          {
            success: false,
            code: 'INVALID_TOPIC',
            error: 'topicId harus UUID valid.',
          },
          { status: 400 }
        );
      }
      const { data, error } = await session.db
        .from('topics')
        .select('id, title, ai_modules')
        .eq('id', requestedTopicId)
        .eq('learner_id', session.learnerId)
        .maybeSingle();
      if (error) {
        console.warn('[horizon/recall/active] topic lookup warning:', error.message);
        return NextResponse.json(
          { success: false, error: 'Gagal memuat topik.' },
          { status: 500 }
        );
      }
      if (!data) {
        return NextResponse.json(
          {
            success: false,
            code: 'TOPIC_NOT_FOUND',
            error: 'Topik tidak ditemukan atau bukan milik akun ini.',
          },
          { status: 404 }
        );
      }
      topic = data;
    } else {
      const { data } = await session.db
        .from('topics')
        .select('id, title, ai_modules')
        .eq('learner_id', session.learnerId)
        .eq('status', 'active')
        .order('last_activated_at', { ascending: false, nullsFirst: false })
        .limit(1)
        .maybeSingle();
      topic = data ?? null;
      if (!topic) {
        const { data: latest } = await session.db
          .from('topics')
          .select('id, title, ai_modules')
          .eq('learner_id', session.learnerId)
          .neq('status', 'archived')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        topic = latest ?? null;
      }
    }

    if (!topic) {
      return NextResponse.json({
        success: true,
        topicId: null,
        topicTitle: null,
        cards: [],
        counts: { total: 0, preserved: 0, fading: 0, due: 0 },
      });
    }

    const { cards, counts } = await listActiveRecallCardsForTopic(
      session.db,
      session.learnerId,
      topic
    );

    return NextResponse.json({
      success: true,
      topicId: topic.id,
      topicTitle: topic.title ?? null,
      cards,
      counts,
    });
  } catch (error) {
    return learningFailure(error);
  }
}

/**
 * POST: quick Active Recall satu kartu subtopik.
 * Skor dinilai AI di server (fail-closed). Body hanya cardId + answer.
 */
export async function POST(request: Request) {
  try {
    const session = await learningSession(request);

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, code: 'INVALID_INPUT', error: 'JSON tidak valid.' },
        { status: 400 }
      );
    }

    const parsed = activeRecallPayloadSchema.safeParse(rawBody);
    if (!parsed.success) {
      const answerIssue = parsed.error.issues.some(
        (issue) => issue.path[0] === 'answer'
      );
      const rawAnswer =
        rawBody && typeof rawBody === 'object' && 'answer' in rawBody
          ? (rawBody as { answer?: unknown }).answer
          : undefined;
      const tooShort =
        answerIssue &&
        typeof rawAnswer === 'string' &&
        rawAnswer.trim().length < 20;
      return NextResponse.json(
        {
          success: false,
          code: tooShort ? 'ANSWER_TOO_SHORT' : 'INVALID_INPUT',
          error: tooShort
            ? 'Jawaban minimal 20 karakter agar bisa dinilai.'
            : 'Data permintaan tidak valid.',
        },
        { status: 400 }
      );
    }

    const { cardId, answer } = parsed.data;

    const rate = checkRateLimit(
      `horizon-active-recall:${session.learnerId}`,
      RATE_LIMITS.activeRecall
    );
    if (!rate.success) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((rate.reset - Date.now()) / 1000)
      );
      return NextResponse.json(
        {
          success: false,
          code: 'RATE_LIMITED',
          error: 'Terlalu banyak permintaan Active Recall. Coba lagi sebentar.',
        },
        {
          status: 429,
          headers: {
            'Retry-After': String(retryAfterSec),
            'X-RateLimit-Limit': String(rate.limit),
            'X-RateLimit-Remaining': String(rate.remaining),
            'X-RateLimit-Reset': String(Math.ceil(rate.reset / 1000)),
          },
        }
      );
    }

    const { data: cardData, error: cardErr } = await session.db
      .from('recall_items')
      .select('*')
      .eq('id', cardId)
      .eq('learner_id', session.learnerId)
      .maybeSingle();
    if (cardErr) {
      console.warn('[horizon/recall/active] card lookup warning:', cardErr.message);
      return NextResponse.json(
        { success: false, code: 'INTERNAL_ERROR', error: 'Gagal memuat kartu.' },
        { status: 500 }
      );
    }
    const card = (cardData as ActiveRecallCardRow | null) ?? null;
    // Bank soal (mcq/essay) maupun kartu learner lain tidak boleh lewat sini.
    if (!card || card.item_type !== 'quiz_pack') {
      return NextResponse.json(
        {
          success: false,
          code: 'CARD_NOT_FOUND',
          error: 'Kartu Active Recall tidak ditemukan atau bukan milik akun ini.',
        },
        { status: 404 }
      );
    }

    let topicTitle = 'Topik';
    if (card.topic_id) {
      const { data: topicRow } = await session.db
        .from('topics')
        .select('id, title')
        .eq('id', card.topic_id)
        .eq('learner_id', session.learnerId)
        .maybeSingle();
      if (topicRow && typeof (topicRow as { title?: unknown }).title === 'string') {
        topicTitle = (topicRow as { title: string }).title;
      }
    }

    const subtopic = resolveCardSubtopic(card);
    const evaluated = await evaluateActiveRecallAnswer({
      topicTitle,
      subtopic,
      rubric: typeof card.rubric === 'string' ? card.rubric : '',
      answer,
      learnerId: session.learnerId,
    });
    if (!evaluated.ok) {
      return NextResponse.json(
        {
          success: false,
          code: 'EVALUATION_UNAVAILABLE',
          error:
            'Penilaian AI sedang tidak tersedia. Retensi subtopik tidak diubah; silakan coba lagi nanti.',
        },
        { status: 503 }
      );
    }

    const finalized = await reviewActiveRecallCard({
      db: session.db,
      learnerId: session.learnerId,
      card,
      score: evaluated.evaluation.score,
      answer,
      feedback: evaluated.evaluation.feedback,
    });
    if (!finalized.ok) {
      return NextResponse.json(
        {
          success: false,
          code: 'INTERNAL_ERROR',
          error: 'Gagal menyimpan hasil Active Recall.',
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      card: finalized.card,
      evaluation: evaluated.evaluation,
    });
  } catch (error) {
    return learningFailure(error);
  }
}
