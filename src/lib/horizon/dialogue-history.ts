/**
 * Dialogue-history windowing — shared by the Socratic turn writers.
 *
 * Why this exists: `socratic_record_turn` (migration 029) rejects any payload
 * whose `dialogue_history` array is longer than `MAX_DIALOGUE_TURNS` entries
 * with ERRCODE 23514 ("Invalid dialogue payload"). The WhatsApp webhook has no
 * such guard — it writes `dialogue_history` straight into the row — so a long
 * enough WhatsApp-only session drives the stored array past the limit, and from
 * then on *every* web turn is rejected before it can be saved. That failure is
 * permanent and silent: the learner sees an error, the transcript never grows.
 *
 * The cap is not arbitrary: `continueSocraticDialogue` interpolates the whole
 * history into the prompt (`socratic-evaluator.ts:460`), so an unbounded array
 * inflates every request. Keeping the window at the same size the write path
 * enforces means the prompt cost stays bounded too.
 *
 * Windowing rule: keep the opening turn (the question that started the topic —
 * it is the learner's frame of reference) plus the most recent turns. The
 * dropped turns are not lost from the system: `messages` remains the durable
 * per-turn transcript for the CRM side.
 */

/** Matches the guard in `029_socratic_deep_evaluation.sql` (`> 24` fails). */
export const MAX_DIALOGUE_TURNS = 24;

/**
 * Minimal shape both writers share. `channel` is optional because older rows
 * (and the `send-socratic` seed before it was fixed) may lack it, and it is
 * typed as a plain string so callers with their own looser local annotation do
 * not have to change shape: capping is about array length, not channel values.
 * The known domain is `'web' | 'whatsapp'`.
 */
export interface DialogueTurnLike {
  role: 'hermes' | 'learner';
  text: string;
  timestamp?: string;
  channel?: string;
  /**
   * Giliran soft-mode: pertukaran saat Jam Tenang Sirkadian (DND). Disimpan ke
   * `dialogue_history` supaya riwayat /inbox jujur ("Pesanmu saya catat"), tetapi
   * bukan giliran belajar — evaluator dan `turnCount` harus mengabaikannya.
   */
  soft_mode?: boolean;
  /**
   * Turn aksi tool (mis. mulai kuis Zen Focus): disimpan di riwayat agar sinkron
   * dengan UI, tetapi bukan giliran belajar — evaluator dan `turnCount` wajib
   * mengabaikannya.
   */
  non_scoring?: boolean;
  turn_kind?: string;
}

/** True bila giliran ini adalah pertukaran soft-mode Jam Tenang, bukan dialog belajar. */
export function isSoftDialogueTurn(turn: DialogueTurnLike): boolean {
  return turn?.soft_mode === true;
}

/** True bila giliran ini bukan giliran belajar (soft-mode atau aksi tool). */
export function isNonLearningDialogueTurn(
  turn: DialogueTurnLike | null | undefined
): boolean {
  if (!turn || typeof turn !== 'object') return false;
  return isSoftDialogueTurn(turn) || turn.non_scoring === true;
}

/**
 * Return a history array that satisfies the RPC's limit, or the input
 * unchanged when it already fits.
 *
 * When trimming is needed the first entry is preserved and the array is filled
 * with the newest entries, so the evaluator always sees the current exchange
 * plus the topic's origin. Never mutates the input.
 */
export function capDialogueHistory<T extends DialogueTurnLike>(
  history: T[],
  max: number = MAX_DIALOGUE_TURNS
): T[] {
  if (!Array.isArray(history) || history.length === 0) return [];
  if (!Number.isFinite(max) || max <= 0) return [];
  if (history.length <= max) return history;
  if (max === 1) return history.slice(0, 1);

  // Drop the oldest turns *after* the seed, keeping the newest (max - 1).
  const tail = history.slice(history.length - (max - 1));
  return [history[0], ...tail];
}

/** True when `capDialogueHistory` would remove turns — used for logging. */
export function isDialogueHistoryOverflow(
  history: DialogueTurnLike[],
  max: number = MAX_DIALOGUE_TURNS
): boolean {
  return Array.isArray(history) && history.length > max;
}