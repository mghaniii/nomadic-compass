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

    // Enqueue module answer evaluation
    await command(session, 'module-answer', {
      attemptId,
      answer: body.answer,
    });

    // Instantly evaluate answer via Hermes Socratic Evaluator
    await resolvePendingNglakoniJobs(session);

    // Fetch updated evaluation record
    const { data: updatedAttempt } = await session.db
      .from('module_evaluations')
      .select('*')
      .eq('id', attemptId)
      .maybeSingle();

    if (updatedAttempt?.topic_id) {
      await healTopicProgressSync(session, updatedAttempt.topic_id);
    }

    const isPassed = updatedAttempt?.status === 'passed';

    return NextResponse.json(
      {
        success: true,
        data: updatedAttempt,
        modulePassed: isPassed,
      },
      { status: 200 }
    );
  } catch (error) {
    return learningFailure(error);
  }
}
