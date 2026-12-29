import { NextResponse } from 'next/server';
import { z } from 'zod';
import { checkRateLimit } from '@/lib/rate-limit';
import {
  learningSession,
  activateTopic,
  learningFailure,
} from '@/lib/nglakoni/server';
import {
  continueSocraticDialogue,
  getSubtopicsForTopic,
} from '@/lib/ai/socratic-evaluator';
import type { LearningPathModule } from '@/lib/horizon/types';
import {
  mirrorDialogTurn,
  resolveLearnerConversationId,
} from '@/lib/horizon/wa-conversation';
import {
  capDialogueHistory,
  isDialogueHistoryOverflow,
  isNonLearningDialogueTurn,
  MAX_DIALOGUE_TURNS,
  type DialogueTurnLike,
} from '@/lib/horizon/dialogue-history';
import { classifyIntent } from '@/lib/horizon/zen-quiz-intent';
import {
  ACTIVE_TOPIC_COLUMNS,
  pickActiveTopic,
} from '@/lib/horizon/active-topic';
import type { ActiveTopicCandidate } from '@/lib/horizon/active-topic';
import { logSocraticSync } from '@/lib/horizon/sync-log';
import {
  isMetadataOnlyReflection,
  isZenQuizReflection,
} from '@/lib/horizon/service';
import {
  evaluateCircadianSchedule,
  getQuietHoursSoftReply,
} from '@/lib/horizon/circadian-guard';
import { sanitizeAiText } from '@/lib/ai/sanitize';
import { calculateEbbinghausRetention } from '@/lib/horizon/ebbinghaus';
import {
  ActiveRecallCardRow,
  computeRecallDue,
  ensureSubtopicRecallCards,
} from '@/lib/horizon/active-recall-service';

// Zod Schema for Socratic Chat Payload
const chatPayloadSchema = z
  .object({
    action: z.enum(['chat', 'switch_topic']).default('chat'),
    message: z
      .string()
      .trim()
      .max(1500, 'Pesan maksimal 1.500 karakter')
      .optional(),
    persona: z
      .enum(['sokratis', 'santai', 'sarkas', 'lecture'])
      .default('sokratis'),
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
  soft_mode?: boolean;
  non_scoring?: boolean;
  turn_kind?: string;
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

/**
 * Catat pertukaran Jam Tenang Sirkadian (DND) ke `result.dialogue_history`.
 *
 * Ditulis via update langsung — bukan RPC `socratic_record_turn` — karena RPC
 * itu selalu menaikkan `dialogue_version` (029:128): versi yang naik akan
 * membuat deep result jadi stale sehingga skor yang ditampilkan bergeser,
 * membatalkan job deep-evaluation yang sedang menunggu (038:210-215), dan
 * berisiko 409 pada POST berikutnya. Status, `answer`, `question`, `feedback`,
 * `reflections`, dan mirror CRM semua sengaja tidak disentuh: giliran tidur
 * bukan giliran belajar.
 *
 * Sebelumnya giliran ini tidak disimpan sama sekali, sehingga polling 4-detik
 * di /inbox menimpa pesan dengan riwayat server dan balasan "waktunya tidur"
 * lenyap dari layar — bertentangan dengan teks soft reply "Pesanmu saya catat".
 */
interface PersistNonLearningOptions {
  softMode?: boolean;
  nonScoring?: boolean;
  turnKind?: string;
  /**
   * Aktifkan optimistic guard pada `dialogue_version` + retry sekali baca-append
   * (dipakai turn tool agar tidak menimpa perubahan kanal lain). Mode quiet-hours
   * lama tetap memakai jalur update sederhana.
   */
  optimisticGuard?: boolean;
}

async function persistNonLearningTurn(
  db: Awaited<ReturnType<typeof learningSession>>['db'],
  learnerId: string,
  topicId: string | undefined,
  message: string | undefined,
  reply: string,
  opts: PersistNonLearningOptions = {}
): Promise<boolean> {
  if (!topicId || !message || !message.trim()) return false;

  const attempts = opts.optimisticGuard ? 2 : 1;

  for (let attemptIndex = 0; attemptIndex < attempts; attemptIndex++) {
    const { data: evalRow } = await db
      .from('module_evaluations')
      .select('id, result, dialogue_version')
      .eq('topic_id', topicId)
      .eq('learner_id', learnerId)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!evalRow?.id) return false;

    const existingResult = record(evalRow.result);
    const existingHistory = Array.isArray(existingResult.dialogue_history)
      ? (existingResult.dialogue_history as DialogueTurnLike[])
      : [];
    const nowIso = new Date().toISOString();
    const extraFields: Partial<DialogueTurnLike> = {
      soft_mode: opts.softMode === true,
      ...(opts.nonScoring
        ? { non_scoring: true, turn_kind: opts.turnKind || 'tool_action' }
        : {}),
    };
    const nextHistory = capDialogueHistory<DialogueTurnLike>([
      ...existingHistory,
      {
        role: 'learner',
        text: message.trim(),
        timestamp: nowIso,
        channel: 'web',
        ...extraFields,
      },
      {
        role: 'hermes',
        text: reply,
        timestamp: nowIso,
        channel: 'web',
        ...extraFields,
      },
    ]);

    const payload = {
      // Spread shallow: key `result` lain (score, covered_subtopics, dst.)
      // ikut terbawa, hanya dialogue_history yang diganti.
      result: { ...existingResult, dialogue_history: nextHistory },
      updated_at: nowIso,
    };

    if (!opts.optimisticGuard) {
      await db
        .from('module_evaluations')
        .update(payload)
        .eq('id', evalRow.id);
      return true;
    }

    const expectedVersion = Number(evalRow.dialogue_version);
    let query = db
      .from('module_evaluations')
      .update(payload)
      .eq('id', evalRow.id);
    if (Number.isFinite(expectedVersion)) {
      query = query.eq('dialogue_version', expectedVersion);
    }
    const { data: updatedRows, error } = await query.select('id');
    if (!error && Array.isArray(updatedRows) && updatedRows.length > 0) {
      return true;
    }
  }

  return false;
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
    const isPollMode = url.searchParams.get('poll') === '1';

    // 1 & 2. Fetch topics and resolve target topic efficiently
    let activeTopic: TopicRecord | null = null;
    let allTopics: ActiveTopicCandidate[] | null = null;

    if (requestedTopicId) {
      if (isPollMode) {
        // Mode polling ringan: cukup ambil topik yang diminta, lewati daftar semua
        // topics (sudah dimuat client saat mount / switch topik / fokus tab).
        const { data: specificRes } = await session.db
          .from('topics')
          .select('id, title, description, ai_modules, status, updated_at')
          .eq('id', requestedTopicId)
          .eq('learner_id', session.learnerId)
          .maybeSingle();
        activeTopic = specificRes;
        allTopics = null;
      } else {
        // Parallelize fetching all topics (for sidebar selector) and the explicitly requested topic
        const [allRes, specificRes] = await Promise.all([
          session.db
            .from('topics')
            .select(ACTIVE_TOPIC_COLUMNS)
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
      }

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
        .select(ACTIVE_TOPIC_COLUMNS)
        .eq('learner_id', session.learnerId)
        .order('last_activated_at', { ascending: false, nullsFirst: false })
        .order('updated_at', { ascending: false });
      allTopics = topicsData;

      // Ambil topik aktif lewat resolver bersama. Urutan resolver sengaja dibuat
      // SAMA dengan urutan lama jalur ini (last_activated_at DESC NULLS LAST,
      // lalu updated_at DESC) supaya topik yang terpilih tidak berubah sedikit
      // pun — yang diperbaiki hanya webhook WA, yang tadinya mengurutkan
      // `updated_at` saja sehingga bisa memilih topik BERBEDA saat ada >1 topik
      // `active` (mis. activation flow gagal).
      const chosenTopic = pickActiveTopic(allTopics);
      if (chosenTopic?.id) {
        const { data: selectedTopic } = await session.db
          .from('topics')
          .select(
            'id, title, description, ai_modules, status, updated_at, last_activated_at'
          )
          .eq('id', chosenTopic.id)
          .maybeSingle();
        activeTopic = selectedTopic;
      }

      // Blok "fallback terakhir" yang lama sudah tidak diperlukan:
      // `pickActiveTopic` selalu mengembalikan kandidat pertama bila tidak ada
      // satupun topik berstatus `active`, jadi `chosenTopic` hanya null ketika
      // daftar topik benar-benar kosong.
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

    // Kolom yang dibutuhkan untuk metrik ngroso — proyeksi ringan (tanpa `*`,
    // tanpa `rubric`) dipakai di jalur poll=1 dan fallback saat ensure gagal.
    const RECALL_COLUMNS =
      'id, learner_id, topic_id, prompt, retention_estimate, stability_hours, last_reviewed_at, created_at, subtopic, status, next_review_at, item_type';

    // 3. Fetch module_evaluations, missions, reflections, dan recall_items (atau
    // hasil ensure) secara parallel. Pembacaan baris evaluasi memakai
    // `updated_at DESC` (bukan `created_at`).
    // Alasannya: baris "hidup" ditandai oleh `updated_at` — `send-socratic:176`
    // dan cabang Sokratis webhook menyentuh kolom itu setiap kali menulis
    // giliran. Dengan begitu baris yang baru saja menerima jawaban pembelajar
    // (dan yang baru saja diset `awaiting_answer`) selalu terbaca di sini, sama
    // seperti sebelum perubahan ini.
    let recallItems: ActiveRecallCardRow[];

    const [evalRes, missionRes, reflectionRes, recallOrEnsure] =
      await Promise.all([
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
          .select(
            'id, reflection_notes, difficulty_rating, confidence_rating, energy_level, created_at'
          )
          .eq('topic_id', activeTopic.id)
          .eq('learner_id', session.learnerId)
          .order('created_at', { ascending: false })
          .limit(20),
        isPollMode
          ? session.db
              .from('recall_items')
              .select(RECALL_COLUMNS)
              .eq('topic_id', activeTopic.id)
              .eq('learner_id', session.learnerId)
              .then((res: { data: unknown }) => Array.isArray(res.data) ? (res.data as ActiveRecallCardRow[]) : [])
          : ensureSubtopicRecallCards(session.db, session.learnerId, {
              id: activeTopic.id,
              title: activeTopic.title,
              ai_modules: activeTopic.ai_modules,
            }, { throwOnFetchError: true }).then(
              (cards) => cards,
              (err) => {
                console.warn(
                  '[horizon/chat] ensure active recall cards warning:',
                  err
                );
                return null as ActiveRecallCardRow[] | null;
              }
            ),
      ]);

    const evalRecord = evalRes.data;
    const mission = missionRes.data;
    const reflectionRows = (
      Array.isArray(reflectionRes.data)
        ? reflectionRes.data
        : reflectionRes.data
          ? [reflectionRes.data]
          : []
    ) as Array<{
      id: string;
      reflection_notes: string | null;
      difficulty_rating: number | null;
      confidence_rating: number | null;
      energy_level: number | null;
      created_at: string;
    }>;
    // Refleksi kuis/metadata sistem bukan refleksi belajar mandiri; jangan
    // sampai membuka tahap Ngroso atau dianggap hasReflection.
    const reflection =
      reflectionRows.find(
        (row) =>
          !isZenQuizReflection(row.reflection_notes) &&
          !isMetadataOnlyReflection(row.reflection_notes)
      ) ?? null;

    // Hasilkan recallItems dari hasil ensure (mode penuh) atau baca ringan
    // (mode poll=1 / fallback saat ensure gagal).
    if (isPollMode) {
      recallItems = Array.isArray(recallOrEnsure) ? recallOrEnsure : [];
    } else if (recallOrEnsure !== null) {
      recallItems = recallOrEnsure;
    } else {
      // Fallback: ensure gagal, baca ringan supaya GET tetap mengembalikan 200
      // dengan activeRecallCount yang benar.
      const { data: fbData } = await session.db
        .from('recall_items')
        .select(RECALL_COLUMNS)
        .eq('topic_id', activeTopic.id)
        .eq('learner_id', session.learnerId);
      recallItems = fbData ?? [];
    }

    // 4. Extract subtopics from ai_modules Modul 01
    const dbModules = (activeTopic.ai_modules ?? []) as unknown as Array<
      Record<string, unknown>
    >;
    const mod01 = dbModules.find((m) => m.moduleNumber === '01');
    const socraticSubtopics: string[] =
      Array.isArray(mod01?.subtopics) && mod01.subtopics.length > 0
        ? (mod01.subtopics as unknown[]).filter(
            (s): s is string => typeof s === 'string' && s.trim().length > 0
          )
        : Array.isArray(mod01?.checklist) && mod01.checklist.length > 0
          ? (mod01.checklist as unknown[])
              .map((c) =>
                c && typeof c === 'object' && 'text' in c
                  ? String((c as { text: unknown }).text).trim()
                  : ''
              )
              .filter((s): s is string => s.length > 0)
          : getSubtopicsForTopic(activeTopic.title);

    const evalResult = record(evalRecord?.result);
    const deepResult = record(evalRecord?.deep_result);
    const hasCurrentDeepResult =
      Number(evalRecord?.deep_evaluated_version || 0) ===
        Number(evalRecord?.dialogue_version || 0) &&
      Number(evalRecord?.dialogue_version || 0) > 0 &&
      typeof deepResult.score === 'number';
    const coveredSubtopics: string[] = Array.isArray(
      evalResult.covered_subtopics
    )
      ? evalResult.covered_subtopics
      : [];

    // 5. Extract dialogue history
    const rawHistory: DialogueHistoryItem[] = Array.isArray(
      evalResult.dialogue_history
    )
      ? evalResult.dialogue_history
      : [];

    let formattedMessages = rawHistory.map((h, idx) => ({
      id: `turn-${idx}-${h.timestamp || idx}`,
      role: h.role === 'learner' ? ('user' as const) : ('assistant' as const),
      content: h.role === 'learner' ? h.text : sanitizeAiText(h.text),
      persona: 'sokratis' as const,
      // Pass the stored channel through untouched. The previous fallback
      // (`h.channel || (h.role === 'learner' ? 'web' : 'web')`) was always
      // 'web', so WhatsApp turns whose `channel` was missing — the
      // send-socratic seed, and any row written before the channel field
      // existed — were silently relabelled as web turns. Leaving it undefined
      // makes the UI render no channel badge, which is the honest answer.
      channel: h.channel,
      // Pertukaran Jam Tenang Sirkadian ditampilkan apa adanya — biar pengguna
      // tahu mengapa balasannya statis — tetapi tidak ikut dievaluasi.
      softMode: h.soft_mode === true,
      timestamp: h.timestamp
        ? new Date(h.timestamp).toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
          })
        : 'Sokratis',
      createdAt: h.timestamp || new Date().toISOString(),
    }));

    // If no history yet, seed with initial Hermes question
    if (formattedMessages.length === 0) {
      const initialQuestion =
        evalRecord?.question &&
        evalRecord.question
          .toLowerCase()
          .includes(activeTopic.title.toLowerCase())
          ? evalRecord.question
          : `Salam pembelajar. Topik yang sedang aktif di sprint belajarmu saat ini adalah **${activeTopic.title}**.\n\nMenurut pemahamanmu sendiri, sebenarnya apa itu ${activeTopic.title} dan apa peran utamanya?`;

      formattedMessages = [
        {
          id: 'msg-init',
          role: 'assistant' as const,
          content: sanitizeAiText(initialQuestion),
          persona: 'sokratis' as const,
          channel: 'web' as const,
          softMode: false,
          timestamp: 'Fajar Kognitif',
          createdAt: new Date().toISOString(),
        },
      ];
    }

    // Bukti sinkronisasi: id topik + baris yang dipakai untuk merender riwayat.
    // Bandingkan dengan baris `write` dari kanal WhatsApp untuk memastikan kedua
    // kanal menunjuk topik & baris evaluasi yang sama.
    logSocraticSync({
      action: 'read',
      source: 'web',
      topicId: activeTopic.id,
      evaluationId: evalRecord?.id ?? null,
      turnCount: formattedMessages.length,
    });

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
    const isNgertiPassed =
      evalRecord?.status === 'passed' || mod01?.status === 'completed';
    const ngertiScore =
      hasCurrentDeepResult && typeof deepResult.score === 'number'
        ? deepResult.score
        : typeof evalResult.score === 'number'
          ? evalResult.score
          : isNgertiPassed
            ? 1
            : 0;
    const rawEvaluationStatus = isNgertiPassed
      ? 'passed'
      : evalRecord?.deep_evaluation_status || 'idle';
    const evaluationStatus =
      rawEvaluationStatus === 'idle' || rawEvaluationStatus === 'completed'
        ? 'awaiting_answer'
        : rawEvaluationStatus;

    const isNglakoniUnlocked = isNgertiPassed;
    const isNglakoniVerified =
      latestProof?.status === 'verified' || mission?.status === 'completed';
    const nglakoniStatus = isNglakoniVerified
      ? 'verified'
      : latestProof?.status === 'pending'
        ? 'pending'
        : isNglakoniUnlocked
          ? 'ready'
          : 'locked';

    // Hanya kartu subtopik (item_type='quiz_pack') yang dihitung sebagai
    // Active Recall; bank soal (mcq/essay) tidak pernah masuk metrik ini.
    const nowMs = Date.now();
    const cards = (recallItems || [])
      .filter((item) => (item.item_type ?? 'quiz_pack') === 'quiz_pack')
      .map((item) => {
        const decay = calculateEbbinghausRetention({
          lastReviewedAt: item.last_reviewed_at,
          createdAt: item.created_at,
          stabilityHours: item.stability_hours,
          baseRetention: item.retention_estimate,
          referenceNowMs: nowMs,
        });
        return {
          decay,
          isDue: computeRecallDue({
            isPreserved: decay.isPreserved,
            nextReviewAt: item.next_review_at,
            nowMs,
          }),
        };
      });
    const avgRetention =
      cards.length > 0
        ? Math.round(
            cards.reduce((acc, card) => acc + card.decay.retentionPercent, 0) /
              cards.length
          )
        : 0;
    const dueReviews = cards.filter((card) => card.isDue).length;

    // Tahap 03 (Ngroso) resmi terbuka hanya setelah Modul 02 (Nglakoni)
    // terverifikasi. Kuis Zen Focus tetap bisa dikerjakan kapan saja sebagai
    // latihan, tetapi tidak mengesahkan Modul 03 sebelum gate ini terpenuhi.
    const isNgrosoUnlocked = isNglakoniVerified;
    const hasReflection = isNgrosoUnlocked && !!reflection;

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
        hasReflection,
        confidenceRating: hasReflection ? reflection?.confidence_rating || null : null,
        retentionRate: avgRetention,
        activeRecallCount: cards.length,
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
    return NextResponse.json({
      success: true,
      data: { activeTopic: null, availableTopics: [], messages: [] },
    });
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
          error:
            'Batas frekuensi tercapai. Tarik napas sejenak sebelum mengirim pesan kembali.',
          resetInMs: rateLimit.reset - Date.now(),
        },
        { status: 429 }
      );
    }

    // 2. Validate Payload
    const json = await req.json();
    const parseResult = chatPayloadSchema.safeParse(json);
    if (!parseResult.success) {
      const errorMsg =
        parseResult.error.issues[0]?.message || 'Format pesan tidak valid';
      return NextResponse.json(
        { success: false, error: errorMsg },
        { status: 400 }
      );
    }

    const { action, message, persona, topicId } = parseResult.data;

    // Handle topic switching action
    if (action === 'switch_topic') {
      if (!topicId) {
        return NextResponse.json(
          { success: false, error: 'topicId wajib disertakan' },
          { status: 400 }
        );
      }

      const result = await activateTopic(session, topicId);
      return NextResponse.json({
        success: true,
        message: 'Topik aktif berhasil dialihkan',
        activeTopicId: result.topicId,
      });
    }

    // 2.5 Circadian soft-mode: tahan dialog di quiet hours, tapi tetap layani secara ramah
    const { data: circadianProfile } = await session.db
      .from('learners')
      .select('timezone, dnd_start_time, active_start_time, scheduler_mode')
      .eq('id', session.learnerId)
      .maybeSingle();

    const circadianEval = evaluateCircadianSchedule({
      timezone: circadianProfile?.timezone,
      dndStartTime: circadianProfile?.dnd_start_time,
      activeStartTime: circadianProfile?.active_start_time,
      schedulerMode: circadianProfile?.scheduler_mode,
    });

    if (circadianEval.isQuietHours) {
      const softReply = getQuietHoursSoftReply('web');
      try {
        await persistNonLearningTurn(
          session.db,
          session.learnerId,
          topicId,
          message,
          softReply,
          { softMode: true }
        );
      } catch (err) {
        // Best-effort: kegagalan pencatatan tidak boleh menahan balasan DND.
        console.warn(
          '[Socratic Chat] quiet-hours turn tidak berhasil dicatat:',
          err instanceof Error ? err.message : String(err)
        );
      }
      return NextResponse.json({
        success: true,
        data: {
          reply: softReply,
          softMode: true,
          status: 'quiet_hours',
          persona,
          timestamp: new Date().toISOString(),
        },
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

    // Gate intent kuis Zen Focus: hanya pesan yang cocok yang boleh mencoba
    // jalur native function calling. Chat Sokratis normal tidak berubah.
    const classification = await classifyIntent(message ?? '', {
      learnerId: session.learnerId,
    });
    const isQuizIntent = classification.intent === 'quiz';
    let learnerTopicsForTool: Array<{
      id: string;
      title: string;
      status?: string | null;
    }> = [];
    if (isQuizIntent) {
      try {
        const { data: topicRows } = await session.db
          .from('topics')
          .select('id, title, status')
          .eq('learner_id', session.learnerId)
          .order('updated_at', { ascending: false })
          .limit(50);
        const rows = Array.isArray(topicRows)
          ? topicRows
          : topicRows
            ? [topicRows]
            : [];
        learnerTopicsForTool = rows
          .filter(
            (t) =>
              t &&
              typeof t === 'object' &&
              typeof (t as { id?: unknown }).id === 'string' &&
              typeof (t as { title?: unknown }).title === 'string'
          )
          .slice(0, 50)
          .map((t) => ({
            id: String((t as { id: unknown }).id),
            title: String((t as { title: unknown }).title),
            status:
              typeof (t as { status?: unknown }).status === 'string'
                ? String((t as { status: string }).status)
                : null,
          }));
      } catch (err) {
        console.warn(
          '[Socratic Chat] gagal memuat katalog topik untuk tool kuis:',
          err instanceof Error ? err.message : String(err)
        );
      }
    }

    // 4. Find or create module_evaluations record
    // `updated_at DESC` — sama seperti pembacaan di langkah 3 (lihat alasannya di
    // sana): baris "hidup" ditandai oleh `updated_at`.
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
      Array.isArray(existingResult.dialogue_history) &&
      existingResult.dialogue_history.length > 0
        ? [...existingResult.dialogue_history]
        : [
            {
              role: 'hermes',
              text: attempt?.question || defaultQuestion,
              timestamp: new Date().toISOString(),
              channel: 'web',
            },
          ];

    const coveredSubtopics: string[] = Array.isArray(
      existingResult.covered_subtopics
    )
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

    const turnCount = dialogueHistory.filter(
      (t) => t.role === 'learner' && !isNonLearningDialogueTurn(t)
    ).length;

    // Sub-topik kurikulum dari ai_modules Modul 01
    const dbModules = (activeTopic.ai_modules ?? []) as unknown as Array<
      Record<string, unknown>
    >;
    const mod01 = dbModules.find((m) => m.moduleNumber === '01');
    const socraticSubtopics: string[] = Array.isArray(mod01?.subtopics)
      ? (mod01.subtopics as unknown[]).filter(
          (s): s is string => typeof s === 'string'
        )
      : [];

    // 5. Evaluasi Sokratis terpadu (sama persis dengan engine WhatsApp).
    // Giliran soft-mode (Jam Tenang) disimpan di riwayat tapi dikeluarkan dari
    // perhitungan: mereka bukan giliran belajar dan tidak boleh menggeser
    // turnCount maupun prompt evaluator.
    const evaluatedHistory = dialogueHistory.filter(
      (t) => !isNonLearningDialogueTurn(t)
    );
    const dialogueResult = await continueSocraticDialogue({
      topicTitle: activeTopic.title,
      history: evaluatedHistory.slice(0, -1).map((h) => ({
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
      zenFocusTool: isQuizIntent
        ? {
            enabled: true,
            context: {
              db: session.db,
              learnerId: session.learnerId,
              activeTopicId: activeTopic.id,
              activeTopicTitle: activeTopic.title,
            },
            learnerTopics: learnerTopicsForTool,
          }
        : undefined,
    });

    // Turn aksi tool (mulai kuis Zen Focus): non-belajar. Tidak lewat
    // socratic_record_turn, tidak menulis refleksi, tidak enqueue deep
    // evaluation, dan tidak menaikkan dialogue_version. Riwayat tetap
    // ditambahkan best-effort dengan optimistic guard.
    if (dialogueResult.isToolTurn || dialogueResult.quizStarted) {
      try {
        await persistNonLearningTurn(
          session.db,
          session.learnerId,
          activeTopic.id,
          messageText,
          dialogueResult.hermesReply,
          {
            nonScoring: true,
            turnKind: 'tool_action',
            softMode: false,
            optimisticGuard: true,
          }
        );
      } catch (err) {
        // Best-effort: kegagalan mencatat riwayat tidak boleh menggagalkan kuis.
        console.warn(
          '[Socratic Chat] tool turn tidak berhasil dicatat ke riwayat:',
          err instanceof Error ? err.message : String(err)
        );
      }

      return NextResponse.json({
        success: true,
        data: {
          reply: dialogueResult.hermesReply,
          persona,
          provider: dialogueResult.provider,
          score: 0,
          isCompleted: false,
          coveredSubtopics,
          newlyCoveredSubtopics: [],
          sentiment: dialogueResult.sentiment,
          scoreIsProvisional: false,
          evaluation: {
            status: 'awaiting_answer',
            dialogueVersion: Number(attempt?.dialogue_version || 0),
            authoritative: false,
          },
          ...(dialogueResult.quizStarted
            ? {
                quiz: dialogueResult.quizStarted.publicQuiz,
                toolAction: 'start_zen_focus_quiz',
              }
            : {}),
          quotaExceeded: dialogueResult.isQuotaExceeded || undefined,
          quotaResetAt: dialogueResult.quotaResetAt,
          timestamp: new Date().toISOString(),
        },
      });
    }

    const mergedCoveredSubtopics = [
      ...new Set([
        ...coveredSubtopics,
        ...dialogueResult.newlyCoveredSubtopics,
      ]),
    ];

    // Append Hermes reply turn
    dialogueHistory.push({
      role: 'hermes',
      text: dialogueResult.hermesReply,
      timestamp: new Date().toISOString(),
      channel: 'web',
    });

    const isCompleted = Boolean(dialogueResult.isCompleted);
    // Giliran kuota-habis: pesan pembelajar tetap tersimpan, tapi balasannya
    // bukan evaluasi — jangan polusi refleksi/CRM dengannya.
    const isQuotaTurn = Boolean(dialogueResult.isQuotaExceeded);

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
      llm_proposal_rejected: Boolean(dialogueResult.llmProposalRejected),
    };
    const cappedHistory = capDialogueHistory(dialogueHistory);
    const { data: persistedTurn, error: persistError } = await session.db.rpc(
      'socratic_record_turn',
      {
        p_user: session.userId,
        p_topic_id: activeTopic.id,
        p_expected_version: Number(attempt?.dialogue_version || 0),
        p_message: messageText,
        p_persona: persona,
        // Keep the payload inside the RPC's 24-entry guard (029). The WhatsApp
        // webhook writes dialogue_history without that guard, so a long
        // WhatsApp-only session can leave the stored array over the limit — and
        // then every web turn is rejected with 23514 until it is trimmed. Capping
        // here re-normalises the row on the next web turn instead of staying
        // permanently stuck.
        p_dialogue_history: cappedHistory,
        p_quick_result: quickResult,
        p_enqueue_deep: isCompleted && workerEnabled,
      }
    );

    if (isDialogueHistoryOverflow(dialogueHistory)) {
      console.warn(
        `[Socratic Chat] dialogue_history trimmed to ${MAX_DIALOGUE_TURNS} turns for topic ${activeTopic.id} (older turns remain in the messages table).`
      );
    }

    if (persistError || !persistedTurn) {
      const status =
        persistError?.code === '40001'
          ? 409
          : persistError?.code === '42501'
            ? 403
            : persistError?.code === 'P0002'
              ? 404
              : persistError?.code === '23514'
                ? // RPC rejected the payload shape (500 would misreport a client
                  // input problem as a server crash — the same mapping the shared
                  // `command()` helper uses for control_violation).
                  422
                : 500;
      return NextResponse.json(
        {
          success: false,
          error:
            status === 409
              ? 'Dialog telah berubah dari kanal lain. Muat ulang topik sebelum mengirim kembali.'
              : 'Dialog tidak dapat disimpan secara durable. Silakan coba lagi.',
        },
        { status }
      );
    }

    // Bukti sinkronisasi: garis log ini memuat topik + baris yang dipakai jalur
    // web, sehingga bisa dibandingkan langsung dengan baris `write` milik
    // webhook WhatsApp di log yang sama. `attemptId` dikembalikan RPC (029:158).
    logSocraticSync({
      action: 'write',
      source: 'web',
      topicId: activeTopic.id,
      evaluationId: (persistedTurn as { attemptId?: string }).attemptId ?? null,
      turnCount: cappedHistory.length,
      channel: 'web',
      note: cappedHistory.length < dialogueHistory.length ? 'trimmed' : null,
    });

    const evaluationStatus =
      persistedTurn.evaluationStatus === 'idle'
        ? 'awaiting_answer'
        : persistedTurn.evaluationStatus;

    if (isCompleted && !workerEnabled) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Validasi mendalam Hermes sedang dinonaktifkan. Jawaban tersimpan, tetapi Modul 02 belum dapat dibuka.',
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

    // 7. Pencatatan ganda ke reflections dan CRM messages (best-effort).
    // Dilewati untuk giliran kuota-habis: balasannya bukan evaluasi, jadi
    // tidak boleh menulis refleksi belajar darinya.
    if (!isQuotaTurn) {
      try {
        const sent = dialogueResult.sentiment;
        const energy =
          sent?.state === 'Tenang'
            ? 5
            : sent?.state === 'Lelah'
              ? 2
              : sent?.state === 'Overwhelmed'
                ? 2
                : 4;
        const diff = sent?.cognitive_friction_detected ? 4 : 2;
        const conf = Math.min(
          5,
          Math.max(1, Math.round(dialogueResult.score * 5))
        );
        const emotionTag = sent?.state
          ? `[Emosi: ${sent.state}] [Calm: ${sent.calm_score}%] `
          : '';

        await session.db.from('reflections').insert({
          learner_id: session.learnerId,
          topic_id: activeTopic.id,
          reflection_notes: `${emotionTag}[Analisis Hermes Web]: ${dialogueResult.feedback}`,
          difficulty_rating: diff,
          confidence_rating: conf,
          energy_level: energy,
        });

        // Cerminkan giliran ini ke percakapan CRM milik learner sendiri
        // (identitas WhatsApp → kontak → percakapan). Blok sebelumnya menulis ke
        // conversation terbaru milik akun, sehingga dialog seorang learner bisa
        // mendarat di thread kontak lain.
        const targetConversationId = await resolveLearnerConversationId(
          session.db,
          {
            learnerId: session.learnerId,
            accountId: session.accountId,
          }
        );

        if (targetConversationId) {
          await mirrorDialogTurn(session.db, {
            accountId: session.accountId,
            conversationId: targetConversationId,
            learnerText: messageText,
            hermesText: dialogueResult.hermesReply,
          });
        }
      } catch (logErr) {
        console.warn('[Socratic Chat] CRM sync note:', logErr);
      }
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
        // Kuota habis: dipakai UI untuk menandai balasan ini (bukan error —
        // pembelajar tidak perlu "mengirim ulang", hanya menunggu reset).
        quotaExceeded: isQuotaTurn || undefined,
        quotaResetAt: dialogueResult.quotaResetAt,
        timestamp: new Date().toISOString(),
      },
    });
  } catch (error) {
    // Delegate the status mapping to the shared helper: `LearningError` carries
    // its own status (401 unauthenticated, 403 read-only role, 409 stale
    // dialogue version, 422 invalid input) while everything else falls back to
    // 500 with a generic message. Hardcoding 500 here made an expired session
    // look like a server crash — to the client and to monitoring alike.
    console.error('[Socratic Chat Error]', error);
    return learningFailure(error);
  }
}
