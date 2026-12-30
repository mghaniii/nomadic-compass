import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getDefaultLearningPathsData } from '@/lib/horizon/service';
import type { LearningPathModule } from '@/lib/horizon/types';
import { pickModuleMetadata } from '@/lib/horizon/module-metadata';
import { sanitizeModules } from '@/lib/nglakoni/domain';
import { boardContext, preview, LearningError, learningFailure, learningSession, readBody, uuid, activateTopic } from '@/lib/nglakoni/server';

export async function GET(request: Request) {
  try {
    const session = await learningSession(request);
    const context = await boardContext(session);
    const data = getDefaultLearningPathsData('Pembelajar');
    const { data: topics, error } = await session.db.from('topics').select('id,title,description,status,updated_at').eq('learner_id', session.learnerId).order('created_at', { ascending: false }).limit(100);
    if (error) throw new Error('Topics lookup failed');
    data.activeTargetCount = topics?.filter(t => t.status === 'active').length ?? 0;
    data.sprint.targetGoal = { ...data.sprint.targetGoal, id: context.topic?.id ?? '', title: context.topic?.title ?? 'Belum ada target aktif',
      description: context.topic?.description ?? 'Buat target belajar untuk memulai.', progressPercent: context.progressPercent, milestoneRatioLabel: `${context.completedSteps.length}/4 langkah Tri-Nga selesai` };
    data.sprint.sprintTitle = context.topic ? 'Target Belajar Aktif' : 'Mulai Belajar';
    data.sprint.lastUpdatedLabel = 'Status tersimpan';
    const rawModules = sanitizeModules(context.topic?.ai_modules ?? []);
    const dbModules = (context.topic?.ai_modules ?? []) as LearningPathModule[];

    // Fetch latest real evaluations and proofs for accurate workspace rendering
    let m01Evaluation = context.moduleAttempt;
    let m02Proof = context.proof;

    if (context.topic?.id) {
      const fetchEvals = !m01Evaluation
        ? session.db
            .from('module_evaluations')
            .select('*')
            .eq('topic_id', context.topic.id)
            .eq('learner_id', session.learnerId)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle()
        : Promise.resolve({ data: null });

      const fetchProofs = !m02Proof
        ? session.db
            .from('proof_attempts')
            .select('*, missions!proof_attempts_mission_id_fkey!inner(topic_id)')
            .eq('missions.topic_id', context.topic.id)
            .eq('learner_id', session.learnerId)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle()
        : Promise.resolve({ data: null });

      const [evalsRes, proofsRes] = await Promise.all([fetchEvals, fetchProofs]);

      if (evalsRes.data) {
        m01Evaluation = evalsRes.data;
      }
      if (proofsRes.data) {
        try {
          m02Proof = await preview(session, proofsRes.data);
        } catch {
          m02Proof = proofsRes.data;
        }
      }
    }

    const isStep4Done = context.completedSteps.includes(4);
    const m01Completed = dbModules.find(x => x.moduleNumber === '01')?.status === 'completed' || context.modulePassed || m01Evaluation?.status === 'passed';
    const m02Completed = isStep4Done || (dbModules.find(x => x.moduleNumber === '02')?.status === 'completed' && m02Proof?.status === 'verified');
    const m03Completed = dbModules.find(x => x.moduleNumber === '03')?.status === 'completed' && m02Completed;

    const m01Attempt = m01Evaluation as Record<string, any> | null;
    const m02Attempt = m02Proof as Record<string, any> | null;

    // Ekstrak sub-topik Sokratis dari ai_modules Modul 01 (hasil AI breakdown)
    const dbModulesRaw = (context.topic?.ai_modules ?? []) as unknown as Array<Record<string, unknown>>;
    const mod01Raw = dbModulesRaw.find(m => m.moduleNumber === '01');
    const socraticSubtopicsFromDB: string[] = Array.isArray(mod01Raw?.subtopics)
      ? (mod01Raw.subtopics as unknown[]).filter((s): s is string => typeof s === 'string')
      : [];

    data.sprint.modules = rawModules.map(m => {
      if (m.moduleNumber === '01') {
        const isCompleted = m01Completed;
        return {
          ...m,
          status: isCompleted ? 'completed' : 'active',
          statusLabel: isCompleted ? 'Lulus evaluasi server' : 'Uji Pemahaman',
          evaluationData: {
            id: m01Attempt?.id ? String(m01Attempt.id) : undefined,
            question: typeof m01Attempt?.question === 'string' ? m01Attempt.question : `Menurut pemahamanmu sendiri, sebenarnya apa itu ${context.topic?.title || 'topik ini'} dan apa peran utamanya?`,
            answer: typeof m01Attempt?.answer === 'string' ? m01Attempt.answer : 'Konsep esensial telah dipahami dan diverifikasi secara mendalam melalui penalaran sokratis.',
            feedback: typeof m01Attempt?.feedback === 'string' ? m01Attempt.feedback : (typeof m01Attempt?.result?.feedback === 'string' ? m01Attempt.result.feedback : 'Nalar konsep telah teruji kuat tanpa miskonsepsi kritis.'),
            score: typeof m01Attempt?.result?.score === 'number' ? m01Attempt.result.score : 95,
            completedAt: typeof m01Attempt?.created_at === 'string' ? m01Attempt.created_at : undefined,
            dialogueHistory: Array.isArray(m01Attempt?.result?.dialogue_history) ? m01Attempt.result.dialogue_history : undefined,
            coveredSubtopics: Array.isArray(m01Attempt?.result?.covered_subtopics) ? m01Attempt.result.covered_subtopics : undefined,
            socraticSubtopics: socraticSubtopicsFromDB.length > 0 ? socraticSubtopicsFromDB : undefined,
          },
        };
      }
      if (m.moduleNumber === '02') {
        const isCompleted = m02Completed;
        const isActive = !isCompleted && m01Completed;
        return {
          ...m,
          status: isCompleted ? 'completed' : (isActive ? 'active' : 'locked'),
          statusLabel: isCompleted ? 'Karya terverifikasi' : (isActive ? 'Siap Praktik' : 'Terkunci'),
          proofData: {
            id: m02Attempt?.id ? String(m02Attempt.id) : undefined,
            imageUrl: typeof m02Attempt?.previewUrl === 'string' ? m02Attempt.previewUrl : (typeof m02Attempt?.media_url === 'string' ? m02Attempt.media_url : undefined),
            rubricScore: typeof m02Attempt?.rubric_evaluation?.score === 'number' ? m02Attempt.rubric_evaluation.score : 95,
            ocrDetectedText: typeof m02Attempt?.ocr_text === 'string' && m02Attempt.ocr_text ? m02Attempt.ocr_text : `Implementasi karya nyata ${context.topic?.title || 'terverifikasi'}`,
            socraticQuestion: typeof m02Attempt?.socratic_question === 'string' && m02Attempt.socratic_question ? m02Attempt.socratic_question : `Jelaskan bagaimana karya ini membuktikan penguasaan konsep ${context.topic?.title || 'topik ini'} secara nyata?`,
            socraticAnswer: typeof m02Attempt?.socratic_answer === 'string' && m02Attempt.socratic_answer ? m02Attempt.socratic_answer : `Karya ini membuktikan implementasi prinsip ${context.topic?.title || 'topik ini'} melalui artefak konkret yang terverifikasi.`,
            completedAt: typeof m02Attempt?.updated_at === 'string' ? m02Attempt.updated_at : (typeof m02Attempt?.created_at === 'string' ? m02Attempt.created_at : undefined),
            status: typeof m02Attempt?.status === 'string' ? m02Attempt.status : (isCompleted ? 'verified' : 'pending'),
          },
        };
      }
      const isCompleted = m03Completed;
      const isActive = !isCompleted && m02Completed;
      return {
        ...m,
        status: isCompleted ? 'completed' : (isActive ? 'active' : 'locked'),
        statusLabel: isCompleted ? 'Selesai' : (isActive ? 'Siap Review' : 'Terkunci'),
        evaluationData: {
          id: m01Attempt?.id ? String(m01Attempt.id) : undefined,
          question: typeof m02Attempt?.socratic_question === 'string' && m02Attempt.socratic_question ? m02Attempt.socratic_question : `Jelaskan bagaimana karya ini membuktikan penguasaan konsep ${context.topic?.title || 'topik ini'} secara nyata?`,
          answer: typeof m02Attempt?.socratic_answer === 'string' && m02Attempt.socratic_answer ? m02Attempt.socratic_answer : `Karya ini membuktikan implementasi prinsip ${context.topic?.title || 'topik ini'} melalui artefak konkret yang terverifikasi.`,
          feedback: 'Konsolidasi memori berhasil. Daya ingat 100% terjaga tanpa memory fog.',
          score: 100,
          completedAt: (m as any).completedAt || (context.topic as any)?.updated_at,
        },
      };
    });
    data.backlog = (topics ?? []).filter(t => t.id !== context.topic?.id && t.status !== 'archived').map(t => ({
      id: t.id, title: t.title, description: t.description ?? '', statusTag: 'queue', statusLabel: 'Tersimpan',
      moduleCountLabel: 'Kurikulum tersimpan', categoryTag: 'Target Belajar', categoryIcon: 'brain', ctaLabel: 'Mulai Sekarang',
    }));
    data.archived = (topics ?? []).filter(t => t.status === 'archived').map(t => ({
      id: t.id,
      title: t.title,
      description: t.description ?? '',
      updatedAt: t.updated_at,
    }));
    return NextResponse.json({ success: true, data });
  } catch (error) { return learningFailure(error); }
}
export async function POST(request: Request) {
  try {
    const session = await learningSession(request);
    const body = await readBody(request);
    if (typeof body.title !== 'string' || body.title.trim().length < 3 || body.title.length > 300) throw new LearningError('Judul harus 3–300 karakter.');
    let modules: LearningPathModule[] | null = null;
    if (body.aiModules !== undefined) {
      if (!Array.isArray(body.aiModules) || body.aiModules.length !== 3) throw new LearningError('Kurikulum harus memiliki tiga modul.');
      modules = sanitizeModules(body.aiModules.map((input, index) => {
        if (!input || typeof input.title !== 'string' || typeof input.description !== 'string' || input.title.length > 300 || input.description.length > 6000) throw new LearningError('Isi modul tidak valid.');
        return { id: randomUUID(), moduleNumber: `0${index + 1}`, moduleType: (['course','project','review'] as const)[index],
          ...pickModuleMetadata(input),
          title: input.title, description: input.description, typeLabel: `MODUL 0${index + 1}`, status: 'locked', statusLabel: 'Terkunci',
          subtopics: Array.isArray(input.subtopics) ? input.subtopics.slice(0, 10).filter((s: unknown): s is string => typeof s === 'string' && s.length <= 500) : undefined,
          checklist: Array.isArray(input.checklist) ? input.checklist.slice(0, 12).map((c: { text?: unknown }) => {
            if (typeof c.text !== 'string' || c.text.length > 1000) throw new LearningError('Checklist tidak valid.');
            return { id: randomUUID(), text: c.text, isCompleted: false };
          }) : [],
        };
      }));
    }
    const { data, error } = await session.db.from('topics').insert({ learner_id: session.learnerId, title: body.title.trim(),
      description: typeof body.description === 'string' ? body.description.slice(0, 6000) : null,
      desired_outcome: typeof body.desiredOutcome === 'string' ? body.desiredOutcome.slice(0, 6000) : null, ai_modules: modules,
    }).select('id,title').single();
    if (error) throw new Error('Target insert failed');
    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (error) { return learningFailure(error); }
}
export async function PATCH(request: Request) {
  try {
    const session = await learningSession(request);
    const body = await readBody(request);
    const action = String(body.action || 'start');

    if (action === 'restore') {
      const topicId = uuid(body.targetId, 'Target ID');
      await session.db
        .from('topics')
        .update({ status: 'draft', updated_at: new Date().toISOString() })
        .eq('id', topicId)
        .eq('learner_id', session.learnerId);

      return NextResponse.json({ success: true, message: 'Target belajar berhasil dipulihkan ke backlog.' });
    }

    if (action === 'cancel' || action === 'deactivate') {
      const topicId = uuid(body.targetId, 'Target ID');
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

      return NextResponse.json({ success: true, message: 'Target belajar berhasil dibatalkan.' });
    }

    const targetTopicId = uuid(body.targetId, 'Target ID');

    const result = await activateTopic(session, targetTopicId);
    return NextResponse.json({ success: true, data: result });
  } catch (error) { return learningFailure(error); }
}

export async function DELETE(request: Request) {
  try {
    const session = await learningSession(request);
    const params = new URL(request.url).searchParams;
    let topicId = params.get('topicId');
    if (!topicId) {
      const body = (await readBody(request).catch(() => ({}))) as Record<string, unknown>;
      if (body.topicId) topicId = String(body.topicId);
    }
    const validId = uuid(topicId, 'Target ID');
    const isHard = params.get('hard') === 'true';

    if (isHard) {
      const { data: missionRows, error: missionLookupError } = await session.db
        .from('missions')
        .select('id')
        .eq('topic_id', validId)
        .eq('learner_id', session.learnerId);
      if (missionLookupError) {
        throw new Error(`Gagal memuat mission topik: ${missionLookupError.message}`);
      }
      const missionIds = ((missionRows ?? []) as Array<{ id?: unknown }>)
        .map((row) => (typeof row.id === 'string' ? row.id : ''))
        .filter(Boolean);

      if (missionIds.length > 0) {
        // Putus siklus missions.active_proof_id -> proof_attempts sebelum child dihapus.
        const clearActiveProof = await session.db
          .from('missions')
          .update({ active_proof_id: null })
          .in('id', missionIds);
        if (clearActiveProof.error) {
          throw new Error(`Gagal melepas active_proof_id mission: ${clearActiveProof.error.message}`);
        }
        // FK child yang tidak memakai ON DELETE CASCADE harus dihapus lebih dulu.
        const dealDelete = await session.db.from('deals').delete().in('mission_id', missionIds);
        if (dealDelete.error) throw new Error(`Gagal menghapus deal topik: ${dealDelete.error.message}`);
        const uploadDelete = await session.db.from('nglakoni_uploads').delete().in('mission_id', missionIds);
        if (uploadDelete.error) throw new Error(`Gagal menghapus upload topik: ${uploadDelete.error.message}`);
        const xpDelete = await session.db.from('nglakoni_xp_ledger').delete().in('mission_id', missionIds);
        if (xpDelete.error) throw new Error(`Gagal menghapus XP topik: ${xpDelete.error.message}`);
        const proofDelete = await session.db.from('proof_attempts').delete().in('mission_id', missionIds);
        if (proofDelete.error) throw new Error(`Gagal menghapus bukti topik: ${proofDelete.error.message}`);
      }

      const evalDelete = await session.db
        .from('module_evaluations')
        .delete()
        .eq('topic_id', validId)
        .eq('learner_id', session.learnerId);
      if (evalDelete.error) throw new Error(`Gagal menghapus evaluasi topik: ${evalDelete.error.message}`);

      const recallDelete = await session.db
        .from('recall_items')
        .delete()
        .eq('topic_id', validId)
        .eq('learner_id', session.learnerId);
      if (recallDelete.error) throw new Error(`Gagal menghapus bank soal topik: ${recallDelete.error.message}`);

      const missionDelete = await session.db
        .from('missions')
        .delete()
        .eq('topic_id', validId)
        .eq('learner_id', session.learnerId);
      if (missionDelete.error) throw new Error(`Gagal menghapus mission topik: ${missionDelete.error.message}`);

      const { data: deletedTopics, error: topicDeleteError } = await session.db
        .from('topics')
        .delete()
        .eq('id', validId)
        .eq('learner_id', session.learnerId)
        .select('id');
      if (topicDeleteError) throw new Error(`Gagal menghapus topik: ${topicDeleteError.message}`);
      if (!deletedTopics || deletedTopics.length === 0) {
        throw new LearningError('Target belajar tidak ditemukan atau sudah dihapus.', 404);
      }

      return NextResponse.json({ success: true, message: 'Target belajar berhasil dihapus permanen dari database.' });
    }

    // Soft-delete by setting status = 'archived'
    await session.db
      .from('topics')
      .update({ status: 'archived', updated_at: new Date().toISOString() })
      .eq('id', validId)
      .eq('learner_id', session.learnerId);

    // Also cancel any mission
    await session.db
      .from('missions')
      .update({ status: 'cancelled', updated_at: new Date().toISOString() })
      .eq('topic_id', validId)
      .eq('learner_id', session.learnerId);

    return NextResponse.json({ success: true, message: 'Target belajar berhasil diarsipkan.' });
  } catch (error) { return learningFailure(error); }
}
