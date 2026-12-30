import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  buildFallbackQuiz,
  generateZenQuiz,
  validateGeneratedZenQuiz,
  type ZenQuizEssay,
  type ZenQuizMCQ,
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
  normalizeSubtopicLabel,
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
import type {
  PublicZenQuiz,
  ZenQuizMode,
  ZenQuizStartErrorCode,
} from '@/lib/horizon/zen-quiz-types';

export const FALLBACK_AUTH_ID = '00000000-0000-0000-0000-000000000001';
/** Jumlah MCQ mode Zen Focus (default) dan batas maksimum mode Active Recall. */
export const ZEN_FOCUS_MCQ_COUNT = 3;
export const MAX_QUIZ_MCQ = 12;
/** Tag mode pada source_refs agar bank soal kedua mode tidak saling tumpang tindih. */
export const QUIZ_MODE_SOURCE_TAG: Record<ZenQuizMode, string> = {
  zen: 'quiz_mode:zen',
  'active-recall': 'quiz_mode:active-recall',
};
/** Scope soal Active Recall: per subtopik yang sudah beres vs umum sesuai topik. */
export type ActiveRecallQuizScope = 'subtopic' | 'topic';
export const QUIZ_SCOPE_SOURCE_TAG: Record<ActiveRecallQuizScope, string> = {
  subtopic: 'quiz_scope:subtopic',
  topic: 'quiz_scope:topic',
};
/** Jumlah soal untuk scope topik umum (belum ada subtopik beres / mode Zen). */
export const TOPIC_GENERAL_MCQ_COUNT = 3;
export const TOPIC_GENERAL_ESSAY_COUNT = 1;
/** Jumlah esai Active Recall scope subtopik mengikuti kode aktif (PRD menyebut 1). */
const ACTIVE_RECALL_SUBTOPIC_ESSAY_COUNT = 5;
/** Batas subtopik per panggilan generator agar output AI tidak terpotong. */
const ACTIVE_RECALL_BATCH_SIZE = 6;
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
  source_refs?: unknown;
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
  /** Mode kuis: 'zen' = 3 MCQ + 1 esai, 'active-recall' = 1 MCQ per subtopik + 1 esai. */
  mode?: ZenQuizMode;
  /** GET recall: true (fallback ke topik terbaru). Tool chat: false. */
  fallbackToLatest?: boolean;
  forceRegenerate?: boolean;
}

export interface StartZenFocusQuizResult {
  publicQuiz: PublicZenQuiz;
  /**true bila salah satu soal terpilih berasal dari bank fallback (bisa dari attempt lama). */
  isFallback: boolean;
  /** true bila fallback baru dipakai saat request ini (untuk notifikasi UI yang akurat). */
  usedFallbackThisRequest?: boolean;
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
  const seen = new Set<string>();
  const subtopics: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const label = entry.trim();
    const key = normalizeSubtopicKey(label);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    subtopics.push(label);
    if (subtopics.length >= 12) break;
  }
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

export function getQuizModeFromSourceRefs(
  sourceRefs: unknown
): ZenQuizMode | null {
  if (!Array.isArray(sourceRefs)) return null;
  for (const entry of sourceRefs) {
    if (entry === QUIZ_MODE_SOURCE_TAG['active-recall']) return 'active-recall';
    if (entry === QUIZ_MODE_SOURCE_TAG.zen) return 'zen';
  }
  return null;
}

/**
 * Bank soal dipisahkan per mode agar kuis Zen Focus tidak memakai soal
 * Active Recall (dan sebaliknya). Baris lama tanpa tag dianggap bank Zen
 * Focus agar data existing tetap terpakai tanpa migrasi.
 */
export function isBankItemUsableForMode(
  sourceRefs: unknown,
  mode: ZenQuizMode
): boolean {
  const taggedMode = getQuizModeFromSourceRefs(sourceRefs);
  if (taggedMode !== null) return taggedMode === mode;
  return mode === 'zen';
}

export function getQuizScopeFromSourceRefs(
  sourceRefs: unknown
): ActiveRecallQuizScope | null {
  if (!Array.isArray(sourceRefs)) return null;
  for (const entry of sourceRefs) {
    if (entry === QUIZ_SCOPE_SOURCE_TAG.subtopic) return 'subtopic';
    if (entry === QUIZ_SCOPE_SOURCE_TAG.topic) return 'topic';
  }
  return null;
}

/**
 * Pemisahan bank Active Recall berdasarkan scope tanpa migrasi:
 * baris lama tanpa tag scope dianggap 'subtopic' (kompatibel mundur),
 * sehingga tidak pernah bocor ke bank soal umum topik.
 */
export function isBankItemUsableForScope(
  sourceRefs: unknown,
  scope: ActiveRecallQuizScope
): boolean {
  const taggedScope = getQuizScopeFromSourceRefs(sourceRefs);
  if (taggedScope !== null) return taggedScope === scope;
  return scope === 'subtopic';
}

/**
 * Subtopik resmi yang sudah "beres" (dicoret di UI Area Materi yang Diuji).
 * Sumber: signals.coveredSubtopics dari module_evaluations.result/deep_result.
 * Pencocokan persis setelah normalisasi — sama dengan coveredSubtopics.includes(st) di UI.
 * Urutan mengikuti daftar subtopik resmi topik.
 */
export function resolveEligibleSubtopics(input: {
  subtopics: string[];
  signals: AdaptiveQuizSignals;
}): string[] {
  const official: string[] = [];
  const seenOfficial = new Set<string>();
  for (const raw of input.subtopics) {
    const label = normalizeSubtopicLabel(raw);
    const key = normalizeSubtopicKey(label);
    if (!key || seenOfficial.has(key)) continue;
    seenOfficial.add(key);
    official.push(label);
  }
  if (official.length === 0) return [];
  const eligibleKeys = new Set(
    input.signals.coveredSubtopics
      .map((covered) => canonicalizeSubtopic(covered, official))
      .filter((canonical): canonical is string => Boolean(canonical))
      .map((canonical) => normalizeSubtopicKey(canonical))
  );
  return official.filter((label) => eligibleKeys.has(normalizeSubtopicKey(label))).slice(0, MAX_QUIZ_MCQ);
}

async function fetchBankItems(
  dbClient: SupabaseClient,
  learnerId: string,
  topicId: string | null,
  mode: ZenQuizMode = 'zen',
  scope: ActiveRecallQuizScope = 'subtopic'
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
  return ((data ?? []) as RecallItemRow[]).filter(
    (row) =>
      isBankItemUsableForMode(row.source_refs, mode) &&
      (mode !== 'active-recall' || isBankItemUsableForScope(row.source_refs, scope))
  );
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
  preferItemIds: Set<string> = new Set(),
  options: {
    mode?: ZenQuizMode;
    targetSubtopics?: string[];
    /** Acak pilihan dari bank bila true (digunakan saat "Acak Soal Baru"). */
    randomize?: boolean;
    /** Jumlah esai yang diinginkan (1 untuk zen, 5 untuk active-recall). */
    essayCount?: number;
  } = {}
): { mcqs: ParsedBankMcq[]; essays: ParsedBankEssay[] } {
  const mode = options.mode ?? 'zen';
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

  // Acak dulu SEBELUM sort agar prioritas (soal baru dari request ini,
  // non-fallback, subtopik fokus) tetap dihormati; stable sort menjaga urutan
  // acak di dalam grup prioritas yang sama.
  if (options.randomize) {
    shuffleInPlace(mcqs);
    shuffleInPlace(essays);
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

    // Saat mode acak, seri di dalam grup prioritas dibiarkan mengikuti hasil
    // shuffle (bukan retensi/id) supaya pilihan benar-benar bervariasi.
    if (options.randomize) return 0;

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

  if (mode === 'active-recall' && (options.targetSubtopics?.length ?? 0) > 0) {
    // Active Recall scope subtopik: tepat 1 MCQ per subtopik yang sudah beres (maks 12).
    // Scope 'topic' (belum ada subtopik beres) jatuh ke cabang umum di bawah.
    // Subtopik fokus adaptif didahulukan, lalu subtopik resmi lainnya.
    const rawTargets = (options.targetSubtopics ?? []).slice(0, MAX_QUIZ_MCQ);
    const targetByKey = new Map<string, string>();
    for (const target of rawTargets) {
      const key = normalizeSubtopicKey(target);
      if (key && !targetByKey.has(key)) targetByKey.set(key, target);
    }
    const orderedKeys: string[] = [];
    for (const focus of focusSubtopics) {
      const key = normalizeSubtopicKey(focus);
      if (key && targetByKey.has(key) && !orderedKeys.includes(key)) {
        orderedKeys.push(key);
      }
    }
    for (const key of targetByKey.keys()) {
      if (!orderedKeys.includes(key)) orderedKeys.push(key);
    }
    for (const key of orderedKeys) {
      const candidate = mcqs.find(
        (entry) => !selectedMcqs.includes(entry) && subtopicOf(entry) === key
      );
      if (candidate) selectedMcqs.push(candidate);
    }
    const essayCount = options.essayCount ?? 1;
    return {
      mcqs: selectedMcqs,
      essays: essays.slice(0, essayCount),
    };
  }

  // Mode Zen Focus (default): 3 MCQ dengan diversifikasi lintas subtopik fokus.
  const usedFocusKeys = new Set<string>();
  for (const focus of focusSubtopics) {
    if (selectedMcqs.length >= ZEN_FOCUS_MCQ_COUNT) break;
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
    if (selectedMcqs.length >= ZEN_FOCUS_MCQ_COUNT) break;
    if (!selectedMcqs.includes(entry)) selectedMcqs.push(entry);
  }

  const essayCount = options.essayCount ?? 1;
  return {
    mcqs: selectedMcqs,
    essays: essays.slice(0, essayCount),
  };
}

function findMissingTargetSubtopics(
  selectedMcqs: ParsedBankMcq[],
  targetSubtopics: string[]
): string[] {
  const coveredKeys = new Set(
    selectedMcqs.map((entry) =>
      normalizeSubtopicKey(entry.row.subtopic || entry.rubric.subtopic || '')
    )
  );
  return targetSubtopics.filter((subtopic) => {
    const key = normalizeSubtopicKey(subtopic);
    return key.length > 0 && !coveredKeys.has(key);
  });
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

/** Acak urutan in-place (Fisher-Yates) agar pilihan soal bervariasi pada setiap regenerasi. */
function shuffleInPlace<T>(items: T[]): void {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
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
  mode?: ZenQuizMode;
  /** Scope bank Active Recall (hanya berlaku bila mode='active-recall'). */
  scope?: ActiveRecallQuizScope;
  /** Subtopik yang perlu di-generate pada mode active-recall scope 'subtopic'. */
  targetSubtopics?: string[];
  /** Isi bank dengan soal fallback deterministik tanpa memanggil LLM. */
  fallbackOnly?: boolean;
  /** Nonce per permintaan agar AI diingatkan membuat soal yang berbeda setiap regenerasi. */
  requestNonce?: string;
  /** Saat true, lewati cek hash duplikat agar soal fallback baru selalu masuk bank pada "Acak Soal Baru". */
  forceRegenerate?: boolean;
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
    requestNonce,
    forceRegenerate,
  } = input;
  const mode = input.mode ?? 'zen';
  const scope: ActiveRecallQuizScope =
    mode !== 'active-recall'
      ? 'subtopic'
      : input.scope ?? ((input.targetSubtopics?.length ?? 0) > 0 ? 'subtopic' : 'topic');
  const activeTargets =
    mode === 'active-recall' && scope === 'subtopic'
      ? (input.targetSubtopics ?? []).slice(0, MAX_QUIZ_MCQ)
      : [];

  // Mode active-recall scope subtopik dipecah per batch agar output AI
  // (hingga 12 MCQ) tidak terpotong; scope topic & mode zen satu panggilan.
  const batches: string[][] =
    mode === 'active-recall' && scope === 'subtopic'
      ? chunkArray(activeTargets, ACTIVE_RECALL_BATCH_SIZE)
      : [[]];

  const generatedMcqs: Array<{ mcq: ZenQuizMCQ; origin: 'ai' | 'fallback' }> = [];
  const generatedEssays: Array<{ essay: ZenQuizEssay; origin: 'ai' | 'fallback' }> = [];

  if (input.fallbackOnly) {
    // Jalur pengaman terakhir: LLM gagal / semua batch ditolak quality gate.
    // Soal fallback deterministik tetap valid secara struktural dan memakai
    // label subtopik resmi persis, sehingga kuis selalu dapat dibuka.
    const fallback = buildFallbackQuiz(
      topicTitle,
      subtopics,
      missionTitle,
      activeTargets.length > 0 ? activeTargets : undefined,
      requestNonce,
      mode !== 'active-recall'
        ? TOPIC_GENERAL_ESSAY_COUNT
        : scope === 'topic'
          ? TOPIC_GENERAL_ESSAY_COUNT
          : ACTIVE_RECALL_SUBTOPIC_ESSAY_COUNT
    );
    for (const mcq of fallback.mcqs) {
      generatedMcqs.push({ mcq, origin: 'fallback' });
    }
    for (const essay of fallback.essays) {
      generatedEssays.push({ essay, origin: 'fallback' });
    }
  } else {
    // Shared deadline untuk semua batch agar total waktu generate tidak pernah
    // menembus batas serverless; sisa batch jatuh ke fallback deterministik.
    const generationDeadline = Date.now() + (mode === 'active-recall' ? 36_000 : 22_000);
    for (const batch of batches) {
      const remainingMs = generationDeadline - Date.now();
      if (remainingMs < 4_000) break;
      const batchTargets = mode === 'active-recall' ? batch : undefined;
      const quiz = await generateZenQuiz(topicTitle, subtopics, missionTitle, {
        learnerId,
        adaptive: { signals, focusSubtopics },
        ...(batchTargets ? { targetSubtopics: batchTargets } : {}),
        ...(mode === 'active-recall' ? { scope } : {}),
        ...(requestNonce ? { requestNonce } : {}),
        budgetMs: remainingMs,
      });

      // Quality gate: jangan pernah simpan soal yang tidak lolos validasi struktur.
      // - scope 'subtopic': cakupan divolidasi per batch (bukan seluruh subtopik topik).
      // - scope 'topic': 3 MCQ + 1 esai umum tanpa kewajiban cakupan subtopik.
      // - mode 'zen': gate lama tetap identik.
      const gateAllowedSubtopics =
        mode === 'active-recall' && scope === 'topic'
          ? []
          : mode === 'active-recall' && batchTargets && batchTargets.length > 0
            ? batchTargets
            : subtopics;
      const gate = validateGeneratedZenQuiz(quiz, {
        allowedSubtopics: gateAllowedSubtopics,
        ...(mode === 'active-recall' && scope === 'topic'
          ? {
              expectedMcqCount: TOPIC_GENERAL_MCQ_COUNT,
              expectedEssayCount: TOPIC_GENERAL_ESSAY_COUNT,
            }
          : mode === 'active-recall' && batchTargets
            ? {
                expectedMcqCount: batchTargets.length,
                expectedEssayCount: ACTIVE_RECALL_SUBTOPIC_ESSAY_COUNT,
                requireEachSubtopic: true,
              }
            : {}),
      });
      if (!gate.valid) {
        console.warn('[horizon/recall] Generated quiz failed quality gate:', gate.errors);
        continue;
      }

      const origin = quiz.origin === 'fallback' ? 'fallback' : 'ai';
      for (const mcq of quiz.mcqs) {
        generatedMcqs.push({ mcq, origin });
      }
      for (const essay of quiz.essays) {
        if (!generatedEssays.some((e) => e.essay.question === essay.question)) {
          generatedEssays.push({ essay, origin });
        }
      }
    }
  }

  const rows: Array<Record<string, unknown>> = [];
  const insertedHashes = new Set<string>();
  // Mode Active Recall memakai scope hash terpisah agar unique index
  // content_hash tidak menolak soal AR bila teksnya kebetulan sama dengan
  // bank Zen/legacy; mode Zen mempertahankan hash lama (kompatibel mundur).
  const hashScope =
    mode !== 'active-recall'
      ? undefined
      : scope === 'topic'
        ? 'active-recall:topic'
        : 'active-recall';
  const sourceRefs =
    mode === 'active-recall'
      ? [QUIZ_MODE_SOURCE_TAG[mode], QUIZ_SCOPE_SOURCE_TAG[scope]]
      : [QUIZ_MODE_SOURCE_TAG[mode]];

  generatedMcqs.forEach(({ mcq, origin }, idx) => {
    // Saat forceRegenerate, gabungkan nonce ke input hash agar content_hash
    // unik meski teks soal sama (mencegah unique constraint violation di DB).
    const hashBase = forceRegenerate && requestNonce
      ? `${mcq.question}|nonce:${requestNonce}`
      : mcq.question;
    const hash = hashQuizItem('mcq', hashBase, hashScope);
    if (!forceRegenerate && (existingHashes.has(hash) || insertedHashes.has(hash))) return;
    const subtopic =
      scope === 'topic'
        ? null
        : canonicalizeSubtopic(mcq.subtopic, subtopics) ??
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
      source_refs: sourceRefs,
      retention_estimate: 0.45,
      stability_hours: ACTIVE_RECALL_CONFIG.DEFAULT_STABILITY_HOURS,
      status: 'fog',
    });
    insertedHashes.add(hash);
  });

  const essayCount =
    mode !== 'active-recall'
      ? TOPIC_GENERAL_ESSAY_COUNT
      : scope === 'topic'
        ? TOPIC_GENERAL_ESSAY_COUNT
        : ACTIVE_RECALL_SUBTOPIC_ESSAY_COUNT;
  for (let i = 0; i < Math.min(generatedEssays.length, essayCount); i++) {
    const { essay, origin } = generatedEssays[i];
    const essayHashBase = forceRegenerate && requestNonce
      ? `${essay.question}|nonce:${requestNonce}`
      : essay.question;
    const essayHash = hashQuizItem('essay', essayHashBase, hashScope);
    if (forceRegenerate || (!existingHashes.has(essayHash) && !insertedHashes.has(essayHash))) {
      const subtopic =
        scope === 'topic'
          ? null
          : canonicalizeSubtopic(essay.subtopic, subtopics) ??
            focusSubtopics[i % Math.max(1, focusSubtopics.length)] ??
            subtopics[i % Math.max(1, subtopics.length)] ??
            null;
      rows.push({
        learner_id: learnerId,
        topic_id: topicId,
        prompt: essay.question,
        rubric: serializeEssayRubric(essay, { subtopic, origin }),
        item_type: 'essay',
        subtopic,
        content_hash: essayHash,
        source_refs: sourceRefs,
        retention_estimate: 0.45,
        stability_hours: ACTIVE_RECALL_CONFIG.DEFAULT_STABILITY_HOURS,
        status: 'fog',
      });
      insertedHashes.add(essayHash);
    }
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
 * Ambil / siapkan kuis dari bank soal adaptif.
 *
 * - `mode: 'zen'` (default): 3 MCQ + 1 esai.
 * - `mode: 'active-recall'`: 1 MCQ per subtopik resmi topik (N, maks 12) + 1 esai.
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
    mode = 'zen',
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
    // Jangan pernah jatuh ke "topik dengan created_at terbaru" (bisa topik
    // yang belum diaktifkan). Samakan resolver dengan chat & dashboard:
    // status='active' diprioritaskan, baru fallback ke topik terakhir disentuh.
    const { data: activeTopic, error: activeError } = await dbClient
      .from('topics')
      .select('id, title, description, ai_modules')
      .eq('learner_id', learnerId)
      .eq('status', 'active')
      .order('last_activated_at', { ascending: false, nullsFirst: false })
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (activeError) {
      console.warn('[horizon/recall] active topic lookup warning:', activeError.message);
    }
    targetTopic = (activeTopic as TopicRow | null) ?? null;

    if (!targetTopic) {
      const { data: fallbackTopic, error: fallbackError } = await dbClient
        .from('topics')
        .select('id, title, description, ai_modules')
        .eq('learner_id', learnerId)
        .order('last_activated_at', { ascending: false, nullsFirst: false })
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (fallbackError) {
        console.warn('[horizon/recall] fallback topic lookup warning:', fallbackError.message);
      }
      targetTopic = (fallbackTopic as TopicRow | null) ?? null;
    }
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

  const eligibleSubtopics =
    mode === 'active-recall'
      ? resolveEligibleSubtopics({ subtopics, signals })
      : [];
  const scope: ActiveRecallQuizScope =
    mode !== 'active-recall'
      ? 'subtopic'
      : eligibleSubtopics.length > 0
        ? 'subtopic'
        : 'topic';

  const bankTopicId = targetTopic?.id ?? null;
  let bankItems = await fetchBankItems(dbClient, learnerId, bankTopicId, mode, scope);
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

  const targetSubtopics =
    mode === 'active-recall' && scope === 'subtopic'
      ? eligibleSubtopics.slice(0, MAX_QUIZ_MCQ)
      : [];
  const requiredMcqCount =
    scope === 'topic'
      ? TOPIC_GENERAL_MCQ_COUNT
      : mode === 'active-recall'
        ? targetSubtopics.length
        : ZEN_FOCUS_MCQ_COUNT;
  const pickOptions = {
    mode,
    targetSubtopics,
    randomize: forceRegenerate,
    essayCount:
      mode !== 'active-recall'
        ? TOPIC_GENERAL_ESSAY_COUNT
        : scope === 'topic'
          ? TOPIC_GENERAL_ESSAY_COUNT
          : ACTIVE_RECALL_SUBTOPIC_ESSAY_COUNT,
  };

  let selected = pickQuizItems(
    bankItems,
    focusSubtopics,
    new Set<string>(),
    pickOptions
  );
  let newItemIds = new Set<string>();

  if (
    forceRegenerate ||
    selected.mcqs.length < requiredMcqCount ||
    selected.essays.length === 0
  ) {
    const existingHashes = new Set(
      bankItems
        .map((i) => i.content_hash)
        .filter((h): h is string => typeof h === 'string' && h.length > 0)
    );
    const missingTargets =
      mode === 'active-recall' && scope === 'subtopic'
        ? findMissingTargetSubtopics(selected.mcqs, targetSubtopics)
        : [];
    const generateTargets =
      mode !== 'active-recall' || scope === 'topic'
        ? undefined
        : forceRegenerate
          ? targetSubtopics
          : missingTargets.length > 0
            ? missingTargets
            : targetSubtopics.slice(0, 1);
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
      mode,
      scope,
      targetSubtopics: generateTargets,
      requestNonce: forceRegenerate ? randomUUID() : undefined,
      forceRegenerate,
    });
    bankItems = await fetchBankItems(dbClient, learnerId, bankTopicId, mode, scope);
    selected = pickQuizItems(
      bankItems,
      focusSubtopics,
      newItemIds,
      pickOptions
    );
  }

  if (selected.mcqs.length < requiredMcqCount || selected.essays.length === 0) {
    // Pengaman terakhir sebelum menolak: isi kekurangan bank dengan soal
    // fallback deterministik (tanpa LLM). Menjaga Active Recall tetap bisa
    // dibuka walau semua provider AI gagal / output ditolak quality gate.
    const missingForFallback = findMissingTargetSubtopics(
      selected.mcqs,
      targetSubtopics
    );
    const fallbackTargets =
      mode !== 'active-recall' || scope === 'topic'
        ? undefined
        : missingForFallback.length > 0
          ? missingForFallback
          : targetSubtopics.slice(0, 1);
    const fallbackIds = await insertGeneratedBankItems({
      dbClient,
      learnerId,
      topicId: bankTopicId,
      topicTitle,
      subtopics,
      missionTitle,
      signals,
      focusSubtopics,
      existingHashes: new Set(
        bankItems
          .map((i) => i.content_hash)
          .filter((h): h is string => typeof h === 'string' && h.length > 0)
      ),
      mode,
      scope,
      targetSubtopics: fallbackTargets,
      fallbackOnly: true,
      forceRegenerate,
    });
    // Gabungkan, jangan timpa ID dari batch AI sebelumnya.
    newItemIds = new Set([...newItemIds, ...fallbackIds]);
    bankItems = await fetchBankItems(dbClient, learnerId, bankTopicId, mode, scope);
    selected = pickQuizItems(
      bankItems,
      focusSubtopics,
      newItemIds,
      pickOptions
    );
  }

  if (selected.mcqs.length < requiredMcqCount || selected.essays.length === 0) {
    console.warn('[horizon/recall] Bank soal tetap tidak lengkap setelah fallback:', {
      mode,
      topicId: bankTopicId,
      requiredMcqCount,
      selectedMcqs: selected.mcqs.length,
      hasEssay: selected.essays.length > 0,
      missingTargets: findMissingTargetSubtopics(selected.mcqs, targetSubtopics),
    });
    throw new ZenQuizStartError(
      'QUIZ_BANK_UNAVAILABLE',
      'Bank soal belum siap. Layanan AI mungkin sedang tidak tersedia; coba lagi beberapa saat lagi.'
    );
  }

  const itemIds = [
    ...selected.mcqs.map((m) => m.row.id),
    ...selected.essays.map((e) => e.row.id),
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
    ...selected.essays.map((e) => currentRetention(e.row)),
  ];
  const avgRetention =
    retentionValues.reduce((sum, value) => sum + value, 0) /
    Math.max(1, retentionValues.length);

  const isFallback =
    selected.mcqs.some((m) => m.rubric.origin === 'fallback') ||
    selected.essays.some((e) => e.rubric.origin === 'fallback');
  // Notifikasi UI hanya bila fallback benar-benar baru dipakai pada request ini,
  // bukan sekadar karena bank berisi soal fallback lama dari attempt sebelumnya.
  const usedFallbackThisRequest = bankItems.some(
    (row) =>
      newItemIds.has(row.id) &&
      ((row.item_type === 'mcq' &&
        parseMcqRubric(row.rubric)?.origin === 'fallback') ||
        (row.item_type === 'essay' &&
          parseEssayRubric(row.rubric)?.origin === 'fallback'))
  );

  const publicQuiz: PublicZenQuiz = {
    topicId: targetTopic?.id || 'temp-topic',
    topicTitle,
    attemptToken,
    mode,
    retentionEstimate: Number(avgRetention.toFixed(4)),
    questions: {
      mcqs: selected.mcqs.map(({ row, rubric }) => ({
        id: row.id,
        question: row.prompt,
        options: rubric.options,
      })),
      essays: selected.essays.map((e) => ({
        id: e.row.id,
        question: e.row.prompt,
        rubric: e.rubric.rubric,
      })),
    },
    adaptive: {
      focusSubtopics,
      coveredSubtopics: signals.coveredSubtopics,
      criticalMisconception: signals.criticalMisconception,
      sentimentState: signals.sentimentState,
    },
  };

  return { publicQuiz, isFallback, usedFallbackThisRequest };
}
