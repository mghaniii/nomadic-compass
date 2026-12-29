import { NextResponse } from 'next/server';
import {
  command,
  healTopicProgressSync,
  LearningError,
  learningFailure,
  learningSession,
  preview,
  proofGallery,
  readBody,
  submitProjectLink,
  submitStoredUpload,
  uuid,
} from '@/lib/nglakoni/server';
import { PROOF_BUCKET, validateProofFile } from '@/lib/nglakoni/domain';

import { resolvePendingNglakoniJobs } from '@/lib/nglakoni/jobs-resolver';

export async function resolvePendingProofJobs(session: any) {
  return await resolvePendingNglakoniJobs(session);
}

export async function GET(request: Request) {
  try {
    const session = await learningSession(request);
    await resolvePendingProofJobs(session);
    const params = new URL(request.url).searchParams;
    if (params.has('proofAttemptId')) {
      const { data, error } = await session.db.from('proof_attempts').select('*').eq('id', uuid(params.get('proofAttemptId'))).eq('learner_id', session.learnerId).maybeSingle();
      if (error) throw new Error('Proof lookup failed');
      if (!data) throw new LearningError('Bukti tidak ditemukan.', 404);
      return NextResponse.json({ success: true, data: await preview(session, data) });
    }
    return NextResponse.json({ success: true, data: await proofGallery(session, params.get('topicId') ?? undefined) });
  } catch (error) { return learningFailure(error); }
}
export async function POST(request: Request) {
  try {
    const session = await learningSession(request);
    const body = await readBody(request);

    if (body.action === 'reopen') {
      const missionId = uuid(body.missionId);
      const { data: mission, error: missionErr } = await session.db
        .from('missions')
        .select('id')
        .eq('id', missionId)
        .eq('learner_id', session.learnerId)
        .maybeSingle();
      if (missionErr) throw new Error('Gagal memeriksa misi.');
      if (!mission) throw new LearningError('Misi tidak ditemukan.', 404);
      const { error: updateErr } = await session.db
        .from('missions')
        .update({ status: 'awaiting_proof' })
        .eq('id', missionId)
        .eq('learner_id', session.learnerId);
      if (updateErr) throw new Error('Gagal membuka kembali misi untuk unggahan baru.');
      await healTopicProgressSync(session);
      return NextResponse.json({ success: true, data: { reopened: true, missionId } });
    }

    if (body.action === 'prepare') {
      try { validateProofFile(Number(body.size), String(body.mimeType)); } catch (e) { throw new LearningError((e as Error).message, 422); }
      const mode = body.mode === 'evidence' ? 'evidence' : 'socratic';
      const missionId = uuid(body.missionId);

      // Auto-reopen completed mission so learner can submit a new version
      await session.db
        .from('missions')
        .update({ status: 'awaiting_proof' })
        .eq('id', missionId)
        .eq('learner_id', session.learnerId)
        .eq('status', 'completed');

      await healTopicProgressSync(session);

      const upload = await command(session, 'prepare', {
        missionId,
        idempotencyKey: uuid(body.idempotencyKey),
        size: body.size,
        mimeType: body.mimeType,
        mode,
      });
      const { data, error } = await session.db.storage.from(PROOF_BUCKET).createSignedUploadUrl(upload.storage_path, { upsert: false });
      if (error) throw new Error('Unable to prepare private upload');
      return NextResponse.json({ success: true, data: { uploadId: upload.id, path: upload.storage_path, token: data.token } });
    }
    if (body.action === 'submit-link') {
      const submitResult = await submitProjectLink(session, uuid(body.missionId, 'Misi'), body.projectUrl);
      await resolvePendingProofJobs(session);
      return NextResponse.json({ success: true, data: submitResult }, { status: 202 });
    }
    if (body.action !== 'submit') throw new LearningError('Tindakan bukti tidak dikenal.', 422);
    const submitResult = await submitStoredUpload(session, uuid(body.uploadId));
    await resolvePendingProofJobs(session);
    return NextResponse.json({ success: true, data: submitResult }, { status: 202 });
  } catch (error) { return learningFailure(error); }
}
export async function PATCH(request: Request) {
  try {
    const session = await learningSession(request);
    const body = await readBody(request);
    if (!Number.isInteger(body.version) || Number(body.version) < 1) throw new LearningError('Versi bukti tidak valid.');
    const data = await command(session, 'proof-answer', { proofAttemptId: uuid(body.proofAttemptId), version: body.version, answer: body.socraticAnswer });
    await resolvePendingProofJobs(session);
    return NextResponse.json({ success: true, data }, { status: 202 });
  } catch (error) { return learningFailure(error); }
}
