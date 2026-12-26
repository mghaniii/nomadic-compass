import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  generateZenQuiz,
  validateGeneratedZenQuiz,
} from '@/lib/ai/zen-quiz-generator';
import {
  calculateEbbinghausRetention,
  ACTIVE_RECALL_CONFIG,
} from '@/lib/horizon/ebbinghaus';
import {
  extractAdaptiveSignals,
  rankFocusSubtopics,
  type AdaptiveQuizSignals,
} from '@/lib/horizon/zen-quiz-adaptive';
import { createZenQuizAttemptToken } from '@/lib/horizon/zen-quiz-attempt';
import {
  canonicalizeSubtopic,
  hashQuizItem,
  normalizeSubtopicKey,
  parseMcqRubric,
  parseEssayRubric,
  serializeMcqRubric,
  serializeEssayRubric,
  type McqBankRubric,
  type EssayBankRubric,
} from '@/lib/horizon/zen-quiz-bank';
import {
  ensureSubtopicRecallCards,
  resolveCardSubtopic,
  type ActiveRecallCardRow,
} from '@/lib/horizon/active-recall-service';
import type { PublicZenQuiz, ZenQuizStartErrorCode } from '@/lib/horizon/zen-quiz-types';

export const FALLBACK_AUTH_ID = '00000000-0000-0000-0000-000000000001';
export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const DEFAULT_SUBTOPICS = [
  'Konsolidasi Memori Jangka Panjang',
  'Spaced Retrieval & Decay Rate',
  'Penguatan Sinapsis Melalui Active Recall',
];
export const DEFAULT_TOPIC_TITLE = 'Hukum Hebbian & Konsolidasi Sinapsis';
export const DEFAULT_MISSION_TITLE = 'Aksi Nyata Pemrograman Reflektif';

export interface RecallItemRow {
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

export interface TopicRow {
  id: string;
  title: string;
  description?: string | null;
  ai_modules?: unknown;
}

export class ZenQuizStartError extends Error {
  public readonly code: ZenQuizStartErrorCode;
  public readonly status: number;

  constructor(code: ZenQuizStartErrorCode, message: string, status?: number) {
    super(message);
    this.name = 'ZenQuizStartError';
    this.code = code;
    this.status =
      status ??
      (code === 'TOPIC_NOT_FOUND'
        ? 404
        : code === 'TOPIC_ID_REQUIRED' || code === 'INVALID_ARGUMENTS'
          ? 400
          : code === 'QUIZ_BANK_UNAVAILABLE'
            ? 503
            : 500);
  }
}

export interface StartZenFocusQuizInput {
  db: SupabaseClient;
  learnerId: string;
  topicId?: string | null;
  /** GET recall: true (fallback ke topik terbaru). Tool chat: false. */
  fallbackToLatest?: boolean;
  forceRegenerate?: boolean;
}

export interface StartZenFocusQuizResult {
  publicQuiz: PublicZenQuiz;
  isFallback: boolean;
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

export function currentRetention(row: RecallItemRow): number {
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

  const compare = <
    T extends { row: RecallItemRow; rubric: { subtopic?: string | null; origin?: string } }
  >(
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

  // Diversifikasi: utamakan 1 MCQ per subtopik fokus (bila tersedia),
  // lalu isi sisanya dari urutan prioritas adaptif.
  const subtopicOf = (entry: {
    row: RecallItemRow;
    rubric: { subtopic?: string | null };
  }) => normalizeSubtopicKey(entry.row.subtopic || entry.rubric.subtopic || '');

  const selectedMcqs: ParsedBankMcq[] = [];
  const usedFocusKeys = new Set<string>();
  for (const focus of focusSubtopics) {
    if (selectedMcqs.length >= 3) break;
    const key = normalizeSubtopicKey(focus);
    if (!key || usedFocusKeys.has(key)) continue;
    const candidate = mcqs.find(
      (entry) =>
        !selectedMcqs.includes(entry) && subtopicOf(entry) === key
    );
    if (candidate) {
      selectedMcqs.push(candidate);
      usedFocusKeys.add(key);
    }
  }
  for (const entry of mcqs) {
    if (selectedMcqs.length >= 3) break;
    if (!selectedMcqs.includes(entry)) selectedMcqs.push(entry);
  }

  return {
    mcqs: selectedMcqs,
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
  const gate = validateGeneratedZenQuiz(quiz, {
    allowedSubtopics: subtopics,
  });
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
      canonicalizeSubtopic(mcq.subtopic, subtopics) ??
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
      canonicalizeSubtopic(quiz.essay.subtopic, subtopics) ??
      focusSubtopics[0] ??
      subtopics[0] ??
      null;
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
 * Ambil / siapkan 3 MCQ + 1 esai Zen Focus dari bank soal adaptif.
 *
 * Dipakai bersama oleh GET /api/horizon/recall dan tool chat
 * `start_zen_focus_quiz`. Payload `publicQuiz` tidak pernah memuat kunci
 * jawaban, penjelasan MCQ, atau sampleKeyPoints esai.
 */
export async function startZenFocusQuiz(
  input: StartZenFocusQuizInput
): Promise<StartZenFocusQuizResult> {
  const {
    db: dbClient,
    learnerId,
    topicId: requestedTopicId,
    fallbackToLatest = true,
    forceRegenerate = false,
  } = input;

  let targetTopic: TopicRow | null = null;
  if (requestedTopicId) {
    if (UUID_REGEX.test(requestedTopicId)) {
      const { data: topic, error } = await dbClient
        .from('topics')
        .select('id, title, description, ai_modules')
        .eq('id', requestedTopicId)
        .eq('learner_id', learnerId)
        .maybeSingle();
      if (error) {
        console.warn('[horizon/recall] topic lookup warning:', error.message);
      }
      targetTopic = (topic as TopicRow | null) ?? null;
    }
    if (!targetTopic && !fallbackToLatest) {
      throw new ZenQuizStartError(
        'TOPIC_NOT_FOUND',
        'Topik tidak ditemukan atau bukan milik akun ini.'
      );
    }
  }

  if (!targetTopic) {
    if (!fallbackToLatest) {
      throw new ZenQuizStartError(
        'TOPIC_NOT_FOUND',
        'Topik aktif tidak tersedia untuk menyiapkan kuis.'
      );
    }
    const { data: latestTopic, error: latestError } = await dbClient
      .from('topics')
      .select('id, title, description, ai_modules')
      .eq('learner_id', learnerId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (latestError) {
      console.warn('[horizon/recall] latest topic lookup warning:', latestError.message);
    }
    targetTopic = (latestTopic as TopicRow | null) ?? null;
  }

  const topicTitle = targetTopic?.title || DEFAULT_TOPIC_TITLE;
  const subtopics = extractTopicSubtopics(targetTopic);
  const missionTitle = extractMissionTitle(targetTopic);

  // Pastikan setiap subtopik topik punya kartu Active Recall (best-effort,
  // idempotent). State kartu jadi sumber ranking retensi subtopik.
  const subtopicCards: ActiveRecallCardRow[] = targetTopic?.id
    ? await ensureSubtopicRecallCards(dbClient, learnerId, targetTopic)
    : [];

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
  // State kartu Active Recall (quiz_pack) meng-override fallback bank soal,
  // tetapi hanya bila kartu telah direview setidaknya sekali
  // (last_reviewed_at terisi). Kartu baru (belum direview, 45%) tidak boleh
  // menimpa sinyal retensi bank agar ranking fokus tetap informatif.
  for (const card of subtopicCards) {
    if (card.item_type && card.item_type !== 'quiz_pack') continue;
    if (!card.last_reviewed_at) continue;
    const key = normalizeSubtopicKey(resolveCardSubtopic(card));
    if (!key) continue;
    retentionBySubtopic[key] = calculateEbbinghausRetention({
      lastReviewedAt: card.last_reviewed_at,
      createdAt: card.created_at,
      stabilityHours: card.stability_hours,
      baseRetention: card.retention_estimate,
    }).retention;
  }
  const focusSubtopics = rankFocusSubtopics({
    subtopics,
    signals,
    retentionBySubtopic,
  });

  let selected = pickQuizItems(bankItems, focusSubtopics);
  let newItemIds = new Set<string>();

  if (forceRegenerate || selected.mcqs.length < 3 || !selected.essay) {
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

  if (selected.mcqs.length < 3 || !selected.essay) {
    throw new ZenQuizStartError(
      'QUIZ_BANK_UNAVAILABLE',
      'Bank soal belum siap. Layanan AI mungkin sedang tidak tersedia; coba lagi beberapa saat lagi.'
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

  const isFallback =
    selected.mcqs.some((m) => m.rubric.origin === 'fallback') ||
    selected.essay.rubric.origin === 'fallback';

  const publicQuiz: PublicZenQuiz = {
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
  };

  return { publicQuiz, isFallback };
}
