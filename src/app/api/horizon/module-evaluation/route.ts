import { NextResponse } from 'next/server';
import {
  boardContext,
  command,
  healTopicProgressSync,
  learningFailure,
  learningSession,
  readBody,
  uuid,
} from '@/lib/nglakoni/server';
import { resolvePendingNglakoniJobs } from '@/lib/nglakoni/jobs-resolver';

export async function GET(request: Request) {
  try {
    const session = await learningSession(request);
    await resolvePendingNglakoniJobs(session);

    const topicIdParam = new URL(request.url).searchParams.get('topicId');
    if (!topicIdParam || !/^[0-9a-f-]{36}$/i.test(topicIdParam)) {
      return NextResponse.json({ success: true, data: null });
    }
    const context = await boardContext(session, uuid(topicIdParam));
    return NextResponse.json({ success: true, data: context.moduleAttempt });
  } catch (error) {
    return learningFailure(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await learningSession(request);
    const body = await readBody(request);
    const topicId = uuid(body.topicId);

    // Enqueue module question attempt
    await command(session, 'module-question', { topicId });

    // Instantly formulate and resolve question via Hermes AI
    await resolvePendingNglakoniJobs(session);

    // Fetch updated attempt state
    const context = await boardContext(session, topicId);
    return NextResponse.json({ success: true, data: context.moduleAttempt }, { status: 200 });
  } catch (error) {
    return learningFailure(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await learningSession(request);
    const body = await readBody(request);
    const attemptId = uuid(body.attemptId);

    // Submit the answer and enqueue a Hermes deep evaluation. The decision to
    // pass Module 01 — and the write to topics.ai_modules — happens only in
    // socratic_finish_evaluation (029:256-285) after the bridge returns. This
    // route never evaluates inline and never unlocks.
    const workerEnabled = process.env.HERMES_WORKER_ENABLED === 'true';
    const { data: submitted, error: submitError } = await session.db.rpc(
      'socratic_submit_module_answer',
      {
        p_attempt: attemptId,
        p_answer: body.answer,
        p_worker_enabled: workerEnabled,
      }
    );

    if (submitError) {
      const status =
        submitError.code === '40001'
          ? 409
          : submitError.code === 'P0002'
            ? 404
            : submitError.code === '23514'
              ? 422
              : 500;
      return NextResponse.json(
        {
          success: false,
          error:
            status === 409
              ? 'Evaluasi telah berubah. Muat ulang topik sebelum mengirim kembali.'
              : 'Jawaban tidak dapat dikirim ke validasi mendalam.',
        },
        { status }
      );
    }

    if (!workerEnabled) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Validasi mendalam Hermes sedang dinonaktifkan. Jawaban tersimpan, tetapi Modul 02 belum dapat dibuka.',
          data: { ...submitted, modulePassed: false },
        },
        { status: 503 }
      );
    }

    // Fetch the evaluation record so the client can render the
    // "evaluating" state while the bridge runs.
    const { data: updatedAttempt } = await session.db
      .from('module_evaluations')
      .select('*')
      .eq('id', attemptId)
      .maybeSingle();

    if (updatedAttempt?.topic_id) {
      await healTopicProgressSync(session, updatedAttempt.topic_id);
    }

    return NextResponse.json(
      {
        success: true,
        data: updatedAttempt,
        modulePassed: false,
      },
      { status: 200 }
    );
  } catch (error) {
    return learningFailure(error);
  }
}
