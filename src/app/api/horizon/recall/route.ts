import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import {
  getOrCreateLearnerId,
  ZEN_QUIZ_REFLECTION_PREFIX,
} from '@/lib/horizon/service';
import { supabaseAdmin } from '@/lib/supabase/admin';
import {
  generateZenQuiz,
  evaluateZenQuizEssay,
  validateGeneratedZenQuiz,
} from '@/lib/ai/zen-quiz-generator';
import {
  calculateEbbinghausRetention,
  calculateNextStability,
  ACTIVE_RECALL_CONFIG,
} from '@/lib/horizon/ebbinghaus';
import {
  extractAdaptiveSignals,
  rankFocusSubtopics,
  type AdaptiveQuizSignals,
} from '@/lib/horizon/zen-quiz-adaptive';
import {
  createZenQuizAttemptToken,
  verifyZenQuizAttemptToken,
} from '@/lib/horizon/zen-quiz-attempt';
import {
  hashQuizItem,
  parseMcqRubric,
  parseEssayRubric,
  serializeMcqRubric,
  serializeEssayRubric,
  type McqBankRubric,
  type EssayBankRubric,
} from '@/lib/horizon/zen-quiz-bank';

const FALLBACK_AUTH_ID = '00000000-0000-0000-0000-000000000001';
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DEFAULT_SUBTOPICS = [
  'Konsolidasi Memori Jangka Panjang',
  'Spaced Retrieval & Decay Rate',
  'Penguatan Sinapsis Melalui Active Recall',
];
const DEFAULT_TOPIC_TITLE = 'Hukum Hebbian & Konsolidasi Sinapsis';
const DEFAULT_MISSION_TITLE = 'Aksi Nyata Pemrograman Reflektif';

interface RecallItemRow {
  id: string;
  learner_id: string;
  topic_id: string | null;
  prompt: string;
  rubric: string | null;
  item_type?: string | null;
  subtopic?: string | null;
  content_hash?: string | null;
  retention_estimate?: number | null;
  stability_hours?: number | null;
  last_reviewed_at?: string | null;
  created_at?: string | null;
  status?: string | null;
}

interface TopicRow {
  id: string;
  title: string;
  description?: string | null;
  ai_modules?: unknown;
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function extractTopicSubtopics(topic: TopicRow | null): string[] {
  if (!topic) return [...DEFAULT_SUBTOPICS];
  const modules = Array.isArray(topic.ai_modules)
    ? (topic.ai_modules as Array<Record<string, unknown>>)
    : [];
  const mod01 =
    modules.find((m) => m?.moduleNumber === '01' || m?.moduleNumber === 1) ??
    modules[0];
  const raw = mod01 && Array.isArray(mod01.subtopics) ? mod01.subtopics : [];
  const subtopics = raw
    .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    .map((s) => s.trim())
    .slice(0, 12);
  return subtopics.length > 0 ? subtopics : [...DEFAULT_SUBTOPICS];
}

function extractMissionTitle(topic: TopicRow | null): string {
  if (!topic) return DEFAULT_MISSION_TITLE;
  const modules = Array.isArray(topic.ai_modules)
    ? (topic.ai_modules as Array<Record<string, unknown>>)
    : [];
  const mod02 =
    modules.find((m) => m?.moduleNumber === '02' || m?.moduleNumber === 2) ??
    modules[1];
  return typeof mod02?.title === 'string' && mod02.title.trim()
    ? mod02.title
    : DEFAULT_MISSION_TITLE;
}

async function getDbAndLearner(): Promise<{
  dbClient: SupabaseClient | null;
  authUserId: string;
  learnerId: string | null;
}> {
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

  let dbClient: SupabaseClient | null;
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
 * Gate Modul 02 (Nglakoni): Modul 03 hanya boleh disahkan bila misi selesai
 * atau bukti karya sudah terverifikasi (nglakoni-v1) untuk topik learner ini.
 */
async function isNglakoniVerifiedForTopic(
  dbClient: SupabaseClient,
  learnerId: string,
  topicId: string | null
): Promise<boolean> {
  if (!topicId) return false;
  const { data: mission, error: missionErr } = await dbClient
    .from('missions')
    .select('id, status')
    .eq('topic_id', topicId)
    .eq('learner_id', learnerId)
    .maybeSingle();
  if (missionErr) {
    console.warn('[horizon/recall] mission check warning:', missionErr.message);
    return false;
  }
  if (!mission) return false;
  if (mission.status === 'completed') return true;

  const { data: proof, error: proofErr } = await dbClient
    .from('proof_attempts')
    .select('id, status, verifier_version')
    .eq('mission_id', mission.id)
    .eq('learner_id', learnerId)
    .eq('status', 'verified')
    .eq('verifier_version', 'nglakoni-v1')
    .limit(1)
    .maybeSingle();
  if (proofErr) {
    console.warn('[horizon/recall] proof check warning:', proofErr.message);
    return false;
  }
  return Boolean(proof);
}

async function fetchBankItems(
  dbClient: SupabaseClient,
  learnerId: string,
  topicId: string | null
): Promise<RecallItemRow[]> {
  let query = dbClient
    .from('recall_items')
    .select('*')
    .eq('learner_id', learnerId)
    .in('item_type', ['mcq', 'essay']);
  query = topicId ? query.eq('topic_id', topicId) : query.is('topic_id', null);
  const { data, error } = await query;
  if (error) {
    console.warn('[horizon/recall] fetch bank items warning:', error.message);
    return [];
  }
  return (data ?? []) as RecallItemRow[];
}

function currentRetention(row: RecallItemRow): number {
  return calculateEbbinghausRetention({
    lastReviewedAt: row.last_reviewed_at,
    createdAt: row.created_at,
    stabilityHours: row.stability_hours,
    baseRetention: row.retention_estimate,
  }).retention;
}

function buildRetentionBySubtopic(items: RecallItemRow[]): Record<string, number> {
  const totals: Record<string, { sum: number; count: number }> = {};
  for (const row of items) {
    const subtopic = (row.subtopic || '').trim().toLowerCase();
    if (!subtopic) continue;
    const retention = currentRetention(row);
    if (!totals[subtopic]) totals[subtopic] = { sum: 0, count: 0 };
    totals[subtopic].sum += retention;
    totals[subtopic].count += 1;
  }
  const result: Record<string, number> = {};
  for (const [key, value] of Object.entries(totals)) {
    result[key] = value.sum / value.count;
  }
  return result;
}

interface ParsedBankMcq {
  row: RecallItemRow;
  rubric: McqBankRubric;
}

interface ParsedBankEssay {
  row: RecallItemRow;
  rubric: EssayBankRubric;
}

function pickQuizItems(
  items: RecallItemRow[],
  focusSubtopics: string[],
  preferItemIds: Set<string> = new Set()
): { mcqs: ParsedBankMcq[]; essay: ParsedBankEssay | null } {
  const mcqs: ParsedBankMcq[] = [];
  const essays: ParsedBankEssay[] = [];

  for (const row of items) {
    if (row.item_type === 'mcq') {
      const rubric = parseMcqRubric(row.rubric);
      if (rubric) mcqs.push({ row, rubric });
    } else if (row.item_type === 'essay') {
      const rubric = parseEssayRubric(row.rubric);
      if (rubric) essays.push({ row, rubric });
    }
  }

  const compare = <T extends { row: RecallItemRow; rubric: { subtopic?: string | null; origin?: string } }>(
    a: T,
    b: T
  ) => {
    const aPrefer = preferItemIds.has(a.row.id) ? 0 : 1;
    const bPrefer = preferItemIds.has(b.row.id) ? 0 : 1;
    if (aPrefer !== bPrefer) return aPrefer - bPrefer;

    const aFallback = a.rubric.origin === 'fallback' ? 1 : 0;
    const bFallback = b.rubric.origin === 'fallback' ? 1 : 0;
    if (aFallback !== bFallback) return aFallback - bFallback;

    const aSubtopic = (a.row.subtopic || a.rubric.subtopic || '').toLowerCase();
    const bSubtopic = (b.row.subtopic || b.rubric.subtopic || '').toLowerCase();
    const aFocus = focusSubtopics.findIndex((s) => s.toLowerCase() === aSubtopic);
    const bFocus = focusSubtopics.findIndex((s) => s.toLowerCase() === bSubtopic);
    const aPriority = aFocus >= 0 ? aFocus : focusSubtopics.length;
    const bPriority = bFocus >= 0 ? bFocus : focusSubtopics.length;
    if (aPriority !== bPriority) return aPriority - bPriority;

    const aRetention = currentRetention(a.row);
    const bRetention = currentRetention(b.row);
    if (aRetention !== bRetention) return aRetention - bRetention;

    const aReviewed = a.row.last_reviewed_at
      ? new Date(a.row.last_reviewed_at).getTime()
      : 0;
    const bReviewed = b.row.last_reviewed_at
      ? new Date(b.row.last_reviewed_at).getTime()
      : 0;
    if (aReviewed !== bReviewed) return aReviewed - bReviewed;

    return a.row.id.localeCompare(b.row.id);
  };

  mcqs.sort(compare);
  essays.sort(compare);

  return {
    mcqs: mcqs.slice(0, 3),
    essay: essays[0] ?? null,
  };
}

async function insertGeneratedBankItems(input: {
  dbClient: SupabaseClient;
  learnerId: string;
  topicId: string | null;
  topicTitle: string;
  subtopics: string[];
  missionTitle: string;
  signals: AdaptiveQuizSignals;
  focusSubtopics: string[];
  existingHashes: Set<string>;
}): Promise<Set<string>> {
  const {
    dbClient,
    learnerId,
    topicId,
    topicTitle,
    subtopics,
    missionTitle,
    signals,
    focusSubtopics,
    existingHashes,
  } = input;

  const quiz = await generateZenQuiz(topicTitle, subtopics, missionTitle, {
    learnerId,
    adaptive: { signals, focusSubtopics },
  });

  // Quality gate: jangan pernah simpan soal yang tidak lolos validasi struktur.
  const gate = validateGeneratedZenQuiz(quiz);
  if (!gate.valid) {
    console.warn('[horizon/recall] Generated quiz failed quality gate:', gate.errors);
    return new Set();
  }

  const origin = quiz.origin === 'fallback' ? 'fallback' : 'ai';
  const rows: Array<Record<string, unknown>> = [];
  const insertedHashes = new Set<string>();

  quiz.mcqs.forEach((mcq, idx) => {
    const hash = hashQuizItem('mcq', mcq.question);
    if (existingHashes.has(hash) || insertedHashes.has(hash)) return;
    const subtopic =
      focusSubtopics[idx % Math.max(1, focusSubtopics.length)] ??
      subtopics[idx % Math.max(1, subtopics.length)] ??
      null;
    rows.push({
      learner_id: learnerId,
      topic_id: topicId,
      prompt: mcq.question,
      rubric: serializeMcqRubric(mcq, { subtopic, origin }),
      item_type: 'mcq',
      subtopic,
      content_hash: hash,
      source_refs: [],
      retention_estimate: 0.45,
      stability_hours: ACTIVE_RECALL_CONFIG.DEFAULT_STABILITY_HOURS,
      status: 'fog',
    });
    insertedHashes.add(hash);
  });

  const essayHash = hashQuizItem('essay', quiz.essay.question);
  if (!existingHashes.has(essayHash) && !insertedHashes.has(essayHash)) {
    const subtopic =
      focusSubtopics[0] ?? subtopics[0] ?? null;
    rows.push({
      learner_id: learnerId,
      topic_id: topicId,
      prompt: quiz.essay.question,
      rubric: serializeEssayRubric(quiz.essay, { subtopic, origin }),
      item_type: 'essay',
      subtopic,
      content_hash: essayHash,
      source_refs: [],
      retention_estimate: 0.45,
      stability_hours: ACTIVE_RECALL_CONFIG.DEFAULT_STABILITY_HOURS,
      status: 'fog',
    });
    insertedHashes.add(essayHash);
  }

  if (rows.length === 0) return new Set();

  const { data, error } = await dbClient
    .from('recall_items')
    .insert(rows)
    .select('id, content_hash');
  if (error) {
    // Bisa terjadi race unique constraint; item yang sudah ada akan dipakai
    // lewat fetch ulang di pemanggil.
    console.warn('[horizon/recall] insert bank items warning:', error.message);
    return new Set();
  }
  const newIds = new Set<string>();
  for (const created of (data ?? []) as Array<{ id?: string; content_hash?: string }>) {
    if (typeof created.id === 'string') newIds.add(created.id);
  }
  return newIds;
}

/**
 * GET: Sajikan 3 MCQ + 1 Essay dari bank soal server (tanpa kunci jawaban).
 * Bila bank belum cukup, generate 1 batch lewat AiGateway lalu simpan ke bank.
 */
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const requestedTopicId = searchParams.get('topicId');
    const forceRegenerate = searchParams.get('regenerate') === 'true';

    const { dbClient, learnerId } = await getDbAndLearner();
    if (!dbClient || !learnerId) {
      return NextResponse.json(
        { success: false, error: 'Sesi pembelajar tidak tersedia untuk memuat bank soal.' },
        { status: 503 }
      );
    }

    let targetTopic: TopicRow | null = null;
    if (requestedTopicId && UUID_REGEX.test(requestedTopicId)) {
      const { data: topic } = await dbClient
        .from('topics')
        .select('id, title, description, ai_modules')
        .eq('id', requestedTopicId)
        .eq('learner_id', learnerId)
        .maybeSingle();
      targetTopic = (topic as TopicRow | null) ?? null;
    }

    if (!targetTopic) {
      const { data: latestTopic } = await dbClient
        .from('topics')
        .select('id, title, description, ai_modules')
        .eq('learner_id', learnerId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      targetTopic = (latestTopic as TopicRow | null) ?? null;
    }

    const topicTitle = targetTopic?.title || DEFAULT_TOPIC_TITLE;
    const subtopics = extractTopicSubtopics(targetTopic);
    const missionTitle = extractMissionTitle(targetTopic);

    // Sinyal adaptif dari percakapan/evaluasi Sokratis yang sudah tersimpan.
    let signals: AdaptiveQuizSignals = extractAdaptiveSignals(null);
    if (targetTopic?.id) {
      const { data: evalRow } = await dbClient
        .from('module_evaluations')
        .select('result, deep_result')
        .eq('learner_id', learnerId)
        .eq('topic_id', targetTopic.id)
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (evalRow) {
        const row = record(evalRow);
        signals = extractAdaptiveSignals(row.result, row.deep_result);
      }
    }

    const bankTopicId = targetTopic?.id ?? null;
    let bankItems = await fetchBankItems(dbClient, learnerId, bankTopicId);
    const retentionBySubtopic = buildRetentionBySubtopic(bankItems);
    const focusSubtopics = rankFocusSubtopics({
      subtopics,
      signals,
      retentionBySubtopic,
    });

    let selected = pickQuizItems(bankItems, focusSubtopics);
    let newItemIds = new Set<string>();

    if (
      forceRegenerate ||
      selected.mcqs.length < 3 ||
      !selected.essay
    ) {
      const existingHashes = new Set(
        bankItems
          .map((i) => i.content_hash)
          .filter((h): h is string => typeof h === 'string' && h.length > 0)
      );
      newItemIds = await insertGeneratedBankItems({
        dbClient,
        learnerId,
        topicId: bankTopicId,
        topicTitle,
        subtopics,
        missionTitle,
        signals,
        focusSubtopics,
        existingHashes,
      });
      bankItems = await fetchBankItems(dbClient, learnerId, bankTopicId);
      selected = pickQuizItems(bankItems, focusSubtopics, newItemIds);
    }

    // Kunci jawaban tidak pernah dikirim ke client.
    if (selected.mcqs.length < 3 || !selected.essay) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Bank soal belum siap. Layanan AI mungkin sedang tidak tersedia; coba lagi beberapa saat lagi.',
        },
        { status: 503 }
      );
    }

    const itemIds = [
      ...selected.mcqs.map((m) => m.row.id),
      selected.essay.row.id,
    ];
    const attemptId = randomUUID();
    const attemptToken = createZenQuizAttemptToken({
      attemptId,
      learnerId,
      topicId: targetTopic?.id ?? null,
      itemIds,
    });

    const retentionValues = [
      ...selected.mcqs.map((m) => currentRetention(m.row)),
      currentRetention(selected.essay.row),
    ];
    const avgRetention =
      retentionValues.reduce((sum, value) => sum + value, 0) /
      Math.max(1, retentionValues.length);

    return NextResponse.json({
      success: true,
      topicId: targetTopic?.id || 'temp-topic',
      topicTitle,
      attemptToken,
      retentionEstimate: Number(avgRetention.toFixed(4)),
      questions: {
        mcqs: selected.mcqs.map(({ row, rubric }) => ({
          id: row.id,
          question: row.prompt,
          options: rubric.options,
        })),
        essay: {
          id: selected.essay.row.id,
          question: selected.essay.row.prompt,
          rubric: selected.essay.rubric.rubric,
        },
      },
      adaptive: {
        focusSubtopics,
        coveredSubtopics: signals.coveredSubtopics,
        criticalMisconception: signals.criticalMisconception,
        sentimentState: signals.sentimentState,
      },
    });
  } catch (error) {
    console.error('[horizon/recall GET] Error:', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Gagal memuat kuis Zen Focus',
      },
      { status: 500 }
    );
  }
}

/**
 * POST:
 *  - Zen Focus Quiz submission (attemptToken + jawaban; dinilai server)
 *  - Pengiriman skor recall langsung dari client sudah ditutup (410).
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { dbClient, learnerId } = await getDbAndLearner();

    // -------------------------------------------------------------
    // Branch 1: Zen Focus Quiz Multi-Question Submission
    // -------------------------------------------------------------
    if (
      body.attemptToken !== undefined ||
      body.mcqAnswers !== undefined ||
      body.essayAnswer !== undefined
    ) {
      const attemptPayload = verifyZenQuizAttemptToken(body.attemptToken);
      if (!attemptPayload) {
        return NextResponse.json(
          { success: false, error: 'Sesi kuis tidak valid atau sudah kedaluwarsa. Muat ulang kuis.' },
          { status: 401 }
        );
      }
      if (!dbClient || !learnerId) {
        return NextResponse.json(
          { success: false, error: 'Sesi pembelajar tidak tersedia.' },
          { status: 503 }
        );
      }
      if (attemptPayload.learnerId !== learnerId) {
        return NextResponse.json(
          { success: false, error: 'Sesi kuis bukan milik pembelajar ini.' },
          { status: 403 }
        );
      }

      const mcqAnswers: unknown[] = Array.isArray(body.mcqAnswers) ? body.mcqAnswers : [];
      const essayAnswer: string = String(body.essayAnswer || '').trim();

      const uniqueIds = Array.from(new Set(attemptPayload.itemIds));
      if (uniqueIds.length !== attemptPayload.itemIds.length) {
        return NextResponse.json(
          { success: false, error: 'Daftar soal kuis tidak valid' },
          { status: 400 }
        );
      }

      const { data: rowsData, error: fetchErr } = await dbClient
        .from('recall_items')
        .select('*')
        .in('id', uniqueIds)
        .eq('learner_id', learnerId);
      if (fetchErr) {
        console.error('[horizon/recall POST] fetch items error:', fetchErr.message);
        return NextResponse.json(
          { success: false, error: 'Gagal memuat soal kuis dari server' },
          { status: 500 }
        );
      }

      const rows = (rowsData ?? []) as RecallItemRow[];
      const rowById = new Map(rows.map((r) => [r.id, r]));
      const orderedRows = attemptPayload.itemIds
        .map((id) => rowById.get(id))
        .filter((r): r is RecallItemRow => Boolean(r));
      if (orderedRows.length !== attemptPayload.itemIds.length) {
        return NextResponse.json(
          { success: false, error: 'Soal kuis tidak ditemukan atau bukan milik Anda' },
          { status: 400 }
        );
      }

      const mcqRows = orderedRows.filter((r) => r.item_type === 'mcq');
      const essayRows = orderedRows.filter((r) => r.item_type === 'essay');
      if (mcqRows.length !== 3 || essayRows.length !== 1 || mcqAnswers.length !== 3) {
        return NextResponse.json(
          { success: false, error: 'Struktur attempt kuis tidak valid' },
          { status: 400 }
        );
      }

      const mcqOutcomes = mcqRows.map((row, idx) => {
        const rubric = parseMcqRubric(row.rubric);
        if (!rubric) return null;
        const rawChosen = mcqAnswers[idx];
        const chosenIndex =
          typeof rawChosen === 'number' &&
          Number.isInteger(rawChosen) &&
          rawChosen >= 0 &&
          rawChosen <= 3
            ? rawChosen
            : -1;
        const isCorrect = chosenIndex === rubric.correctIndex;
        return {
          row,
          rubric,
          chosenIndex,
          isCorrect,
          score: isCorrect ? 1 : 0,
        };
      });
      if (mcqOutcomes.some((o) => o === null)) {
        return NextResponse.json(
          { success: false, error: 'Data soal pilihan ganda rusak' },
          { status: 500 }
        );
      }
      const validMcqOutcomes = mcqOutcomes as NonNullable<(typeof mcqOutcomes)[number]>[];

      const essayRow = essayRows[0];
      const essayRubric = parseEssayRubric(essayRow.rubric);
      if (!essayRubric) {
        return NextResponse.json(
          { success: false, error: 'Data soal esai rusak' },
          { status: 500 }
        );
      }

      // 1. Grade MCQs deterministik di server (60%)
      const correctCount = validMcqOutcomes.filter((o) => o.isCorrect).length;
      const mcqScore = correctCount / 3;

      // 2. Evaluate Essay via Hermes AI (40%), fail-closed
      const essayResult = await evaluateZenQuizEssay(
        essayRow.prompt,
        essayRubric.rubric,
        essayAnswer,
        { learnerId }
      );
      const evaluationUnavailable = Boolean(essayResult.evaluationUnavailable);

      // 3. Composite Weighted Score
      const finalScore = Number(
        ((mcqScore * 0.6) + (essayResult.score * 0.4)).toFixed(2)
      );
      const isFallbackAttempt =
        validMcqOutcomes.some((o) => o.rubric.origin === 'fallback') ||
        essayRubric.origin === 'fallback';
      const nglakoniVerified = await isNglakoniVerifiedForTopic(
        dbClient,
        learnerId,
        attemptPayload.topicId
      );
      // Praktik tetap boleh kapan saja; pengesahan Modul 03 menuntut Modul 02
      // terverifikasi + esai dinilai AI + bukan soal fallback.
      const practiceOnly = isFallbackAttempt || !nglakoniVerified;
      const passed =
        !evaluationUnavailable &&
        !practiceOnly &&
        finalScore >= ACTIVE_RECALL_CONFIG.PASSING_SCORE;

      // 4. Finalisasi atomik via RPC (update item, events, refleksi, unlock Modul 03)
      const buildItemProgress = (
        row: RecallItemRow,
        score: number
      ): {
        preRetention: number;
        postStability: number;
        postRetention: number;
      } => {
        const preRetention = currentRetention(row);
        const postStability = calculateNextStability(
          row.stability_hours,
          score,
          !row.last_reviewed_at
        );
        const postRetention =
          score >= ACTIVE_RECALL_CONFIG.PASSING_SCORE
            ? 1.0
            : Math.max(ACTIVE_RECALL_CONFIG.MIN_RETENTION_FLOOR, score);
        return { preRetention, postStability, postRetention };
      };

      const finalizeItems = [
        ...validMcqOutcomes.map((o, idx) => {
          const progress = buildItemProgress(o.row, o.score);
          const chosenLabel =
            o.chosenIndex >= 0
              ? String.fromCharCode(65 + o.chosenIndex)
              : '-';
          const correctLabel = String.fromCharCode(65 + o.rubric.correctIndex);
          return {
            itemId: o.row.id,
            chosenIndex: o.chosenIndex >= 0 ? o.chosenIndex : null,
            isCorrect: o.isCorrect,
            score: o.score,
            ...progress,
            userAnswer: `[MCQ ${idx + 1}] pilihan=${chosenLabel}`,
            feedback: o.isCorrect
              ? o.rubric.explanation
              : `Jawaban belum tepat. Kunci: ${correctLabel}. ${o.rubric.explanation}`,
            provider: 'deterministic',
          };
        }),
        (() => {
          const progress = buildItemProgress(essayRow, essayResult.score);
          return {
            itemId: essayRow.id,
            chosenIndex: null,
            isCorrect: null,
            score: essayResult.score,
            ...progress,
            userAnswer: essayAnswer.slice(0, 4000),
            feedback: essayResult.feedback,
            provider: evaluationUnavailable ? 'unavailable' : 'gateway',
          };
        })(),
      ];

      let persisted = false;
      try {
        const { error: rpcErr } = await dbClient.rpc('zen_quiz_finalize', {
          p_learner_id: learnerId,
          p_topic_id: attemptPayload.topicId,
          p_attempt_id: attemptPayload.attemptId,
          p_final_score: finalScore,
          p_passed: passed,
          p_feedback: essayResult.feedback,
          p_reflection_notes: `${ZEN_QUIZ_REFLECTION_PREFIX} ${essayAnswer}`,
          p_items: finalizeItems,
        });
        if (rpcErr) {
          console.warn('[horizon/recall] zen_quiz_finalize RPC warning:', rpcErr.message);
        } else {
          persisted = true;
        }
      } catch (dbErr) {
        console.warn('[horizon/recall] zen_quiz_finalize exception:', dbErr);
      }

      return NextResponse.json({
        success: true,
        passed,
        finalScore,
        mcqScore,
        mcqCorrectCount: correctCount,
        totalMcqs: 3,
        essayResult,
        feedback: essayResult.feedback,
        retentionEstimate: passed ? 1.0 : finalScore,
        status: passed ? 'mastered' : 'fog',
        practiceOnly,
        nglakoniVerified,
        evaluationUnavailable,
        persisted,
      });
    }

    // Jalur legacy yang menerima skor dari client ditutup: penilaian dan
    // pengesahan Modul 03 hanya boleh lewat attemptToken di atas.
    return NextResponse.json(
      {
        success: false,
        error:
          'Pengiriman skor recall dari client sudah dinonaktifkan. Gunakan Kuis Zen Focus agar penilaian dilakukan server.',
        code: 'LEGACY_RECALL_DISABLED',
      },
      { status: 410 }
    );
  } catch (error) {
    console.error('[horizon/recall POST] Error:', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Gagal mengevaluasi kuis',
      },
      { status: 500 }
    );
  }
}
