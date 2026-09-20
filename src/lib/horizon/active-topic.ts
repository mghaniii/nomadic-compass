import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Single source of truth for "which topic is active" — SERVER ONLY.
 *
 * Why this exists: the WhatsApp webhook and the web API each decided this
 * independently, with a different tie-breaker:
 *
 *   webhook  : `.eq('status','active').order('updated_at', desc)`
 *   web API  : `.eq('status','active').order('last_activated_at', desc)`
 *
 * When more than one topic is `active` — which happens whenever the activation
 * flow fails (see `pauseOtherActiveTopics`, which throws on a `paused` status
 * the DB constraint used to reject) — the two channels can pick *different*
 * topics. A WhatsApp turn then lands in one topic's `dialogue_history` while
 * the web inbox reads another, and the shared-memory transcript looks broken
 * even though every individual write succeeded.
 *
 * Resolving through this module removes the tie-breaker mismatch: both writers
 * and readers agree on one ordering, so "one memory" holds even in the degraded
 * multi-active state.
 */

/**
 * Columns every caller needs; keeps `select()` strings from drifting apart.
 *
 * No `created_at`: the RPC's topic search uses it as a secondary key, but this
 * module deliberately ranks by `updated_at` instead so the auto-selected topic
 * on `/inbox` stays bit-for-bit identical to the behaviour that already worked
 * before this module existed. The two orderings only differ when two topics are
 * `active` with the *same* `last_activated_at` — a degraded state that the DB
 * migrations (032/033) are meant to remove.
 */
export const ACTIVE_TOPIC_COLUMNS =
  'id, title, description, status, updated_at, last_activated_at';

/** Minimal shape needed to rank candidates. Extra columns pass through. */
export interface ActiveTopicCandidate {
  id: string;
  status?: string | null;
  updated_at?: string | null;
  last_activated_at?: string | null;
  [key: string]: unknown;
}

/** Epoch for null timestamps so they sort last, matching `NULLS LAST`. */
function timeValue(value: string | null | undefined): number {
  if (!value) return Number.NEGATIVE_INFINITY;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? Number.NEGATIVE_INFINITY : parsed;
}

/**
 * Descending comparison that is safe for equal sentinels.
 *
 * Subtracting timestamps cannot be used here: two missing timestamps are both
 * `-Infinity`, and `-Infinity - -Infinity` is `NaN`. `NaN !== 0` is true, so a
 * subtraction-based chain would treat the rows as "decided" and return `NaN`,
 * leaving the sort order to the input order — i.e. exactly the non-determinism
 * this module exists to remove (it made two never-activated topics rank
 * arbitrarily). Comparing instead of subtracting returns 0 for equal values.
 */
function compareDesc(a: number, b: number): number {
  if (a === b) return 0;
  return a < b ? 1 : -1;
}

/**
 * Deterministic ranking that reproduces the auto-select order `/inbox` already
 * used before this module existed, so introducing the shared resolver cannot
 * change which topic a working inbox opens:
 *
 *   last_activated_at DESC NULLS LAST, updated_at DESC, id
 *
 * The previous WhatsApp webhook sorted by `updated_at` *only* — ignoring
 * `last_activated_at` — which is the mismatch this module removes. Both channels
 * now agree.
 *
 * Note: the RPC's topic search (`nglakoni_command`) uses `created_at` as its
 * secondary key. That difference is intentional and only observable when two
 * topics are `active` with the same `last_activated_at`; keeping `updated_at`
 * here protects the existing `/inbox` behaviour. `id` is the final tie-break so
 * the choice cannot flicker between requests.
 */
export function compareActiveTopics(
  a: ActiveTopicCandidate,
  b: ActiveTopicCandidate
): number {
  return (
    compareDesc(timeValue(a.last_activated_at), timeValue(b.last_activated_at)) ||
    compareDesc(timeValue(a.updated_at), timeValue(b.updated_at)) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
}

/**
 * Pick the active topic from an already-fetched candidate list.
 *
 * Prefers rows with `status === 'active'`; when none is active it falls back to
 * the full list (the historical "first available topic" behaviour) so a learner
 * who paused or archived everything still gets a usable dialog instead of an
 * empty screen.
 */
export function pickActiveTopic<T extends ActiveTopicCandidate>(
  candidates: T[] | null | undefined
): T | null {
  if (!Array.isArray(candidates) || candidates.length === 0) return null;

  const actives = candidates.filter((t) => t?.status === 'active');
  const pool = actives.length > 0 ? actives : candidates;

  return [...pool].sort(compareActiveTopics)[0] ?? null;
}

/**
 * Ranking by "most recently touched topic" — `updated_at` first.
 *
 * Why a separate order from `compareActiveTopics`: `send-socratic` marks the
 * topic it just opened by touching `topics.updated_at` (its own comment says so:
 * "Touch topic updated_at so it is prioritized as current active topic"). When a
 * learner has several open sessions (`awaiting_answer`) across topics, the one
 * they actually just seeded is therefore the topic with the newest `updated_at`
 * — whereas `compareActiveTopics` sorts by `last_activated_at` first and would
 * keep pointing at an older topic.
 */
export function compareRecentlyTouchedTopics(
  a: ActiveTopicCandidate,
  b: ActiveTopicCandidate
): number {
  return (
    compareDesc(timeValue(a.updated_at), timeValue(b.updated_at)) ||
    compareDesc(timeValue(a.last_activated_at), timeValue(b.last_activated_at)) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
}

/** Pick the most recently touched candidate; stable regardless of input order. */
export function pickMostRecentlyTouchedTopic<T extends ActiveTopicCandidate>(
  candidates: T[] | null | undefined
): T | null {
  if (!Array.isArray(candidates) || candidates.length === 0) return null;
  return [...candidates].sort(compareRecentlyTouchedTopics)[0] ?? null;
}

/**
 * Fetch and rank the learner's topics. Callers that need extra columns (e.g.
 * `ai_modules`) should read the row again by the returned `id` — this keeps the
 * ranking query small and single-purpose.
 */
export async function resolveActiveTopic<T extends ActiveTopicCandidate>(
  db: SupabaseClient,
  learnerId: string,
  columns: string = ACTIVE_TOPIC_COLUMNS
): Promise<T | null> {
  const { data, error } = await db
    .from('topics')
    .select(columns)
    .eq('learner_id', learnerId)
    .order('last_activated_at', { ascending: false, nullsFirst: false })
    .order('updated_at', { ascending: false });

  if (error) return null;
  // The generated Supabase types widen `select(columns)` to a union that
  // includes `GenericStringError[]`, so the cast needs to go through `unknown`.
  return pickActiveTopic(data as unknown as T[] | null);
}