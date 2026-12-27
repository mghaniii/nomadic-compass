import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import {
  getOrCreateLearnerId,
  ZEN_QUIZ_REFLECTION_PREFIX,
} from '@/lib/horizon/service';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { evaluateZenQuizEssay } from '@/lib/ai/zen-quiz-generator';
import {
  calculateNextStability,
  ACTIVE_RECALL_CONFIG,
} from '@/lib/horizon/ebbinghaus';
import { verifyZenQuizAttemptToken } from '@/lib/horizon/zen-quiz-attempt';
import {
  parseMcqRubric,
  parseEssayRubric,
} from '@/lib/horizon/zen-quiz-bank';
import {
  currentRetention,
  FALLBACK_AUTH_ID,
  startZenFocusQuiz,
  ZenQuizStartError,
  type RecallItemRow,
} from '@/lib/horizon/zen-quiz-service';
import { normalizeSubtopicLabel } from '@/lib/horizon/zen-quiz-bank';
import {
  SUBTOPIC_CARD_FALLBACK_SUBTOPIC,
  aggregateSubtopicUpdates,
  ensureSubtopicRecallCards,
  toPublicSubtopicUpdate,
  toRpcSubtopicPayload,
  type ActiveRecallCardRow,
} from '@/lib/horizon/active-recall-service';

async function getDbAndLearner(): Promise<{
  dbClient: SupabaseClient | null;
  authUserId: string;
  learnerId: string | null;
}> {
  let authUserId = FALLBACK_AUTH_ID;
  let userEmail: string | undefined = undefined;

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      authUserId = user.id;
      userEmail = user.email;
    }
  } catch {
    // In preview or unauthenticated session
  }

  let dbClient: SupabaseClient | null;
  try {
    if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
      dbClient = supabaseAdmin();
    } else {
      dbClient = await createClient();
    }
  } catch {
    dbClient = null;
  }

  let learnerId: string | null = null;
  if (dbClient) {
    try {
      learnerId = await getOrCreateLearnerId(authUserId, userEmail, dbClient);
    } catch {
      learnerId = null;
    }
  }

  return { dbClient, authUserId, learnerId };
}

/**
 * Gate Modul 02 (Nglakoni): Modul 03 hanya boleh disahkan bila misi selesai
 * atau bukti karya sudah terverifikasi (nglakoni-v1) untuk topik learner ini.
 */
async function isNglakoniVerifiedForTopic(
  dbClient: SupabaseClient,
  learnerId: string,
  topicId: string | null
): Promise<boolean> {
  if (!topicId) return false;
  const { data: mission, error: missionErr } = await dbClient
    .from('missions')
    .select('id, status')
    .eq('topic_id', topicId)
    .eq('learner_id', learnerId)
    .maybeSingle();
  if (missionErr) {
    console.warn('[horizon/recall] mission check warning:', missionErr.message);
    return false;
  }
  if (!mission) return false;
  if (mission.status === 'completed') return true;

  const { data: proof, error: proofErr } = await dbClient
    .from('proof_attempts')
    .select('id, status, verifier_version')
    .eq('mission_id', mission.id)
    .eq('learner_id', learnerId)
    .eq('status', 'verified')
    .eq('verifier_version', 'nglakoni-v1')
    .limit(1)
    .maybeSingle();
  if (proofErr) {
    console.warn('[horizon/recall] proof check warning:', proofErr.message);
    return false;
  }
  return Boolean(proof);
}

/**
 * GET: Sajikan 3 MCQ + 1 Essay dari bank soal server (tanpa kunci jawaban).
 * Bila bank belum cukup, generate 1 batch lewat AiGateway lalu simpan ke bank.
 */
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const requestedTopicId = searchParams.get('topicId');
    const forceRegenerate = searchParams.get('regenerate') === 'true';

    const { dbClient, learnerId } = await getDbAndLearner();
    if (!dbClient || !learnerId) {
      return NextResponse.json(
        { success: false, error: 'Sesi pembelajar tidak tersedia untuk memuat bank soal.' },
        { status: 503 }
      );
    }

    const { publicQuiz } = await startZenFocusQuiz({
      db: dbClient,
      learnerId,
      topicId: requestedTopicId,
      fallbackToLatest: true,
      forceRegenerate,
    });

    return NextResponse.json({
      success: true,
      ...publicQuiz,
    });
  } catch (error) {
    if (error instanceof ZenQuizStartError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: error.status }
      );
    }
    console.error('[horizon/recall GET] Error:', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Gagal memuat kuis Zen Focus',
      },
      { status: 500 }
    );
  }
}

/**
 * POST:
 *  - Zen Focus Quiz submission (attemptToken + jawaban; dinilai server)
 *  - Pengiriman skor recall langsung dari client sudah ditutup (410).
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { dbClient, learnerId } = await getDbAndLearner();

    // -------------------------------------------------------------
    // Branch 1: Zen Focus Quiz Multi-Question Submission
    // -------------------------------------------------------------
    if (
      body.attemptToken !== undefined ||
      body.mcqAnswers !== undefined ||
      body.essayAnswer !== undefined
    ) {
      const attemptPayload = verifyZenQuizAttemptToken(body.attemptToken);
      if (!attemptPayload) {
        return NextResponse.json(
          { success: false, error: 'Sesi kuis tidak valid atau sudah kedaluwarsa. Muat ulang kuis.' },
          { status: 401 }
        );
      }
      if (!dbClient || !learnerId) {
        return NextResponse.json(
          { success: false, error: 'Sesi pembelajar tidak tersedia.' },
          { status: 503 }
        );
      }
      if (attemptPayload.learnerId !== learnerId) {
        return NextResponse.json(
          { success: false, error: 'Sesi kuis bukan milik pembelajar ini.' },
          { status: 403 }
        );
      }

      const mcqAnswers: unknown[] = Array.isArray(body.mcqAnswers) ? body.mcqAnswers : [];
      const essayAnswer: string = String(body.essayAnswer || '').trim();

      const uniqueIds = Array.from(new Set(attemptPayload.itemIds));
      if (uniqueIds.length !== attemptPayload.itemIds.length) {
        return NextResponse.json(
          { success: false, error: 'Daftar soal kuis tidak valid' },
          { status: 400 }
        );
      }

      const { data: rowsData, error: fetchErr } = await dbClient
        .from('recall_items')
        .select('*')
        .in('id', uniqueIds)
        .eq('learner_id', learnerId);
      if (fetchErr) {
        console.error('[horizon/recall POST] fetch items error:', fetchErr.message);
        return NextResponse.json(
          { success: false, error: 'Gagal memuat soal kuis dari server' },
          { status: 500 }
        );
      }

      const rows = (rowsData ?? []) as RecallItemRow[];
      const rowById = new Map(rows.map((r) => [r.id, r]));
      const orderedRows = attemptPayload.itemIds
        .map((id) => rowById.get(id))
        .filter((r): r is RecallItemRow => Boolean(r));
      if (orderedRows.length !== attemptPayload.itemIds.length) {
        return NextResponse.json(
          { success: false, error: 'Soal kuis tidak ditemukan atau bukan milik Anda' },
          { status: 400 }
        );
      }

      const mcqRows = orderedRows.filter((r) => r.item_type === 'mcq');
      const essayRows = orderedRows.filter((r) => r.item_type === 'essay');
      if (mcqRows.length !== 3 || essayRows.length !== 1 || mcqAnswers.length !== 3) {
        return NextResponse.json(
          { success: false, error: 'Struktur attempt kuis tidak valid' },
          { status: 400 }
        );
      }

      const mcqOutcomes = mcqRows.map((row, idx) => {
        const rubric = parseMcqRubric(row.rubric);
        if (!rubric) return null;
        const rawChosen = mcqAnswers[idx];
        const chosenIndex =
          typeof rawChosen === 'number' &&
          Number.isInteger(rawChosen) &&
          rawChosen >= 0 &&
          rawChosen <= 3
            ? rawChosen
            : -1;
        const isCorrect = chosenIndex === rubric.correctIndex;
        return {
          row,
          rubric,
          chosenIndex,
          isCorrect,
          score: isCorrect ? 1 : 0,
        };
      });
      if (mcqOutcomes.some((o) => o === null)) {
        return NextResponse.json(
          { success: false, error: 'Data soal pilihan ganda rusak' },
          { status: 500 }
        );
      }
      const validMcqOutcomes = mcqOutcomes as NonNullable<(typeof mcqOutcomes)[number]>[];

      const essayRow = essayRows[0];
      const essayRubric = parseEssayRubric(essayRow.rubric);
      if (!essayRubric) {
        return NextResponse.json(
          { success: false, error: 'Data soal esai rusak' },
          { status: 500 }
        );
      }

      // 1. Grade MCQs deterministik di server (60%)
      const correctCount = validMcqOutcomes.filter((o) => o.isCorrect).length;
      const mcqScore = correctCount / 3;

      // 2. Evaluate Essay via Hermes AI (40%), fail-closed
      const essayResult = await evaluateZenQuizEssay(
        essayRow.prompt,
        essayRubric.rubric,
        essayAnswer,
        { learnerId }
      );
      const evaluationUnavailable = Boolean(essayResult.evaluationUnavailable);

      // 3. Composite Weighted Score
      const finalScore = Number(
        ((mcqScore * 0.6) + (essayResult.score * 0.4)).toFixed(2)
      );
      const isFallbackAttempt =
        validMcqOutcomes.some((o) => o.rubric.origin === 'fallback') ||
        essayRubric.origin === 'fallback';
      const nglakoniVerified = await isNglakoniVerifiedForTopic(
        dbClient,
        learnerId,
        attemptPayload.topicId
      );
      // Praktik tetap boleh kapan saja; pengesahan Modul 03 menuntut Modul 02
      // terverifikasi + esai dinilai AI + bukan soal fallback.
      const practiceOnly = isFallbackAttempt || !nglakoniVerified;
      const passed =
        !evaluationUnavailable &&
        !practiceOnly &&
        finalScore >= ACTIVE_RECALL_CONFIG.PASSING_SCORE;

      // 4. Finalisasi atomik via RPC (update item, events, refleksi, unlock Modul 03)
      const buildItemProgress = (
        row: RecallItemRow,
        score: number
      ): {
        preRetention: number;
        postStability: number;
        postRetention: number;
      } => {
        const preRetention = currentRetention(row);
        const postStability = calculateNextStability(
          row.stability_hours,
          score,
          !row.last_reviewed_at
        );
        const postRetention =
          score >= ACTIVE_RECALL_CONFIG.PASSING_SCORE
            ? 1.0
            : Math.max(ACTIVE_RECALL_CONFIG.MIN_RETENTION_FLOOR, score);
        return { preRetention, postStability, postRetention };
      };

      const resolveItemSubtopic = (
        rowSubtopic: string | null | undefined,
        rubricSubtopic: string | null | undefined
      ): string => {
        const fromRow =
          typeof rowSubtopic === 'string'
            ? normalizeSubtopicLabel(rowSubtopic)
            : '';
        if (fromRow) return fromRow;
        const fromRubric =
          typeof rubricSubtopic === 'string'
            ? normalizeSubtopicLabel(rubricSubtopic)
            : '';
        return fromRubric || SUBTOPIC_CARD_FALLBACK_SUBTOPIC;
      };

      const finalizeItems = [
        ...validMcqOutcomes.map((o, idx) => {
          const progress = buildItemProgress(o.row, o.score);
          const chosenLabel =
            o.chosenIndex >= 0
              ? String.fromCharCode(65 + o.chosenIndex)
              : '-';
          const correctLabel = String.fromCharCode(65 + o.rubric.correctIndex);
          return {
            itemId: o.row.id,
            subtopic: resolveItemSubtopic(o.row.subtopic, o.rubric.subtopic),
            chosenIndex: o.chosenIndex >= 0 ? o.chosenIndex : null,
            isCorrect: o.isCorrect,
            score: o.score,
            ...progress,
            userAnswer: `[MCQ ${idx + 1}] pilihan=${chosenLabel}`,
            feedback: o.isCorrect
              ? o.rubric.explanation
              : `Jawaban belum tepat. Kunci: ${correctLabel}. ${o.rubric.explanation}`,
            provider: 'deterministic',
          };
        }),
        (() => {
          const progress = buildItemProgress(essayRow, essayResult.score);
          return {
            itemId: essayRow.id,
            subtopic: resolveItemSubtopic(
              essayRow.subtopic,
              essayRubric.subtopic
            ),
            chosenIndex: null,
            isCorrect: null,
            score: essayResult.score,
            ...progress,
            userAnswer: essayAnswer.slice(0, 4000),
            feedback: essayResult.feedback,
            provider: evaluationUnavailable ? 'unavailable' : 'gateway',
          };
        })(),
      ];

      // 5. Siapkan kartu Active Recall subtopik + agregasi hasil kuis per
      // subtopik (update kartu dilakukan atomik di RPC zen_quiz_finalize).
      const itemSubtopics = finalizeItems
        .map((item) => item.subtopic)
        .filter((s): s is string => typeof s === 'string' && s.length > 0);
      let subtopicCards: ActiveRecallCardRow[] = [];
      if (attemptPayload.topicId) {
        try {
          const { data: topicRow, error: topicErr } = await dbClient
            .from('topics')
            .select('id, ai_modules')
            .eq('id', attemptPayload.topicId)
            .eq('learner_id', learnerId)
            .maybeSingle();
          if (topicErr) {
            console.warn('[horizon/recall] subtopic topic lookup warning:', topicErr.message);
          }
          if (topicRow) {
            subtopicCards = await ensureSubtopicRecallCards(
              dbClient,
              learnerId,
              topicRow as { id: string; ai_modules?: unknown },
              { extraSubtopics: itemSubtopics }
            );
          }
        } catch (subtErr) {
          console.warn('[horizon/recall] ensure subtopic cards warning:', subtErr);
        }
      }
      const subtopicUpdates = aggregateSubtopicUpdates(
        finalizeItems.map((item) => ({
          subtopic: item.subtopic,
          score: item.score,
        })),
        subtopicCards
      );

      let persisted = false;
      try {
        const { error: rpcErr } = await dbClient.rpc('zen_quiz_finalize', {
          p_learner_id: learnerId,
          p_topic_id: attemptPayload.topicId,
          p_attempt_id: attemptPayload.attemptId,
          p_final_score: finalScore,
          p_passed: passed,
          p_feedback: essayResult.feedback,
          p_reflection_notes: `${ZEN_QUIZ_REFLECTION_PREFIX} ${essayAnswer}`,
          p_items: finalizeItems,
          p_subtopics: toRpcSubtopicPayload(subtopicUpdates),
        });
        if (rpcErr) {
          console.error(
            '[horizon/recall] zen_quiz_finalize RPC error:',
            rpcErr.message
          );
          return NextResponse.json(
            {
              success: false,
              error:
                'Gagal menyimpan hasil kuis ke database. Jawaban Anda tidak tersimpan.',
              code: 'PERSIST_FAILED',
            },
            { status: 500 }
          );
        } else {
          persisted = true;
        }
      } catch (dbErr) {
        console.error(
          '[horizon/recall] zen_quiz_finalize exception:',
          dbErr
        );
        return NextResponse.json(
          {
            success: false,
            error:
              'Gagal menyimpan hasil kuis ke database. Jawaban Anda tidak tersimpan.',
            code: 'PERSIST_FAILED',
          },
          { status: 500 }
        );
      }

      return NextResponse.json({
        success: true,
        passed,
        finalScore,
        mcqScore,
        mcqCorrectCount: correctCount,
        totalMcqs: 3,
        essayResult,
        feedback: essayResult.feedback,
        retentionEstimate: passed ? 1.0 : finalScore,
        status: passed ? 'mastered' : 'fog',
        practiceOnly,
        nglakoniVerified,
        evaluationUnavailable,
        persisted,
        subtopicUpdates: subtopicUpdates.map(toPublicSubtopicUpdate),
        // Review jawaban hanya dikirim setelah submit (attemptToken valid +
        // item milik learner). Tidak pernah ada di GET / data.quiz chat / LLM.
        mcqReview: validMcqOutcomes.map((o) => ({
          itemId: o.row.id,
          question: o.row.prompt,
          options: o.rubric.options,
          chosenIndex: o.chosenIndex,
          correctIndex: o.rubric.correctIndex,
          isCorrect: o.isCorrect,
          explanation: o.rubric.explanation,
        })),
        essayReview: {
          question: essayRow.prompt,
          keyPoints: essayRubric.sampleKeyPoints,
          feedback: essayResult.feedback,
          keyStrengths: essayResult.keyStrengths,
          suggestions: essayResult.suggestions,
        },
      });
    }

    // Jalur legacy yang menerima skor dari client ditutup: penilaian dan
    // pengesahan Modul 03 hanya boleh lewat attemptToken di atas.
    return NextResponse.json(
      {
        success: false,
        error:
          'Pengiriman skor recall dari client sudah dinonaktifkan. Gunakan Kuis Zen Focus agar penilaian dilakukan server.',
        code: 'LEGACY_RECALL_DISABLED',
      },
      { status: 410 }
    );
  } catch (error) {
    console.error('[horizon/recall POST] Error:', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Gagal mengevaluasi kuis',
      },
      { status: 500 }
    );
  }
}
