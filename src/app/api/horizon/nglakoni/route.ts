import { NextResponse } from 'next/server';
import { boardContext, command, learningFailure, learningSession, readBody, uuid, LearningError } from '@/lib/nglakoni/server';
import { resolvePendingNglakoniJobs } from '@/lib/nglakoni/jobs-resolver';

export async function GET(request: Request) {
  try {
    const session = await learningSession(request);
    await resolvePendingNglakoniJobs(session);
    const params = new URL(request.url).searchParams;
    if (params.has('missionId')) {
      const raw = await command(session, 'context', { missionId: uuid(params.get('missionId')) });
      return NextResponse.json({ success: true, data: raw });
    }
    const topic = params.get('topicId');
    return NextResponse.json({ success: true, data: await boardContext(session, topic ?? undefined) });
  } catch (error) { return learningFailure(error); }
}
export async function POST(request: Request) {
  try {
    const session = await learningSession(request);
    const body = await readBody(request);
    const action = String(body.action);

    if (action === 'cancel') {
      const topicId = uuid(body.topicId, 'Topik ID');
      await session.db
        .from('topics')
        .update({ status: 'archived', updated_at: new Date().toISOString() })
        .eq('id', topicId)
        .eq('learner_id', session.learnerId);

      await session.db
        .from('missions')
        .update({ status: 'cancelled', updated_at: new Date().toISOString() })
        .eq('topic_id', topicId)
        .eq('learner_id', session.learnerId);

      return NextResponse.json({ success: true, message: 'Misi berhasil dibatalkan.' });
    }

    if (!['start', 'initialize'].includes(action)) throw new LearningError('Tindakan tidak valid.');
    const data = await command(session, action, { topicId: uuid(body.topicId) });
    return NextResponse.json({ success: true, data });
  } catch (error) { return learningFailure(error); }
}
