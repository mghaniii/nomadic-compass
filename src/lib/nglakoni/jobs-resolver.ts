import type { SupabaseClient } from '@supabase/supabase-js';
import {
  generateSocraticQuestion,
  getSubtopicsForTopic,
} from '@/lib/ai/socratic-evaluator';
import {
  evaluateProofWithVision,
  evaluateProofAnswer,
} from '@/lib/ai/vision-evaluator';
import { PROOF_BUCKET } from '@/lib/nglakoni/domain';

export interface ResolverSession {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: SupabaseClient | any;
  [key: string]: unknown;
}

export async function resolvePendingNglakoniJobs(session: ResolverSession) {
  try {
    const workerId = `nextjs-inline-worker-${Date.now()}`;
    const { data: claimedJobs, error: claimErr } = await session.db.rpc('nglakoni_claim', {
      p_worker: workerId,
    });
    if (claimErr || !claimedJobs || claimedJobs.length === 0) return;

    for (const job of claimedJobs as Array<{
      id: string;
      task_type: string;
      attempts: number;
      payload?: Record<string, unknown>;
    }>) {
      if (job.task_type === 'module-question') {
        const attemptId = job.payload?.attemptId;
        if (!attemptId) continue;

        const { data: attempt } = await session.db
          .from('module_evaluations')
          .select('id, topic_id, feedback, question, status')
          .eq('id', attemptId)
          .maybeSingle();

        if (!attempt) continue;

        const { data: topic } = await session.db
          .from('topics')
          .select('id, title, description, desired_outcome, ai_modules')
          .eq('id', attempt.topic_id)
          .maybeSingle();

        const topicTitle = topic?.title || 'Topik Belajar';
        const subtopics = getSubtopicsForTopic(topicTitle);

        // Formulate rigorous question via Hermes AI
        const { question, provider, model } = await generateSocraticQuestion({
          topicTitle,
          subtopics,
          previousFeedback: attempt.feedback,
        });

        await session.db.rpc('nglakoni_finish', {
          p_job: job.id,
          p_worker: workerId,
          p_lease: job.attempts,
          p_result: {
            status: 'awaiting_answer',
            question,
            provider,
            model,
          },
          p_retry: false,
        });
      } else if (job.task_type === 'module-answer') {
        // Legacy drain (Fase 3): no new module-answer jobs are created — the web
        // path now enqueues socratic-deep-evaluation via
        // socratic_submit_module_answer (037). This handler only exists to
        // unblock attempts stranded in status='evaluating' by a PATCH request
        // that died between enqueue and the old inline resolution. It never
        // evaluates and never unlocks; it resets the attempt so the learner can
        // resubmit through the deep-evaluation flow.
        const attemptId = job.payload?.attemptId;
        if (attemptId) {
          await session.db
            .from('module_evaluations')
            .update({ status: 'awaiting_answer', updated_at: new Date().toISOString() })
            .eq('id', attemptId)
            .eq('status', 'evaluating');
        }

        await session.db.rpc('nglakoni_finish', {
          p_job: job.id,
          p_worker: workerId,
          p_lease: job.attempts,
          p_result: { status: 'inconclusive', feedback: 'Migrated to deep evaluation; please resubmit.' },
          p_retry: false,
        });
      } else if (job.task_type === 'proof-vision' || job.task_type === 'proof-upload') {
        const proofAttemptId = job.payload?.proofAttemptId;
        let ocr_text = '';
        let visual_relevance = 0;
        let confidence = 0;
        let detected_elements: string[] = [];
        let missing_requirements: string[] = [];
        let observations = 'Gambar belum dapat diverifikasi oleh model visual.';
        let question = 'Jelaskan bagaimana karya ini membuktikan pemahaman konsep Anda secara nyata?';
        let provider = 'xkiro';

        if (proofAttemptId) {
          const { data: proofAttempt } = await session.db
            .from('proof_attempts')
            .select('*')
            .eq('id', proofAttemptId)
            .maybeSingle();

          if (proofAttempt?.storage_path) {
            let missionTitle = 'Eksekusi Misi';
            let missionDescription = '';
            let topicTitle = '';

            if (proofAttempt.mission_id) {
              const { data: mission } = await session.db
                .from('missions')
                .select('id, title, description, topic_id')
                .eq('id', proofAttempt.mission_id)
                .maybeSingle();

              if (mission) {
                missionTitle = mission.title || missionTitle;
                missionDescription = mission.description || '';
                if (mission.topic_id) {
                  const { data: topic } = await session.db
                    .from('topics')
                    .select('id, title')
                    .eq('id', mission.topic_id)
                    .maybeSingle();
                  if (topic) topicTitle = topic.title || '';
                }
              }
            }

            const { data: fileBlob, error: downloadErr } = await session.db.storage
              .from(PROOF_BUCKET)
              .download(proofAttempt.storage_path);

            if (!downloadErr && fileBlob) {
              const arrayBuf = await fileBlob.arrayBuffer();
              const base64 = Buffer.from(arrayBuf).toString('base64');
              const mimeType = fileBlob.type || 'image/jpeg';

              const visionResult = await evaluateProofWithVision({
                imageBase64: base64,
                mimeType,
                missionTitle,
                missionDescription,
                topicTitle,
              });

              ocr_text = visionResult.ocr_text;
              visual_relevance = visionResult.visual_relevance;
              confidence = visionResult.confidence;
              detected_elements = visionResult.detected_elements;
              missing_requirements = visionResult.missing_requirements;
              observations = visionResult.observations;
              question = visionResult.question;
              provider = visionResult.provider;
            }
          }
        }

        const isAcceptable = visual_relevance >= 0.65 && missing_requirements.length === 0;
        const targetStatus = isAcceptable ? 'awaiting_answer' : 'rejected';
        const feedback = isAcceptable
          ? observations
          : (observations || 'Gambar bukti fisik yang diunggah belum memenuhi kriteria relevansi dengan misi yang dipelajari.');

        await session.db.rpc('nglakoni_finish', {
          p_job: job.id,
          p_worker: workerId,
          p_lease: job.attempts,
          p_result: {
            status: targetStatus,
            ocr_text,
            provider,
            rubric: {
              visual_relevance,
              confidence,
              detected_elements,
              missing_requirements,
              observations,
            },
            question: isAcceptable ? question : undefined,
            feedback,
          },
          p_retry: false,
        });
      } else if (job.task_type === 'proof-answer') {
        const proofAttemptId = job.payload?.proofAttemptId;
        let score = 0;
        let confidence = 0;
        let critical_misconception = true;
        let feedback = 'Penjelasan konfirmasi karya belum dapat diverifikasi secara memadai.';
        let provider = 'xkiro';

        if (proofAttemptId) {
          const { data: proofAttempt } = await session.db
            .from('proof_attempts')
            .select('*')
            .eq('id', proofAttemptId)
            .maybeSingle();

          if (proofAttempt && proofAttempt.socratic_question && proofAttempt.socratic_answer) {
            let missionTitle = 'Eksekusi Misi';
            if (proofAttempt.mission_id) {
              const { data: mission } = await session.db
                .from('missions')
                .select('id, title')
                .eq('id', proofAttempt.mission_id)
                .maybeSingle();
              if (mission?.title) missionTitle = mission.title;
            }

            const answerEval = await evaluateProofAnswer({
              question: proofAttempt.socratic_question,
              answer: proofAttempt.socratic_answer,
              missionTitle,
              ocrText: proofAttempt.ocr_text || '',
              observations: proofAttempt.rubric_evaluation?.observations || '',
            });

            score = answerEval.score;
            confidence = answerEval.confidence;
            critical_misconception = answerEval.critical_misconception;
            feedback = answerEval.feedback;
            provider = answerEval.provider;
          }
        }

        const isVerified = score >= 0.70 && !critical_misconception;

        await session.db.rpc('nglakoni_finish', {
          p_job: job.id,
          p_worker: workerId,
          p_lease: job.attempts,
          p_result: {
            status: isVerified ? 'verified' : 'rejected',
            score,
            confidence,
            critical_misconception,
            feedback,
            provider,
          },
          p_retry: false,
        });
      } else {
        // Job yang bukan wewenang inline worker (mis. socratic-deep-evaluation milik
        // bridge Python). Jangan ditahan di lock 180s — lepas segera dan kembalikan
        // attempts agar retry budget job tidak terbakar oleh klaim tak sengaja.
        await session.db
          .from('jobs')
          .update({
            status: 'queued',
            locked_by: null,
            lock_until: null,
            attempts: Math.max(0, job.attempts - 1),
            updated_at: new Date().toISOString(),
          })
          .eq('id', job.id)
          .eq('locked_by', workerId);
      }
    }
  } catch (err) {
    console.warn('[nglakoni-jobs] resolvePendingNglakoniJobs note:', err);
  }
}
