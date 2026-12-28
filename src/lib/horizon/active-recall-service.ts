/**
 * Active Recall per Subtopik — service server.
 *
 * Kartu Active Recall = baris `recall_items` dengan `item_type='quiz_pack'`,
 * satu kartu per subtopik Modul 01 per topik (content_hash deterministik).
 * Bank soal Zen Focus (`mcq`/`essay`) tidak pernah dianggap kartu di sini.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ACTIVE_RECALL_CONFIG,
  calculateEbbinghausRetention,
  calculateNextReviewAt,
  calculateNextStability,
} from '@/lib/horizon/ebbinghaus';
import {
  hashSubtopicCard,
  normalizeSubtopicKey,
  normalizeSubtopicLabel,
} from '@/lib/horizon/zen-quiz-bank';
import type {
  ActiveRecallCardPublic,
  ActiveRecallCounts,
  ActiveRecallLastSource,
  ActiveRecallStatusCategory,
  SubtopicQuizUpdate,
} from '@/lib/horizon/active-recall-types';

export const SUBTOPIC_CARD_DEFAULT_RETENTION = 0.45;
export const SUBTOPIC_CARD_DEFAULT_STATUS = 'fog';
export const SUBTOPIC_CARD_PROMPT_PREFIX = 'Active Recall: ';
export const SUBTOPIC_CARD_FALLBACK_SUBTOPIC = 'Konsep Umum';

export const DEFAULT_SUBTOPICS = [
  'Konsolidasi Memori Jangka Panjang',
  'Spaced Retrieval & Decay Rate',
  'Penguatan Sinapsis Melalui Active Recall',
];
export const DEFAULT_TOPIC_TITLE = 'Hukum Hebbian & Konsolidasi Sinapsis';

export interface ActiveRecallTopicInput {
  id: string;
  title?: string | null;
  ai_modules?: unknown;
}

export interface ActiveRecallCardRow {
  id: string;
  learner_id: string;
  topic_id: string | null;
  prompt: string;
  rubric?: string | null;
  item_type?: string | null;
  subtopic?: string | null;
  content_hash?: string | null;
  retention_estimate?: number | null;
  stability_hours?: number | null;
  last_reviewed_at?: string | null;
  next_review_at?: string | null;
  status?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  last_review_source?: string | null;
}

export interface SubtopicAggregateInputItem {
  subtopic?: string | null;
  score: number;
}

export interface SubtopicAggregateUpdate extends SubtopicQuizUpdate {
  contentHash: string;
  prompt: string;
  rubric: string;
  preRetention: number;
}

export interface ActiveRecallStateInput {
  retentionEstimate?: number | null;
  stabilityHours?: number | null;
  lastReviewedAt?: string | null;
  createdAt?: string | null;
}

export interface ActiveRecallUpdateResult {
  score: number;
  preRetention: number;
  postStability: number;
  postRetention: number;
  nextReviewAt: string;
  status: 'mastered' | 'fog';
}

function round4(value: number): number {
  return Number(value.toFixed(4));
}

function clampScore(value: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return round4(Math.max(0, Math.min(1, value)));
}

function buildDefaultCardRubric(subtopic: string): string {
  return `Kartu Active Recall subtopik "${subtopic}". Jelaskan konsep ini dengan bahasamu sendiri tanpa melihat catatan.`;
}

/** Ambil daftar subtopik resmi Modul 01 dari topik (maks 12). */
export function extractTopicSubtopics(
  topic: { ai_modules?: unknown } | null | undefined
): string[] {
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
    const label = normalizeSubtopicLabel(entry);
    const key = normalizeSubtopicKey(label);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    subtopics.push(label);
    if (subtopics.length >= 12) break;
  }
  return subtopics.length > 0 ? subtopics : [...DEFAULT_SUBTOPICS];
}

/** Label subtopik kartu: kolom subtopic → prompt tanpa prefix → 'Konsep Umum'. */
export function resolveCardSubtopic(row: {
  subtopic?: string | null;
  prompt?: string | null;
}): string {
  if (typeof row.subtopic === 'string') {
    const fromColumn = normalizeSubtopicLabel(row.subtopic);
    if (fromColumn) return fromColumn;
  }
  const prompt =
    typeof row.prompt === 'string'
      ? row.prompt
          .replace(
            /^(?:Zen Focus(?:\s+Active)?\s+Recall:\s*|Active Recall:\s*)/i,
            ''
          )
          .trim()
      : '';
  return normalizeSubtopicLabel(prompt) || SUBTOPIC_CARD_FALLBACK_SUBTOPIC;
}

/**
 * Helper due tunggal untuk semua permukaan (chat, dashboard, modal Active Recall).
 * Kartu dianggap due bila retensi belum Terjaga (<70%) ATAU jadwal tinjauan lewat.
 */
export function computeRecallDue(input: {
  isPreserved: boolean;
  nextReviewAt?: string | Date | null;
  nowMs?: number;
}): boolean {
  if (!input.isPreserved) return true;
  if (!input.nextReviewAt) return false;
  const timeMs = new Date(input.nextReviewAt).getTime();
  if (Number.isNaN(timeMs)) return false;
  return timeMs <= (input.nowMs ?? Date.now());
}

export function getLastReviewSource(
  value: unknown
): ActiveRecallLastSource | null {
  return value === 'zen_quiz' || value === 'active_recall' ? value : null;
}

export function mapCardToPublic(
  row: ActiveRecallCardRow,
  nowMs: number = Date.now()
): ActiveRecallCardPublic {
  const decay = calculateEbbinghausRetention({
    lastReviewedAt: row.last_reviewed_at,
    createdAt: row.created_at,
    stabilityHours: row.stability_hours,
    baseRetention: row.retention_estimate,
    referenceNowMs: nowMs,
  });
  const subtopic = resolveCardSubtopic(row);
  const statusCategory: ActiveRecallStatusCategory = decay.isPreserved
    ? 'preserved'
    : decay.isMemoryFog
      ? 'memory_fog'
      : 'fading';
  const prompt =
    typeof row.prompt === 'string' && row.prompt.trim()
      ? row.prompt
      : `${SUBTOPIC_CARD_PROMPT_PREFIX}${subtopic}`;
  return {
    id: row.id,
    subtopic,
    prompt,
    retentionPercent: decay.retentionPercent,
    retention: decay.retention,
    stabilityHours: decay.stabilityHours,
    status: decay.isPreserved ? 'mastered' : 'fog',
    statusCategory,
    isPreserved: decay.isPreserved,
    isDue: computeRecallDue({
      isPreserved: decay.isPreserved,
      nextReviewAt: row.next_review_at,
      nowMs,
    }),
    lastReviewedAt: row.last_reviewed_at ?? null,
    nextReviewAt: row.next_review_at ?? null,
    lastReviewSource: getLastReviewSource(row.last_review_source),
  };
}

export function computeActiveRecallCounts(
  cards: ActiveRecallCardPublic[]
): ActiveRecallCounts {
  let preserved = 0;
  let due = 0;
  for (const card of cards) {
    if (card.isPreserved) preserved += 1;
    if (card.isDue) due += 1;
  }
  return {
    total: cards.length,
    preserved,
    fading: cards.length - preserved,
    due,
  };
}

async function fetchSubtopicCards(
  db: SupabaseClient,
  learnerId: string,
  topicId: string
): Promise<ActiveRecallCardRow[] | null> {
  try {
    const { data, error } = await db
      .from('recall_items')
      .select('*')
      .eq('learner_id', learnerId)
      .eq('topic_id', topicId)
      .eq('item_type', 'quiz_pack');
    if (error) {
      console.warn('[horizon/active-recall] fetch cards warning:', error.message);
      return null;
    }
    // Filter defensif: bank soal (mcq/essay) tidak pernah dianggap kartu.
    return ((data ?? []) as ActiveRecallCardRow[]).filter(
      (row) => !row.item_type || row.item_type === 'quiz_pack'
    );
  } catch (error) {
    console.warn('[horizon/active-recall] fetch cards exception:', error);
    return null;
  }
}

/**
 * Pastikan setiap subtopik topik punya 1 kartu Active Recall (`quiz_pack`).
 * Best-effort: tidak pernah throw; konflik unik (race) diabaikan lalu baca ulang.
 */
export async function ensureSubtopicRecallCards(
  db: SupabaseClient,
  learnerId: string,
  topic: ActiveRecallTopicInput | null | undefined,
  options: { nowMs?: number; extraSubtopics?: string[]; throwOnFetchError?: boolean } = {}
): Promise<ActiveRecallCardRow[]> {
  if (!topic?.id) return [];
  const nowMs = options.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const labels: string[] = [];
  const seenKeys = new Set<string>();
  const candidates = [
    ...extractTopicSubtopics(topic),
    ...(options.extraSubtopics ?? []),
  ];
  for (const candidate of candidates) {
    if (typeof candidate !== 'string') continue;
    const label = normalizeSubtopicLabel(candidate);
    const key = normalizeSubtopicKey(label);
    if (!key || seenKeys.has(key)) continue;
    seenKeys.add(key);
    labels.push(label);
  }

  const existing = await fetchSubtopicCards(db, learnerId, topic.id);
  if (existing === null) {
    if (options.throwOnFetchError) {
      throw new Error(`Gagal mengambil kartu Active Recall untuk topik ${topic.id}`);
    }
    return [];
  }

  const existingKeys = new Set<string>();
  const existingHashes = new Set<string>();
  for (const row of existing) {
    const key = normalizeSubtopicKey(resolveCardSubtopic(row));
    if (key) existingKeys.add(key);
    if (typeof row.content_hash === 'string' && row.content_hash) {
      existingHashes.add(row.content_hash);
    }
  }

  const missing = labels.filter((label) => {
    const key = normalizeSubtopicKey(label);
    const hash = hashSubtopicCard(label);
    return !existingKeys.has(key) && !existingHashes.has(hash);
  });
  if (missing.length === 0) return existing;

  const rowsToInsert = missing.map((label) => ({
    learner_id: learnerId,
    topic_id: topic.id,
    prompt: `${SUBTOPIC_CARD_PROMPT_PREFIX}${label}`,
    rubric: buildDefaultCardRubric(label),
    item_type: 'quiz_pack',
    subtopic: label,
    content_hash: hashSubtopicCard(label),
    source_refs: [],
    retention_estimate: SUBTOPIC_CARD_DEFAULT_RETENTION,
    stability_hours: ACTIVE_RECALL_CONFIG.DEFAULT_STABILITY_HOURS,
    status: SUBTOPIC_CARD_DEFAULT_STATUS,
    last_reviewed_at: null,
    next_review_at: nowIso,
  }));

  let shouldRefetch = false;
  try {
    const { error } = await db.from('recall_items').insert(rowsToInsert);
    if (error) {
      if (error.code === '23505') {
        // Balapan dengan request lain: kartu pemenang sudah ada, baca ulang.
        shouldRefetch = true;
      } else {
        console.warn('[horizon/active-recall] ensure insert warning:', error.message);
      }
    } else {
      shouldRefetch = true;
    }
  } catch (error) {
    console.warn('[horizon/active-recall] ensure insert exception:', error);
  }

  if (!shouldRefetch) return existing;
  const refreshed = await fetchSubtopicCards(db, learnerId, topic.id);
  return refreshed ?? existing;
}

export async function listActiveRecallCardsForTopic(
  db: SupabaseClient,
  learnerId: string,
  topic: ActiveRecallTopicInput | null | undefined,
  options: { nowMs?: number; extraSubtopics?: string[] } = {}
): Promise<{ cards: ActiveRecallCardPublic[]; counts: ActiveRecallCounts }> {
  if (!topic?.id) {
    return {
      cards: [],
      counts: { total: 0, preserved: 0, fading: 0, due: 0 },
    };
  }
  const nowMs = options.nowMs ?? Date.now();
  const rows = await ensureSubtopicRecallCards(db, learnerId, topic, {
    ...options,
    nowMs,
  });
  const cards = rows
    .filter((row) => !row.item_type || row.item_type === 'quiz_pack')
    .map((row) => mapCardToPublic(row, nowMs))
    .sort(
      (a, b) =>
        Number(b.isDue) - Number(a.isDue) ||
        a.retention - b.retention ||
        a.subtopic.localeCompare(b.subtopic)
    );
  return { cards, counts: computeActiveRecallCounts(cards) };
}

/** State baru kartu setelah satu review (score 0..1, dihitung server). */
export function calculateActiveRecallUpdate(
  state: ActiveRecallStateInput,
  rawScore: number,
  nowMs: number = Date.now()
): ActiveRecallUpdateResult {
  const score = clampScore(rawScore);
  const preRetention = calculateEbbinghausRetention({
    lastReviewedAt: state.lastReviewedAt,
    createdAt: state.createdAt,
    stabilityHours: state.stabilityHours,
    baseRetention: state.retentionEstimate,
    referenceNowMs: nowMs,
  }).retention;
  const postStability = calculateNextStability(
    state.stabilityHours,
    score,
    !state.lastReviewedAt
  );
  const postRetention =
    score >= ACTIVE_RECALL_CONFIG.PASSING_SCORE
      ? 1.0
      : Math.max(ACTIVE_RECALL_CONFIG.MIN_RETENTION_FLOOR, score);
  const nextReviewAt = calculateNextReviewAt(postStability, nowMs);
  return {
    score,
    preRetention,
    postStability,
    postRetention: round4(postRetention),
    nextReviewAt,
    status: score >= ACTIVE_RECALL_CONFIG.PASSING_SCORE ? 'mastered' : 'fog',
  };
}

/**
 * Agregasi hasil item kuis (3 MCQ + 1 esai) per subtopik menjadi update kartu.
 * Item tanpa subtopik masuk 'Konsep Umum'; beberapa item satu subtopik dirata-rata.
 */
export function aggregateSubtopicUpdates(
  items: SubtopicAggregateInputItem[],
  cards: ActiveRecallCardRow[],
  nowMs: number = Date.now()
): SubtopicAggregateUpdate[] {
  const quizCards = cards.filter(
    (card) => !card.item_type || card.item_type === 'quiz_pack'
  );
  const cardByHash = new Map<string, ActiveRecallCardRow>();
  const cardByKey = new Map<string, ActiveRecallCardRow>();
  for (const card of quizCards) {
    if (typeof card.content_hash === 'string' && card.content_hash) {
      cardByHash.set(card.content_hash, card);
    }
    const key = normalizeSubtopicKey(resolveCardSubtopic(card));
    if (key && !cardByKey.has(key)) cardByKey.set(key, card);
  }

  interface Group {
    label: string;
    scores: number[];
    card?: ActiveRecallCardRow;
  }
  const groups = new Map<string, Group>();

  for (const item of items) {
    const rawLabel =
      typeof item.subtopic === 'string'
        ? normalizeSubtopicLabel(item.subtopic)
        : '';
    const label = rawLabel || SUBTOPIC_CARD_FALLBACK_SUBTOPIC;
    const key = normalizeSubtopicKey(label);
    const existingCard =
      cardByHash.get(hashSubtopicCard(label)) ?? cardByKey.get(key);
    const canonicalLabel = existingCard
      ? resolveCardSubtopic(existingCard)
      : label;
    const canonicalKey = normalizeSubtopicKey(canonicalLabel);
    let group = groups.get(canonicalKey);
    if (!group) {
      group = { label: canonicalLabel, scores: [], card: existingCard };
      groups.set(canonicalKey, group);
    } else if (!group.card && existingCard) {
      group.card = existingCard;
    }
    group.scores.push(clampScore(item.score));
  }

  const updates: SubtopicAggregateUpdate[] = [];
  for (const group of groups.values()) {
    const average =
      group.scores.reduce((sum, value) => sum + value, 0) /
      Math.max(1, group.scores.length);
    const score = round4(average);
    const card = group.card;
    const update = calculateActiveRecallUpdate(
      {
        retentionEstimate:
          card?.retention_estimate ?? SUBTOPIC_CARD_DEFAULT_RETENTION,
        stabilityHours:
          card?.stability_hours ?? ACTIVE_RECALL_CONFIG.DEFAULT_STABILITY_HOURS,
        lastReviewedAt: card?.last_reviewed_at ?? null,
        createdAt: card?.created_at ?? null,
      },
      score,
      nowMs
    );
    const contentHash = hashSubtopicCard(group.label);
    const prompt =
      typeof card?.prompt === 'string' && card.prompt.trim()
        ? card.prompt
        : `${SUBTOPIC_CARD_PROMPT_PREFIX}${group.label}`;
    const rubric =
      typeof card?.rubric === 'string' && card.rubric.trim()
        ? card.rubric
        : buildDefaultCardRubric(group.label);
    const statusCategory: ActiveRecallStatusCategory =
      update.status === 'mastered'
        ? 'preserved'
        : update.postRetention < ACTIVE_RECALL_CONFIG.MEMORY_FOG_THRESHOLD
          ? 'memory_fog'
          : 'fading';
    updates.push({
      subtopic: group.label,
      contentHash,
      prompt,
      rubric,
      score: update.score,
      preRetention: update.preRetention,
      retention: update.postRetention,
      retentionPercent: Math.round(update.postRetention * 100),
      stabilityHours: update.postStability,
      status: update.status,
      statusCategory,
      nextReviewAt: update.nextReviewAt,
    });
  }
  return updates;
}

export function toPublicSubtopicUpdate(
  update: SubtopicAggregateUpdate
): SubtopicQuizUpdate {
  return {
    subtopic: update.subtopic,
    score: update.score,
    retention: update.retention,
    retentionPercent: update.retentionPercent,
    stabilityHours: update.stabilityHours,
    status: update.status,
    statusCategory: update.statusCategory,
    nextReviewAt: update.nextReviewAt,
  };
}

/** Payload RPC zen_quiz_finalize p_subtopics (tanpa data yang tidak diperlukan DB). */
export function toRpcSubtopicPayload(updates: SubtopicAggregateUpdate[]) {
  return updates.map((update) => ({
    subtopic: update.subtopic,
    contentHash: update.contentHash,
    prompt: update.prompt,
    rubric: update.rubric,
    postStability: update.stabilityHours,
    postRetention: update.retention,
    nextReviewAt: update.nextReviewAt,
  }));
}

/**
 * Simpan hasil quick Active Recall satu kartu lewat RPC atomik.
 * Gagal = tidak ada perubahan state (pemanggil mengembalikan error).
 */
export async function reviewActiveRecallCard(input: {
  db: SupabaseClient;
  learnerId: string;
  card: ActiveRecallCardRow;
  score: number;
  answer: string;
  feedback: string;
  nowMs?: number;
}): Promise<
  | { ok: true; card: ActiveRecallCardPublic; update: ActiveRecallUpdateResult }
  | { ok: false; error: string }
> {
  const { db, learnerId, card, score, answer, feedback } = input;
  const nowMs = input.nowMs ?? Date.now();
  const update = calculateActiveRecallUpdate(
    {
      retentionEstimate: card.retention_estimate,
      stabilityHours: card.stability_hours,
      lastReviewedAt: card.last_reviewed_at,
      createdAt: card.created_at,
    },
    score,
    nowMs
  );

  try {
    const { error } = await db.rpc('active_recall_review_finalize', {
      p_learner_id: learnerId,
      p_recall_item_id: card.id,
      p_score: update.score,
      p_user_answer: answer.slice(0, 4000),
      p_feedback: feedback.slice(0, 2000),
      p_pre_retention: update.preRetention,
      p_post_stability: update.postStability,
      p_post_retention: update.postRetention,
      p_next_review_at: update.nextReviewAt,
    });
    if (error) {
      console.warn(
        '[horizon/active-recall] finalize review warning:',
        error.message
      );
      return { ok: false, error: error.message };
    }
  } catch (error) {
    console.warn('[horizon/active-recall] finalize review exception:', error);
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'RPC failed',
    };
  }

  const updatedRow: ActiveRecallCardRow = {
    ...card,
    retention_estimate: update.postRetention,
    stability_hours: update.postStability,
    status: update.status,
    last_reviewed_at: new Date(nowMs).toISOString(),
    next_review_at: update.nextReviewAt,
    last_review_source: 'active_recall',
  };
  return { ok: true, card: mapCardToPublic(updatedRow, nowMs), update };
}
