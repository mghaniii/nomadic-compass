/**
 * Structured "one memory" sync logs — SERVER ONLY.
 *
 * Purpose: make the WA ↔ web transcript sync *verifiable* rather than assumed.
 * One line per read/write lets an operator grep the log and confirm that both
 * channels resolved the **same topic** and the **same `module_evaluations` row**
 * — the two things that silently diverged before (see `active-topic.ts`).
 *
 *   [socratic-sync] read  src=web      topic=<uuid> row=<uuid> turns=7
 *   [socratic-sync] write src=whatsapp topic=<uuid> row=<uuid> turns=8 channel=whatsapp
 *
 * Deliberately logs **no message content** — only identifiers, counts and the
 * channel — so a pasted log stays safe to share.
 */

/** Which surface produced the entry. */
export type SocraticSyncSource = 'web' | 'whatsapp';

/** `read` = a transcript was loaded; `write` = a turn was persisted. */
export type SocraticSyncAction = 'read' | 'write';

export interface SocraticSyncEntry {
  action: SocraticSyncAction;
  source: SocraticSyncSource;
  /** `topics.id` both channels agreed on. */
  topicId?: string | null;
  /** `module_evaluations.id` the turn was read from / written to. */
  evaluationId?: string | null;
  /** Number of turns in `dialogue_history` at this moment. */
  turnCount?: number | null;
  /** `'web'` or `'whatsapp'` for writes; omitted for reads. */
  channel?: string | null;
  /** Free-form marker (e.g. `trimmed`), appended verbatim. */
  note?: string | null;
}

/** Placeholder for a value we do not have — never logs `undefined`/`NaN`. */
const ABSENT = 'none';

function asId(value: string | null | undefined): string {
  return typeof value === 'string' && value.length > 0 ? value : ABSENT;
}

function asCount(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : ABSENT;
}

/**
 * Build the single log line. Pure, so its shape can be asserted in tests
 * without capturing `console`.
 */
export function formatSocraticSyncLine(entry: SocraticSyncEntry): string {
  const parts = [
    // 'read ' is padded on purpose so `src=` starts at the same column.
    `[socratic-sync] ${entry.action === 'read' ? 'read ' : 'write'}`,
    `src=${entry.source}`,
    `topic=${asId(entry.topicId)}`,
    `row=${asId(entry.evaluationId)}`,
    `turns=${asCount(entry.turnCount)}`,
  ];

  if (entry.channel) parts.push(`channel=${entry.channel}`);
  if (entry.note) parts.push(`note=${entry.note}`);

  return parts.join(' ');
}

/** Emit one structured sync line. */
export function logSocraticSync(entry: SocraticSyncEntry): void {
  console.log(formatSocraticSyncLine(entry));
}