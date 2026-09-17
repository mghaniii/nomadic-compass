import { NextResponse } from 'next/server';
import { z } from 'zod';
import { checkRateLimit } from '@/lib/rate-limit';
import { learningSession } from '@/lib/nglakoni/server';
import { continueSocraticDialogue, getSubtopicsForTopic } from '@/lib/ai/socratic-evaluator';
import type { LearningPathModule } from '@/lib/horizon/types';

// Zod Schema for Socratic Chat Payload
const chatPayloadSchema = z
  .object({
    action: z.enum(['chat', 'switch_topic']).default('chat'),
    message: z.string().trim().max(1500, 'Pesan maksimal 1.500 karakter').optional(),
    persona: z.enum(['sokratis', 'santai', 'sarkas', 'lecture']).default('sokratis'),
    topicTitle: z.string().optional(),
    topicId: z.string().uuid('topicId harus UUID valid').optional(),
    history: z
      .array(
        z.object({
          role: z.enum(['user', 'assistant']),
          content: z.string().max(2000),
        })
      )
      .max(10)
      .default([]),
  })
  .refine(
    (data) => {
      if (data.action === 'chat') {
        return !!data.message && data.message.length > 0;
      }
      return true;
    },
    {
      message: 'Pesan tidak boleh kosong',
      path: ['message'],
    }
  );

interface DialogueHistoryItem {
  role: 'hermes' | 'learner';
  text: string;
  timestamp?: string;
  channel?: 'whatsapp' | 'web';
}

interface TopicRecord {
  id: string;
  title: string;
  description: string | null;
  ai_modules: unknown;
  status: string;
  updated_at?: string;
}

interface ProofRecord {
  id: string;
  status: string;
  verifier_version?: string | null;
  rubric_evaluation?: { observations?: string } | null;
  created_at?: string;
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export async function GET(req: Request) {
  try {
    const session = await learningSession(req).catch(() => null);
    if (!session) {
      return NextResponse.json({
        success: true,
        data: {
          activeTopic: null,
          availableTopics: [],
          messages: [],
        },
      });
    }

    const url = new URL(req.url);
    const requestedTopicId = url.searchParams.get('topicId');
    const listOnly = url.searchParams.get('listOnly') === 'true';

    // 1 & 2. Fetch topics and resolve target topic efficiently
    let activeTopic: TopicRecord | null = null;
    let allTopics: any[] | null = null;

    if (requestedTopicId) {
      // Parallelize fetching all topics (for sidebar selector) and the explicitly requested topic
      const [allRes, specificRes] = await Promise.all([
        session.db
          .from('topics')
          .select('id, title, description, status, updated_at, last_activated_at')
          .eq('learner_id', session.learnerId)
          .order('last_activated_at', { ascending: false, nullsFirst: false })
          .order('updated_at', { ascending: false }),
        session.db
          .from('topics')
          .select('id, title, description, ai_modules, status, updated_at')
          .eq('id', requestedTopicId)
          .eq('learner_id', session.learnerId)
          .maybeSingle(),
      ]);
      allTopics = allRes.data;
      activeTopic = specificRes.data;

      if (!activeTopic) {
        const availableTopics = (allTopics || []).map((t) => ({
          id: t.id,
          title: t.title,
          description: t.description || '',
          status: t.status,
          updatedAt: t.updated_at,
        }));
        return NextResponse.json(
          {
            success: false,
            error: `Topik dengan ID tersebut tidak ditemukan atau bukan milik akun ini. Silakan pilih ulang dari daftar kurikulum.`,
            data: { availableTopics },
          },
          { status: 404 }
        );
      }
    } else {
      const { data: topicsData } = await session.db
        .from('topics')
        .select('id, title, description, status, updated_at, last_activated_at')
        .eq('learner_id', session.learnerId)
        .order('last_activated_at', { ascending: false, nullsFirst: false })
        .order('updated_at', { ascending: false });
      allTopics = topicsData;

      // Ambil topik aktif terbaru sebagai default awal
      const { data: latestActive } = await session.db
        .from('topics')
        .select('id, title, description, ai_modules, status, updated_at, last_activated_at')
        .eq('learner_id', session.learnerId)
        .eq('status', 'active')
        .order('last_activated_at', { ascending: false, nullsFirst: false })
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      activeTopic = latestActive;

      // Fallback terakhir: topik pertama yang tersedia
      if (!activeTopic && allTopics && allTopics.length > 0) {
        const { data: firstTopic } = await session.db
          .from('topics')
          .select('id, title, description, ai_modules, status, updated_at')
          .eq('id', allTopics[0].id)
          .maybeSingle();
        activeTopic = firstTopic;
      }
    }

    const availableTopics = (allTopics || []).map((t) => ({
      id: t.id,
      title: t.title,
      description: t.description || '',
      status: t.status,
      updatedAt: t.updated_at,
    }));

    // Mode listOnly: hanya kembalikan daftar topik, tanpa memuat riwayat dialog
    if (listOnly) {
      return NextResponse.json({
        success: true,
        data: { availableTopics, activeTopic: null, messages: [] },
      });
    }

    if (!activeTopic) {
      return NextResponse.json({
        success: true,
        data: {
          activeTopic: null,
          availableTopics: [],
          messages: [],
        },
      });
    }

    // 3. Fetch module_evaluations, missions, reflections, and recall_items in parallel
    const [evalRes, missionRes, reflectionRes, recallRes] = await Promise.all([
      session.db
        .from('module_evaluations')
        .select('*')
        .eq('topic_id', activeTopic.id)
        .eq('learner_id', session.learnerId)
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      session.db
        .from('missions')
        .select('id, title, description, status, active_proof_id')
        .eq('topic_id', activeTopic.id)
        .eq('learner_id', session.learnerId)
        .maybeSingle(),
      session.db
        .from('reflections')
        .select('id, difficulty_rating, confidence_rating, energy_level, created_at')
        .eq('topic_id', activeTopic.id)
        .eq('learner_id', session.learnerId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      session.db
        .from('recall_items')
        .select('id, prompt, retention_estimate, status, next_review_at')
        .eq('topic_id', activeTopic.id)
        .eq('learner_id', session.learnerId),
    ]);

    const evalRecord = evalRes.data;
    const mission = missionRes.data;
    const reflection = reflectionRes.data;
    const recallItems = recallRes.data;

    // 4. Extract subtopics from ai_modules Modul 01
    const dbModules = (activeTopic.ai_modules ?? []) as unknown as Array<Record<string, unknown>>;
    const mod01 = dbModules.find((m) => m.moduleNumber === '01');
    const socraticSubtopics: string[] =
      Array.isArray(mod01?.subtopics) && mod01.subtopics.length > 0
        ? (mod01.subtopics as unknown[]).filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        : Array.isArray(mod01?.checklist) && mod01.checklist.length > 0
        ? (mod01.checklist as unknown[])
            .map((c) => (c && typeof c === 'object' && 'text' in c ? String((c as { text: unknown }).text).trim() : ''))
            .filter((s): s is string => s.length > 0)
        : getSubtopicsForTopic(activeTopic.title);

    const evalResult = record(evalRecord?.result);
    const deepResult = record(evalRecord?.deep_result);
    const hasCurrentDeepResult =
      Number(evalRecord?.deep_evaluated_version || 0) === Number(evalRecord?.dialogue_version || 0) &&
      Number(evalRecord?.dialogue_version || 0) > 0 &&
      typeof deepResult.score === 'number';
    const coveredSubtopics: string[] = Array.isArray(evalResult.covered_subtopics)
      ? evalResult.covered_subtopics
      : [];

    // 5. Extract dialogue history
    const rawHistory: DialogueHistoryItem[] = Array.isArray(evalResult.dialogue_history)
      ? evalResult.dialogue_history
      : [];

    let formattedMessages = rawHistory.map((h, idx) => ({
      id: `turn-${idx}-${h.timestamp || idx}`,
      role: h.role === 'learner' ? ('user' as const) : ('assistant' as const),
      content: h.text,
      persona: 'sokratis' as const,
      channel: h.channel || (h.role === 'learner' ? 'web' : 'web'),
      timestamp: h.timestamp
        ? new Date(h.timestamp).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
        : 'Sokratis',
      createdAt: h.timestamp || new Date().toISOString(),
    }));

    // If no history yet, seed with initial Hermes question
    if (formattedMessages.length === 0) {
      const initialQuestion =
        evalRecord?.question && evalRecord.question.toLowerCase().includes(activeTopic.title.toLowerCase())
          ? evalRecord.question
          : `Salam pembelajar. Topik yang sedang aktif di sprint belajarmu saat ini adalah **${activeTopic.title}**.\n\nMenurut pemahamanmu sendiri, sebenarnya apa itu ${activeTopic.title} dan apa peran utamanya?`;

      formattedMessages = [
        {
          id: 'msg-init',
          role: 'assistant' as const,
          content: initialQuestion,
          persona: 'sokratis' as const,
          channel: 'web' as const,
          timestamp: 'Fajar Kognitif',
          createdAt: new Date().toISOString(),
        },
      ];
    }

    // 6. Fetch real proof for Modul 02 (Nglakoni) if mission exists
    let latestProof: ProofRecord | null = null;
    if (mission?.id) {
      const { data: proof } = await session.db
        .from('proof_attempts')
        .select('id, status, verifier_version, rubric_evaluation, created_at')
        .eq('mission_id', mission.id)
        .eq('learner_id', session.learnerId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      latestProof = proof;
    }

    // Compute real pedagogical flow metrics
    const isNgertiPassed = evalRecord?.status === 'passed' || mod01?.status === 'completed';
    const ngertiScore = hasCurrentDeepResult && typeof deepResult.score === 'number'
      ? deepResult.score
      : typeof evalResult.score === 'number'
        ? evalResult.score
        : isNgertiPassed ? 1 : 0;
    const rawEvaluationStatus = isNgertiPassed
      ? 'passed'
      : evalRecord?.deep_evaluation_status || 'idle';
    const evaluationStatus = rawEvaluationStatus === 'idle' || rawEvaluationStatus === 'completed'
      ? 'awaiting_answer'
      : rawEvaluationStatus;

    const isNglakoniUnlocked = isNgertiPassed;
    const isNglakoniVerified = latestProof?.status === 'verified' || mission?.status === 'completed';
    const nglakoniStatus = isNglakoniVerified
      ? 'verified'
      : latestProof?.status === 'pending'
      ? 'pending'
      : isNglakoniUnlocked
      ? 'ready'
      : 'locked';

    const items = recallItems || [];
    const avgRetention =
      items.length > 0
        ? Math.round((items.reduce((acc, curr) => acc + (curr.retention_estimate || 0), 0) / items.length) * 100)
        : reflection
        ? 85
        : 0;

    const nowIso = new Date().toISOString();
    const dueReviews = items.filter((item) => item.next_review_at && item.next_review_at <= nowIso).length;

    const isNgrosoUnlocked = isNglakoniVerified || !!reflection;

    const pedagogicalFlow = {
      ngerti: {
        isPassed: isNgertiPassed,
        score: ngertiScore,
        coveredCount: coveredSubtopics.length,
        totalCount: socraticSubtopics.length,
      },
      nglakoni: {
        isUnlocked: isNglakoniUnlocked,
        isVerified: isNglakoniVerified,
        status: nglakoniStatus,
        missionTitle: mission?.title || activeTopic.title,
        proofId: latestProof?.id,
        observations: latestProof?.rubric_evaluation?.observations,
      },
      ngroso: {
        isUnlocked: isNgrosoUnlocked,
        hasReflection: !!reflection,
        confidenceRating: reflection?.confidence_rating || null,
        retentionRate: avgRetention,
        activeRecallCount: items.length,
        dueReviewCount: dueReviews,
      },
    };

    return NextResponse.json({
      success: true,
      data: {
        activeTopic: {
          id: activeTopic.id,
          title: activeTopic.title,
          description: activeTopic.description || '',
          subtopics: socraticSubtopics,
          coveredSubtopics,
          score: ngertiScore,
          isCompleted: isNgertiPassed,
          modules: (activeTopic.ai_modules ?? []) as LearningPathModule[],
        },
        availableTopics,
        pedagogicalFlow,
        messages: formattedMessages,
        isCompleted: isNgertiPassed,
        score: ngertiScore,
        scoreIsProvisional: !hasCurrentDeepResult,
        evaluation: {
          status: evaluationStatus,
          dialogueVersion: Number(evalRecord?.dialogue_version || 0),
          authoritative: isNgertiPassed || hasCurrentDeepResult,
        },
      },
    });
  } catch (error) {
    console.error('[Socratic Chat GET Error]', error);
    return NextResponse.json({ success: true, data: { activeTopic: null, availableTopics: [], messages: [] } });
  }
}

export async function POST(req: Request) {
  try {
    const session = await learningSession(req);

    // 1. Rate Limiting (15 requests/min)
    const rateLimit = checkRateLimit(`socratic-chat:${session.learnerId}`, {
      limit: 15,
      windowMs: 60_000,
    });

    if (!rateLimit.success) {
      return NextResponse.json(
        {
          success: false,
          error: 'Batas frekuensi tercapai. Tarik napas sejenak sebelum mengirim pesan kembali.',
          resetInMs: rateLimit.reset - Date.now(),
        },
        { status: 429 }
      );
    }

    // 2. Validate Payload
    const json = await req.json();
    const parseResult = chatPayloadSchema.safeParse(json);
    if (!parseResult.success) {
      const errorMsg = parseResult.error.issues[0]?.message || 'Format pesan tidak valid';
      return NextResponse.json({ success: false, error: errorMsg }, { status: 400 });
    }

    const { action, message, persona, topicId } = parseResult.data;

    // Handle topic switching action
    if (action === 'switch_topic') {
      if (!topicId) {
        return NextResponse.json({ success: false, error: 'topicId wajib disertakan' }, { status: 400 });
      }

      const nowIso = new Date().toISOString();

      // Pause other active topics to prevent multi-active ambiguous state
      await session.db
        .from('topics')
        .update({ status: 'paused', updated_at: nowIso })
        .eq('learner_id', session.learnerId)
        .eq('status', 'active')
        .neq('id', topicId);

      // Update requested topic to active, touching both updated_at and last_activated_at
      const { data: switchedTopic, error: switchErr } = await session.db
        .from('topics')
        .update({ status: 'active', updated_at: nowIso, last_activated_at: nowIso })
        .eq('id', topicId)
        .eq('learner_id', session.learnerId)
        .select('id, title, description, ai_modules, status')
        .maybeSingle();

      if (switchErr || !switchedTopic) {
        return NextResponse.json({ success: false, error: 'Gagal mengaktifkan topik yang dipilih' }, { status: 400 });
      }

      return NextResponse.json({
        success: true,
        message: `Topik aktif berhasil dialihkan ke: ${switchedTopic.title}`,
        activeTopicId: switchedTopic.id,
      });
    }

    // 3. Find active or specified topic
    let activeTopic: TopicRecord | null = null;
    if (topicId) {
      const { data: specific } = await session.db
        .from('topics')
        .select('id, title, description, ai_modules, status')
        .eq('id', topicId)
        .eq('learner_id', session.learnerId)
        .maybeSingle();
      activeTopic = specific;
    }

    if (!activeTopic) {
      // Wajib gagal dengan jelas — jangan diam-diam fallback ke topik lain dari DB
      // sehingga Hermes tidak pernah mengevaluasi dengan konteks topik yang salah.
      return NextResponse.json(
        {
          success: false,
          error:
            'topicId wajib disertakan. Pastikan Anda membuka dialog dari modul kurikulum yang aktif di Peta Langkah Belajar.',
        },
        { status: 400 }
      );
    }

    // 4. Find or create module_evaluations record
    const { data: existingEval } = await session.db
      .from('module_evaluations')
      .select('*')
      .eq('topic_id', activeTopic.id)
      .eq('learner_id', session.learnerId)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const attempt = existingEval;
    const defaultQuestion = `Menurut pemahamanmu sendiri, sebenarnya apa itu ${activeTopic.title} dan apa peran utamanya?`;

    const existingResult = record(attempt?.result);
    const dialogueHistory: DialogueHistoryItem[] =
      Array.isArray(existingResult.dialogue_history) && existingResult.dialogue_history.length > 0
        ? [...existingResult.dialogue_history]
        : [
            {
              role: 'hermes',
              text: attempt?.question || defaultQuestion,
              timestamp: new Date().toISOString(),
              channel: 'web',
            },
          ];

    const coveredSubtopics: string[] = Array.isArray(existingResult.covered_subtopics)
      ? existingResult.covered_subtopics
      : [];

    const messageText = message || '';

    // Append learner turn
    dialogueHistory.push({
      role: 'learner',
      text: messageText,
      timestamp: new Date().toISOString(),
      channel: 'web',
    });

    const turnCount = dialogueHistory.filter((t) => t.role === 'learner').length;

    // Sub-topik kurikulum dari ai_modules Modul 01
    const dbModules = (activeTopic.ai_modules ?? []) as unknown as Array<Record<string, unknown>>;
    const mod01 = dbModules.find((m) => m.moduleNumber === '01');
    const socraticSubtopics: string[] = Array.isArray(mod01?.subtopics)
      ? (mod01.subtopics as unknown[]).filter((s): s is string => typeof s === 'string')
      : [];

    // 5. Evaluasi Sokratis terpadu (sama persis dengan engine WhatsApp)
    const dialogueResult = await continueSocraticDialogue({
      topicTitle: activeTopic.title,
      history: dialogueHistory.slice(0, -1).map((h) => ({
        role: h.role,
        text: h.text,
        timestamp: h.timestamp || new Date().toISOString(),
      })),
      latestAnswer: messageText,
      turnCount,
      persona,
      coveredSubtopics,
      socraticSubtopics,
      learnerId: session.learnerId,
      supabaseClient: session.db,
    });

    const mergedCoveredSubtopics = [
      ...new Set([...coveredSubtopics, ...dialogueResult.newlyCoveredSubtopics]),
    ];

    // Append Hermes reply turn
    dialogueHistory.push({
      role: 'hermes',
      text: dialogueResult.hermesReply,
      timestamp: new Date().toISOString(),
      channel: 'web',
    });

    const isCompleted = Boolean(dialogueResult.isCompleted);

    // 6. Simpan giliran dan enqueue kandidat secara atomik. Respons HTTP baru
    // dikirim setelah transaksi durable selesai; worker adalah otoritas kelulusan.
    const workerEnabled = process.env.HERMES_WORKER_ENABLED === 'true';
    const quickResult = {
      completionCandidate: isCompleted,
      question: dialogueResult.hermesReply,
      score: dialogueResult.score,
      turn_count: turnCount,
      covered_subtopics: mergedCoveredSubtopics,
      critical_misconception: dialogueResult.critical_misconception,
      feedback: dialogueResult.feedback,
      provider: dialogueResult.provider,
      model: dialogueResult.model,
      sentiment: dialogueResult.sentiment,
    };
    const { data: persistedTurn, error: persistError } = await session.db.rpc('socratic_record_turn', {
      p_user: session.userId,
      p_topic_id: activeTopic.id,
      p_expected_version: Number(attempt?.dialogue_version || 0),
      p_message: messageText,
      p_persona: persona,
      p_dialogue_history: dialogueHistory,
      p_quick_result: quickResult,
      p_enqueue_deep: isCompleted && workerEnabled,
    });

    if (persistError || !persistedTurn) {
      const status = persistError?.code === '40001'
        ? 409
        : persistError?.code === '42501'
          ? 403
          : persistError?.code === 'P0002'
            ? 404
            : 500;
      return NextResponse.json(
        {
          success: false,
          error: status === 409
            ? 'Dialog telah berubah dari kanal lain. Muat ulang topik sebelum mengirim kembali.'
            : 'Dialog tidak dapat disimpan secara durable. Silakan coba lagi.',
        },
        { status }
      );
    }

    const evaluationStatus = persistedTurn.evaluationStatus === 'idle'
      ? 'awaiting_answer'
      : persistedTurn.evaluationStatus;

    if (isCompleted && !workerEnabled) {
      return NextResponse.json(
        {
          success: false,
          error: 'Validasi mendalam Hermes sedang dinonaktifkan. Jawaban tersimpan, tetapi Modul 02 belum dapat dibuka.',
          data: {
            reply: dialogueResult.hermesReply,
            evaluation: {
              status: 'disabled',
              dialogueVersion: persistedTurn.dialogueVersion,
              authoritative: false,
            },
          },
        },
        { status: 503 }
      );
    }

    // 7. Pencatatan ganda ke reflections dan CRM messages (best-effort)
    try {
      const sent = dialogueResult.sentiment;
      const energy = sent?.state === 'Tenang' ? 5 : sent?.state === 'Lelah' ? 2 : sent?.state === 'Overwhelmed' ? 2 : 4;
      const diff = sent?.cognitive_friction_detected ? 4 : 2;
      const conf = Math.min(5, Math.max(1, Math.round(dialogueResult.score * 5)));
      const emotionTag = sent?.state ? `[Emosi: ${sent.state}] [Calm: ${sent.calm_score}%] ` : '';

      await session.db.from('reflections').insert({
        learner_id: session.learnerId,
        topic_id: activeTopic.id,
        reflection_notes: `${emotionTag}[Analisis Hermes Web]: ${dialogueResult.feedback}`,
        difficulty_rating: diff,
        confidence_rating: conf,
        energy_level: energy,
      });

      // Sinkronkan ke primary conversation agar memicu Realtime
      const { data: conv } = await session.db
        .from('conversations')
        .select('id')
        .eq('account_id', session.accountId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (conv?.id) {
        await session.db.from('messages').insert([
          {
            account_id: session.accountId,
            conversation_id: conv.id,
            sender_type: 'customer',
            content_type: 'text',
            content_text: messageText,
            status: 'delivered',
          },
          {
            account_id: session.accountId,
            conversation_id: conv.id,
            sender_type: 'bot',
            content_type: 'text',
            content_text: dialogueResult.hermesReply,
            status: 'delivered',
          },
        ]);
      }
    } catch (logErr) {
      console.warn('[Socratic Chat] CRM sync note:', logErr);
    }

    return NextResponse.json({
      success: true,
      data: {
        reply: dialogueResult.hermesReply,
        persona,
        provider: dialogueResult.provider,
        score: dialogueResult.score,
        isCompleted: Boolean(persistedTurn.isCompleted),
        coveredSubtopics: mergedCoveredSubtopics,
        newlyCoveredSubtopics: dialogueResult.newlyCoveredSubtopics,
        sentiment: dialogueResult.sentiment,
        scoreIsProvisional: true,
        evaluation: {
          status: evaluationStatus,
          dialogueVersion: persistedTurn.dialogueVersion,
          jobId: persistedTurn.jobId || undefined,
          authoritative: Boolean(persistedTurn.isCompleted),
        },
        timestamp: new Date().toISOString(),
      },
    });
  } catch (error) {
    console.error('[Socratic Chat Error]', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Gagal memproses dialog sokratis',
      },
      { status: 500 }
    );
  }
}
