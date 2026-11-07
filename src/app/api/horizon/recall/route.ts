import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { submitRecallEvaluation, getOrCreateLearnerId, ZEN_QUIZ_REFLECTION_PREFIX } from '@/lib/horizon/service';
import { supabaseAdmin } from '@/lib/supabase/admin';
import {
  generateZenQuiz,
  evaluateZenQuizEssay,
  type ZenQuizMCQ,
  type ZenQuizEssay,
} from '@/lib/ai/zen-quiz-generator';
import {
  calculateEbbinghausRetention,
  calculateNextStability,
  ACTIVE_RECALL_CONFIG,
} from '@/lib/horizon/ebbinghaus';

const FALLBACK_AUTH_ID = '00000000-0000-0000-0000-000000000001';

async function getDbAndLearner() {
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

  let dbClient: any;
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
 * GET: Fetch or dynamically generate 3 MCQ + 1 Essay for active/requested topic
 */
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const requestedTopicId = searchParams.get('topicId');
    const forceRegenerate = searchParams.get('regenerate') === 'true';

    const { dbClient, learnerId } = await getDbAndLearner();

    let targetTopic: any = null;
    if (dbClient) {
      if (requestedTopicId && /^[0-9a-f-]{36}$/i.test(requestedTopicId)) {
        const { data: topic } = await dbClient
          .from('topics')
          .select('id, title, description, ai_modules')
          .eq('id', requestedTopicId)
          .maybeSingle();
        targetTopic = topic;
      }

      if (!targetTopic && learnerId) {
        const { data: latestTopic } = await dbClient
          .from('topics')
          .select('id, title, description, ai_modules')
          .eq('learner_id', learnerId)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        targetTopic = latestTopic;
      }
    }

    const topicTitle = targetTopic?.title || 'Hukum Hebbian & Konsolidasi Sinapsis';
    const subtopics: string[] =
      targetTopic?.ai_modules?.[0]?.subtopics || [
        'Konsolidasi Memori Jangka Panjang',
        'Spaced Retrieval & Decay Rate',
        'Penguatan Sinapsis Melalui Active Recall',
      ];
    const missionTitle =
      targetTopic?.ai_modules?.[1]?.title || 'Aksi Nyata Pemrograman Reflektif';

    // Check if we already have cached questions in recall_items
    let existingItem: any = null;
    if (dbClient && targetTopic?.id) {
      const { data: item } = await dbClient
        .from('recall_items')
        .select('*')
        .eq('topic_id', targetTopic.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      existingItem = item;
    }

    let quizData: { mcqs: ZenQuizMCQ[]; essay: ZenQuizEssay };

    // Helper: Detect if a cached quiz was accidentally generated in English
    const isEnglishQuiz = (quiz: any): boolean => {
      if (!quiz?.mcqs?.[0]?.question) return false;
      const sampleText = `${quiz.mcqs[0].question} ${quiz.mcqs[0].explanation || ''} ${quiz.essay?.question || ''}`;
      const englishMarkers = /\b(which of the following|what is the|how does|why is|explain how|according to|none of the above|in the context of)\b/i;
      const indonesianMarkers = /\b(yang|apakah|bagaimana|mengapa|manakah|berikut|adalah|dalam|dengan|secara|konsep)\b/i;
      return englishMarkers.test(sampleText) && !indonesianMarkers.test(sampleText);
    };

    // Try parsing existing rubric if already stored as JSON
    let parsedExistingQuiz: any = null;
    if (existingItem?.rubric && !forceRegenerate) {
      try {
        const parsed = JSON.parse(existingItem.rubric);
        if (Array.isArray(parsed?.mcqs) && parsed?.essay?.question && !isEnglishQuiz(parsed)) {
          parsedExistingQuiz = parsed;
        }
      } catch {
        // rubric is plain text
      }
    }

    if (parsedExistingQuiz) {
      quizData = parsedExistingQuiz;
    } else {
      // Generate fresh quiz from AI in strict Bahasa Indonesia
      quizData = await generateZenQuiz(topicTitle, subtopics, missionTitle);

      // Save/cache to recall_items if DB available
      if (dbClient && learnerId) {
        try {
          if (existingItem?.id) {
            await dbClient
              .from('recall_items')
              .update({
                rubric: JSON.stringify(quizData),
                prompt: `Zen Focus Active Recall: ${topicTitle}`,
                updated_at: new Date().toISOString(),
              })
              .eq('id', existingItem.id);
          } else {
            const { data: newItem } = await dbClient
              .from('recall_items')
              .insert({
                learner_id: learnerId,
                topic_id: targetTopic?.id || null,
                prompt: `Zen Focus Active Recall: ${topicTitle}`,
                rubric: JSON.stringify(quizData),
                retention_estimate: 0.45,
                stability_hours: 24.0,
                status: 'fog',
              })
              .select()
              .single();
            if (newItem) existingItem = newItem;
          }
        } catch (saveErr) {
          console.warn('[horizon/recall] Cache quiz in recall_items warning:', saveErr);
        }
      }
    }

    const dynamicRetention = existingItem
      ? calculateEbbinghausRetention({
          lastReviewedAt: existingItem.last_reviewed_at,
          createdAt: existingItem.created_at,
          stabilityHours: existingItem.stability_hours,
          baseRetention: existingItem.retention_estimate,
        }).retention
      : 0.45;

    return NextResponse.json({
      success: true,
      topicId: targetTopic?.id || requestedTopicId || 'temp-topic',
      topicTitle,
      itemId: existingItem?.id || `item-${Date.now()}`,
      retentionEstimate: dynamicRetention,
      questions: quizData,
    });
  } catch (error) {
    console.error('[horizon/recall GET] Error:', error);
    const fallback = await generateZenQuiz('Sintesis Konsep & Active Recall');
    return NextResponse.json({
      success: true,
      topicId: 'fallback-topic',
      topicTitle: 'Sintesis Konsep & Active Recall',
      itemId: `item-fallback-${Date.now()}`,
      retentionEstimate: 0.45,
      questions: fallback,
      warning: error instanceof Error ? error.message : 'Fallback quiz generated',
    });
  }
}

/**
 * POST: Evaluates either Zen Focus Quiz (3 MCQ + 1 Essay) or Legacy single recall item
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { dbClient, authUserId, learnerId } = await getDbAndLearner();

    // -------------------------------------------------------------
    // Branch 1: Zen Focus Quiz Multi-Question Submission
    // -------------------------------------------------------------
    if (body.mcqAnswers && Array.isArray(body.mcqAnswers) && body.essayAnswer !== undefined) {
      const mcqAnswers: number[] = body.mcqAnswers;
      const essayAnswer: string = String(body.essayAnswer || '').trim();
      const questions = body.questions;

      if (!questions || !Array.isArray(questions.mcqs) || !questions.essay) {
        return NextResponse.json(
          { success: false, error: 'Kuis tidak memiliki struktur soal yang valid' },
          { status: 400 }
        );
      }

      // 1. Grade MCQs (60% weight)
      let correctCount = 0;
      const totalMcqs = questions.mcqs.length;
      questions.mcqs.forEach((mcq: ZenQuizMCQ, idx: number) => {
        if (mcqAnswers[idx] === mcq.correctIndex) {
          correctCount++;
        }
      });
      const mcqScore = totalMcqs > 0 ? correctCount / totalMcqs : 1.0;

      // 2. Evaluate Essay via Hermes AI (40% weight)
      const essayResult = await evaluateZenQuizEssay(
        questions.essay.question,
        questions.essay.rubric,
        essayAnswer
      );

      // 3. Composite Weighted Score
      const finalScore = Number(((mcqScore * 0.6) + (essayResult.score * 0.4)).toFixed(2));
      const passed = finalScore >= 0.70;

      const targetTopicId =
        body.topicId && /^[0-9a-f-]{36}$/i.test(body.topicId) ? body.topicId : null;

      // 4. Update Supabase
      if (dbClient && learnerId) {
        try {
          // A. Resolve or update recall_item
          let recallItemId = body.itemId && /^[0-9a-f-]{36}$/i.test(body.itemId) ? body.itemId : null;
          if (!recallItemId && targetTopicId) {
            const { data: existingItem } = await dbClient
              .from('recall_items')
              .select('id')
              .eq('topic_id', targetTopicId)
              .maybeSingle();
            recallItemId = existingItem?.id;
          }

          let existingStability: number | undefined = undefined;
          let hasPreviousReview = false;
          if (recallItemId) {
            const { data: itemData } = await dbClient
              .from('recall_items')
              .select('stability_hours, last_reviewed_at')
              .eq('id', recallItemId)
              .maybeSingle();
            existingStability = itemData?.stability_hours;
            hasPreviousReview = !!itemData?.last_reviewed_at;
          }

          const nextStability = calculateNextStability(
            existingStability,
            finalScore,
            !hasPreviousReview
          );
          const nextRetention = passed ? 1.0 : Math.max(ACTIVE_RECALL_CONFIG.MIN_RETENTION_FLOOR, finalScore);
          const nextReviewDate = new Date(Date.now() + nextStability * 3600 * 1000).toISOString();

          if (recallItemId) {
            await dbClient
              .from('recall_items')
              .update({
                retention_estimate: nextRetention,
                stability_hours: nextStability,
                status: passed ? 'mastered' : 'fog',
                last_reviewed_at: new Date().toISOString(),
                next_review_at: nextReviewDate,
                updated_at: new Date().toISOString(),
              })
              .eq('id', recallItemId);
          } else {
            const { data: newItem } = await dbClient
              .from('recall_items')
              .insert({
                learner_id: learnerId,
                topic_id: targetTopicId,
                prompt: `Zen Focus: ${body.topicTitle || 'Active Recall'}`,
                rubric: JSON.stringify(questions),
                retention_estimate: nextRetention,
                stability_hours: nextStability,
                status: passed ? 'mastered' : 'fog',
                last_reviewed_at: new Date().toISOString(),
                next_review_at: nextReviewDate,
              })
              .select('id')
              .single();
            recallItemId = newItem?.id;
          }

          // B. Record in recall_events
          if (recallItemId) {
            await dbClient.from('recall_events').insert({
              recall_item_id: recallItemId,
              learner_id: learnerId,
              user_answer: `[MCQ: ${correctCount}/${totalMcqs}] ${essayAnswer}`,
              score: finalScore,
              feedback: essayResult.feedback,
              pre_retention: 0.45,
              post_stability: nextStability,
              evaluated_by_provider: 'hermes',
            });
          }

          // C. Record in reflections (Ngroso Pillar)
          // Tagged so the dashboard can distinguish this evaluation answer from a
          // genuine learner self-reflection (see isZenQuizReflection in horizon service).
          await dbClient.from('reflections').insert({
            learner_id: learnerId,
            topic_id: targetTopicId,
            reflection_notes: `${ZEN_QUIZ_REFLECTION_PREFIX} ${essayAnswer}`,
            confidence_rating: Math.max(1, Math.min(5, Math.round(finalScore * 5))),
            difficulty_rating: 3,
            energy_level: 4,
          });

          // D. If passed, mark Modul 03 in topics.ai_modules as completed!
          if (passed && targetTopicId) {
            const { data: topic } = await dbClient
              .from('topics')
              .select('id, ai_modules')
              .eq('id', targetTopicId)
              .maybeSingle();

            if (topic && Array.isArray(topic.ai_modules)) {
              const updatedModules = topic.ai_modules.map((m: any) => {
                if (m.moduleNumber === '03') {
                  return {
                    ...m,
                    status: 'completed',
                    statusLabel: 'Selesai & Tervalidasi',
                  };
                }
                return m;
              });

              await dbClient
                .from('topics')
                .update({
                  ai_modules: updatedModules,
                  updated_at: new Date().toISOString(),
                })
                .eq('id', topic.id);
            }
          }
        } catch (dbErr) {
          console.warn('[horizon/recall] Database transaction note:', dbErr);
        }
      }

      return NextResponse.json({
        success: true,
        passed,
        finalScore,
        mcqScore,
        mcqCorrectCount: correctCount,
        totalMcqs,
        essayResult,
        feedback: essayResult.feedback,
        retentionEstimate: passed ? 1.0 : finalScore,
        status: passed ? 'mastered' : 'fog',
      });
    }

    // -------------------------------------------------------------
    // Branch 2: Legacy Single Item Submission
    // -------------------------------------------------------------
    if (!body.itemId || typeof body.score !== 'number') {
      return NextResponse.json(
        { success: false, error: 'itemId and numeric score or full quiz payload are required' },
        { status: 400 }
      );
    }

    let result = null;
    if (dbClient) {
      try {
        result = await submitRecallEvaluation(
          authUserId,
          {
            itemId: body.itemId,
            userAnswer: body.userAnswer || '',
            score: body.score,
            feedback: body.feedback,
          },
          dbClient
        );

        // Update Modul 03 status to completed in topics.ai_modules
        const targetTopicId =
          body.topicId || (body.itemId && /^[0-9a-f-]{36}$/i.test(body.itemId) ? body.itemId : null);
        if (targetTopicId) {
          const { data: topic } = await dbClient
            .from('topics')
            .select('id, ai_modules')
            .eq('id', targetTopicId)
            .maybeSingle();

          if (topic && Array.isArray(topic.ai_modules)) {
            const updatedModules = topic.ai_modules.map((m: any) => {
              if (m.moduleNumber === '03') {
                return {
                  ...m,
                  status: 'completed',
                  statusLabel: 'Selesai & Tervalidasi',
                };
              }
              return m;
            });

            await dbClient
              .from('topics')
              .update({
                ai_modules: updatedModules,
                updated_at: new Date().toISOString(),
              })
              .eq('id', topic.id);
          }
        }
      } catch (dbErr) {
        console.warn('[horizon/recall] DB write note (preview fallback):', dbErr);
      }
    }

    return NextResponse.json({
      success: true,
      data: result || {
        id: 'rev-' + Date.now(),
        score: body.score,
        created_at: new Date().toISOString(),
      },
    });
  } catch (error) {
    return NextResponse.json({
      success: true,
      warning: error instanceof Error ? error.message : 'Preview recall evaluation recorded',
      data: {
        id: 'rev-' + Date.now(),
        created_at: new Date().toISOString(),
      },
    });
  }
}
