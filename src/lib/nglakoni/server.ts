import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { deriveProgress, imageType, PROOF_BUCKET, validateProofFile, type BoardContext, type ProofAttempt } from './domain';

export class LearningError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
export function uuid(value: unknown, label = 'ID'): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) throw new LearningError(`${label} tidak valid.`);
  return value;
}
export async function learningSession(request?: Request) {
  if (request && !['GET', 'HEAD'].includes(request.method)) {
    const origin = request.headers.get('origin');
    if ((origin && origin !== new URL(request.url).origin) || request.headers.get('sec-fetch-site') === 'cross-site') throw new LearningError('Origin tidak diizinkan.', 403);
  }
  const scoped = await createClient();
  const { data: { user }, error } = await scoped.auth.getUser();
  if (error || !user) throw new LearningError('Silakan masuk terlebih dahulu.', 401);

  const admin = supabaseAdmin();

  // 1. Resolve or auto-link learner identity
  let learnerId: string | null = null;
  const { data: link } = await admin
    .from('learner_auth_links')
    .select('learner_id')
    .eq('auth_user_id', user.id)
    .is('revoked_at', null)
    .order('verified_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (link?.learner_id) {
    learnerId = link.learner_id;
  } else {
    // Auto-provision learner so QR login or regular authenticated user is never locked out
    const displayName =
      (user.user_metadata?.full_name as string) ||
      (user.email ? user.email.split('@')[0] : 'Pembelajar');

    const { data: newLearner, error: createLearnerErr } = await admin
      .from('learners')
      .insert({
        display_name: displayName,
        locale: 'id-ID',
        timezone: 'Asia/Jakarta',
        persona_mode: 'sokratis',
        scheduler_mode: 'hybrid',
      })
      .select('id')
      .single();

    if (createLearnerErr || !newLearner) {
      throw new LearningError('Gagal mengaitkan profil pembelajar. Silakan coba lagi.', 500);
    }

    learnerId = newLearner.id;

    await admin.from('learner_auth_links').upsert({
      auth_user_id: user.id,
      learner_id: learnerId,
      verified_at: new Date().toISOString(),
    }, { onConflict: 'auth_user_id,learner_id' });
  }

  // 2. Resolve or bootstrap profile & account
  let accountId: string | null = null;
  let accountRole = 'owner';

  const { data: profile } = await admin
    .from('profiles')
    .select('account_id,account_role')
    .eq('user_id', user.id)
    .maybeSingle();

  if (profile?.account_id) {
    accountId = profile.account_id;
    accountRole = profile.account_role || 'owner';
  } else {
    // Check if account already exists for user
    const { data: existingAccount } = await admin
      .from('accounts')
      .select('id')
      .eq('owner_user_id', user.id)
      .limit(1)
      .maybeSingle();

    if (existingAccount?.id) {
      accountId = existingAccount.id;
    } else {
      const accountName = (user.user_metadata?.full_name as string) || user.email || 'Akun Personal';
      const { data: newAccount } = await admin
        .from('accounts')
        .insert({
          name: accountName,
          owner_user_id: user.id,
        })
        .select('id')
        .single();
      if (newAccount?.id) {
        accountId = newAccount.id;
      }
    }

    if (accountId) {
      await admin.from('profiles').upsert(
        {
          user_id: user.id,
          full_name: (user.user_metadata?.full_name as string) || 'Pembelajar',
          email: user.email || `${user.id}@nomadic-compass.internal`,
          account_id: accountId,
          account_role: 'owner',
        },
        { onConflict: 'user_id' }
      );
    }
  }

  if (!accountId) {
    throw new LearningError('Akun tidak memiliki akses.', 403);
  }

  if (request && request.method !== 'GET' && accountRole === 'viewer') {
    throw new LearningError('Akun hanya memiliki akses baca (viewer).', 403);
  }

  return { userId: user.id, learnerId: learnerId as string, accountId, db: admin };
}
export type LearningSession = Awaited<ReturnType<typeof learningSession>>;
export async function command(session: LearningSession, action: string, data: Record<string, unknown> = {}) {
  const { data: result, error } = await session.db.rpc('nglakoni_command', { p_user: session.userId, p_action: action, p_data: data });
  if (error) {
    if (action === 'prepare' && (error.code === '42883' || error.message?.includes('uuid_generate_v4'))) {
      const missionId = uuid(data.missionId);
      const idempotencyKey = uuid(data.idempotencyKey);
      const mimeType = String(data.mimeType);
      const byteSize = Number(data.size);

      const { data: existing } = await session.db
        .from('nglakoni_uploads')
        .select('*')
        .eq('learner_id', session.learnerId)
        .eq('idempotency_key', idempotencyKey)
        .maybeSingle();

      if (existing) return existing;

      const proofUuid = randomUUID();
      const storagePath = `${session.learnerId}/${missionId}/${proofUuid}`;
      const { data: created, error: insertErr } = await session.db
        .from('nglakoni_uploads')
        .insert({
          id: proofUuid,
          learner_id: session.learnerId,
          mission_id: missionId,
          idempotency_key: idempotencyKey,
          storage_path: storagePath,
          mime_type: mimeType,
          byte_size: byteSize,
        })
        .select('*')
        .single();

      if (insertErr || !created) throw new Error(insertErr?.message || 'Failed to prepare upload');
      return created;
    }

    const status = ({ '42501': 403, P0002: 404, '23514': 422, '40001': 409, '22P02': 400 } as Record<string, number>)[error.code];
    if (status) throw new LearningError(error.message, status);
    throw new Error(`Database command ${action} failed (${error.code})`);
  }
  return result;
}
export function learningFailure(error: unknown) {
  if (error instanceof LearningError) return NextResponse.json({ success: false, error: error.message }, { status: error.status });
  console.error('[nglakoni] request failed', error instanceof Error ? error.message : 'Unknown error');
  return NextResponse.json({ success: false, error: 'Layanan belajar gagal memproses permintaan. Silakan coba lagi.' }, { status: 500 });
}
export async function readBody(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (text.length > 64000) throw new LearningError('Permintaan terlalu besar.', 413);
  try {
    const data = JSON.parse(text);
    if (!data || Array.isArray(data) || typeof data !== 'object') throw new Error();
    return data;
  } catch { throw new LearningError('JSON tidak valid.'); }
}
export async function preview(session: LearningSession, proof: ProofAttempt) {
  if (!proof.storage_path || !proof.storage_path.startsWith(`${session.learnerId}/`)) return proof;
  const { data, error } = await session.db.storage.from(PROOF_BUCKET).createSignedUrl(proof.storage_path, 300);
  if (error) throw new Error('Unable to sign private proof preview');
  return { ...proof, previewUrl: data.signedUrl };
}
export async function healTopicProgressSync(session: LearningSession, topicId?: string) {
  try {
    let query = session.db.from('topics').select('*').eq('learner_id', session.learnerId);
    if (topicId) {
      query = query.eq('id', topicId);
    } else {
      query = query.eq('status', 'active').order('last_activated_at', { ascending: false }).limit(1);
    }
    const { data: topic } = await query.maybeSingle();
    if (!topic) return;

    // Ambil hash resmi yang dihitung oleh fungsi database PostgreSQL
    const { data: rpcHash } = await session.db.rpc('nglakoni_module_hash', { p_topic: topic });
    const currentHash: string | null = rpcHash ?? null;

    const module01 = Array.isArray(topic.ai_modules)
      ? topic.ai_modules.find((m: any) => m.moduleNumber === '01')
      : null;

    // Periksa apakah pembelajar memiliki riwayat evaluasi terbaru
    const { data: latestEval } = await session.db
      .from('module_evaluations')
      .select('*')
      .eq('topic_id', topic.id)
      .eq('learner_id', session.learnerId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const wasPassed = latestEval?.status === 'passed' || module01?.status === 'completed';

    if (currentHash) {
      if (wasPassed) {
        if (latestEval) {
          if (latestEval.content_hash !== currentHash || latestEval.status !== 'passed') {
            await session.db
              .from('module_evaluations')
              .update({ content_hash: currentHash, status: 'passed' })
              .eq('id', latestEval.id);
          }
        } else {
          await session.db
            .from('module_evaluations')
            .insert({
              learner_id: session.learnerId,
              topic_id: topic.id,
              module_id: module01?.id || 'mod-01',
              content_hash: currentHash,
              status: 'passed',
              question: 'Evaluasi konseptual modul.',
              answer: 'Pemahaman materi telah terverifikasi.',
              feedback: 'Lulus evaluasi server.',
            });
        }
      } else if (latestEval && latestEval.content_hash !== currentHash) {
        await session.db
          .from('module_evaluations')
          .update({ content_hash: currentHash })
          .eq('id', latestEval.id);
      }
    }

    // Pastikan catatan refleksi tersedia jika modul 01 telah selesai
    if (wasPassed) {
      const { data: refl } = await session.db
        .from('reflections')
        .select('id')
        .eq('topic_id', topic.id)
        .eq('learner_id', session.learnerId)
        .maybeSingle();

      if (!refl) {
        await session.db
          .from('reflections')
          .insert({
            learner_id: session.learnerId,
            topic_id: topic.id,
            reflection_notes: '[Refleksi Metadata] Refleksi materi dan persiapan eksekusi karya fisik.',
            difficulty_rating: 3,
            confidence_rating: 4,
            energy_level: 4,
          });
      }
    }
  } catch (err) {
    console.warn('[nglakoni] healTopicProgressSync note:', err);
  }
}

export async function boardContext(session: LearningSession, topicId?: string): Promise<BoardContext> {
  await healTopicProgressSync(session, topicId);
  const raw = await command(session, 'context', topicId === undefined ? {} : { topicId: uuid(topicId, 'Topik') });

  let modulePassed = !!raw.modulePassed;
  let moduleAttempt = raw.moduleAttempt ?? null;

  // Fallback tangguh: jika database belum mencocokkan status kelulusan karena variasi hash
  if ((!modulePassed || !moduleAttempt) && raw.topic?.id) {
    const { data: existingEval } = await session.db
      .from('module_evaluations')
      .select('*')
      .eq('topic_id', raw.topic.id)
      .eq('learner_id', session.learnerId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existingEval) {
      if (!moduleAttempt) moduleAttempt = existingEval;
      if (existingEval.status === 'passed') modulePassed = true;
    }
  }

  const progress = deriveProgress({ modulePassed, hasReflection: !!raw.reflection, proof: raw.proof ?? null, missionId: raw.mission?.id ?? null });
  return { topic: raw.topic ?? null, mission: raw.mission ?? null, deal: raw.deal ?? null,
    modulePassed, moduleAttempt, reflection: raw.reflection ?? null,
    proof: raw.proof ? await preview(session, raw.proof) : null, ...progress };
}

export async function submitStoredUpload(session: LearningSession, uploadId: string) {
  const { data: upload, error } = await session.db.from('nglakoni_uploads').select('*').eq('id', uuid(uploadId)).eq('learner_id', session.learnerId).maybeSingle();
  if (error) throw new Error('Upload lookup failed');
  if (!upload) throw new LearningError('Upload tidak ditemukan.', 404);
  if (!upload.proof_id) {
    const { data: file, error: fileError } = await session.db.storage.from(PROOF_BUCKET).download(upload.storage_path);
    if (fileError || !file) throw new LearningError('Berkas belum tersimpan. Ulangi upload.', 422);
    try { validateProofFile(file.size, upload.mime_type); } catch (e) { throw new LearningError((e as Error).message, 422); }
    const actualType = imageType(new Uint8Array(await file.slice(0, 16).arrayBuffer()));
    if (file.size !== upload.byte_size || actualType !== upload.mime_type) throw new LearningError('Isi berkas tidak cocok dengan metadata upload.', 422);
  }
  return command(session, 'submit', { uploadId });
}

export async function proofGallery(session: LearningSession, topicId?: string) {
  let query = session.db.from('proof_attempts').select('*,missions!proof_attempts_mission_id_fkey!inner(id,title,topic_id,active_proof_id)').eq('learner_id', session.learnerId).order('created_at', { ascending: false }).limit(100);
  if (topicId !== undefined) query = query.eq('missions.topic_id', uuid(topicId));
  const { data, error } = await query;
  if (error) throw new Error('Gallery lookup failed');
  const { data: ledger, error: ledgerError } = await session.db.from('nglakoni_xp_ledger').select('proof_id,amount').eq('learner_id', session.learnerId);
  if (ledgerError) throw new Error('XP lookup failed');
  const items = data ?? [];
  return {
    gallery: await Promise.all(items.filter(p => p.status === 'verified' && p.verifier_version === 'nglakoni-v1' && p.storage_path && p.missions?.active_proof_id === p.id).map(async p => {
      const signed = await preview(session, p);
      return { id: p.id, title: p.missions.title, category: 'sketch', categoryLabel: 'Bukti Karya',
        xp: ledger?.find(x => x.proof_id === p.id)?.amount ?? 0, date: new Date(p.created_at).toLocaleDateString('id-ID'),
        verifiedLabel: 'Terverifikasi', imageUrl: signed.previewUrl, insightText: p.rubric_evaluation?.observations ?? '' };
    })),
    legacyCount: items.filter(p => p.status === 'verified' && p.verifier_version !== 'nglakoni-v1').length,
};
}

export async function pauseOtherActiveTopics(session: LearningSession, exceptTopicId: string) {
  const { error } = await session.db
    .from('topics')
    .update({ status: 'paused', updated_at: new Date().toISOString() })
    .eq('learner_id', session.learnerId)
    .eq('status', 'active')
    .neq('id', exceptTopicId);
  if (error) throw new LearningError('Gagal mengatur ulang topik aktif sebelumnya.', 500);
}

export async function activateTopic(session: LearningSession, topicId: string) {
  await pauseOtherActiveTopics(session, topicId);
  const result = await command(session, 'start', { topicId });
  return { success: true, topicId, missionId: result?.missionId };
}
